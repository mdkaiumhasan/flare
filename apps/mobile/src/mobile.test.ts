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
} from './index.js';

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
