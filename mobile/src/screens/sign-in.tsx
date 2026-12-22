import { useSignIn, useSignUp } from '@clerk/expo';
import { useSignInWithApple } from '@clerk/expo/apple';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput } from 'react-native';

import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';

type Step =
  | { kind: 'email' }
  | { kind: 'sign-in-code' }
  | { kind: 'sign-up-password' }
  | { kind: 'sign-up-code' };

// Clerk API errors carry their detail in errors[0]; other failures don't.
type ClerkLikeError = { code?: string; message?: string; longMessage?: string; errors?: { code?: string; longMessage?: string; message?: string }[] };

function errorCode(err: unknown): string | undefined {
  const e = err as ClerkLikeError | null;
  return e?.errors?.[0]?.code ?? e?.code;
}

function errorMessage(err: unknown): string {
  const e = err as ClerkLikeError | null;
  return e?.errors?.[0]?.longMessage ?? e?.errors?.[0]?.message ?? e?.longMessage ?? e?.message ?? 'Something went wrong. Try again.';
}

/**
 * Sign in or create an account. The same accounts as the website: a Pro
 * subscription bought there unlocks Pro here once signed in.
 */
export function SignInScreen() {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { startAppleAuthenticationFlow } = useSignInWithApple();

  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Each Clerk call reports failure as { error }, rather than throwing.
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const sendSignInCode = () =>
    run(async () => {
      const { error: sendError } = await signIn.emailCode.sendCode({ emailAddress: email.trim() });
      if (!sendError) {
        setCode('');
        setStep({ kind: 'sign-in-code' });
        return;
      }
      // No account with this email: make one instead.
      if (errorCode(sendError) === 'form_identifier_not_found') {
        setStep({ kind: 'sign-up-password' });
        return;
      }
      throw sendError;
    });

  const verifySignInCode = () =>
    run(async () => {
      const { error: verifyError } = await signIn.emailCode.verifyCode({ code: code.trim() });
      if (verifyError) throw verifyError;
      if (signIn.status !== 'complete') throw new Error('This account needs another sign-in step. Sign in on the website first.');
      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) throw finalizeError;
      done();
    });

  const createAccount = () =>
    run(async () => {
      const { error: createError } = await signUp.password({ emailAddress: email.trim(), password });
      if (createError) throw createError;
      const { error: sendError } = await signUp.verifications.sendEmailCode();
      if (sendError) throw sendError;
      setCode('');
      setStep({ kind: 'sign-up-code' });
    });

  const verifySignUpCode = () =>
    run(async () => {
      const { error: verifyError } = await signUp.verifications.verifyEmailCode({ code: code.trim() });
      if (verifyError) throw verifyError;
      if (signUp.status !== 'complete') throw new Error('Your account needs more details. Finish signing up on the website.');
      const { error: finalizeError } = await signUp.finalize();
      if (finalizeError) throw finalizeError;
      done();
    });

  const signInWithApple = () =>
    run(async () => {
      try {
        const { createdSessionId, setActive } = await startAppleAuthenticationFlow();
        if (createdSessionId && setActive) {
          await setActive({ session: createdSessionId });
          done();
        }
      } catch (err) {
        if (errorCode(err) === 'ERR_REQUEST_CANCELED') return; // closed the Apple sheet
        throw err;
      }
    });

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      {step.kind === 'email' ? (
        <>
          <Text style={{ fontFamily: font.body, color: colors.secondaryLabel, fontSize: 15, lineHeight: 21 }}>
            Use the same account as on projectneptune.co. Pro unlocks here when you sign in.
          </Text>
          {process.env.EXPO_OS === 'ios' ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={12}
              style={{ height: 50 }}
              onPress={busy ? () => {} : signInWithApple}
            />
          ) : null}
          <Text style={{ fontFamily: font.body, color: colors.tertiaryLabel, fontSize: 13, textAlign: 'center' }}>or use your email</Text>
          <Field
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            onSubmitEditing={sendSignInCode}
          />
          <PrimaryButton title="Continue" onPress={sendSignInCode} busy={busy} disabled={!email.includes('@')} />
        </>
      ) : null}

      {step.kind === 'sign-up-password' ? (
        <>
          <Text style={{ fontFamily: font.body, color: colors.label, fontSize: 17, lineHeight: 23 }}>
            No account uses {email.trim()} yet. Choose a password to create one.
          </Text>
          <Field
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
            onSubmitEditing={createAccount}
          />
          <PrimaryButton title="Create account" onPress={createAccount} busy={busy} disabled={password.length < 8} />
          <TextButton title="Use a different email" onPress={() => setStep({ kind: 'email' })} />
        </>
      ) : null}

      {step.kind === 'sign-in-code' || step.kind === 'sign-up-code' ? (
        <>
          <Text style={{ fontFamily: font.body, color: colors.label, fontSize: 17, lineHeight: 23 }}>
            We emailed a 6-digit code to {email.trim()}.
          </Text>
          <Field
            value={code}
            onChangeText={setCode}
            placeholder="Code"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={6}
            onSubmitEditing={step.kind === 'sign-in-code' ? verifySignInCode : verifySignUpCode}
          />
          <PrimaryButton
            title={step.kind === 'sign-in-code' ? 'Sign in' : 'Verify email'}
            onPress={step.kind === 'sign-in-code' ? verifySignInCode : verifySignUpCode}
            busy={busy}
            disabled={code.trim().length < 6}
          />
          <TextButton title="Use a different email" onPress={() => setStep({ kind: 'email' })} />
        </>
      ) : null}

      {error ? (
        <Text selectable style={{ fontFamily: font.body, color: colors.danger, fontSize: 15, lineHeight: 21 }}>
          {error}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Field(props: React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      autoCapitalize="none"
      autoCorrect={false}
      placeholderTextColor={colors.tertiaryLabel}
      {...props}
      style={{
        backgroundColor: colors.card,
        color: colors.label,
        fontFamily: font.body,
        fontSize: 17,
        paddingHorizontal: 14,
        paddingVertical: 14,
        borderRadius: 12,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: colors.separator,
      }}
    />
  );
}

function PrimaryButton({ title, onPress, busy, disabled }: { title: string; onPress: () => void; busy: boolean; disabled?: boolean }) {
  const inactive = busy || disabled;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => ({
        height: 50,
        borderRadius: 12,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.tint,
        opacity: inactive ? 0.5 : pressed ? 0.8 : 1,
      })}>
      {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={{ fontFamily: font.bold, color: '#ffffff', fontSize: 17 }}>{title}</Text>}
    </Pressable>
  );
}

function TextButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center' }}>
      <Text style={{ fontFamily: font.semibold, color: colors.tint, fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}
