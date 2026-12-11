'use client';

import { useQuery } from '@tanstack/react-query';
import type {
  AgeCategoryDto,
  ArenaDto,
  CategoryDto,
  CompetitionDto,
  Discipline,
  FederationDto,
  RuleSetDto,
  WeightCategoryDto,
} from '@wcp/types';
import { api } from './api';

/** Clés et requêtes partagées des écrans de la phase 2. */

export const competitionKey = (id: string) => ['competitions', id] as const;

export function useCompetition(id: string | null) {
  return useQuery({
    queryKey: competitionKey(id ?? ''),
    queryFn: () => api<CompetitionDto>(`/competitions/${id}`),
    enabled: !!id,
  });
}

export function useFederations(enabled = true) {
  return useQuery({
    queryKey: ['federations'],
    queryFn: () => api<FederationDto[]>('/federations'),
    enabled,
    staleTime: 60_000,
  });
}

export function useRuleSets(enabled = true) {
  return useQuery({
    queryKey: ['rule-sets'],
    queryFn: () => api<RuleSetDto[]>('/rule-sets'),
    enabled,
  });
}

export function useArenas(competitionId: string) {
  return useQuery({
    queryKey: [...competitionKey(competitionId), 'arenas'],
    queryFn: () => api<ArenaDto[]>(`/competitions/${competitionId}/arenas`),
  });
}

export function useAgeCategories(competitionId: string) {
  return useQuery({
    queryKey: [...competitionKey(competitionId), 'age-categories'],
    queryFn: () => api<AgeCategoryDto[]>(`/competitions/${competitionId}/age-categories`),
  });
}

export function useWeightCategories(competitionId: string) {
  return useQuery({
    queryKey: [...competitionKey(competitionId), 'weight-categories'],
    queryFn: () => api<WeightCategoryDto[]>(`/competitions/${competitionId}/weight-categories`),
  });
}

export function useCategories(competitionId: string, discipline?: Discipline) {
  return useQuery({
    queryKey: [...competitionKey(competitionId), 'categories', discipline ?? 'ALL'],
    queryFn: () => api<CategoryDto[]>(`/competitions/${competitionId}/categories`, { query: { discipline } }),
  });
}
