import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MobileSkiaRadarController,
  MobileVisionCameraController,
  MobileCoreHapticsController,
  IosInstantAppClipController,
  IosDynamicIslandController,
} from './index.js';

test('11.2 apps/mobile: 120fps Skia Radar, VisionCamera Freshness, CoreHaptics Orb', () => {
  // 120fps Skia Hex Radar
  const radar = new MobileSkiaRadarController(30.2672, -97.7431);
  const state = radar.updatePosition(30.2675, -97.7435);
  assert.equal(state.targetFps, 120);
  assert.equal(state.isTrackingLocation, true);
  assert.ok(state.currentCell.cellId.startsWith('fh3:r9:'));

  const vertices = radar.getHexVertices();
  assert.equal(vertices.length, 6); // Hexagonal polygon vertices

  // VisionCamera v4 Freshness & CoreML NSFW Shield
  const camera = new MobileVisionCameraController();
  const now = Date.now();
  // Fresh frame captured 2s ago with low NSFW score -> passes
  const goodProof = camera.evaluateFrame('sha_frame_01', now - 2000, 0.04, now);
  assert.equal(goodProof.isFresh, true);
  assert.equal(goodProof.passesCoreMlShield, true);

  // Stale frame captured 15s ago (gallery upload attempt) -> fails
  const staleProof = camera.evaluateFrame('sha_frame_02', now - 15000, 0.04, now);
  assert.equal(staleProof.isFresh, false);
  assert.equal(staleProof.passesCoreMlShield, false);

  // Fresh frame with high NSFW score -> fails
  const unsafeProof = camera.evaluateFrame('sha_frame_03', now - 1000, 0.65, now);
  assert.equal(unsafeProof.isFresh, true);
  assert.equal(unsafeProof.passesCoreMlShield, false);

  // CoreHaptics Touch & Zero-JSON Binary Heartbeat Frame
  const haptics = new MobileCoreHapticsController();
  const touchActive = haptics.triggerOrbTouch(true, 0.5);
  assert.ok(touchActive.intensity > 0);
  assert.equal(touchActive.isResonated, false);

  const touchResonated = haptics.triggerOrbTouch(true, 1.0);
  assert.equal(touchResonated.isResonated, true);
  assert.equal(touchResonated.intensity, 1.0);

  const binFrame = haptics.createBinaryHeartbeatFrame(42, true);
  assert.ok(binFrame instanceof Uint8Array);
  assert.ok(binFrame.length > 0);
});

test('11.3 apps/mobile: Native Viral Targets (<15MB App Clip & Dynamic Island)', () => {
  // iOS Instant App Clip Package Limit (<15MB)
  const clip = new IosInstantAppClipController();
  const validSize = 12 * 1024 * 1024; // 12MB
  const validClip = clip.validateClipPackage(validSize);
  assert.equal(validClip.isWithinInstantAppClipLimit, true);

  const oversized = 18 * 1024 * 1024; // 18MB
  const invalidClip = clip.validateClipPackage(oversized);
  assert.equal(invalidClip.isWithinInstantAppClipLimit, false);

  // URL Invocation parser
  const parsed = clip.parseAppClipInvocationUrl('https://flare.app/clip?pod=pod_atx_77&pass=flare_pass_test');
  assert.equal(parsed.podId, 'pod_atx_77');
  assert.equal(parsed.passToken, 'flare_pass_test');

  // iOS Dynamic Island Live Activities
  const island = new IosDynamicIslandController();
  const podActivity = island.createPodActivity('pod_atx_77', 1800);
  assert.equal(podActivity.state, 'POD_ACTIVE');
  assert.ok(podActivity.progressPercent > 0);
  assert.equal(podActivity.leadingIcon, 'flame');

  const showdownActivity = island.createShowdownCountdown(1200);
  assert.equal(showdownActivity.state, 'SHOWDOWN_COUNTDOWN');
  assert.equal(showdownActivity.leadingIcon, 'lightning');
});
