import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, Share, Switch, Text, View } from 'react-native';
import type { Request } from './api';
import { useData } from './data';
import { Scroll } from './screens';
import { Button, Field, Heading, Info, Loading, styles, usePalette } from './ui';

type AuthStep = { status: 'ok' | 'two_factor_required' | 'two_factor_setup_required'; challenge?: string };
export type Setup = { secret: string; qrCode: string; otpauthUrl: string };

export function SetupDetails({ setup }: { setup: Setup }) {
  const p = usePalette();
  return <View style={styles.section}>
    <Image source={{ uri: setup.qrCode }} style={{ width: 180, height: 180, backgroundColor: '#fff', alignSelf: 'center' }}
      accessibilityLabel="Authenticator setup QR code" />
    <Text selectable style={[styles.body, { color: p.ink }]}>{setup.secret}</Text>
    <Button label="Open authenticator" onPress={() => {
      if (setup.otpauthUrl.startsWith('otpauth://totp/')) {
        void Linking.openURL(setup.otpauthUrl).catch(() => undefined);
      }
    }} />
  </View>;
}

export function RecoveryCodes({ codes, done }: { codes: string[]; done: () => void }) {
  const p = usePalette();
  return <View style={styles.section}>
    <Heading>Save recovery codes</Heading>
    <Info text="Save these one-time codes somewhere safe before continuing." />
    <Text selectable style={[styles.body, { color: p.ink }]}>{codes.join('\n')}</Text>
    <Button label="Share recovery codes" onPress={() => void Share.share({ message: codes.join('\n') })} />
    <Button label="Continue" primary onPress={done} />
  </View>;
}

export function SignIn({ request, complete, invite, dismissInvite }: {
  request: Request; complete: () => Promise<void>; invite?: string; dismissInvite: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [step, setStep] = useState<AuthStep>();
  const [setup, setSetup] = useState<Setup>();
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[]>();
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const p = usePalette();

  async function submit() {
    setBusy(true);
    setError('');
    try {
      if (!step) {
        const next = await request<AuthStep>('/auth/login', 'POST', { email: email.trim(), password, remember });
        setPassword('');
        if (next.status === 'ok') {
          await complete();
        } else {
          setStep(next);
          if (next.status === 'two_factor_setup_required') {
            setSetup(await request<Setup>('/auth/two-factor/setup', 'POST', { challenge: next.challenge }));
          }
        }
      } else {
        const response = await request<{ recoveryCodes?: string[] }>(step.status === 'two_factor_setup_required'
          ? '/auth/two-factor/activate' : '/auth/two-factor/verify', 'POST', {
          challenge: step.challenge, ...(recovery ? { recoveryCode: code.trim() } : { code: code.trim() }),
        });
        if (response.recoveryCodes) setCodes(response.recoveryCodes);
        else await complete();
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (invite) return <Invitation request={request} token={invite} complete={(address) => {
    setEmail(address);
    dismissInvite();
  }} dismiss={dismissInvite} />;

  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Scroll>
      <Heading>Segue Project</Heading>
      {error ? <Info text={error} error /> : null}
      {codes ? <RecoveryCodes codes={codes} done={() => void complete().catch((cause: Error) => setError(cause.message))} /> :
        step ? <>
          <Heading>{setup ? 'Set up two-factor authentication' : 'Verify your sign-in'}</Heading>
          {setup && <SetupDetails setup={setup} />}
          <Field label={recovery ? 'Recovery code' : 'Authenticator code'} value={code} onChangeText={setCode}
            autoCapitalize="none" autoComplete="one-time-code" keyboardType={recovery ? 'default' : 'number-pad'} />
          <Button label="Verify" primary disabled={busy || !code.trim()} onPress={() => void submit()} />
          {step.status === 'two_factor_required' && <Button label={recovery ? 'Use authenticator code' : 'Use a recovery code'}
            onPress={() => { setRecovery(!recovery); setCode(''); }} />}
          <Button label="Back to sign-in" disabled={busy} onPress={() => {
            setStep(undefined); setSetup(undefined); setCode(''); setRecovery(false); setError('');
          }} />
        </> : <>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none"
            keyboardType="email-address" autoComplete="email" testID="login-email" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry
            autoComplete="current-password" testID="login-password" />
          <View style={styles.buttons}>
            <Switch value={remember} accessibilityLabel="Keep me signed in" onValueChange={setRemember} />
            <Text style={[styles.body, { color: p.ink }]}>Keep me signed in</Text>
          </View>
          <Button label={busy ? 'Signing in…' : 'Sign in'} testID="sign-in" primary
            disabled={busy || !email.trim() || !password} onPress={() => void submit()} />
          <Button label="Forgot password?" onPress={() => setHelp(!help)} />
          {help && <Info text="Ask your workspace administrator to reset your password." />}
        </>}
    </Scroll>
  </KeyboardAvoidingView>;
}

function Invitation({ request, token, complete, dismiss }: {
  request: Request; token: string; complete: (email: string) => void; dismiss: () => void;
}) {
  const path = '/invitations/accept/' + encodeURIComponent(token);
  const preview = useData<{ email: string; firstName?: string; lastName?: string; organizationName?: string }>(request, path);
  const [first, setFirst] = useState<string>();
  const [last, setLast] = useState<string>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function accept() {
    setBusy(true);
    try {
      const data = await request<{ email: string }>(path, 'POST', {
        firstName: first ?? preview.data?.firstName ?? '', lastName: last ?? preview.data?.lastName ?? '', password,
      });
      complete(data.email);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Scroll>
    <Heading>Accept invitation</Heading>
    {preview.loading && <Loading />}
    {preview.error && <Info error text={preview.error} retry={preview.reload} />}
    {preview.data && <>
      <Info text={[preview.data.email, preview.data.organizationName].filter(Boolean).join(' · ')} />
      <Field label="First name" value={first ?? preview.data.firstName ?? ''} onChangeText={setFirst} />
      <Field label="Last name" value={last ?? preview.data.lastName ?? ''} onChangeText={setLast} />
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      {error ? <Info error text={error} /> : null}
      <Button label="Accept invitation" primary disabled={busy || !password} onPress={() => void accept()} />
    </>}
    <Button label="Back to sign-in" onPress={dismiss} />
  </Scroll>;
}
