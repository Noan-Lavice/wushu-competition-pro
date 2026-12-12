/**
 * Adresses des fiches. L'interface est un export statique : les fiches
 * utilisent un paramètre de requête (?id=) plutôt qu'un segment dynamique.
 */
export const competitionHref = (id: string, tab?: string) =>
  `/competitions/fiche/?id=${encodeURIComponent(id)}${tab ? `&onglet=${encodeURIComponent(tab)}` : ''}`;

export const ruleVersionHref = (id: string) => `/reglements/version/?id=${encodeURIComponent(id)}`;

export const matchSheetHref = (competitionId: string, matchId: string) =>
  `/combats/fiche/?competition=${encodeURIComponent(competitionId)}&id=${encodeURIComponent(matchId)}`;

/** Pupitre plein écran d'un officiel : suit le combat en cours sur son aire. */
export const judgePadHref = (competitionId: string, arenaId: string) =>
  `/pupitre/?competition=${encodeURIComponent(competitionId)}&aire=${encodeURIComponent(arenaId)}`;
