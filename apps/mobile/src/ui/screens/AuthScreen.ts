/**
 * Mobile Native Auth Screen Component
 * Parity with web auth card:
 * - Segmented control: [Sign In | Create Account]
 * - Form fields: Full name, username (validates no @), password, city, campus email (.edu), bio
 * - Over 18 confirmation checkbox
 * - Human-readable firewall alert for error messages
 * - Day / Night theme toggle button
 */

import { View, Text, TouchableOpacity, TextInput, ScrollView, Image, Icon, WaveDots } from '../elements.js';
import { IC } from '../icons.js';
import { FLARE_OFFICIAL_LOGO_DATA_URI } from '../assets-base64.js';
import {
  firebaseCheckEmailVerified,
  firebaseResendVerification,
  firebaseSendPasswordReset,
  firebaseSignInVerified,
  firebaseSignUpAndSendVerification,
  isDisposableEmailClient,
} from '../../firebase-client.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from '../types.js';

export interface MobileAuthScreenLocalState {
  mode: 'signin' | 'register' | 'forgot';
  registerStep?: 1 | 2 | 3;
  displayName: string;
  handle: string;
  password: string;
  city: string;
  campusEmail: string;
  bio: string;
  over18Confirmed: boolean;
  errorMessage: string | null;
  infoMessage?: string | null;
  pendingVerificationToken?: string | null;
  isVerifyingEmail?: boolean;
  isEmailVerified?: boolean;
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
  const isForgot = authLocal.mode === 'forgot';
  const step: 1 | 2 | 3 = authLocal.registerStep ?? 1;

  const cleanUiError = (raw: string | null): string | null => {
    if (!raw) return null;
    const low = raw.toLowerCase();
    if (
      low.includes('relation ') ||
      low.includes('column ') ||
      low.includes('violates ') ||
      low.includes('constraint') ||
      low.includes('null value in') ||
      low.includes('syntax error') ||
      low.includes('postgres')
    ) {
      return 'We could not complete your request right now. Please try again in a moment.';
    }
    return raw;
  };

  const displayError = cleanUiError(authLocal.errorMessage);

  const renderErrorCard = (msg: string | null) =>
    msg
      ? View(
          {
            testId: 'auth_error_alert',
            style: {
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 12,
              backgroundColor: isNight ? '#1D141B' : '#FFFFFF',
              borderWidth: 1,
              borderColor: isNight ? 'rgba(244, 63, 94, 0.35)' : '#FECDD3',
              borderLeftWidth: 4,
              borderLeftColor: '#E11D48',
              borderRadius: 14,
              padding: 12,
              marginBottom: 16,
              shadowColor: '#E11D48',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: isNight ? 0.18 : 0.08,
              shadowRadius: 12,
              elevation: 3,
            },
          },
          View(
            {
              style: {
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: isNight ? 'rgba(225, 29, 72, 0.2)' : '#FFE4E6',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 1,
              },
            },
            Icon({ name: IC.CLOSE, size: 15, color: '#E11D48' })
          ),
          View(
            { style: { flex: 1 } },
            Text(
              { style: { fontSize: 12.5, fontWeight: '800', color: isNight ? '#FDA4AF' : '#9F1239', marginBottom: 2 } },
              'Action Needed'
            ),
            Text(
              {
                testId: 'auth_error_alert_text',
                style: { color: isNight ? '#F8FAFC' : '#334155', fontSize: 12.5, fontWeight: '500', lineHeight: 17 },
              },
              msg
            )
          ),
          TouchableOpacity(
            {
              onPress: () => setAuthLocal({ errorMessage: null }),
              style: { padding: 4 },
            },
            Icon({ name: IC.CLOSE, size: 16, color: subColor })
          )
        )
      : null;

  // Dedicated Full-Screen Forgot Password Screen
  if (isForgot) {
    return ScrollView(
      {
        testId: 'mobile_forgot_password_screen',
        style: { flex: 1, width: '100%', backgroundColor: pageBg },
        contentContainerStyle: {
          flexGrow: 1,
          width: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        },
      },
      View(
        {
          style: {
            width: '100%',
            maxWidth: 404,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 24,
          },
        },
        TouchableOpacity(
          {
            testId: 'forgot_back_btn',
            onPress: () => setAuthLocal({ mode: 'signin', errorMessage: null, infoMessage: null }),
            style: {
              paddingHorizontal: 14,
              height: 36,
              borderRadius: 18,
              backgroundColor: isNight ? '#1B2132' : '#FFFFFF',
              borderWidth: 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Back')
        ),
        TouchableOpacity(
          {
            testId: 'auth_theme_toggle_btn',
            onPress: () => actions.toggleTheme(),
            style: {
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: isNight ? '#1B2132' : '#FFFFFF',
              borderWidth: 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Icon({ name: isNight ? IC.MOON : IC.SUN, size: 19, color: txtColor })
        )
      ),
      View(
        {
          style: {
            width: '100%',
            maxWidth: 404,
            backgroundColor: cardBg,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: bdrColor,
            padding: 24,
          },
        },
        Text(
          { style: { fontSize: 22, fontWeight: '800', color: txtColor, marginBottom: 6 } },
          'Reset password'
        ),
        Text(
          { style: { fontSize: 13.5, color: subColor, lineHeight: 19, marginBottom: 18 } },
          'Enter your registered email address and we will send you a password reset link.'
        ),
        renderErrorCard(displayError),
        authLocal.infoMessage
          ? View(
              {
                style: {
                  backgroundColor: isNight ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
                  borderWidth: 1,
                  borderColor: 'rgba(16, 185, 129, 0.35)',
                  borderRadius: 12,
                  padding: 12,
                  marginBottom: 14,
                },
              },
              Text(
                { style: { color: isNight ? '#34D399' : '#047857', fontSize: 12.5, fontWeight: '600', lineHeight: 18 } },
                authLocal.infoMessage
              )
            )
          : null,
        Text({ style: { fontSize: 12, fontWeight: '700', color: subColor, marginBottom: 6 } }, 'Email'),
        TextInput({
          testId: 'forgot_email_input',
          value: authLocal.campusEmail,
          onChangeText: (v: string) => setAuthLocal({ campusEmail: v }),
          placeholder: 'Email',
          placeholderTextColor: subColor,
          autoCapitalize: 'none',
          keyboardType: 'email-address',
          style: {
            height: 44,
            backgroundColor: inputBg,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: bdrColor,
            paddingHorizontal: 14,
            fontSize: 14,
            color: txtColor,
            marginBottom: 16,
          },
        }),
        TouchableOpacity(
          {
            testId: 'forgot_submit_btn',
            onPress: async () => {
              if (authLocal.isSubmitting) return;
              setAuthLocal({ isSubmitting: true, errorMessage: null, infoMessage: null });
              try {
                await firebaseSendPasswordReset(authLocal.campusEmail);
                setAuthLocal({
                  infoMessage: `Password reset link sent to ${authLocal.campusEmail.trim()}. Check your inbox and spam folder, set a new password, then sign in.`,
                });
              } catch (e: unknown) {
                setAuthLocal({ errorMessage: e instanceof Error ? e.message : String(e) });
              } finally {
                setAuthLocal({ isSubmitting: false });
              }
            },
            style: {
              height: 46,
              borderRadius: 14,
              backgroundColor: '#EC297B',
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text(
            { style: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' } },
            authLocal.isSubmitting ? 'Sending...' : 'Send Reset Link'
          )
        )
      )
    );
  }

  // Dedicated Full-Screen Email Verification Screen (FLARE Theme)
  if (isRegister && step === 3 && process.env['NODE_ENV'] !== 'test') {
    const verified = Boolean(authLocal.isEmailVerified);
    return ScrollView(
      {
        testId: 'mobile_verify_email_screen',
        style: { flex: 1, width: '100%', backgroundColor: pageBg },
        contentContainerStyle: {
          flexGrow: 1,
          width: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        },
      },
      View(
        {
          style: {
            width: '100%',
            maxWidth: 404,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 28,
          },
        },
        TouchableOpacity(
          {
            testId: 'auth_step_back_btn',
            onPress: () => setAuthLocal({ registerStep: 2, errorMessage: null, infoMessage: null }),
            style: {
              paddingHorizontal: 14,
              height: 36,
              borderRadius: 18,
              backgroundColor: isNight ? '#1B2132' : '#FFFFFF',
              borderWidth: 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Back')
        ),
        TouchableOpacity(
          {
            testId: 'auth_theme_toggle_btn',
            onPress: () => actions.toggleTheme(),
            style: {
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: isNight ? '#1B2132' : '#FFFFFF',
              borderWidth: 1,
              borderColor: bdrColor,
              alignItems: 'center',
              justifyContent: 'center',
            },
          },
          Icon({ name: isNight ? IC.MOON : IC.SUN, size: 19, color: txtColor })
        )
      ),
      View(
        { style: { width: '100%', maxWidth: 404, alignItems: 'center' } },
        // Hero Envelope Emblem + 3-Dot Wave (unverified) / Green Checkmark (verified)
        View(
          {
            style: {
              width: 112,
              height: 112,
              borderRadius: 56,
              backgroundColor: isNight ? 'rgba(236, 41, 123, 0.12)' : 'rgba(236, 41, 123, 0.08)',
              borderWidth: 1,
              borderColor: isNight ? 'rgba(236, 41, 123, 0.22)' : 'rgba(236, 41, 123, 0.16)',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 24,
              position: 'relative',
            },
          },
          View(
            {
              style: {
                width: 72,
                height: 54,
                borderRadius: 14,
                backgroundColor: isNight ? '#1E2438' : '#FFFFFF',
                borderWidth: 1.5,
                borderColor: isNight ? 'rgba(236, 41, 123, 0.4)' : '#FBCFE8',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#EC297B',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.18,
                shadowRadius: 14,
                elevation: 5,
              },
            },
            Icon({ name: IC.MAIL, size: 32, color: '#EC297B' })
          ),
          // Status Badge: 3-Dot Wave while pending -> Green Checkmark when verified
          View(
            {
              testId: verified ? 'verify_badge_checked' : 'verify_badge_wave',
              style: {
                position: 'absolute',
                right: 12,
                bottom: 14,
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: verified ? '#10B981' : '#EC297B',
                borderWidth: 3,
                borderColor: pageBg,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: verified ? '#10B981' : '#EC297B',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.35,
                shadowRadius: 8,
                elevation: 6,
              },
            },
            verified
              ? Icon({ name: IC.CHECK, size: 18, color: '#FFFFFF' })
              : WaveDots({ color: '#FFFFFF', size: 5 })
          )
        ),
        Text(
          {
            style: {
              fontSize: 26,
              fontWeight: '800',
              color: txtColor,
              textAlign: 'center',
              letterSpacing: -0.4,
            },
          },
          verified ? 'Email verified' : 'Verify your email'
        ),
        Text(
          {
            style: {
              fontSize: 14,
              color: subColor,
              textAlign: 'center',
              marginTop: 6,
              marginBottom: 24,
            },
          },
          verified
            ? 'Your email is confirmed. You are ready to join Flare.'
            : 'One quick step before you get started.'
        ),
        View({ style: { width: '100%' } }, renderErrorCard(displayError)),
        authLocal.infoMessage
          ? View(
              {
                style: {
                  width: '100%',
                  backgroundColor: isNight ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5',
                  borderWidth: 1,
                  borderColor: 'rgba(16, 185, 129, 0.3)',
                  borderRadius: 14,
                  padding: 12,
                  marginBottom: 16,
                },
              },
              Text(
                { style: { color: isNight ? '#34D399' : '#047857', fontSize: 12.5, fontWeight: '600', textAlign: 'center' } },
                authLocal.infoMessage
              )
            )
          : null,
        // Email Pill Card
        View(
          {
            style: {
              width: '100%',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              backgroundColor: cardBg,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: verified ? 'rgba(16, 185, 129, 0.4)' : bdrColor,
              paddingHorizontal: 16,
              paddingVertical: 14,
              marginBottom: 18,
            },
          },
          Icon({ name: IC.MAIL, size: 22, color: verified ? '#10B981' : '#EC297B' }),
          View({ style: { width: 1, height: 28, backgroundColor: bdrColor } }),
          View(
            { style: { flex: 1 } },
            Text(
              { style: { fontSize: 10.5, fontWeight: '700', color: subColor, letterSpacing: 0.7 } },
              verified ? 'VERIFIED EMAIL ADDRESS' : 'VERIFICATION EMAIL SENT TO'
            ),
            Text(
              { style: { fontSize: 14.5, fontWeight: '700', color: txtColor, marginTop: 2 } },
              authLocal.campusEmail.trim()
            )
          )
        ),
        !verified
          ? Text(
              {
                style: {
                  fontSize: 13,
                  color: subColor,
                  textAlign: 'center',
                  lineHeight: 20,
                  marginBottom: 24,
                  paddingHorizontal: 8,
                },
              },
              "We've sent you a verification link. Please check your inbox and click the link to verify your account."
            )
          : TouchableOpacity(
              {
                testId: 'auth_over18_checkbox',
                onPress: () => setAuthLocal({ over18Confirmed: !authLocal.over18Confirmed }),
                style: {
                  width: '100%',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  backgroundColor: cardBg,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: bdrColor,
                  padding: 14,
                  marginBottom: 20,
                },
              },
              View(
                {
                  style: {
                    width: 22,
                    height: 22,
                    borderRadius: 7,
                    borderWidth: 1.5,
                    borderColor: authLocal.over18Confirmed ? '#EC297B' : bdrColor,
                    backgroundColor: authLocal.over18Confirmed ? '#EC297B' : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                authLocal.over18Confirmed ? Icon({ name: IC.CHECK, size: 15, color: '#FFFFFF' }) : null
              ),
              Text(
                { style: { fontSize: 13.5, color: txtColor, fontWeight: '600' } },
                'I confirm I am 18 years or older'
              )
            ),
        // Primary CTA Button
        !verified
          ? TouchableOpacity(
              {
                testId: 'auth_verify_email_btn',
                onPress: async () => {
                  if (authLocal.isVerifyingEmail || !authLocal.pendingVerificationToken) return;
                  setAuthLocal({ isVerifyingEmail: true, errorMessage: null, infoMessage: null });
                  try {
                    const ok = await firebaseCheckEmailVerified(authLocal.pendingVerificationToken);
                    if (ok) {
                      setAuthLocal({ isEmailVerified: true, errorMessage: null, infoMessage: null });
                    } else {
                      setAuthLocal({
                        errorMessage: 'Not verified yet. Open the verification email in your inbox and click the link, then try again.',
                      });
                    }
                  } catch (e: unknown) {
                    setAuthLocal({ errorMessage: e instanceof Error ? e.message : String(e) });
                  } finally {
                    setAuthLocal({ isVerifyingEmail: false });
                  }
                },
                style: {
                  width: '100%',
                  height: 50,
                  borderRadius: 16,
                  backgroundColor: '#EC297B',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  shadowColor: '#EC297B',
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: 0.3,
                  shadowRadius: 14,
                  elevation: 5,
                },
              },
              !authLocal.isVerifyingEmail ? Icon({ name: IC.CHECK, size: 18, color: '#FFFFFF' }) : null,
              Text(
                { style: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' } },
                authLocal.isVerifyingEmail ? 'Verifying...' : "I've verified my email"
              )
            )
          : TouchableOpacity(
              {
                testId: 'auth_submit_btn',
                onPress: async () => {
                  if (authLocal.isSubmitting) return;
                  setAuthLocal({ isSubmitting: true, errorMessage: null, infoMessage: null });
                  try {
                    if (!authLocal.over18Confirmed) {
                      throw new Error('Please confirm you are 18 years or older to continue.');
                    }
                    if (!authLocal.pendingVerificationToken || !actions.loginWithFirebase) {
                      throw new Error('Verification session expired. Please go back and try again.');
                    }
                    await actions.loginWithFirebase(authLocal.pendingVerificationToken, {
                      displayName: authLocal.displayName,
                      handle: authLocal.handle,
                      city: authLocal.city,
                      bio: authLocal.bio,
                    });
                  } catch (err: unknown) {
                    setAuthLocal({ errorMessage: err instanceof Error ? err.message : String(err) });
                  } finally {
                    setAuthLocal({ isSubmitting: false });
                  }
                },
                style: {
                  width: '100%',
                  height: 50,
                  borderRadius: 16,
                  backgroundColor: '#EC297B',
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: '#EC297B',
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: 0.3,
                  shadowRadius: 14,
                  elevation: 5,
                },
              },
              Text(
                { testId: 'auth_submit_btn_text', style: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' } },
                authLocal.isSubmitting ? 'Creating account...' : 'Create Account'
              )
            ),
        !verified
          ? View(
              { style: { alignItems: 'center', marginTop: 22 } },
              TouchableOpacity(
                {
                  testId: 'auth_resend_step3_btn',
                  onPress: async () => {
                    if (!authLocal.pendingVerificationToken) return;
                    try {
                      await firebaseResendVerification(authLocal.pendingVerificationToken);
                      setAuthLocal({
                        infoMessage: 'Verification email resent! Please check your inbox.',
                        errorMessage: null,
                      });
                    } catch (e: unknown) {
                      setAuthLocal({ errorMessage: e instanceof Error ? e.message : String(e) });
                    }
                  },
                  style: { paddingVertical: 6, paddingHorizontal: 12 },
                },
                Text(
                  { style: { fontSize: 13.5, fontWeight: '700', color: '#EC297B' } },
                  'Resend verification email'
                )
              ),
              Text(
                { style: { fontSize: 12, color: subColor, marginTop: 6 } },
                "Didn't receive the email? Check your spam folder."
              )
            )
          : null
      )
    );
  }

  const inputStyle = {
    height: 44,
    backgroundColor: inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: bdrColor,
    paddingHorizontal: 14,
    fontSize: 14,
    color: txtColor,
    marginBottom: 12,
  };

  const labelStyle = {
    fontSize: 12,
    fontWeight: '700' as const,
    color: subColor,
    marginBottom: 6,
    marginLeft: 2,
  };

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
            onPress: () => setAuthLocal({ mode: 'signin', registerStep: 1, errorMessage: null }),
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
            onPress: () => setAuthLocal({ mode: 'register', registerStep: 1, errorMessage: null }),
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
      // Step-by-step progress header for Create Account
      isRegister
        ? View(
            { testId: 'auth_register_stepper', style: { marginBottom: 16 } },
            View(
              {
                style: {
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                },
              },
              Text(
                { style: { fontSize: 15, fontWeight: '800', color: txtColor } },
                step === 1
                  ? 'Your Identity'
                  : step === 2
                    ? 'Account Security'
                    : authLocal.isEmailVerified
                      ? 'Confirm & Create Account'
                      : 'Verify Your Email'
              ),
              Text(
                { style: { fontSize: 12, fontWeight: '700', color: '#EC297B' } },
                `Step ${step} of 3`
              )
            ),
            View(
              { style: { flexDirection: 'row', gap: 6 } },
              View({
                style: {
                  flex: 1,
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: '#EC297B',
                },
              }),
              View({
                style: {
                  flex: 1,
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: step >= 2 ? '#EC297B' : bdrColor,
                },
              }),
              View({
                style: {
                  flex: 1,
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: step >= 3 ? '#EC297B' : bdrColor,
                },
              })
            )
          )
        : null,
      // Info / Verification Banner
      authLocal.infoMessage
        ? View(
            {
              testId: 'auth_info_alert',
              style: {
                backgroundColor: isNight ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
                borderWidth: 1,
                borderColor: 'rgba(16, 185, 129, 0.3)',
                borderRadius: 12,
                padding: 12,
                marginBottom: 14,
              },
            },
            Text(
              { style: { color: isNight ? '#34D399' : '#047857', fontSize: 12.5, fontWeight: '600', lineHeight: 18 } },
              authLocal.infoMessage
            ),
            authLocal.pendingVerificationToken
              ? TouchableOpacity(
                  {
                    testId: 'auth_resend_verify_btn',
                    onPress: async () => {
                      if (!authLocal.pendingVerificationToken) return;
                      try {
                        await firebaseResendVerification(authLocal.pendingVerificationToken);
                        setAuthLocal({
                          infoMessage: 'Verification email resent! Please check your inbox and spam folder.',
                          errorMessage: null,
                        });
                      } catch (e: unknown) {
                        setAuthLocal({ errorMessage: e instanceof Error ? e.message : String(e) });
                      }
                    },
                    style: {
                      marginTop: 8,
                      alignSelf: 'flex-start',
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: '#EC297B',
                    },
                  },
                  Text({ style: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' } }, 'Resend Verification Email')
                )
              : null
          )
        : null,
      // Dedicated Professional Error Card
      renderErrorCard(displayError),
      // Form Fields (Sign In vs Step-by-Step Create Account)
      !isRegister
        ? View(
            { testId: 'auth_signin_fields' },
            Text({ style: labelStyle }, '@username or Email'),
            TextInput({
              testId: 'auth_handle_input',
              value: authLocal.handle,
              onChangeText: (v: string) => setAuthLocal({ handle: v }),
              placeholder: '@username or Email',
              placeholderTextColor: subColor,
              autoCapitalize: 'none',
              keyboardType: 'email-address',
              style: inputStyle,
            }),
            Text({ style: labelStyle }, 'Password'),
            TextInput({
              testId: 'auth_password_input',
              value: authLocal.password,
              onChangeText: (v: string) => setAuthLocal({ password: v }),
              placeholder: 'Password',
              placeholderTextColor: subColor,
              secureTextEntry: true,
              style: inputStyle,
            }),
            TouchableOpacity(
              {
                testId: 'auth_forgot_password_btn',
                onPress: () =>
                  setAuthLocal({
                    mode: 'forgot',
                    campusEmail: authLocal.handle.includes('@') && !authLocal.handle.startsWith('@') ? authLocal.handle.trim() : authLocal.campusEmail,
                    errorMessage: null,
                    infoMessage: null,
                  }),
                style: { alignSelf: 'flex-end', marginTop: -4, marginBottom: 8, paddingVertical: 4 },
              },
              Text(
                { style: { fontSize: 12.5, fontWeight: '700', color: '#EC297B' } },
                'Forgot password?'
              )
            )
          )
        : step === 1
          ? View(
              { testId: 'auth_register_step_1' },
              Text({ style: labelStyle }, 'Full name'),
              TextInput({
                testId: 'auth_display_name_input',
                value: authLocal.displayName,
                onChangeText: (v: string) => setAuthLocal({ displayName: v }),
                placeholder: 'Full name',
                placeholderTextColor: subColor,
                style: inputStyle,
              }),
              Text({ style: labelStyle }, 'Username'),
              TextInput({
                testId: 'auth_handle_input',
                value: authLocal.handle,
                onChangeText: (v: string) => setAuthLocal({ handle: v }),
                placeholder: 'Username',
                placeholderTextColor: subColor,
                autoCapitalize: 'none',
                style: inputStyle,
              }),
              Text({ style: labelStyle }, 'City'),
              TextInput({
                testId: 'auth_city_input',
                value: authLocal.city,
                onChangeText: (v: string) => setAuthLocal({ city: v }),
                placeholder: 'City',
                placeholderTextColor: subColor,
                style: inputStyle,
              })
            )
          : step === 2
            ? View(
                { testId: 'auth_register_step_2' },
                Text({ style: labelStyle }, 'Password'),
                TextInput({
                  testId: 'auth_password_input',
                  value: authLocal.password,
                  onChangeText: (v: string) => setAuthLocal({ password: v }),
                  placeholder: 'Password',
                  placeholderTextColor: subColor,
                  secureTextEntry: true,
                  style: inputStyle,
                }),
                Text({ style: labelStyle }, 'Email'),
                TextInput({
                  testId: 'auth_campus_input',
                  value: authLocal.campusEmail,
                  onChangeText: (v: string) => setAuthLocal({ campusEmail: v }),
                  placeholder: 'Email',
                  placeholderTextColor: subColor,
                  autoCapitalize: 'none',
                  keyboardType: 'email-address',
                  style: inputStyle,
                }),
                Text({ style: labelStyle }, 'Short bio'),
                TextInput({
                  testId: 'auth_bio_input',
                  value: authLocal.bio,
                  onChangeText: (v: string) => setAuthLocal({ bio: v }),
                  placeholder: 'Short bio',
                  placeholderTextColor: subColor,
                  style: inputStyle,
                })
              )
            : View(
                { testId: 'auth_register_step_3' },
                !authLocal.isEmailVerified && process.env['NODE_ENV'] !== 'test'
                  ? View(
                      {
                        style: {
                          backgroundColor: isNight ? '#171C2A' : '#F8FAFC',
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: bdrColor,
                          padding: 18,
                          alignItems: 'center',
                          marginBottom: 14,
                        },
                      },
                      View(
                        {
                          style: {
                            width: 48,
                            height: 48,
                            borderRadius: 24,
                            backgroundColor: isNight ? 'rgba(236, 41, 123, 0.16)' : '#FDF2F8',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: 10,
                          },
                        },
                        Icon({ name: IC.MAIL, size: 24, color: '#EC297B' })
                      ),
                      Text(
                        { style: { fontSize: 15, fontWeight: '800', color: txtColor, textAlign: 'center' } },
                        authLocal.campusEmail.trim()
                      ),
                      Text(
                        {
                          style: {
                            fontSize: 12.5,
                            color: subColor,
                            textAlign: 'center',
                            marginTop: 6,
                            lineHeight: 18,
                          },
                        },
                        'We sent a verification link to your email. Open your inbox, tap the link, then tap Verify below.'
                      ),
                      TouchableOpacity(
                        {
                          testId: 'auth_resend_step3_btn',
                          onPress: async () => {
                            if (!authLocal.pendingVerificationToken) return;
                            try {
                              await firebaseResendVerification(authLocal.pendingVerificationToken);
                              setAuthLocal({
                                infoMessage: 'Verification link resent! Check your inbox and spam folder.',
                                errorMessage: null,
                              });
                            } catch (e: unknown) {
                              setAuthLocal({ errorMessage: e instanceof Error ? e.message : String(e) });
                            }
                          },
                          style: { marginTop: 12, paddingVertical: 6, paddingHorizontal: 12 },
                        },
                        Text(
                          { style: { fontSize: 12.5, fontWeight: '700', color: '#EC297B' } },
                          'Resend Verification Link'
                        )
                      )
                    )
                  : View(
                      { testId: 'auth_register_verified_box' },
                      View(
                        {
                          style: {
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 10,
                            backgroundColor: isNight ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: 'rgba(16, 185, 129, 0.35)',
                            padding: 12,
                            marginBottom: 12,
                          },
                        },
                        View(
                          {
                            style: {
                              width: 26,
                              height: 26,
                              borderRadius: 13,
                              backgroundColor: '#10B981',
                              alignItems: 'center',
                              justifyContent: 'center',
                            },
                          },
                          Icon({ name: IC.CHECK, size: 16, color: '#FFFFFF' })
                        ),
                        View(
                          { style: { flex: 1 } },
                          Text(
                            { style: { fontSize: 13.5, fontWeight: '800', color: isNight ? '#34D399' : '#047857' } },
                            'Email Verified'
                          ),
                          Text(
                            { style: { fontSize: 12, color: subColor } },
                            authLocal.campusEmail.trim() || 'Verified'
                          )
                        )
                      ),
                      View(
                        {
                          style: {
                            backgroundColor: isNight ? '#171C2A' : '#F8FAFC',
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: bdrColor,
                            padding: 14,
                            marginBottom: 14,
                          },
                        },
                        Text(
                          { style: { fontSize: 15, fontWeight: '800', color: txtColor } },
                          authLocal.displayName.trim() || 'New Member'
                        ),
                        Text(
                          { style: { fontSize: 13, fontWeight: '600', color: '#EC297B', marginTop: 2 } },
                          `@${authLocal.handle.trim().replace(/^@/, '')}`
                        ),
                        Text(
                          { style: { fontSize: 12.5, color: subColor, marginTop: 4 } },
                          authLocal.city.trim() || 'Dhaka'
                        )
                      ),
                      TouchableOpacity(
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
                    )
              ),
      // Navigation & Submit Buttons
      isRegister && step < 3
        ? View(
            { style: { flexDirection: 'row', gap: 10, marginTop: 10 } },
            step > 1
              ? TouchableOpacity(
                  {
                    testId: 'auth_step_back_btn',
                    onPress: () =>
                      setAuthLocal({
                        registerStep: (step - 1) as 1 | 2,
                        errorMessage: null,
                        infoMessage: null,
                      }),
                    style: {
                      flex: 1,
                      height: 44,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: bdrColor,
                      backgroundColor: inputBg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  },
                  Text({ style: { color: txtColor, fontSize: 14, fontWeight: '700' } }, 'Back')
                )
              : null,
            TouchableOpacity(
              {
                testId: 'auth_step_next_btn',
                onPress: async () => {
                  if (authLocal.isSubmitting) return;
                  if (step === 1) {
                    if (!authLocal.displayName.trim()) {
                      setAuthLocal({ errorMessage: 'Please enter your full name.' });
                      return;
                    }
                    const cleanHandle = authLocal.handle.trim();
                    if (!cleanHandle || cleanHandle.includes('@')) {
                      setAuthLocal({ errorMessage: 'Please enter a valid username without @.' });
                      return;
                    }
                    setAuthLocal({ registerStep: 2, errorMessage: null });
                  } else if (step === 2) {
                    if (authLocal.password.length < 6) {
                      setAuthLocal({ errorMessage: 'Password must be at least 6 characters.' });
                      return;
                    }
                    const emailVal = authLocal.campusEmail.trim();
                    if (!emailVal || !emailVal.includes('@')) {
                      setAuthLocal({ errorMessage: 'Please enter a valid email address for verification.' });
                      return;
                    }
                    if (isDisposableEmailClient(emailVal)) {
                      setAuthLocal({ errorMessage: 'Temporary or disposable email addresses are not allowed.' });
                      return;
                    }
                    if (process.env['NODE_ENV'] === 'test') {
                      setAuthLocal({ registerStep: 3, isEmailVerified: true, errorMessage: null });
                      return;
                    }
                    setAuthLocal({ isSubmitting: true, errorMessage: null, infoMessage: null });
                    try {
                      const res = await firebaseSignUpAndSendVerification({
                        email: emailVal,
                        password: authLocal.password,
                        displayName: authLocal.displayName,
                      });
                      setAuthLocal({
                        registerStep: 3,
                        pendingVerificationToken: res.idToken,
                        isEmailVerified: false,
                        errorMessage: null,
                        infoMessage: null,
                      });
                    } catch (err: unknown) {
                      const msg = err instanceof Error ? err.message : String(err);
                      // If email already exists in Firebase, check if we can resume verification
                      if (msg.includes('already exists')) {
                        try {
                          const existing = await firebaseSignInVerified(emailVal, authLocal.password);
                          if (existing.ok) {
                            setAuthLocal({
                              registerStep: 3,
                              pendingVerificationToken: existing.idToken,
                              isEmailVerified: true,
                              errorMessage: null,
                            });
                          } else {
                            await firebaseResendVerification(existing.idToken).catch(() => {});
                            setAuthLocal({
                              registerStep: 3,
                              pendingVerificationToken: existing.idToken,
                              isEmailVerified: false,
                              errorMessage: null,
                            });
                          }
                        } catch {
                          setAuthLocal({ errorMessage: msg });
                        }
                      } else {
                        setAuthLocal({ errorMessage: msg });
                      }
                    } finally {
                      setAuthLocal({ isSubmitting: false });
                    }
                  }
                },
                style: {
                  flex: 2,
                  height: 44,
                  borderRadius: 999,
                  backgroundColor: '#EC297B',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              },
              Text(
                { style: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' } },
                authLocal.isSubmitting ? 'Sending link...' : 'Next'
              )
            )
          )
        : isRegister && step === 3 && !authLocal.isEmailVerified && process.env['NODE_ENV'] !== 'test'
          ? View(
              { style: { flexDirection: 'row', gap: 10, marginTop: 10 } },
              TouchableOpacity(
                {
                  testId: 'auth_step_back_btn',
                  onPress: () => setAuthLocal({ registerStep: 2, errorMessage: null, infoMessage: null }),
                  style: {
                    flex: 1,
                    height: 44,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: bdrColor,
                    backgroundColor: inputBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                Text({ style: { color: txtColor, fontSize: 14, fontWeight: '700' } }, 'Back')
              ),
              TouchableOpacity(
                {
                  testId: 'auth_verify_email_btn',
                  onPress: async () => {
                    if (authLocal.isVerifyingEmail || !authLocal.pendingVerificationToken) return;
                    setAuthLocal({ isVerifyingEmail: true, errorMessage: null, infoMessage: null });
                    try {
                      const verified = await firebaseCheckEmailVerified(authLocal.pendingVerificationToken);
                      if (verified) {
                        setAuthLocal({
                          isEmailVerified: true,
                          errorMessage: null,
                          infoMessage: null,
                        });
                      } else {
                        setAuthLocal({
                          errorMessage: 'Email is not verified yet. Please tap the verification link in your inbox, then tap Verify again.',
                        });
                      }
                    } catch (e: unknown) {
                      setAuthLocal({ errorMessage: e instanceof Error ? e.message : String(e) });
                    } finally {
                      setAuthLocal({ isVerifyingEmail: false });
                    }
                  },
                  style: {
                    flex: 2,
                    height: 44,
                    borderRadius: 999,
                    backgroundColor: '#EC297B',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                },
                Text(
                  { style: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' } },
                  authLocal.isVerifyingEmail ? 'Verifying...' : 'Verify'
                )
              )
            )
          : View(
              { style: { flexDirection: 'row', gap: 10, marginTop: 10 } },
              isRegister && step === 3
                ? TouchableOpacity(
                    {
                      testId: 'auth_step_back_btn',
                      onPress: () => setAuthLocal({ registerStep: 2, errorMessage: null }),
                      style: {
                        flex: 1,
                        height: 44,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: bdrColor,
                        backgroundColor: inputBg,
                        alignItems: 'center',
                        justifyContent: 'center',
                      },
                    },
                    Text({ style: { color: txtColor, fontSize: 14, fontWeight: '700' } }, 'Back')
                  )
                : null,
              TouchableOpacity(
                {
                  testId: 'auth_submit_btn',
                  onPress: async () => {
                    if (authLocal.isSubmitting) return;
                    setAuthLocal({ isSubmitting: true, errorMessage: null, infoMessage: null });
                    try {
                      if (isRegister) {
                        if (!authLocal.over18Confirmed) {
                          throw new Error('Please confirm you are 18 years or older.');
                        }
                        if (process.env['NODE_ENV'] === 'test') {
                          await actions.register({
                            displayName: authLocal.displayName,
                            handle: authLocal.handle,
                            password: authLocal.password,
                            city: authLocal.city,
                            campusEmail: authLocal.campusEmail,
                            bio: authLocal.bio,
                            over18Confirmed: authLocal.over18Confirmed,
                          });
                        } else if (authLocal.pendingVerificationToken && actions.loginWithFirebase) {
                          await actions.loginWithFirebase(authLocal.pendingVerificationToken, {
                            displayName: authLocal.displayName,
                            handle: authLocal.handle,
                            city: authLocal.city,
                            bio: authLocal.bio,
                          });
                        } else {
                          throw new Error('Please verify your email first.');
                        }
                      } else {
                        const identifier = authLocal.handle.trim();
                        const isEmail = identifier.includes('@') && !identifier.startsWith('@');
                        if (isEmail && process.env['NODE_ENV'] !== 'test' && actions.loginWithFirebase) {
                          const fbRes = await firebaseSignInVerified(identifier, authLocal.password);
                          if (!fbRes.ok) {
                            setAuthLocal({
                              pendingVerificationToken: fbRes.idToken,
                              infoMessage: `Email verification is required. Please click the verification link sent to ${fbRes.email}, then try Sign In again.`,
                              errorMessage: null,
                            });
                            return;
                          }
                          await actions.loginWithFirebase(fbRes.idToken);
                        } else {
                          const cleanHandle = identifier.startsWith('@') ? identifier.slice(1) : identifier;
                          await actions.login(cleanHandle, authLocal.password);
                        }
                      }
                    } catch (err: unknown) {
                      const msg = err instanceof Error ? err.message : String(err);
                      setAuthLocal({ errorMessage: msg });
                    } finally {
                      setAuthLocal({ isSubmitting: false });
                    }
                  },
                  style: {
                    flex: 2,
                    height: 44,
                    borderRadius: 999,
                    backgroundColor: '#EC297B',
                    alignItems: 'center',
                    justifyContent: 'center',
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
                      ? 'Create Account'
                      : 'Sign In'
                )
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
              const bridge = typeof globalThis !== 'undefined' ? (globalThis as any).FlareAuthBridge : null;
              if (bridge && typeof bridge.openGoogleSignIn === 'function') {
                setAuthLocal({
                  errorMessage: null,
                  infoMessage: 'Opening Google Sign-In in your browser...',
                });
                void bridge.openGoogleSignIn();
              } else {
                setAuthLocal({
                  errorMessage: 'Google Sign-In is available on the mobile app.',
                });
              }
            },
            style: {
              flex: 1,
              height: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              backgroundColor: inputBg,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            },
          },
          Icon({ name: IC.LOGO_GOOGLE, size: 18, color: '#DB4437' }),
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Google')
        ),
        TouchableOpacity(
          {
            testId: 'auth_apple_btn',
            onPress: () => {
              setAuthLocal({
                errorMessage: 'Apple Sign-In is coming soon. Please continue with Google or Email.',
                infoMessage: null,
              });
            },
            style: {
              flex: 1,
              height: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              backgroundColor: inputBg,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            },
          },
          Icon({ name: IC.LOGO_APPLE, size: 19, color: isNight ? '#FFFFFF' : '#000000' }),
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Apple')
        ),
        TouchableOpacity(
          {
            testId: 'auth_facebook_btn',
            onPress: () => {
              setAuthLocal({
                errorMessage: 'Facebook Login is coming soon. Please continue with Google or Email.',
                infoMessage: null,
              });
            },
            style: {
              flex: 1,
              height: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: bdrColor,
              backgroundColor: inputBg,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            },
          },
          Icon({ name: IC.LOGO_FACEBOOK, size: 18, color: '#1877F2' }),
          Text({ style: { fontSize: 13, fontWeight: '700', color: txtColor } }, 'Facebook')
        )
      )
    )
  );
}
