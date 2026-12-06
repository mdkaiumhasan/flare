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
    // Stories / Nearby Real Users Horizontal Carousel
    ScrollView(
      {
        testId: 'home_stories_carousel',
        horizontal: true,
        showsHorizontalScrollIndicator: false,
        style: {
          backgroundColor: cardBg,
          borderRadius: 18,
          borderWidth: 1,
          bdrColoror: bdrColor,
          marginBottom: 14,
        },
        contentContainerStyle: {
          flexDirection: 'row',
          gap: 14,
          padding: 12,
          alignItems: 'center',
        },
      },
      // Current User Story
      TouchableOpacity(
        {
          testId: 'story_item_self',
          onPress: () => actions.navigate('profile'),
          style: { alignItems: 'center', gap: 4, width: 60 },
        },
        View(
          {
            style: {
              width: 54,
              height: 54,
              borderRadius: 27,
              borderWidth: 2,
              bdrColoror: '#EC297B',
              padding: 2,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          user?.profile.avatarDataUrl
            ? Image({
                source: { uri: user.profile.avatarDataUrl },
                resizeMode: 'cover',
                style: { width: 46, height: 46, borderRadius: 23 },
              })
            : View(
                {
                  style: {
                    width: 46,
                    height: 46,
                    borderRadius: 23,
                    backgroundColor: '#EC297B',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                Text({ style: { color: '#FFF', fontSize: 16, fontWeight: '700' } }, 'You')
              )
        ),
        Text(
          { style: { fontSize: 11, fontWeight: '600', color: txtColor }, numberOfLines: 1 },
          'You'
        )
      ),
      ...(state.nearbyUsers ?? []).map((peer) => {
        const firstName = (peer.displayName || peer.handle || 'User').split(' ')[0] ?? 'User';
        const initial = firstName.slice(0, 1).toUpperCase();
        return TouchableOpacity(
          {
            key: peer.userId || peer.handle,
            testId: `story_item_${peer.handle}`,
            onPress: () => actions.navigate('talks'),
            style: { alignItems: 'center', gap: 4, width: 60 },
          },
          View(
            {
              style: {
                width: 54,
                height: 54,
                borderRadius: 27,
                borderWidth: 2,
                bdrColoror: '#EC297B',
                padding: 2,
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            peer.avatarDataUrl
              ? Image({
                  source: { uri: peer.avatarDataUrl },
                  resizeMode: 'cover',
                  style: { width: 46, height: 46, borderRadius: 23 },
                })
              : View(
                  {
                    style: {
                      width: 46,
                      height: 46,
                      borderRadius: 23,
                      backgroundColor: isNight ? '#1E2438' : '#FDF2F8',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  },
                  Text({ style: { color: '#EC297B', fontSize: 16, fontWeight: '800' } }, initial)
                )
          ),
          Text(
            { style: { fontSize: 11, fontWeight: '600', color: txtColor }, numberOfLines: 1 },
            firstName
          )
        );
      })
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
              bdrColoror: bdrColor,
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
                  bdrColoror: bdrColor,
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
              // Inline Text-Only Edit Box (when author clicks Edit from Bottom Sheet)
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
                        bdrColoror: '#EC297B',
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
                : null,
              // Post Actions: Single-line (Flare, Comment, Share, Sync icon-only + Join Pod text button)
              View(
                {
                  style: {
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    marginTop: 10,
                    paddingTop: 10,
                    borderTopWidth: 1,
                    borderTopColor: bdrColor,
                  },
                },
                View(
                  { style: { flexDirection: 'row', alignItems: 'center', gap: 6 } },
                  TouchableOpacity(
                    {
                      testId: `btn_flare_${capsule.capsuleId}`,
                      onPress: () => void actions.onTogglePostFlare?.(capsule.capsuleId),
                      style: {
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: capsule.viewerFlared
                          ? '#FF2A5F'
                          : isNight
                            ? 'rgba(255,255,255,0.06)'
                            : '#F1F5F9',
                      },
                    },
                    Icon({
                      name: 'flame-outline' as typeof IC.CHAT,
                      size: 14,
                      color: capsule.viewerFlared ? '#FFFFFF' : subColor,
                    }),
                    (capsule.flareCount ?? 0) > 0
                      ? Text(
                          {
                            style: {
                              fontSize: 11,
                              fontWeight: '700',
                              color: capsule.viewerFlared ? '#FFFFFF' : txtColor,
                            },
                          },
                          String(capsule.flareCount)
                        )
                      : null
                  ),
                  TouchableOpacity(
                    {
                      testId: `btn_comment_${capsule.capsuleId}`,
                      onPress: () => void actions.onToggleComments?.(capsule.capsuleId),
                      style: {
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: isNight ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                      },
                    },
                    Icon({ name: IC.CHAT, size: 14, color: subColor }),
                    (capsule.commentCount ?? 0) > 0
                      ? Text(
                          { style: { fontSize: 11, fontWeight: '700', color: txtColor } },
                          String(capsule.commentCount)
                        )
                      : null
                  ),
                  TouchableOpacity(
                    {
                      testId: `btn_share_${capsule.capsuleId}`,
                      onPress: () => actions.showToast?.('Post link copied', false),
                      style: {
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: isNight ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                      },
                    },
                    Icon({ name: 'share-social-outline' as typeof IC.CHAT, size: 14, color: subColor })
                  ),
                  TouchableOpacity(
                    {
                      testId: `btn_sync_${capsule.capsuleId}`,
                      onPress: () => actions.navigate?.('orbits'),
                      style: {
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: isNight ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                      },
                    },
                    Icon({ name: 'musical-notes-outline' as typeof IC.CHAT, size: 14, color: subColor })
                  )
                ),
                TouchableOpacity(
                  {
                    testId: `btn_join_pod_${capsule.capsuleId}`,
                    onPress: () => void actions.joinPod?.(capsule.podId),
                    style: {
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: '#FF2A5F',
                    },
                  },
                  Text({ style: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' } }, 'Join Pod'),
                  Icon({ name: 'arrow-forward' as typeof IC.CHAT, size: 13, color: '#FFFFFF' })
                )
              ),
              state.openCommentsCapsuleId === capsule.capsuleId
                ? View(
                    {
                      style: {
                        marginTop: 10,
                        padding: 10,
                        borderRadius: 12,
                        backgroundColor: isNight ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                        borderWidth: 1,
                        bdrColoror: bdrColor,
                        gap: 8,
                      },
                    },
                    ...((state.postCommentsByCapsule?.[capsule.capsuleId] ?? []).length > 0
                      ? (state.postCommentsByCapsule?.[capsule.capsuleId] ?? []).map((cm) =>
                          View(
                            { key: cm.commentId, style: { gap: 2 } },
                            Text(
                              { style: { fontSize: 12, fontWeight: '700', color: txtColor } },
                              `${cm.authorDisplayName} @${cm.authorHandle}`
                            ),
                            Text({ style: { fontSize: 13, color: txtColor } }, cm.body)
                          )
                        )
                      : [
                          Text(
                            { style: { fontSize: 12, color: subColor } },
                            'No comments yet. Be the first to reply.'
                          ),
                        ]),
                    View(
                      { style: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 } },
                      TextInput({
                        testId: `input_comment_${capsule.capsuleId}`,
                        value: state.commentDraft ?? '',
                        onChangeText: (t: string) => actions.onSetCommentDraft?.(t),
                        placeholder: 'Write a comment...',
                        placeholderTextColor: subColor,
                        style: {
                          flex: 1,
                          height: 36,
                          borderRadius: 999,
                          borderWidth: 1,
                          bdrColoror: bdrColor,
                          paddingHorizontal: 12,
                          fontSize: 13,
                          color: txtColor,
                          backgroundColor: cardBg,
                        },
                      }),
                      TouchableOpacity(
                        {
                          testId: `btn_send_comment_${capsule.capsuleId}`,
                          onPress: () => void actions.onSubmitComment?.(capsule.capsuleId),
                          style: {
                            paddingHorizontal: 14,
                            height: 36,
                            borderRadius: 999,
                            backgroundColor: '#FF2A5F',
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                        },
                        Text({ style: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' } }, 'Send')
                      )
                    )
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
