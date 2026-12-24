import { useCallback, useEffect, useRef, useState } from "react";
import type { ListPage } from "./api";

interface Options<T> {
  fetchPage: (offset: number, limit: number) => Promise<ListPage<T>>;
  /** The server's order, so rows added or edited locally land where it would put them. */
  compare: (a: T, b: T) => number;
  pageSize?: number;
  enabled?: boolean;
  onError?: (error: unknown) => void;
}

export interface ListSnapshot<T> {
  items: T[];
  total: number;
}

/** A server-paginated list: first page on mount, more via `loadMore` (called near the scroll end). */
export function useServerList<T extends { id: string }>({
  fetchPage,
  compare,
  pageSize = 20,
  enabled = true,
  onError,
}: Options<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const itemsRef = useRef<T[]>([]);
  const totalRef = useRef(0);
  const inFlight = useRef(false);
  const generation = useRef(0);
  const fetchRef = useRef(fetchPage);
  const errorRef = useRef(onError);
  const compareRef = useRef(compare);
  fetchRef.current = fetchPage;
  errorRef.current = onError;
  compareRef.current = compare;

  const commit = useCallback((next: T[], nextTotal: number) => {
    itemsRef.current = next;
    totalRef.current = nextTotal;
    setItems(next);
    setTotal(nextTotal);
  }, []);

  const reload = useCallback(async () => {
    const gen = ++generation.current;
    inFlight.current = true;
    try {
      const page = await fetchRef.current(0, pageSize);
      if (gen === generation.current) commit(page.items, page.total);
    } catch (error) {
      if (gen === generation.current) errorRef.current?.(error);
    } finally {
      if (gen === generation.current) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, [commit, pageSize]);

  const loadMore = useCallback(async () => {
    if (inFlight.current || itemsRef.current.length >= totalRef.current) return;
    inFlight.current = true;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await fetchRef.current(itemsRef.current.length, pageSize);
      if (gen !== generation.current) return;
      const known = new Set(itemsRef.current.map((i) => i.id));
      commit([...itemsRef.current, ...page.items.filter((i) => !known.has(i.id))], page.total);
    } catch (error) {
      if (gen === generation.current) errorRef.current?.(error);
    } finally {
      if (gen === generation.current) {
        inFlight.current = false;
        setLoadingMore(false);
      }
    }
  }, [commit, pageSize]);

  // A list that starts disabled (e.g. a collapsed section) shows its loading state
  // the first time it is opened; later reloads keep the rows on screen.
  const everLoaded = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    if (!everLoaded.current) setLoading(true);
    everLoaded.current = true;
    void reload();
  }, [enabled, reload]);

  const insert = useCallback(
    (item: T) => {
      const rest = itemsRef.current.filter((i) => i.id !== item.id);
      const existed = rest.length !== itemsRef.current.length;
      commit([...rest, item].sort(compareRef.current), totalRef.current + (existed ? 0 : 1));
    },
    [commit],
  );

  const update = useCallback(
    (item: T) => {
      commit(
        itemsRef.current.map((i) => (i.id === item.id ? item : i)).sort(compareRef.current),
        totalRef.current,
      );
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => {
      const next = itemsRef.current.filter((i) => i.id !== id);
      if (next.length !== itemsRef.current.length) commit(next, Math.max(0, totalRef.current - 1));
    },
    [commit],
  );

  const snapshot = useCallback((): ListSnapshot<T> => ({ items: itemsRef.current, total: totalRef.current }), []);
  const restore = useCallback((s: ListSnapshot<T>) => commit(s.items, s.total), [commit]);

  return {
    items,
    total,
    loading,
    loadingMore,
    hasMore: items.length < total,
    reload,
    loadMore,
    insert,
    update,
    remove,
    snapshot,
    restore,
  };
}

export type ServerList<T extends { id: string }> = ReturnType<typeof useServerList<T>>;

/** ScrollView onScroll helper: calls `onEnd` when within 400px of the bottom. */
export function nearEnd(e: { nativeEvent: { layoutMeasurement: { height: number }; contentOffset: { y: number }; contentSize: { height: number } } }) {
  const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
  return layoutMeasurement.height + contentOffset.y >= contentSize.height - 400;
}
