import { useCallback, useInsertionEffect, useRef } from 'react';

/**
 * Returns a function with a stable identity that calls the most recently committed `callback`.
 *
 * Only for event callbacks. Functions that affect rendering must keep their own identity so that
 * a change invalidates memoized values. The returned function must not be called during render.
 */
export const useStableCallback = <T extends (...args: never[]) => unknown>(callback: T): T => {
  const callbackRef = useRef(callback);
  // Insertion effects run before all layout and passive effects, including those of descendants
  useInsertionEffect(() => {
    callbackRef.current = callback;
  }, [callback]);
  return useCallback((...args: never[]) => callbackRef.current(...args), []) as T;
};
