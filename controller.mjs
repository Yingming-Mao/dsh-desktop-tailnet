// Framework-independent, dependency-free network controller. Importing is inert.
// Never reads DSH credentials, starts DSH, writes files, or logs CLI output.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { classifyHttpRequest, createProxyDiagnostics } from './diagnostics.mjs';

export const IDENTITY_PATH = '/_dsh_remote_access_identity';
export const IDENTITY = 'dsh-remote-access-plugin-v1';
export const LEGACY_IDENTITY_PATH = '/_dsh_desktop_mobile_wrapper_identity';
const LEGACY_IDENTITY = 'dsh-desktop-mobile-access-v1';
const HOP_HEADERS = new Set(['connection', 'keep-alive', 'proxy-authenticate',
  'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);
const MESSAGES = Object.freeze({
  CANCELLED: 'Operation cancelled.',
  INVALID_OPTIONS: 'Invalid remote-access controller options.',
  INVALID_BACKEND: 'Backend must be a credential-free HTTP loopback origin.',
  BACKEND_UNAVAILABLE: 'The local backend is unavailable.',
  CLI_FAILED: 'Tailscale command failed; diagnostic output was suppressed.',
  TIMEOUT: 'Operation timed out; diagnostic output was suppressed.',
  INVALID_STATUS: 'Tailscale returned an unsupported status format.',
  OFFLINE: 'Tailscale is not online; no new route was installed.',
  DNS_MISMATCH: 'Tailscale device DNS name does not match the configured hostname.',
  SERVE_CONFLICT: 'Serve configuration is not exclusively the expected private HTTPS root route.',
  OWNERSHIP_UNVERIFIED: 'The existing route has no verified ownership; it was not changed.',
  SERVE_CHANGED: 'Serve configuration changed; refusing to modify it.',
  APPLY_UNVERIFIED: 'The requested private Serve route could not be verified.',
  STORAGE_FAILED: 'Non-secret ownership state could not be persisted or loaded.',
  PROXY_FAILED: 'The loopback proxy could not be started or closed.',
  CLEANUP_FAILED: 'Owned-route cleanup failed; the local proxy is closed and ownership state is retained.',
  ROLLBACK_FAILED: 'The previous route could not be safely restored; manual review is required.',
});
class ControllerError extends Error {
  constructor(code) { super(MESSAGES[code] || MESSAGES.CLI_FAILED); this.code = code; }
}
const fail = code => new ControllerError(code);
const safeError = error => ({ code: error instanceof ControllerError ? error.code : 'CLI_FAILED',
  message: error instanceof ControllerError ? error.message : MESSAGES.CLI_FAILED });
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = value => JSON.parse(JSON.stringify(value));
const stable = value => JSON.stringify(value, (_key, item) => object(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const same = (a, b) => stable(a) === stable(b);
const keysAre = (value, keys) => object(value) && same(Object.keys(value).sort(), [...keys].sort());

function checkedHostname(value) {
  if (typeof value !== 'string' || value.length > 253 || value !== value.toLowerCase() ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+ts\.net$/.test(value)) throw fail('INVALID_OPTIONS');
  return value;
}
export function hostAllowed(value, hostname) {
  return typeof value === 'string' &&
    (value.toLowerCase() === hostname || value.toLowerCase() === `${hostname}:443`);
}
export function secureCookie(value) {
  const parts = String(value).split(';').map(part => part.trim());
  return [parts[0], ...parts.slice(1).filter(part => !/^(?:secure(?:\s*=|$)|path\s*=|domain\s*=)/i.test(part)),
    'Path=/', 'Secure'].join('; ');
}
export function proxyHeaders(headers, { websocket = false, response = false } = {}) {
  const excluded = new Set(HOP_HEADERS);
  for (const name of String(headers.connection || '').split(',')) excluded.add(name.trim().toLowerCase());
  const result = Object.create(null);
  for (const [name, value] of Object.entries(headers)) {
    if (!excluded.has(name.toLowerCase()) && value !== undefined) result[name] = value;
  }
  // Connection tokens must never turn the browser authority into a loopback one.
  if (!response) {
    if (headers.host !== undefined) result.host = headers.host;
    if (headers.origin !== undefined) result.origin = headers.origin;
  }
  if (response && headers['set-cookie']) result['set-cookie'] = [].concat(headers['set-cookie']).map(secureCookie);
  if (websocket) { result.connection = 'Upgrade'; result.upgrade = 'websocket'; }
  return result;
}

export function validateBackendOrigin(value) {
  if (typeof value !== 'string' || !/^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}\/?$/.test(value)) {
    throw fail('INVALID_BACKEND');
  }
  try {
    const parsed = new URL(value);
    if (Number(parsed.port || 80) > 65535) throw fail('INVALID_BACKEND');
    return parsed.origin;
  } catch { throw fail('INVALID_BACKEND'); }
}
function targetOptions(origin) {
  const url = new URL(origin);
  return { hostname: url.hostname === '[::1]' ? '::1' : url.hostname, port: Number(url.port || 80) };
}

// Bounded HTTP helper. Only literal loopback HTTP, no redirects, no logging.
// It can transport opaque headers supplied by an integration; it never discovers credentials.
export function requestSmall(value, { headers = {}, timeoutMs = 2000, signal, maxBytes = 65536 } = {}) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(value);
      if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
          url.username || url.password || url.hash) throw fail('INVALID_BACKEND');
    } catch { reject(fail('INVALID_BACKEND')); return; }
    let settled = false;
    let timer;
    const finish = (error, result) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', aborted);
      if (error) reject(error); else resolve(result);
    };
    const req = http.get({ ...targetOptions(url.origin), path: url.pathname + url.search,
      headers, agent: false }, res => {
      const chunks = []; let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { finish(fail('INVALID_STATUS')); req.destroy(); res.destroy(); }
        else chunks.push(chunk);
      });
      res.on('error', () => finish(fail('BACKEND_UNAVAILABLE')));
      res.on('end', () => finish(null, { status: res.statusCode, headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8') }));
    });
    const aborted = () => { finish(fail('CANCELLED')); req.destroy(); };
    req.on('error', () => finish(fail('BACKEND_UNAVAILABLE')));
    timer = setTimeout(() => { finish(fail('TIMEOUT')); req.destroy(); }, timeoutMs);
    signal?.addEventListener('abort', aborted, { once: true });
    if (signal?.aborted) aborted();
  });
}

/**
 * A random (or explicitly owned) IPv4-loopback listener with streaming HTTP/WS.
 * getBackendOrigin may be synchronous or asynchronous and is re-read per request.
 * handleRequest runs after authority/path checks, never for a WebSocket upgrade.
 * close()/destroy() are idempotent and terminate active HTTP and WS sockets.
 */
export async function createLoopbackProxy({ hostname, getBackendOrigin, port = 0, signal, handleRequest }) {
  checkedHostname(hostname);
  if (signal?.aborted) throw fail('CANCELLED');
  const sockets = new Set();
  const diagnostics = createProxyDiagnostics();
  let closing = false; let closePromise;
  const track = socket => {
    sockets.add(socket); socket.on('error', () => {});
    socket.once('close', () => sockets.delete(socket));
    if (closing) socket.destroy();
    return socket;
  };
  const valid = req => hostAllowed(req.headers.host, hostname) && typeof req.url === 'string' &&
    req.url.startsWith('/') && !req.url.startsWith('//') && !req.url.includes('\\');
  const server = http.createServer();
  const destroy = () => {
    closing = true;
    diagnostics.shutdown();
    server.close();
    server.closeAllConnections?.();
    for (const socket of sockets) socket.destroy();
  };
  const close = () => {
    if (!closePromise) closePromise = new Promise(resolve => {
      closing = true;
      diagnostics.shutdown();
      signal?.removeEventListener('abort', destroy);
      server.close(() => resolve());
      server.closeAllConnections?.();
      for (const socket of sockets) socket.destroy();
    });
    return closePromise;
  };
  const options = async req => {
    const origin = validateBackendOrigin(await getBackendOrigin());
    if (origin === `http://127.0.0.1:${server.address()?.port}`) throw fail('INVALID_BACKEND');
    return { ...targetOptions(origin), method: req.method, path: req.url,
      headers: proxyHeaders(req.headers), agent: false };
  };
  const respond = (res, code, text) => {
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(code, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); res.end(text);
  };
  server.on('request', async (req, res) => {
    const started = performance.now();
    if (!valid(req)) { respond(res, 403, 'forbidden'); return; }
    if (closing) { respond(res, 503, 'unavailable'); return; }
    if (req.url === IDENTITY_PATH && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ service: IDENTITY, host: hostname })); return;
    }
    if (handleRequest) {
      try { if (await handleRequest(req, res)) return; }
      catch { respond(res, 500, 'request failed'); return; }
    }
    // Excludes local identity/pairing responses. Only fixed classes and numbers
    // reach diagnostics, never the target, headers, body, or native error.
    const observation = diagnostics.beginHttp(classifyHttpRequest(req.url), started);
    res.once('finish', () => observation.finish('completed', res.statusCode));
    res.once('close', () => observation.finish('aborted', res.headersSent ? res.statusCode : undefined));
    let opts;
    try { opts = await options(req); }
    catch { observation.error(); respond(res, 502, 'backend unavailable'); return; }
    if (closing || req.destroyed || res.destroyed || res.writableEnded) {
      observation.finish(closing ? 'shutdown' : 'aborted'); return;
    }
    const upstream = http.request(opts, incoming => {
      if (res.destroyed) { incoming.destroy(); return; }
      observation.headers(incoming.statusCode);
      res.writeHead(incoming.statusCode || 502, proxyHeaders(incoming.headers, { response: true }));
      incoming.on('error', () => { observation.error(); res.destroy(); });
      incoming.pipe(res);
      // Attach only AFTER pipe establishes flow/backpressure. Constant work per
      // chunk, no copies, buffering, serialization, or message interpretation.
      incoming.on('data', chunk => observation.responseBytes(chunk.length));
    });
    upstream.on('socket', track);
    upstream.on('error', () => { observation.error(); respond(res, 502, 'backend unavailable'); });
    req.on('aborted', () => upstream.destroy());
    req.on('error', () => { observation.error(); upstream.destroy(); });
    res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
    req.pipe(upstream);
    req.on('data', chunk => observation.requestBytes(chunk.length));
  });
  server.on('connection', track);
  server.on('clientError', (_error, socket) => socket.destroy());
  server.on('upgrade', async (req, socket, head) => {
    if (!valid(req) || req.method !== 'GET' || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return;
    }
    const started = performance.now();
    const clientReadBase = socket.bytesRead, clientHeadBytes = head.length;
    let backendSocket, backendReadBase = 0, backendHeadBytes = 0, rejected = false;
    const observation = diagnostics.beginWebSocket(() => ({
      upstream: socket.bytesRead - clientReadBase + clientHeadBytes,
      downstream: backendSocket ? backendSocket.bytesRead - backendReadBase + backendHeadBytes : 0,
    }), started);
    socket.once('close', () => observation.finish(closing ? 'proxy_shutdown' : 'client_close'));
    socket.once('error', () => observation.error());
    // Before piping starts, a client FIN otherwise leaves the upgraded HTTP
    // socket half-open and its backend handshake pending indefinitely.
    socket.once('end', () => { if (!backendSocket) socket.destroy(); });
    let opts;
    try { opts = await options(req); }
    catch {
      observation.error(); observation.finish('upstream_error');
      socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n'); return;
    }
    if (closing || socket.destroyed) { observation.finish(closing ? 'proxy_shutdown' : 'client_close'); socket.destroy(); return; }
    opts.headers = proxyHeaders(req.headers, { websocket: true });
    const upstream = http.request(opts);
    upstream.on('socket', track);
    upstream.on('error', () => {
      if (rejected) return; // Destroying the rejected upstream must not cut off our safe reply.
      observation.error(); observation.finish('upstream_error'); socket.destroy();
    });
    upstream.on('response', incoming => {
      rejected = true;
      observation.reject(incoming.statusCode);
      // Preserve the actual final status (not an invented 502 for an expired
      // cookie). Never forward the rejection body, headers, or status message.
      const code = Number.isInteger(incoming.statusCode) && incoming.statusCode >= 200 && incoming.statusCode <= 599
        ? incoming.statusCode : 502;
      const body = [204, 205, 304].includes(code) ? '' : 'WebSocket upgrade rejected.\n';
      incoming.destroy();
      socket.end(`HTTP/1.1 ${code} ${http.STATUS_CODES[code] || 'Rejected'}\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
    });
    upstream.on('upgrade', (incoming, backend, backendHead) => {
      track(backend);
      if (closing || socket.destroyed) { backend.destroy(); return; }
      backendSocket = backend; backendReadBase = backend.bytesRead; backendHeadBytes = backendHead.length;
      observation.open();
      const headers = proxyHeaders(incoming.headers, { websocket: true, response: true });
      const lines = ['HTTP/1.1 101 Switching Protocols'];
      for (const [name, values] of Object.entries(headers)) {
        for (const value of [].concat(values)) lines.push(`${name}: ${value}`);
      }
      socket.write(lines.join('\r\n') + '\r\n\r\n');
      if (backendHead.length) socket.write(backendHead);
      if (head.length) backend.write(head);
      socket.pipe(backend).pipe(socket);
      socket.once('close', () => backend.destroy());
      backend.once('error', () => observation.error());
      backend.once('close', () => { observation.finish('backend_close'); socket.destroy(); });
    });
    socket.once('close', () => upstream.destroy());
    upstream.end();
  });
  let bindingAbort;
  try {
    await new Promise((resolve, reject) => {
      bindingAbort = () => { destroy(); reject(fail('CANCELLED')); };
      server.once('error', reject);
      server.listen({ port, host: '127.0.0.1' }, () => {
        server.off('error', reject);
        signal?.removeEventListener('abort', bindingAbort);
        if (signal?.aborted || closing) { destroy(); reject(fail('CANCELLED')); }
        else { signal?.addEventListener('abort', destroy, { once: true }); resolve(); }
      });
      signal?.addEventListener('abort', bindingAbort, { once: true });
      if (signal?.aborted) bindingAbort();
    });
  } catch {
    signal?.removeEventListener('abort', bindingAbort);
    await close(); throw fail(signal?.aborted ? 'CANCELLED' : 'PROXY_FAILED');
  }
  server.on('error', () => destroy());
  return { port: server.address().port, close, destroy, diagnostics: () => diagnostics.snapshot() };
}

function routeConfig(hostname, origin) {
  return { TCP: { '443': { HTTPS: true } },
    Web: { [`${hostname}:443`]: { Handlers: { '/': { Proxy: origin } } } } };
}
/** Strict semantic normalization: empty optional maps and a false Funnel bit
 * on our exact authority have no effect. All other data/handlers are rejected. */
export function inspectServeConfig(input, hostname) {
  const config = input === null ? {} : input;
  if (!object(config) || Object.keys(config).some(key => !['TCP', 'Web', 'AllowFunnel', 'Foreground'].includes(key))) {
    throw fail('SERVE_CONFLICT');
  }
  for (const field of ['TCP', 'Web', 'AllowFunnel', 'Foreground']) {
    if (config[field] !== undefined && config[field] !== null && !object(config[field])) throw fail('SERVE_CONFLICT');
  }
  const authority = `${hostname}:443`;
  if (Object.keys(config.Foreground || {}).length || Object.entries(config.AllowFunnel || {})
    .some(([key, value]) => key !== authority || value !== false)) throw fail('SERVE_CONFLICT');
  if (!Object.keys(config.TCP || {}).length && !Object.keys(config.Web || {}).length) return { config: {}, target: null };
  if (!keysAre(config.TCP, ['443']) || !keysAre(config.TCP['443'], ['HTTPS']) || config.TCP['443'].HTTPS !== true ||
      !keysAre(config.Web, [authority])) throw fail('SERVE_CONFLICT');
  const site = config.Web[authority];
  if (!keysAre(site, ['Handlers']) || !keysAre(site.Handlers, ['/']) || !keysAre(site.Handlers['/'], ['Proxy'])) {
    throw fail('SERVE_CONFLICT');
  }
  const value = site.Handlers['/'].Proxy;
  if (typeof value !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/.test(value)) throw fail('SERVE_CONFLICT');
  let origin;
  try { origin = validateBackendOrigin(value); } catch { throw fail('SERVE_CONFLICT'); }
  return { config: routeConfig(hostname, origin), target: origin };
}

// No shell, stdin, inherited stdout, or retained stderr. SIGKILL is deliberate:
// these short-lived CLI children are ours, not tailscaled or the DSH Host.
export function runTailscaleCommand(file, args, { env, signal, timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(fail('CANCELLED')); return; }
    let child;
    try { child = spawn(file, args, { env, shell: false, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); }
    catch { reject(fail('CLI_FAILED')); return; }
    let output = ''; let size = 0; let error; let done = false;
    const terminate = code => { error = fail(code); child.kill('SIGKILL'); };
    const abort = () => terminate('CANCELLED');
    const timer = setTimeout(() => terminate('TIMEOUT'), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > 1024 * 1024) { output = ''; terminate('INVALID_STATUS'); }
      else output += chunk.toString('utf8');
    });
    const finish = (code, spawnError = false) => {
      if (done) return;
      done = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (error || spawnError || code !== 0) reject(error || fail('CLI_FAILED')); else resolve(output);
      output = '';
    };
    child.once('error', () => finish(null, true));
    child.once('close', code => finish(code));
    if (signal?.aborted) abort();
  });
}

/**
 * createRemoteAccessController(options)
 *
 * All lifecycle methods return Promise<status>; operational failures are safe
 * status.lastError objects, not native exceptions. status() does no I/O.
 * check() is queued, read-only CLI/identity verification: it never loads or
 * changes ownership state, starts/stops a proxy, or repairs a Serve route.
 * runCommand(file,args,{env,signal,timeoutMs}) resolves string or {stdout}; an
 * injected runner MUST stop its owned process on abort and before settling.
 * proxyFactory(options) resolves {port,close(),destroy?}, honors signal, and
 * closes a late-created listener when aborted. ownedState={load,save,clear}
 * is an optional trusted non-secret persistence adapter (bounded operations).
 * It must serialize/atomically persist writes; a single controller owns it.
 *
 * BG ownership is saved BEFORE applying Serve, so a crash can be recovered.
 * A stale record is accepted only when the entire semantic Serve config still
 * matches AND the recorded loopback port can be exclusively rebound. Without
 * persistence, a dead route after a crash is deliberately not reclaimed.
 *
 * CLI status + mutation are not an atomic compare-and-swap. We verify before
 * and after, never reset, and use --set-path=/ even for off. A separate actor
 * changing the same root between the final read and CLI write cannot be fully
 * excluded by the Tailscale CLI API; do not run competing Serve managers.
 */
export function createRemoteAccessController({ hostname, tailscalePath, getBackendOrigin,
  legacyTakeover = false, runCommand = runTailscaleCommand, proxyFactory = createLoopbackProxy,
  ownedState, handleRequest, commandTimeoutMs = 10000, cleanupTimeoutMs = 3000, onStatus } = {}) {
  checkedHostname(hostname);
  if (typeof tailscalePath !== 'string' || !tailscalePath.startsWith('/') || typeof getBackendOrigin !== 'function' ||
      typeof runCommand !== 'function' || typeof proxyFactory !== 'function' ||
      !Number.isFinite(commandTimeoutMs) || commandTimeoutMs <= 0 || !Number.isFinite(cleanupTimeoutMs) || cleanupTimeoutMs <= 0 ||
      (ownedState && ['load', 'save', 'clear'].some(key => typeof ownedState[key] !== 'function'))) throw fail('INVALID_OPTIONS');
  let phase = 'idle'; let enabled = false; let disposed = false; let proxy = null;
  let record = null; let loaded = false; let backendOrigin = null; let lastError = null;
  let online = null; let activeAbort = null; let queue = Promise.resolve(); let disposal;
  let rollback = null; let lastCheckedAt = null; let lastDiagnostics = null;
  const snapshot = () => ({ phase, enabled: enabled && !disposed, hostname,
    url: `https://${hostname}/`, publicUrl: `https://${hostname}/`, proxyPort: proxy?.port ?? null,
    backendOrigin, lastError: lastError && { ...lastError }, online, lastCheckedAt,
    ownership: record ? (proxy ? 'current' : 'stale') : 'none', cleanupRequired: Boolean(record && !proxy), rollback,
    diagnostics: proxy?.diagnostics?.() ?? (lastDiagnostics && structuredClone(lastDiagnostics)) });
  const notify = () => {
    try { Promise.resolve(onStatus?.(snapshot())).catch(() => {}); }
    catch { /* UI observers cannot control lifecycle. */ }
  };
  const setError = error => { lastError = safeError(error); };
  const bounded = (operation, timeoutMs, signal, code = 'TIMEOUT', onLate) => new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) { if (!error && onLate) { try { onLate(value); } catch {} } return; }
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(value);
    };
    const abort = () => finish(fail('CANCELLED'));
    const timer = setTimeout(() => finish(fail(code)), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    Promise.resolve().then(operation).then(value => finish(null, value), error => finish(error));
  });
  const command = async (args, { signal, cleanup = false } = {}) => {
    const abort = new AbortController();
    const relay = () => abort.abort();
    signal?.addEventListener('abort', relay, { once: true });
    if (signal?.aborted) abort.abort();
    const timeoutMs = cleanup ? cleanupTimeoutMs : commandTimeoutMs;
    try {
      const output = await bounded(() => runCommand(tailscalePath, args, {
        env: { ...process.env, TAILSCALE_BE_CLI: '1' }, signal: abort.signal, timeoutMs,
      }), timeoutMs + 50, signal);
      const stdout = typeof output === 'string' ? output : output?.stdout;
      if (typeof stdout !== 'string' || stdout.length > 1024 * 1024) throw fail('INVALID_STATUS');
      return stdout;
    } catch (error) { throw error instanceof ControllerError ? error : fail('CLI_FAILED'); }
    finally { abort.abort(); signal?.removeEventListener('abort', relay); }
  };
  const jsonCommand = async (args, options) => {
    const text = await command(args, options);
    try { return JSON.parse(text); } catch { throw fail('INVALID_STATUS'); }
  };
  const readServe = async options => inspectServeConfig(await jsonCommand(['serve', 'status', '--json'], options), hostname);
  const storage = async (method, value) => {
    if (!ownedState) return;
    try { return await bounded(() => ownedState[method](value === undefined ? undefined : clone(value)), cleanupTimeoutMs,
      undefined, 'STORAGE_FAILED'); } catch { throw fail('STORAGE_FAILED'); }
  };
  const validateRecord = value => {
    if (value === null || value === undefined) return null;
    if (!keysAre(value, ['version', 'service', 'hostname', 'proxyOrigin', 'serveConfig']) || value.version !== 1 ||
        value.service !== IDENTITY || value.hostname !== hostname) throw fail('OWNERSHIP_UNVERIFIED');
    const checked = inspectServeConfig(value.serveConfig, hostname);
    if (!checked.target || checked.target !== value.proxyOrigin || !same(checked.config, value.serveConfig)) throw fail('OWNERSHIP_UNVERIFIED');
    return clone(value);
  };
  const load = async () => { if (!loaded) { record = validateRecord(await storage('load')); loaded = true; } };
  const save = async value => { await storage('save', value); record = clone(value); };
  const clear = async () => { await storage('clear'); record = null; };
  const liveLegacy = async (target, signal) => {
    if (!legacyTakeover) return false;
    try {
      const result = await requestSmall(target + LEGACY_IDENTITY_PATH, { headers: { Host: hostname }, signal,
        timeoutMs: Math.min(commandTimeoutMs, 2000), maxBytes: 4096 });
      const identity = JSON.parse(result.body);
      return result.status === 200 && identity.service === LEGACY_IDENTITY && identity.host === hostname;
    } catch { return false; }
  };
  const stopProxy = async () => {
    const current = proxy; proxy = null;
    if (!current) return;
    try { await bounded(() => current.close(), cleanupTimeoutMs, undefined, 'PROXY_FAILED'); }
    catch { try { current.destroy?.(); } catch {} throw fail('PROXY_FAILED'); }
    finally { lastDiagnostics = current.diagnostics?.() ?? null; }
  };
  const active = signal => { if (disposed || !enabled || signal?.aborted) throw fail('CANCELLED'); };
  const checkNetwork = async signal => {
    const state = await jsonCommand(['status', '--json'], { signal });
    if (!object(state) || typeof state.BackendState !== 'string') throw fail('INVALID_STATUS');
    online = state.BackendState === 'Running' && state.Self?.Online !== false;
    if (!online) throw fail('OFFLINE');
    if (String(state.Self?.DNSName || '').toLowerCase().replace(/\.$/, '') !== hostname) throw fail('DNS_MISMATCH');
  };
  const cleanupRoute = async () => {
    if (!record) return;
    const latest = await readServe({ cleanup: true });
    if (!latest.target) { await clear(); return; }
    if (!same(latest.config, record.serveConfig)) throw fail('SERVE_CHANGED');
    await command(['serve', '--https=443', '--set-path=/', 'off'], { cleanup: true });
    const after = await readServe({ cleanup: true });
    if (after.target) throw fail('CLEANUP_FAILED');
    await clear();
  };
  const recover = async (before, previousRecord, candidate, mutationAttempted, wasLegacy) => {
    if (!mutationAttempted) { if (previousRecord) await save(previousRecord); else await clear(); return; }
    const latest = await readServe({ cleanup: true });
    if (same(latest.config, before.config)) {
      if (previousRecord) await save(previousRecord); else await clear();
      rollback = wasLegacy ? 'unchanged' : null; return;
    }
    if (!same(latest.config, candidate.serveConfig)) throw fail('SERVE_CHANGED');
    if (wasLegacy) {
      if (!await liveLegacy(before.target)) throw fail('ROLLBACK_FAILED');
      // Identity lookup is asynchronous; check the exact route once more afterwards.
      const checked = await readServe({ cleanup: true });
      if (!same(checked.config, candidate.serveConfig)) throw fail('SERVE_CHANGED');
      await command(['serve', '--bg', '--https=443', '--set-path=/', before.target], { cleanup: true });
      const restored = await readServe({ cleanup: true });
      if (!same(restored.config, before.config)) throw fail('ROLLBACK_FAILED');
      if (previousRecord) await save(previousRecord); else await clear();
      rollback = 'restored';
    } else if (!before.target) {
      await cleanupRoute();
    } else {
      // A recovered stale route still belongs to us; remove it rather than
      // leave it pointing at a listener that this failed start must close.
      await cleanupRoute();
    }
  };
  const activate = async () => {
    if (disposed || !enabled) return snapshot();
    const abort = new AbortController(); activeAbort = abort;
    const signal = abort.signal;
    let before; let previousRecord; let candidate; let mutationAttempted = false; let prepared = false; let wasLegacy = false;
    lastError = null; rollback = null; phase = 'starting'; notify();
    try {
      await load(); active(signal);
      await checkNetwork(signal); active(signal);
      backendOrigin = validateBackendOrigin(await bounded(() => getBackendOrigin(), commandTimeoutMs, signal));
      before = await readServe({ signal }); active(signal);
      if (proxy && record && same(before.config, record.serveConfig)) {
        phase = 'running'; lastCheckedAt = new Date().toISOString(); return snapshot();
      }
      if (proxy) throw fail('SERVE_CHANGED');
      previousRecord = record && clone(record);
      const stale = before.target && record && same(before.config, record.serveConfig);
      if (before.target && !stale) {
        wasLegacy = await liveLegacy(before.target, signal);
        active(signal);
        if (!wasLegacy) throw fail('OWNERSHIP_UNVERIFIED');
      }
      const port = stale ? Number(new URL(record.proxyOrigin).port || 80) : 0;
      proxy = await bounded(() => proxyFactory({ hostname, getBackendOrigin, port, signal, handleRequest }),
        commandTimeoutMs, signal, 'PROXY_FAILED', late => {
          try { late?.destroy?.(); Promise.resolve(late?.close?.()).catch(() => {}); } catch {}
        });
      if (!proxy || !Number.isInteger(proxy.port) || proxy.port < 1 || proxy.port > 65535 ||
          typeof proxy.close !== 'function' || (stale && proxy.port !== port)) throw fail('PROXY_FAILED');
      active(signal);
      const origin = `http://127.0.0.1:${proxy.port}`;
      if (origin === backendOrigin) throw fail('INVALID_BACKEND');
      candidate = { version: 1, service: IDENTITY, hostname, proxyOrigin: origin, serveConfig: routeConfig(hostname, origin) };
      // Write-ahead state is non-secret and does NOT prove ownership of any
      // other config. A failed save prevents all Tailscale mutations.
      await save(candidate); prepared = true; active(signal);
      const latest = await readServe({ signal });
      if (!same(latest.config, before.config)) throw fail('SERVE_CHANGED');
      active(signal);
      if (!same(before.config, candidate.serveConfig)) {
        mutationAttempted = true;
        // Do not abort an in-flight write on pause: finish/read/rollback it first.
        await command(['serve', '--bg', '--https=443', '--set-path=/', origin]);
      }
      const applied = await readServe();
      if (!same(applied.config, candidate.serveConfig)) throw fail('APPLY_UNVERIFIED');
      active(signal);
      // Proxy lifetime belongs to the controller, not this one operation.
      phase = 'running'; lastCheckedAt = new Date().toISOString(); return snapshot();
    } catch (error) {
      if (prepared) {
        try { await recover(before, previousRecord, candidate, mutationAttempted, wasLegacy); }
        catch (recoveryError) { setError(recoveryError); rollback = 'refused'; }
      }
      if (error?.code !== 'OFFLINE' || !proxy || prepared) {
        try { await stopProxy(); } catch (closeError) { if (!lastError) setError(closeError); }
      }
      if (!lastError && error?.code !== 'CANCELLED') setError(error);
      phase = disposed ? 'disposed' : !enabled ? 'paused' : error?.code === 'OFFLINE' ? 'offline'
        : ['SERVE_CONFLICT', 'SERVE_CHANGED', 'OWNERSHIP_UNVERIFIED', 'DNS_MISMATCH'].includes(lastError?.code) ? 'conflict' : 'error';
      return snapshot();
    } finally { if (activeAbort === abort) activeAbort = null; notify(); }
  };
  const check = async () => {
    if (disposed) return snapshot();
    const abort = new AbortController(); activeAbort = abort;
    const signal = abort.signal;
    const inactivePhase = phase === 'idle' ? 'idle' : 'paused';
    lastError = null; online = null;
    try {
      await checkNetwork(signal);
      const latest = await readServe({ signal });
      if (record && !same(latest.config, record.serveConfig)) throw fail('SERVE_CHANGED');
      if (proxy && record) {
        if (`http://127.0.0.1:${proxy.port}` !== record.proxyOrigin) throw fail('PROXY_FAILED');
        let response; let identity;
        try {
          response = await requestSmall(record.proxyOrigin + IDENTITY_PATH, {
            headers: { Host: hostname }, signal, timeoutMs: Math.min(commandTimeoutMs, 2000), maxBytes: 4096,
          });
          identity = JSON.parse(response.body);
        } catch { throw fail(signal.aborted ? 'CANCELLED' : 'PROXY_FAILED'); }
        if (response.status !== 200 || identity?.service !== IDENTITY || identity?.host !== hostname) {
          throw fail('PROXY_FAILED');
        }
      } else if (enabled) {
        // Observation is never permission to acquire/recover a missing listener.
        throw fail('BACKEND_UNAVAILABLE');
      }
      if (signal.aborted) throw fail('CANCELLED');
      phase = enabled ? 'running' : inactivePhase;
    } catch (error) {
      if (error?.code !== 'CANCELLED') setError(error);
      phase = disposed ? 'disposed' : !enabled ? inactivePhase : error?.code === 'OFFLINE' ? 'offline'
        : ['SERVE_CONFLICT', 'SERVE_CHANGED', 'OWNERSHIP_UNVERIFIED', 'DNS_MISMATCH'].includes(lastError?.code) ? 'conflict' : 'error';
    } finally {
      lastCheckedAt = new Date().toISOString();
      if (activeAbort === abort) activeAbort = null;
      notify();
    }
    return snapshot();
  };
  const stop = async () => {
    lastError = null;
    // Close immediately, even if daemon state/CLI/storage is unresponsive.
    try { await stopProxy(); } catch (error) { setError(error); }
    try { await load(); await cleanupRoute(); } catch (error) { setError(error); }
    phase = disposed ? 'disposed' : 'paused'; notify(); return snapshot();
  };
  const enqueue = operation => {
    const result = queue.then(operation, operation);
    queue = result.catch(() => {}); return result;
  };
  const start = () => {
    if (disposed) return disposal || Promise.resolve(snapshot());
    enabled = true; return enqueue(activate);
  };
  const pause = () => {
    if (disposed) return disposal || Promise.resolve(snapshot());
    enabled = false; activeAbort?.abort(); return enqueue(stop);
  };
  const dispose = () => {
    if (!disposal) {
      disposed = true; enabled = false; activeAbort?.abort();
      disposal = enqueue(stop);
    }
    return disposal;
  };
  return Object.freeze({ start, resume: start, reconcile: () => enqueue(() => enabled && !disposed ? activate() : snapshot()),
    check: () => enqueue(check), status: snapshot, pause, dispose });
}
