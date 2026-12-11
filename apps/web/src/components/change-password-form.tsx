'use client';

import { PASSWORD_MIN_LENGTH } from '@wcp/shared';
import { Button } from '@wcp/ui/button';
import { Input } from '@wcp/ui/input';
import { changePasswordSchema } from '@wcp/validation';
import { Loader2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ErrorAlert, Field } from '@/components/common';
import { api, ApiError, firstErrorPerField } from '@/lib/api';

export function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    const fieldErrors: Record<string, string> = parsed.success
      ? {}
      : firstErrorPerField(parsed.error.issues);
    if (newPassword !== confirm) fieldErrors.confirm = 'Les deux saisies ne correspondent pas';
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setPending(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      setCurrent('');
      setNew('');
      setConfirm('');
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.issues?.length) setErrors(e.fieldErrors);
      else setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Mot de passe actuel" htmlFor="currentPassword" error={errors.currentPassword}>
        <Input
          id="currentPassword"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </Field>
      <Field
        label="Nouveau mot de passe"
        htmlFor="newPassword"
        error={errors.newPassword}
        hint={`Au moins ${PASSWORD_MIN_LENGTH} caractères, avec au moins une lettre et un chiffre.`}
      >
        <Input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNew(e.target.value)}
        />
      </Field>
      <Field label="Confirmation" htmlFor="confirm" error={errors.confirm}>
        <Input
          id="confirm"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </Field>
      <ErrorAlert error={error} />
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Changer le mot de passe
      </Button>
    </form>
  );
}
