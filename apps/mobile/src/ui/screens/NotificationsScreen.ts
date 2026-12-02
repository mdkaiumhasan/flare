/**
 * Mobile Native Notifications Screen Component
 * - Notification Center for Mutual Sparks, Pod Joins, Open Door Beacons, Knocks
 * - Segmented filter: [All | Unread]
 * - Mark All as Read & Clear All actions
 * - Strict zero-emoji compliance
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
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  const isUnreadFilter = filter === 'unread';
  const filtered = notifications.filter((n) => (isUnreadFilter ? !n.isRead : true));

  return ScrollView(
    {
      testId: 'mobile_notifications_screen',
      style: { flex: 1, backgroundColor: pageBg },
      contentContainerStyle: { padding: 14, paddingBottom: 80 },
    },
    // Top Bar with Filter and Clear Actions
    View(
      {
        testId: 'notifications_top_bar',
        style: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        },
      },
      Text(
        {
          testId: 'notifications_screen_title',
          style: { fontSize: 20, fontWeight: '800', color: txtColor },
        },
        'Notifications'
      ),
      View(
        {
          testId: 'notifications_filter_track',
          style: {
            flexDirection: 'row',
            backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
            borderRadius: 999,
            padding: 2,
          },
        },
        TouchableOpacity(
          {
            testId: 'notifications_filter_all',
            onPress: () => setFilter('all'),
            style: {
              paddingHorizontal: 12,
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
              paddingHorizontal: 12,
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
            'Unread'
          )
        )
      )
    ),
    // Notifications List
    filtered.length === 0
      ? View(
          {
            testId: 'notifications_empty_state',
            style: {
              backgroundColor: cardBg,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: bdrColor,
              padding: 32,
              alignItems: 'center',
              marginTop: 20,
            },
          },
          Text(
            {
              testId: 'notifications_empty_title',
              style: { fontSize: 16, fontWeight: '700', color: txtColor, marginBottom: 6 },
            },
            'No notifications yet'
          ),
          Text(
            {
              testId: 'notifications_empty_subtitle',
              style: { fontSize: 13, color: subColor, textAlign: 'center', lineHeight: 18 },
            },
            'Mutual Sparks, Live Pod joins, Meet Halfway invites, and Knocks appear here.'
          )
        )
      : View(
          {
            testId: 'notifications_list',
            style: { flexDirection: 'column', gap: 8 },
          },
          ...filtered.map((item) =>
            View(
              {
                key: item.notificationId,
                testId: `notification_item_${item.notificationId}`,
                style: {
                  backgroundColor: cardBg,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: bdrColor,
                  borderLeftWidth: item.kind === 'moderation_aura' ? 4 : item.isRead ? 1 : 3.5,
                  borderLeftColor: item.kind === 'moderation_aura' ? '#E11D48' : item.isRead ? bdrColor : '#EC297B',
                  padding: 14,
                  gap: 4,
                },
              },
              View(
                { style: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                Text(
                  {
                    testId: `notification_title_${item.notificationId}`,
                    style: {
                      flex: 1,
                      fontSize: 14,
                      fontWeight: '700',
                      color: item.kind === 'moderation_aura' ? '#E11D48' : txtColor,
                    },
                  },
                  item.title
                ),
                item.postStatus
                  ? View(
                      {
                        style: {
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor:
                            item.postStatus === 'HIDDEN'
                              ? 'rgba(225, 29, 72, 0.14)'
                              : 'rgba(245, 158, 11, 0.16)',
                        },
                      },
                      Text(
                        {
                          style: {
                            fontSize: 10,
                            fontWeight: '800',
                            color: item.postStatus === 'HIDDEN' ? '#E11D48' : '#D97706',
                          },
                        },
                        item.postStatus === 'HIDDEN' ? 'HIDDEN' : 'PENDING REVIEW'
                      )
                    )
                  : null
              ),
              Text(
                { style: { fontSize: 12.5, color: subColor, lineHeight: 18 } },
                item.body
              ),
              item.targetCapsuleId
                ? TouchableOpacity(
                    {
                      testId: `notification_view_post_${item.notificationId}`,
                      onPress: () => void actions.openNotificationPost?.(item.targetCapsuleId!),
                      style: {
                        alignSelf: 'flex-start',
                        marginTop: 6,
                        paddingHorizontal: 12,
                        height: 28,
                        borderRadius: 999,
                        backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
                        borderWidth: 1,
                        borderColor: bdrColor,
                        justifyContent: 'center',
                      },
                    },
                    Text(
                      { style: { fontSize: 11.5, fontWeight: '700', color: '#EC297B' } },
                      'View Affected Post'
                    )
                  )
                : null
            )
          )
        ),
    state.inspectedPost
      ? View(
          {
            testId: 'notification_inspected_post_card',
            style: {
              marginTop: 14,
              backgroundColor: cardBg,
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: '#E11D48',
              padding: 14,
              gap: 6,
            },
          },
          View(
            { style: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } },
            Text(
              { style: { fontSize: 13, fontWeight: '800', color: '#E11D48' } },
              `Post Status: ${state.inspectedPost.moderationStatus ?? 'HIDDEN'}`
            ),
            TouchableOpacity(
              { onPress: () => actions.closeInspectedPost?.() },
              Text({ style: { fontSize: 12, fontWeight: '700', color: subColor } }, 'Close')
            )
          ),
          Text({ style: { fontSize: 13.5, color: txtColor } }, state.inspectedPost.topicText),
          state.inspectedPost.moderationReason
            ? Text(
                { style: { fontSize: 12, color: subColor } },
                `Reason: ${state.inspectedPost.moderationReason}`
              )
            : null
        )
      : null
  );
}
