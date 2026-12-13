import { checkTaoluEntry, type TaoluPanel } from '@wcp/rules-engine';
import type { OutboxEntry } from '@wcp/sync';
import type { JudgeScoreDto } from '@wcp/types';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { RequireSession } from '../src/components/require-session';
import { SyncBar } from '../src/components/sync-bar';
import { Badge, Banner, Body, Button, colors, ErrorText, Loading, Row, Screen, Subtitle } from '../src/components/ui';
import { errorMessage } from '../src/lib/api';
import { decimalsOf, formatScore, keypadInput, PERFORMANCE_STATUS_LABELS } from '../src/lib/format';
import { useAppState } from '../src/state/app-state';
import { useArenaCurrentPerformance, useLivePerformance, useMyArenas } from '../src/state/queries';

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', '←'];

interface ScoreBody {
  score?: string;
  components?: Record<string, string>;
  deductions?: string[];
}

const toBody = (text: string) => text.replace(',', '.');

function Keypad({ onKey, disabled }: { onKey: (key: string) => void; disabled: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} testID="keypad">
      {KEYS.map((key) => (
        <Pressable
          key={key}
          disabled={disabled}
          onPress={() => onKey(key)}
          accessibilityRole="button"
          accessibilityLabel={key === '←' ? 'Effacer le dernier chiffre' : key === ',' ? 'Virgule' : key}
          testID={`key-${key === '←' ? 'back' : key === ',' ? 'comma' : key}`}
          style={({ pressed }) => ({
            width: '31.5%',
            minHeight: 64,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.cardBorder,
            backgroundColor: pressed ? colors.cardBorder : colors.card,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: disabled ? 0.4 : 1,
          })}
        >
          <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800' }}>{key}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Saisie de la note selon le mode du groupe : note, composantes ou déductions. */
function EntryForm({ panel, enabled, onSubmit }: { panel: TaoluPanel; enabled: boolean; onSubmit: (body: ScoreBody, display: string) => Promise<void> }) {
  const [score, setScore] = useState('');
  const [components, setComponents] = useState<Record<string, string>>({});
  const [active, setActive] = useState(panel.components[0]?.code ?? '');
  const [deductions, setDeductions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const body: ScoreBody =
    panel.entry === 'SCORE'
      ? { score: toBody(score) }
      : panel.entry === 'COMPONENTS'
        ? { components: Object.fromEntries(Object.entries(components).map(([k, v]) => [k, toBody(v)])) }
        : { deductions };
  const check = checkTaoluEntry(panel, body);
  const empty = panel.entry === 'SCORE' ? score === '' : panel.entry === 'COMPONENTS' ? Object.keys(components).length === 0 : false;
  const decimals = decimalsOf(panel.step);

  const submit = async () => {
    if (!check.ok) return;
    setBusy(true);
    try {
      await onSubmit(body, formatScore(check.judgeScore, decimals));
      setScore('');
      setComponents({});
      setDeductions([]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      {panel.entry === 'SCORE' ? (
        <>
          <Text style={{ color: colors.text, fontSize: 56, fontWeight: '900', textAlign: 'center', fontVariant: ['tabular-nums'] }} testID="pad-score">
            {score || '—'}
          </Text>
          <Body muted style={{ textAlign: 'center' }}>
            Note de {formatScore(panel.minScore)} à {formatScore(panel.maxScore)}, par pas de {formatScore(panel.step)}
          </Body>
          <Keypad disabled={!enabled} onKey={(key) => setScore((s) => keypadInput(s, key))} />
        </>
      ) : null}

      {panel.entry === 'COMPONENTS' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {panel.components.map((c) => (
              <Pressable
                key={c.code}
                onPress={() => setActive(c.code)}
                testID={`pad-component-${c.code}`}
                style={{
                  flexGrow: 1,
                  minWidth: '45%',
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor: active === c.code ? colors.primary : colors.cardBorder,
                  padding: 10,
                  backgroundColor: colors.card,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '600' }}>{c.label}</Text>
                <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800' }}>{components[c.code] || '—'}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {formatScore(c.minScore)} à {formatScore(c.maxScore)}
                </Text>
              </Pressable>
            ))}
          </View>
          <Keypad
            disabled={!enabled || !active}
            onKey={(key) =>
              setComponents((all) => {
                const next = keypadInput(all[active] ?? '', key);
                const copy = { ...all };
                if (next === '') delete copy[active];
                else copy[active] = next;
                return copy;
              })
            }
          />
        </>
      ) : null}

      {panel.entry === 'DEDUCTIONS' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {panel.deductionTypes.map((t) => (
              <Pressable
                key={t.code}
                disabled={!enabled}
                onPress={() => {
                  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
                  setDeductions((d) => [...d, t.code]);
                }}
                testID={`pad-deduction-${t.code}`}
                style={({ pressed }) => ({
                  width: '31.5%',
                  minHeight: 76,
                  borderRadius: 12,
                  backgroundColor: colors.deduction,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 6,
                  opacity: !enabled ? 0.4 : pressed ? 0.75 : 1,
                })}
              >
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{t.code}</Text>
                <Text style={{ color: '#fff', fontSize: 11, textAlign: 'center' }}>
                  {t.label} · −{formatScore(t.value)}
                </Text>
              </Pressable>
            ))}
          </View>
          <Row>
            {deductions.length === 0 ? <Body muted>Aucune déduction relevée.</Body> : null}
            {deductions.map((code, i) => (
              <Button key={`${code}-${i}`} label={`${code} ✕`} variant="outline" onPress={() => setDeductions((d) => d.filter((_, j) => j !== i))} />
            ))}
          </Row>
        </>
      ) : null}

      <View style={{ gap: 8, borderRadius: 12, backgroundColor: colors.card, padding: 12 }}>
        {check.ok ? (
          <Body>
            Note à envoyer : <Text style={{ fontWeight: '800', fontSize: 22 }}>{formatScore(check.judgeScore, decimals)}</Text>
          </Body>
        ) : empty ? (
          <Body muted>Saisissez votre note.</Body>
        ) : (
          <Body style={{ color: colors.danger }}>{check.error}</Body>
        )}
        <Button label="Envoyer la note" large disabled={!enabled || !check.ok || empty} busy={busy} onPress={() => void submit()} testID="pad-submit" />
      </View>
    </View>
  );
}

function MyScoreStatus({ scores, pending, decimals }: { scores: JudgeScoreDto[]; pending: OutboxEntry[]; decimals: number }) {
  const active = scores.find((s) => s.status === 'SUBMITTED' || s.status === 'ACCEPTED');
  const rejected = [...scores].reverse().find((s) => s.status === 'REJECTED');
  if (pending.length) {
    return (
      <Banner tone="warning" testID="pad-pending">
        {`Note gardée sur l’appareil (${pending[pending.length - 1]!.summary}) : elle sera envoyée dès le retour du réseau.`}
      </Banner>
    );
  }
  if (active) {
    return (
      <Banner tone="success" testID="pad-my-score">
        {`Note reçue par le serveur : ${formatScore(active.score, decimals)}${active.status === 'ACCEPTED' ? ' (retenue)' : ''}`}
      </Banner>
    );
  }
  if (rejected) {
    return (
      <Banner tone="warning" testID="pad-rejected">
        {`Note ${formatScore(rejected.score, decimals)} renvoyée par le juge-arbitre${rejected.reviewReason ? ` : ${rejected.reviewReason}` : ''}. Saisissez une nouvelle note.`}
      </Banner>
    );
  }
  return null;
}

function PadForPerformance({ competitionId, performanceId }: { competitionId: string; performanceId: string }) {
  const { enqueue, outbox, outboxVersion, session, refreshCounts } = useAppState();
  const { data: state, error, isLoading, live } = useLivePerformance(competitionId, performanceId);
  const [local, setLocal] = useState<OutboxEntry[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!outbox || !session) return;
    let active = true;
    void outbox.history({ targetId: performanceId, userId: session.user.id }).then((list) => {
      if (active) setLocal(list);
    });
    return () => {
      active = false;
    };
  }, [outbox, outboxVersion, performanceId, session]);

  if (isLoading) return <Loading label="Chargement du passage…" />;
  if (!state) return <ErrorText error={error ?? new Error('Passage introuvable')} />;

  const p = state.performance;
  const seat = state.mySeat;
  const panel = seat ? state.rules?.panels.find((x) => x.code === seat.panelCode) : undefined;
  const open = p.status === 'IN_PROGRESS' || p.status === 'SCORING';
  const myScores = state.scores.filter((s) => seat && s.panelCode === seat.panelCode && s.seat === seat.seat);
  const pending = local.filter((e) => e.status === 'PENDING');
  const problems = local.filter((e) => (e.status === 'CONFLICT' || e.status === 'REJECTED') && !e.acknowledged);

  return (
    <View style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <Subtitle>{p.athlete.athleteName}</Subtitle>
          <Body muted>
            {p.categoryCode} · passage n° {p.order}
            {p.event ? ` · ${p.event}` : ''} · {PERFORMANCE_STATUS_LABELS[p.status]}
          </Body>
        </View>
        <Row>
          {seat ? <Badge label={`Juge ${seat.panelCode}${seat.seat}`} tone="neutral" testID="pad-seat" /> : null}
          <Badge label={live ? 'En direct' : 'Hors connexion'} tone={live ? 'success' : 'warning'} testID="pad-live" />
        </Row>
      </Row>
      {problems.length ? (
        <Banner tone="danger" title="Note non comptée" testID="pad-problems">
          <Body>{problems.map((x) => `• ${x.summary} : ${x.lastError ?? 'refusée'}`).join('\n')}</Body>
          <Button label="J’ai vu" variant="outline" onPress={() => void outbox?.acknowledge(problems.map((x) => x.clientEventId)).then(refreshCounts)} />
        </Banner>
      ) : null}
      {submitError ? <Banner tone="danger">{submitError}</Banner> : null}
      {!seat || !panel ? (
        <Banner tone="info">Vous n’occupez pas de siège de juge sur ce passage.</Banner>
      ) : (
        <>
          <MyScoreStatus scores={myScores} pending={pending} decimals={decimalsOf(panel.step)} />
          {!open ? (
            <Body muted style={{ textAlign: 'center' }}>
              {p.status === 'SCHEDULED' || p.status === 'CALLED' ? 'Saisie possible dès que le passage commence.' : 'La notation de ce passage est close.'}
            </Body>
          ) : null}
          <EntryForm
            key={`${performanceId}-${panel.code}`}
            panel={panel}
            enabled={open}
            onSubmit={async (body, display) => {
              setSubmitError(null);
              try {
                await enqueue({
                  event: { kind: 'taolu.score', competitionId, performanceId, payload: body },
                  summary: `Note ${display} · ${p.athlete.athleteName} (passage n° ${p.order})`,
                });
              } catch (e) {
                setSubmitError(errorMessage(e));
                throw e;
              }
            }}
          />
        </>
      )}
    </View>
  );
}

function TaoluPad() {
  useKeepAwake();
  const { competition, aire } = useLocalSearchParams<{ competition: string; aire: string }>();
  const current = useArenaCurrentPerformance(competition, aire);
  const arena = useMyArenas().data?.find((a) => a.arenaId === aire);
  // Le dernier passage noté reste affiché jusqu'à l'appel du suivant.
  const [held, setHeld] = useState<string | null>(null);
  const liveId = current.data?.currentPerformanceId ?? null;
  useEffect(() => {
    if (liveId) setHeld(liveId);
  }, [liveId]);
  const nextId = current.data?.nextPerformanceId ?? null;
  const holding = !liveId && held !== null && current.data?.nextPerformanceStatus !== 'CALLED';
  const performanceId = liveId ?? (holding ? held : nextId);

  return (
    <Screen testID="screen-taolu">
      <Subtitle>Notation Taolu · {arena?.arenaName ?? 'Aire'}</Subtitle>
      <SyncBar />
      {current.isLoading ? <Loading /> : null}
      {current.error && !current.data ? <ErrorText error={current.error} /> : null}
      {current.data && !performanceId ? <Body muted>Aucun passage à venir sur cette aire pour l’instant.</Body> : null}
      {holding && nextId && nextId !== held ? (
        <Button label="Passage suivant ›" variant="outline" onPress={() => setHeld(null)} testID="pad-next" />
      ) : null}
      {performanceId ? <PadForPerformance key={performanceId} competitionId={competition} performanceId={performanceId} /> : null}
    </Screen>
  );
}

export default function TaoluScreen() {
  return (
    <RequireSession>
      <TaoluPad />
    </RequireSession>
  );
}
