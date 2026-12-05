import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { qrcode } from './vendor/package/dist/qrcode.mjs';

export const PAIR_PATH = '/_dsh_remote_pair';
export const NO_STORE = { 'cache-control': 'no-store, max-age=0', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };

export function encodeQr(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
}

export function secureAuthCookies(values) {
  return [].concat(values || []).filter(value => typeof value === 'string' && /^dsh-auth-[A-Za-z0-9_-]+=/.test(value))
    .map(value => {
      const parts = value.split(';').map(part => part.trim());
      return [parts[0], ...parts.slice(1).filter(part => !/^(?:secure(?:=|$)|path=|domain=)/i.test(part)), 'Path=/', 'Secure'].join('; ');
    });
}

// Only the verified current loopback listener receives the process credential.
// Do not follow redirects, write a cookie jar, log errors, or expose its URL.
export function exchangeLocalCookie(authenticatedUrl, backendOrigin, hostname, signal) {
  let url, backend;
  try { url = new URL(authenticatedUrl); backend = new URL(backendOrigin); }
  catch { return Promise.reject(new Error('Local authentication URL is invalid.')); }
  const tokens = url.searchParams.getAll('token');
  if (backend.protocol !== 'http:' || backend.hostname !== '127.0.0.1' || !backend.port || backend.username || backend.password ||
      backend.search || backend.hash || backend.pathname !== '/' || url.origin !== backend.origin || url.pathname !== '/' || url.hash ||
      url.username || url.password || [...url.searchParams.keys()].join() !== 'token' || tokens.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(tokens[0])) {
    return Promise.reject(new Error('Refusing an unrecognized local authentication endpoint.'));
  }
  return new Promise((resolve, reject) => {
    const request = http.get(url, { headers: { Host: hostname }, agent: false, signal }, response => {
      const cookies = secureAuthCookies(response.headers['set-cookie']);
      response.resume();
      if (response.statusCode !== 303 || !cookies.length || cookies.some(cookie => !/;\s*HttpOnly(?:;|$)/i.test(cookie))) {
        reject(new Error('DSH authentication did not issue a browser cookie.'));
      } else resolve(cookies);
    });
    request.setTimeout(8000, () => request.destroy());
    request.on('error', () => reject(new Error('Local authentication exchange failed.')));
  });
}

export function createPairingManager({ hostname, getBackendOrigin, getAuthenticatedUrl,
  canPair = () => true, ttlMs = 300000, now = Date.now, exchange = exchangeLocalCookie, renderQr = encodeQr }) {
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:[a-z0-9-]+\.)*ts\.net$/.test(hostname)) throw new Error('A Tailscale HTTPS hostname is required.');
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1000 || ttlMs > 300000) throw new Error('Pairing lifetime must be at most five minutes.');
  let current;
  let disposed = false;
  const pending = new Set();
  const equal = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  function revoke(id) {
    if (current && (id === undefined || current.id === id)) { current = undefined; return true; }
    return false;
  }
  function create() {
    if (disposed || !canPair()) throw new Error('Remote access must be running before pairing a device.');
    const code = randomBytes(32).toString('base64url');
    const id = randomUUID();
    const expiresAt = now() + ttlMs;
    const url = `https://${hostname}${PAIR_PATH}?code=${code}`;
    const svg = renderQr(url);
    current = { id, code, expiresAt };
    return { id, url, svg, expiresAt, warning: 'This one-use link grants full owner access. Share only with your own trusted device.' };
  }
  function writeFailure(res, status = 401) {
    res.writeHead(status, { ...NO_STORE, 'content-type': 'text/plain; charset=utf-8' });
    res.end('配对链接无效、已使用或已过期。请在 DSH「远程访问」中生成新的配对二维码。\nPairing link invalid, used, or expired. Create a new link in DSH Remote access.\n');
  }
  async function handleRequest(req, res) {
    let url;
    try { url = new URL(req.url || '/', 'http://placeholder.invalid'); } catch { return false; }
    if (url.pathname !== PAIR_PATH) return false;
    const host = String(req.headers.host || '').toLowerCase();
    if (req.method !== 'GET' || (host !== hostname && host !== `${hostname}:443`)) { writeFailure(res, 405); return true; }
    const codes = url.searchParams.getAll('code');
    if (disposed || !canPair() || !current || now() >= current.expiresAt || codes.length !== 1 ||
        [...url.searchParams.keys()].join() !== 'code' || !/^[A-Za-z0-9_-]{43}$/.test(codes[0]) || !equal(codes[0], current.code)) {
      if (current && now() >= current.expiresAt) current = undefined;
      writeFailure(res); return true;
    }
    // Reserve before awaiting: concurrent requests cannot redeem the same code.
    current = undefined;
    const abort = new AbortController();
    pending.add(abort);
    const cancel = () => { if (!res.writableEnded) abort.abort(); };
    req.once('aborted', cancel);
    res.once('close', cancel);
    try {
      const backendOrigin = await getBackendOrigin();
      const authenticationUrl = await getAuthenticatedUrl(backendOrigin);
      const cookies = await exchange(authenticationUrl, backendOrigin, hostname, abort.signal);
      if (disposed || abort.signal.aborted || !canPair()) throw new Error('Pairing stopped.');
      res.writeHead(303, { ...NO_STORE, location: '/', 'set-cookie': cookies });
      res.end();
    } catch {
      if (!res.destroyed && !res.headersSent) writeFailure(res, 503);
      else res.destroy();
    } finally {
      pending.delete(abort);
      req.off('aborted', cancel); res.off('close', cancel);
    }
    return true;
  }
  return { create, revoke, handleRequest, dispose() { disposed = true; current = undefined; for (const abort of pending) abort.abort(); } };
}
