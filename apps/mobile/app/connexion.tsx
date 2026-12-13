import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Banner, Body, Button, Card, Field, KeyValue, Screen, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { useAppState } from '../src/state/app-state';

/** Connexion d'un officiel sur un appareil autorisé. */
export default function LoginScreen() {
  const { config, session, login, notice, counts } = useAppState();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!config || config.status === 'REVOKED') return <Redirect href="/appairage" />;
  if (config.status === 'PENDING') return <Redirect href="/attente" />;
  if (session) return <Redirect href={session.user.mustChangePassword ? '/mot-de-passe' : '/accueil'} />;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const user = await login(username, password);
      setPassword('');
      router.replace(user.mustChangePassword ? '/mot-de-passe' : '/accueil');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="screen-login">
      <Title>Connexion de l’officiel</Title>
      <Card>
        <KeyValue label="Appareil" value={config.deviceName} />
        <KeyValue label="Serveur" value={config.serverUrl} testID="login-server" />
      </Card>
      {notice ? (
        <Banner tone="warning" testID="login-notice">
          {notice}
        </Banner>
      ) : null}
      {counts.pendingOtherUsers > 0 ? (
        <Banner tone="warning" title="Saisies en attente">
          {`${counts.pendingOtherUsers} saisie(s) faite(s) sur cet appareil n’ont pas encore été envoyées. Elles partiront dès que l’officiel qui les a faites se reconnectera ici.`}
        </Banner>
      ) : null}
      <Field label="Identifiant" value={username} onChangeText={setUsername} autoComplete="username" textContentType="username" testID="login-username" />
      <Field
        label="Mot de passe"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        onSubmitEditing={() => void submit()}
        testID="login-password"
      />
      {error ? (
        <Banner tone="danger" testID="login-error">
          {error}
        </Banner>
      ) : null}
      <Button label="Se connecter" large onPress={() => void submit()} busy={busy} disabled={!username.trim() || !password} testID="login-submit" />
      <Body muted>Chaque officiel se connecte avec son propre compte : ses saisies sont enregistrées à son nom.</Body>
      <Button label="Paramètres de l’appareil" variant="ghost" onPress={() => router.push('/parametres')} />
    </Screen>
  );
}
