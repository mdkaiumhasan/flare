/**
 * FLARE Signature Floating Bottom Sheet — Post Action Sheet
 *
 * Unique Flare Design System (Obsidian Carbon Night / Alabaster Precision Day):
 * - Smooth slide-up React Native Modal with dimmed backdrop (tap outside to dismiss)
 * - Signature Flare drag-handle pill + compact Moment Preview Header (avatar, @handle, modality pill)
 * - Grouped elevated action cards with icon-in-tinted-circle, bold title, descriptive subtitle, and hairline dividers
 * - Distinct crimson safety / destructive section (Delete Moment for author, Report / Voice Abuse for peers)
 * - Easily extensible for future actions (Pin, Save, Share, Mute, etc.)
 */

import { View, Text, TouchableOpacity, Modal, Image, Icon } from '../elements.js';
import { IC } from '../icons.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';
import type { MobileCapsule } from '../../mobile-app-client.js';

interface SheetRowSpec {
  readonly testId: string;
  readonly icon: string;
  readonly title: string;
  readonly subtitle: string;
  readonly danger?: boolean;
  readonly accent?: boolean;
  readonly onPress: () => void;
}

export function renderMobilePostActionSheet(
  state: MobileAppState,
  actions: MobileAppActions,
  capsule: MobileCapsule | null
): FlareUiNode | null {
  if (!capsule || !state.openPostMenuId || state.openPostMenuId !== capsule.capsuleId) {
    return null;
  }

  const isNight = state.theme === 'night';
  const sheetBg = isNight ? '#121621' : '#FFFFFF';
  const groupBg = isNight ? '#181E2E' : '#F8FAFC';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';
  const dividerColor = isNight ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.06)';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';
  const iconCircleBg = isNight ? 'rgba(255, 255, 255, 0.07)' : '#FFFFFF';
  const accentCircleBg = isNight ? 'rgba(236, 41, 123, 0.16)' : 'rgba(236, 41, 123, 0.10)';
  const dangerCircleBg = isNight ? 'rgba(244, 63, 94, 0.16)' : '#FFF1F2';

  const user = state.currentUser;
  const isMine =
    (Boolean(capsule.authorUserId) && capsule.authorUserId === user?.userId) ||
    (Boolean(capsule.authorHandle) && capsule.authorHandle === user?.handle);

  const canEditTextOnly =
    isMine &&
    capsule.modality === 'LIVE_KEYSTROKE' &&
    !capsule.audioDataUrl &&
    !capsule.mediaDataUrl &&
    !capsule.videoDataUrl;

  const modalityLabel =
    capsule.videoDataUrl || capsule.modality === 'LIVE_VIDEO'
      ? 'Live Video'
      : capsule.audioDataUrl || capsule.modality === 'VOICE_WAVEFORM'
        ? 'Voice Moment'
        : capsule.mediaDataUrl || capsule.modality === 'DUAL_LIVE_LENS'
          ? 'Live Lens'
          : 'Text Moment';

  const authorAvatar =
    capsule.authorAvatarDataUrl || (isMine ? user?.profile?.avatarDataUrl ?? null : null);

  const snippet = (capsule.topicText || capsule.unlockedTopic || modalityLabel).slice(0, 64);

  const closeSheet = () => actions.togglePostMenu?.(null);

  const renderRow = (row: SheetRowSpec, isLast: boolean): FlareUiNode =>
    View(
      { key: row.testId },
      TouchableOpacity(
        {
          testId: row.testId,
          activeOpacity: 0.72,
          onPress: row.onPress,
          style: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 13,
            paddingHorizontal: 14,
            gap: 13,
          },
        },
        View(
          {
            style: {
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: row.danger
                ? dangerCircleBg
                : row.accent
                  ? accentCircleBg
                  : iconCircleBg,
              borderWidth: row.danger || row.accent ? 0 : 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Icon({
            name: row.icon,
            size: 19,
            color: row.danger ? '#E11D48' : row.accent ? '#EC297B' : txtColor,
          })
        ),
        View(
          { style: { flex: 1 } },
          Text(
            {
              style: {
                fontSize: 14.5,
                fontWeight: '700',
                color: row.danger ? '#E11D48' : txtColor,
              },
            },
            row.title
          ),
          Text(
            {
              style: {
                fontSize: 12,
                color: subColor,
                marginTop: 1,
              },
            },
            row.subtitle
          )
        ),
        Icon({
          name: IC.CHEVRON_FORWARD,
          size: 16,
          color: row.danger ? 'rgba(225, 29, 72, 0.55)' : subColor,
        })
      ),
      !isLast
        ? View({
            style: {
              height: 1,
              backgroundColor: dividerColor,
              marginLeft: 65,
              marginRight: 14,
            },
          })
        : null
    );

  // Group 1: Moment & Author Controls
  const primaryRows: SheetRowSpec[] = [];
  if (isMine && canEditTextOnly) {
    primaryRows.push({
      testId: `capsule_edit_btn_${capsule.capsuleId}`,
      icon: IC.EDIT,
      title: 'Edit Moment',
      subtitle: 'Update your written text thought',
      accent: true,
      onPress: () => actions.startEditPost?.(capsule.capsuleId, capsule.topicText),
    });
  }
  primaryRows.push({
    testId: `capsule_copy_link_${capsule.capsuleId}`,
    icon: IC.LINK,
    title: 'Copy Moment Link',
    subtitle: 'Share a direct Flare link to this post',
    onPress: () => {
      closeSheet();
      actions.showToast(`Link copied: flare.app/post/${capsule.capsuleId}`);
    },
  });

  // Group 2: Destructive / Safety Zone
  const safetyRows: SheetRowSpec[] = isMine
    ? [
        {
          testId: `capsule_delete_btn_${capsule.capsuleId}`,
          icon: IC.TRASH,
          title: 'Delete Moment',
          subtitle: 'Permanently remove from Home feed & Profile',
          danger: true,
          onPress: () => {
            closeSheet();
            void actions.deletePost?.(capsule.capsuleId);
          },
        },
      ]
    : [
        {
          testId: `capsule_report_btn_${capsule.capsuleId}`,
          icon: IC.FLAG,
          title: capsule.audioDataUrl ? 'Report Voice Abuse' : 'Report Moment',
          subtitle: capsule.audioDataUrl
            ? 'Verified automatically via Flare Voice Safety Shield'
            : 'Verified automatically via Flare Safety Shield',
          danger: true,
          onPress: () => {
            closeSheet();
            void actions.reportPost?.(
              capsule.capsuleId,
              capsule.audioDataUrl ? 'VOICE_ABUSE' : 'ABUSIVE_LANGUAGE'
            );
          },
        },
      ];

  return Modal(
    {
      testId: 'post_action_sheet_modal',
      transparent: true,
      animationType: 'slide',
      visible: true,
      onRequestClose: closeSheet,
    },
    View(
      {
        testId: 'post_action_sheet_backdrop',
        style: {
          flex: 1,
          backgroundColor: 'rgba(10, 13, 20, 0.58)',
          justifyContent: 'flex-end',
        },
      },
      // Tap empty top area to dismiss smoothly
      TouchableOpacity({
        testId: 'post_action_sheet_dismiss_area',
        activeOpacity: 1,
        onPress: closeSheet,
        style: { flex: 1 },
      }),
      // Floating Flare Bottom Sheet Surface
      View(
        {
          testId: `capsule_menu_${capsule.capsuleId}`,
          style: {
            backgroundColor: sheetBg,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            borderTopWidth: 1,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: isNight ? 'rgba(236, 41, 123, 0.22)' : 'rgba(15, 23, 42, 0.08)',
            paddingHorizontal: 16,
            paddingTop: 10,
            paddingBottom: 28,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -8 },
            shadowOpacity: 0.24,
            shadowRadius: 24,
            elevation: 18,
          },
        },
        // Signature Flare Drag Handle Pill
        View(
          { style: { alignItems: 'center', marginBottom: 14 } },
          View({
            style: {
              width: 42,
              height: 4.5,
              borderRadius: 999,
              backgroundColor: isNight ? 'rgba(236, 41, 123, 0.55)' : '#CBD5E1',
            },
          })
        ),
        // Context Header Card (Unique to Flare)
        View(
          {
            style: {
              flexDirection: 'row',
              alignItems: 'center',
              gap: 11,
              padding: 12,
              borderRadius: 16,
              backgroundColor: groupBg,
              borderWidth: 1,
              borderColor: bdrColor,
              marginBottom: 12,
            },
          },
          authorAvatar
            ? Image({
                source: { uri: authorAvatar },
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
                  { style: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' } },
                  capsule.authorDisplayName[0] ?? 'F'
                )
              ),
          View(
            { style: { flex: 1 } },
            View(
              { style: { flexDirection: 'row', alignItems: 'center', gap: 6 } },
              Text(
                { style: { fontSize: 13.5, fontWeight: '800', color: txtColor } },
                capsule.authorDisplayName
              ),
              View(
                {
                  style: {
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: accentCircleBg,
                  },
                },
                Text(
                  { style: { fontSize: 10, fontWeight: '800', color: '#EC297B' } },
                  modalityLabel
                )
              )
            ),
            Text(
              { style: { fontSize: 12, color: subColor, marginTop: 2 } },
              snippet
            )
          )
        ),
        // Group 1: Moment & Author Actions
        View(
          {
            style: {
              backgroundColor: groupBg,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: bdrColor,
              overflow: 'hidden',
              marginBottom: 10,
            },
          },
          ...primaryRows.map((r, i) => renderRow(r, i === primaryRows.length - 1))
        ),
        // Immutable Live Media Note (only when author opens sheet on a photo/voice/video moment)
        isMine && !canEditTextOnly
          ? View(
              {
                style: {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  marginBottom: 10,
                  borderRadius: 12,
                  backgroundColor: isNight ? 'rgba(99, 102, 241, 0.10)' : '#F1F5F9',
                },
              },
              Icon({ name: IC.SHIELD, size: 15, color: subColor }),
              Text(
                { style: { flex: 1, fontSize: 11.5, color: subColor, lineHeight: 16 } },
                'Live camera, voice & video moments cannot be edited to keep Flare 100% authentic.'
              )
            )
          : null,
        // Group 2: Destructive / Safety Zone
        View(
          {
            style: {
              backgroundColor: groupBg,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: isNight ? 'rgba(244, 63, 94, 0.22)' : 'rgba(225, 29, 72, 0.14)',
              overflow: 'hidden',
              marginBottom: 12,
            },
          },
          ...safetyRows.map((r, i) => renderRow(r, i === safetyRows.length - 1))
        ),
        // Clean Pill Cancel Button
        TouchableOpacity(
          {
            testId: 'post_action_sheet_cancel_btn',
            activeOpacity: 0.8,
            onPress: closeSheet,
            style: {
              height: 44,
              borderRadius: 999,
              backgroundColor: isNight ? '#1E2538' : '#F1F5F9',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            { style: { fontSize: 14, fontWeight: '700', color: txtColor } },
            'Cancel'
          )
        )
      )
    )
  );
}
