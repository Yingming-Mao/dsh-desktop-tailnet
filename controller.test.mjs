// Isolated tests only: fake CLI commands/processes and ephemeral loopback servers.
// No real Tailscale commands, DSH profile, DSH credential, or Desktop process.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createRemoteAccessController, createLoopbackProxy, hostAllowed, secureCookie,
  proxyHeaders, inspectServeConfig, validateBackendOrigin, requestSmall,
  runTailscaleCommand, IDENTITY, IDENTITY_PATH, LEGACY_IDENTITY_PATH } from './controller.mjs';

const HOST = 'desktop.test-tailnet.ts.net';
const BACKEND = 'http://127.0.0.1:51069'; // Only a value in fake-controller tests, never contacted.
const copy = value => structuredClone(value);
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const config = (port, hostname = HOST) => ({ TCP: { '443': { HTTPS: true } },
  Web: { [`${hostname}:443`]: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } });
const stateFor = port => ({ version: 1, service: IDENTITY, hostname: HOST,
  proxyOrigin: `http://127.0.0.1:${port}`, serveConfig: config(port) });
async function listen(server) {
  const sockets = new Set();
  server.on('connection', socket => {
    sockets.add(socket); socket.on('error', () => {}); socket.once('close', () => sockets.delete(socket));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { port: server.address().port, server, close: async () => {
    const stopped = new Promise(resolve => server.close(resolve));
    for (const socket of sockets) socket.destroy(); await stopped;
  } };
}
async function legacy(t, service = 'dsh-desktop-mobile-access-v1') {
  const server = await listen(http.createServer((req, res) => {
    if (req.headers.host !== HOST || req.url !== LEGACY_IDENTITY_PATH) { res.writeHead(403); res.end(); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ service, host: HOST }));
  }));
  t.after(server.close); return server;
}
function request(port, { path = '/', headers = {}, method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method,
      headers: { Host: HOST, ...headers }, agent: false }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk)); res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.end(body);
  });
}
function harness(options = {}) {
  let serve = copy(options.config || {});
  let network = { BackendState: 'Running', Self: { DNSName: HOST + '.', Online: true } };
  let stored = copy(options.record || null);
  let proxyCount = 0; let closeCount = 0; let destroyCount = 0;
  const commands = []; const proxies = []; const saves = [];
  const envs = [];
  const hooks = {};
  const ownedState = {
    async load() { await hooks.load?.(); return copy(stored); },
    async save(value) { await hooks.save?.(value); stored = copy(value); saves.push(copy(value)); },
    async clear() { await hooks.clear?.(); stored = null; },
  };
  const runCommand = async (file, args, ctx) => {
    assert.equal(file, '/fake/tailscale'); assert.equal(ctx.env.TAILSCALE_BE_CLI, '1');
    assert.ok(ctx.signal instanceof AbortSignal); envs.push(ctx.env);
    commands.push([...args]);
    if (args[0] === 'status') { await hooks.network?.(ctx); return JSON.stringify(network); }
    if (args[1] === 'status') { await hooks.readServe?.(ctx); return JSON.stringify(serve); }
    if (args.at(-1) === 'off') {
      assert.deepEqual(args, ['serve', '--https=443', '--set-path=/', 'off']);
      await hooks.beforeOff?.(ctx); serve = {}; await hooks.afterOff?.(ctx); return '';
    }
    assert.deepEqual(args.slice(0, 4), ['serve', '--bg', '--https=443', '--set-path=/']);
    await hooks.beforeApply?.(ctx, args);
    serve = config(Number(new URL(args.at(-1)).port));
    await hooks.afterApply?.(ctx, args);
    return 'Output may contain an auth URL; controller must not expose this text.';
  };
  const proxyFactory = async opts => {
    await hooks.proxy?.(opts);
    proxyCount += 1;
    const proxy = { port: opts.port || 42000 + proxyCount, opts,
      close: async () => { closeCount += 1; await hooks.closeProxy?.(); },
      destroy: () => { destroyCount += 1; } };
    proxies.push(proxy); return proxy;
  };
  const controller = createRemoteAccessController({ hostname: HOST, tailscalePath: '/fake/tailscale',
    getBackendOrigin: () => BACKEND, runCommand, proxyFactory, ownedState,
    commandTimeoutMs: 300, cleanupTimeoutMs: 80, ...options.controller });
  return { controller, commands, hooks, proxies, saves, envs, ownedState, runCommand, proxyFactory,
    get serve() { return copy(serve); }, set serve(value) { serve = copy(value); },
    get stored() { return copy(stored); }, set network(value) { network = copy(value); },
    get proxyCount() { return proxyCount; }, get closeCount() { return closeCount; }, get destroyCount() { return destroyCount; },
    get mutations() { return commands.filter(args => args[0] === 'serve' && args[1] !== 'status'); } };
}

test('strict authority, backend origin, cookie and hop-header policies', () => {
  for (const value of [HOST, HOST.toUpperCase(), HOST + ':443']) assert.equal(hostAllowed(value, HOST), true);
  for (const value of [undefined, [HOST], HOST + '.', HOST + ':80', HOST + ':0443', ' ' + HOST,
    `https://${HOST}`, `${HOST}@evil`, HOST + ',evil', '127.0.0.1']) assert.equal(hostAllowed(value, HOST), false);
  const cookie = secureCookie('dsh-auth-fake=only-test; Path=/old; Domain=example.org; HttpOnly; SameSite=Strict; Secure; Max-Age=99');
  assert.equal(cookie, 'dsh-auth-fake=only-test; HttpOnly; SameSite=Strict; Max-Age=99; Path=/; Secure');
  assert.equal(secureCookie(cookie), cookie);
  assert.equal(secureCookie('a=b; Domain =bad; Path =/bad; Secure=true'), 'a=b; Path=/; Secure');
  const headers = proxyHeaders({ connection: 'host, origin, x-remove', host: HOST, origin: `https://${HOST}`,
    'x-remove': 'secret', 'keep-alive': 'timeout=99', cookie: 'fake=identity' });
  assert.equal(headers.host, HOST); assert.equal(headers.origin, `https://${HOST}`);
  assert.equal(headers.cookie, 'fake=identity'); assert.equal(headers['x-remove'], undefined);
  for (const value of ['http://127.0.0.1:5000', 'http://[::1]:5000/']) assert.ok(validateBackendOrigin(value));
  for (const value of ['http://localhost:5000', 'http://127.1:5000', 'https://127.0.0.1:5000',
    'http://127.0.0.1:0', 'http://127.0.0.1:65536', 'http://127.0.0.1:05000',
    'http://user@127.0.0.1:5000', 'http://127.0.0.1:5000/?token=fake', 'http://127.0.0.1:5000/#fake',
    'http://127.0.0.1.evil:5000', 'http://127.0.0.1:5000/path']) {
    assert.throws(() => validateBackendOrigin(value), /credential-free/);
  }
});

test('HTTP preserves original identity, body, Host/Origin and securely scopes cookies', async t => {
  let observed;
  const backend = await listen(http.createServer((req, res) => {
    const chunks = []; req.on('data', chunk => chunks.push(chunk)); req.on('end', () => {
      observed = { url: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString() };
      res.writeHead(201, { 'set-cookie': ['dsh-auth-fake=unchanged; Domain=bad; Path=/old; HttpOnly; SameSite=Strict'],
        connection: 'x-private', 'x-private': 'removed', 'content-type': 'text/plain' });
      res.end('streamed reply');
    });
  })); t.after(backend.close);
  const proxy = await createLoopbackProxy({ hostname: HOST, getBackendOrigin: () => `http://127.0.0.1:${backend.port}` });
  t.after(proxy.close);
  const response = await request(proxy.port, { path: '/api/fake?x=1', method: 'POST', body: '{"hello":"world"}',
    headers: { Origin: `https://${HOST}`, Cookie: 'dsh-auth-fake=existing-browser', 'Content-Type': 'application/json' } });
  assert.equal(response.status, 201); assert.equal(response.body, 'streamed reply');
  assert.equal(observed.url, '/api/fake?x=1'); assert.equal(observed.method, 'POST');
  assert.equal(observed.body, '{"hello":"world"}'); assert.equal(observed.headers.host, HOST);
  assert.equal(observed.headers.origin, `https://${HOST}`); assert.equal(observed.headers.cookie, 'dsh-auth-fake=existing-browser');
  assert.deepEqual(response.headers['set-cookie'], ['dsh-auth-fake=unchanged; HttpOnly; SameSite=Strict; Path=/; Secure']);
  assert.equal(response.headers['x-private'], undefined);
  for (const bad of [{ headers: { Host: 'evil.example' } }, { path: '//evil.example/' }, { path: 'http://evil.example/' },
    { path: '/\\evil.example/' }]) assert.equal((await request(proxy.port, bad)).status, 403);
  assert.deepEqual(JSON.parse((await request(proxy.port, { path: IDENTITY_PATH })).body), { service: IDENTITY, host: HOST });
});

test('streaming HTTP forwards a first chunk before backend response ends', { timeout: 3000 }, async t => {
  const finish = deferred();
  const backend = await listen(http.createServer(async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: first\n\n');
    await finish.promise; res.end('data: last\n\n');
  })); t.after(backend.close); t.after(() => finish.resolve());
  const proxy = await createLoopbackProxy({ hostname: HOST, getBackendOrigin: () => `http://127.0.0.1:${backend.port}` });
  t.after(proxy.close);
  const res = await new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port: proxy.port, headers: { Host: HOST }, agent: false }, resolve);
    req.on('error', reject);
  });
  const first = await once(res, 'data'); assert.equal(first[0].toString(), 'data: first\n\n');
  const end = once(res, 'end'); let last = ''; res.on('data', data => { last += data; });
  finish.resolve(); await end; assert.equal(last, 'data: last\n\n');
});

test('backend getter is dynamic and request hook is authority-gated and safely isolated', async t => {
  let backendReads = 0; let hookCalls = 0;
  const one = await listen(http.createServer((_req, res) => res.end('one'))); t.after(one.close);
  const two = await listen(http.createServer((_req, res) => res.end('two'))); t.after(two.close);
  let current = one.port;
  const proxy = await createLoopbackProxy({ hostname: HOST,
    getBackendOrigin: async () => { backendReads++; return `http://127.0.0.1:${current}`; },
    handleRequest: async (req, res) => {
      hookCalls++;
      if (req.url.startsWith('/_dsh_remote_pair')) { res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); return true; }
      if (req.url === '/throw') throw new Error('fake-sensitive-hook-detail');
      return false;
    } }); t.after(proxy.close);
  assert.equal((await request(proxy.port, { headers: { Host: 'evil' } })).status, 403); assert.equal(hookCalls, 0);
  assert.equal((await request(proxy.port, { path: '/_dsh_remote_pair?code=fake' })).status, 204); assert.equal(backendReads, 0);
  const failure = await request(proxy.port, { path: '/throw' });
  assert.equal(failure.status, 500); assert.equal(failure.body, 'request failed'); assert.equal(failure.headers['cache-control'], 'no-store');
  assert.equal((await request(proxy.port)).body, 'one'); current = two.port;
  assert.equal((await request(proxy.port)).body, 'two');
});

test('WebSocket upgrade forwards heads/frames, cookies, and original authority; hook is skipped', { timeout: 5000 }, async t => {
  let observed; let hooks = 0; const receivedData = deferred();
  const server = http.createServer();
  server.on('upgrade', (req, socket, head) => {
    observed = req.headers;
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\nSet-Cookie: dsh-auth-fake=existing; Path=/old; HttpOnly\r\n\r\n`);
    socket.write(Buffer.from([0x81, 2, 0x68, 0x69]));
    const chunks = head.length ? [head] : [];
    const report = () => { if (Buffer.concat(chunks).length >= 8) receivedData.resolve(Buffer.concat(chunks)); };
    socket.on('data', chunk => { chunks.push(chunk); report(); }); report();
  });
  const backend = await listen(server); t.after(backend.close);
  const proxy = await createLoopbackProxy({ hostname: HOST, getBackendOrigin: () => `http://127.0.0.1:${backend.port}`,
    handleRequest: () => { hooks++; return false; } }); t.after(proxy.close);
  const socket = net.connect(proxy.port, '127.0.0.1'); socket.on('error', () => {}); t.after(() => socket.destroy());
  await once(socket, 'connect');
  const frame = Buffer.from([0x81, 0x82, 1, 2, 3, 4, 0x6f ^ 1, 0x6b ^ 2]);
  let received = Buffer.alloc(0);
  const handshake = deferred();
  socket.on('data', chunk => {
    received = Buffer.concat([received, chunk]); const end = received.indexOf('\r\n\r\n');
    if (end >= 0 && received.length >= end + 8) handshake.resolve();
  });
  socket.write(Buffer.concat([Buffer.from(`GET /api/remote.mux HTTP/1.1\r\nHost: ${HOST}\r\nOrigin: https://${HOST}\r\nCookie: dsh-auth-fake=browser\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`), frame]));
  await handshake.promise;
  assert.match(received.toString('latin1'), /^HTTP\/1\.1 101/); assert.match(received.toString('latin1'), /set-cookie: .*; Secure\r\n/i);
  assert.deepEqual(received.subarray(received.indexOf('\r\n\r\n') + 4), Buffer.from([0x81, 2, 0x68, 0x69]));
  assert.deepEqual(await receivedData.promise, frame);
  assert.equal(observed.host, HOST); assert.equal(observed.origin, `https://${HOST}`);
  assert.equal(observed.cookie, 'dsh-auth-fake=browser'); assert.equal(hooks, 0);
  const denied = net.connect(proxy.port, '127.0.0.1'); t.after(() => denied.destroy());
  await once(denied, 'connect'); const deniedData = once(denied, 'data');
  denied.write('GET /ws HTTP/1.1\r\nHost: evil\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  assert.match((await deniedData)[0].toString(), /403 Forbidden/);
  const closed = once(socket, 'close'); await proxy.close(); await closed; await proxy.close();
});

test('small helper rejects remote/credential URLs and bounds responses and elapsed time', async t => {
  for (const value of ['https://127.0.0.1:1/', 'http://example.com/', 'http://user@127.0.0.1:1/']) {
    await assert.rejects(requestSmall(value), /credential-free/);
  }
  const backend = await listen(http.createServer((req, res) => {
    if (req.url === '/hang') return;
    res.end('x'.repeat(100));
  })); t.after(backend.close);
  await assert.rejects(requestSmall(`http://127.0.0.1:${backend.port}/`, { maxBytes: 10 }), /format/);
  await assert.rejects(requestSmall(`http://127.0.0.1:${backend.port}/hang`, { timeoutMs: 15 }), /timed out/);
  const abort = new AbortController(); const pending = requestSmall(`http://127.0.0.1:${backend.port}/hang`, { signal: abort.signal });
  abort.abort(); await assert.rejects(pending, /cancelled/);
});

test('Serve inspection rejects Funnel, other routes/services, malformed and nonloopback targets', () => {
  assert.equal(inspectServeConfig({}, HOST).target, null); assert.equal(inspectServeConfig(null, HOST).target, null);
  assert.equal(inspectServeConfig(config(40000), HOST).target, 'http://127.0.0.1:40000');
  const withEmpty = config(40000); withEmpty.Foreground = {}; withEmpty.AllowFunnel = { [HOST + ':443']: false };
  assert.deepEqual(inspectServeConfig(withEmpty, HOST).config, config(40000));
  for (const mutate of [
    c => { c.AllowFunnel = { [HOST + ':443']: true }; },
    c => { c.AllowFunnel = { 'other.ts.net:443': false }; },
    c => { c.TCP['80'] = { HTTP: true }; },
    c => { c.TCP['443'].TCPForward = '127.0.0.1:22'; },
    c => { c.Web[HOST + ':443'].Handlers['/other'] = { Text: 'mine' }; },
    c => { c.Web['other.ts.net:443'] = c.Web[HOST + ':443']; },
    c => { c.Web[HOST + ':443'].Handlers['/'] = { Path: '/tmp' }; },
    c => { c.Web[HOST + ':443'].Handlers['/'].Proxy = 'http://remote.example:80'; },
    c => { c.Web[HOST + ':443'].Handlers['/'].Proxy = 'http://127.0.0.1:65536'; },
    c => { c.Foreground = { another: {} }; }, c => { c.Services = { other: {} }; },
    c => { c.Unrecognized = false; }, c => { c.TCP = []; }, c => { c.AllowFunnel = []; },
  ]) { const value = config(40000); mutate(value); assert.throws(() => inspectServeConfig(value, HOST)); }
});

test('empty config start, concurrent idempotent start, reconcile, pause, resume and dispose', async () => {
  const h = harness(); const c = h.controller;
  assert.equal(c.status().phase, 'idle'); assert.equal(h.commands.length, 0);
  const starts = await Promise.all([c.start(), c.start(), c.reconcile()]);
  assert.ok(starts.every(value => value.phase === 'running')); assert.equal(h.mutations.length, 1); assert.equal(h.proxyCount, 1);
  assert.deepEqual(h.stored, stateFor(42001)); assert.equal(c.status().publicUrl, `https://${HOST}/`);
  assert.equal(c.status().ownership, 'current'); assert.equal(c.status().lastError, null);
  assert.equal((await c.pause()).phase, 'paused'); assert.deepEqual(h.serve, {}); assert.equal(h.stored, null);
  assert.equal(h.closeCount, 1); assert.equal((await c.resume()).phase, 'running'); assert.equal(h.proxyCount, 2);
  const one = c.dispose(); const two = c.dispose(); assert.equal(one, two);
  assert.equal((await one).phase, 'disposed'); assert.equal(h.closeCount, 2);
  assert.equal((await c.start()).phase, 'disposed'); assert.deepEqual(h.serve, {});
  assert.ok(h.commands.every(args => !args.includes('reset') && args[0] !== 'funnel'));
});

test('offline and DNS mismatch refuse mutations; offline running listener remains available for recovery', async () => {
  const h = harness(); h.network = { BackendState: 'NeedsLogin' };
  assert.equal((await h.controller.start()).phase, 'offline'); assert.equal(h.proxyCount, 0); assert.equal(h.mutations.length, 0);
  h.network = { BackendState: 'Running', Self: { DNSName: 'other.tailnet.ts.net.' } };
  const wrong = await h.controller.reconcile(); assert.equal(wrong.phase, 'conflict'); assert.equal(wrong.lastError.code, 'DNS_MISMATCH');
  h.network = { BackendState: 'Running', Self: { DNSName: HOST } }; await h.controller.reconcile();
  h.network = { BackendState: 'Stopped' };
  const offline = await h.controller.reconcile(); assert.equal(offline.phase, 'offline'); assert.equal(offline.proxyPort, 42001);
  assert.equal(h.closeCount, 0);
  h.network = { BackendState: 'Running', Self: { DNSName: HOST, Online: true } };
  assert.equal((await h.controller.reconcile()).phase, 'running'); assert.equal(h.proxyCount, 1);
  await h.controller.dispose();
});

test('unknown existing target, Funnel or another route is never overwritten', async () => {
  const other = config(40999);
  const funnel = config(40999); funnel.AllowFunnel = { [HOST + ':443']: true };
  const extra = config(40999); extra.Web[HOST + ':443'].Handlers['/else'] = { Text: 'mine' };
  for (const value of [other, funnel, extra]) {
    const h = harness({ config: value }); const result = await h.controller.start();
    assert.equal(result.phase, 'conflict'); assert.equal(h.mutations.length, 0); assert.equal(h.proxyCount, 0);
    await h.controller.dispose(); assert.equal(h.mutations.length, 0); assert.deepEqual(h.serve, value);
  }
});

test('legacy route requires opt-in and matching live identity; successful takeover preserves old server', async t => {
  const old = await legacy(t);
  const disabled = harness({ config: config(old.port) });
  assert.equal((await disabled.controller.start()).lastError.code, 'OWNERSHIP_UNVERIFIED');
  assert.equal(disabled.mutations.length, 0); await disabled.controller.dispose();
  const wrong = await legacy(t, 'not-this-wrapper');
  const invalid = harness({ config: config(wrong.port), controller: { legacyTakeover: true } });
  assert.equal((await invalid.controller.start()).lastError.code, 'OWNERSHIP_UNVERIFIED'); await invalid.controller.dispose();
  const h = harness({ config: config(old.port), controller: { legacyTakeover: true } });
  assert.equal((await h.controller.start()).phase, 'running');
  assert.equal((await request(old.port, { path: LEGACY_IDENTITY_PATH })).status, 200);
  assert.deepEqual(h.serve, config(42001)); await h.controller.dispose();
});

test('legacy transfer command applies then fails: restore only the verified unchanged old route', async t => {
  const old = await legacy(t); const h = harness({ config: config(old.port), controller: { legacyTakeover: true } });
  let first = true;
  h.hooks.afterApply = () => { if (first) { first = false; throw new Error('https://login.fake/auth?secret=fake'); } };
  const result = await h.controller.start();
  assert.equal(result.phase, 'error'); assert.equal(result.rollback, 'restored'); assert.equal(result.lastError.code, 'CLI_FAILED');
  assert.equal(JSON.stringify(result).includes('secret=fake'), false);
  assert.deepEqual(h.serve, config(old.port)); assert.equal(h.stored, null); assert.equal(h.closeCount, 1);
  assert.equal(h.mutations.length, 2); assert.equal(h.mutations[1].at(-1), `http://127.0.0.1:${old.port}`);
  await h.controller.dispose(); assert.equal(h.mutations.length, 2);
});

test('legacy failure without any write leaves mobile route untouched', async t => {
  const old = await legacy(t); const h = harness({ config: config(old.port), controller: { legacyTakeover: true } });
  h.hooks.beforeApply = () => { throw new Error('fake CLI failure'); };
  const result = await h.controller.start(); assert.equal(result.rollback, 'unchanged');
  assert.deepEqual(h.serve, config(old.port)); assert.equal(h.closeCount, 1); assert.equal(h.stored, null);
  await h.controller.dispose();
});

test('concurrent foreign change after apply prevents rollback and cleanup from deleting it', async t => {
  const old = await legacy(t); const h = harness({ config: config(old.port), controller: { legacyTakeover: true } });
  const foreign = config(41999); foreign.Web[HOST + ':443'].Handlers['/other'] = { Text: 'private' };
  h.hooks.afterApply = () => { h.serve = foreign; throw new Error('fake failure'); };
  const result = await h.controller.start(); assert.equal(result.rollback, 'refused'); assert.equal(result.cleanupRequired, true);
  assert.equal(h.mutations.length, 1); assert.equal(h.closeCount, 1); assert.deepEqual(h.serve, foreign);
  await h.controller.dispose(); assert.equal(h.mutations.length, 1); assert.deepEqual(h.serve, foreign);
});

test('ownership is saved before applying, and save failure prevents all route changes', async () => {
  const h = harness(); h.hooks.beforeApply = () => assert.deepEqual(h.stored, stateFor(42001));
  await h.controller.start(); await h.controller.dispose();
  const failed = harness(); failed.hooks.save = () => { throw new Error('disk fake secret'); };
  const result = await failed.controller.start(); assert.equal(result.lastError.code, 'STORAGE_FAILED');
  assert.equal(failed.mutations.length, 0); assert.equal(failed.closeCount, 1); assert.equal(failed.stored, null);
  await failed.controller.dispose();
});

test('stale own route requires exact persisted record and exclusive same-port rebinding', async () => {
  const h = harness({ config: config(43001), record: stateFor(43001) });
  const result = await h.controller.start(); assert.equal(result.phase, 'running'); assert.equal(result.proxyPort, 43001);
  assert.equal(h.proxies[0].opts.port, 43001); assert.equal(h.mutations.length, 0);
  await h.controller.dispose(); assert.equal(h.mutations.length, 1);
  const occupied = harness({ config: config(43001), record: stateFor(43001) });
  occupied.hooks.proxy = () => { throw new Error('EADDRINUSE'); };
  assert.equal((await occupied.controller.start()).phase, 'error'); assert.equal(occupied.mutations.length, 0);
  // dispose is allowed to remove the exact persisted owned route, not the port's process.
  await occupied.controller.dispose(); assert.equal(occupied.mutations.length, 1);
  const mismatch = harness({ config: config(43002), record: stateFor(43001) });
  assert.equal((await mismatch.controller.start()).phase, 'conflict');
  await mismatch.controller.dispose(); assert.equal(mismatch.mutations.length, 0);
});

test('invalid or foreign persisted record is not authority to alter Serve', async () => {
  const wrongRecord = stateFor(43001); wrongRecord.hostname = 'other.ts.net';
  const h = harness({ config: config(43001), record: wrongRecord });
  assert.equal((await h.controller.start()).lastError.code, 'OWNERSHIP_UNVERIFIED');
  await h.controller.dispose(); assert.equal(h.mutations.length, 0);
});

test('change during preparation is detected before mutation', async () => {
  const h = harness(); h.hooks.proxy = () => { h.serve = config(44000); };
  const result = await h.controller.start(); assert.equal(result.lastError.code, 'SERVE_CHANGED');
  assert.equal(h.mutations.length, 0); assert.equal(h.closeCount, 1); assert.deepEqual(h.serve, config(44000));
  await h.controller.dispose(); assert.equal(h.mutations.length, 0);
});

test('cleanup refuses added handlers, Funnel, or a replaced exact root', async () => {
  for (const change of [
    c => { c.Web[HOST + ':443'].Handlers['/other'] = { Text: 'mine' }; },
    c => { c.AllowFunnel = { [HOST + ':443']: true }; },
    c => { c.Web[HOST + ':443'].Handlers['/'].Proxy = 'http://127.0.0.1:44999'; },
  ]) {
    const h = harness(); await h.controller.start(); const value = h.serve; change(value); h.serve = value;
    const result = await h.controller.pause(); assert.ok(result.lastError); assert.equal(result.cleanupRequired, true);
    assert.equal(h.closeCount, 1); assert.equal(h.mutations.length, 1); assert.deepEqual(h.serve, value);
    await h.controller.dispose(); assert.equal(h.mutations.length, 1);
  }
});

test('pause/dispose during in-flight apply waits, rolls back safely, and never restarts', async t => {
  const old = await legacy(t); const h = harness({ config: config(old.port), controller: { legacyTakeover: true } });
  const entered = deferred(); const finish = deferred(); let first = true;
  h.hooks.beforeApply = async () => { if (first) { first = false; entered.resolve(); await finish.promise; } };
  const start = h.controller.start(); await entered.promise;
  const pause = h.controller.pause(); const dispose = h.controller.dispose(); const later = h.controller.start();
  finish.resolve(); const [started, paused, disposed, last] = await Promise.all([start, pause, dispose, later]);
  for (const result of [started, paused, disposed, last]) assert.equal(result.phase, 'disposed');
  assert.deepEqual(h.serve, config(old.port)); assert.equal(h.closeCount, 1); assert.equal(h.mutations.length, 2);
  assert.equal(h.stored, null);
});

test('dispose before a pending proxy factory resolves closes the late listener without applying', async () => {
  const created = deferred(); const entered = deferred(); let closed = 0; let destroyed = 0;
  const h = harness({ controller: { proxyFactory: async () => {
    entered.resolve(); await created.promise;
    return { port: 46000, close: () => { closed++; }, destroy: () => { destroyed++; } };
  } } });
  const start = h.controller.start(); await entered.promise;
  const disposed = h.controller.dispose(); await disposed; created.resolve(); await start;
  // Drain the already-scheduled late-resolution callbacks, not a wall-clock poll.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, 1); assert.equal(destroyed, 1); assert.equal(h.mutations.length, 0);
  assert.equal(h.controller.status().phase, 'disposed');
});

test('queued start followed immediately by dispose does not acquire any resources', async () => {
  const h = harness(); const start = h.controller.start(); const dispose = h.controller.dispose();
  await Promise.all([start, dispose]); assert.equal(h.proxyCount, 0); assert.equal(h.mutations.length, 0);
  assert.equal(h.controller.status().phase, 'disposed');
});

test('hung cleanup is bounded, force-closes proxy, retains ownership, and suppresses raw errors', async () => {
  const h = harness({ controller: { cleanupTimeoutMs: 15, commandTimeoutMs: 40 } });
  await h.controller.start(); h.hooks.closeProxy = () => new Promise(() => {});
  h.hooks.beforeOff = () => new Promise(() => {});
  const started = Date.now(); const result = await h.controller.dispose();
  assert.ok(Date.now() - started < 1000); assert.equal(result.phase, 'disposed');
  assert.equal(result.cleanupRequired, true); assert.equal(result.proxyPort, null);
  assert.equal(h.destroyCount, 1); assert.ok(h.stored); assert.ok(result.lastError);
});

test('default CLI runner uses a fake Node child, suppresses stderr, and kills it on timeout/abort', async () => {
  const env = { ...process.env };
  assert.equal(await runTailscaleCommand(process.execPath, ['-e', 'process.stdout.write("ok");process.stderr.write("fake-private-url")'], { env }), 'ok');
  await assert.rejects(runTailscaleCommand(process.execPath, ['-e', 'process.stderr.write("fake-private-url");process.exit(2)'], { env }), error => {
    assert.equal(error.message.includes('fake-private-url'), false); return true;
  });
  await assert.rejects(runTailscaleCommand(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { env, timeoutMs: 30 }), /timed out/);
  const abort = new AbortController();
  const pending = runTailscaleCommand(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { env, signal: abort.signal });
  abort.abort(); await assert.rejects(pending, /cancelled/);
});

test('real proxy binding cancelled immediately settles and frees its listener', { timeout: 1000 }, async () => {
  const abort = new AbortController();
  const pending = createLoopbackProxy({ hostname: HOST, getBackendOrigin: () => BACKEND, signal: abort.signal });
  abort.abort(); await assert.rejects(pending, /cancelled/);
});

test('read-only checks serialize without loading ownership or activating idle/paused controllers', async () => {
  const h = harness({ record: stateFor(47000), config: config(47000) });
  let activeReads = 0; let peakReads = 0; let storageCalls = 0;
  for (const name of ['load', 'save', 'clear']) h.hooks[name] = () => { storageCalls++; throw new Error('must not touch storage'); };
  h.hooks.network = async () => {
    activeReads++; peakReads = Math.max(peakReads, activeReads);
    await new Promise(resolve => setImmediate(resolve)); activeReads--;
  };
  assert.equal(h.controller.status().lastCheckedAt, null);
  const results = await Promise.all([h.controller.check(), h.controller.check(), h.controller.check()]);
  assert.equal(peakReads, 1); assert.equal(storageCalls, 0); assert.equal(h.proxyCount, 0); assert.equal(h.mutations.length, 0);
  for (const result of results) {
    assert.equal(result.phase, 'idle'); assert.equal(result.enabled, false); assert.equal(result.ownership, 'none');
    assert.equal(new Date(result.lastCheckedAt).toISOString(), result.lastCheckedAt);
  }
  assert.deepEqual(h.stored, stateFor(47000)); assert.deepEqual(h.serve, config(47000));
  assert.ok(h.commands.every(args => ['status --json', 'serve status --json'].includes(args.join(' '))));
  const paused = harness(); await paused.controller.start(); await paused.controller.pause();
  const mutations = paused.mutations.length; const proxies = paused.proxyCount;
  paused.network = { BackendState: 'Stopped' };
  const checked = await paused.controller.check(); assert.equal(checked.phase, 'paused'); assert.equal(checked.lastError.code, 'OFFLINE');
  assert.equal(paused.mutations.length, mutations); assert.equal(paused.proxyCount, proxies); assert.equal(paused.stored, null);
  await paused.controller.dispose();
});

test('read-only check observes offline/recovery, DNS and foreign routes without closing proxy or changing ownership', async t => {
  let backendReads = 0;
  const h = harness({ controller: { proxyFactory: createLoopbackProxy,
    getBackendOrigin: () => { backendReads++; return BACKEND; } } });
  const started = await h.controller.start(); const originalConfig = h.serve; const originalRecord = h.stored;
  assert.equal(started.phase, 'running'); assert.equal(new Date(started.lastCheckedAt).toISOString(), started.lastCheckedAt);
  t.after(async () => { h.serve = originalConfig; for (const name of ['load', 'save', 'clear']) delete h.hooks[name]; await h.controller.dispose(); });
  let storageCalls = 0;
  for (const name of ['load', 'save', 'clear']) h.hooks[name] = () => { storageCalls++; throw new Error('read-only violation'); };
  const offset = h.commands.length; const mutations = h.mutations.length;
  assert.equal((await h.controller.check()).phase, 'running');
  h.network = { BackendState: 'Running', Self: { DNSName: HOST, Online: false } };
  const offline = await h.controller.check(); assert.equal(offline.phase, 'offline'); assert.equal(offline.online, false);
  assert.equal(offline.proxyPort, started.proxyPort); assert.equal(offline.ownership, 'current');
  assert.equal((await request(started.proxyPort, { path: IDENTITY_PATH })).status, 200);
  h.network = { BackendState: 'Running', Self: { DNSName: 'wrong.ts.net', Online: true } };
  const wrong = await h.controller.check(); assert.equal(wrong.phase, 'conflict'); assert.equal(wrong.lastError.code, 'DNS_MISMATCH');
  h.network = { BackendState: 'Running', Self: { DNSName: HOST, Online: true } };
  assert.equal((await h.controller.check()).phase, 'running');
  const foreign = h.serve; foreign.Web[HOST + ':443'].Handlers['/other'] = { Text: 'not ours' }; h.serve = foreign;
  const conflict = await h.controller.check(); assert.equal(conflict.phase, 'conflict'); assert.equal(conflict.lastError.code, 'SERVE_CONFLICT');
  assert.deepEqual(h.serve, foreign); assert.equal((await request(started.proxyPort, { path: IDENTITY_PATH })).status, 200);
  h.serve = config(47999);
  assert.equal((await h.controller.check()).lastError.code, 'SERVE_CHANGED'); assert.deepEqual(h.serve, config(47999));
  h.serve = originalConfig; assert.equal((await h.controller.check()).phase, 'running');
  assert.equal(h.mutations.length, mutations); assert.equal(storageCalls, 0); assert.equal(backendReads, 1);
  assert.deepEqual(h.stored, originalRecord); assert.equal(h.controller.status().proxyPort, started.proxyPort);
  assert.ok(h.commands.slice(offset).every(args => ['status --json', 'serve status --json'].includes(args.join(' '))));
});

test('read-only check verifies local identity and does not close or repair a wrong/dead listener', async t => {
  let service = 'wrong-service'; let closeCalls = 0; let identityRequests = 0;
  const identityServer = await listen(http.createServer((req, res) => {
    assert.equal(req.headers.host, HOST); assert.equal(req.url, IDENTITY_PATH); identityRequests++;
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ service, host: HOST }));
  })); t.after(identityServer.close);
  const h = harness({ controller: { proxyFactory: async () => ({ port: identityServer.port,
    close: async () => { closeCalls++; await identityServer.close(); } }) } });
  await h.controller.start(); const record = h.stored; const offset = h.commands.length;
  const wrong = await h.controller.check(); assert.equal(wrong.phase, 'error'); assert.equal(wrong.lastError.code, 'PROXY_FAILED');
  assert.equal(closeCalls, 0); assert.equal(identityRequests, 1); assert.deepEqual(h.stored, record);
  service = IDENTITY; assert.equal((await h.controller.check()).phase, 'running');
  await identityServer.close();
  const dead = await h.controller.check(); assert.equal(dead.phase, 'error'); assert.equal(dead.lastError.code, 'PROXY_FAILED');
  assert.equal(closeCalls, 0); assert.deepEqual(h.stored, record); assert.equal(dead.proxyPort, identityServer.port);
  assert.ok(h.commands.slice(offset).every(args => ['status --json', 'serve status --json'].includes(args.join(' '))));
  await h.controller.dispose(); assert.equal(closeCalls, 1);
});

test('read-only recovery never starts a listener absent after failed activation', async () => {
  const h = harness(); h.network = { BackendState: 'Stopped' };
  assert.equal((await h.controller.start()).phase, 'offline');
  h.network = { BackendState: 'Running', Self: { DNSName: HOST, Online: true } };
  const offset = h.commands.length; const result = await h.controller.check();
  assert.equal(result.phase, 'error'); assert.equal(result.lastError.code, 'BACKEND_UNAVAILABLE');
  assert.equal(h.proxyCount, 0); assert.equal(h.mutations.length, 0); assert.equal(h.stored, null);
  assert.deepEqual(h.commands.slice(offset), [['status', '--json'], ['serve', 'status', '--json']]);
  await h.controller.dispose();
});

test('fake CLI integrated with real proxy has no leftover listener after dispose', async t => {
  const backend = await listen(http.createServer((_req, res) => res.end('healthy'))); t.after(backend.close);
  const h = harness({ controller: { proxyFactory: createLoopbackProxy,
    getBackendOrigin: () => `http://127.0.0.1:${backend.port}` } });
  const result = await h.controller.start(); assert.equal(result.phase, 'running');
  assert.equal((await request(result.proxyPort)).body, 'healthy');
  assert.deepEqual(h.serve, config(result.proxyPort)); await h.controller.dispose();
  await assert.rejects(request(result.proxyPort)); assert.deepEqual(h.serve, {}); assert.equal(h.stored, null);
});
