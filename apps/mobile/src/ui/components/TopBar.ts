/**
 * Mobile Native TopBar Component
 * Matches mobile web layout:
 * - Brand title ("Flare") + Flame Logo Emblem
 * - Right actions: [Search trigger, Notifications bell with unread badge count]
 * - Non-duplicated: Talks is in the bottom bar, Notifications is exclusively in the TopBar!
 * - Safe Area Top Inset padding
 */

import { View, Text, TouchableOpacity, Image } from '../elements.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobileTopBar(state: MobileAppState, actions: MobileAppActions): FlareUiNode {
  const isNight = state.theme === 'night';
  const bgColor = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.11)' : '#E4E8F0';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  const badgeCount = state.unreadNotificationsCount;
  const badgeLabel = badgeCount > 99 ? '99+' : badgeCount > 0 ? String(badgeCount) : '';

  return View(
    {
      testId: 'mobile_topbar',
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 12, // Safe area top inset handled by container
        paddingBottom: 10,
        backgroundColor: bgColor,
        borderBottomWidth: 1,
        borderBottomColor: bdrColor,
      },
    },
    // Left: Brand Logo & Title
    TouchableOpacity(
      {
        testId: 'topbar_brand_btn',
        onPress: () => actions.navigate('radar'),
        style: { flexDirection: 'row', alignItems: 'center', gap: 10 },
      },
      Image({
        testId: 'topbar_brand_logo',
        source: { uri: 'assets/logo.png' },
        style: { width: 34, height: 34, borderRadius: 9 },
      }),
      Text(
        {
          testId: 'topbar_brand_title',
          style: {
            fontSize: 20,
            fontWeight: '800',
            color: txtColor,
            letterSpacing: -0.5,
          },
        },
        'Flare'
      )
    ),
    // Right Actions: Search + Notifications Bell
    View(
      {
        testId: 'topbar_right_actions',
        style: { flexDirection: 'row', alignItems: 'center', gap: 8 },
      },
      // Search Trigger Button
      TouchableOpacity(
        {
          testId: 'topbar_search_btn',
          onPress: () => (state.topSearchOpen ? actions.closeSearch() : actions.openSearch()),
          style: {
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
            borderWidth: 1,
            borderColor: bdrColor,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Text(
          {
            testId: 'topbar_search_icon',
            style: { fontSize: 16, color: subColor },
          },
          'Search'
        )
      ),
      // Notifications Bell Button
      TouchableOpacity(
        {
          testId: 'topbar_notifications_btn',
          onPress: () => actions.navigate('notifications'),
          style: {
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: state.activeSurface === 'notifications'
              ? '#EC297B'
              : (isNight ? '#1B2132' : '#F4F5FA'),
            borderWidth: 1,
            borderColor: state.activeSurface === 'notifications' ? '#EC297B' : bdrColor,
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          },
        },
        Text(
          {
            testId: 'topbar_notifications_icon',
            style: {
              fontSize: 16,
              color: state.activeSurface === 'notifications' ? '#FFFFFF' : subColor,
            },
          },
          'Bell'
        ),
        // Unread Badge
        badgeLabel !== ''
          ? View(
              {
                testId: 'topbar_notifications_badge',
                style: {
                  position: 'absolute',
                  top: -2,
                  right: -2,
                  minWidth: 18,
                  height: 18,
                  borderRadius: 9,
                  backgroundColor: '#EC297B',
                  borderWidth: 2,
                  borderColor: bgColor,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 4,
                },
              },
              Text(
                {
                  testId: 'topbar_notifications_badge_text',
                  style: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
                },
                badgeLabel
              )
            )
          : null
      )
    )
  );
}
