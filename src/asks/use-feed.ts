import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getFeedPart, type FeedAsk, type FeedFilters } from '@/server/operations';
import { useAction } from '@/use-action';

type Loaded = { asks: FeedAsk[]; hasMore: boolean };

/**
 * The Feed, as far as the person has loaded it. Like useLoaded, it's looked up
 * again each time the screen or the app is returned to, and keeps their place.
 */
export function useFeed() {
  const focused = useIsFocused();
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

  useEffect(() => {
    if (!focused) return;
    load(loadedCount.current);
    const returns = AppState.addEventListener('change', (state) => {
      if (state === 'active') load(loadedCount.current);
    });
    return () => returns.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when returned to, or filtered
  }, [focused, filters]);

  return {
    value,
    error: loading.error,
    filters,
    filter(changed: FeedFilters) {
      loadedCount.current = 0;
      setValue(undefined);
      setFilters(changed);
    },
    reload: () => load(0),
    more: {
      busy: loadingMore.busy,
      error: loadingMore.error,
      load: () => loadingMore.run(async () => value && show(() => withNextPart(value))),
    },
  };
}
