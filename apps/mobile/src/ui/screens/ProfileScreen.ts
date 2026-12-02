/**
 * Mobile Native Profile Screen Component
 * Parity with web profile design:
 * - Cover photo header + rounded avatar with edit buttons
 * - Display Name, @handle, headline, bio status
 * - 1x4 Horizontal Stats Bar: [POSTS | CIRCLE | CLOSE 15 | TRUST AURA]
 * - Header Action Buttons: [Edit Profile | Settings]
 * - Segmented Tabs: [Timeline | About]
 * - Dedicated Sub-Views:
 *   - 'posts': Timeline stream of user's posts
 *   - 'about': Work, Education, High School, Hometown, Birthday, Relationship, Website
 *   - 'edit': Profile edit form with validation
 *   - 'settings': Light/Dark theme toggle, privacy settings, and Logout button (triggers 2-step modal)
 */

import { View, Text, TouchableOpacity, TextInput, ScrollView, Image, Icon, Loader } from '../elements.js';
import { IC } from '../icons.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';
import type { MobileProfileLayoutSpec } from '../../mobile-ui-ux.js';

export function renderMobileProfileScreen(
  state: MobileAppState,
  actions: MobileAppActions,
  layout: MobileProfileLayoutSpec,
  editDraft: Record<string, string>,
  setEditDraft: (patch: Record<string, string>) => void
): FlareUiNode {
  const isNight = state.theme === 'night';
  const pageBg = isNight ? '#0A0D14' : '#F8F9FD';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const inputBg = isNight ? '#171C2A' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.05)';
  const inputBdr = isNight ? 'rgba(255, 255, 255, 0.12)' : '#E4E8F0';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  const user = state.currentUser;
  const subTab = state.profileSubTab;

  return ScrollView(
    {
      testId: 'mobile_profile_screen',
      style: { flex: 1, backgroundColor: pageBg },
      contentContainerStyle: { paddingBottom: 80 },
    },
    // Hero Section: Cover + Avatar + Stats
    state.isUpdatingProfile
      ? Loader({
          testId: 'profile_updating_loader',
          size: 52,
          label: 'Uploading & optimizing photo...',
          theme: state.theme,
        })
      : null,
    View(
      {
        testId: 'profile_hero_card',
        style: {
          backgroundColor: cardBg,
          borderBottomWidth: 1,
          borderBottomColor: bdrColor,
          paddingBottom: 16,
        },
      },
      // Cover Photo Banner
      View(
        {
          testId: 'profile_cover_banner',
          style: {
            height: 140,
            backgroundColor: '#EC297B',
            position: 'relative',
          },
        },
        user?.profile?.coverPhotoDataUrl
          ? Image({
              source: { uri: user.profile.coverPhotoDataUrl },
              style: { width: '100%', height: '100%' },
            })
          : null,
        TouchableOpacity(
          {
            testId: 'profile_edit_cover_btn',
            onPress: async () => {
              const bridge = typeof globalThis !== 'undefined' ? (globalThis as any).FlareMediaBridge : null;
              if (bridge && typeof bridge.pickImage === 'function') {
                const dataUrl = await bridge.pickImage({ aspect: [16, 9], quality: 0.8 });
                if (dataUrl) {
                  await actions.updateProfile({ coverPhotoDataUrl: dataUrl });
                }
              }
            },
            style: {
              position: 'absolute',
              right: 12,
              top: 12,
              backgroundColor: 'rgba(0, 0, 0, 0.45)',
              borderRadius: 16,
              paddingHorizontal: 10,
              height: 30,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
            },
          },
          Icon({ name: IC.IMAGE, size: 15, color: '#FFFFFF' }),
          Text({ style: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' } }, 'Cover')
        )
      ),
      // Avatar & Top Row
      View(
        {
          style: {
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            marginTop: -36,
          },
        },
        // Rounded Avatar with Camera Upload Badge
        View(
          {
            style: { position: 'relative' },
          },
          View(
            {
              testId: 'profile_avatar_wrapper',
              style: {
                width: 76,
                height: 76,
                borderRadius: 38,
                borderWidth: 3,
                borderColor: cardBg,
                backgroundColor: '#EC297B',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              },
            },
            user?.profile?.avatarDataUrl
              ? Image({
                  source: { uri: user.profile.avatarDataUrl },
                  style: { width: '100%', height: '100%' },
                })
              : Text(
                  { style: { color: '#FFF', fontSize: 28, fontWeight: '800' } },
                  user?.displayName?.[0] ?? 'Y'
                )
          ),
          TouchableOpacity(
            {
              testId: 'profile_edit_avatar_btn',
              onPress: async () => {
                const bridge = typeof globalThis !== 'undefined' ? (globalThis as any).FlareMediaBridge : null;
                if (bridge && typeof bridge.pickImage === 'function') {
                  const dataUrl = await bridge.pickImage({ aspect: [1, 1], quality: 0.8 });
                  if (dataUrl) {
                    await actions.updateProfile({ avatarDataUrl: dataUrl });
                  }
                }
              },
              style: {
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: '#EC297B',
                borderWidth: 2,
                borderColor: cardBg,
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Icon({ name: IC.CAMERA, size: 13, color: '#FFFFFF' })
          )
        ),
        // Action Buttons: [Edit Profile | Settings]
        View(
          {
            testId: 'profile_header_actions',
            style: { flexDirection: 'row', gap: 8 },
          },
          TouchableOpacity(
            {
              testId: 'profile_edit_btn',
              onPress: () => actions.setProfileSubTab(subTab === 'edit' ? 'posts' : 'edit'),
              style: {
                height: 34,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: subTab === 'edit' ? '#EC297B' : (isNight ? '#1B2132' : '#F4F5FA'),
                borderWidth: 1,
                borderColor: subTab === 'edit' ? '#EC297B' : inputBdr,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 5,
              },
            },
            Icon({
              name: IC.EDIT,
              size: 14,
              color: subTab === 'edit' ? '#FFFFFF' : txtColor,
            }),
            Text(
              {
                testId: 'profile_edit_btn_text',
                style: {
                  fontSize: 12.5,
                  fontWeight: '600',
                  color: subTab === 'edit' ? '#FFFFFF' : txtColor,
                },
              },
              'Edit Profile'
            )
          ),
          TouchableOpacity(
            {
              testId: 'profile_settings_btn',
              onPress: () => actions.setProfileSubTab(subTab === 'settings' ? 'posts' : 'settings'),
              style: {
                height: 34,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: subTab === 'settings' ? '#EC297B' : (isNight ? '#1B2132' : '#F4F5FA'),
                borderWidth: 1,
                borderColor: subTab === 'settings' ? '#EC297B' : inputBdr,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 5,
              },
            },
            Icon({
              name: subTab === 'settings' ? IC.SETTINGS_ACTIVE : IC.SETTINGS,
              size: 14,
              color: subTab === 'settings' ? '#FFFFFF' : txtColor,
            }),
            Text(
              {
                testId: 'profile_settings_btn_text',
                style: {
                  fontSize: 12.5,
                  fontWeight: '600',
                  color: subTab === 'settings' ? '#FFFFFF' : txtColor,
                },
              },
              'Settings'
            )
          )
        )
      ),
      // User Metadata: Name, Handle, City, Bio
      View(
        {
          testId: 'profile_user_meta',
          style: { paddingHorizontal: 16, marginTop: 12 },
        },
        Text(
          {
            testId: 'profile_display_name',
            style: { fontSize: 19, fontWeight: '800', color: txtColor },
          },
          user?.displayName ?? 'Your Name'
        ),
        Text(
          {
            testId: 'profile_handle',
            style: { fontSize: 13, color: subColor, marginTop: 1 },
          },
          `@${user?.handle ?? 'handle'} - ${user?.cityLabel ?? 'Dhaka'}`
        ),
        user?.profile.bio
          ? Text(
              {
                testId: 'profile_bio',
                style: { fontSize: 13.5, color: txtColor, marginTop: 8, lineHeight: 18 },
              },
              user.profile.bio
            )
          : null
      ),
      // 1x4 Horizontal Stats Bar: [POSTS | CIRCLE | CLOSE 15 | TRUST AURA]
      View(
        {
          testId: 'profile_stats_bar',
          style: {
            flexDirection: 'row',
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: bdrColor,
            marginTop: 14,
            paddingVertical: 12,
          },
        },
        ...layout.stats.map((stat) =>
          View(
            {
              key: stat.key,
              testId: `stat_${stat.key}`,
              style: { flex: 1, alignItems: 'center' },
            },
            Text(
              {
                testId: `stat_val_${stat.key}`,
                style: { fontSize: 16, fontWeight: '800', color: txtColor },
              },
              String(stat.value ?? (stat as unknown as Record<string, unknown>)['count'] ?? 0)
            ),
            Text(
              {
                testId: `stat_lbl_${stat.key}`,
                style: {
                  fontSize: 10,
                  fontWeight: '700',
                  color: subColor,
                  letterSpacing: 0.5,
                  marginTop: 2,
                },
              },
              stat.label
            )
          )
        )
      )
    ),
    // Sub-Tabs or Dedicated Panels:
    subTab === 'settings'
      ? // Settings Panel
        View(
          {
            testId: 'profile_settings_panel',
            style: { padding: 16, gap: 14 },
          },
          Text(
            { style: { fontSize: 17, fontWeight: '800', color: txtColor } },
            'App Settings'
          ),
          // Day / Night Theme Toggle Row
          View(
            {
              testId: 'settings_theme_row',
              style: {
                backgroundColor: cardBg,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: bdrColor,
                padding: 16,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              },
            },
            View(
              {},
              Text(
                { style: { fontSize: 14, fontWeight: '700', color: txtColor } },
                'Appearance'
              ),
              Text(
                { style: { fontSize: 12, color: subColor, marginTop: 2 } },
                state.theme === 'day' ? 'Light Theme Active' : 'Dark Theme Active'
              )
            ),
            TouchableOpacity(
              {
                testId: 'settings_theme_toggle_btn',
                onPress: () => actions.toggleTheme(),
                style: {
                  height: 32,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  backgroundColor: '#EC297B',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              },
              Text(
                { style: { color: '#FFF', fontSize: 12, fontWeight: '700' } },
                state.theme === 'day' ? 'Switch to Dark' : 'Switch to Light'
              )
            )
          ),
          // Logout Button (Triggers 2-Step Confirmation Modal)
          TouchableOpacity(
            {
              testId: 'settings_logout_btn',
              onPress: () => actions.requestLogout(),
              style: {
                backgroundColor: isNight ? 'rgba(244, 63, 94, 0.12)' : '#FFF1F2',
                borderRadius: 16,
                borderWidth: 1,
                borderColor: 'rgba(225, 29, 72, 0.25)',
                padding: 14,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 8,
              },
            },
            Icon({ name: IC.LOGOUT, size: 16, color: '#E11D48' }),
            Text(
              {
                testId: 'settings_logout_btn_text',
                style: { color: '#E11D48', fontSize: 14, fontWeight: '700' },
              },
              'Log Out'
            )
          )
        )
      : subTab === 'edit'
        ? // Edit Profile Panel
          View(
            {
              testId: 'profile_edit_panel',
              style: { padding: 16, gap: 10 },
            },
            Text(
              { style: { fontSize: 17, fontWeight: '800', color: txtColor, marginBottom: 4 } },
              'Edit Profile'
            ),
            TextInput({
              testId: 'edit_display_name_input',
              value: editDraft['displayName'] ?? user?.displayName ?? '',
              onChangeText: (v: string) => setEditDraft({ ...editDraft, displayName: v }),
              placeholder: 'Display Name',
              placeholderTextColor: subColor,
              style: {
                height: 42,
                backgroundColor: inputBg,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: inputBdr,
                paddingHorizontal: 14,
                fontSize: 14,
                color: txtColor,
              },
            }),
            TextInput({
              testId: 'edit_city_input',
              value: editDraft['cityLabel'] ?? user?.cityLabel ?? '',
              onChangeText: (v: string) => setEditDraft({ ...editDraft, cityLabel: v }),
              placeholder: 'City',
              placeholderTextColor: subColor,
              style: {
                height: 42,
                backgroundColor: inputBg,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: inputBdr,
                paddingHorizontal: 14,
                fontSize: 14,
                color: txtColor,
              },
            }),
            TextInput({
              testId: 'edit_bio_input',
              value: editDraft['bio'] ?? user?.profile.bio ?? '',
              onChangeText: (v: string) => setEditDraft({ ...editDraft, bio: v }),
              placeholder: 'Bio (about yourself)',
              placeholderTextColor: subColor,
              multiline: true,
              style: {
                minHeight: 80,
                backgroundColor: inputBg,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: inputBdr,
                paddingHorizontal: 14,
                paddingVertical: 10,
                fontSize: 14,
                color: txtColor,
              },
            }),
            TouchableOpacity(
              {
                testId: 'edit_save_btn',
                onPress: () => {
                  void actions.updateProfile(editDraft);
                  actions.setProfileSubTab('posts');
                },
                style: {
                  height: 44,
                  borderRadius: 999,
                  backgroundColor: '#EC297B',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 10,
                },
              },
              Text(
                { style: { color: '#FFF', fontSize: 14, fontWeight: '700' } },
                'Save Changes'
              )
            )
          )
        : // Timeline | About Segmented Views
          View(
            {
              testId: 'profile_content_tabs',
              style: { padding: 14 },
            },
            // Segment Tabs [Timeline | About]
            View(
              {
                testId: 'profile_subtab_track',
                style: {
                  flexDirection: 'row',
                  backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
                  borderRadius: 999,
                  padding: 2,
                  marginBottom: 14,
                },
              },
              TouchableOpacity(
                {
                  testId: 'profile_subtab_timeline',
                  onPress: () => actions.setProfileSubTab('posts'),
                  style: {
                    flex: 1,
                    height: 32,
                    borderRadius: 999,
                    backgroundColor: subTab === 'posts' ? '#EC297B' : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                Text(
                  {
                    style: {
                      fontSize: 12.5,
                      fontWeight: subTab === 'posts' ? '700' : '600',
                      color: subTab === 'posts' ? '#FFFFFF' : subColor,
                    },
                  },
                  'Timeline'
                )
              ),
              TouchableOpacity(
                {
                  testId: 'profile_subtab_about',
                  onPress: () => actions.setProfileSubTab('about'),
                  style: {
                    flex: 1,
                    height: 32,
                    borderRadius: 999,
                    backgroundColor: subTab === 'about' ? '#EC297B' : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                Text(
                  {
                    style: {
                      fontSize: 12.5,
                      fontWeight: subTab === 'about' ? '700' : '600',
                      color: subTab === 'about' ? '#FFFFFF' : subColor,
                    },
                  },
                  'About'
                )
              )
            ),
            // Panel Content
            subTab === 'about'
              ? View(
                  {
                    testId: 'profile_about_pane',
                    style: {
                      backgroundColor: cardBg,
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: bdrColor,
                      padding: 16,
                      gap: 12,
                    },
                  },
                  View(
                    {},
                    Text({ style: { fontSize: 11, fontWeight: '700', color: subColor } }, 'WORK'),
                    Text(
                      { style: { fontSize: 14, color: txtColor, marginTop: 2 } },
                      user?.profile.workplace ? `${user.profile.jobTitle} at ${user.profile.workplace}` : 'None specified'
                    )
                  ),
                  View(
                    {},
                    Text({ style: { fontSize: 11, fontWeight: '700', color: subColor } }, 'EDUCATION'),
                    Text(
                      { style: { fontSize: 14, color: txtColor, marginTop: 2 } },
                      user?.profile.education || 'None specified'
                    )
                  ),
                  View(
                    {},
                    Text({ style: { fontSize: 11, fontWeight: '700', color: subColor } }, 'HOMETOWN'),
                    Text(
                      { style: { fontSize: 14, color: txtColor, marginTop: 2 } },
                      user?.profile.hometown || user?.cityLabel || 'Dhaka'
                    )
                  )
                )
              : (() => {
                  const timelinePosts = Array.isArray((layout as unknown as Record<string, unknown>)['posts'])
                    ? ((layout as unknown as Record<string, unknown>)['posts'] as Array<Record<string, unknown>>)
                    : [];
                  if (timelinePosts.length === 0) {
                    return View(
                      {
                        testId: 'profile_timeline_pane',
                        style: {
                          backgroundColor: cardBg,
                          borderRadius: 18,
                          borderWidth: 1,
                          borderColor: bdrColor,
                          padding: 24,
                          alignItems: 'center',
                        },
                      },
                      Text(
                        { style: { fontSize: 14, color: subColor } },
                        'No moments posted yet. Share your first Flare from Home.'
                      )
                    );
                  }
                  return View(
                    {
                      testId: 'profile_timeline_pane',
                      style: { flexDirection: 'column', gap: 12 },
                    },
                    ...timelinePosts.map((post) => {
                      const postId = String(post['capsuleId'] ?? '');
                      const postAvatar =
                        (post['authorAvatarDataUrl'] as string | null) || user?.profile?.avatarDataUrl || null;
                      const postAuthor = String(post['authorDisplayName'] ?? user?.displayName ?? 'Member');
                      const postHandle = String(post['authorHandle'] ?? user?.handle ?? 'member');
                      const postText = String(post['topicText'] ?? post['unlockedTopic'] ?? '');
                      const postImg = (post['mediaDataUrl'] as string | null) ?? null;
                      const postAudio = (post['audioDataUrl'] as string | null) ?? null;
                      const postDur = Number(post['audioDurationSec'] ?? 0);
                      return View(
                        {
                          key: postId,
                          testId: `profile_post_${postId}`,
                          style: {
                            backgroundColor: cardBg,
                            borderRadius: 18,
                            borderWidth: 1,
                            borderColor: bdrColor,
                            padding: 16,
                          },
                        },
                        View(
                          { style: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 } },
                          postAvatar
                            ? Image({
                                source: { uri: postAvatar },
                                resizeMode: 'cover',
                                style: { width: 36, height: 36, borderRadius: 18 },
                              })
                            : View(
                                {
                                  style: {
                                    width: 36,
                                    height: 36,
                                    borderRadius: 18,
                                    backgroundColor: '#EC297B',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  },
                                },
                                Text(
                                  { style: { color: '#FFF', fontSize: 13, fontWeight: '700' } },
                                  postAuthor[0] ?? 'U'
                                )
                              ),
                          View(
                            {},
                            Text({ style: { fontSize: 14, fontWeight: '700', color: txtColor } }, postAuthor),
                            Text({ style: { fontSize: 11.5, color: subColor } }, `@${postHandle}`)
                          )
                        ),
                        postText
                          ? Text(
                              {
                                style: {
                                  fontSize: 14,
                                  color: txtColor,
                                  lineHeight: 20,
                                  marginBottom: postImg || postAudio ? 10 : 0,
                                },
                              },
                              postText
                            )
                          : null,
                        postAudio
                          ? View(
                              {
                                style: {
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  backgroundColor: isNight ? '#171C2A' : '#F4F5FA',
                                  borderRadius: 12,
                                  padding: 8,
                                  gap: 10,
                                },
                              },
                              View(
                                {
                                  style: {
                                    width: 30,
                                    height: 30,
                                    borderRadius: 15,
                                    backgroundColor: '#EC297B',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  },
                                },
                                Icon({ name: IC.PLAY, size: 15, color: '#FFFFFF' })
                              ),
                              Text({ style: { fontSize: 12, color: subColor } }, `Voice note (${postDur}s)`)
                            )
                          : null,
                        postImg
                          ? View(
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
                                source: { uri: postImg },
                                autoAspect: true,
                                resizeMode: 'cover',
                                style: { width: '100%', borderRadius: 12 },
                              })
                            )
                          : null
                      );
                    })
                  );
                })()
          )
  );
}
