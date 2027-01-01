import { useEffect, useRef, useState } from 'react';
import { getFeedPart, type FeedAsk, type FeedFilters } from '@/server/operations';
import { useAction } from '@/use-action';
import { useOnReturn } from '@/use-on-return';

type Loaded = { asks: FeedAsk[]; hasMore: boolean };

const oneHour = 60 * 60 * 1000;

/**
 * The Feed, as far as the person has loaded it. Like useLoaded, it's looked up
 * again each time the screen or the app is returned to, and keeps their place. Also
 * on the hour, as today's group changes at 5 pm and midnight in Lahore.
 */
export function useFeed() {
  const now = useMinute();
  const hour = Math.floor(now / oneHour);
  const [filters, setFilters] = useState<FeedFilters>({});
  const [value, setValue] = useState<Loaded>();
  const loading = useAction();
  const loadingMore = useAction();
  const loadedCount = useRef(0);
  const lastLoad = useRef(0);

  /** Shows what was looked up, unless something else has been asked for since. */
  async function show(lookUp: () => Promise<Loaded>) {
    const thisLoad = ++lastLoad.current;
    try {
      const loaded = await lookUp();
      if (thisLoad !== lastLoad.current) return;
      loadedCount.current = loaded.asks.length;
      setValue(loaded);
    } catch (cause) {
      if (thisLoad === lastLoad.current) throw cause;
    }
  }

  /** Looks the Feed up from the top, until it has at least this many Asks. */
  const load = (count: number) =>
    loading.run(() =>
      show(async () => {
        let loaded = await getFeedPart(filters);
        while (loaded.hasMore && loaded.asks.length < count) loaded = await withNextPart(loaded);
        return loaded;
      }),
    );

  async function withNextPart({ asks }: Loaded): Promise<Loaded> {
    const next = await getFeedPart(filters, asks.at(-1));
    return { asks: [...asks, ...next.asks], hasMore: next.hasMore };
  }

  const about = (chosen: FeedFilters) => `${hour} ${JSON.stringify(chosen)}`;
  useOnReturn(() => load(loadedCount.current), about(filters));

  return {
    // The server leaves out Asks that have started; this is for any that start while it's open.
    value: value && {
      ...value,
      asks: value.asks.filter((ask) => ask.kind === 'Ongoing' || Date.parse(ask.starts_at) > now),
    },
    error: loading.error,
    filters,
    filter(changed: FeedFilters) {
      // Nothing would look the Feed up again.
      if (about(changed) === about(filters)) return;
      // So that nothing still on its way for the old filters is shown.
      lastLoad.current++;
      loadedCount.current = 0;
      setValue(undefined);
      setFilters(changed);
    },
    reload: () => load(0),
    more: {
      busy: loadingMore.busy || loading.busy,
      error: loadingMore.error,
      load: () => loadingMore.run(async () => value && show(() => withNextPart(value))),
    },
  };
}

/** The time, kept right to within a minute. */
function useMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
