import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AlibiPersona,
  FlareMediaModality,
  ModerationRiskLevel,
  NuclearApprovalStatus,
  OrbitTier,
  PodLifecycleState,
  SocialRoleArchetype,
  SpatialRing,
  StaffRole,
  ThemePolarity,
} from './index.js';

interface ZeroEmojiModule {
  scanTextForEmojiViolations: (source: string, path?: string) => ReadonlyArray<{ file: string }>;
}

test('canonical protobuf enums including AI worker contracts expose deterministic wire codes', () => {
  assert.equal(ThemePolarity.THEME_POLARITY_NIGHT_OBSIDIAN, 1);
  assert.equal(ThemePolarity.THEME_POLARITY_DAY_ALABASTER, 2);
  assert.equal(SpatialRing.SPATIAL_RING_CAMPUS_EDU, 3);
  assert.equal(SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST, 1);
  assert.equal(FlareMediaModality.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS, 3);
  assert.equal(PodLifecycleState.POD_LIFECYCLE_STATE_QUORUM_EXTENDED, 3);
  assert.equal(OrbitTier.ORBIT_TIER_INNER_ORBIT, 3);
  assert.equal(StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN, 1);
  assert.equal(NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY, 1);
  assert.equal(ModerationRiskLevel.MODERATION_RISK_LEVEL_SELF_HARM_CRISIS_SUPPORT, 5);
  assert.equal(AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE, 2);
});

test('zero-emoji scanner catches pictographs, dingbats, and regional flag indicators', async () => {
  const scannerUrl = new URL('../../../scripts/lint-zero-emoji.mjs', import.meta.url).href;
  const { scanTextForEmojiViolations } = (await import(scannerUrl)) as ZeroEmojiModule;
  const fireEmoji = String.fromCodePoint(0x1f525);
  const boltEmoji = String.fromCodePoint(0x26a1);
  const usFlag = String.fromCodePoint(0x1f1fa, 0x1f1f8);
  const keycapOne = `1\uFE0F\u20E3`;

  assert.equal(scanTextForEmojiViolations('const clean = "Lucide SVG";').length, 0);
  assert.ok(scanTextForEmojiViolations(`const bad = "${fireEmoji}";`).length >= 1);
  assert.ok(scanTextForEmojiViolations(`const bad2 = "${boltEmoji}";`).length >= 1);
  assert.ok(scanTextForEmojiViolations(`const flag = "${usFlag}";`).length >= 1);
  assert.ok(scanTextForEmojiViolations(`const keycap = "${keycapOne}";`).length >= 1);
});

test('zero-emoji scanner v3 catches JS unicode escapes, UTF-16 surrogate pairs, and HTML numeric entities', async () => {
  const scannerUrl = new URL('../../../scripts/lint-zero-emoji.mjs', import.meta.url).href;
  const { scanTextForEmojiViolations } = (await import(scannerUrl)) as ZeroEmojiModule;
  const braceEscape = '\\' + 'u{1F525}';
  const surrogateEscape = '\\' + 'uD83D' + '\\' + 'uDD25';
  const bmpEscape = '\\' + 'u26A1';
  const hexEntity = '&#x' + '1F525;';
  const decEntity = '&#' + '128293;';

  assert.ok(scanTextForEmojiViolations(`const a = "${braceEscape}";`).length >= 1);
  assert.ok(scanTextForEmojiViolations(`const b = "${surrogateEscape}";`).length >= 1);
  assert.ok(scanTextForEmojiViolations(`const c = "${bmpEscape}";`).length >= 1);
  assert.ok(scanTextForEmojiViolations(`<span>${hexEntity}</span>`).length >= 1);
  assert.ok(scanTextForEmojiViolations(`<span>${decEntity}</span>`).length >= 1);
});
