'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { REALTIME_EVENTS } from '@wcp/shared';
import type { ArenasOverviewDto, DisplayConfig, DisplayDto, DisplayGeneralPage, DisplayMode, PlanningSettingsDto } from '@wcp/types';
import { useEffect, useRef } from 'react';
import { api } from './api';
import { competitionKey } from './queries';
import { useRealtimeEvent, useRealtimeRoom } from './realtime';

/** Requêtes et libellés de la phase 6 : suivi des aires et écrans publics. */

export const overviewKey = (competitionId: string) => [...competitionKey(competitionId), 'arenas-overview'] as const;
export const displaysKey = (competitionId: string) => [...competitionKey(competitionId), 'displays'] as const;
export const planningKey = (competitionId: string) => [...competitionKey(competitionId), 'planning'] as const;

export function useArenasOverview(competitionId: string | null) {
  return useQuery({
    queryKey: overviewKey(competitionId ?? ''),
    queryFn: () => api<ArenasOverviewDto>(`/competitions/${competitionId}/arenas-overview`),
    enabled: !!competitionId,
    // Les retards évoluent avec l'heure, même sans événement.
    refetchInterval: 30_000,
  });
}

export function usePlanning(competitionId: string | null) {
  return useQuery({
    queryKey: planningKey(competitionId ?? ''),
    queryFn: () => api<PlanningSettingsDto | null>(`/competitions/${competitionId}/planning`),
    enabled: !!competitionId,
  });
}

export function useDisplays(competitionId: string | null) {
  return useQuery({
    queryKey: displaysKey(competitionId ?? ''),
    queryFn: () => api<DisplayDto[]>(`/competitions/${competitionId}/displays`),
    enabled: !!competitionId,
    // Écrans connectés et dernière lecture.
    refetchInterval: 15_000,
  });
}

/**
 * Tableau de suivi en direct : relit la vue d'ensemble quand un combat, un
 * passage ou une aire change (au plus une fois par seconde).
 */
export function useLiveBoard(competitionId: string | null) {
  const queryClient = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = () => {
    if (!competitionId || timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      void queryClient.invalidateQueries({ queryKey: overviewKey(competitionId) });
    }, 1000);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const room = useRealtimeRoom(REALTIME_EVENTS.COMPETITION_JOIN, REALTIME_EVENTS.COMPETITION_LEAVE, competitionId ? { competitionId } : null, refresh);
  const onChange = (payload: { competitionId: string }) => {
    if (payload.competitionId === competitionId) refresh();
  };
  useRealtimeEvent(REALTIME_EVENTS.ARENAS_CHANGED, onChange);
  useRealtimeEvent(REALTIME_EVENTS.MATCHES_CHANGED, onChange);
  useRealtimeEvent(REALTIME_EVENTS.PERFORMANCES_CHANGED, onChange);
  return room;
}

export const DISPLAY_MODE_LABELS: Record<DisplayMode, string> = {
  SANDA: 'Aire Sanda',
  TAOLU: 'Aire Taolu',
  GENERAL: 'Écran général',
};

export const DISPLAY_PAGE_LABELS: Record<DisplayGeneralPage, string> = {
  ARENAS: 'Aires : en cours et à suivre',
  RESULTS: 'Derniers résultats',
  PODIUMS: 'Podiums publiés',
  MEDALS: 'Tableau des médailles',
};

/** Réglages d'affichage proposés, avec leur explication. */
export const DISPLAY_OPTIONS: { key: keyof Pick<DisplayConfig, 'showClubs' | 'showCountry' | 'showLiveSheets' | 'showScoresBeforeValidation' | 'showRanking' | 'publishedOnly'>; label: string; modes: DisplayMode[] }[] = [
  { key: 'showClubs', label: 'Afficher les clubs', modes: ['SANDA', 'TAOLU', 'GENERAL'] },
  { key: 'showCountry', label: 'Afficher le pays (code à 3 lettres)', modes: ['SANDA', 'TAOLU'] },
  { key: 'showLiveSheets', label: 'Sanda : afficher les points de chaque juge pendant le combat', modes: ['SANDA'] },
  { key: 'showScoresBeforeValidation', label: 'Taolu : afficher les notes dès le calcul, avant la validation', modes: ['TAOLU'] },
  { key: 'showRanking', label: 'Taolu : afficher le classement de la catégorie', modes: ['TAOLU'] },
  { key: 'publishedOnly', label: 'N’afficher que les résultats publiés (sinon : dès leur validation)', modes: ['SANDA', 'TAOLU', 'GENERAL'] },
];

const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** « 14:05 », ou « — » sans heure. */
export function formatTime(value: string | null | undefined): string {
  return value ? time.format(new Date(value)) : '—';
}

/** Écart avec l'horaire prévu : « +12 min », « à l'heure », « 3 min d'avance ». */
export function delayLabel(delayMin: number | null): string {
  if (delayMin === null) return 'horaires non calculés';
  if (delayMin === 0) return 'à l’heure';
  if (delayMin > 0) return `${delayMin} min de retard`;
  return `${-delayMin} min d’avance`;
}

/** Valeur d'un champ `datetime-local` (heure locale de l'appareil) pour une date ISO. */
export function toLocalInput(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Date ISO (avec fuseau) pour la valeur d'un champ `datetime-local` ; null si vide ou invalide. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Durée saisie en minutes et secondes → secondes. */
export function secondsFrom(minutes: string, seconds: string): number {
  return Math.round((Number(minutes || 0) * 60 + Number(seconds || 0)) || 0);
}
