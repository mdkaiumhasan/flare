/**
 * Metro bundler shim for node:perf_hooks
 * Falls back to Date.now() on React Native / Hermes.
 */
'use strict';

const performance = {
  now() {
    if (typeof globalThis.performance !== 'undefined' && typeof globalThis.performance.now === 'function') {
      return globalThis.performance.now();
    }
    return Date.now();
  },
  timeOrigin: Date.now(),
};

export { performance };
export default { performance };
