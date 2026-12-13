import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Banner, Body, Button, Card, colors, Field, Row, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { defaultDeviceKind, defaultDeviceName, type DeviceKind } from '../src/lib/device-identity';
import { useAppState } from '../src/state/app-state';

type Mode = 'choice' | 'scan' | 'paste' | 'manual';

/**
 * Appairage : le QR code affiché par le serveur (page Appareils) contient son
 * adresse sur le réseau local et un jeton temporaire. Sans QR code, l'adresse
 * se saisit à la main et l'appareil attend l'autorisation d'un administrateur.
 */
export default function PairingScreen() {
  const { pairWithQr, registerManually, notice, config } = useAppState();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('choice');
  const [name, setName] = useState(config?.deviceName ?? defaultDeviceName());
  const [kind, setKind] = useState<DeviceKind>(config?.kind ?? defaultDeviceKind());
  const [qrText, setQrText] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const scanning = useRef(false);

  const identity = { name, kind };
  const nameError = name.trim() ? null : 'Donnez un nom à l’appareil (par exemple « Tablette juge 1 »).';

  const pair = async (text: string) => {
    if (nameError) return setError(nameError);
    setBusy(true);
    setError(null);
    try {
      await pairWithQr(text, identity);
      router.replace('/connexion');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      scanning.current = false;
    }
  };

  const onScanned = (result: BarcodeScanningResult) => {
    if (scanning.current || busy) return;
    scanning.current = true;
    setMode('choice');
    void pair(result.data);
  };

  const register = async () => {
    if (nameError) return setError(nameError);
    setBusy(true);
    setError(null);
    try {
      await registerManually(address, identity);
      router.replace('/attente');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="screen-pairing">
      <Title>Connecter cet appareil au serveur</Title>
      <Body muted>
        L’appareil doit être sur le même réseau Wi-Fi que le serveur de la compétition. Demandez à l’administrateur d’afficher un QR
        code d’appairage (menu Appareils de l’interface web).
      </Body>
      {notice ? <Banner tone="warning">{notice}</Banner> : null}
      {config?.status === 'REVOKED' ? <Banner tone="danger">Cet appareil a été révoqué : appairez-le à nouveau.</Banner> : null}

      <Card>
        <Field label="Nom de l’appareil" value={name} onChangeText={setName} maxLength={120} testID="device-name" autoCapitalize="sentences" />
        <Text style={{ color: colors.text, fontWeight: '600' }}>Type d’appareil</Text>
        <Row>
          <Button label="Téléphone" variant={kind === 'MOBILE' ? 'primary' : 'outline'} onPress={() => setKind('MOBILE')} testID="kind-mobile" />
          <Button label="Tablette" variant={kind === 'TABLET' ? 'primary' : 'outline'} onPress={() => setKind('TABLET')} testID="kind-tablet" />
        </Row>
      </Card>

      {error ? (
        <Banner tone="danger" title="Appairage impossible" testID="pairing-error">
          {error}
        </Banner>
      ) : null}

      {mode === 'scan' ? (
        <Card>
          {!permission ? null : !permission.granted ? (
            <>
              <Body>L’application a besoin de la caméra pour lire le QR code (aucune photo n’est enregistrée).</Body>
              <Button label="Autoriser la caméra" onPress={() => void requestPermission()} />
            </>
          ) : (
            <View style={{ height: 320, borderRadius: 12, overflow: 'hidden' }}>
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />
            </View>
          )}
          <Button label="Annuler" variant="outline" onPress={() => setMode('choice')} />
        </Card>
      ) : null}

      {mode === 'paste' ? (
        <Card>
          <Subtitle>Texte du QR code</Subtitle>
          <Field
            label="Contenu du QR code (commence par wcp1:)"
            value={qrText}
            onChangeText={setQrText}
            multiline
            style={{ minHeight: 96, textAlignVertical: 'top' }}
            testID="qr-text"
          />
          <Row>
            <Button label="Appairer" onPress={() => void pair(qrText)} busy={busy} disabled={!qrText.trim()} testID="pair-submit" />
            <Button label="Annuler" variant="outline" onPress={() => setMode('choice')} />
          </Row>
        </Card>
      ) : null}

      {mode === 'manual' ? (
        <Card>
          <Subtitle>Sans QR code</Subtitle>
          <Body muted>
            Saisissez l’adresse affichée par le serveur (page Système de l’interface web). L’appareil devra ensuite être autorisé par
            un administrateur.
          </Body>
          <Field
            label="Adresse du serveur"
            placeholder="192.168.1.20:4000"
            value={address}
            onChangeText={setAddress}
            keyboardType="url"
            testID="server-address"
          />
          <Row>
            <Button label="Enregistrer l’appareil" onPress={() => void register()} busy={busy} disabled={!address.trim()} testID="register-submit" />
            <Button label="Annuler" variant="outline" onPress={() => setMode('choice')} />
          </Row>
        </Card>
      ) : null}

      {mode === 'choice' ? (
        <View style={{ gap: 10 }}>
          <Button label="Scanner le QR code" large onPress={() => setMode('scan')} busy={busy} testID="mode-scan" />
          <Button label="Coller le texte du QR code" variant="outline" onPress={() => setMode('paste')} testID="mode-paste" />
          <Button label="Saisir l’adresse du serveur" variant="outline" onPress={() => setMode('manual')} testID="mode-manual" />
          <Button label="Paramètres de l’appareil" variant="ghost" onPress={() => router.push('/parametres')} />
        </View>
      ) : null}
    </Screen>
  );
}
