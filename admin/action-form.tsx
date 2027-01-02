import type { ReactNode } from 'react';
import { useAction } from '@/use-action';

type ActionFormProps = {
  /** What it does, which is also what its button says. */
  label: string;
  /** What will happen that isn't obvious, above all if it can't be undone. */
  warning?: string;
  /** Who gets to read the reason. */
  reasonHint?: string;
  hasNote?: boolean;
  /** Any other fields it needs. Their names are what `onDo` finds them by. */
  children?: ReactNode;
  onDo: (fields: FormData) => Promise<void>;
  /** Called once it's done or given up. */
  onClose: () => void;
};

/** Asks an admin why before doing something, as the server refuses without a reason. */
export function ActionForm({
  label,
  warning,
  reasonHint = 'Only admins see this.',
  hasNote = false,
  children,
  onDo,
  onClose,
}: ActionFormProps) {
  const { busy, error, run } = useAction();

  return (
    <form
      className="action"
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        run(async () => {
          await onDo(fields);
          onClose();
        });
      }}>
      {warning && <p className="warning">{warning}</p>}
      {children}
      <label>
        Reason
        <small>{reasonHint}</small>
        <textarea name="reason" required maxLength={500} rows={3} />
      </label>
      {hasNote && (
        <label>
          Private note (optional)
          <small>Only admins see this.</small>
          <textarea name="note" maxLength={1000} rows={2} />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <p className="actions">
        <button className="main" disabled={busy}>
          {label}
        </button>
        <button type="button" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </p>
    </form>
  );
}

/** What was typed in a field of an ActionForm. */
export const typed = (fields: FormData, name: string) => String(fields.get(name) ?? '');
