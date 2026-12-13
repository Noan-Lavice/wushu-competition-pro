import type { Prisma } from '@wcp/database';
import type { DisplayConfig } from '@wcp/types';
import { displayConfigSchema } from '@wcp/validation';

/**
 * Réglages d'affichage par défaut d'un nouvel écran. Ce sont des choix de
 * présentation, modifiables écran par écran ; aucun ne relève du règlement.
 * Par prudence, les points des juges pendant un combat et les notes Taolu
 * avant validation ne sont pas montrés tant que l'organisateur ne l'a pas décidé.
 */
export const DEFAULT_DISPLAY_CONFIG: DisplayConfig = {
  showClubs: true,
  showCountry: false,
  showLiveSheets: false,
  showScoresBeforeValidation: false,
  showRanking: true,
  publishedOnly: false,
  generalPages: ['ARENAS', 'RESULTS', 'PODIUMS', 'MEDALS'],
  rotateSeconds: 20,
  theme: 'DARK',
};

/** Réglages enregistrés, complétés par les valeurs par défaut (valeurs invalides ignorées). */
export function readDisplayConfig(value: Prisma.JsonValue | null | undefined): DisplayConfig {
  const config: DisplayConfig = { ...DEFAULT_DISPLAY_CONFIG };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return config;
  const partial = displayConfigSchema.partial();
  for (const [key, raw] of Object.entries(value)) {
    const parsed = partial.safeParse({ [key]: raw });
    if (parsed.success && key in parsed.data) Object.assign(config, parsed.data);
  }
  return config;
}
