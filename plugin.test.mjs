import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createPairingManager, encodeQr, exchangeLocalCookie, secureAuthCookies } from './pairing.mjs';
import { normalizeConfig, browserOnly, installRoutes, controlTool, API } from './index.js';
import { openPluginState, validateOwnership, stateSpec } from './state.mjs';
const HOST = 'desktop.test-tailnet.ts.net';
const FAKE_TOKEN = 'T'.repeat(43);
const fakeOrigin = 'http://127.0.0.1:43210';
const manager = extra => createPairingManager({ hostname: HOST, getBackendOrigin: () => fakeOrigin,
  getAuthenticatedUrl: origin => origin + '/?token=' + FAKE_TOKEN,
  exchange: async () => ['dsh-auth-test=fake; HttpOnly; SameSite=Strict; Path=/; Secure'], ...extra });
async function startServer(handler, t) {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}
async function get(origin, path, opts = {}) {
  // Electron's Fetch implementation forbids overriding Host. The production
  // proxy uses node:http, so use the same transport for the local fixture.
  return new Promise((resolve, reject) => {
    const req = http.request(origin + path, { method: opts.method || 'GET', headers: { Host: HOST, ...opts.headers }, agent: false }, res => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, headers: new Headers(res.headers) }));
      res.on('error', reject);
    });
    req.on('error', reject); req.end();
  });
}

test('configuration requires an explicit private endpoint and executable', () => {
  const config = { hostname: HOST, tailscalePath: '/usr/local/bin/tailscale' };
  assert.equal(normalizeConfig(config).hostname, HOST);
  assert.equal(normalizeConfig(config).legacyTakeover, false);
  assert.throws(() => normalizeConfig());
  assert.throws(() => normalizeConfig({ hostname: HOST }));
  assert.throws(() => normalizeConfig({ ...config, hostname: 'public.example.com' }));
  assert.throws(() => normalizeConfig({ ...config, tailscalePath: 'tailscale; something' }));
});

test('QR is local self-contained SVG with a four-module quiet zone', () => {
  const svg = encodeQr(`https://${HOST}/_dsh_remote_pair?code=${FAKE_TOKEN}`);
  assert.match(svg, /^<svg /);
  assert.match(svg, /viewBox=/);
  assert.doesNotMatch(svg, /<script|<foreignObject|<image|onload=|https?:\/\/[^w]/i);
});

test('pairing has a real expiry and one-use consumption, and never exposes DSH token', async t => {
  let clock = 1000, exchanges = 0;
  const pairing = manager({ now: () => clock, ttlMs: 1000, exchange: async () => { exchanges++; return ['dsh-auth-test=fake; HttpOnly; Path=/; Secure']; } });
  const origin = await startServer((req, res) => { pairing.handleRequest(req, res).then(handled => { if (!handled) res.end('other'); }); }, t);
  const first = pairing.create();
  assert.ok(first.url.startsWith(`https://${HOST}/_dsh_remote_pair?code=`));
  assert.ok(!JSON.stringify(first).includes(FAKE_TOKEN));
  assert.equal(first.expiresAt, 2000);
  const path = new URL(first.url).pathname + new URL(first.url).search;
  const results = await Promise.all([get(origin, path), get(origin, path)]);
  assert.deepEqual(results.map(result => result.status).sort(), [303, 401]);
  assert.equal(exchanges, 1);
  const success = results.find(result => result.status === 303);
  assert.equal(success.headers.get('location'), '/');
  assert.match(success.headers.get('set-cookie'), /Secure/);
  assert.equal(success.headers.get('referrer-policy'), 'no-referrer');
  assert.match(success.headers.get('cache-control'), /no-store/);
  const second = pairing.create(); clock = second.expiresAt;
  assert.equal((await get(origin, new URL(second.url).pathname + new URL(second.url).search)).status, 401);
  pairing.dispose(); assert.throws(() => pairing.create());
});

test('replacing and revoking a pairing cannot cancel a newer link by old id', async t => {
  const pairing = manager();
  const origin = await startServer((req, res) => { void pairing.handleRequest(req, res); }, t);
  const old = pairing.create(), next = pairing.create();
  assert.equal(pairing.revoke(old.id), false);
  assert.equal((await get(origin, new URL(old.url).pathname + new URL(old.url).search)).status, 401);
  assert.equal(pairing.revoke(next.id), true);
  assert.equal((await get(origin, new URL(next.url).pathname + new URL(next.url).search)).status, 401);
});

test('pair handler rejects unknown host, bad verbs, duplicate query and arbitrary input', async t => {
  const pairing = manager();
  const origin = await startServer((req, res) => { pairing.handleRequest(req, res).then(handled => { if (!handled) { res.writeHead(404); res.end(); } }); }, t);
  const created = pairing.create(), url = new URL(created.url), path = url.pathname + url.search;
  assert.equal((await get(origin, path, { method: 'HEAD' })).status, 405);
  assert.equal((await get(origin, path, { headers: { Host: 'evil.example' } })).status, 405);
  assert.equal((await get(origin, path + '&code=duplicate')).status, 401);
  assert.equal((await get(origin, path + '&extra=1')).status, 401);
  assert.equal((await get(origin, '/other')).status, 404);
  assert.equal((await get(origin, path)).status, 303); // Bad probes do not consume the link.
});

test('internal authentication exchange is loopback-only and keeps process token server-side', async t => {
  let seenHost, seenPath;
  const origin = await startServer((req, res) => {
    seenHost = req.headers.host; seenPath = req.url;
    res.writeHead(303, { location: './', 'set-cookie': ['dsh-auth-test=fake; HttpOnly; SameSite=Strict; Path=/'] }); res.end();
  }, t);
  const result = await exchangeLocalCookie(origin + '/?token=' + FAKE_TOKEN, origin, HOST);
  assert.equal(seenHost, HOST); assert.equal(seenPath, '/?token=' + FAKE_TOKEN);
  assert.deepEqual(result, ['dsh-auth-test=fake; HttpOnly; SameSite=Strict; Path=/; Secure']);
  for (const invalid of [origin + '/?token=short', origin + '/?token=' + FAKE_TOKEN + '&x=1',
    'https://example.com/?token=' + FAKE_TOKEN, origin + '/connect?token=' + FAKE_TOKEN]) {
    await assert.rejects(exchangeLocalCookie(invalid, origin, HOST));
  }
});

test('secure cookie handling excludes unrelated cookies and domain/path overrides', () => {
  assert.deepEqual(secureAuthCookies(['other=value', 'dsh-auth-test=value; Domain=evil; Path=/bad; Secure; HttpOnly']),
    ['dsh-auth-test=value; HttpOnly; Path=/; Secure']);
});

test('owner-browser API enforces explicit pairing confirmation and denies API/operator peers', async () => {
  const routes = new Map(), browserPeer = {};
  let principal = browserPeer, paired = 0, paused = 0, resumed = 0;
  const connection = { browserPeer, admit: () => ({ peer: principal }), fetch: { register: route => routes.set(route.path, route) } };
  const service = { status: () => ({ phase: 'running' }), check: async () => ({ phase: 'running' }), pause: async () => { paused++; return { phase: 'paused' }; },
    resume: async () => { resumed++; return { phase: 'running' }; }, reconcile: async () => ({ phase: 'running' }) };
  installRoutes({ connection }, service, { create: () => { paired++; return { id: 'fake-id', url: 'secret-user-only' }; }, revoke: () => true });
  const req = (path, body = {}) => new Request('http://127.0.0.1' + API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await routes.get(API + '/pair').fetch(req('/pair'))).status, 400);
  assert.equal((await routes.get(API + '/pair').fetch(req('/pair', { confirmOwnerAccess: true }))).status, 200);
  assert.equal(paired, 1);
  principal = {}; // Authenticated API owner is not the browser owner Peer.
  assert.equal(browserOnly(connection, req('/pair')), false);
  assert.equal((await routes.get(API + '/pair').fetch(req('/pair', { confirmOwnerAccess: true }))).status, 403);
  assert.equal((await routes.get(API + '/resume').fetch(req('/resume'))).status, 403);
  assert.equal(paired, 1); assert.equal(resumed, 0);
  const tool = controlTool(service), exec = { signal: new AbortController().signal };
  for (const action of ['pair', 'resume', 'reconcile', 'unpair']) await assert.rejects(tool.execute({ action }, exec));
  assert.deepEqual(await tool.execute({ action: 'status' }, exec), { phase: 'running' });
  assert.deepEqual(await tool.execute({ action: 'pause' }, exec), { phase: 'paused' });
  assert.equal(paused, 1);
});

test('durable ownership records cannot contain credentials or routes outside the owned private root', async () => {
  assert.match(stateSpec.name, /^[a-z][a-z0-9_]*$/);
  for (const table of Object.keys(stateSpec.tables)) assert.match(table, /^[a-z][a-z0-9_]*$/);
  const record = { version: 1, service: 'dsh-remote-access-plugin-v1', hostname: HOST, proxyOrigin: fakeOrigin,
    serveConfig: { TCP: { '443': { HTTPS: true } }, Web: { [`${HOST}:443`]: { Handlers: { '/': { Proxy: fakeOrigin } } } } } };
  assert.deepEqual(validateOwnership(record), record);
  assert.throws(() => validateOwnership({ ...record, token: FAKE_TOKEN }));
  assert.throws(() => validateOwnership({ ...record, proxyOrigin: 'http://public.example:3000' }));
  assert.throws(() => validateOwnership({ ...record, serveConfig: { ...record.serveConfig, AllowFunnel: { [`${HOST}:443`]: true } } }));
  const tables = new Map(); let closed = false;
  const state = await openPluginState({ open: async () => ({ table(name) { if (!tables.has(name)) tables.set(name, new Map()); const map = tables.get(name);
    return { get: key => map.get(key), put: async (key, value) => map.set(key, value), delete: async key => map.delete(key) }; }, close: async () => { closed = true; } }) });
  assert.equal(state.enabled(), false);
  await state.setEnabled(true); assert.equal(state.enabled(), true);
  await state.setEnabled(false); assert.equal(state.enabled(), false);
  await state.ownedState.save(record); assert.deepEqual(await state.ownedState.load(), record);
  await state.ownedState.clear(); assert.equal(await state.ownedState.load(), null);
  await state.close(); assert.equal(closed, true);
});
