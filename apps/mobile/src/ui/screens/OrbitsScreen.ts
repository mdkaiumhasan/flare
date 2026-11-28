/**
 * Mobile Native Orbits Screen Component (Close Friends & Alibi)
 * - Concentric Dunbar Rings: Inner Circle (Max 15) & Outer Circle (Max 150)
 * - Open Door Beacon broadcaster with activity note
 * - Safe-Haven Midpoint rendezvous calculator
 * - CallKit Alibi incoming rescue fake call triggers
 */

import { View, Text, TouchableOpacity, ScrollView } from '../elements.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobileOrbitsScreen(state: MobileAppState, actions: MobileAppActions): FlareUiNode {
  const isNight = state.theme === 'night';
  const pageBg = isNight ? '#0A0D14' : '#F8F9FD';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  return ScrollView(
    {
      testId: 'mobile_orbits_screen',
      style: { flex: 1, backgroundColor: pageBg },
      contentContainerStyle: { padding: 14, paddingBottom: 80 },
    },
    // Header
    View(
      {
        testId: 'orbits_header',
        style: { marginBottom: 14 },
      },
      Text(
        {
          testId: 'orbits_title',
          style: { fontSize: 20, fontWeight: '800', color: txtColor, marginBottom: 2 },
        },
        'Close Circle'
      ),
      Text(
        { style: { fontSize: 13, color: subColor } },
        'Concentric Dunbar Orbits: 15 Inner Circle & 150 Outer'
      )
    ),
    // Open Door Beacon Card
    View(
      {
        testId: 'open_door_card',
        style: {
          backgroundColor: cardBg,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: bdrColor,
          padding: 16,
          marginBottom: 14,
        },
      },
      Text(
        { style: { fontSize: 16, fontWeight: '700', color: txtColor, marginBottom: 4 } },
        'Open Door Beacon'
      ),
      Text(
        { style: { fontSize: 13, color: subColor, marginBottom: 14 } },
        'Broadcast availability to your Inner Circle for a spontaneous meetup.'
      ),
      TouchableOpacity(
        {
          testId: 'broadcast_beacon_btn',
          onPress: () => actions.showToast('Open Door Beacon activated for your Inner Circle!'),
          style: {
            height: 40,
            borderRadius: 999,
            backgroundColor: '#EC297B',
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Text(
          { style: { color: '#FFF', fontSize: 13, fontWeight: '700' } },
          'Broadcast Open Door'
        )
      )
    ),
    // CallKit Alibi Emergency Rescue Section
    View(
      {
        testId: 'alibi_rescue_card',
        style: {
          backgroundColor: cardBg,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: bdrColor,
          padding: 16,
        },
      },
      Text(
        { style: { fontSize: 16, fontWeight: '700', color: txtColor, marginBottom: 4 } },
        'CallKit Emergency Rescue'
      ),
      Text(
        { style: { fontSize: 13, color: subColor, marginBottom: 14 } },
        'Triggers an authentic simulated native phone call to gracefully exit an uncomfortable setting.'
      ),
      View(
        { style: { flexDirection: 'row', gap: 8 } },
        TouchableOpacity(
          {
            testId: 'alibi_trigger_roommate',
            onPress: () => actions.triggerAlibiRescue(1),
            style: {
              flex: 1,
              height: 38,
              borderRadius: 12,
              backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
              borderWidth: 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            { style: { color: txtColor, fontSize: 12, fontWeight: '600' } },
            'Roommate'
          )
        ),
        TouchableOpacity(
          {
            testId: 'alibi_trigger_boss',
            onPress: () => actions.triggerAlibiRescue(2),
            style: {
              flex: 1,
              height: 38,
              borderRadius: 12,
              backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
              borderWidth: 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            { style: { color: txtColor, fontSize: 12, fontWeight: '600' } },
            'Manager'
          )
        )
      )
    )
  );
}
