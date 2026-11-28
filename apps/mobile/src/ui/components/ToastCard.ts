/**
 * Mobile Native Toast Card Component
 * Redesigned structured card matching web redesign:
 * - Non-oval: 14dp rounded card with subtle elevation shadow
 * - Top offset 62dp: perfectly clears the TopBar with zero visual overlap
 * - Left accent border: 3.5dp (Green for success/notice, Red for error/action needed)
 * - Status icon badge (Success check / Error alert)
 * - Title ("Notice" / "Action needed") + clean message text
 * - Dismiss button (X)
 */

import { View, Text, TouchableOpacity } from '../elements.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobileToastCard(state: MobileAppState, actions: MobileAppActions): FlareUiNode | null {
  const toast = state.activeToast;
  if (!toast) return null;

  const isNight = state.theme === 'night';
  const bgColor = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.11)' : '#E4E8F0';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  const isError = toast.variant === 'error';
  const accentColor = isError ? '#E11D48' : '#059669';
  const badgeBg = isError
    ? (isNight ? 'rgba(244, 63, 94, 0.14)' : '#FFF1F2')
    : (isNight ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5');

  return View(
    {
      testId: 'mobile_toast_container',
      style: {
        position: 'absolute',
        top: 62, // 62dp offset below topbar
        left: 14,
        right: 14,
        zIndex: 999,
        alignItems: 'center',
      },
    },
    View(
      {
        testId: 'mobile_toast_card',
        style: {
          width: '100%',
          maxWidth: 420,
          backgroundColor: bgColor,
          borderRadius: 14, // Non-oval 14dp radius
          borderWidth: 1,
          borderColor: bdrColor,
          borderLeftWidth: 3.5,
          borderLeftColor: accentColor,
          padding: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.12,
          shadowRadius: 12,
          elevation: 5,
        },
      },
      // Status Icon Badge
      View(
        {
          testId: 'toast_badge_icon',
          style: {
            width: 32,
            height: 32,
            borderRadius: 8,
            backgroundColor: badgeBg,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Text(
          {
            testId: 'toast_badge_symbol',
            style: { color: accentColor, fontSize: 15, fontWeight: '700' },
          },
          isError ? '!' : 'OK'
        )
      ),
      // Body: Title + Message
      View(
        {
          testId: 'toast_body',
          style: { flex: 1 },
        },
        Text(
          {
            testId: 'toast_title',
            style: {
              fontSize: 12.5,
              fontWeight: '700',
              color: txtColor,
              marginBottom: 1,
            },
          },
          toast.title
        ),
        Text(
          {
            testId: 'toast_message',
            style: {
              fontSize: 12.5,
              fontWeight: '500',
              color: subColor,
              lineHeight: 16,
            },
          },
          toast.message
        )
      ),
      // Dismiss Button
      TouchableOpacity(
        {
          testId: 'toast_dismiss_btn',
          onPress: () => actions.dismissToast(),
          style: {
            width: 28,
            height: 28,
            borderRadius: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
          },
        },
        Text(
          {
            testId: 'toast_dismiss_icon',
            style: { color: subColor, fontSize: 14, fontWeight: '600' },
          },
          'X'
        )
      )
    )
  );
}
