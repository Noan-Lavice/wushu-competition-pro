import { useQuery, useQueryClient } from '@tanstack/react-query';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { MatchStateDto, MyArenaDto, PerformanceStateDto, TaoluArenaCurrentDto } from '@wcp/types';
import { useCallback } from 'react';
import { FUNCTION_LABELS } from '../lib/format';
import { useAppState } from './app-state';
import { useRealtimeEvent, useRealtimeRoom } from './realtime';

export function useMyArenas() {
  const { api, session } = useAppState();
  return useQuery({
    queryKey: ['my-arenas', session?.user.id],
    queryFn: () => api<MyArenaDto[]>('/sanda/my-arenas'),
    enabled: !!session,
    refetchInterval: 30_000,
  });
}

export function functionsLabel(arena: MyArenaDto): string {
  return arena.functions
    .map((f) => `${FUNCTION_LABELS[f.function] ?? f.function}${f.seatNumber ? ` ${f.seatNumber}` : ''}${f.panelGroup ? ` (${f.panelGroup})` : ''}`)
    .join(', ');
}

/** Combat en cours (ou prochain) sur l'aire, suivi en temps réel. */
export function useArenaCurrentMatch(competitionId: string, arenaId: string) {
  const { api } = useAppState();
  const query = useQuery({
    queryKey: ['arenas', arenaId, 'current-match'],
    queryFn: () => api<{ matchId: string | null }>(`/competitions/${competitionId}/arenas/${arenaId}/current-match`),
    refetchInterval: 15_000,
  });
  const room = useRealtimeRoom(REALTIME_EVENTS.ARENA_JOIN, REALTIME_EVENTS.ARENA_LEAVE, { arenaId }, () => void query.refetch());
  useRealtimeEvent<{ arenaId: string }>(REALTIME_EVENTS.ARENA_CHANGED, (payload) => {
    if (payload.arenaId === arenaId) void query.refetch();
  });
  return { ...query, live: room.joined, liveError: room.error };
}

export const matchStateKey = (matchId: string) => ['matches', matchId, 'state'] as const;

/** État d'un combat : chargé, puis remplacé par chaque état poussé par le serveur. */
export function useLiveMatch(competitionId: string, matchId: string | null) {
  const { api } = useAppState();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: matchStateKey(matchId ?? ''),
    queryFn: () => api<MatchStateDto>(`/competitions/${competitionId}/matches/${matchId}/state`),
    enabled: !!matchId,
    staleTime: Infinity,
  });
  const room = useRealtimeRoom(REALTIME_EVENTS.MATCH_JOIN, REALTIME_EVENTS.MATCH_LEAVE, matchId ? { matchId } : null, () => {
    if (matchId) void queryClient.invalidateQueries({ queryKey: matchStateKey(matchId) });
  });
  useRealtimeEvent<MatchStateDto>(REALTIME_EVENTS.MATCH_STATE, (state) => {
    if (state.match.id === matchId) queryClient.setQueryData(matchStateKey(state.match.id), state);
  });
  return { ...query, live: room.joined, liveError: room.error };
}

/** Commandes d'un combat (en ligne uniquement) : la réponse est l'état à jour. */
export function useMatchCommand(competitionId: string, matchId: string) {
  const { api } = useAppState();
  const queryClient = useQueryClient();
  return useCallback(
    async (path: string, body: unknown = {}): Promise<MatchStateDto> => {
      const state = await api<MatchStateDto>(`/competitions/${competitionId}/matches/${matchId}/${path}`, { method: 'POST', body });
      if (state && typeof state === 'object' && 'match' in state) queryClient.setQueryData(matchStateKey(matchId), state);
      return state;
    },
    [api, competitionId, matchId, queryClient],
  );
}

/** Passage Taolu en cours (ou prochain) sur l'aire. */
export function useArenaCurrentPerformance(competitionId: string, arenaId: string) {
  const { api } = useAppState();
  const query = useQuery({
    queryKey: ['arenas', arenaId, 'current-performance'],
    queryFn: () => api<TaoluArenaCurrentDto>(`/competitions/${competitionId}/arenas/${arenaId}/current-performance`),
    refetchInterval: 15_000,
  });
  const room = useRealtimeRoom(REALTIME_EVENTS.ARENA_JOIN, REALTIME_EVENTS.ARENA_LEAVE, { arenaId }, () => void query.refetch());
  useRealtimeEvent<{ arenaId: string }>(REALTIME_EVENTS.ARENA_CHANGED, (payload) => {
    if (payload.arenaId === arenaId) void query.refetch();
  });
  return { ...query, live: room.joined, liveError: room.error };
}

export const performanceStateKey = (performanceId: string) => ['performances', performanceId, 'state'] as const;

/**
 * État d'un passage. Le serveur signale seulement « ce passage a changé » :
 * l'écran relit l'état avec ses propres droits (un juge ne voit pas les notes
 * des autres pendant la notation).
 */
export function useLivePerformance(competitionId: string, performanceId: string | null) {
  const { api } = useAppState();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: performanceStateKey(performanceId ?? ''),
    queryFn: () => api<PerformanceStateDto>(`/competitions/${competitionId}/taolu/performances/${performanceId}/state`),
    enabled: !!performanceId,
    staleTime: Infinity,
  });
  const refetch = () => {
    if (performanceId) void queryClient.invalidateQueries({ queryKey: performanceStateKey(performanceId) });
  };
  const room = useRealtimeRoom(REALTIME_EVENTS.PERFORMANCE_JOIN, REALTIME_EVENTS.PERFORMANCE_LEAVE, performanceId ? { performanceId } : null, refetch);
  useRealtimeEvent<{ performanceId: string }>(REALTIME_EVENTS.PERFORMANCE_CHANGED, (payload) => {
    if (payload.performanceId === performanceId) refetch();
  });
  return { ...query, live: room.joined, liveError: room.error };
}

/** Commandes d'un passage (en ligne uniquement). */
export function usePerformanceCommand(competitionId: string, performanceId: string) {
  const { api } = useAppState();
  const queryClient = useQueryClient();
  return useCallback(
    async (path: string, body: unknown = {}): Promise<PerformanceStateDto> => {
      const state = await api<PerformanceStateDto>(`/competitions/${competitionId}/taolu/performances/${performanceId}/${path}`, { method: 'POST', body });
      if (state && typeof state === 'object' && 'performance' in state) queryClient.setQueryData(performanceStateKey(performanceId), state);
      return state;
    },
    [api, competitionId, performanceId, queryClient],
  );
}
