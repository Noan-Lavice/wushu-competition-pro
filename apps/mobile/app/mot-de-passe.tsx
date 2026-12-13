import type { AuthUserDto } from '@wcp/types';
import { changePasswordSchema } from '@wcp/validation';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Banner, Body, Button, Field, Screen, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { useAppState } from '../src/state/app-state';

/** Changement de mot de passe obligatoire à la première connexion. */
export default function ChangePasswordScreen() {
  const { session, api, updateUser, logout } = useAppState();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!session) return <Redirect href="/" />;

  const submit = async () => {
    setError(null);
    if (next !== confirm) return setError('Les deux nouveaux mots de passe sont différents.');
    const parsed = changePasswordSchema.safeParse({ currentPassword: current, newPassword: next });
    if (!parsed.success) return setError(parsed.error.issues.map((i) => i.message).join('\n'));
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: parsed.data });
      const me = await api<AuthUserDto>('/auth/me');
      await updateUser(me);
      router.replace('/accueil');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="screen-change-password">
      <Title>Choisissez votre mot de passe</Title>
      <Body muted>Votre compte utilise un mot de passe provisoire : remplacez-le avant de continuer.</Body>
      <Field label="Mot de passe actuel" value={current} onChangeText={setCurrent} secureTextEntry testID="pwd-current" />
      <Field label="Nouveau mot de passe" value={next} onChangeText={setNext} secureTextEntry testID="pwd-new" />
      <Field label="Confirmer le nouveau mot de passe" value={confirm} onChangeText={setConfirm} secureTextEntry testID="pwd-confirm" />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Button label="Enregistrer" large busy={busy} onPress={() => void submit()} testID="pwd-submit" />
      <Button label="Se déconnecter" variant="ghost" onPress={() => void logout().then(() => router.replace('/connexion'))} />
    </Screen>
  );
}
