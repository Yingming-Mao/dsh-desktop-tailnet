// Fixed-size, in-memory observations of the LOCAL proxy segment only.
// Aggregate storage accepts no URLs, headers, credentials, error messages, or
// message contents. The separate classifier only inspects a transient prefix.
const MAX = Number.MAX_SAFE_INTEGER;
const positive = value => Number.isFinite(value) && value > 0 ? Math.min(value, MAX) : 0;
const add = (object, key, value = 1) => { object[key] = Math.min(MAX, object[key] + positive(value)); };
const timing = () => ({ count: 0, totalMs: 0, maxMs: 0, lastMs: 0 });
const sample = (summary, value) => {
  const ms = positive(value);
  add(summary, 'count'); add(summary, 'totalMs', ms);
  summary.maxMs = Math.max(summary.maxMs, ms); summary.lastMs = ms;
};
const statusCode = value => Number.isInteger(value) && value >= 100 && value <= 599 ? value : null;
const httpSummary = () => ({ requests: 0, active: 0, completed: 0, aborted: 0, shutdown: 0, errors: 0,
  requestBytes: 0, responseBytes: 0,
  statuses: { '1xx': 0, '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0, other: 0 },
  firstByteMs: timing(), durationMs: timing() });
const CLOSE_REASONS = ['client_close', 'backend_close', 'upstream_error', 'handshake_rejected', 'proxy_shutdown'];

// A transient prefix check, not a stored per-route dimension. In particular,
// API session ids and file paths can never become keys in an observation.
export function classifyHttpRequest(target) {
  if (typeof target !== 'string') return 'other';
  const path = target.split('?', 1)[0];
  if (path === '/api' || path.startsWith('/api/')) return 'api';
  if (path.startsWith('/assets/') || (path.startsWith('/plugins/') && path !== '/plugins/events') ||
      ['/favicon.svg', '/favicon-dark.svg', '/apple-touch-icon.png', '/manifest.webmanifest'].includes(path)) return 'static';
  return 'other';
}

export function createProxyDiagnostics({ now = () => performance.now() } = {}) {
  const since = now();
  let closed = false;
  const http = { static: httpSummary(), api: httpSummary(), other: httpSummary() };
  const websocket = { attempted: 0, pending: 0, opened: 0, active: 0, closed: 0, rejected: 0, errors: 0,
    upstreamBytes: 0, downstreamBytes: 0, lastNon101Status: null, handshakeMs: timing(),
    closes: Object.fromEntries(CLOSE_REASONS.map(reason => [reason, 0])) };
  const requests = new Set();
  const tunnels = new Set();
  function beginHttp(kind, started = now()) {
    const summary = http[['static', 'api', 'other'].includes(kind) ? kind : 'other'];
    let done = false, errored = false, firstByte = false, responseStatus = null;
    add(summary, 'requests'); add(summary, 'active');
    const ticket = {
      requestBytes(bytes) { if (!done) add(summary, 'requestBytes', bytes); },
      responseBytes(bytes) { if (!done) add(summary, 'responseBytes', bytes); },
      headers(status) {
        if (done || firstByte) return;
        responseStatus = statusCode(status);
        firstByte = true; sample(summary.firstByteMs, now() - started);
      },
      error() { if (!done && !errored) { errored = true; add(summary, 'errors'); } },
      finish(reason = 'completed', status) {
        if (done) return;
        done = true; requests.delete(ticket); summary.active--;
        add(summary, reason === 'completed' ? 'completed' : 'aborted');
        if (reason === 'shutdown') add(summary, 'shutdown');
        const code = statusCode(status) ?? responseStatus;
        add(summary.statuses, code === null ? 'other' : `${Math.floor(code / 100)}xx`);
        sample(summary.durationMs, now() - started);
      },
    };
    requests.add(ticket);
    if (closed) ticket.finish('shutdown');
    return ticket;
  }
  function beginWebSocket(readBytes, started = now()) {
    let done = false, opened = false, errored = false, observedUp = 0, observedDown = 0;
    add(websocket, 'attempted'); add(websocket, 'pending');
    const ticket = {
      sampleBytes() {
        if (done || !opened) return;
        // readBytes reads socket byte counters, not application frames. The only
        // retained per-active-tunnel data are sockets and numeric baselines.
        const bytes = readBytes();
        const up = positive(bytes.upstream), down = positive(bytes.downstream);
        add(websocket, 'upstreamBytes', Math.max(0, up - observedUp));
        add(websocket, 'downstreamBytes', Math.max(0, down - observedDown));
        observedUp = Math.max(observedUp, up); observedDown = Math.max(observedDown, down);
      },
      open() {
        if (done || opened) return;
        opened = true; websocket.pending--; add(websocket, 'opened'); add(websocket, 'active');
        sample(websocket.handshakeMs, now() - started);
      },
      reject(status) {
        if (done || opened) return;
        const code = statusCode(status);
        websocket.lastNon101Status = code === 101 ? null : code;
        add(websocket, 'rejected'); ticket.finish('handshake_rejected');
      },
      error() { if (!done && !errored) { errored = true; add(websocket, 'errors'); } },
      finish(reason) {
        if (done) return;
        ticket.sampleBytes(); done = true; tunnels.delete(ticket);
        if (opened) { websocket.active--; add(websocket, 'closed'); }
        else websocket.pending--;
        add(websocket.closes, CLOSE_REASONS.includes(reason) ? reason : 'upstream_error');
      },
    };
    tunnels.add(ticket);
    if (closed) ticket.finish('proxy_shutdown');
    return ticket;
  }
  return Object.freeze({
    beginHttp, beginWebSocket,
    snapshot() {
      for (const ticket of tunnels) ticket.sampleBytes();
      return structuredClone({ version: 1, scope: 'local-proxy-only', closed,
        uptimeMs: positive(now() - since), http, websocket });
    },
    shutdown() {
      if (closed) return;
      closed = true;
      for (const ticket of requests) ticket.finish('shutdown');
      for (const ticket of tunnels) ticket.finish('proxy_shutdown');
    },
  });
}
