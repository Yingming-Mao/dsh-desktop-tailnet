import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccessService } from './service.mjs';
const HOST = 'desktop.test-tailnet.ts.net';
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
function fixture(overrides = {}) {
  const calls = [];
  let phase = 'running';
  const state = { enabled: () => true, setEnabled: async value => { calls.push(['save', value]); }, ...overrides.state };
  const controller = {
    status: () => ({ phase, enabled: phase === 'running', hostname: HOST, lastError: null }),
    check: async () => { calls.push(['check']); },
    pause: async () => { calls.push(['pause']); phase = 'paused'; },
    resume: async () => { calls.push(['resume']); phase = 'running'; },
    reconcile: async () => { calls.push(['reconcile']); },
    dispose: async () => { calls.push(['dispose']); phase = 'disposed'; }, ...overrides.controller,
  };
  const pairing = { revoke: () => calls.push(['revoke']), dispose: () => calls.push(['pair-dispose']) };
  return { service: createAccessService({ state, controller, pairing, hostname: HOST }), calls };
}

test('pause disables current access even if durable preference saving fails', async () => {
  const { service, calls } = fixture({ state: { setEnabled: async () => { calls.push(['save-failed']); throw new Error('sensitive raw error'); } } });
  const stopping = service.pause();
  assert.equal(service.status().enabled, false);
  assert.deepEqual(calls, [['revoke'], ['pause']]); // Before any await/disk.
  const status = await stopping;
  assert.equal(status.phase, 'paused'); assert.equal(status.enabled, false);
  assert.equal(status.preferenceError.code, 'PREFERENCE_SAVE_FAILED');
  assert.doesNotMatch(JSON.stringify(status), /sensitive raw/);
});

test('a late preference write cannot resume after a newer pause intention', async () => {
  const waiting = deferred(), entered = deferred();
  const { service, calls } = fixture({ state: { enabled: () => false, setEnabled: async value => {
    calls.push(['save', value]); if (value) { entered.resolve(); await waiting.promise; }
  } } });
  const starting = service.resume(); await entered.promise;
  const stopping = service.pause();
  assert.ok(calls.some(([name]) => name === 'pause'));
  assert.equal(service.status().enabled, false);
  waiting.resolve(); await starting; await stopping;
  assert.equal(calls.filter(([name]) => name === 'resume').length, 0);
  assert.equal(service.status().enabled, false);
  assert.deepEqual(calls.at(-1), ['save', false]);
});

test('dispose aborts controller before waiting for a pending preference write', async () => {
  const waiting = deferred(), entered = deferred();
  const { service, calls } = fixture({ state: { enabled: () => false, setEnabled: async () => { entered.resolve(); await waiting.promise; } } });
  const starting = service.resume(); await entered.promise;
  const stopping = service.dispose();
  assert.ok(calls.some(([name]) => name === 'dispose'));
  assert.ok(calls.some(([name]) => name === 'pair-dispose'));
  assert.equal(service.status().enabled, false);
  waiting.resolve(); await starting; await stopping;
  assert.equal(calls.filter(([name]) => name === 'resume').length, 0);
  assert.equal(service.status().phase, 'disposed');
});

test('resume does not open access if saving its preference fails', async () => {
  const { service, calls } = fixture({ state: { enabled: () => false, setEnabled: async () => { throw new Error('disk error'); } },
    controller: { status: () => ({ phase: 'paused', lastError: null }) } });
  const result = await service.resume();
  assert.equal(result.enabled, false);
  assert.equal(result.preferenceError.code, 'PREFERENCE_SAVE_FAILED');
  assert.equal(calls.filter(([name]) => name === 'resume').length, 0);
});

test('status is a snapshot while check performs only the read-only health operation', async () => {
  const { service, calls } = fixture();
  service.status(); assert.deepEqual(calls, []);
  await service.check(); assert.deepEqual(calls, [['check']]);
});
