/**
 * Mobile Native BottomTabBar Component
 * Professional 5-tab bottom navigation with Ionicons:
 * - [Home, Talks, Live, Close, Profile]
 * - Filled icon for active tab, outline for inactive
 * - Active tab color #EC297B, inactive color #64748B
 * - Unread count badge for Talks
 * - Safe area bottom inset support
 */

import { View, Text, TouchableOpacity, Icon, Image } from '../elements.js';
import { IC } from '../icons.js';
import { FLARE_TALKS_ICON_DATA_URI } from '../assets-base64.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobileBottomTabBar(state: MobileAppState, actions: MobileAppActions): FlareUiNode {
  const isNight = state.theme === 'night';
  const bgColor = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.11)' : '#E4E8F0';
  const activeColor = '#EC297B';
  const inactiveColor = isNight ? '#94A3B8' : '#64748B';

  const talksBadgeCount = state.unreadTalksCount;
  const talksBadgeLabel = talksBadgeCount > 99 ? '99+' : talksBadgeCount > 0 ? String(talksBadgeCount) : '';

  const tabs = [
    {
      id: 'radar' as const,
      label: 'Home',
      testId: 'tab_home',
      isActive: state.activeSurface === 'radar',
      badge: '',
      icon: IC.HOME,
      activeIcon: IC.HOME_ACTIVE,
    },
    {
      id: 'talks' as const,
      label: 'Talks',
      testId: 'tab_talks',
      isActive: state.activeSurface === 'talks',
      badge: talksBadgeLabel,
      icon: IC.CHAT,
      activeIcon: IC.CHAT_ACTIVE,
    },
    {
      id: 'pod' as const,
      label: 'Live',
      testId: 'tab_live',
      isActive: state.activeSurface === 'pod',
      badge: '',
      icon: IC.RADIO,
      activeIcon: IC.RADIO_ACTIVE,
    },
    {
      id: 'orbits' as const,
      label: 'Close',
      testId: 'tab_close',
      isActive: state.activeSurface === 'orbits',
      badge: '',
      icon: IC.PEOPLE,
      activeIcon: IC.PEOPLE_ACTIVE,
    },
    {
      id: 'profile' as const,
      label: 'Profile',
      testId: 'tab_profile',
      isActive: state.activeSurface === 'profile',
      badge: '',
      icon: IC.PERSON,
      activeIcon: IC.PERSON_ACTIVE,
    },
  ];

  return View(
    {
      testId: 'mobile_bottom_nav',
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        backgroundColor: bgColor,
        borderTopWidth: 1,
        borderTopColor: bdrColor,
        paddingVertical: 6,
        paddingBottom: 16, // Safe area bottom inset clearance
        minHeight: 60,
      },
    },
    ...tabs.map((tab) =>
      TouchableOpacity(
        {
          key: tab.id,
          testId: tab.testId,
          onPress: () => actions.navigate(tab.id),
          style: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 4,
            position: 'relative',
          },
        },
        tab.id === 'talks'
          ? Image({
              testId: 'tab_talks_custom_icon',
              source: { uri: FLARE_TALKS_ICON_DATA_URI },
              resizeMode: 'contain',
              style: {
                width: 22,
                height: 22,
                tintColor: tab.isActive ? activeColor : inactiveColor,
              },
            })
          : Icon({
              testId: `${tab.testId}_icon`,
              name: tab.isActive ? tab.activeIcon : tab.icon,
              size: 22,
              color: tab.isActive ? activeColor : inactiveColor,
            }),
        Text(
          {
            testId: `${tab.testId}_label`,
            style: {
              fontSize: 11,
              fontWeight: tab.isActive ? '700' : '500',
              color: tab.isActive ? activeColor : inactiveColor,
              marginTop: 3,
            },
          },
          tab.label
        ),
        tab.badge !== ''
          ? View(
              {
                testId: `${tab.testId}_badge`,
                style: {
                  position: 'absolute',
                  top: 2,
                  right: '25%',
                  minWidth: 16,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: '#EC297B',
                  borderWidth: 1.5,
                  borderColor: bgColor,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 3,
                },
              },
              Text(
                {
                  testId: `${tab.testId}_badge_text`,
                  style: { color: '#FFFFFF', fontSize: 9, fontWeight: '700' },
                },
                tab.badge
              )
            )
          : null
      )
    )
  );
}
