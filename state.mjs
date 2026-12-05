const HOST_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:[a-z0-9-]+\.)*ts\.net$/;
function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join() === [...keys].sort().join();
}
export function validateOwnership(value) {
  if (!exactKeys(value, ['version', 'service', 'hostname', 'proxyOrigin', 'serveConfig']) || value.version !== 1 ||
      value.service !== 'dsh-remote-access-plugin-v1' || !HOST_RE.test(value.hostname) || typeof value.proxyOrigin !== 'string') throw new Error('Invalid remote-access ownership record.');
  let url;
  try { url = new URL(value.proxyOrigin); } catch { throw new Error('Invalid proxy origin.'); }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.origin !== value.proxyOrigin) throw new Error('Ownership must name one loopback proxy origin.');
  const config = value.serveConfig;
  if (!exactKeys(config, ['TCP', 'Web']) || !exactKeys(config.TCP, ['443']) || !exactKeys(config.TCP['443'], ['HTTPS']) || config.TCP['443'].HTTPS !== true ||
      !exactKeys(config.Web, [`${value.hostname}:443`]) || !exactKeys(config.Web[`${value.hostname}:443`], ['Handlers']) ||
      !exactKeys(config.Web[`${value.hostname}:443`].Handlers, ['/']) || !exactKeys(config.Web[`${value.hostname}:443`].Handlers['/'], ['Proxy']) ||
      config.Web[`${value.hostname}:443`].Handlers['/'].Proxy !== value.proxyOrigin) throw new Error('Ownership record is not a private root-only Serve route.');
  return structuredClone(value);
}
function validatePreference(value) {
  if (!exactKeys(value, ['enabled']) || typeof value.enabled !== 'boolean') throw new Error('Invalid remote-access preference.');
  return { enabled: value.enabled };
}
// DomainSpec's public structural contract accepts parse-capable record schemas.
// All values are also explicitly validated before put(), which does not validate writes.
export const stateSpec = Object.freeze({
  name: 'desktop_tailnet', version: 1,
  tables: {
    ownership: { valueSchema: { parse: validateOwnership } },
    preferences: { valueSchema: { parse: validatePreference } },
  },
});
export async function openPluginState(storageDomain) {
  const domain = await storageDomain.open(stateSpec);
  const owned = domain.table('ownership');
  const preferences = domain.table('preferences');
  return {
    ownedState: {
      load: async () => owned.get('current') || null,
      save: async record => { await owned.put('current', validateOwnership(record)); },
      clear: async () => { await owned.delete('current'); },
    },
    enabled: () => preferences.get('access')?.enabled ?? false,
    setEnabled: async enabled => { await preferences.put('access', validatePreference({ enabled })); },
    close: () => domain.close(),
  };
}
