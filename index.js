import { createRemoteAccessController } from './controller.mjs';
import { createPairingManager, NO_STORE } from './pairing.mjs';
import { openPluginState } from './state.mjs';
import { createAccessService } from './service.mjs';

export const name = 'local-remote-access';
export const inject = ['webServer', 'connection', 'storageDomain', 'tools'];
export const API = '/api/local-remote-access';

export function normalizeConfig(raw = {}) {
  const hostname = raw.hostname;
  const tailscalePath = raw.tailscalePath;
  if (typeof hostname !== 'string' || !/^[a-z0-9][a-z0-9.-]*\.ts\.net$/.test(hostname) || hostname.includes('..')) throw new Error('remote-access: hostname must be a Tailscale DNS name.');
  if (typeof tailscalePath !== 'string' || !tailscalePath.startsWith('/') || tailscalePath.includes('\0')) throw new Error('remote-access: tailscalePath must be an absolute executable path.');
  if (raw.legacyTakeover !== undefined && typeof raw.legacyTakeover !== 'boolean') throw new Error('remote-access: legacyTakeover must be boolean.');
  return { hostname, tailscalePath, legacyTakeover: raw.legacyTakeover === true };
}
function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...NO_STORE, 'content-type': 'application/json; charset=utf-8' } });
}
export function browserOnly(connection, request) {
  const admission = connection.admit({ headers: request.headers });
  return !('rejection' in admission) && admission.peer === connection.browserPeer;
}
export async function readSmallObject(request) {
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) throw new Error('JSON body required.');
  const text = await request.text();
  if (text.length > 2048) throw new Error('Request too large.');
  const value = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON object required.');
  return value;
}

export function controlTool(service) {
  return {
    name: 'remote_access_control',
    description: 'Inspect private Tailscale remote access and aggregate local-proxy diagnostics, or pause it. Diagnostics do not measure phone end-to-end latency. Device pairing and enabling access are user-only actions in the Remote access page. Never returns login credentials.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['status', 'pause'] } }, required: ['action'], additionalProperties: false },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    isConcurrencySafe: args => args?.action === 'status',
    async execute(args, exec) {
      if (!args || Object.keys(args).length !== 1 || !['status', 'pause'].includes(args.action)) throw new Error('Only status and pause are available to agents.');
      exec.signal.throwIfAborted();
      const value = args.action === 'status' ? await service.check() : await service.pause();
      exec.signal.throwIfAborted();
      return value;
    },
  };
}

// Exported for headless unit testing with a fake application context; no DOM or
// browser impersonation is used. Exact Fetch registrations are owner-only in DSH.
export function installRoutes(ctx, service, pairing) {
  const register = (path, methods, handler) => ctx.connection.fetch.register({
    path: API + path, methods, requestBody: 'buffered',
    fetch: async request => {
      try { return await handler(request); }
      catch { return json({ error: 'The operation could not complete. Refresh status and retry.', code: 'OPERATION_FAILED' }, 400); }
    },
  });
  register('/status', ['GET'], async () => json(await service.check()));
  register('/pause', ['POST'], async request => { await readSmallObject(request); return json(await service.pause()); });
  for (const [path, operation] of [['/resume', () => service.resume()], ['/reconcile', () => service.reconcile()]]) {
    register(path, ['POST'], async request => {
      if (!browserOnly(ctx.connection, request)) return json({ error: 'This action is available only to the signed-in browser owner.' }, 403);
      await readSmallObject(request);
      return json(await operation());
    });
  }
  register('/pair', ['POST'], async request => {
    if (!browserOnly(ctx.connection, request)) return json({ error: 'Pairing requires the signed-in browser owner.' }, 403);
    const body = await readSmallObject(request);
    if (body.confirmOwnerAccess !== true) return json({ error: 'Confirm full owner access before pairing.' }, 400);
    return json(pairing.create());
  });
  register('/unpair', ['POST'], async request => {
    if (!browserOnly(ctx.connection, request)) return json({ error: 'Pairing requires the signed-in browser owner.' }, 403);
    const { id } = await readSmallObject(request);
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return json({ error: 'A pairing id is required.' }, 400);
    return json({ revoked: pairing.revoke(id) });
  });
}

export async function apply(ctx, rawConfig = {}) {
  const config = normalizeConfig(rawConfig);
  await ctx.effect(async () => {
    const state = await openPluginState(ctx.storageDomain);
    let controller, pairing, service;
    let disposed = false;
    const cleanup = async () => {
      if (disposed) return;
      disposed = true;
      try {
        if (service) await service.dispose();
        else { pairing?.dispose(); if (controller) await controller.dispose(); }
      } finally { await state.close(); }
    };
    try {
      const backend = () => ctx.webServer.getOrigin();
      pairing = createPairingManager({ hostname: config.hostname, getBackendOrigin: backend,
        getAuthenticatedUrl: origin => ctx.connection.authenticatedUrl(new URL('/', origin).href),
        canPair: () => !disposed && service?.status().enabled && controller?.status().phase === 'running' });
      controller = createRemoteAccessController({ ...config, getBackendOrigin: backend,
        ownedState: state.ownedState, handleRequest: pairing.handleRequest });
      service = createAccessService({ state, controller, pairing, hostname: config.hostname });
      // Pairing secrets and credential generation are deliberately NOT exposed
      // through this Host service or model tools.
      ctx.provide('localRemoteAccess', service);
      installRoutes(ctx, service, pairing);
      ctx.tools.register(controlTool(service));
      if (state.enabled()) await controller.start(); else await controller.pause();
      return cleanup;
    } catch {
      await cleanup();
      throw new Error('Remote access plugin initialization failed; no credentials were logged.');
    }
  }, 'local-remote-access: private proxy and durable ownership');
}
