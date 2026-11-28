#!/usr/bin/env node
/**
 * Flare Mobile Native SDK Bootstrapper & Production Readiness Doctor
 * - `--doctor`: Verifies Android & iOS production manifests, assets, permissions, EAS profiles, and bundle config.
 * - `--install`: Installs pinned Expo SDK 52 + React Native 0.76 New Architecture dependencies for local/EAS builds.
 */

import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = resolve(__dirname, '..');

const EXPO_SDK_PACKAGES = [
  'expo@~52.0.0',
  'react@18.3.1',
  'react-native@0.76.6',
  'expo-status-bar@~2.0.0',
  'react-native-safe-area-context@4.12.0',
  'expo-haptics@~14.0.0',
  'expo-secure-store@~14.0.0',
  'expo-av@~15.0.0',
  'expo-camera@~16.0.0',
  'expo-image-picker@~16.0.0',
  'expo-location@~18.0.0',
  'expo-notifications@~0.29.0',
];

export function runMobileProductionDoctor(mobileDir = MOBILE_ROOT) {
  const checks = [];
  const appJsonPath = resolve(mobileDir, 'app.json');
  const easJsonPath = resolve(mobileDir, 'eas.json');
  const logoAssetPath = resolve(mobileDir, 'assets/logo.png');
  const talksAssetPath = resolve(mobileDir, 'assets/chat-icon.png');
  const metroPath = resolve(mobileDir, 'metro.config.cjs');
  const babelPath = resolve(mobileDir, 'babel.config.cjs');

  if (!existsSync(appJsonPath)) throw new Error('Missing apps/mobile/app.json');
  if (!existsSync(easJsonPath)) throw new Error('Missing apps/mobile/eas.json');
  if (!existsSync(logoAssetPath)) throw new Error('Missing apps/mobile/assets/logo.png');
  if (!existsSync(talksAssetPath)) throw new Error('Missing apps/mobile/assets/chat-icon.png');
  if (!existsSync(metroPath)) throw new Error('Missing apps/mobile/metro.config.cjs');
  if (!existsSync(babelPath)) throw new Error('Missing apps/mobile/babel.config.cjs');

  const appCfg = JSON.parse(readFileSync(appJsonPath, 'utf8')).expo;
  const easCfg = JSON.parse(readFileSync(easJsonPath, 'utf8'));

  checks.push({
    target: 'Architecture',
    ok: appCfg.newArchEnabled === true && appCfg.jsEngine === 'hermes',
    detail: `NewArch=${appCfg.newArchEnabled}, Engine=${appCfg.jsEngine}`,
  });
  checks.push({
    target: 'iOS App Store Manifest',
    ok:
      appCfg.ios?.bundleIdentifier === 'app.flare.sovereign' &&
      appCfg.ios?.infoPlist?.ITSAppUsesNonExemptEncryption === false &&
      Boolean(appCfg.ios?.infoPlist?.NSCameraUsageDescription) &&
      Boolean(appCfg.ios?.infoPlist?.NSMicrophoneUsageDescription),
    detail: `Bundle=${appCfg.ios?.bundleIdentifier}, LiveActivities=${appCfg.ios?.infoPlist?.NSSupportsLiveActivities}`,
  });
  checks.push({
    target: 'Android Play Store Manifest',
    ok:
      appCfg.android?.package === 'app.flare.sovereign' &&
      appCfg.android?.edgeToEdgeEnabled === true &&
      appCfg.android?.softwareKeyboardLayoutMode === 'resize' &&
      Array.isArray(appCfg.android?.blockedPermissions) &&
      appCfg.android.blockedPermissions.includes('android.permission.READ_CONTACTS'),
    detail: `Package=${appCfg.android?.package}, EdgeToEdge=${appCfg.android?.edgeToEdgeEnabled}, Keyboard=${appCfg.android?.softwareKeyboardLayoutMode}`,
  });
  checks.push({
    target: 'EAS Build Profiles (APK + AAB + IPA)',
    ok:
      easCfg.build?.preview?.android?.buildType === 'apk' &&
      easCfg.build?.production?.android?.buildType === 'app-bundle' &&
      easCfg.build?.production?.autoIncrement === true,
    detail: 'preview=APK, production=AAB/IPA (autoIncrement)',
  });

  const failed = checks.filter((c) => !c.ok);
  return { ok: failed.length === 0, checks };
}

const isCli =
  process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isCli) {
  const args = new Set(process.argv.slice(2));
  const report = runMobileProductionDoctor();
  for (const c of report.checks) {
    console.log(`[FLARE-MOBILE-DOCTOR] ${c.ok ? 'PASS' : 'FAIL'} | ${c.target}: ${c.detail}`);
  }
  if (!report.ok) process.exit(1);

  if (args.has('--install')) {
    console.log('[FLARE-MOBILE-SETUP] Installing Expo SDK 52 + React Native 0.76 packages...');
    execSync(`npm install --no-save ${EXPO_SDK_PACKAGES.join(' ')}`, {
      cwd: MOBILE_ROOT,
      stdio: 'inherit',
    });
  }
}
