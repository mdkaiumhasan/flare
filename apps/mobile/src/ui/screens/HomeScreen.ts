/**
 * Mobile Native Home Screen Component (Radar & Spatial Feed)
 * - Top Filter Pills: [Everyone | Campus]
 * - Active Stories Carousel with Flare Gradient Rings
 * - Compact 42dp Multimodal Composer
 * - Live Feed stream of Capsules / Moments:
 *   - Live Keystroke Text moments
 *   - 15s Voice Waveform moments with play/pause
 *   - Dual Live Lens camera moments
 * - Mutual Curiosity Gate when empty
 */

import { View, Text, TouchableOpacity, ScrollView, Image, Icon, Loader, Video, AudioPlayer, TextInput } from '../elements.js';
import { IC } from '../icons.js';
import { renderMobileComposer } from '../components/Composer.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';
import type { MobileCapsule } from '../../mobile-app-client.js';

export function renderMobileHomeScreen(
  state: MobileAppState,
  actions: MobileAppActions,
  feedCapsules: readonly MobileCapsule[]
): FlareUiNode {
  const isNight = state.theme === 'night';
  const pageBg = isNight ? '#0A0D14' : '#F8F9FD';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.05)';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  const user = state.currentUser;

  return ScrollView(
    {
      testId: 'mobile_home_screen',
      style: { flex: 1, backgroundColor: pageBg },
      contentContainerStyle: { padding: 14, paddingBottom: 80 },
      onScrollEndDrag: (e: { nativeEvent?: { contentOffset?: { y?: number }; contentSize?: { height?: number }; layoutMeasurement?: { height?: number } } }) => {
        const ne = e?.nativeEvent;
        const y = ne?.contentOffset?.y ?? 0;
        const ch = ne?.contentSize?.height ?? 0;
        const lh = ne?.layoutMeasurement?.height ?? 0;
        if (y < -30) {
          void actions.refreshFeed?.();
        } else if (ch > lh && y + lh >= ch - 80) {
          if (state.hasMoreFeed) {
            void actions.loadMoreFeed?.();
          } else {
            void actions.refreshFeed?.();
          }
        }
      },
      onMomentumScrollEnd: (e: { nativeEvent?: { contentOffset?: { y?: number }; contentSize?: { height?: number }; layoutMeasurement?: { height?: number } } }) => {
        const ne = e?.nativeEvent;
        const y = ne?.contentOffset?.y ?? 0;
        const ch = ne?.contentSize?.height ?? 0;
        const lh = ne?.layoutMeasurement?.height ?? 0;
        if (ch > lh && y + lh >= ch - 80 && state.hasMoreFeed) {
          void actions.loadMoreFeed?.();
        }
      },
    },
    state.isRefreshingFeed
      ? Loader({
          testId: 'home_feed_loader',
          size: 48,
          label: 'Refreshing live moments...',
          theme: state.theme,
        })
      : null,
    // Stories Ring Carousel
    View(
      {
        testId: 'home_stories_carousel',
        style: {
          flexDirection: 'row',
          gap: 12,
          backgroundColor: cardBg,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: bdrColor,
          padding: 12,
          marginBottom: 14,
        },
      },
      // Current User Story
      TouchableOpacity(
        {
          testId: 'story_item_self',
          style: { alignItems: 'center', gap: 4 },
        },
        View(
          {
            style: {
              width: 52,
              height: 52,
              borderRadius: 26,
              borderWidth: 2,
              borderColor: '#EC297B',
              padding: 2,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          user?.profile.avatarDataUrl
            ? Image({
                source: { uri: user.profile.avatarDataUrl },
                style: { width: 44, height: 44, borderRadius: 22 },
              })
            : View(
                {
                  style: {
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: '#EC297B',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                Text({ style: { color: '#FFF', fontSize: 16, fontWeight: '700' } }, 'You')
              )
        ),
        Text(
          { style: { fontSize: 11, fontWeight: '600', color: txtColor } },
          'You'
        )
      )
    ),
    // Multimodal Moment Composer
    renderMobileComposer(state, actions),
    // Live Feed Capsules Stream
    feedCapsules.length === 0
      ? View(
          {
            testId: 'home_empty_feed',
            style: {
              backgroundColor: cardBg,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: bdrColor,
              padding: 28,
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: 10,
            },
          },
          Text(
            {
              testId: 'home_empty_title',
              style: {
                fontSize: 16,
                fontWeight: '700',
                color: txtColor,
                marginBottom: 6,
                textAlign: 'center',
              },
            },
            'No live posts nearby'
          ),
          Text(
            {
              testId: 'home_empty_subtitle',
              style: {
                fontSize: 13,
                color: subColor,
                textAlign: 'center',
                lineHeight: 18,
              },
            },
            `Share a moment above to open the first pod in ${user?.cityLabel ?? 'Dhaka'}.`
          )
        )
      : View(
          {
            testId: 'home_feed_list',
            style: { flexDirection: 'column', gap: 12 },
          },
          ...feedCapsules.map((capsule) =>
            View(
              {
                key: capsule.capsuleId,
                testId: `capsule_card_${capsule.capsuleId}`,
                style: {
                  backgroundColor: cardBg,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: bdrColor,
                  padding: 16,
                },
              },
              // Header
              View(
                {
                  style: {
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 10,
                  },
                },
                View(
                  { style: { flexDirection: 'row', alignItems: 'center', gap: 10 } },
                  (() => {
                    const avatarUri =
                      capsule.authorAvatarDataUrl ||
                      ((capsule.authorUserId && capsule.authorUserId === user?.userId) ||
                      (capsule.authorHandle && capsule.authorHandle === user?.handle)
                        ? user?.profile?.avatarDataUrl ?? null
                        : null);
                    return avatarUri
                      ? Image({
                          source: { uri: avatarUri },
                          resizeMode: 'cover',
                          style: { width: 38, height: 38, borderRadius: 19 },
                        })
                      : View(
                          {
                            style: {
                              width: 38,
                              height: 38,
                              borderRadius: 19,
                              backgroundColor: '#EC297B',
                              alignItems: 'center',
                              justifyContent: 'center',
                            },
                          },
                          Text(
                            { style: { color: '#FFF', fontSize: 13, fontWeight: '700' } },
                            capsule.authorDisplayName[0] ?? 'U'
                          )
                        );
                  })(),
                  View(
                    {},
                    Text(
                      { style: { fontSize: 14, fontWeight: '700', color: txtColor } },
                      capsule.authorDisplayName
                    ),
                    Text(
                      { style: { fontSize: 11.5, color: subColor } },
                      capsule.isEdited ? `@${capsule.authorHandle} · Edited` : `@${capsule.authorHandle}`
                    )
                  )
                ),
                View(
                  { style: { flexDirection: 'row', alignItems: 'center', gap: 6 } },
                  capsule.campusOnly
                    ? View(
                        {
                          style: {
                            paddingHorizontal: 8,
                            height: 22,
                            borderRadius: 999,
                            backgroundColor: isNight ? 'rgba(99, 102, 241, 0.15)' : '#EEF2FF',
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                        },
                        Text(
                          { style: { color: '#4F46E5', fontSize: 10.5, fontWeight: '700' } },
                          'Campus'
                        )
                      )
                    : null,
                  TouchableOpacity(
                    {
                      testId: `capsule_more_btn_${capsule.capsuleId}`,
                      onPress: () => actions.togglePostMenu?.(capsule.capsuleId),
                      style: {
                        width: 30,
                        height: 30,
                        borderRadius: 15,
                        alignItems: 'center',
                        justifyContent: 'center',
                      },
                    },
                    Icon({ name: IC.MORE, size: 18, color: subColor })
                  )
                )
              ),
              // Expandable 3-Dot Post Action Menu (extensible for future actions)
              state.openPostMenuId === capsule.capsuleId
                ? (() => {
                    const isMine =
                      (capsule.authorUserId && capsule.authorUserId === user?.userId) ||
                      (capsule.authorHandle && capsule.authorHandle === user?.handle);
                    const canEditTextOnly =
                      isMine &&
                      capsule.modality === 'LIVE_KEYSTROKE' &&
                      !capsule.audioDataUrl &&
                      !capsule.mediaDataUrl &&
                      !capsule.videoDataUrl;
                    return View(
                      {
                        testId: `capsule_menu_${capsule.capsuleId}`,
                        style: {
                          backgroundColor: isNight ? '#1B2132' : '#F8FAFC',
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: bdrColor,
                          paddingVertical: 4,
                          paddingHorizontal: 6,
                          marginBottom: 10,
                          gap: 2,
                        },
                      },
                      isMine && canEditTextOnly
                        ? TouchableOpacity(
                            {
                              testId: `capsule_edit_btn_${capsule.capsuleId}`,
                              onPress: () => actions.startEditPost?.(capsule.capsuleId, capsule.topicText),
                              style: {
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                paddingVertical: 8,
                                paddingHorizontal: 10,
                                borderRadius: 8,
                              },
                            },
                            Icon({ name: IC.EDIT, size: 15, color: txtColor }),
                            Text({ style: { fontSize: 13, fontWeight: '600', color: txtColor } }, 'Edit Post')
                          )
                        : null,
                      isMine
                        ? TouchableOpacity(
                            {
                              testId: `capsule_delete_btn_${capsule.capsuleId}`,
                              onPress: () => {
                                actions.togglePostMenu?.(null);
                                void actions.deletePost?.(capsule.capsuleId);
                              },
                              style: {
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                paddingVertical: 8,
                                paddingHorizontal: 10,
                                borderRadius: 8,
                              },
                            },
                            Icon({ name: IC.TRASH, size: 15, color: '#E11D48' }),
                            Text({ style: { fontSize: 13, fontWeight: '600', color: '#E11D48' } }, 'Delete Post')
                          )
                        : TouchableOpacity(
                            {
                              testId: `capsule_report_btn_${capsule.capsuleId}`,
                              onPress: () => {
                                actions.togglePostMenu?.(null);
                                void actions.reportPost?.(
                                  capsule.capsuleId,
                                  capsule.audioDataUrl ? 'VOICE_ABUSE' : 'ABUSIVE_LANGUAGE'
                                );
                              },
                              style: {
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                paddingVertical: 8,
                                paddingHorizontal: 10,
                                borderRadius: 8,
                              },
                            },
                            Icon({ name: IC.FLAG, size: 15, color: '#E11D48' }),
                            Text(
                              { style: { fontSize: 13, fontWeight: '600', color: '#E11D48' } },
                              capsule.audioDataUrl ? 'Report Voice Abuse' : 'Report Post'
                            )
                          )
                    );
                  })()
                : null,
              // Inline Text-Only Edit Box (when author clicks Edit)
              state.editingPostId === capsule.capsuleId
                ? View(
                    { style: { gap: 8, marginBottom: 8 } },
                    TextInput({
                      testId: `capsule_edit_input_${capsule.capsuleId}`,
                      value: state.editingPostText ?? '',
                      onChangeText: (t: string) => actions.setEditingPostText?.(t),
                      style: {
                        backgroundColor: isNight ? '#171C2A' : '#F4F5FA',
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: '#EC297B',
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        fontSize: 13.5,
                        color: txtColor,
                      },
                    }),
                    View(
                      { style: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 } },
                      TouchableOpacity(
                        {
                          onPress: () => actions.cancelEditPost?.(),
                          style: { paddingHorizontal: 12, height: 28, borderRadius: 999, justifyContent: 'center' },
                        },
                        Text({ style: { fontSize: 12, color: subColor, fontWeight: '600' } }, 'Cancel')
                      ),
                      TouchableOpacity(
                        {
                          testId: `capsule_edit_save_${capsule.capsuleId}`,
                          onPress: () => void actions.saveEditPost?.(),
                          style: {
                            paddingHorizontal: 14,
                            height: 28,
                            borderRadius: 999,
                            backgroundColor: '#EC297B',
                            justifyContent: 'center',
                          },
                        },
                        Text({ style: { fontSize: 12, color: '#FFFFFF', fontWeight: '700' } }, 'Save')
                      )
                    )
                  )
                : Text(
                    {
                      testId: `capsule_text_${capsule.capsuleId}`,
                      style: {
                        fontSize: 14,
                        color: txtColor,
                        lineHeight: 20,
                        marginBottom:
                          capsule.audioDataUrl || capsule.mediaDataUrl || capsule.videoDataUrl ? 10 : 0,
                      },
                    },
                    capsule.topicText
                  ),
              // Playable Theme-Color Waveform Voice Player
              capsule.audioDataUrl
                ? AudioPlayer({
                    testId: `capsule_voice_${capsule.capsuleId}`,
                    uri: capsule.audioDataUrl,
                    durationSec: capsule.audioDurationSec,
                    theme: state.theme,
                  })
                : null,
              // Live Photos (1-photo Facebook-style auto-aspect, or 2/3/4-photo adaptive grid)
              (() => {
                const imgs =
                  capsule.mediaUrls && capsule.mediaUrls.length > 0
                    ? capsule.mediaUrls
                    : capsule.mediaDataUrl
                      ? [capsule.mediaDataUrl]
                      : [];
                if (imgs.length === 0) return null;
                if (imgs.length === 1) {
                  return View(
                    {
                      style: {
                        width: '100%',
                        borderRadius: 12,
                        marginTop: 6,
                        overflow: 'hidden',
                        backgroundColor: isNight ? '#0D111A' : '#F1F5F9',
                      },
                    },
                    Image({
                      testId: `capsule_image_${capsule.capsuleId}`,
                      source: { uri: imgs[0] },
                      autoAspect: true,
                      resizeMode: 'cover',
                      style: { width: '100%', borderRadius: 12 },
                    })
                  );
                }
                return View(
                  {
                    testId: `capsule_image_grid_${capsule.capsuleId}`,
                    style: {
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: 4,
                      marginTop: 6,
                      borderRadius: 12,
                      overflow: 'hidden',
                    },
                  },
                  ...imgs.slice(0, 4).map((uri, i) =>
                    Image({
                      key: `img_${i}`,
                      source: { uri },
                      resizeMode: 'cover',
                      style: {
                        width: imgs.length === 3 && i === 0 ? '100%' : '49%',
                        height: imgs.length === 3 && i === 0 ? 220 : 170,
                        borderRadius: 8,
                      },
                    })
                  )
                );
              })(),
              // 60-Second Live Video Player
              capsule.videoDataUrl
                ? View(
                    { style: { marginTop: 6, borderRadius: 12, overflow: 'hidden' } },
                    Video({
                      testId: `capsule_video_${capsule.capsuleId}`,
                      uri: capsule.videoDataUrl,
                      durationSec: capsule.videoDurationSec ?? 0,
                    })
                  )
                : null
            )
          )
        ),
    state.isLoadingMoreFeed
      ? Loader({
          testId: 'home_feed_load_more_loader',
          size: 42,
          label: 'Loading more moments...',
          theme: state.theme,
        })
      : null
  );
}
