'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { ArenaOfficialDto, ArenaScheduleDto, BracketDto, MatchStateDto, MatchSummaryDto, MyArenaDto, SandaCategoryOverviewDto } from '@wcp/types';
import { useCallback } from 'react';
import { api } from './api';
import { competitionKey } from './queries';
import { useRealtimeEvent, useRealtimeRoom } from './realtime';

/** Requêtes et abonnements temps réel du module Sanda. */

export * from './sanda-format';

export const matchStateKey = (matchId: string) => ['matches', matchId, 'state'] as const;
const sandaKey = (competitionId: string) => [...competitionKey(competitionId), 'sanda'] as const;

// -----------------------------------------------------------------------------
// Requêtes
// -----------------------------------------------------------------------------

export function useSandaOverview(competitionId: string) {
  return useQuery({
    queryKey: [...sandaKey(competitionId), 'categories'],
    queryFn: () => api<SandaCategoryOverviewDto[]>(`/competitions/${competitionId}/sanda/categories`),
  });
}

export function useBracket(competitionId: string, bracketId: string | null) {
  return useQuery({
    queryKey: [...sandaKey(competitionId), 'brackets', bracketId ?? ''],
    queryFn: () => api<BracketDto>(`/competitions/${competitionId}/brackets/${bracketId}`),
    enabled: !!bracketId,
  });
}

export function useSchedule(competitionId: string) {
  return useQuery({
    queryKey: [...sandaKey(competitionId), 'schedule'],
    queryFn: () => api<ArenaScheduleDto[]>(`/competitions/${competitionId}/schedule`),
  });
}

export function useMatches(competitionId: string, query: { unscheduled?: boolean; categoryId?: string; arenaId?: string } = {}) {
  return useQuery({
    queryKey: [...sandaKey(competitionId), 'matches', query],
    queryFn: () =>
      api<MatchSummaryDto[]>(`/competitions/${competitionId}/matches`, {
        query: { unscheduled: query.unscheduled === undefined ? undefined : String(query.unscheduled), categoryId: query.categoryId, arenaId: query.arenaId },
      }),
  });
}

export function useArenaOfficials(competitionId: string, arenaId: string | null) {
  return useQuery({
    queryKey: [...sandaKey(competitionId), 'officials', arenaId ?? ''],
    queryFn: () => api<ArenaOfficialDto[]>(`/competitions/${competitionId}/arenas/${arenaId}/officials`),
    enabled: !!arenaId,
  });
}

export function useMyArenas() {
  return useQuery({
    queryKey: ['sanda', 'my-arenas'],
    queryFn: () => api<MyArenaDto[]>('/sanda/my-arenas'),
  });
}

/** Invalide tout ce qui concerne les combats d'une compétition. */
export function useInvalidateSanda(competitionId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: sandaKey(competitionId) }), [queryClient, competitionId]);
}

/**
 * Tableaux, programme et listes de combats de la compétition, tenus à jour en
 * temps réel (le serveur signale chaque changement).
 */
export function useLiveCompetition(competitionId: string) {
  const invalidate = useInvalidateSanda(competitionId);
  useRealtimeRoom(REALTIME_EVENTS.COMPETITION_JOIN, REALTIME_EVENTS.COMPETITION_LEAVE, { competitionId }, invalidate);
  useRealtimeEvent<{ competitionId: string }>(REALTIME_EVENTS.MATCHES_CHANGED, (payload) => {
    if (payload.competitionId === competitionId) void invalidate();
  });
}

/**
 * État complet d'un combat : chargé une fois, puis remplacé par chaque état
 * poussé par le serveur. Rechargé après une reconnexion.
 */
export function useLiveMatch(competitionId: string | null, matchId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: matchStateKey(matchId ?? ''),
    queryFn: () => api<MatchStateDto>(`/competitions/${competitionId}/matches/${matchId}/state`),
    enabled: !!competitionId && !!matchId,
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

/** Commandes d'un combat : la réponse est l'état à jour, gardé immédiatement. */
export function useMatchCommand(competitionId: string, matchId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (path: string, body: unknown): Promise<MatchStateDto> => {
      const state = await api<MatchStateDto>(`/competitions/${competitionId}/matches/${matchId}/${path}`, { method: 'POST', body });
      if (state && typeof state === 'object' && 'match' in state) queryClient.setQueryData(matchStateKey(matchId), state);
      return state;
    },
    [competitionId, matchId, queryClient],
  );
}

/** Identifiant d'événement créé sur l'appareil (renvoi sans doublon). */
export function newClientEventId(): string {
  const c: Crypto = globalThis.crypto;
  // randomUUID n'existe qu'en contexte sécurisé (HTTPS ou localhost) : sur le
  // réseau local en HTTP, on le fabrique avec getRandomValues (toujours présent).
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
