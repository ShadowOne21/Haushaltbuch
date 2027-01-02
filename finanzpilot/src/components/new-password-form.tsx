import { useState, type ReactNode } from 'react';

import { isLongEnough, MIN_PASSWORD_LENGTH } from '@/security/vault';

import { Button } from './button';
import { PasswordField } from './password-field';

type NewPasswordFormProps = {
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  onSubmit: (password: string) => void;
  /** Felder, die vor dem neuen Passwort stehen. */
  children?: ReactNode;
};

/** Fragt ein neues Master-Passwort zweimal ab und prüft es. */
export function NewPasswordForm({ submitLabel, busyLabel, busy, onSubmit, children }: NewPasswordFormProps) {
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const tooShort = !isLongEnough(password);
  const different = password !== repeated;

  function submit() {
    setSubmitted(true);
    if (!tooShort && !different) onSubmit(password);
  }

  return (
    <>
      {children}
      <PasswordField
        label="Neues Passwort"
        kind="new"
        value={password}
        onChangeText={setPassword}
        editable={!busy}
        hint={`Mindestens ${MIN_PASSWORD_LENGTH} Zeichen. Mehrere Wörter hintereinander sind gut zu merken und sicher.`}
        error={
          submitted && tooShort
            ? `Das Passwort braucht mindestens ${MIN_PASSWORD_LENGTH} Zeichen.`
            : undefined
        }
      />
      <PasswordField
        label="Passwort wiederholen"
        kind="new"
        value={repeated}
        onChangeText={setRepeated}
        editable={!busy}
        onSubmitEditing={submit}
        returnKeyType="done"
        error={
          submitted && !tooShort && different ? 'Die Passwörter stimmen nicht überein.' : undefined
        }
      />
      <Button label={busy ? busyLabel : submitLabel} disabled={busy} onPress={submit} />
    </>
  );
}
