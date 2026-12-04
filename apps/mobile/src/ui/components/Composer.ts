/**
 * Mobile Native Multimodal Composer Component
 * 42dp single-row compact composer with:
 * - Avatar thumbnail
 * - TextInput ("What's happening nearby?")
 * - Single horizontal action bar with Ionicons: [Text, Voice, Camera | Post]
 * - Campus filter toggle
 * - Strict zero-emoji compliance
 */

import { View, Text, TouchableOpacity, TextInput, Image, Icon, Loader } from '../elements.js';
import { IC } from '../icons.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobileComposer(state: MobileAppState, actions: MobileAppActions): FlareUiNode {
  const isNight = state.theme === 'night';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const inputBg = isNight ? '#171C2A' : '#F4F5FA';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const inputBdr = isNight ? 'rgba(255, 255, 255, 0.12)' : '#E4E8F0';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';
  const user = state.currentUser;

  const vw =
    typeof globalThis !== 'undefined' && typeof (globalThis as any).FlareViewportWidth === 'number'
      ? Number((globalThis as any).FlareViewportWidth)
      : 412;
  const isSlimPhone = vw < 400;

  const modes = [
    { id: 'LIVE_KEYSTROKE' as const, label: 'Text', icon: IC.TEXT },
    { id: 'VOICE_WAVEFORM' as const, label: 'Voice', icon: IC.MIC },
    { id: 'DUAL_LIVE_LENS' as const, label: 'Camera', icon: IC.CAMERA },
    { id: 'LIVE_VIDEO' as const, label: 'Video', icon: IC.VIDEOCAM },
  ];

  const photoList = state.cameraPhotos && state.cameraPhotos.length > 0
    ? state.cameraPhotos
    : state.cameraPhotoDataUrl
      ? [state.cameraPhotoDataUrl]
      : [];
  const flipList = state.cameraPhotoFlipped ?? [];

  const hasContent =
    (state.composerModality === 'LIVE_KEYSTROKE' && state.composerText.trim().length >= 4) ||
    (state.composerModality === 'VOICE_WAVEFORM' && Boolean(state.voiceAudioDataUrl)) ||
    (state.composerModality === 'DUAL_LIVE_LENS' && photoList.length > 0) ||
    (state.composerModality === 'LIVE_VIDEO' && Boolean(state.videoDataUrl));

  return View(
    {
      testId: 'mobile_composer',
      style: {
        backgroundColor: cardBg,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: bdrColor,
        padding: 12,
        marginBottom: 12,
      },
    },
    // Top Row: Avatar + Input
    View(
      {
        testId: 'composer_input_row',
        style: { flexDirection: 'row', alignItems: 'center', gap: 10 },
      },
      user?.profile.avatarDataUrl
        ? Image({
            testId: 'composer_user_avatar',
            source: { uri: user.profile.avatarDataUrl },
            style: { width: 34, height: 34, borderRadius: 17 },
          })
        : View(
            {
              testId: 'composer_user_avatar_placeholder',
              style: {
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: '#EC297B',
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Text(
              { style: { color: '#FFF', fontSize: 13, fontWeight: '700' } },
              user?.displayName?.[0] ?? 'Y'
            )
          ),
      TextInput({
        testId: 'composer_text_input',
        value: state.composerText,
        onChangeText: (txt: string) => actions.setComposerText(txt),
        placeholder: "What's happening nearby?",
        placeholderTextColor: subColor,
        style: {
          flex: 1,
          height: 42, // 42dp compact height
          backgroundColor: inputBg,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: inputBdr,
          paddingHorizontal: 12,
          fontSize: 13.5,
          color: txtColor,
        },
      })
    ),
    // Bottom Action Row: [Modes (Text, Voice, Camera), Campus Pill | Post Button]
    View(
      {
        testId: 'composer_actions_row',
        style: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 10,
          gap: 6,
        },
      },
      // Modality Buttons (Responsive: Icon + Text on normal/wide phones, clean Icon pills on slim phones)
      View(
        {
          testId: 'composer_mode_pills',
          style: { flexDirection: 'row', gap: isSlimPhone ? 6 : 5, flexShrink: 1 },
        },
        ...modes.map((m) => {
          const isActive = state.composerModality === m.id;
          return TouchableOpacity(
            {
              key: m.id,
              testId: `composer_mode_${m.label.toLowerCase()}`,
              onPress: async () => {
                actions.setComposerModality(m.id);
                if (m.id === 'DUAL_LIVE_LENS' && photoList.length === 0) {
                  const bridge = typeof globalThis !== 'undefined' ? (globalThis as any).FlareMediaBridge : null;
                  if (bridge && typeof bridge.takePhoto === 'function') {
                    const res = await bridge.takePhoto();
                    if (res) {
                      const dataUrl = typeof res === 'string' ? res : res.dataUrl;
                      const isSelfie = typeof res === 'object' && Boolean(res.isSelfie);
                      if (dataUrl) {
                        if (actions.addCameraPhoto) actions.addCameraPhoto(dataUrl, isSelfie);
                        else actions.setCameraPhoto(dataUrl);
                      }
                    }
                  }
                }
              },
              style: {
                height: 30,
                minWidth: isSlimPhone ? 36 : undefined,
                paddingHorizontal: isSlimPhone ? 9 : 10,
                borderRadius: 999,
                backgroundColor: isActive ? '#EC297B' : (isNight ? '#1B2132' : '#F4F5FA'),
                borderWidth: 1,
                borderColor: isActive ? '#EC297B' : inputBdr,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: isSlimPhone ? 0 : 4,
              },
            },
            Icon({
              name: m.icon,
              size: isSlimPhone ? 16 : 14,
              color: isActive ? '#FFFFFF' : subColor,
            }),
            !isSlimPhone
              ? Text(
                  {
                    testId: `composer_mode_${m.label.toLowerCase()}_text`,
                    style: {
                      fontSize: 11.5,
                      fontWeight: isActive ? '700' : '600',
                      color: isActive ? '#FFFFFF' : subColor,
                    },
                  },
                  m.label
                )
              : null
          );
        })
      ),
      // Submit Post Button (Never overflows or crops)
      TouchableOpacity(
        {
          testId: 'composer_post_btn',
          onPress: () => {
            if (hasContent && !state.isSubmittingPost) {
              void actions.submitPost();
            }
          },
          disabled: !hasContent || state.isSubmittingPost,
          style: {
            height: 30,
            paddingHorizontal: 14,
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: hasContent ? '#EC297B' : (isNight ? '#262F44' : '#CBD5E1'),
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: 4,
          },
        },
        Icon({
          name: IC.SEND,
          size: 13,
          color: '#FFFFFF',
        }),
        Text(
          {
            testId: 'composer_post_btn_text',
            style: {
              fontSize: 12,
              fontWeight: '700',
              color: '#FFFFFF',
            },
          },
          state.isSubmittingPost ? 'Posting...' : 'Post'
        )
      )
    ),
    // Active Camera (up to 4 live photos + 1-tap Selfie Flip)
    state.composerModality === 'DUAL_LIVE_LENS'
      ? View(
          {
            testId: 'composer_camera_panel',
            style: {
              marginTop: 10,
              padding: 10,
              borderRadius: 12,
              backgroundColor: inputBg,
              borderWidth: 1,
              borderColor: inputBdr,
              gap: 8,
            },
          },
          View(
            { style: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
            Icon({ name: IC.CAMERA, size: 18, color: '#EC297B' }),
            Text(
              { style: { flex: 1, fontSize: 12, color: txtColor, fontWeight: '600' } },
              photoList.length > 0
                ? `${photoList.length}/4 live photos ready (tap Flip if mirrored)`
                : 'Live camera only (up to 4 photos, no gallery)'
            ),
            photoList.length < 4
              ? TouchableOpacity(
                  {
                    testId: 'composer_add_photo_btn',
                    onPress: async () => {
                      const bridge = typeof globalThis !== 'undefined' ? (globalThis as any).FlareMediaBridge : null;
                      if (bridge && typeof bridge.takePhoto === 'function') {
                        const res = await bridge.takePhoto();
                        if (res) {
                          const dataUrl = typeof res === 'string' ? res : res.dataUrl;
                          const isSelfie = typeof res === 'object' && Boolean(res.isSelfie);
                          if (dataUrl) {
                            if (actions.addCameraPhoto) actions.addCameraPhoto(dataUrl, isSelfie);
                            else actions.setCameraPhoto(dataUrl);
                          }
                        }
                      }
                    },
                    style: {
                      paddingHorizontal: 12,
                      height: 28,
                      borderRadius: 999,
                      backgroundColor: '#EC297B',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  },
                  Text(
                    { style: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' } },
                    photoList.length > 0 ? `+ Photo (${photoList.length}/4)` : 'Open Camera'
                  )
                )
              : null
          ),
          photoList.length > 0
            ? View(
                { style: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 } },
                ...photoList.map((uri, idx) => {
                  const isFlipped = Boolean(flipList[idx]);
                  return View(
                    {
                      key: `preview_${idx}`,
                      style: {
                        width: 74,
                        borderRadius: 10,
                        overflow: 'hidden',
                        borderWidth: 1,
                        borderColor: inputBdr,
                        backgroundColor: cardBg,
                      },
                    },
                    Image({
                      source: { uri },
                      resizeMode: 'cover',
                      style: {
                        width: 74,
                        height: 74,
                        transform: [{ scaleX: isFlipped ? -1 : 1 }],
                      },
                    }),
                    View(
                      { style: { flexDirection: 'row', justifyContent: 'space-between', padding: 3 } },
                      TouchableOpacity(
                        {
                          testId: `composer_flip_photo_${idx}`,
                          onPress: () => actions.toggleCameraPhotoFlip?.(idx),
                          style: { paddingHorizontal: 4, paddingVertical: 2 },
                        },
                        Text(
                          { style: { fontSize: 9.5, fontWeight: '700', color: isFlipped ? '#EC297B' : subColor } },
                          'Flip'
                        )
                      ),
                      TouchableOpacity(
                        {
                          testId: `composer_remove_photo_${idx}`,
                          onPress: () => actions.removeCameraPhoto?.(idx),
                          style: { paddingHorizontal: 4, paddingVertical: 2 },
                        },
                        Text({ style: { fontSize: 9.5, fontWeight: '700', color: '#E11D48' } }, 'X')
                      )
                    )
                  );
                })
              )
            : null
        )
      : null,
    // Active 60s Live Video Panel
    state.composerModality === 'LIVE_VIDEO'
      ? View(
          {
            testId: 'composer_video_panel',
            style: {
              marginTop: 10,
              padding: 10,
              borderRadius: 12,
              backgroundColor: inputBg,
              borderWidth: 1,
              borderColor: inputBdr,
              gap: 8,
            },
          },
          state.isUploadingVideo
            ? Loader({
                size: 40,
                label: 'Uploading & optimizing live video...',
                theme: state.theme,
              })
            : View(
                { style: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 } },
                Icon({ name: IC.VIDEOCAM, size: 18, color: '#EC297B' }),
                Text(
                  { style: { flex: 1, fontSize: 12, color: txtColor, fontWeight: '600' } },
                  state.videoDataUrl
                    ? `Live video ready (${state.videoDurationSec || 1}s / 60s max)`
                    : 'Record up to 1 minute (60s) live video'
                ),
                TouchableOpacity(
                  {
                    testId: 'composer_record_video_btn',
                    onPress: () => void actions.recordAndUploadVideo?.(),
                    style: {
                      paddingHorizontal: 12,
                      height: 28,
                      borderRadius: 999,
                      backgroundColor: '#EC297B',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  },
                  Text(
                    { style: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' } },
                    state.videoDataUrl ? 'Retake' : 'Record 60s'
                  )
                )
              )
        )
      : null,
    state.composerModality === 'VOICE_WAVEFORM'
      ? View(
          {
            testId: 'composer_voice_panel',
            style: {
              marginTop: 10,
              padding: 10,
              borderRadius: 12,
              backgroundColor: inputBg,
              borderWidth: 1,
              borderColor: inputBdr,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            },
          },
          Icon({ name: IC.MIC, size: 18, color: '#EC297B' }),
          Text(
            { style: { flex: 1, fontSize: 12, color: txtColor, fontWeight: '600' } },
            state.voiceAudioDataUrl
              ? `Voice note ready (${state.voiceDurationSec || 5}s / 30s max)`
              : '30s Voice Capsule mode selected'
          ),
          TouchableOpacity(
            {
              onPress: async () => {
                const bridge = typeof globalThis !== 'undefined' ? (globalThis as any).FlareMediaBridge : null;
                if (!bridge || typeof bridge.startVoiceRecording !== 'function') {
                  actions.showToast('Microphone bridge unavailable on this device.', true);
                  return;
                }
                if (state.isRecordingVoice) {
                  const res = await bridge.stopVoiceRecording();
                  actions.setVoiceRecording?.(false);
                  if (res && res.dataUrl) {
                    actions.setVoiceData(res.dataUrl, res.durationSec || 5);
                  }
                } else {
                  const started = await bridge.startVoiceRecording();
                  if (started) {
                    actions.setVoiceRecording?.(true);
                  }
                }
              },
              style: {
                paddingHorizontal: 12,
                height: 28,
                borderRadius: 999,
                backgroundColor: state.isRecordingVoice ? '#EF4444' : '#EC297B',
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Text(
              { style: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' } },
              state.isRecordingVoice ? 'Stop & Save' : 'Record 30s'
            )
          )
        )
      : null
  );
}
