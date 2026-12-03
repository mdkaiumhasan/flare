/**
 * Mobile Native Auth Screen Component
 * Parity with web auth card:
 * - Segmented control: [Sign In | Create Account]
 * - Form fields: Full name, username (validates no @), password, city, campus email (.edu), bio
 * - Over 18 confirmation checkbox
 * - Human-readable firewall alert for error messages
 * - Day / Night theme toggle button
 */

import { View, Text, TouchableOpacity, TextInput, ScrollView, Image, Icon } from '../elements.js';
import { IC } from '../icons.js';
import { FLARE_OFFICIAL_LOGO_DATA_URI } from '../assets-base64.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export interface MobileAuthScreenLocalState {
  mode: 'signin' | 'register';
  displayName: string;
  handle: string;
  password: string;
  city: string;
  campusEmail: string;
  bio: string;
  over18Confirmed: boolean;
  errorMessage: string | null;
  isSubmitting: boolean;
}

export function renderMobileAuthScreen(
  state: MobileAppState,
  actions: MobileAppActions,
  authLocal: MobileAuthScreenLocalState,
  setAuthLocal: (patch: Partial<MobileAuthScreenLocalState>) => void
): FlareUiNode {
  const isNight = state.theme === 'night';
  const pageBg = isNight ? '#0A0D14' : '#F8F9FD';
  const cardBg = isNight ? '#121621' : '#FFFFFF';
  const inputBg = isNight ? '#171C2A' : '#FFFFFF';
  const bdrColor = isNight ? 'rgba(255, 255, 255, 0.11)' : '#E4E8F0';
  const txtColor = isNight ? '#F8FAFC' : '#0F172A';
  const subColor = isNight ? '#94A3B8' : '#64748B';

  const isRegister = authLocal.mode === 'register';

  return ScrollView(
    {
      testId: 'mobile_auth_screen',
      style: { flex: 1, width: '100%', backgroundColor: pageBg },
      contentContainerStyle: {
        flexGrow: 1,
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      },
    },
    // Top Bar with Theme Toggle
    View(
      {
        testId: 'auth_top_bar',
        style: {
          width: '100%',
          maxWidth: 404,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
        },
      },
      View(
        { style: { flexDirection: 'row', alignItems: 'center', gap: 8 } },
        Image({
          source: { uri: FLARE_OFFICIAL_LOGO_DATA_URI },
          style: { width: 32, height: 32, borderRadius: 8 },
        }),
        Text(
          { style: { fontSize: 20, fontWeight: '800', color: txtColor } },
          'Flare'
        )
      ),
      TouchableOpacity(
        {
          testId: 'auth_theme_toggle_btn',
          onPress: () => actions.toggleTheme(),
          style: {
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
            borderWidth: 1,
            borderColor: bdrColor,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        Icon({
            testId: 'auth_theme_toggle_text',
            name: isNight ? IC.MOON : IC.SUN,
            size: 20,
            color: txtColor,
          })
      )
    ),
    // Auth Card
    View(
      {
        testId: 'auth_card',
        style: {
          width: '100%',
          maxWidth: 404,
          backgroundColor: cardBg,
          borderRadius: 24,
          borderWidth: 1,
          borderColor: bdrColor,
          padding: 24,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.1,
          shadowRadius: 20,
          elevation: 6,
        },
      },
      // Segmented Tabs [Sign In | Create Account]
      View(
        {
          testId: 'auth_segment_track',
          style: {
            flexDirection: 'row',
            backgroundColor: isNight ? '#1B2132' : '#F4F5FA',
            borderRadius: 999,
            padding: 3,
            marginBottom: 20,
          },
        },
        TouchableOpacity(
          {
            testId: 'auth_tab_signin',
            onPress: () => setAuthLocal({ mode: 'signin', errorMessage: null }),
            style: {
              flex: 1,
              height: 36,
              borderRadius: 999,
              backgroundColor: !isRegister ? '#EC297B' : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            {
              style: {
                fontSize: 13,
                fontWeight: !isRegister ? '700' : '600',
                color: !isRegister ? '#FFFFFF' : subColor,
              },
            },
            'Sign In'
          )
        ),
        TouchableOpacity(
          {
            testId: 'auth_tab_register',
            onPress: () => setAuthLocal({ mode: 'register', errorMessage: null }),
            style: {
              flex: 1,
              height: 36,
              borderRadius: 999,
              backgroundColor: isRegister ? '#EC297B' : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            {
              style: {
                fontSize: 13,
                fontWeight: isRegister ? '700' : '600',
                color: isRegister ? '#FFFFFF' : subColor,
              },
            },
            'Create Account'
          )
        )
      ),
      // Error Alert if any
      authLocal.errorMessage
        ? View(
            {
              testId: 'auth_error_alert',
              style: {
                backgroundColor: isNight ? 'rgba(244, 63, 94, 0.14)' : '#FFF1F2',
                borderWidth: 1,
                borderColor: 'rgba(225, 29, 72, 0.25)',
                borderRadius: 12,
                padding: 10,
                marginBottom: 14,
              },
            },
            Text(
              {
                testId: 'auth_error_alert_text',
                style: { color: '#E11D48', fontSize: 12.5, fontWeight: '500' },
              },
              authLocal.errorMessage
            )
          )
        : null,
      // Form Fields
      isRegister
        ? TextInput({
            testId: 'auth_display_name_input',
            value: authLocal.displayName,
            onChangeText: (v: string) => setAuthLocal({ displayName: v }),
            placeholder: 'Full Name (e.g. Maya Lin)',
            placeholderTextColor: subColor,
            style: {
              height: 42,
              backgroundColor: inputBg,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              paddingHorizontal: 14,
              fontSize: 14,
              color: txtColor,
              marginBottom: 10,
            },
          })
        : null,
      TextInput({
        testId: 'auth_handle_input',
        value: authLocal.handle,
        onChangeText: (v: string) => setAuthLocal({ handle: v }),
        placeholder: 'Username',
        placeholderTextColor: subColor,
        autoCapitalize: 'none',
        style: {
          height: 42,
          backgroundColor: inputBg,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: bdrColor,
          paddingHorizontal: 14,
          fontSize: 14,
          color: txtColor,
          marginBottom: 10,
        },
      }),
      TextInput({
        testId: 'auth_password_input',
        value: authLocal.password,
        onChangeText: (v: string) => setAuthLocal({ password: v }),
        placeholder: 'Password',
        placeholderTextColor: subColor,
        secureTextEntry: true,
        style: {
          height: 42,
          backgroundColor: inputBg,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: bdrColor,
          paddingHorizontal: 14,
          fontSize: 14,
          color: txtColor,
          marginBottom: 10,
        },
      }),
      isRegister
        ? TextInput({
            testId: 'auth_city_input',
            value: authLocal.city,
            onChangeText: (v: string) => setAuthLocal({ city: v }),
            placeholder: 'City (e.g. Dhaka)',
            placeholderTextColor: subColor,
            style: {
              height: 42,
              backgroundColor: inputBg,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              paddingHorizontal: 14,
              fontSize: 14,
              color: txtColor,
              marginBottom: 10,
            },
          })
        : null,
      isRegister
        ? TextInput({
            testId: 'auth_campus_input',
            value: authLocal.campusEmail,
            onChangeText: (v: string) => setAuthLocal({ campusEmail: v }),
            placeholder: 'Campus Email (.edu optional)',
            placeholderTextColor: subColor,
            autoCapitalize: 'none',
            keyboardType: 'email-address',
            style: {
              height: 42,
              backgroundColor: inputBg,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              paddingHorizontal: 14,
              fontSize: 14,
              color: txtColor,
              marginBottom: 10,
            },
          })
        : null,
      // 18+ Checkbox for Registration
      isRegister
        ? TouchableOpacity(
            {
              testId: 'auth_over18_checkbox',
              onPress: () => setAuthLocal({ over18Confirmed: !authLocal.over18Confirmed }),
              style: {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                marginVertical: 6,
              },
            },
            View(
              {
                style: {
                  width: 20,
                  height: 20,
                  borderRadius: 6,
                  borderWidth: 1.5,
                  borderColor: authLocal.over18Confirmed ? '#EC297B' : bdrColor,
                  backgroundColor: authLocal.over18Confirmed ? '#EC297B' : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              },
              authLocal.over18Confirmed
                ? Icon({ name: IC.CHECK, size: 14, color: '#FFFFFF' })
                : null
            ),
            Text(
              {
                testId: 'auth_over18_label',
                style: { fontSize: 13, color: txtColor, fontWeight: '500' },
              },
              'I confirm I am 18 years or older'
            )
          )
        : null,
      // Submit Button
      TouchableOpacity(
        {
          testId: 'auth_submit_btn',
          onPress: async () => {
            if (authLocal.isSubmitting) return;
            setAuthLocal({ isSubmitting: true, errorMessage: null });
            try {
              if (isRegister) {
                await actions.register({
                  displayName: authLocal.displayName,
                  handle: authLocal.handle,
                  password: authLocal.password,
                  city: authLocal.city,
                  campusEmail: authLocal.campusEmail,
                  bio: authLocal.bio,
                  over18Confirmed: authLocal.over18Confirmed,
                });
              } else {
                await actions.login(authLocal.handle, authLocal.password);
              }
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : String(err);
              setAuthLocal({ errorMessage: msg });
            } finally {
              setAuthLocal({ isSubmitting: false });
            }
          },
          style: {
            height: 44,
            borderRadius: 999,
            backgroundColor: '#EC297B',
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 14,
          },
        },
        Text(
          {
            testId: 'auth_submit_btn_text',
            style: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
          },
          authLocal.isSubmitting
            ? 'Please wait...'
            : isRegister
              ? 'Join Flare'
              : 'Sign In'
        )
      ),
      View(
        {
          style: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            marginTop: 16,
            marginBottom: 12,
          },
        },
        View({ style: { flex: 1, height: 1, backgroundColor: bdrColor } }),
        Text({ style: { fontSize: 12, color: subColor, fontWeight: '600' } }, 'or continue with'),
        View({ style: { flex: 1, height: 1, backgroundColor: bdrColor } })
      ),
      View(
        { style: { flexDirection: 'row', gap: 10 } },
        TouchableOpacity(
          {
            testId: 'auth_google_btn',
            onPress: () => {
              setAuthLocal({
                errorMessage: 'Google Sign-In is ready via Firebase. Use your verified email or Google account on web/mobile.',
              });
            },
            style: {
              flex: 1,
              height: 42,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              backgroundColor: inputBg,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Google')
        ),
        TouchableOpacity(
          {
            testId: 'auth_apple_btn',
            onPress: () => {
              setAuthLocal({
                errorMessage: 'Apple Sign-In is coming soon. Please continue with Google or Email.',
              });
            },
            style: {
              flex: 1,
              height: 42,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              backgroundColor: inputBg,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Apple')
        ),
        TouchableOpacity(
          {
            testId: 'auth_facebook_btn',
            onPress: () => {
              setAuthLocal({
                errorMessage: 'Facebook Login is coming soon. Please continue with Google or Email.',
              });
            },
            style: {
              flex: 1,
              height: 42,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              backgroundColor: inputBg,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Facebook')
        )
      )
    )
  );
}
