/**
 * Mobile Native Search Overlay Component
 * Popup/Sheet overlay for searching members across Flare:
 * - Real-time query input with clear button
 * - Member hit list showing Avatar, Name, Handle, Headline, City
 * - Direct "Open Talk" or "View Profile" action
 */

import { View, Text, TouchableOpacity, TextInput, ScrollView, Image } from '../elements.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export function renderMobileSearchOverlay(state: MobileAppState, actions: MobileAppActions): FlareUiNode | null {
  if (!state.topSearchOpen) return null;

  const isNight = state.theme === 'night';
  const bgColor = isNight ? '#0A0D14' : '#F8F9FD';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.11)' : '#E4E8F0';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  return View(
    {
      testId: 'search_overlay',
      style: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: bgColor,
        zIndex: 500,
        paddingTop: 16,
      },
    },
    // Top Bar with Search Input & Close Button
    View(
      {
        testId: 'search_overlay_header',
        style: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingBottom: 12,
          gap: 10,
          borderBottomWidth: 1,
          borderBottomColor: bdrColor,
        },
      },
      TextInput({
        testId: 'search_overlay_input',
        value: state.topSearchQuery,
        onChangeText: (q: string) => actions.updateSearchQuery(q),
        placeholder: 'Search people by name, handle or workplace...',
        placeholderTextColor: subColor,
        autoFocus: true,
        style: {
          flex: 1,
          height: 40,
          backgroundColor: cardBg,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: bdrColor,
          paddingHorizontal: 14,
          fontSize: 14,
          color: txtColor,
        },
      }),
      TouchableOpacity(
        {
          testId: 'search_overlay_close_btn',
          onPress: () => actions.closeSearch(),
          style: {
            height: 40,
            paddingHorizontal: 12,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Text(
          {
            testId: 'search_overlay_close_btn_text',
            style: { color: '#EC297B', fontSize: 14, fontWeight: '700' },
          },
          'Done'
        )
      )
    ),
    // Results Stream
    ScrollView(
      {
        testId: 'search_results_scroll',
        style: { flex: 1, padding: 14 },
      },
      state.searchHits.length === 0
        ? View(
            {
              testId: 'search_no_results',
              style: { alignItems: 'center', marginTop: 40 },
            },
            Text(
              {
                style: { color: subColor, fontSize: 13.5 },
              },
              state.topSearchQuery.trim()
                ? 'No matching members found.'
                : 'Type a name or @handle to search.'
            )
          )
        : View(
            {
              testId: 'search_hits_list',
              style: { flexDirection: 'column', gap: 8 },
            },
            ...state.searchHits.map((hit) =>
              TouchableOpacity(
                {
                  key: hit.userId,
                  testId: `search_hit_${hit.handle}`,
                  onPress: () => actions.selectSearchHit(hit),
                  style: {
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: cardBg,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: bdrColor,
                    padding: 12,
                    gap: 12,
                  },
                },
                hit.avatarDataUrl
                  ? Image({
                      source: { uri: hit.avatarDataUrl },
                      style: { width: 40, height: 40, borderRadius: 20 },
                    })
                  : View(
                      {
                        style: {
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          backgroundColor: '#EC297B',
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                      },
                      Text(
                        { style: { color: '#FFF', fontSize: 15, fontWeight: '700' } },
                        hit.displayName[0] ?? 'U'
                      )
                    ),
                View(
                  { style: { flex: 1 } },
                  Text(
                    {
                      testId: `search_hit_name_${hit.handle}`,
                      style: { fontSize: 14, fontWeight: '700', color: txtColor },
                    },
                    hit.displayName
                  ),
                  Text(
                    {
                      testId: `search_hit_handle_${hit.handle}`,
                      style: { fontSize: 12, color: subColor },
                    },
                    `@${hit.handle} - ${hit.cityLabel}`
                  ),
                  hit.headline
                    ? Text(
                        {
                          style: { fontSize: 12, color: subColor, marginTop: 2 },
                          numberOfLines: 1,
                        },
                        hit.headline
                      )
                    : null
                )
              )
            )
          )
    )
  );
}
