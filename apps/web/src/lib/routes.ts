/**
 * Adresses des fiches. L'interface est un export statique : les fiches
 * utilisent un paramètre de requête (?id=) plutôt qu'un segment dynamique.
 */
export const competitionHref = (id: string, tab?: string) =>
  `/competitions/fiche/?id=${encodeURIComponent(id)}${tab ? `&onglet=${encodeURIComponent(tab)}` : ''}`;

export const ruleVersionHref = (id: string) => `/reglements/version/?id=${encodeURIComponent(id)}`;
