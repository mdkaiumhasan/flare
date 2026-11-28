export * from './native-engine.js';
export * from './viral-targets.js';
export * from './mobile-ui-ux.js';
export * from './mobile-app-client.js';
export * from './live-api-client.js';
export * from './ui/index.js';

// Auto-register root component with Expo / React Native if executing on mobile
try {
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  if (
    typeof (g as any).__fbBatchedBridge !== 'undefined' ||
    typeof (g as any).nativeCallSyncHook !== 'undefined' ||
    typeof (g as any).expo !== 'undefined'
  ) {
    const { registerRootComponent } = require('expo');
    const { FlareExpoRoot } = require('./ui/FlareMobileApp.js');
    registerRootComponent(FlareExpoRoot);
  }
} catch {
  // Silent fallback in test environments
}
