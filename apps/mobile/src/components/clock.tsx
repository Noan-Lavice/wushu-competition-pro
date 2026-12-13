import type { MatchStateDto } from '@wcp/types';
import { Text, View } from 'react-native';
import { clockView, formatClock } from '../lib/format';
import { useServerNow } from '../state/realtime';
import { colors } from './ui';

/** Chronomètre officiel affiché d'après l'état du serveur et l'heure serveur estimée. */
export function ClockDisplay({ state, size = 'large' }: { state: MatchStateDto; size?: 'large' | 'huge' }) {
  const ticking = state.clock?.phase === 'RUNNING' || state.clock?.phase === 'REST';
  const now = useServerNow(ticking);
  const view = clockView(state.clock, now);
  const fontSize = size === 'huge' ? 88 : 56;
  if (!view) {
    return (
      <View style={{ alignItems: 'center' }} testID="match-clock">
        <Text style={{ color: colors.muted, fontSize, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
          {formatClock(state.match.roundDurationSec * 1000, false)}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>Combat non commencé</Text>
      </View>
    );
  }
  const phase = state.clock!.phase;
  const color = phase === 'RUNNING' ? colors.text : phase === 'PAUSED' ? colors.warning : phase === 'REST' ? '#38bdf8' : colors.muted;
  return (
    <View style={{ alignItems: 'center' }} testID="match-clock">
      <Text style={{ color, fontSize, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{formatClock(view.mainMs)}</Text>
      <Text style={{ color: colors.muted, fontSize: 15 }} testID="match-clock-label">
        {view.label}
      </Text>
      {state.clock?.recovered ? (
        <Text style={{ color: colors.warning, fontSize: 13, marginTop: 4 }}>Repris après redémarrage du serveur : vérifiez le temps</Text>
      ) : null}
    </View>
  );
}
