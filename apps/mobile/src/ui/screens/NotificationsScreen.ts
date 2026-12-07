/**
 * Mobile Native Notifications Screen Component
 * - Minimal standard flat list with ONLY [All | Unread] filter
 * - Zero inner action buttons; tapping any row marks read and opens its linked target
 */

import { View, Text, TouchableOpacity, ScrollView } from '../elements.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';
import type { MobileNotificationItem } from '../../mobile-app-client.js';

export function renderMobileNotificationsScreen(
  state: MobileAppState,
  actions: MobileAppActions,
  notifications: readonly MobileNotificationItem[],
  filter: 'all' | 'unread' = 'all',
  setFilter: (f: 'all' | 'unread') => void = () => {}
): FlareUiNode {
  const isNight = state.theme === 'night';
  const pageBg = isNight ? '#0A0D14' : '#F8F9FD';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  const isUnreadFilter = filter === 'unread';
  const unreadCnt = notifications.filter((n) => !n.isRead).length;
  const filtered = notifications.filter((n) => (isUnreadFilter ? !n.isRead : true));

  return ScrollView(
    {
      testId: 'mobile_notifications_screen',
      style: { flex: 1, backgroundColor: pageBg },
      contentContainerStyle: { padding: 14, paddingBottom: 80 },
    },
    // Top Filter Pill: ONLY All | Unread
    View(
      {
        testId: 'notifications_top_bar',
        style: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-end',
          marginBottom: 10,
        },
      },
      View(
        {
          testId: 'notifications_filter_track',
          style: {
            flexDirection: 'row',
            backgroundColor: isNight ? '#1B2132' : '#EEF2F6',
            borderRadius: 999,
            padding: 2,
          },
        },
        TouchableOpacity(
          {
            testId: 'notifications_filter_all',
            onPress: () => setFilter('all'),
            style: {
              paddingHorizontal: 13,
              height: 28,
              borderRadius: 999,
              backgroundColor: !isUnreadFilter ? '#EC297B' : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            {
              style: {
                fontSize: 12,
                fontWeight: !isUnreadFilter ? '700' : '500',
                color: !isUnreadFilter ? '#FFFFFF' : subColor,
              },
            },
            'All'
          )
        ),
        TouchableOpacity(
          {
            testId: 'notifications_filter_unread',
            onPress: () => setFilter('unread'),
            style: {
              paddingHorizontal: 13,
              height: 28,
              borderRadius: 999,
              backgroundColor: isUnreadFilter ? '#EC297B' : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            {
              style: {
                fontSize: 12,
                fontWeight: isUnreadFilter ? '700' : '500',
                color: isUnreadFilter ? '#FFFFFF' : subColor,
              },
            },
            `Unread${unreadCnt > 0 ? ` (${unreadCnt})` : ''}`
          )
        )
      )
    ),
    // Unified Flat Linked Notification List
    filtered.length === 0
      ? View(
          {
            testId: 'notifications_empty_state',
            style: { paddingVertical: 80, alignItems: 'center', justifyContent: 'center' },
          },
          Text(
            { testId: 'notifications_empty_title', style: { fontSize: 14, fontWeight: '500', color: subColor } },
            isUnreadFilter ? 'All caught up' : 'No notifications yet'
          )
        )
      : View(
          {
            testId: 'notifications_flat_list',
            style: {
              backgroundColor: cardBg,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: bdrColor,
              overflow: 'hidden',
            },
          },
          ...filtered.map((n, idx) => {
            const raw = n as unknown as Record<string, unknown>;
            const podId = typeof raw['targetPodId'] === 'string' ? raw['targetPodId'] : null;
            const surface = typeof raw['targetSurface'] === 'string' ? raw['targetSurface'] : null;
            const timeLabel = typeof raw['createdLabel'] === 'string' ? raw['createdLabel'] : 'Now';
            return TouchableOpacity(
              {
                key: n.notificationId,
                testId: `notif_row_${n.notificationId}`,
                onPress: () => {
                  void actions.markNotificationsRead?.(n.notificationId);
                  if (podId) {
                    actions.joinPod?.(podId);
                  } else if (surface && surface !== 'notifications') {
                    actions.navigate?.(surface as 'radar');
                  } else {
                    actions.navigate?.('radar');
                  }
                },
                style: {
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: 10,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  borderBottomWidth: idx === filtered.length - 1 ? 0 : 1,
                  borderBottomColor: bdrColor,
                  backgroundColor: !n.isRead
                    ? isNight
                      ? 'rgba(236, 41, 123, 0.08)'
                      : 'rgba(236, 41, 123, 0.04)'
                    : 'transparent',
                },
              },
              View(
                {
                  style: {
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: '#6B5BD6',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                Text(
                  { style: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' } },
                  (n.title || 'FL').slice(0, 2).toUpperCase()
                )
              ),
              View(
                { style: { flex: 1 } },
                View(
                  { style: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 } },
                  Text(
                    { style: { fontSize: 13.5, fontWeight: '600', color: txtColor, flex: 1 } },
                    n.title
                  ),
                  View(
                    { style: { flexDirection: 'row', alignItems: 'center', gap: 6 } },
                    Text(
                      { style: { fontSize: 11, color: subColor } },
                      timeLabel
                    ),
                    !n.isRead
                      ? View({ style: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#EC297B' } })
                      : null
                  )
                ),
                Text(
                  { style: { fontSize: 13, color: subColor, marginTop: 2, lineHeight: 18 } },
                  n.body
                )
              )
            );
          })
        )
  );
}
