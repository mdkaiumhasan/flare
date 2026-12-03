/**
 * Mobile Native Logout Confirmation Modal
 * 2-step confirmation modal preventing accidental instant logouts:
 * - Semi-transparent blurred backdrop
 * - Rounded 22dp modal card
 * - Clear warning title & account handle mention
 * - Safe "Cancel" and destructive "Log Out" action buttons
 */

import { View, Text, TouchableOpacity, Icon } from '../elements.js';
import { IC } from '../icons.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobileLogoutModal(state: MobileAppState, actions: MobileAppActions): FlareUiNode | null {
  const modal = state.logoutModal;
  if (!modal.isOpen) return null;

  const isNight = state.theme === 'night';
  const bgColor = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.11)' : '#E4E8F0';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  return View(
    {
      testId: 'logout_modal',
      style: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9999,
        elevation: 24,
      },
    },
    View(
      {
        testId: 'logout_modal_backdrop',
        style: {
          flex: 1,
          backgroundColor: 'rgba(15, 23, 42, 0.55)',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
        },
      },
      View(
        {
          testId: 'logout_modal_card',
          style: {
            width: '100%',
            maxWidth: 360,
            backgroundColor: bgColor,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: bdrColor,
            padding: 22,
            alignItems: 'center',
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: 0.25,
            shadowRadius: 24,
            elevation: 10,
          },
        },
        // Warning Icon Badge
        View(
          {
            testId: 'logout_modal_icon',
            style: {
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: isNight ? 'rgba(244, 63, 94, 0.15)' : '#FFF1F2',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
            },
          },
          Icon({
            name: IC.LOGOUT,
            size: 24,
            color: '#E11D48',
          })
        ),
        // Title
        Text(
          {
            testId: 'logout_modal_title',
            style: {
              fontSize: 17,
              fontWeight: '800',
              color: txtColor,
              marginBottom: 6,
              textAlign: 'center',
            },
          },
          modal.title
        ),
        // Message
        Text(
          {
            testId: 'logout_modal_message',
            style: {
              fontSize: 13,
              fontWeight: '500',
              color: subColor,
              textAlign: 'center',
              lineHeight: 18,
              marginBottom: 20,
            },
          },
          modal.message
        ),
        // Action Buttons Row: [Cancel, Log Out]
        View(
          {
            testId: 'logout_modal_buttons_row',
            style: {
              flexDirection: 'row',
              gap: 10,
              width: '100%',
            },
          },
          TouchableOpacity(
            {
              testId: 'logout_cancel_btn',
              onPress: () => actions.cancelLogout(),
              style: {
                flex: 1,
                height: 42,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: bdrColor,
                backgroundColor: isNight ? '#171C2A' : '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Text(
              {
                testId: 'logout_cancel_btn_text',
                style: { fontSize: 13.5, fontWeight: '600', color: txtColor },
              },
              modal.cancelLabel
            )
          ),
          TouchableOpacity(
            {
              testId: 'logout_confirm_btn',
              onPress: () => actions.confirmLogout(),
              style: {
                flex: 1,
                height: 42,
                borderRadius: 12,
                backgroundColor: '#E11D48',
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Text(
              {
                testId: 'logout_confirm_btn_text',
                style: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
              },
              modal.confirmLabel
            )
          )
        )
      )
    )
  );
}
