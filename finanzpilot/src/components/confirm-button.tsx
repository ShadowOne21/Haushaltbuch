import { useState } from 'react';

import { Button } from './button';

type ConfirmButtonProps = { label: string; confirmLabel: string; disabled?: boolean; onConfirm: () => void };

/** Löscht erst beim zweiten Tippen. */
export function ConfirmButton({ label, confirmLabel, disabled, onConfirm }: ConfirmButtonProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Button
      label={confirming ? confirmLabel : label}
      variant={confirming ? 'danger' : 'ghost'}
      disabled={disabled}
      onPress={() => {
        if (confirming) onConfirm();
        setConfirming(!confirming);
      }}
    />
  );
}
