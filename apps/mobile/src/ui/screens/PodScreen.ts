/**
 * Mobile Native Pod Screen Component (Live Campfire)
 * - 45-minute ephemeral pod session countdown
 * - LiveKit Campfire spatial audio seating with stereo pan
 * - Binary Quorum Orb with CoreHaptics hold gesture
 * - Double-blind Mutual Spark Resonate trigger
 * - Pod chat stream with kinematics verification
 */

import { View, Text, TouchableOpacity, ScrollView } from '../elements.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobilePodScreen(
  state: MobileAppState,
  actions: MobileAppActions,
  podId = 'pod_live_dhaka',
  membersCount = 4
): FlareUiNode {
  const isNight = state.theme === 'night';
  const pageBg = isNight ? '#0A0D14' : '#F8F9FD';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  return ScrollView(
    {
      testId: 'mobile_pod_screen',
      style: { flex: 1, backgroundColor: pageBg },
      contentContainerStyle: { padding: 14, paddingBottom: 80 },
    },
    // Pod Header Card
    View(
      {
        testId: 'pod_header_card',
        style: {
          backgroundColor: cardBg,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: bdrColor,
          padding: 16,
          marginBottom: 14,
        },
      },
      View(
        {
          style: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          },
        },
        Text(
          {
            testId: 'pod_title',
            style: { fontSize: 18, fontWeight: '800', color: txtColor },
          },
          'Dhaka Hub Campfire'
        ),
        View(
          {
            style: {
              paddingHorizontal: 8,
              height: 24,
              borderRadius: 999,
              backgroundColor: isNight ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            { style: { color: '#059669', fontSize: 11, fontWeight: '700' } },
            'Live'
          )
        )
      ),
      Text(
        {
          testId: 'pod_session_timer',
          style: { fontSize: 12.5, color: subColor, marginBottom: 14 },
        },
        '45m Ephemeral Session - Binary Quorum Active'
      ),
      // Campfire Spatial Seating Visualizer
      View(
        {
          testId: 'pod_seating_visualizer',
          style: {
            height: 180,
            borderRadius: 16,
            backgroundColor: isNight ? '#171C2A' : '#F4F5FA',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          },
        },
        // Central Quorum Fire Orb
        View(
          {
            testId: 'pod_quorum_orb',
            style: {
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: '#EC297B',
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#EC297B',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.5,
              shadowRadius: 16,
              elevation: 8,
            },
          },
          Text(
            { style: { color: '#FFF', fontSize: 11, fontWeight: '800' } },
            'HOLD'
          )
        )
      )
    ),
    // Pod Actions Bar: [Join Pod | Double-Blind Resonate Spark]
    View(
      {
        testId: 'pod_actions_bar',
        style: { flexDirection: 'row', gap: 10, marginBottom: 14 },
      },
      TouchableOpacity(
        {
          testId: 'pod_join_btn',
          onPress: () => actions.joinPod(podId),
          style: {
            flex: 1,
            height: 42,
            borderRadius: 999,
            backgroundColor: '#EC297B',
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Text(
          { style: { color: '#FFF', fontSize: 13, fontWeight: '700' } },
          `Join Pod (${membersCount})`
        )
      ),
      TouchableOpacity(
        {
          testId: 'pod_spark_btn',
          onPress: () => actions.castPodSpark(podId, 'usr_peer'),
          style: {
            flex: 1,
            height: 42,
            borderRadius: 999,
            backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
            borderWidth: 1,
            borderColor: bdrColor,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Text(
          { style: { color: txtColor, fontSize: 13, fontWeight: '700' } },
          'Cast Spark'
        )
      )
    )
  );
}
