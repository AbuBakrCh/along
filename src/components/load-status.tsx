import { ErrorText, Note } from '@/components/text';

type LoadStatusProps = { loaded: { value: unknown; error?: string } };

/** Says that something from useLoaded or useFeed is still on its way, or why it couldn't be looked up. */
export function LoadStatus({ loaded: { value, error } }: LoadStatusProps) {
  if (error) return <ErrorText>{error}</ErrorText>;
  return value === undefined ? <Note>Loading…</Note> : null;
}
