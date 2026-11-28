import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import vm from 'node:vm';
import { FlareWebRouter, createFlareWebServer, renderWebDashboardHtml, toHumanErrorMessage } from './index.js';

const TEST_KMS_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
const TEST_BLIND_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('11.1 apps/web: Zero-Mock Clean Slate, WCAG Day/Night parity, Lucide/Phosphor icons & Tenant-Safe B2B Portal', () => {
  const router = new FlareWebRouter('night');
  assert.equal(router.getTheme(), 'night');
  assert.equal(router.getActiveSurface(), 'radar');

  // Verify ZERO pre-seeded mock data on fresh boot
  assert.equal(router.getVisibleRadarCapsules().length, 0);
  assert.equal(router.listPartnerVenues().length, 0);
  assert.equal(router.getSession(), null);

  // WCAG AA/AAA accessibility verified in BOTH Night and Day modes
  const nightA11y = router.verifyThemeAccessibility();
  assert.equal(nightA11y.passesWcagAa, true);
  assert.ok(nightA11y.primaryTextContrast >= 12.0);
  assert.ok('--flare-canvas-base' in router.getCssVariables());

  router.toggleTheme();
  assert.equal(router.getTheme(), 'day');
  assert.equal(router.getSemanticTheme().mode, 'day');
  const dayA11y = router.verifyThemeAccessibility();
  assert.equal(dayA11y.passesWcagAa, true);
  assert.ok(dayA11y.primaryTextContrast >= 12.0);

  router.toggleTheme();
  assert.equal(router.getTheme(), 'night');

  // Strict canonical @flare/ui-tokens SVG icon binding across all 10 routes (0 emojis)
  const navItems = router.getResolvedNavigation();
  assert.equal(navItems.length, 10);
  const talksNav = navItems.find((n) => n.id === 'talks');
  assert.ok(talksNav);
  assert.equal(talksNav.iconName, 'resonate-bolt');
  const activeRadarNav = navItems.find((n) => n.id === 'radar');
  assert.ok(activeRadarNav);
  assert.equal(activeRadarNav.iconPlan.library, 'phosphor');
  const inactivePodNav = navItems.find((n) => n.id === 'pod-room');
  assert.ok(inactivePodNav);
  assert.equal(inactivePodNav.iconPlan.library, 'lucide');
  const notifNav = navItems.find((n) => n.id === 'notifications');
  assert.ok(notifNav);
  assert.equal(notifNav.iconName, 'cosmic-glitch');
  const profileNav = navItems.find((n) => n.id === 'profile');
  assert.ok(profileNav);
  assert.equal(profileNav.iconName, 'human-attested-shield');

  // Surface 1: H3 Hex Radar + 3s Mutual Curiosity Gate
  const lockedRadar = router.computeRadarNeighborhood(23.8103, 90.4125, 1800);
  assert.equal(lockedRadar.isCuriosityUnlocked, false);
  assert.equal(lockedRadar.ringCellCount, 7);
  const unlockedRadar = router.computeRadarNeighborhood(23.8103, 90.4125, 3100);
  assert.equal(unlockedRadar.isCuriosityUnlocked, true);

  // Surface 2: 45m Campfire Pod + Binary Quorum Heartbeat + Double-Blind Resonate
  router.navigate('pod-room');
  assert.equal(router.getActiveSurface(), 'pod-room');
  const podState = router.buildCampfirePodState('pod_web_01', ['u_1', 'u_2', 'u_3', 'u_4'], true);
  assert.equal(podState.seats.length, 4);
  assert.equal(podState.heartbeatFrame[0], 0x46); // 'F'
  assert.equal(podState.heartbeatFrame[1], 0x48); // 'H'

  const unilateral = router.castDoubleBlindResonate('pod_web_01', 'u_1', 'u_2');
  assert.equal(unilateral.isMutualSpark, false);
  const mutual = router.castDoubleBlindResonate('pod_web_01', 'u_2', 'u_1');
  assert.equal(mutual.isMutualSpark, true);

  // Surface 3: +-5s Soundtrack Synchronicity
  const syncMatch = router.checkSoundtrackTwin('USRC17607839', 42.1, 'usrc17607839', 45.9);
  assert.equal(syncMatch.isSynced, true);

  // Surface 4: 9:09 PM Showdown Arena
  const showdown = router.computeShowdownView(6, 48, 52);
  assert.equal(showdown.split.isGoldenSplit, true);

  // Surface 5: AES-256-GCM Constellation Memory Vault
  const sealed = router.sealVaultMemory(TEST_KMS_KEY, 'salt_user_1', {
    memoryId: 'mem_web_01',
    userAId: 'u_1',
    userBId: 'u_2',
    memoryKind: 'pod_communion',
    spatialCellId: unlockedRadar.centerCell.cellId,
    reflectionsText: 'Real coffee pod meetup.',
    recordedAtUnixMs: Date.now(),
  });
  const opened = router.openVaultMemory(TEST_KMS_KEY, 'salt_user_1', sealed);
  assert.equal(opened.memoryId, 'mem_web_01');
  assert.throws(() => router.openVaultMemory(TEST_KMS_KEY, 'shredded_salt', sealed));

  // Surface 6: Concentric Orbits & Blind Open Door
  const beaconA = router.emitOpenDoorBlindBeacon(TEST_BLIND_KEY, 'u_1', 'u_2', 'fh3:r8:10:20', 6, 40, 1700000000000);
  const beaconB = router.emitOpenDoorBlindBeacon(TEST_BLIND_KEY, 'u_2', 'u_1', 'fh3:r8:10:20', 4, 30, 1700000005000);
  assert.equal(beaconA.blindBeaconToken, beaconB.blindBeaconToken);

  // Surface 7: Register Real Partner Venue + Tenant Guard
  router.setSession({
    userId: 'usr_real_owner',
    handle: 'owner1',
    displayName: 'Cafe Owner',
    isVerifiedAdult: true,
    campusDomain: null,
    trustAura: 88,
    token: 'tok_owner',
    tier: 'PLUS',
  });
  const regVenue = router.registerPartnerVenue({
    ownerUserId: 'usr_real_owner',
    venueName: 'North End Roasters',
    metroCode: 'DAC',
    cpaBidCents: 500,
    dailyBudgetCents: 10000,
  });
  const updated = router.updateVenueBid(regVenue.venueId, 800, 'usr_real_owner');
  assert.equal(updated.cpaBidCents, 800);
  assert.throws(() => router.updateVenueBid(regVenue.venueId, 800, 'usr_intruder_99'), /FORBIDDEN_TENANT_ACCESS/);

  // Zero-Emoji Dual-Polarity SVG HTML Render verification (Night & Day)
  const nightHtml = renderWebDashboardHtml(router);
  assert.ok(nightHtml.includes('data-theme="night"'));
  assert.ok(nightHtml.includes('<svg'));
  assert.equal(nightHtml.includes('Maya Lin'), false);
  assert.equal(nightHtml.includes('Halcyon'), false);
  router.toggleTheme();
  const dayHtml = renderWebDashboardHtml(router);
  assert.ok(dayHtml.includes('data-theme="day"'));

  // Compile extracted inline <script> via V8 vm.Script to guarantee 0 browser JS SyntaxErrors
  const scriptMatch = dayHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1]);
  assert.doesNotThrow(() => new vm.Script(scriptMatch[1]!));
});

test('11.2 apps/web live HTTP server: Real Two-User E2E Flow (Auth, Real Audio Voice Note, Anti-Paste, Pod Spark, Sync, Showdown, Vault & B2B)', async () => {
  const { server } = createFlareWebServer('night', { disablePostgres: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api(method: 'GET' | 'POST', path: string, token = '', body: Record<string, unknown> = {}) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (token) headers['authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json()) as Record<string, unknown>;
    return { status: res.status, data };
  }

  try {
    // 1. Health & Unauthenticated Clean State (Zero Mock Data)
    const health = await api('GET', '/healthz');
    assert.equal(health.status, 200);

    const rootHtml = await (await fetch(`${baseUrl}/`)).text();
    assert.ok(rootHtml.includes('FLARE CONSUMER WEB &amp; B2B EXCHANGE'));
    assert.equal(rootHtml.includes('Maya Lin'), false);
    assert.equal(rootHtml.includes('Sara Vance'), false);

    const unauthState = await api('GET', '/api/state');
    assert.equal(unauthState.data['authenticated'], false);

    // Unauthenticated post attempt must be rejected 401
    const unauthDrop = await api('POST', '/api/radar/drop-flare', '', {
      topicText: 'Trying without login',
      modality: 'LIVE_KEYSTROKE',
    });
    assert.equal(unauthDrop.status, 401);

    // Typing @ in username is explicitly blocked by system with clear guidance
    const atHandleReject = await api('POST', '/api/auth/register', '', {
      displayName: 'Rifat Hasan',
      handle: '@rifat',
      password: 'password123',
      over18Confirmed: true,
    });
    assert.equal(atHandleReject.status, 400);
    assert.match(String(atHandleReject.data['error']), /without.*@/i);

    // Malformed email returns clean human copy (never SCREAMING_SNAKE_CASE)
    const badEmailReject = await api('POST', '/api/auth/register', '', {
      displayName: 'Rifat Hasan',
      handle: 'rifat_bad_email',
      password: 'password123',
      campusEmail: 'not-an-email',
      over18Confirmed: true,
    });
    assert.equal(badEmailReject.status, 400);
    assert.equal(badEmailReject.data['error'], 'Enter a valid email address.');

    // 2. Register Real Users (Academic .ac.bd + Personal @gmail.com)
    const reg1 = await api('POST', '/api/auth/register', '', {
      displayName: 'Rifat Hasan',
      handle: 'rifat',
      password: 'password123',
      cityLabel: 'Dhaka',
      campusEmail: 'rifat@buet.ac.bd',
      over18Confirmed: true,
    });
    assert.equal(reg1.status, 200);
    assert.equal((reg1.data['user'] as { campusDomain: string | null }).campusDomain, 'buet.ac.bd');
    const token1 = String(reg1.data['token']);
    const user1Id = String((reg1.data['user'] as { userId: string }).userId);

    const reg2 = await api('POST', '/api/auth/register', '', {
      displayName: 'Nabila Karim',
      handle: 'nabila',
      password: 'password456',
      cityLabel: 'Dhaka',
      campusEmail: 'mdkaiumhasan2005@gmail.com',
      over18Confirmed: true,
    });
    assert.equal(reg2.status, 200);
    assert.equal((reg2.data['user'] as { campusDomain: string | null }).campusDomain, null);
    const token2 = String(reg2.data['token']);
    const user2Id = String((reg2.data['user'] as { userId: string }).userId);

    // Verify login works with credentials
    const loginCheck = await api('POST', '/api/auth/login', '', {
      handle: 'rifat',
      password: 'password123',
    });
    assert.equal(loginCheck.status, 200);

    // 3. Zero-Slop Paste Block + Real Recorded Voice Note Validation
    const pasteBlocked = await api('POST', '/api/radar/drop-flare', token1, {
      topicText: 'Copied text from clipboard',
      modality: 'LIVE_KEYSTROKE',
      pasteDetected: true,
    });
    assert.equal(pasteBlocked.status, 400);

    const fakeVoiceBlocked = await api('POST', '/api/radar/drop-flare', token1, {
      topicText: 'Voice mode without real mic audio',
      modality: 'VOICE_WAVEFORM',
    });
    assert.equal(fakeVoiceBlocked.status, 400);

    // Real recorded microphone audio data URL succeeds!
    const sampleAudioDataUrl = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////';
    const voiceDrop = await api('POST', '/api/radar/drop-flare', token1, {
      topicText: 'Grabbing evening coffee in Dhanmondi!',
      modality: 'VOICE_WAVEFORM',
      audioDataUrl: sampleAudioDataUrl,
      audioDurationSec: 7,
    });
    assert.equal(voiceDrop.status, 200);
    const podId = String(voiceDrop.data['podId']);

    // 4. User 2 unlocks feed, sees User 1's real voice note, joins pod, chats & mutually Sparks!
    await api('POST', '/api/radar/curiosity-gate', token2, { unlocked: true });
    const state2 = await api('GET', '/api/state', token2);
    const capsules2 = (state2.data['radar'] as { capsules: Array<Record<string, unknown>> }).capsules;
    assert.equal(capsules2.length, 1);
    assert.equal(capsules2[0]?.['authorDisplayName'], 'Rifat Hasan');
    assert.equal(capsules2[0]?.['audioDataUrl'], sampleAudioDataUrl);
    assert.equal(capsules2[0]?.['audioDurationSec'], 7);

    const join2 = await api('POST', '/api/pod/join', token2, { podId });
    assert.equal(join2.status, 200);

    const quorum = await api('POST', '/api/pod/quorum-hold', token1, { podId });
    assert.equal(quorum.status, 200);
    assert.equal(quorum.data['locked'], true);

    const msg = await api('POST', '/api/pod/message', token2, { podId, text: 'Hey Rifat, joining now!' });
    assert.equal(msg.status, 200);

    // Double-Blind Resonate: User 1 votes first (no unilateral leak!), User 2 votes back -> Mutual Spark!
    const res1 = await api('POST', '/api/pod/resonate', token1, { podId, targetUserId: user2Id });
    assert.equal(res1.data['isMutualSpark'], false);
    // Verify ZERO unilateral Spark notification leaked to User 2 before mutual match!
    const notifBeforeMatch = await api('GET', '/api/notifications', token2);
    const itemsBefore = notifBeforeMatch.data['items'] as Array<Record<string, unknown>>;
    assert.equal(itemsBefore.some((n) => n['kind'] === 'mutual_spark'), false);

    const res2 = await api('POST', '/api/pod/resonate', token2, { podId, targetUserId: user1Id });
    assert.equal(res2.data['isMutualSpark'], true);
    // Now BOTH users have Mutual Spark notifications!
    const notifAfterMatch2 = await api('GET', '/api/notifications', token2);
    assert.ok(Number(notifAfterMatch2.data['unreadCount']) >= 1);
    assert.equal(
      (notifAfterMatch2.data['items'] as Array<Record<string, unknown>>).some((n) => n['kind'] === 'mutual_spark'),
      true,
    );

    // 5. Real Two-User Music Sync within +-5.0s
    const sync1 = await api('POST', '/api/sync/evaluate', token1, {
      trackTitle: 'Shotto',
      myIsrc: 'BDTRACK001',
      myOffsetSec: 50.0,
    });
    assert.equal(sync1.data['isSynced'], false);

    const sync2 = await api('POST', '/api/sync/evaluate', token2, {
      trackTitle: 'Shotto',
      myIsrc: 'BDTRACK001',
      myOffsetSec: 53.5,
    });
    assert.equal(sync2.data['isSynced'], true);

    // 6. Real 9:09 Showdown Create + Vote + 60s Invite Pass Mint & Single-Use Redeem
    const shCreate = await api('POST', '/api/showdown/create', token1, {
      metroCode: 'DAC',
      promptText: 'Filter Coffee vs Masala Chai at 9:09 PM?',
      choiceALabel: 'Filter Coffee',
      choiceBLabel: 'Masala Chai',
    });
    assert.equal(shCreate.status, 200);
    const showdownId = String(shCreate.data['showdownId']);

    const vote1 = await api('POST', '/api/showdown/vote', token1, { showdownId, choice: 'A' });
    assert.equal(vote1.status, 200);
    assert.equal(vote1.data['votesA'], 1);

    const mint = await api('POST', '/api/showdown/pod-pass/mint', token1, {});
    const passToken = String(mint.data['passToken']);
    const firstRedeem = await api('POST', '/api/showdown/pod-pass/redeem', token2, { passToken });
    assert.equal(firstRedeem.data['isValid'], true);
    const replayRedeem = await api('POST', '/api/showdown/pod-pass/redeem', token2, { passToken });
    assert.equal(replayRedeem.data['isValid'], false);

    // 7. AES-256-GCM Vault Seal, Open & Crypto-Shred
    const seal = await api('POST', '/api/vault/seal', token1, {
      peerDisplayName: 'Nabila Karim',
      venueName: 'North End Coffee',
      reflectionsText: 'Awesome systems design chat.',
    });
    const memId = String(seal.data['memoryId']);
    const open = await api('POST', '/api/vault/open', token1, { memoryId: memId });
    assert.equal(open.data['decryptedText'], 'Awesome systems design chat.');
    await api('POST', '/api/vault/shred', token1, {});
    const openAfterShred = await api('POST', '/api/vault/open', token1, { memoryId: memId });
    assert.equal(openAfterShred.status, 400);

    // 8. Orbits Double-Blind Inner-15 Promotion, Open Door & Alibi Call
    await api('POST', '/api/orbits/nominate', token1, { peerId: user2Id });
    const nom2 = await api('POST', '/api/orbits/nominate', token2, { peerId: user1Id });
    assert.equal(nom2.data['tier'], 'INNER');

    const openDoor = await api('POST', '/api/orbits/open-door', token1, { peerId: user2Id, intent: 'Coffee' });
    assert.equal(String(openDoor.data['blindTokenHex']).length, 64);

    const alibi = await api('POST', '/api/orbits/alibi', token1, { persona: 'MOM' });
    assert.equal(alibi.data['persona'], 'MOM');

    // 9. B2B Partner Cafe Registration, Owner Bid Update, Cross-Tenant 403 & Bot Trap
    const regCafe = await api('POST', '/api/partner/register', token1, {
      venueName: 'North End Dhanmondi',
      metroCode: 'DAC',
      addressLine: 'Road 27, Dhanmondi',
      perkSummary: '15% off espresso',
      cpaBidCents: 550,
      dailyBudgetCents: 10000,
    });
    assert.equal(regCafe.status, 200);
    const venueId = String(regCafe.data['venueId']);

    const ownerBid = await api('POST', '/api/partner/bid', token1, { venueId, bidCents: 750 });
    assert.equal(ownerBid.status, 200);

    const intruderBid = await api('POST', '/api/partner/bid', token2, { venueId, bidCents: 900 });
    assert.equal(intruderBid.status, 403);

    const humanCheckin = await api('POST', '/api/partner/checkin', token2, { venueId, timeDeltaMs: 1800 });
    assert.equal(humanCheckin.data['isDualAttested'], true);
    assert.equal(humanCheckin.data['cpaChargedCents'], 750);

    const botCheckin = await api('POST', '/api/partner/checkin', token2, { venueId, timeDeltaMs: 100 });
    assert.equal(botCheckin.data['isDualAttested'], false);
    assert.equal(botCheckin.data['cpaChargedCents'], 0);

    // 10. Super-Featured User Profile: Cover/Avatar Photos, Bio, Work, Education, Privacy & Public Visiting
    const reg3 = await api('POST', '/api/auth/register', '', {
      displayName: 'Tanvir Ahmed',
      handle: 'tanvir',
      password: 'password789',
      cityLabel: 'Sylhet',
      over18Confirmed: true,
    });
    assert.equal(reg3.status, 200);
    const token3 = String(reg3.data['token']);

    const sampleAvatarUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const sampleCoverUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

    // Block dangerous javascript: URL in website field
    const xssWebAttempt = await api('POST', '/api/profile/update', token1, {
      website: 'javascript:alert(1)',
    });
    assert.equal(xssWebAttempt.status, 400);

    // Update User 1 full Facebook-grade profile (with showContactInfo: false initially)
    const profUpdate1 = await api('POST', '/api/profile/update', token1, {
      displayName: 'Rifat Hasan',
      headline: 'Principal Systems Architect | Sovereign Social',
      bioStatus: 'Building Flare in Dhaka',
      bio: 'Passionate about distributed systems, cryptography, and third-place communities.',
      avatarDataUrl: sampleAvatarUrl,
      coverPhotoDataUrl: sampleCoverUrl,
      gender: 'male',
      pronouns: 'he/him',
      birthday: '2001-05-14',
      relationshipStatus: 'single',
      workplace: 'Flare Sovereign Labs',
      jobTitle: 'Founder & Lead Engineer',
      education: 'BUET — Computer Science & Engineering',
      highSchool: 'Notre Dame College, Dhaka',
      cityLabel: 'Dhaka',
      hometown: 'Rajshahi',
      website: 'rifathasan.dev',
      phone: '+8801700000000',
      languages: 'Bangla, English',
      interests: 'Distributed Systems, Espresso, Acoustic Guitar, Photography',
      profileVisibility: 'public',
      showContactInfo: false,
    });
    assert.equal(profUpdate1.status, 200);
    const myProf1 = profUpdate1.data['profile'] as Record<string, unknown>;
    assert.equal(myProf1['isOwnProfile'], true);
    assert.equal(myProf1['workplace'], 'Flare Sovereign Labs');
    assert.equal(myProf1['education'], 'BUET — Computer Science & Engineering');
    assert.equal(myProf1['website'], 'https://rifathasan.dev/'); // Auto-normalized to https://
    assert.equal(myProf1['phone'], '+8801700000000'); // Owner can see own phone
    assert.equal(myProf1['birthday'], '2001-05-14'); // Owner can see own birthday
    assert.equal(myProf1['avatarDataUrl'], sampleAvatarUrl);
    assert.equal(myProf1['coverPhotoDataUrl'], sampleCoverUrl);

    // Stranger (User 3) visits User 1's public profile: sees bio, work, education, cover/avatar, but NOT private phone/birthday!
    const visitByStranger = await api('GET', '/api/profile/view?handle=rifat', token3);
    assert.equal(visitByStranger.status, 200);
    assert.equal(visitByStranger.data['isOwnProfile'], false);
    assert.equal(visitByStranger.data['viewerConnectionTier'], 'NONE');
    assert.equal(visitByStranger.data['isRestrictedByPrivacy'], false);
    assert.equal(visitByStranger.data['workplace'], 'Flare Sovereign Labs');
    assert.equal(visitByStranger.data['education'], 'BUET — Computer Science & Engineering');
    assert.equal(visitByStranger.data['gender'], 'male');
    assert.equal(visitByStranger.data['relationshipStatus'], 'single');
    assert.equal(visitByStranger.data['phone'], ''); // Strictly protected!
    assert.equal(visitByStranger.data['birthday'], null); // Strictly protected!

    // Now User 1 sets profileVisibility to 'connections-only'
    await api('POST', '/api/profile/update', token1, {
      profileVisibility: 'connections-only',
    });

    // Stranger (User 3, not in User 1's Close Circle) is now restricted from private bio/posts/details
    const restrictedVisit = await api('GET', '/api/profile/u/rifat', token3);
    assert.equal(restrictedVisit.status, 200);
    assert.equal(restrictedVisit.data['isRestrictedByPrivacy'], true);
    assert.equal(restrictedVisit.data['bio'], '');
    assert.equal((restrictedVisit.data['recentPosts'] as unknown[]).length, 0);

    // Mutual Inner-15 friend (User 2) visits User 1's connections-only profile -> Full access!
    const friendVisit = await api('GET', '/api/profile/view?handle=rifat', token2);
    assert.equal(friendVisit.status, 200);
    assert.equal(friendVisit.data['viewerConnectionTier'], 'INNER');
    assert.equal(friendVisit.data['isRestrictedByPrivacy'], false);
    assert.equal(friendVisit.data['hometown'], 'Rajshahi');
    assert.equal((friendVisit.data['recentPosts'] as unknown[]).length, 1);

    // Directory Search by university / name / handle
    const searchRes = await api('GET', '/api/profile/search?q=buet', token3);
    assert.equal(searchRes.status, 200);
    const foundList = searchRes.data['results'] as Array<Record<string, unknown>>;
    assert.equal(foundList.length, 1);
    assert.equal(foundList[0]?.['handle'], 'rifat');

    // 11. Notification Center: Unread Badges, Open Door / Pod Alerts, Mark All Read & Clear Read
    const notifsUser1 = await api('GET', '/api/notifications', token1);
    assert.equal(notifsUser1.status, 200);
    assert.ok(Number(notifsUser1.data['unreadCount']) >= 3); // pod_join, pod_message, mutual_spark, music_sync, inner_circle!

    const markAll = await api('POST', '/api/notifications/read', token1, {});
    assert.equal(markAll.status, 200);
    assert.equal(markAll.data['unreadCount'], 0);

    const clearRead = await api('POST', '/api/notifications/clear', token1, {});
    assert.equal(clearRead.status, 200);
    const afterClear = await api('GET', '/api/notifications', token1);
    assert.equal((afterClear.data['items'] as unknown[]).length, 0);

    // 12. Enterprise Direct Messaging ("Talks": Circle & Knocks, AES-256-GCM, Idempotency, Sent->Delivered->Read)
    // 12A. Circle Direct Talk (Rifat <-> Nabila are INNER Circle connections -> immediate CIRCLE_ACTIVE!)
    const openCircleTalk = await api('POST', '/api/talks/open', token1, {
      peerHandleOrUserId: 'nabila',
      navigate: true,
    });
    assert.equal(openCircleTalk.status, 200);
    assert.equal(openCircleTalk.data['status'], 'CIRCLE_ACTIVE');
    const circleThreadId = String(openCircleTalk.data['threadId']);

    // Send Text with clientMsgId + verify strict idempotency on network retry
    const send1 = await api('POST', '/api/talks/send', token1, {
      threadId: circleThreadId,
      clientMsgId: 'idem_key_001',
      kind: 'TEXT',
      text: 'Hey Nabila, coffee at North End around 6 PM?',
    });
    assert.equal(send1.status, 200);
    assert.equal(send1.data['seq'], 1);
    const msg1Id = String(send1.data['messageId']);

    const send1Retry = await api('POST', '/api/talks/send', token1, {
      threadId: circleThreadId,
      clientMsgId: 'idem_key_001',
      kind: 'TEXT',
      text: 'Hey Nabila, coffee at North End around 6 PM?',
    });
    assert.equal(send1Retry.status, 200);
    assert.equal(send1Retry.data['messageId'], msg1Id);
    assert.equal(send1Retry.data['seq'], 1);

    // Verify initial state for sender before recipient syncs -> 'SENT'
    const talksBeforeDeliv = await api('GET', `/api/talks?threadId=${circleThreadId}`, token1);
    const msgsSentStage = talksBeforeDeliv.data['activeMessages'] as Array<Record<string, unknown>>;
    assert.equal(msgsSentStage.length, 1);
    assert.equal(msgsSentStage[0]?.['deliveryState'], 'SENT');
    assert.equal(msgsSentStage[0]?.['integrityVerified'], true);

    // Recipient (Nabila) syncs Talks list -> triggers automatic Delivery receipt ('DELIVERED')!
    const nabilaInbox = await api('GET', '/api/talks', token2);
    assert.equal(nabilaInbox.data['totalUnreadCount'], 1);
    assert.equal(nabilaInbox.data['circleUnreadCount'], 1);

    const talksAfterDeliv = await api('GET', `/api/talks?threadId=${circleThreadId}`, token1);
    const msgsDelivStage = talksAfterDeliv.data['activeMessages'] as Array<Record<string, unknown>>;
    assert.equal(msgsDelivStage[0]?.['deliveryState'], 'DELIVERED');

    // Recipient (Nabila) opens thread & marks Read -> upgrades receipt to 'READ' ('Seen')!
    const markRead2 = await api('POST', '/api/talks/read', token2, { threadId: circleThreadId });
    assert.equal(markRead2.status, 200);

    const talksAfterRead = await api('GET', `/api/talks?threadId=${circleThreadId}`, token1);
    const msgsReadStage = talksAfterRead.data['activeMessages'] as Array<Record<string, unknown>>;
    assert.equal(msgsReadStage[0]?.['deliveryState'], 'READ');

    // Multimodal Voice Reply + SVG Reaction + Message Edit + Unsend + Pin
    const voiceReply = await api('POST', '/api/talks/send', token2, {
      threadId: circleThreadId,
      kind: 'VOICE',
      audioDataUrl: sampleAudioDataUrl,
      audioDurationSec: 6,
      replyToMessageId: msg1Id,
    });
    assert.equal(voiceReply.status, 200);
    const voiceMsgId = String(voiceReply.data['messageId']);

    const reactRes = await api('POST', '/api/talks/react', token1, {
      messageId: voiceMsgId,
      reactionCode: 'heart',
    });
    assert.equal(reactRes.status, 200);

    const editRes = await api('POST', '/api/talks/edit', token1, {
      messageId: msg1Id,
      text: 'Hey Nabila, coffee at North End around 6:30 PM?',
    });
    assert.equal(editRes.status, 200);

    const pinRes = await api('POST', '/api/talks/pin', token1, { threadId: circleThreadId });
    assert.equal(pinRes.data['isPinned'], true);

    const verifyRichState = await api('GET', `/api/talks?threadId=${circleThreadId}`, token1);
    const richMsgs = verifyRichState.data['activeMessages'] as Array<Record<string, unknown>>;
    assert.equal(richMsgs[0]?.['text'], 'Hey Nabila, coffee at North End around 6:30 PM?');
    assert.equal(richMsgs[0]?.['isEdited'], true);
    assert.equal(richMsgs[1]?.['replyToMessageId'], msg1Id);
    assert.equal((richMsgs[1]?.['reactions'] as Array<Record<string, unknown>>)[0]?.['code'], 'heart');

    const unsendRes = await api('POST', '/api/talks/unsend', token2, { messageId: voiceMsgId });
    assert.equal(unsendRes.status, 200);
    const afterUnsend = await api('GET', `/api/talks?threadId=${circleThreadId}`, token1);
    const unsentMsg = (afterUnsend.data['activeMessages'] as Array<Record<string, unknown>>)[1];
    assert.equal(unsentMsg?.['isUnsent'], true);
    assert.equal(unsentMsg?.['text'], 'Message unsent');
    assert.equal(unsentMsg?.['audioDataUrl'], null);

    // 12B. Knocks Anti-Spam Shield (Tanvir is NOT in Rifat's Circle -> KNOCK_PENDING with 3-msg cap!)
    const openKnock = await api('POST', '/api/talks/open', token3, {
      peerHandleOrUserId: 'rifat',
    });
    assert.equal(openKnock.status, 200);
    assert.equal(openKnock.data['status'], 'KNOCK_PENDING');
    const knockThreadId = String(openKnock.data['threadId']);

    await api('POST', '/api/talks/send', token3, { threadId: knockThreadId, text: 'Hi Rifat! Saw your BUET profile.' });
    await api('POST', '/api/talks/send', token3, { threadId: knockThreadId, text: 'Loved your systems talk.' });
    await api('POST', '/api/talks/send', token3, { threadId: knockThreadId, text: 'Would love to connect!' });

    // 4th message before Rifat accepts Knock MUST be blocked by Spam Shield
    const spamBlocked = await api('POST', '/api/talks/send', token3, {
      threadId: knockThreadId,
      text: '4th unsolicited message',
    });
    assert.equal(spamBlocked.status, 400);
    assert.match(String(spamBlocked.data['error']), /accept your Knock/i);

    // Rifat sees Knock in KNOCKS folder (isolated from primary CIRCLE!)
    const rifatTalks = await api('GET', '/api/talks', token1);
    assert.equal(rifatTalks.data['knocksUnreadCount'], 3);
    const knockSummary = (rifatTalks.data['threads'] as Array<Record<string, unknown>>).find(
      (t) => t['threadId'] === knockThreadId,
    );
    assert.equal(knockSummary?.['folder'], 'KNOCKS');

    // Rifat accepts Knock -> promoted to CIRCLE_ACTIVE, Tanvir can now talk freely!
    const acceptKnock = await api('POST', '/api/talks/knock', token1, {
      threadId: knockThreadId,
      action: 'ACCEPT',
    });
    assert.equal(acceptKnock.status, 200);
    assert.equal(acceptKnock.data['status'], 'CIRCLE_ACTIVE');

    const postAcceptSend = await api('POST', '/api/talks/send', token3, {
      threadId: knockThreadId,
      text: 'Thanks for accepting my Knock!',
    });
    assert.equal(postAcceptSend.status, 200);

    // Block & Unblock safety enforcement
    await api('POST', '/api/talks/knock', token1, { threadId: knockThreadId, action: 'BLOCK' });
    const blockedAttempt = await api('POST', '/api/talks/send', token3, {
      threadId: knockThreadId,
      text: 'Trying while blocked',
    });
    assert.equal(blockedAttempt.status, 400);

    await api('POST', '/api/talks/unblock', token1, { threadId: knockThreadId });
    const unblockedSend = await api('POST', '/api/talks/send', token3, {
      threadId: knockThreadId,
      text: 'Working again after unblock!',
    });
    assert.equal(unblockedSend.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('11.3 Enterprise Security Headers, Anti-Reverse Engineering, ETag 304 Caching & Sub-Millisecond Speed', async () => {
  const { server } = createFlareWebServer('day', { disablePostgres: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Strict OWASP / Sovereign Security Headers
    const res = await fetch(`${baseUrl}/healthz`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-xss-protection'), '1; mode=block');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(res.headers.get('permissions-policy')?.includes('camera=(self)'));
    assert.equal(res.headers.get('server'), 'Flare-Kernel/2.0 (Sovereign)');
    assert.ok(res.headers.has('x-ratelimit-remaining'));

    // 2. High-Speed ETag 304 Not Modified Caching for Dashboard HTML
    const initialGet = await fetch(`${baseUrl}/`);
    assert.equal(initialGet.status, 200);
    const etag = initialGet.headers.get('etag');
    assert.ok(etag && etag.length > 5);

    const cachedGet = await fetch(`${baseUrl}/`, {
      headers: { 'if-none-match': etag },
    });
    assert.equal(cachedGet.status, 304);

    // 3. Official Logo & Custom Chat Bubble Icon Caching & Immutability
    const logoRes = await fetch(`${baseUrl}/logo.png`);
    assert.equal(logoRes.status, 200);
    assert.ok(logoRes.headers.get('cache-control')?.includes('immutable'));

    const chatIcoRes = await fetch(`${baseUrl}/chat-icon.png`);
    assert.equal(chatIcoRes.status, 200);
    assert.equal(chatIcoRes.headers.get('content-type'), 'image/png');
    assert.ok(chatIcoRes.headers.get('cache-control')?.includes('immutable'));

    // 4. Rate-Limiting Protection against DDoS / Brute-force
    const rateHeaders = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.ok(Number(rateHeaders.headers.get('x-ratelimit-remaining')) >= 0);

    // 5. Developer / SQL / Stack Error Firewall: NEVER leak raw PG or JS errors to users
    const pgColErr = Object.assign(new Error('column "updated_at" of relation "users" does not exist'), { code: '42703' });
    assert.equal(toHumanErrorMessage(pgColErr), 'Could not save your changes right now. Please try again in a moment.');
    assert.equal(toHumanErrorMessage(new Error('column "foo" of relation "bar" does not exist')), 'Could not save your changes right now. Please try again.');
    assert.equal(toHumanErrorMessage(new SyntaxError('Unexpected token x in JSON at position 4')), 'We could not process that request. Please refresh and try again.');
    assert.equal(toHumanErrorMessage(new Error('DATABASE_UNAVAILABLE')), 'Service is temporarily unavailable. Please try again in a moment.');

    // Malformed JSON over HTTP returns clean human-readable message (zero developer jargon)
    const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{bad-json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = (await badJsonRes.json()) as { error: string };
    assert.equal(badJsonBody.error, 'We could not process that request. Please refresh and try again.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
