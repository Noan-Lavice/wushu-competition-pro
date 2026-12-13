'use client';

import { useQuery } from '@tanstack/react-query';
import type { TlsInfoDto } from '@wcp/types';
import { Alert, AlertDescription, AlertTitle } from '@wcp/ui/alert';
import { Button } from '@wcp/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@wcp/ui/card';
import { Tabs } from '@wcp/ui/tabs';
import { Download, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Logo } from '@/components/app-shell';
import { ErrorAlert, LoadingBlock } from '@/components/common';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

const CRT_URL = '/api/system/certificat/wushu-competition-pro-ac.crt';
const CER_URL = '/api/system/certificat/wushu-competition-pro-ac.cer';

type Platform = 'android' | 'ios' | 'windows' | 'mac' | 'tv';

const PLATFORMS: { value: Platform; label: string }[] = [
  { value: 'android', label: 'Android' },
  { value: 'ios', label: 'iPhone / iPad' },
  { value: 'windows', label: 'Windows' },
  { value: 'mac', label: 'Mac' },
  { value: 'tv', label: 'Téléviseur' },
];

/** Procédures de confiance par système. Les intitulés des menus varient selon la marque et la version. */
const STEPS: Record<Platform, { download: { url: string; label: string } | null; steps: string[]; notes: string[] }> = {
  android: {
    download: { url: CRT_URL, label: 'Télécharger pour Android (.crt)' },
    steps: [
      'Ouvrez cette page dans Chrome sur la tablette ou le téléphone, puis touchez le bouton de téléchargement ci-dessus.',
      'Ouvrez Paramètres et cherchez « certificat » (loupe en haut) : choisissez « Certificat CA » ou « Installer un certificat ». Chemin habituel : Sécurité et confidentialité > Plus de paramètres de sécurité > Chiffrement et identifiants > Installer un certificat > Certificat CA (Samsung : Sécurité et confidentialité > Autres paramètres de sécurité > Installer depuis le stockage).',
      'Touchez « Installer quand même », puis choisissez le fichier wushu-competition-pro-ac.crt dans Téléchargements.',
      'Android peut demander le code de verrouillage de l’appareil (ou d’en créer un) : c’est normal.',
      'Vérifiez : ouvrez l’adresse https indiquée par l’organisateur dans Chrome. La page doit s’afficher sans alerte.',
    ],
    notes: [
      'Depuis Android 11, ouvrir le fichier téléchargé ne suffit pas : l’installation passe par les Paramètres.',
      'L’application mobile des officiels se connecte en HTTP par défaut. Son fonctionnement en HTTPS avec cette autorité n’a pas encore été essayé.',
    ],
  },
  ios: {
    download: { url: CRT_URL, label: 'Télécharger pour iPhone / iPad' },
    steps: [
      'Ouvrez cette page dans Safari (pas dans un autre navigateur), puis touchez le bouton de téléchargement ci-dessus et « Autoriser ».',
      'Ouvrez Réglages : touchez « Profil téléchargé » en haut (ou Général > VPN et gestion de l’appareil), puis « Installer » et saisissez le code de l’appareil.',
      'Allez dans Réglages > Général > Informations > Réglages des certificats (tout en bas) et activez la confiance totale pour « Wushu Competition Pro ».',
      'Vérifiez : ouvrez l’adresse https indiquée par l’organisateur dans Safari. La page doit s’afficher sans alerte.',
    ],
    notes: ['Sans l’étape 3, Safari continue d’afficher l’alerte « Cette connexion n’est pas privée ».'],
  },
  windows: {
    download: { url: CER_URL, label: 'Télécharger pour Windows (.cer)' },
    steps: [
      'Double-cliquez sur le fichier wushu-competition-pro-ac.cer, puis « Installer le certificat… ».',
      'Choisissez « Ordinateur local » (droits d’administrateur) ou « Utilisateur actuel ».',
      'Choisissez « Placer tous les certificats dans le magasin suivant » > Parcourir > « Autorités de certification racines de confiance », puis Terminer et confirmez.',
      'Fermez et rouvrez Edge ou Chrome, puis ouvrez l’adresse https.',
    ],
    notes: [
      'Sur l’ordinateur serveur lui-même, l’adresse http://localhost suffit : l’installation de l’autorité n’y est pas nécessaire.',
      'Firefox peut utiliser son propre magasin : Paramètres > Vie privée et sécurité > Certificats > Afficher les certificats > Autorités > Importer.',
    ],
  },
  mac: {
    download: { url: CRT_URL, label: 'Télécharger pour Mac (.crt)' },
    steps: [
      'Double-cliquez sur le fichier téléchargé : Trousseaux d’accès l’ajoute au trousseau « Système » (mot de passe du Mac demandé).',
      'Dans Trousseaux d’accès, ouvrez le certificat « Wushu Competition Pro », dépliez « Se fier » et choisissez « Toujours approuver ».',
      'Fermez la fenêtre (mot de passe demandé), puis rouvrez Safari ou Chrome.',
    ],
    notes: [],
  },
  tv: {
    download: null,
    steps: [
      'La plupart des téléviseurs et boîtiers ne permettent pas d’ajouter une autorité de certification.',
      'Pour les écrans publics, utilisez l’adresse http:// (le lien d’écran fourni par la page Affichage) : les écrans n’envoient aucun mot de passe et n’affichent que les informations publiques autorisées.',
    ],
    notes: [],
  },
};

function Fingerprint({ value }: { value: string }) {
  const pairs = value.replace(/:/g, '').match(/.{2}/g) ?? [];
  return (
    <code className="block break-all rounded-md bg-muted p-3 font-mono text-xs leading-relaxed" data-testid="ca-fingerprint">
      {pairs.join(':')}
    </code>
  );
}

export default function CertificatePage() {
  const [platform, setPlatform] = useState<Platform>('android');
  const { data, error, isLoading } = useQuery({
    queryKey: ['certificate-info'],
    queryFn: () => api<TlsInfoDto>('/system/certificat'),
  });
  const guide = STEPS[platform];

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-4 sm:p-8">
      <Logo />
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <ShieldCheck className="size-6 text-primary" /> Connexion sécurisée (HTTPS)
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Le serveur de la compétition chiffre les échanges avec un certificat créé sur l&apos;ordinateur de l&apos;organisateur.
          Pour que les navigateurs l&apos;acceptent sans alerte, installez une fois sur chaque appareil l&apos;« autorité » de ce
          serveur. Elle est propre à cette installation : elle ne permet pas d&apos;accéder à d&apos;autres sites.
        </p>
      </div>
      <ErrorAlert error={error} />
      {isLoading || !data ? (
        !error && <LoadingBlock />
      ) : !data.enabled || !data.caFingerprint ? (
        <Alert variant="warning">
          <AlertTitle>HTTPS non activé sur ce serveur</AlertTitle>
          <AlertDescription>
            {data.error ?? 'Utilisez l’adresse http:// indiquée par l’organisateur. Rien à installer sur les appareils.'}
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Autorité de ce serveur</CardTitle>
              <CardDescription>
                Avant de l&apos;approuver, comparez son empreinte SHA-256 avec celle affichée sur l&apos;ordinateur serveur
                (page Serveur et réseau). Elles doivent être identiques.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <div>
                <div className="mb-1 text-muted-foreground">Nom</div>
                <div className="font-medium">{data.caSubject}</div>
              </div>
              <div>
                <div className="mb-1 text-muted-foreground">Empreinte SHA-256</div>
                <Fingerprint value={data.caFingerprint} />
              </div>
              {data.httpsUrls.length > 0 && (
                <div>
                  <div className="mb-1 text-muted-foreground">Adresses sécurisées de ce serveur</div>
                  <ul className="font-mono text-xs">
                    {data.httpsUrls.map((url) => (
                      <li key={url}>{url}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="text-xs text-muted-foreground">Certificat du serveur valable jusqu&apos;au {formatDateTime(data.serverNotAfter)} (renouvelé automatiquement).</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Installer l&apos;autorité sur un appareil</CardTitle>
              <CardDescription>Les noms des menus varient selon la marque et la version du système.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <Tabs items={PLATFORMS} value={platform} onChange={setPlatform} className="flex h-auto flex-wrap" />
              {guide.download && (
                <Button asChild className="self-start">
                  <a href={guide.download.url} download data-testid="ca-download">
                    <Download /> {guide.download.label}
                  </a>
                </Button>
              )}
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
                {guide.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {guide.notes.map((note) => (
                <p key={note} className="text-xs text-muted-foreground">
                  {note}
                </p>
              ))}
            </CardContent>
          </Card>

          <Alert variant="info">
            <AlertTitle>Pourquoi ne pas simplement accepter l&apos;alerte du navigateur ?</AlertTitle>
            <AlertDescription>
              Accepter l&apos;alerte « connexion non privée » ne vérifie pas que vous parlez bien au serveur de la compétition.
              Installer l&apos;autorité après avoir comparé l&apos;empreinte, si. Si l&apos;autorité change (dossier des certificats
              effacé sur le serveur), il faudra la réinstaller sur les appareils.
            </AlertDescription>
          </Alert>
        </>
      )}
    </div>
  );
}
