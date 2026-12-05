import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { normalizeConfig } from './index.js';
import { openPluginState, stateSpec } from './state.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = name => readFileSync(join(root, name), 'utf8');

test('release identity matches the manifest, loader and disabled configure-first row', () => {
  const manifest = JSON.parse(read('package.json'));
  assert.equal(manifest.name, 'dsh-desktop-tailnet');
  assert.equal(manifest.private, true);
  assert.equal(manifest.engines.dsh, '0.2.2-rc.5');
  assert.equal(manifest.license, 'MIT');
  assert.match(read('client.js'), /id: 'dsh-desktop-tailnet'/);
  assert.match(read('cordis.patch.yml'), /name: dsh-desktop-tailnet\n\s+disabled: true/);
  assert.match(read('cordis.patch.yml'), /hostname: ''\n\s+tailscalePath: ''\n\s+legacyTakeover: false/);
  assert.doesNotMatch(read('cordis.patch.yml'), /typert-gateway|websocketHeartbeat|id: connection|trustedHosts:/);
  assert.equal(stateSpec.name, 'desktop_tailnet');
  assert.throws(() => normalizeConfig({ hostname: '', tailscalePath: '' }));
});

test('empty release storage does not inherit local predecessor preferences or enable access', async () => {
  const tables = new Map();
  const state = await openPluginState({ open: async spec => {
    assert.equal(spec.name, 'desktop_tailnet');
    return {
      table(name) {
        if (!tables.has(name)) tables.set(name, new Map());
        const data = tables.get(name);
        return { get: key => data.get(key), put: async (key, value) => data.set(key, value), delete: async key => data.delete(key) };
      },
      close: async () => {},
    };
  } });
  assert.equal(state.enabled(), false);
  await state.setEnabled(true);
  assert.equal(state.enabled(), true);
  await state.close();
});

test('both READMEs document an opt-in heartbeat trial without applying it', () => {
  for (const file of ['README.md', 'README.zh.md']) {
    const text = read(file);
    assert.match(text, /websocketHeartbeatIntervalMs: 2000/);
    assert.match(text, /websocketHeartbeatIntervalMs: 10000/);
    assert.match(text, /A\/B/);
    assert.match(text, /typert-gateway/);
    assert.match(text, /0\.2\.2-rc\.5/);
  }
  assert.match(read('README.md'), /Do not hot-reload the Gateway/);
  assert.match(read('README.zh.md'), /不要在运行中的工作会话里热重载 Gateway/);
  assert.doesNotMatch(read('cordis.patch.yml'), /websocketHeartbeatIntervalMs|typert-gateway/);
});

test('inlined client dictionaries exactly match the shipped translations', () => {
  const source = read('client.js');
  const start = source.indexOf('const DICTIONARIES = ') + 'const DICTIONARIES = '.length;
  const end = source.indexOf(';\n    const PHASES', start);
  assert.ok(start > 0 && end > start);
  const dictionaries = JSON.parse(source.slice(start, end));
  for (const locale of ['en', 'zh']) assert.deepEqual(dictionaries[locale], JSON.parse(read(`locale/${locale}.json`)).ui);
});
