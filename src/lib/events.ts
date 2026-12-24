import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";

/** The tab bar's centre "+" button: the focused screen opens its own create form. */
const listeners = new Set<() => void>();

export function requestCreateItem() {
  listeners.forEach((fn) => fn());
}

export function useCreateItemHandler(handler: () => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useFocusEffect(
    useCallback(() => {
      const fn = () => ref.current();
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    }, []),
  );
}
