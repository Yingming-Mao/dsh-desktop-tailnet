import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { stateSpec } from './state.mjs';
import { controlTool } from './index.js';

// Load the installed public helper APIs, without activating a profile or plugin,
// so installation contracts are tested as well as isolated behavioral fixtures.
const anchor = process.env.DSH_INSTALL_DIR;
test('installed DSH accepts the actual storage-domain declaration', { skip: !anchor }, async () => {
  const require = createRequire(join(anchor, 'package.json'));
  const { defineDomain } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-storage-domain')).href);
  assert.equal(defineDomain(stateSpec), stateSpec);
  assert.throws(() => defineDomain({ ...stateSpec, name: 'local-remote-access' }));
});

test('installed DSH validates the raw agent tool schema and blocks pairing actions', { skip: !anchor }, async () => {
  const require = createRequire(join(anchor, 'package.json'));
  const tools = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools')).href);
  const tool = controlTool({});
  assert.equal(typeof tools.assertSupportedJsonSchema, 'function');
  tools.assertSupportedJsonSchema(tool.parameters);
  tools.assertSupportedJsonSchema(tool.output.schema);
  assert.deepEqual(tool.parameters.properties.action.enum, ['status', 'pause']);
});
