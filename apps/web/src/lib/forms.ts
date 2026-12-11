'use client';

import { type ChangeEvent, useCallback, useState } from 'react';
import { ApiError, firstErrorPerField } from './api';

/** Schéma compatible Zod (on ne dépend que de `safeParse`). */
export interface SafeParser<O> {
  safeParse(value: unknown):
    | { success: true; data: O }
    | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } };
}

/** État d'un formulaire : valeurs, erreurs par champ, validation par schéma. */
export function useForm<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
  }, []);

  /** Lie un champ texte ou une liste déroulante. */
  const bind = <K extends keyof T>(key: K) => ({
    id: `f-${String(key)}`,
    value: (values[key] ?? '') as string,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      set(key, event.target.value as T[K]),
  });

  /** Valide ; renvoie les données transformées, ou null en affichant les erreurs. */
  const validate = <O,>(schema: SafeParser<O>, value: unknown = values): O | null => {
    const result = schema.safeParse(value);
    if (result.success) {
      setErrors({});
      return result.data;
    }
    setErrors(firstErrorPerField(result.error.issues));
    return null;
  };

  /** Affiche sous les champs les erreurs de validation renvoyées par le serveur. */
  const handleServerError = (error: unknown) => {
    if (error instanceof ApiError && error.issues?.length) setErrors(error.fieldErrors);
  };

  const reset = (next: T = initial) => {
    setValues(next);
    setErrors({});
  };

  return { values, setValues, set, bind, errors, setErrors, validate, handleServerError, reset };
}

/** Erreur à afficher en bandeau (celles liées à un champ sont déjà sous le champ). */
export function generalError(error: unknown): unknown {
  if (error instanceof ApiError && error.issues?.length) return null;
  return error;
}
