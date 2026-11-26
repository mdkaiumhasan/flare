import assert from 'node:assert/strict';
import test from 'node:test';
import { FlareWebRouter } from './index.js';

test('11.1 apps/web: Router, Day/Night parity, 6 consumer surfaces + B2B Partner Portal', () => {
  const router = new FlareWebRouter('night');
  assert.equal(router.getTheme(), 'night');
  assert.equal(router.getActiveSurface(), 'radar');

  // Day/Night tactical parity
  router.toggleTheme();
  assert.equal(router.getTheme(), 'day');
  assert.equal(router.getSemanticTheme().mode, 'day');
  router.toggleTheme();
  assert.equal(router.getTheme(), 'night');

  // Navigation across 6 consumer surfaces + Partner Portal
  const routes = router.getRoutes();
  assert.equal(routes.length, 7);
  assert.ok(routes.some(r => r.id === 'radar'));
  assert.ok(routes.some(r => r.id === 'pod-room'));
  assert.ok(routes.some(r => r.id === 'soundtrack-sync'));
  assert.ok(routes.some(r => r.id === 'showdown'));
  assert.ok(routes.some(r => r.id === 'constellation'));
  assert.ok(routes.some(r => r.id === 'orbits'));
  assert.ok(routes.some(r => r.id === 'partner-portal'));

  router.navigate('pod-room');
  assert.equal(router.getActiveSurface(), 'pod-room');

  // Session state
  router.setSession({
    userId: 'usr_patron_01',
    displayName: 'Patron Vance',
    isVerifiedAdult: true,
    campusDomain: 'utexas.edu',
    trustAura: 88,
    token: 'jwt_mock_token',
    tier: 'PLUS',
  });
  assert.ok(router.getSession());
  assert.equal(router.getSession()?.tier, 'PLUS');

  // B2B Partner Portal Venue Management
  const venues = router.listPartnerVenues();
  assert.ok(venues.length >= 2);
  const alibi = venues.find(v => v.venueId === 'venue_alibi_atx');
  assert.ok(alibi);
  assert.equal(alibi.cpaBidCents, 650);

  // Update CPA Bid within $3-$10 bounds
  const updated = router.updateVenueBid('venue_alibi_atx', 800);
  assert.equal(updated.cpaBidCents, 800);

  // Out of range bids throw errors
  assert.throws(() => router.updateVenueBid('venue_alibi_atx', 200), /between 300 and 1000/);
  assert.throws(() => router.updateVenueBid('venue_alibi_atx', 1200), /between 300 and 1000/);
});
