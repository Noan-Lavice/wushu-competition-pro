import { clockRemainingMs } from '@wcp/rules-engine';
import type { Corner } from '@wcp/types';
import type { OutboxEntry } from '@wcp/sync';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { ClockDisplay } from '../src/components/clock';
import { RequireSession } from '../src/components/require-session';
import { SyncBar } from '../src/components/sync-bar';
import { Badge, Banner, Body, Button, colors, ErrorText, Loading, Row, Screen, Subtitle } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { athleteLabel, CORNER_LABELS, isInRound } from '../src/lib/format';
import { useAppState } from '../src/state/app-state';
import { useServerNow } from '../src/state/realtime';
import { useArenaCurrentMatch, useLiveMatch, useMatchCommand, useMyArenas } from '../src/state/queries';

type Mode = 'JUDGE' | 'REFEREE';

function tapFeedback() {
  if (Platform.OS === 'web') return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
}

/** Saisies de cet appareil pour ce combat (file locale), relues à chaque changement. */
function useLocalEntries(matchId: string) {
  const { outbox, outboxVersion, session } = useAppState();
  const [entries, setEntries] = useState<OutboxEntry[]>([]);
  useEffect(() => {
    if (!outbox || !session) return;
    let active = true;
    void outbox.history({ targetId: matchId, userId: session.user.id, limit: 500 }).then((list) => {
      if (active) setEntries(list);
    });
    return () => {
      active = false;
    };
  }, [outbox, outboxVersion, matchId, session]);
  return entries;
}

function Problems({ entries }: { entries: OutboxEntry[] }) {
  const { outbox, refreshCounts } = useAppState();
  const problems = entries.filter((e) => (e.status === 'CONFLICT' || e.status === 'REJECTED') && !e.acknowledged);
  if (!problems.length) return null;
  return (
    <Banner tone="danger" title={`${problems.length} saisie(s) non comptée(s)`} testID="pad-problems">
      {problems.slice(0, 4).map((p) => (
        <Text key={p.clientEventId} style={{ color: colors.text }}>
          • {p.summary} : {p.lastError ?? 'refusée'}
        </Text>
      ))}
      <Button
        label="J’ai vu"
        variant="outline"
        onPress={() => void outbox?.acknowledge(problems.map((p) => p.clientEventId)).then(refreshCounts)}
        testID="pad-problems-ack"
      />
    </Banner>
  );
}

function PadForMatch({ competitionId, matchId, arenaSeat, mode }: { competitionId: string; matchId: string; arenaSeat: number | null; mode: Mode }) {
  const { session, enqueue } = useAppState();
  const me = session!.user;
  const { data: state, error, isLoading, live } = useLiveMatch(competitionId, matchId);
  const command = useMatchCommand(competitionId, matchId);
  const entries = useLocalEntries(matchId);
  const ticking = state?.clock?.phase === 'RUNNING';
  const now = useServerNow(!!ticking, 250);
  const [tapError, setTapError] = useState<string | null>(null);

  if (isLoading) return <Loading label="Chargement du combat…" />;
  if (!state) return <ErrorText error={error ?? new Error('Combat introuvable')} />;

  const seat = state.officials?.judges.find((j) => j.userId === me.id)?.seat ?? (state.officials ? null : arenaSeat);
  const clock = state.clock;
  const round = clock?.round ?? 1;
  // Hors connexion, le temps affiché est estimé : à 0, le round est sans doute terminé sur le serveur.
  const timeUp = clock?.phase === 'RUNNING' && clockRemainingMs(clock, now) <= 0;
  const inRound = isInRound(state.match.status, clock) && !timeUp;
  const judgeMode = state.rules?.judging.mode === 'JUDGES';
  const types = state.eventTypes.filter((t) => t.enteredBy === mode);
  const pending = entries.filter((e) => e.status === 'PENDING');
  const pendingFor = (corner: Corner, type?: string) =>
    pending.filter((e) => e.event.kind === 'sanda.event' && e.event.payload.corner === corner && e.event.payload.roundNumber === round && (!type || e.event.payload.type === type)).length;
  const sheet = seat ? state.evaluation?.sheets.find((s) => s.seat === seat) : undefined;
  const roundScore = sheet?.rounds[round] ?? { RED: 0, BLUE: 0 };
  const myRecent = state.events.filter((e) => e.authorUserId === me.id && e.status === 'RECORDED').slice(-3).reverse();

  const tap = async (type: string, label: string, corner: Corner) => {
    tapFeedback();
    setTapError(null);
    try {
      await enqueue({
        event: { kind: 'sanda.event', competitionId, matchId, payload: { type, corner, roundNumber: round } },
        summary: `${label} — ${CORNER_LABELS[corner].toLowerCase()} · combat ${state.match.number}, round ${round}`,
      });
    } catch (e) {
      setTapError(errorMessage(e));
    }
  };

  const column = (corner: Corner) => (
    <View style={{ flex: 1, gap: 10, padding: 10, borderRadius: 16, backgroundColor: corner === 'RED' ? colors.redSoft : colors.blueSoft }}>
      <View style={{ alignItems: 'center' }}>
        <Text style={{ color: corner === 'RED' ? '#fca5a5' : '#93c5fd', fontWeight: '800', fontSize: 14 }}>{CORNER_LABELS[corner].toUpperCase()}</Text>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17 }} numberOfLines={1}>
          {athleteLabel(state.match, corner)}
        </Text>
        {mode === 'JUDGE' ? (
          <>
            <Text style={{ color: colors.text, fontSize: 44, fontWeight: '900', fontVariant: ['tabular-nums'] }} testID={`pad-score-${corner.toLowerCase()}`}>
              {roundScore[corner]}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              ma feuille · round {round}
              {pendingFor(corner) ? ` · +${pendingFor(corner)} en attente` : ''}
            </Text>
          </>
        ) : null}
      </View>
      {types.map((t) => {
        const count = state.evaluation?.eventCounts[t.code]?.[corner] ?? 0;
        const waiting = pendingFor(corner, t.code);
        return (
          <Pressable
            key={t.code}
            disabled={!inRound}
            onPress={() => void tap(t.code, t.label, corner)}
            accessibilityRole="button"
            accessibilityLabel={`${t.label} ${CORNER_LABELS[corner]}`}
            testID={`pad-${t.code}-${corner}`}
            style={({ pressed }) => ({
              minHeight: 84,
              flexGrow: 1,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: corner === 'RED' ? colors.red : colors.blue,
              opacity: !inRound ? 0.4 : pressed ? 0.75 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>{t.label}</Text>
            <Text style={{ color: '#fff', opacity: 0.85, fontSize: 14 }}>
              {t.kind === 'SCORE' ? `+${t.points}` : t.beneficiary === 'OPPONENT' ? `+${t.points} à l’adversaire` : `${t.points}`}
              {mode === 'REFEREE' ? ` · ${count}${waiting ? ` (+${waiting})` : ''}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Body>
          Combat {state.match.number} · {state.match.categoryCode} {state.match.roundLabel ? `· ${state.match.roundLabel}` : ''}
        </Body>
        <Row>
          {mode === 'JUDGE' && seat ? <Badge label={`Juge ${seat}`} tone="neutral" testID="pad-seat" /> : null}
          <Badge label={live ? 'En direct' : 'Hors connexion'} tone={live ? 'success' : 'warning'} testID="pad-live" />
        </Row>
      </Row>
      <ClockDisplay state={state} size="huge" />
      {!live ? (
        <Banner tone="warning" testID="pad-offline">
          Hors connexion : le chronomètre affiché est une estimation. Vos saisies sont gardées sur l’appareil et partiront au retour
          du réseau ; une saisie arrivée après la fin de son round ne sera pas comptée.
        </Banner>
      ) : null}
      <Problems entries={entries} />
      {tapError ? <Banner tone="danger">{tapError}</Banner> : null}

      {mode === 'JUDGE' && !judgeMode ? (
        <Banner tone="info">Ce règlement utilise une feuille unique tenue par la table : les juges de côté ne saisissent pas.</Banner>
      ) : mode === 'JUDGE' && seat === null ? (
        <Banner tone="info">Vous n’occupez pas de siège de juge sur ce combat.</Banner>
      ) : types.length === 0 ? (
        <Banner tone="info">Aucune saisie prévue pour cette fonction par le règlement.</Banner>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {column('RED')}
            {column('BLUE')}
          </View>
          {!inRound ? (
            <Body muted style={{ textAlign: 'center' }}>
              {timeUp ? 'Fin du round : en attente du serveur.' : 'Saisie possible pendant un round.'}
            </Body>
          ) : null}
        </>
      )}

      {myRecent.length && live ? (
        <View style={{ gap: 6 }}>
          <Body muted>Dernières saisies reçues par le serveur (appui pour annuler) :</Body>
          <Row>
            {myRecent.map((e) => (
              <Button
                key={e.id}
                variant="outline"
                label={`Annuler ${e.typeLabel} ${e.corner === 'RED' ? 'rouge' : 'bleu'}`}
                onPress={() => {
                  void command(`events/${e.id}/review`, { status: 'CANCELLED' }).catch((err: unknown) => setTapError(errorMessage(err)));
                }}
              />
            ))}
          </Row>
        </View>
      ) : null}
    </View>
  );
}

function Pad() {
  useKeepAwake();
  const { competition, aire, mode } = useLocalSearchParams<{ competition: string; aire: string; mode?: string }>();
  const router = useRouter();
  const padMode: Mode = mode === 'REFEREE' ? 'REFEREE' : 'JUDGE';
  const current = useArenaCurrentMatch(competition, aire);
  const arenas = useMyArenas();
  const arena = arenas.data?.find((a) => a.arenaId === aire);
  const arenaSeat = arena?.functions.find((f) => f.function === 'SANDA_JUDGE')?.seatNumber ?? null;
  const matchId = current.data?.matchId ?? null;

  return (
    <Screen testID="screen-sanda">
      <Subtitle>{padMode === 'JUDGE' ? 'Pupitre de juge' : 'Saisies de l’arbitre et de la table'} · {arena?.arenaName ?? 'Aire'}</Subtitle>
      <SyncBar />
      {current.isLoading ? <Loading /> : null}
      {current.error && !current.data ? <ErrorText error={current.error} /> : null}
      {current.data && !matchId ? (
        <View style={{ gap: 10, alignItems: 'center', paddingVertical: 24 }}>
          <Body muted>Aucun combat à venir sur cette aire pour l’instant.</Body>
          <Button label="Retour" variant="outline" onPress={() => router.back()} />
        </View>
      ) : null}
      {matchId ? <PadForMatch key={matchId} competitionId={competition} matchId={matchId} arenaSeat={arenaSeat} mode={padMode} /> : null}
    </Screen>
  );
}

export default function SandaScreen() {
  return (
    <RequireSession>
      <Pad />
    </RequireSession>
  );
}

