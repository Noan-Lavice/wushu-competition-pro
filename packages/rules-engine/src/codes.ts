import { z } from 'zod';

/** Code court saisi par l'organisateur (catégorie, type d'événement...). */
export const ruleCodeSchema = z
  .string()
  .trim()
  .min(1, { message: 'Code requis' })
  .max(40)
  .regex(/^[A-Za-z0-9._+-]+$/, { message: 'Code : lettres, chiffres, . _ + - (sans espace)' });
