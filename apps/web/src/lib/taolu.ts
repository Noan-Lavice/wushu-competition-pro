'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { REALTIME_EVENTS } from '@wcp/shared';
import type {
  CategoryRankingDto,
  CompetitionRankingsDto,
  PerformanceStateDto,
  PerformanceSummaryDto,
  TaoluArenaScheduleDto,
  TaoluCategoryDto,
  TaoluCategoryOverviewDto,
  TaoluRulesDto,
} from '@wcp/types';
import { useCallback } from 'react';
import { api } from './api';
import { competitionKey } from './queries';
import { useRealtimeEvent, useRealtimeRoom } from './realtime';

/** Requêtes et abonnements temps réel du module Taolu et des classements. */

export * from './taolu-format';

export const performanceStateKey = (performanceId: string) => ['performances', performanceId, 'state'] as const;
const taoluKey = (competitionId: string) => [...competitionKey(competitionId), 'taolu'] as const;
const rankingsKey = (competitionId: string) => [...competitionKey(competitionId), 'rankings'] as const;

export function useTaoluRules(competitionId: string, enabled = true) {
  return useQuery({
    queryKey: [...taoluKey(competitionId), 'rules'],
    queryFn: () => api<TaoluRulesDto>(`/competitions/${competitionId}/taolu/rules`),
    enabled,
  });
}

export function useTaoluOverview(competitionId: string) {
  return useQuery({
    queryKey: [...taoluKey(competitionId), 'categories'],
    queryFn: () => api<TaoluCategoryOverviewDto[]>(`/competitions/${competitionId}/taolu/categories`),
  });
}

export function useTaoluCategory(competitionId: string, categoryId: string | null) {
  return useQuery({
    queryKey: [...taoluKey(competitionId), 'categories', categoryId ?? ''],
    queryFn: () => api<TaoluCategoryDto>(`/competitions/${competitionId}/taolu/categories/${categoryId}`),
    enabled: !!categoryId,
  });
}

export function useTaoluSchedule(competitionId: string) {
  return useQuery({
    queryKey: [...taoluKey(competitionId), 'schedule'],
    queryFn: () => api<TaoluArenaScheduleDto[]>(`/competitions/${competitionId}/taolu/schedule`),
  });
}

export function useTaoluPerformances(competitionId: string, query: { unscheduled?: boolean; categoryId?: string; arenaId?: string } = {}) {
  return useQuery({
    queryKey: [...taoluKey(competitionId), 'performances', query],
    queryFn: () =>
      api<PerformanceSummaryDto[]>(`/competitions/${competitionId}/taolu/performances`, {
        query: { unscheduled: query.unscheduled === undefined ? undefined : String(query.unscheduled), categoryId: query.categoryId, arenaId: query.arenaId },
      }),
  });
}

export function useCategoryRanking(competitionId: string, categoryId: string | null) {
  return useQuery({
    queryKey: [...rankingsKey(competitionId), 'category', categoryId ?? ''],
    queryFn: () => api<CategoryRankingDto>(`/competitions/${competitionId}/categories/${categoryId}/ranking`),
    enabled: !!categoryId,
  });
}

export function useCompetitionRankings(competitionId: string | null, filter: { discipline?: string; sex?: string } = {}) {
  return useQuery({
    queryKey: [...rankingsKey(competitionId ?? ''), 'overall', filter],
    queryFn: () => api<CompetitionRankingsDto>(`/competitions/${competitionId}/rankings`, { query: { discipline: filter.discipline, sex: filter.sex } }),
    enabled: !!competitionId,
  });
}

/** Invalide tout ce qui concerne les passages et classements d'une compétition. */
export function useInvalidateTaolu(competitionId: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: taoluKey(competitionId) }),
      queryClient.invalidateQueries({ queryKey: rankingsKey(competitionId) }),
    ]);
  }, [queryClient, competitionId]);
}

/** Ordre de passage, programme et classements tenus à jour en temps réel. */
export function useLiveTaoluCompetition(competitionId: string) {
  const invalidate = useInvalidateTaolu(competitionId);
  useRealtimeRoom(REALTIME_EVENTS.COMPETITION_JOIN, REALTIME_EVENTS.COMPETITION_LEAVE, { competitionId }, () => void invalidate());
  useRealtimeEvent<{ competitionId: string }>(REALTIME_EVENTS.PERFORMANCES_CHANGED, (payload) => {
    if (payload.competitionId === competitionId) void invalidate();
  });
  useRealtimeEvent<{ competitionId: string }>(REALTIME_EVENTS.MATCHES_CHANGED, (payload) => {
    if (payload.competitionId === competitionId) void invalidate();
  });
}

/**
 * État d'un passage. Le serveur ne diffuse pas les notes (seulement « ce
 * passage a changé ») : chaque écran relit l'état avec ses propres droits, ce
 * qui garde les notes des autres juges cachées à un juge pendant la notation.
 */
export function useLivePerformance(competitionId: string | null, performanceId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: performanceStateKey(performanceId ?? ''),
    queryFn: () => api<PerformanceStateDto>(`/competitions/${competitionId}/taolu/performances/${performanceId}/state`),
    enabled: !!competitionId && !!performanceId,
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

/** Commandes d'un passage : la réponse est l'état à jour, gardé immédiatement. */
export function usePerformanceCommand(competitionId: string, performanceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (path: string, body: unknown = {}): Promise<PerformanceStateDto> => {
      const state = await api<PerformanceStateDto>(`/competitions/${competitionId}/taolu/performances/${performanceId}/${path}`, { method: 'POST', body });
      if (state && typeof state === 'object' && 'performance' in state) queryClient.setQueryData(performanceStateKey(performanceId), state);
      return state;
    },
    [competitionId, performanceId, queryClient],
  );
}
