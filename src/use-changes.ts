import { useState } from 'react';
import { useAction } from '@/use-action';

/** What's needed to change one of the things a screen lists, such as an Ask. */
export type ChangeProps = {
  /** Whether any of them is being changed. */
  busy: boolean;
  /** Why the last change to this one failed. */
  error?: string;
  /** Runs something that takes its id. */
  onChange: (action: (id: string) => Promise<void>) => void;
};

/**
 * Changes one of the things a screen lists at a time, then looks them all up again. One for all of
 * them, so that closing an Ask clears another's message that there are too many.
 */
export function useChanges(reload: () => Promise<void>) {
  const { busy, error, run } = useAction();
  const [changedId, setChangedId] = useState<string>();

  return (id: string): ChangeProps => ({
    busy,
    error: changedId === id ? error : undefined,
    onChange(action) {
      setChangedId(id);
      run(async () => {
        try {
          await action(id);
        } finally {
          // Even after a failure, as it may mean things aren't as shown.
          await reload();
        }
      });
    },
  });
}
