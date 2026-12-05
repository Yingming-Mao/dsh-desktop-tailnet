// Isolated fixtures only: no Tailscale, live DSH, credentials, or profile writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { classifyHttpRequest, createProxyDiagnostics } from './diagnostics.mjs';
import { createLoopbackProxy, createRemoteAccessController, IDENTITY_PATH } from './controller.mjs';
import { createAccessService } from './service.mjs';
import { installRoutes, controlTool, API } from './index.js';
const HOST = 'fixture.tail000.ts.net';
const SECRET = 'DO-NOT-EXPOSE-fixture-private-data';
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { resolve, promise }; };
async function listen(t, server) {
  const sockets = new Set();
  server.on('connection', socket => { sockets.add(socket); socket.on('error', () => {}); socket.once('close', () => sockets.delete(socket)); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { const done = new Promise(resolve => server.close(resolve)); for (const s of sockets) s.destroy(); await done; });
  return server.address().port;
}
async function proxyFor(t, backend, extra = {}) {
  const proxy = await createLoopbackProxy({ hostname: HOST, getBackendOrigin: () => `http://127.0.0.1:${backend}`, ...extra });
  t.after(proxy.close); return proxy;
}
async function request(port, { path = '/', body, headers = {}, method = body ? 'POST' : 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method, agent: false, headers: { Host: HOST, ...headers } }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject); req.end(body);
  });
}
async function connectUpgrade(t, port, { head = Buffer.alloc(0), path = '/api/remote.mux', extension = false } = {}) {
  const socket = net.connect(port, '127.0.0.1'); socket.on('error', () => {}); t.after(() => socket.destroy());
  await once(socket, 'connect');
  socket.write(Buffer.concat([Buffer.from(`GET ${path} HTTP/1.1\r\nHost: ${HOST}\r\nOrigin: https://${HOST}\r\nCookie: ${SECRET}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n${extension ? 'Sec-WebSocket-Extensions: permessage-deflate\r\n' : ''}\r\n`), head]));
  return socket;
}
function safeHandshake(socket, head = Buffer.alloc(0), extension = false) {
  socket.write(Buffer.concat([Buffer.from('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n' + (extension ? 'Sec-WebSocket-Extensions: permessage-deflate\r\n' : '') + '\r\n'), head]));
}
function noPrivateData(value) {
  assert.doesNotMatch(JSON.stringify(value), new RegExp(SECRET));
  const visit = object => { for (const [key, value] of Object.entries(object)) {
    assert.doesNotMatch(key, /url|cookie|header|token|session|path|message/i);
    if (value && typeof value === 'object') visit(value);
  } };
  visit(value);
}

test('classification has exactly three fixed dimensions and never returns a target', () => {
  for (const path of ['/assets/a.js?token=' + SECRET, '/plugins/??bundle&rev=' + SECRET, '/favicon.svg']) assert.equal(classifyHttpRequest(path), 'static');
  for (const path of ['/api', '/api/session/' + SECRET, '/api?sessionId=' + SECRET]) assert.equal(classifyHttpRequest(path), 'api');
  for (const path of ['/', '/plugins/events', '/apix/' + SECRET, '/file/' + SECRET, null]) assert.equal(classifyHttpRequest(path), 'other');
});

test('numeric summaries have exact timing, idempotent lifecycle and detached snapshots', () => {
  let clock = 10;
  const d = createProxyDiagnostics({ now: () => clock });
  const h = d.beginHttp('api'); h.requestBytes(4); clock = 22; h.headers(); clock = 30; h.headers();
  h.responseBytes(7); h.error(); h.error(); clock = 40; h.finish('completed', 200); h.finish('aborted', 500);
  const snapshot = d.snapshot(), a = snapshot.http.api;
  assert.equal(a.active, 0); assert.equal(a.requests, 1); assert.equal(a.completed, 1); assert.equal(a.aborted, 0); assert.equal(a.errors, 1);
  assert.deepEqual(a.firstByteMs, { count: 1, totalMs: 12, maxMs: 12, lastMs: 12 });
  assert.deepEqual(a.durationMs, { count: 1, totalMs: 30, maxMs: 30, lastMs: 30 });
  assert.equal(a.requestBytes, 4); assert.equal(a.responseBytes, 7); assert.equal(a.statuses['2xx'], 1);
  snapshot.http.api.requests = 999; assert.equal(d.snapshot().http.api.requests, 1);
  let bytes = { upstream: 5, downstream: 8 };
  const w = d.beginWebSocket(() => bytes); clock = 50; w.open(); w.open();
  assert.equal(d.snapshot().websocket.upstreamBytes, 5); assert.equal(d.snapshot().websocket.upstreamBytes, 5);
  bytes = { upstream: 9, downstream: 14 }; clock = 60; w.finish('backend_close'); w.finish('client_close');
  assert.equal(d.snapshot().websocket.downstreamBytes, 14); assert.equal(d.snapshot().websocket.upstreamBytes, 9);
  assert.equal(d.snapshot().websocket.closes.backend_close, 1); assert.equal(d.snapshot().websocket.closes.client_close, 0);
  assert.equal(d.snapshot().websocket.active, 0); assert.equal(d.snapshot().websocket.pending, 0);
  d.shutdown(); d.shutdown(); noPrivateData(d.snapshot());
});

test('shutdown settles pending/open operations once; summaries stay fixed-size', () => {
  const d = createProxyDiagnostics();
  const before = JSON.stringify(d.snapshot()).length;
  const pending = d.beginWebSocket(() => ({})); const active = d.beginWebSocket(() => ({ upstream: 1, downstream: 2 })); active.open();
  const h = d.beginHttp('static');
  d.shutdown(); h.finish(); pending.reject(401); active.finish('client_close');
  const state = d.snapshot(); assert.equal(state.closed, true); assert.equal(state.http.static.active, 0); assert.equal(state.http.static.shutdown, 1);
  assert.equal(state.websocket.pending, 0); assert.equal(state.websocket.active, 0); assert.equal(state.websocket.closes.proxy_shutdown, 2);
  assert.equal(state.websocket.rejected, 0); assert.equal(state.websocket.closed, 1);
  const many = createProxyDiagnostics();
  for (let i = 0; i < 5000; i++) many.beginHttp('api').finish('completed', 200);
  assert.ok(JSON.stringify(many.snapshot()).length < before + 200); noPrivateData(many.snapshot());
});

test('HTTP reports streaming progress without waiting for response completion and keeps privacy', { timeout: 5000 }, async t => {
  const finish = deferred(); t.after(() => finish.resolve());
  const backend = await listen(t, http.createServer(async (req, res) => {
    for await (const _ of req) { /* Drain fixture upload; never inspect it. */ }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'x-fixture-secret': SECRET }); res.write('first-' + SECRET);
    await finish.promise; res.end('-last');
  }));
  const p = await proxyFor(t, backend);
  const res = await new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: p.port, path: '/api/session/' + SECRET + '?token=' + SECRET,
      method: 'POST', headers: { Host: HOST, Cookie: SECRET }, agent: false }, resolve); req.on('error', reject); req.end(SECRET);
  });
  const first = await once(res, 'data'); assert.equal(first[0].toString(), 'first-' + SECRET);
  const progress = p.diagnostics(); assert.equal(progress.http.api.active, 1); assert.equal(progress.http.api.completed, 0);
  assert.equal(progress.http.api.firstByteMs.count, 1); assert.equal(progress.http.api.requestBytes, Buffer.byteLength(SECRET));
  assert.ok(progress.http.api.responseBytes > 0); noPrivateData(progress);
  const done = once(res, 'end'); res.resume(); finish.resolve(); await done;
  const complete = p.diagnostics(); assert.equal(complete.http.api.active, 0); assert.equal(complete.http.api.completed, 1);
  assert.equal(complete.http.api.responseBytes, Buffer.byteLength('first-' + SECRET + '-last'));
  assert.ok(complete.http.api.durationMs.lastMs >= complete.http.api.firstByteMs.lastMs); noPrivateData(complete);
});

test('HTTP compression/cache pass through, local identity is excluded, aborts settle', { timeout: 5000 }, async t => {
  const ready = deferred();
  const backend = await listen(t, http.createServer((req, res) => {
    if (req.url === '/api/slow') { res.writeHead(200); res.write('first'); ready.resolve(); return; }
    res.writeHead(200, { 'content-encoding': 'gzip', etag: 'W/fixture', 'cache-control': 'public, max-age=31536000, immutable', vary: 'Accept-Encoding' });
    res.end(Buffer.from([0x1f, 0x8b, 1, 2, 3]));
  }));
  const p = await proxyFor(t, backend);
  const a = await request(p.port, { path: '/assets/' + SECRET + '.js?code=' + SECRET, headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(a.headers['content-encoding'], 'gzip'); assert.equal(a.headers.etag, 'W/fixture'); assert.equal(a.body.length, 5);
  assert.equal(p.diagnostics().http.static.responseBytes, 5);
  await request(p.port, { path: IDENTITY_PATH }); assert.equal(p.diagnostics().http.other.requests, 0);
  const res = await new Promise(resolve => http.get({ hostname: '127.0.0.1', port: p.port, path: '/api/slow', headers: { Host: HOST }, agent: false }, resolve));
  await ready.promise; res.destroy(); await once(res, 'close');
  // Completion is asynchronous across the two fixture sockets, then close
  // guarantees any remaining observation is settled without a polling loop.
  await p.close(); const d = p.diagnostics(); assert.equal(d.http.api.active, 0); assert.equal(d.http.api.aborted, 1); noPrivateData(d);
});

test('WS forwards compression negotiation and both heads, counts raw bytes without decoding', { timeout: 5000 }, async t => {
  const uploaded = deferred(), remote = deferred();
  const clientHead = Buffer.from([0x81, 0x82, 1, 2, 3, 4, 5, 6]);
  const downHead = Buffer.from([0xc1, 4, 90, 91, 92, 93]); // Opaque compressed-frame-shaped bytes.
  const extra = Buffer.from([0x89, 0x80, 1, 2, 3, 4]);
  const server = http.createServer();
  server.on('upgrade', (req, socket, head) => {
    assert.equal(req.headers['sec-websocket-extensions'], 'permessage-deflate');
    safeHandshake(socket, downHead, true); remote.resolve(socket);
    let bytes = Buffer.from(head);
    const check = () => { if (bytes.length >= clientHead.length + extra.length) uploaded.resolve(bytes); };
    socket.on('data', chunk => { bytes = Buffer.concat([bytes, chunk]); check(); }); check();
  });
  const backend = await listen(t, server), p = await proxyFor(t, backend);
  const client = await connectUpgrade(t, p.port, { head: clientHead, extension: true });
  const response = await once(client, 'data'); const text = response[0].toString('latin1');
  assert.match(text, /101 Switching/); assert.match(text, /sec-websocket-extensions: permessage-deflate/i);
  client.write(extra); assert.deepEqual(await uploaded.promise, Buffer.concat([clientHead, extra]));
  const open = p.diagnostics(); assert.equal(open.websocket.opened, 1); assert.equal(open.websocket.active, 1);
  assert.equal(open.websocket.upstreamBytes, clientHead.length + extra.length);
  assert.equal(open.websocket.downstreamBytes, downHead.length); assert.equal(open.websocket.handshakeMs.count, 1);
  const done = once(client, 'close'); (await remote.promise).destroy(); await done;
  const end = p.diagnostics(); assert.equal(end.websocket.active, 0); assert.equal(end.websocket.closed, 1);
  assert.equal(end.websocket.closes.backend_close, 1); noPrivateData(end);
});

test('WS preserves non101 status but no rejection body/headers/status message reaches client or diagnostics', { timeout: 5000 }, async t => {
  for (const status of [200, 204, 205, 304, 401, 403, 503]) {
    const server = http.createServer();
    server.on('upgrade', (_req, socket) => socket.end(`HTTP/1.1 ${status} ${SECRET}\r\nConnection: close\r\nSet-Cookie: ${SECRET}\r\nX-Secret: ${SECRET}\r\nContent-Length: ${SECRET.length}\r\n\r\n${SECRET}`));
    const backend = await listen(t, server), p = await proxyFor(t, backend);
    const client = await connectUpgrade(t, p.port, { path: '/api/remote.mux?token=' + SECRET });
    let received = ''; client.on('data', chunk => { received += chunk.toString(); }); await once(client, 'close');
    assert.match(received, new RegExp(`^HTTP/1.1 ${status} `)); assert.doesNotMatch(received, new RegExp(SECRET));
    assert.doesNotMatch(received, /set-cookie|x-secret/i); assert.match(received, /Cache-Control: no-store/i);
    if ([204, 205, 304].includes(status)) assert.equal(received.split('\r\n\r\n')[1], '');
    const state = p.diagnostics(); assert.equal(state.websocket.attempted, 1); assert.equal(state.websocket.rejected, 1);
    assert.equal(state.websocket.lastNon101Status, status); assert.equal(state.websocket.pending, 0); assert.equal(state.websocket.active, 0);
    assert.equal(state.websocket.errors, 0); assert.equal(state.websocket.closes.handshake_rejected, 1); noPrivateData(state);
  }
});

test('WS pending/error/shutdown lifecycle cannot leak an active observation', { timeout: 5000 }, async t => {
  const entered = deferred();
  const server = http.createServer(); server.on('upgrade', (_req, socket) => entered.resolve(socket));
  const backend = await listen(t, server), p = await proxyFor(t, backend);
  const client = await connectUpgrade(t, p.port); await entered.promise;
  assert.equal(p.diagnostics().websocket.pending, 1);
  const closed = once(client, 'close'); await p.close(); await closed;
  assert.equal(p.diagnostics().websocket.pending, 0); assert.equal(p.diagnostics().websocket.closes.proxy_shutdown, 1);
  const failed = await createLoopbackProxy({ hostname: HOST, getBackendOrigin: async () => { throw new Error(SECRET); } }); t.after(failed.close);
  const badClient = await connectUpgrade(t, failed.port); badClient.resume(); await once(badClient, 'close');
  assert.equal(failed.diagnostics().websocket.errors, 1); assert.equal(failed.diagnostics().websocket.pending, 0);
  assert.equal(failed.diagnostics().websocket.closes.upstream_error, 1); noPrivateData(failed.diagnostics());
});

test('slow WS consumer retains backpressure; shutdown stops producer and diagnostics', { timeout: 10000 }, async t => {
  const writer = deferred(), stalled = deferred();
  const total = 64 * 1024 * 1024, chunk = Buffer.alloc(64 * 1024, 0x61);
  let sent = 0, stopped = false;
  const server = http.createServer();
  server.on('upgrade', (_req, socket) => {
    safeHandshake(socket); writer.resolve(socket);
    socket.once('close', () => { stopped = true; });
    const pump = () => {
      while (!socket.destroyed && sent < total) {
        sent += chunk.length;
        if (!socket.write(chunk)) { stalled.resolve(); socket.once('drain', pump); return; }
      }
    };
    pump();
  });
  const backend = await listen(t, server), p = await proxyFor(t, backend);
  const client = await connectUpgrade(t, p.port); client.pause();
  const sender = await writer.promise; await stalled.promise;
  // Give the finite kernel buffers time to fill. A 64 MiB stream must not be
  // accumulated in userspace by this transparent proxy for a paused consumer.
  await delay(100);
  const progress = p.diagnostics(); assert.equal(progress.websocket.active, 1);
  assert.ok(sent < total, `producer unexpectedly completed ${sent} bytes while consumer was paused`);
  assert.ok(progress.websocket.downstreamBytes < total);
  // Forced shutdown may legitimately produce EPIPE on this blocked fixture
  // writer; wait for close rather than events.once(), which rejects on error.
  const senderClosed = new Promise(resolve => sender.once('close', resolve)); await p.close(); await senderClosed;
  assert.equal(stopped, true); assert.equal(p.diagnostics().websocket.active, 0);
  assert.equal(p.diagnostics().websocket.closes.proxy_shutdown, 1);
  const bytes = p.diagnostics().websocket.downstreamBytes;
  await delay(10); assert.equal(p.diagnostics().websocket.downstreamBytes, bytes); noPrivateData(p.diagnostics());
});

test('slow HTTP consumer keeps streamed body bounded and closes the blocked backend', { timeout: 10000 }, async t => {
  const writer = deferred(), stalled = deferred();
  const total = 64 * 1024 * 1024, chunk = Buffer.alloc(64 * 1024, 0x62);
  let sent = 0;
  const backend = await listen(t, http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' }); writer.resolve(res);
    const pump = () => {
      while (!res.destroyed && sent < total) {
        sent += chunk.length;
        if (!res.write(chunk)) { stalled.resolve(); res.once('drain', pump); return; }
      }
      if (!res.destroyed) res.end();
    };
    pump();
  }));
  const p = await proxyFor(t, backend);
  const response = await new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port: p.port, path: '/assets/large.bin', headers: { Host: HOST }, agent: false }, resolve);
    req.on('error', reject);
  });
  response.on('error', () => {}); response.pause();
  const res = await writer.promise; await stalled.promise; await delay(100);
  assert.ok(sent < total, 'paused HTTP consumer must backpressure the source');
  const active = p.diagnostics(); assert.equal(active.http.static.active, 1); assert.ok(active.http.static.responseBytes < total);
  const closed = new Promise(resolve => res.once('close', resolve)); await p.close(); await closed;
  assert.equal(p.diagnostics().http.static.active, 0); assert.equal(p.diagnostics().http.static.shutdown, 1);
  assert.equal(p.diagnostics().http.static.statuses['2xx'], 1); noPrivateData(p.diagnostics());
});

test('HTTP backend getter failure is observed without storing its native error or target', { timeout: 5000 }, async t => {
  const p = await createLoopbackProxy({ hostname: HOST, getBackendOrigin: () => { throw new Error(SECRET); } }); t.after(p.close);
  const reply = await request(p.port, { path: '/api/' + SECRET + '?token=' + SECRET }); assert.equal(reply.status, 502);
  assert.doesNotMatch(reply.body.toString(), new RegExp(SECRET));
  const d = p.diagnostics(); assert.equal(d.http.api.errors, 1); assert.equal(d.http.api.active, 0); assert.equal(d.http.api.completed, 1);
  assert.equal(d.http.api.firstByteMs.count, 0); assert.equal(d.http.api.statuses['5xx'], 1); noPrivateData(d);
});

test('client disappearing during WS handshake cancels backend and settles once', { timeout: 5000 }, async t => {
  const arrived = deferred();
  const server = http.createServer(); server.on('upgrade', (_req, socket) => {
    socket.on('end', () => socket.destroy()); socket.resume(); arrived.resolve(socket);
  });
  const backend = await listen(t, server), p = await proxyFor(t, backend);
  const client = await connectUpgrade(t, p.port); const peer = await arrived.promise;
  const closed = new Promise(resolve => peer.once('close', resolve)); client.destroy(); await closed;
  const d = p.diagnostics(); assert.equal(d.websocket.pending, 0); assert.equal(d.websocket.active, 0);
  assert.equal(d.websocket.closes.client_close, 1); assert.equal(d.websocket.closes.upstream_error, 0); noPrivateData(d);
});

test('controller/service/API/tool return local diagnostics without persisting them and retain final snapshot', { timeout: 5000 }, async t => {
  let serve = {}, stored = null, commands = 0;
  const backend = await listen(t, http.createServer((_req, res) => res.end('ok')));
  const controller = createRemoteAccessController({ hostname: HOST, tailscalePath: '/fake/tailscale', getBackendOrigin: () => `http://127.0.0.1:${backend}`,
    runCommand: async (_file, args) => {
      commands++;
      if (args[0] === 'status') return JSON.stringify({ BackendState: 'Running', Self: { Online: true, DNSName: HOST } });
      if (args[1] === 'status') return JSON.stringify(serve);
      if (args.at(-1) === 'off') serve = {};
      else serve = { TCP: { '443': { HTTPS: true } }, Web: { [`${HOST}:443`]: { Handlers: { '/': { Proxy: args.at(-1) } } } } };
      return '';
    }, ownedState: { load: async () => stored, save: async v => { stored = v; }, clear: async () => { stored = null; } } });
  t.after(() => controller.dispose());
  const started = await controller.start(); await request(started.proxyPort, { path: '/api/sample' });
  const n = commands; const status = controller.status(); assert.equal(commands, n); assert.equal(status.diagnostics.http.api.completed, 1);
  assert.equal(status.diagnostics.scope, 'local-proxy-only'); assert.equal(stored.diagnostics, undefined);
  const service = createAccessService({ state: { enabled: () => true, setEnabled: async () => {} }, controller, pairing: { revoke() {}, dispose() {} }, hostname: HOST });
  const tool = controlTool(service); const result = await tool.execute({ action: 'status' }, { signal: new AbortController().signal });
  assert.equal(result.diagnostics.http.api.completed, 1); assert.match(tool.description, /not measure phone end-to-end/);
  const routes = new Map(); installRoutes({ connection: { fetch: { register: route => routes.set(route.path, route) } } }, service, {});
  const response = await routes.get(API + '/status').fetch(new Request('http://localhost' + API + '/status'));
  assert.equal((await response.json()).diagnostics.scope, 'local-proxy-only');
  const paused = await service.pause(); assert.equal(paused.diagnostics.closed, true); assert.equal(paused.diagnostics.http.api.completed, 1);
  paused.diagnostics.http.api.completed = 999; assert.equal(service.status().diagnostics.http.api.completed, 1);
  const resumed = await service.resume(); assert.equal(resumed.diagnostics.http.api.completed, 0);
  await service.dispose();
});
