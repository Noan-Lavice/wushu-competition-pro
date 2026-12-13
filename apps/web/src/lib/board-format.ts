/** Mise en forme du suivi des aires (phase 6), sans dépendance au navigateur. */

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
