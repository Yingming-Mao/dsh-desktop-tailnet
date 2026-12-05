// A bounded public-source inventory guard, not a comprehensive secret scanner.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const excluded = new Set(['.git', 'node_modules', 'coverage']);
const expected = new Set([
  '.gitignore', '.github/workflows/test.yml', 'package.json', 'cordis.patch.yml', 'index.js', 'controller.mjs',
  'pairing.mjs', 'state.mjs', 'service.mjs', 'diagnostics.mjs', 'client.js', 'icon.svg', 'locale/en.json', 'locale/zh.json',
  'controller.test.mjs', 'plugin.test.mjs', 'service.test.mjs', 'diagnostics.test.mjs', 'runtime-contract.test.mjs',
  'release.test.mjs', 'scripts/check-release.mjs', 'README.md', 'README.zh.md', 'LICENSE', 'SECURITY.md',
  'CHANGELOG.md', 'CONTRIBUTING.md', 'RELEASE_CHECKLIST.md', 'RELATED_PROJECTS.md', 'THIRD_PARTY_NOTICES.md',
  'vendor/package/dist/qrcode.mjs',
]);
const files = [];
function visit(directory) {
  for (const name of readdirSync(directory)) {
    if (excluded.has(name)) continue;
    const path = join(directory, name);
    const stat = lstatSync(path);
    assert.ok(!stat.isSymbolicLink(), 'Do not distribute symlinks.');
    if (stat.isDirectory()) visit(path); else files.push(relative(root, path).split(sep).join('/'));
  }
}
visit(root);
assert.deepEqual(new Set(files), expected, 'Unexpected/missing release files; review inventory before distributing.');
for (const name of files) {
  const text = readFileSync(join(root, name), 'utf8');
  assert.ok(!/\/Users\/[A-Za-z0-9._-]+\//.test(text), `Personal absolute path in ${name}`);
  assert.ok(!/\.tail\d{4,}\.ts\.net/.test(text), `Deployment-specific tailnet in ${name}`);
  assert.ok(!/-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----/.test(text), `Private key in ${name}`);
  if (name.endsWith('.md')) {
    for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
      const target = match[1].replace(/^<|>$/g, '').split('#')[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      const path = resolve(dirname(join(root, name)), target);
      assert.ok(path.startsWith(root + sep), `Documentation leaves the release directory: ${name}`);
      assert.ok(lstatSync(path).isFile(), `Missing local doc target in ${name}`);
    }
  }
}
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
assert.equal(manifest.private, true, 'The source preview must remain protected from accidental npm publication.');
assert.equal(manifest.name, 'dsh-desktop-tailnet');
assert.equal(manifest.scripts?.postinstall, undefined);
assert.equal(manifest.dependencies, undefined);
const runtime = ['index.js', 'controller.mjs', 'diagnostics.mjs', 'pairing.mjs', 'state.mjs', 'service.mjs', 'client.js', 'cordis.patch.yml', 'icon.svg', 'vendor/package/dist/qrcode.mjs'];
for (const name of runtime) assert.ok(manifest.files.includes(name), `Missing runtime file in package files: ${name}`);
console.log(JSON.stringify({ files: files.length, private: true, manifestIdentity: manifest.name,
  runtimeSha256: Object.fromEntries(runtime.map(name => [name, createHash('sha256').update(readFileSync(join(root, name))).digest('hex')])) }, null, 2));
