/**
 * Mobile Native Pod Screen Component (Live Voice Room)
 * - Compact single-row Voice Header (Back, Title, Live dot + timer + count + +15m, Mic, Speaker, Leave)
 * - 3-column horizontal compact 6-seat grid with 5-bar audio level meters
 * - Full-height Room Chat card with Raise Hand + input + Send
 */

import { View, Text, TouchableOpacity, ScrollView, Icon, TextInput } from '../elements.js';
import { IC } from '../icons.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobilePodScreen(
  state: MobileAppState,
  actions: MobileAppActions,
  podId = 'pod_live_dhaka',
  membersCount = 2
): FlareUiNode {
  const isNight = state.theme === 'night';
  const pageBg = isNight ? '#0C0F14' : '#F6F7F9';
  const cardBg = isNight ? '#151A22' : '#FFFFFF';
  const bdrColor = isNight ? '#262D38' : '#E4E7EC';
  const txtColor = isNight ? '#F2F4F7' : '#101828';
  const subColor = isNight ? '#98A2B3' : '#667085';
  const seatColors = ['#6B5BD6', '#475467', '#EC297B', '#0EA5E9', '#10B981', '#F59E0B'];

  return ScrollView(
    {
      testId: 'mobile_pod_screen',
      style: { flex: 1, backgroundColor: pageBg },
      contentContainerStyle: { paddingBottom: 84 },
    },
    // Compact Single-Row Voice Header
    View(
      {
        testId: 'pod_header_card',
        style: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 10,
          backgroundColor: cardBg,
          borderBottomWidth: 1,
          borderBottomColor: bdrColor,
        },
      },
      TouchableOpacity(
        {
          testId: 'pod_back_btn',
          onPress: () => actions.navigate?.('radar'),
          style: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
        },
        Icon({ name: 'chevron-back' as typeof IC.CHAT, size: 20, color: txtColor })
      ),
      View(
        { style: { flex: 1 } },
        Text(
          { testId: 'pod_title', style: { fontSize: 15.5, fontWeight: '600', color: txtColor } },
          'Live Pod'
        ),
        View(
          { style: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 } },
          View({ style: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#12A150' } }),
          Text({ testId: 'pod_session_timer', style: { fontSize: 12, fontWeight: '600', color: txtColor } }, '45:00'),
          Text({ style: { fontSize: 12, color: subColor } }, `${membersCount}/6`),
          TouchableOpacity(
            {
              testId: 'pod_extend_btn',
              onPress: () => actions.showToast?.('Added 15 minutes', false),
              style: {
                paddingHorizontal: 8,
                height: 20,
                borderRadius: 10,
                backgroundColor: isNight ? '#2D1622' : '#FDEAF0',
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Text({ style: { fontSize: 11, fontWeight: '600', color: '#EE3D6C' } }, '+15m')
          )
        )
      ),
      TouchableOpacity(
        {
          testId: 'pod_mic_btn',
          onPress: () => actions.showToast?.('Mic toggled', false),
          style: {
            width: 36,
            height: 36,
            borderRadius: 10,
            backgroundColor: '#EE3D6C',
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Icon({ name: IC.MIC, size: 18, color: '#FFFFFF' })
      ),
      TouchableOpacity(
        {
          testId: 'pod_spk_btn',
          onPress: () => actions.showToast?.('Speaker toggled', false),
          style: {
            width: 36,
            height: 36,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Icon({ name: 'volume-high-outline' as typeof IC.CHAT, size: 18, color: txtColor })
      ),
      TouchableOpacity(
        {
          testId: 'pod_leave_btn',
          onPress: () => actions.navigate?.('radar'),
          style: {
            width: 36,
            height: 36,
            borderRadius: 10,
            backgroundColor: isNight ? '#2D1614' : '#FEF3F2',
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Icon({ name: 'log-out-outline' as typeof IC.CHAT, size: 18, color: '#B42318' })
      )
    ),
    // 3-Column Compact Horizontal 6-Seat Grid
    View(
      {
        testId: 'pod_seating_visualizer',
        style: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 6,
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 4,
        },
      },
      ...[0, 1, 2, 3, 4, 5].map((idx) => {
        const occupied = idx < Math.min(6, Math.max(1, membersCount));
        const isMe = idx === 0;
        if (!occupied) {
          return TouchableOpacity(
            {
              key: `seat_${idx}`,
              onPress: () => actions.showToast?.('Invite link copied', false),
              style: {
                width: '31.8%',
                minHeight: 52,
                borderRadius: 10,
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: bdrColor,
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Text({ style: { fontSize: 18, color: subColor } }, '+')
          );
        }
        return TouchableOpacity(
          {
            key: `seat_${idx}`,
            onPress: () => (!isMe ? actions.castPodSpark(podId, 'usr_peer') : undefined),
            style: {
              width: '31.8%',
              minHeight: 52,
              borderRadius: 10,
              backgroundColor: cardBg,
              borderWidth: 1,
              borderColor: bdrColor,
              padding: 7,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
            },
          },
          View(
            {
              style: {
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: seatColors[idx % seatColors.length],
                alignItems: 'center',
                justifyContent: 'center',
              },
            },
            Text({ style: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' } }, isMe ? 'YO' : `U${idx + 1}`)
          ),
          View(
            { style: { flex: 1 } },
            Text({ style: { fontSize: 12, fontWeight: '600', color: txtColor } }, isMe ? 'You' : `User ${idx + 1}`),
            Text({ style: { fontSize: 10.5, color: subColor } }, idx === 0 ? 'Host' : 'Live')
          )
        );
      })
    ),
    // Room Chat Card
    View(
      {
        testId: 'pod_chat_card',
        style: {
          margin: 12,
          borderRadius: 12,
          backgroundColor: cardBg,
          borderWidth: 1,
          borderColor: bdrColor,
          overflow: 'hidden',
        },
      },
      View(
        {
          style: {
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderBottomWidth: 1,
            borderBottomColor: bdrColor,
          },
        },
        Text({ style: { fontSize: 12, fontWeight: '600', color: subColor } }, 'Room chat')
      ),
      View(
        { style: { padding: 12, minHeight: 160 } },
        Text({ style: { fontSize: 12.5, color: subColor } }, 'No messages yet.')
      ),
      View(
        {
          style: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            padding: 8,
            borderTopWidth: 1,
            borderTopColor: bdrColor,
          },
        },
        TouchableOpacity(
          {
            testId: 'pod_hand_btn',
            onPress: () => actions.showToast?.('Hand raised', false),
            style: {
              width: 38,
              height: 38,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Icon({ name: 'hand-left-outline' as typeof IC.CHAT, size: 17, color: txtColor })
        ),
        TextInput({
          testId: 'pod_chat_input',
          value: '',
          onChangeText: () => {},
          placeholder: 'Message the room',
          placeholderTextColor: subColor,
          style: {
            flex: 1,
            height: 38,
            paddingHorizontal: 12,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: bdrColor,
            backgroundColor: pageBg,
            color: txtColor,
            fontSize: 13.5,
          },
        }),
        TouchableOpacity(
          {
            testId: 'pod_send_btn',
            onPress: () => actions.joinPod(podId),
            style: {
              height: 38,
              paddingHorizontal: 16,
              borderRadius: 8,
              backgroundColor: '#EE3D6C',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text({ style: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' } }, 'Send')
        )
      )
    )
  );
}
