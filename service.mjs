const PREFERENCE_ERROR = Object.freeze({ code: 'PREFERENCE_SAVE_FAILED',
  message: 'The current access state is safe, but its restart preference could not be saved. If access was paused, it is closed now but may start again after restarting DSH.' });

// Serialize preference transitions, while a pause takes effect immediately even
// when a slow preference write or a network activation is already in flight.
export function createAccessService({ state, controller, pairing, hostname }) {
  let enabled = state.enabled();
  let preferenceError = null;
  let intent = 0;
  let disposed = false;
  let queue = Promise.resolve();
  let disposal;
  const status = () => {
    const snapshot = controller.status();
    const lastError = snapshot.lastError || preferenceError;
    return { ...snapshot, enabled: enabled && !disposed, lastError,
      preferenceError, message: [snapshot.lastError?.message, preferenceError?.message].filter(Boolean).join(' '),
      publicUrl: snapshot.publicUrl || snapshot.url || `https://${hostname}/`,
      pairingPolicy: 'one-use-5-minutes-full-owner', requiresTailscale: true };
  };
  const enqueue = work => {
    const result = queue.then(() => { if (disposed) return status(); return work(); });
    queue = result.catch(() => {});
    return result;
  };
  const pause = () => {
    if (disposed) return disposal || Promise.resolve(status());
    const version = ++intent;
    enabled = false;
    pairing.revoke();
    // This call aborts an in-flight activation before waiting for disk I/O.
    const stopped = controller.pause();
    return enqueue(async () => {
      await stopped;
      if (disposed || version !== intent) return status();
      try { await state.setEnabled(false); preferenceError = null; }
      catch { preferenceError = PREFERENCE_ERROR; }
      return status();
    });
  };
  const resume = () => {
    if (disposed) return disposal || Promise.resolve(status());
    const version = ++intent;
    return enqueue(async () => {
      // Do not enable a route if its persistence prerequisite fails.
      try { await state.setEnabled(true); preferenceError = null; }
      catch { preferenceError = PREFERENCE_ERROR; return status(); }
      if (disposed || version !== intent) return status();
      enabled = true;
      await controller.resume();
      return status();
    });
  };
  const reconcile = () => enqueue(async () => {
    if (enabled) await controller.reconcile();
    return status();
  });
  const check = async () => {
    if (!disposed) await controller.check();
    return status();
  };
  const dispose = () => {
    if (!disposal) {
      disposed = true; enabled = false; ++intent; pairing.dispose();
      const stopped = controller.dispose();
      disposal = (async () => { await queue; await stopped; })();
    }
    return disposal;
  };
  return Object.freeze({ status, check, pause, resume, reconcile, dispose });
}
