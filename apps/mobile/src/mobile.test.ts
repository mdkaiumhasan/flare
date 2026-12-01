import assert from 'node:assert/strict';
import test from 'node:test';
import { AlibiPersona } from '@flare/proto';
import {
  MobileSkiaRadarController,
  MobileVisionCameraController,
  MobileLiveKitCampfireController,
  MobileCoreHapticsController,
  MobileCallKitAlibiController,
  IosInstantAppClipController,
  IosDynamicIslandController,
  FlareMobileLiveApiClient,
  resolvePlatformApiBaseUrl,
  toMobileHumanNetworkError,
  InMemoryMobileTokenStorage,
  FlareMobileAppController,
  getSharedFlareAppController,
  FlareExpoRoot,
  findFirstUiNodeByTestId,
  findUiNodesByTestId,
  extractTextFromUiNode,
} from './index.js';
// @ts-ignore
import { runMobileProductionDoctor } from '../scripts/setup-native-sdk.mjs';

const TEST_ENCLAVE_SECRET = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
const TEST_ALIBI_SECRET = 'bbccddeeff00112233445566778899aabbccddeeff00112233445566778899aa';

test('11.2 apps/mobile: 120fps Skia Day/Night Radar, VisionCamera Shield, LiveKit 6s Glimpse, CoreHaptics & CallKit Alibi', () => {
  // 1. 120fps Skia Hex Radar in both Night & Day shader modes (<8.33ms frame budget)
  const radar = new MobileSkiaRadarController(30.2672, -97.7431, 'night');
  const nightState = radar.updatePosition(30.2675, -97.7435);
  assert.equal(nightState.targetFps, 120);
  assert.equal(nightState.ringCellCount, 7);
  assert.equal(nightState.shaderTheme.mode, 'night');
  assert.ok(nightState.measuredRenderPrepMs < nightState.frameBudgetMs);
  assert.ok(nightState.currentCell.cellId.startsWith('fh3:r9:'));

  const dayShader = radar.setThemeMode('day');
  assert.equal(dayShader.mode, 'day');
  assert.equal(radar.getHexVertices().length, 6);

  // 2. VisionCamera v4 Freshness & <5ms CoreML NSFW HMAC Shield
  const camera = new MobileVisionCameraController();
  const now = Date.now();
  const goodProof = camera.evaluateFrame('sha_frame_01', now - 2000, 0.04, now, TEST_ENCLAVE_SECRET);
  assert.equal(goodProof.isFresh, true);
  assert.equal(goodProof.passesCoreMlShield, true);
  assert.equal(goodProof.enclaveShieldToken?.length, 64);

  const staleProof = camera.evaluateFrame('sha_frame_02', now - 15000, 0.04, now, TEST_ENCLAVE_SECRET);
  assert.equal(staleProof.isFresh, false);
  assert.equal(staleProof.passesCoreMlShield, false);
  assert.equal(staleProof.enclaveShieldToken, undefined);

  const unsafeProof = camera.evaluateFrame('sha_frame_03', now - 1000, 0.65, now, TEST_ENCLAVE_SECRET);
  assert.equal(unsafeProof.isFresh, true);
  assert.equal(unsafeProof.passesCoreMlShield, false);

  // 3. LiveKit Campfire Spatial Voice Seating & 6s Live Camera Glimpse Auto-Expiry
  const campfire = new MobileLiveKitCampfireController();
  const seating = campfire.computeSpatialSeating(['u_a', 'u_b', 'u_c', 'u_d']);
  assert.equal(seating.length, 4);
  assert.ok(seating[0]!.stereoPan < 0 && seating[3]!.stereoPan > 0);

  campfire.startSixSecondGlimpse('glimpse_01', 'u_a', now);
  assert.equal(campfire.getActiveGlimpses(now + 3000).length, 1);
  assert.equal(campfire.getActiveGlimpses(now + 6001).length, 0); // Expired at 6s!

  // 4. CoreHaptics Touch & Zero-JSON Binary Heartbeat Frame
  const haptics = new MobileCoreHapticsController();
  const touchActive = haptics.triggerOrbTouch(true, 0.5);
  assert.ok(touchActive.intensity > 0);
  assert.equal(touchActive.isResonated, false);

  const touchResonated = haptics.triggerOrbTouch(true, 1.0);
  assert.equal(touchResonated.isResonated, true);
  assert.equal(touchResonated.intensity, 1.0);

  const binFrame = haptics.createBinaryHeartbeatFrame(42, true, 'pod_atx_77');
  const decodedClient = haptics.inspectClientFrame(binFrame);
  assert.equal(decodedClient.podId, 'pod_atx_77');
  assert.equal(decodedClient.holdingForQuorum, true);

  // 5. CallKit Alibi Rescue Incoming Call Verifier
  const alibi = new MobileCallKitAlibiController();
  const sig = MobileCallKitAlibiController.signAlibiPayload(
    TEST_ALIBI_SECRET,
    'call_uuid_01',
    'usr_1',
    AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE,
    now,
  );
  const incomingCall = alibi.verifyAndBuildIncomingCall({
    signingSecretHex: TEST_ALIBI_SECRET,
    callUuid: 'call_uuid_01',
    userId: 'usr_1',
    persona: AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE,
    issuedAtUnixMs: now,
    signatureHex: sig,
    nowUnixMs: now + 500,
  });
  assert.equal(incomingCall.verifiedSignature, true);
  assert.equal(incomingCall.callerDisplayName, 'Alex (Roommate)');
  assert.throws(() =>
    alibi.verifyAndBuildIncomingCall({
      signingSecretHex: TEST_ALIBI_SECRET,
      callUuid: 'call_uuid_01',
      userId: 'usr_1',
      persona: AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE,
      issuedAtUnixMs: now,
      signatureHex: '0'.repeat(64),
      nowUnixMs: now + 500,
    }),
  );
});

test('11.3 apps/mobile: Native Viral Targets (<15MB App Clip, 60s Single-Use Pod Pass & Dynamic Island)', () => {
  const clip = new IosInstantAppClipController();
  assert.equal(clip.validateClipPackage(12 * 1024 * 1024).isWithinInstantAppClipLimit, true);
  assert.equal(clip.validateClipPackage(18 * 1024 * 1024).isWithinInstantAppClipLimit, false);

  // Mint 60s single-use Pod Pass -> parse URL -> redeem once -> block replay & expiry
  const now = Date.now();
  const { pass, invocationUrl } = clip.mintClipInvitationPass('usr_host', 'pod_atx_77', now);
  const parsed = clip.parseAppClipInvocationUrl(invocationUrl);
  assert.equal(parsed.podId, 'pod_atx_77');
  assert.equal(parsed.passToken, pass.passToken);

  const firstRedeem = clip.redeemClipInvitationPass(parsed.passToken!, pass, now + 15_000);
  assert.equal(firstRedeem.isValid, true);

  const replayRedeem = clip.redeemClipInvitationPass(parsed.passToken!, pass, now + 20_000);
  assert.equal(replayRedeem.isValid, false); // Single-use enforced!

  const { pass: expiredPass } = clip.mintClipInvitationPass('usr_host', 'pod_atx_78', now);
  const lateRedeem = clip.redeemClipInvitationPass(expiredPass.passToken, expiredPass, now + 61_000);
  assert.equal(lateRedeem.isValid, false); // 60s self-destruct enforced!

  // iOS Dynamic Island Live Activities with strict @flare/ui-tokens icon names
  const island = new IosDynamicIslandController();
  const podActivity = island.createPodActivity('pod_atx_77', 1800);
  assert.equal(podActivity.state, 'POD_ACTIVE');
  assert.equal(podActivity.leadingIcon, 'pod-campfire');

  const lockedActivity = island.applyQuorumResonanceLock(1800);
  assert.equal(lockedActivity.state, 'QUORUM_LOCKED');
  assert.equal(lockedActivity.remainingSeconds, 2700); // +900s (+15m)

  const showdownActivity = island.createShowdownCountdown(1200);
  assert.equal(showdownActivity.state, 'SHOWDOWN_COUNTDOWN');
  assert.equal(showdownActivity.leadingIcon, 'showdown-pulse');

  const alibiActivity = island.createAlibiIncomingActivity('Sarah (Team Lead)');
  assert.equal(alibiActivity.state, 'RESCUE_ALIBI_INCOMING');
  assert.equal(alibiActivity.leadingIcon, 'alibi-rescue-call');
});

test('11.4 apps/mobile: Unified Client Engine (Flame Logo, Day-First Theme, Gmail/Campus Auth, 15s Voice & Draft State)', async () => {
  const { MobileAppClientEngine, FLARE_BRAND_LOGO_PATH, renderFlareBrandLogoSvg } = await import('./index.js');

  // 1. Official Flare Brand Logo vector path verification
  assert.ok(FLARE_BRAND_LOGO_PATH.startsWith('M12 2C'));
  const logoSvg = renderFlareBrandLogoSvg(28);
  assert.ok(logoSvg.includes('viewBox="0 0 24 24"'));
  assert.ok(logoSvg.includes('fill="currentColor"'));

  const app = new MobileAppClientEngine('day');
  assert.equal(app.getTheme(), 'day');
  assert.equal(app.getSemanticTheme().mode, 'day');

  // 2. Draft input preservation across theme toggles
  app.updateDraft('displayName', 'Md Kaium');
  app.updateDraft('handle', 'kaium');
  app.updateDraft('city', 'Dhaka');
  app.updateDraft('campusEmail', 'mdkaiumhasan2005@gmail.com');
  assert.equal(app.authDraft.displayName, 'Md Kaium');

  // Toggle theme must NOT erase user draft!
  const switchedTheme = app.toggleTheme();
  assert.equal(switchedTheme, 'night');
  assert.equal(app.authDraft.displayName, 'Md Kaium');
  assert.equal(app.authDraft.campusEmail, 'mdkaiumhasan2005@gmail.com');

  // 3. System blocks '@' in username with clear human guidance
  assert.throws(
    () =>
      app.register({
        displayName: 'Md Kaium',
        handle: '@kaium',
        password: 'password123',
        over18Confirmed: true,
      }),
    /without.*@/i,
  );

  // 4. Personal @gmail.com registers cleanly without rejection
  const { token, user } = app.register({
    displayName: 'Md Kaium',
    handle: 'kaium',
    password: 'password123',
    city: 'Dhaka',
    campusEmail: 'mdkaiumhasan2005@gmail.com',
    over18Confirmed: true,
  });
  assert.ok(token.startsWith('flr_mob_'));
  assert.equal(user.handle, 'kaium');
  assert.equal(user.campusDomain, null); // Standard personal email gets clean null campus

  // 5. Academic email registers with automatic Campus Ring detection
  const app2 = new MobileAppClientEngine('day');
  const regCampus = app2.register({
    displayName: 'Rifat Hasan',
    handle: 'rifat',
    password: 'password456',
    city: 'Dhaka',
    campusEmail: 'rifat@buet.ac.bd',
    over18Confirmed: true,
  });
  assert.equal(regCampus.user.campusDomain, 'buet.ac.bd');

  // 6. Multimodal 15s voice note & anti-paste protection
  assert.throws(
    () =>
      app.dropFlare({
        topicText: 'Pasted text slop',
        modality: 'LIVE_KEYSTROKE',
        pasteDetected: true,
      }),
    /Copy-paste is disabled/i,
  );

  const sampleAudio = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////';
  const voiceMoment = app.dropFlare({
    topicText: 'Evening coffee at Halcyon 4th',
    modality: 'VOICE_WAVEFORM',
    audioDataUrl: sampleAudio,
    audioDurationSec: 12,
  });
  assert.equal(voiceMoment.modality, 'VOICE_WAVEFORM');
  assert.equal(voiceMoment.audioDurationSec, 12);
  assert.equal(app.getFeedCapsules().length, 1);

  // 7. Pod Join, Resonate & Dynamic Island
  const join = app.joinPod(voiceMoment.podId);
  assert.equal(join.membersCount, 1);

  const island = app.createActivePodIsland(voiceMoment.podId, 2400);
  assert.equal(island.state, 'POD_ACTIVE');
  assert.equal(island.leadingIcon, 'pod-campfire');

  // 8. Mobile Device Integrity & Anti-Tamper Cryptographic Signing
  const integrity = app.verifyDeviceIntegrity();
  assert.equal(integrity.isHardwareEnclaveSecure, true);
  assert.equal(integrity.isCompromisedEnvironment, false);
  assert.equal(integrity.antiDebugActive, true);
  assert.ok(integrity.appAttestToken.startsWith('attest_'));

  const signed = app.signMobileRequest({ action: 'DROP_FLARE', podId: voiceMoment.podId });
  assert.equal(typeof signed.signature, 'string');
  assert.equal(signed.signature.length, 64);
  assert.equal(signed.nonce.length, 24);
  assert.ok(signed.timestamp > 0);

  // 9. Rich Mobile Profile Update, Cover/Avatar Assets & Privacy Guard
  const updatedAccount = app.updateProfile({
    headline: 'Mobile Engineer at Flare',
    bio: 'Building native 120fps spatial experiences.',
    workplace: 'Flare Labs',
    jobTitle: 'Mobile Architect',
    education: 'BUET',
    gender: 'male',
    relationshipStatus: 'single',
    hometown: 'Dhaka',
    website: 'flare.app',
    phone: '+8801711111111',
    showContactInfo: false,
  });
  assert.equal(updatedAccount.profile.workplace, 'Flare Labs');
  assert.equal(updatedAccount.profile.education, 'BUET');
  assert.equal(updatedAccount.profile.website, 'https://flare.app');
  const myView = app.viewUserProfile('kaium');
  assert.equal(myView.isOwnProfile, true);
  assert.equal(myView.phone, '+8801711111111');
  assert.equal(myView.postCount, 1);
  assert.equal(app.getNotifications().unreadCount, 0);

  // 10. Mobile Enterprise Talks (Knocks Anti-Spam Cap, Idempotency & Sent -> Delivered -> Read Receipts)
  app.register({
    displayName: 'Nabila Karim',
    handle: 'nabila_mob',
    password: 'password789',
    city: 'Dhaka',
    over18Confirmed: true,
  });
  app.login('kaium', 'password123');
  const dm1 = app.sendTalkMessage({
    recipientHandle: 'nabila_mob',
    clientMsgId: 'idem_mob_1',
    text: 'Hey Nabila, sending a polite Knock!',
  });
  assert.equal(dm1.seq, 1);
  assert.equal(dm1.deliveryState, 'SENT');
  // Idempotent retry returns exact same message without duplicating
  const dm1Retry = app.sendTalkMessage({
    recipientHandle: 'nabila_mob',
    clientMsgId: 'idem_mob_1',
    text: 'Hey Nabila, sending a polite Knock!',
  });
  assert.equal(dm1Retry.messageId, dm1.messageId);

  app.sendTalkMessage({ recipientHandle: 'nabila_mob', text: 'Intro 2' });
  app.sendTalkMessage({ recipientHandle: 'nabila_mob', text: 'Intro 3' });
  assert.throws(
    () => app.sendTalkMessage({ recipientHandle: 'nabila_mob', text: 'Spam 4th message' }),
    /accept your Knock/i,
  );

  // Recipient logs in: acknowledges Delivered, then Read, and replies (auto-promoting Knock to Circle!)
  app.login('nabila_mob', 'password789');
  const knocksBeforeAccept = app.getTalksInbox('knocks');
  assert.equal(knocksBeforeAccept.threads.length, 1);
  assert.equal(knocksBeforeAccept.unreadCount, 3);

  const afterDeliv = app.markTalkThreadDeliveredAndRead('kaium', false);
  assert.equal(afterDeliv?.messages[0]?.deliveryState, 'DELIVERED');
  const afterRead = app.markTalkThreadDeliveredAndRead('kaium', true);
  assert.equal(afterRead?.messages[0]?.deliveryState, 'READ');
  const replyMsg = app.sendTalkMessage({
    recipientHandle: 'kaium',
    text: 'Accepted! Happy to talk.',
    replyToMessageId: dm1.messageId,
  });
  assert.equal(replyMsg.seq, 4);
  assert.ok(replyMsg.cipherPayloadB64 && replyMsg.cipherPayloadB64.length > 0);
  assert.equal(replyMsg.envelopeVerified, true);
  assert.ok(replyMsg.replyPreview?.includes('sending a polite Knock'));

  // Reactions, Edit, Pin, Typing & Unsend parity
  const reacted = app.reactToTalkMessage(replyMsg.threadId, replyMsg.messageId, 'spark');
  assert.equal(reacted.reactions.spark.length, 1);
  const edited = app.editTalkMessage(replyMsg.threadId, replyMsg.messageId, 'Accepted! Excited to chat.');
  assert.equal(edited.isEdited, true);
  assert.equal(edited.text, 'Accepted! Excited to chat.');
  const pinnedThread = app.pinTalkMessage(replyMsg.threadId, replyMsg.messageId);
  assert.equal(pinnedThread.pinnedMessageId, replyMsg.messageId);

  app.setTalkTyping(replyMsg.threadId, true, 10_000);
  app.login('kaium', 'password123');
  assert.equal(app.isPeerTypingInThread(replyMsg.threadId, 12_000), true);
  assert.equal(app.isPeerTypingInThread(replyMsg.threadId, 20_000), false);

  // 11. Mobile UI/UX Chrome Parity: Non-duplicated TopBar/BottomBar, Custom Talks Icon Tint, 1x4 Profile Stats, Settings & 2-Step Logout, Structured Toast Card
  const homeChrome = app.getShellChrome();
  assert.deepEqual(
    homeChrome.topBar.rightActions.map((a) => a.id),
    ['search', 'notifications'],
  );
  assert.equal(homeChrome.bottomTabBar.tabCount, 5);
  assert.deepEqual(
    homeChrome.bottomTabBar.tabs.map((t) => t.label),
    ['Home', 'Talks', 'Live', 'Close', 'Profile'],
  );
  // Inactive Talks tab uses slate tint on template-alpha-mask; switching to Talks turns it active magenta!
  assert.equal(homeChrome.bottomTabBar.tabs[1].customMaskedAsset?.renderMode, 'template-alpha-mask');
  assert.equal(homeChrome.bottomTabBar.tabs[1].customMaskedAsset?.tintColor, '#94A3B8'); // night mode inactive
  app.toggleTheme(); // switch back to day mode
  app.navigate('talks');
  const talksChrome = app.getShellChrome();
  assert.equal(talksChrome.bottomTabBar.tabs[1].isActive, true);
  assert.equal(talksChrome.bottomTabBar.tabs[1].customMaskedAsset?.tintColor, '#EC297B');
  // Compact single-row mobile composer spec
  assert.equal(talksChrome.composer.inputHeightDp, 42);
  assert.equal(talksChrome.composer.actionRowWrap, 'nowrap');

  // Global Topbar Member Search
  const hits = app.searchMembers('nabila');
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.handle, 'nabila_mob');
  app.closeTopSearch();

  // Profile 1x4 Horizontal Stats, No Duplicate Edit/Settings in Segmented Tabs, Dedicated Settings & 2-Step Logout Modal
  app.setProfileSubTab('settings');
  const profLayout = app.getProfileLayout();
  assert.equal(profLayout.statsGridColumns, 4);
  assert.deepEqual(
    profLayout.contentSegmentTabs.map((t) => t.label),
    ['Timeline', 'About'],
  );
  assert.equal(profLayout.settingsSection.visible, true);

  const modalState = app.requestLogout();
  assert.equal(modalState.isOpen, true);
  assert.ok(app.getCurrentUser() !== null); // NOT logged out until confirmed!
  app.cancelLogout();
  assert.equal(app.getLogoutConfirmationState().isOpen, false);
  assert.ok(app.getCurrentUser() !== null);

  // Structured Non-Oval Toast Card (14dp rounded rectangle, 62dp offset below topbar, dismissible)
  const errToast = app.showToast('Could not connect. Check your internet connection and try again.', true);
  assert.equal(errToast.shape, 'rounded-card');
  assert.equal(errToast.borderRadiusDp, 14);
  assert.equal(errToast.topOffsetDp, 62);
  assert.equal(errToast.dismissible, true);
  app.dismissToast();
  assert.equal(app.getActiveToast(), null);

  app.requestLogout();
  app.confirmLogout();
  assert.equal(app.getCurrentUser(), null);
});

test('11.5 apps/mobile: Live Network Client, Android Emulator URL Mapping, Token Storage & Network Firewall', async () => {
  // 1. Android Emulator loopback mapping: localhost -> 10.0.2.2
  const androidUrl = resolvePlatformApiBaseUrl({ platform: 'android', configuredUrl: 'http://localhost:3000', isEmulator: true });
  assert.equal(androidUrl, 'http://10.0.2.2:3000');

  const iosUrl = resolvePlatformApiBaseUrl({ platform: 'ios', configuredUrl: 'http://localhost:3000', isEmulator: true });
  assert.equal(iosUrl, 'http://localhost:3000');

  const remoteHttpsUrl = resolvePlatformApiBaseUrl({ platform: 'android', configuredUrl: 'https://api.flare.app', isEmulator: true });
  assert.equal(remoteHttpsUrl, 'https://api.flare.app');

  // 2. Human-Readable Network Error Firewall
  assert.equal(
    toMobileHumanNetworkError(new Error('fetch failed: ECONNREFUSED 127.0.0.1:3000')),
    'Could not connect. Check your internet connection and try again.',
  );
  assert.equal(
    toMobileHumanNetworkError(new Error('The operation was aborted due to timeout')),
    'Could not connect. Check your internet connection and try again.',
  );
  assert.equal(
    toMobileHumanNetworkError(new Error('ERR_INTERNAL_DB_UNAVAILABLE')),
    'Could not complete that action right now. Please try again.',
  );
  assert.equal(
    toMobileHumanNetworkError(new Error('That username is already taken.')),
    'That username is already taken.',
  );

  // 3. Token Storage Adapter
  const tokenStore = new InMemoryMobileTokenStorage();
  await tokenStore.setItem('flare_mobile_auth_token_v1', 'flr_tok_live_123');
  assert.equal(await tokenStore.getItem('flare_mobile_auth_token_v1'), 'flr_tok_live_123');
  await tokenStore.removeItem('flare_mobile_auth_token_v1');
  assert.equal(await tokenStore.getItem('flare_mobile_auth_token_v1'), null);

  // 4. Live API Client Construction & Base URL Switching
  const client = new FlareMobileLiveApiClient({ platform: 'android', isEmulator: true, storage: tokenStore });
  assert.equal(client.getBaseUrl(), 'https://kaium2005-aveline-backend.hf.space');
  client.setBaseUrl('http://192.168.1.50:3000', false);
  assert.equal(client.getBaseUrl(), 'http://192.168.1.50:3000');

  // 5. Mobile Production Doctor Check (Android & iOS Production Manifests)
  const doctor = runMobileProductionDoctor();
  assert.equal(doctor.ok, true);
  assert.equal(doctor.checks.length, 4);
  assert.ok(doctor.checks.every((c: { ok: boolean }) => c.ok));
});

test('11.6 apps/mobile: Native UI Components, Expo Root Tree, Navigation Chrome, Multimodal Composer & Screens Parity', async () => {
  const appCtrl = new FlareMobileAppController('android');
  const actions = appCtrl.getActions();

  // 1. Initial State: Unauthenticated -> Renders Auth Screen with Segmented Tabs
  let tree = appCtrl.render();
  assert.equal(tree.type, 'SafeAreaView');
  const authScreen = findFirstUiNodeByTestId(tree, 'mobile_auth_screen');
  assert.ok(authScreen !== null);

  // Theme Toggle on Auth Screen
  assert.equal(appCtrl.getState().theme, 'day');
  actions.toggleTheme();
  assert.equal(appCtrl.getState().theme, 'night');
  actions.toggleTheme();
  assert.equal(appCtrl.getState().theme, 'day');

  // Registration Flow
  await actions.register({
    displayName: 'Ayesha Rahman',
    handle: 'ayesha',
    password: 'password123',
    city: 'Dhaka',
    campusEmail: 'ayesha@du.ac.bd',
    bio: 'CS Student & Builder',
    over18Confirmed: true,
  });
  assert.equal(appCtrl.getState().isAuthenticated, true);
  assert.equal(appCtrl.getState().currentUser?.handle, 'ayesha');

  // 2. Authenticated State: Renders TopBar + HomeScreen + 5-Tab BottomBar
  tree = appCtrl.render();
  const topBar = findFirstUiNodeByTestId(tree, 'mobile_topbar');
  assert.ok(topBar !== null);
  const bottomNav = findFirstUiNodeByTestId(tree, 'mobile_bottom_nav');
  assert.ok(bottomNav !== null);

  // Bottom Tabs Count & Labels
  const tabs = findUiNodesByTestId(tree, 'tab_home')
    .concat(findUiNodesByTestId(tree, 'tab_talks'))
    .concat(findUiNodesByTestId(tree, 'tab_live'))
    .concat(findUiNodesByTestId(tree, 'tab_close'))
    .concat(findUiNodesByTestId(tree, 'tab_profile'));
  assert.equal(tabs.length, 5);

  // Talks Custom Icon Asset exists in the Talks tab
  const talksCustomIcon = findFirstUiNodeByTestId(tree, 'tab_talks_custom_icon');
  assert.ok(talksCustomIcon !== null);

  // 3. Multimodal Composer: Text, Voice, Camera modes & Posting
  const composer = findFirstUiNodeByTestId(tree, 'mobile_composer');
  assert.ok(composer !== null);
  actions.setComposerText('Testing live moment from mobile native client');
  assert.equal(appCtrl.getState().composerText, 'Testing live moment from mobile native client');
  await actions.submitPost();
  assert.equal(appCtrl.getState().composerText, ''); // cleared after successful post

  // Toast confirmation appears
  assert.ok(appCtrl.getState().activeToast !== null);
  assert.equal(appCtrl.getState().activeToast?.variant, 'success');
  tree = appCtrl.render();
  const toastCard = findFirstUiNodeByTestId(tree, 'mobile_toast_card');
  assert.ok(toastCard !== null);
  actions.dismissToast();
  assert.equal(appCtrl.getState().activeToast, null);

  // 4. Navigation to Direct Messaging ("Talks") Screen
  actions.navigate('talks');
  assert.equal(appCtrl.getState().activeSurface, 'talks');
  tree = appCtrl.render();
  const talksScreen = findFirstUiNodeByTestId(tree, 'talks_inbox_screen');
  assert.ok(talksScreen !== null);

  // Folders: Circle & Knocks
  actions.setTalksFolder('knocks');
  assert.equal(appCtrl.getState().talksFolder, 'knocks');
  actions.setTalksFolder('circle');
  assert.equal(appCtrl.getState().talksFolder, 'circle');

  // 5. Navigation to Live Pod Screen
  actions.navigate('pod');
  assert.equal(appCtrl.getState().activeSurface, 'pod');
  tree = appCtrl.render();
  const podScreen = findFirstUiNodeByTestId(tree, 'mobile_pod_screen');
  assert.ok(podScreen !== null);
  await actions.joinPod('pod_dhaka_central');

  // 6. Navigation to Close Circle Orbits Screen
  actions.navigate('orbits');
  assert.equal(appCtrl.getState().activeSurface, 'orbits');
  tree = appCtrl.render();
  const orbitsScreen = findFirstUiNodeByTestId(tree, 'mobile_orbits_screen');
  assert.ok(orbitsScreen !== null);

  // 7. Navigation to Notifications Screen
  actions.navigate('notifications');
  assert.equal(appCtrl.getState().activeSurface, 'notifications');
  tree = appCtrl.render();
  const notifScreen = findFirstUiNodeByTestId(tree, 'mobile_notifications_screen');
  assert.ok(notifScreen !== null);

  // 8. Navigation to Profile Screen (1x4 Stats, Timeline | About, Settings & Logout)
  actions.navigate('profile');
  assert.equal(appCtrl.getState().activeSurface, 'profile');
  tree = appCtrl.render();
  const profScreen = findFirstUiNodeByTestId(tree, 'mobile_profile_screen');
  assert.ok(profScreen !== null);

  // 1x4 horizontal stats bar
  const statsBar = findFirstUiNodeByTestId(tree, 'profile_stats_bar');
  assert.ok(statsBar !== null);
  assert.ok(findFirstUiNodeByTestId(tree, 'stat_posts') !== null);
  assert.ok(findFirstUiNodeByTestId(tree, 'stat_circle') !== null);
  assert.ok(findFirstUiNodeByTestId(tree, 'stat_close15') !== null);
  assert.ok(findFirstUiNodeByTestId(tree, 'stat_trustAura') !== null);

  // Switch to Settings
  actions.setProfileSubTab('settings');
  tree = appCtrl.render();
  const settingsPanel = findFirstUiNodeByTestId(tree, 'profile_settings_panel');
  assert.ok(settingsPanel !== null);

  // 9. 2-Step Logout Confirmation Modal
  actions.requestLogout();
  assert.equal(appCtrl.getState().logoutModal.isOpen, true);
  tree = appCtrl.render();
  const logoutModal = findFirstUiNodeByTestId(tree, 'logout_modal');
  assert.ok(logoutModal !== null);

  // Cancel logout preserves session
  actions.cancelLogout();
  assert.equal(appCtrl.getState().logoutModal.isOpen, false);
  assert.equal(appCtrl.getState().isAuthenticated, true);

  // Confirm logout clears session and returns to Auth Screen
  actions.requestLogout();
  actions.confirmLogout();
  assert.equal(appCtrl.getState().isAuthenticated, false);
  assert.equal(appCtrl.getState().currentUser, null);
  tree = appCtrl.render();
  assert.ok(findFirstUiNodeByTestId(tree, 'mobile_auth_screen') !== null);

  // 10. Verify Expo Root Component renders valid AST
  const rootNode = FlareExpoRoot();
  assert.ok(rootNode !== null && typeof rootNode === 'object');

  // 11. Verify Dynamic React Native Element Bridge & Fabric Safe-Mounting
  const { renderNativeNode } = await import('./ui/elements.js');
  const mockReact = {
    createElement: (comp: any, props: any, ...children: any[]) => {
      assert.ok(typeof comp !== 'string', `Component target must not be a string in React Native: ${comp}`);
      return { comp: comp?.name || 'NativeComponent', props, children };
    },
  };
  const mockReactNative = {
    View: function View() {},
    Text: function Text() {},
    TouchableOpacity: function TouchableOpacity() {},
    TextInput: function TextInput() {},
    ScrollView: function ScrollView() {},
    Image: function Image() {},
    Modal: function Modal() {},
    SafeAreaView: function SafeAreaView() {},
    StatusBar: function StatusBar() {},
  };

  const renderedAuthTree = renderNativeNode(tree, mockReact, mockReactNative) as any;
  assert.ok(renderedAuthTree !== null && typeof renderedAuthTree === 'object');
  assert.equal(renderedAuthTree.comp, 'SafeAreaView');
  assert.ok(Array.isArray(renderedAuthTree.props.style));
  assert.equal(renderedAuthTree.props.style[0].flex, 1);
  assert.equal(renderedAuthTree.props.style[0].width, '100%');
  assert.equal(renderedAuthTree.props.style[0].height, '100%');
});
