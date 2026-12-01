/**
 * Mobile Native TopBar Component
 * Professional top navigation with Ionicons:
 * - Brand Flame Logo (base64 PNG) + "Flare" title
 * - Right actions: [Search icon, Notifications bell icon with unread badge]
 * - Safe Area Top Inset padding
 */

import { View, Text, TouchableOpacity, Image, Icon } from '../elements.js';
import { IC } from '../icons.js';
import { FLARE_OFFICIAL_LOGO_DATA_URI } from '../assets-base64.js';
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
        source: { uri: FLARE_OFFICIAL_LOGO_DATA_URI },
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
    // Right Actions: [Everyone | Campus] + Search + Notifications Bell
    View(
      {
        testId: 'topbar_right_actions',
        style: { flexDirection: 'row', alignItems: 'center', gap: 6 },
      },
      // Compact Everyone | Campus Pill Toggle
      View(
        {
          testId: 'home_filter_track',
          style: {
            flexDirection: 'row',
            backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
            borderRadius: 999,
            padding: 2,
            borderWidth: 1,
            borderColor: bdrColor,
          },
        },
        TouchableOpacity(
          {
            testId: 'home_filter_everyone',
            onPress: () => actions.setComposerCampusOnly(false),
            style: {
              paddingHorizontal: 9,
              height: 28,
              borderRadius: 999,
              backgroundColor: !state.composerCampusOnly ? '#EC297B' : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            {
              style: {
                fontSize: 11,
                fontWeight: !state.composerCampusOnly ? '700' : '500',
                color: !state.composerCampusOnly ? '#FFFFFF' : subColor,
              },
            },
            'Everyone'
          )
        ),
        TouchableOpacity(
          {
            testId: 'home_filter_campus',
            onPress: () => actions.setComposerCampusOnly(true),
            style: {
              paddingHorizontal: 9,
              height: 28,
              borderRadius: 999,
              backgroundColor: state.composerCampusOnly ? '#EC297B' : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            {
              style: {
                fontSize: 11,
                fontWeight: state.composerCampusOnly ? '700' : '500',
                color: state.composerCampusOnly ? '#FFFFFF' : subColor,
              },
            },
            'Campus'
          )
        )
      ),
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
        Icon({
          testId: 'topbar_search_icon',
          name: state.topSearchOpen ? IC.SEARCH_ACTIVE : IC.SEARCH,
          size: 20,
          color: subColor,
        })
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
        Icon({
          testId: 'topbar_notifications_icon',
          name: state.activeSurface === 'notifications' ? IC.BELL_ACTIVE : IC.BELL,
          size: 20,
          color: state.activeSurface === 'notifications' ? '#FFFFFF' : subColor,
        }),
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
