import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FlareMediaModality,
  NuclearApprovalStatus,
  OrbitTier,
  PodLifecycleState,
  SocialRoleArchetype,
  SpatialRing,
  StaffRole,
  ThemePolarity,
} from './index.js';

test('canonical protobuf enums expose deterministic wire codes', () => {
  assert.equal(ThemePolarity.THEME_POLARITY_NIGHT_OBSIDIAN, 1);
  assert.equal(ThemePolarity.THEME_POLARITY_DAY_ALABASTER, 2);
  assert.equal(SpatialRing.SPATIAL_RING_CAMPUS_EDU, 3);
  assert.equal(SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST, 1);
  assert.equal(FlareMediaModality.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS, 3);
  assert.equal(PodLifecycleState.POD_LIFECYCLE_STATE_QUORUM_EXTENDED, 3);
  assert.equal(OrbitTier.ORBIT_TIER_INNER_ORBIT, 3);
  assert.equal(StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN, 1);
  assert.equal(NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY, 1);
});
