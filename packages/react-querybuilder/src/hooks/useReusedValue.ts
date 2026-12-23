import { useState } from 'react';

const createReuser = <T>(reuse: (prev: T, next: T) => T) => {
  let current: { value: T } | undefined;
  return (next: T): T => {
    current = { value: current ? reuse(current.value, next) : next };
    return current.value;
  };
};

/**
 * Returns the previous value, in whole or in part, when it is equivalent to the new one.
 *
 * `reuse` receives the previous and new values and must return something equivalent to the new
 * one, so it's safe for the "previous" value to have come from a render that was discarded. It
 * must also be static, since only the function from the first render is used.
 *
 * @group Hooks
 */
export const useReusedValue = <T>(value: T, reuse: (prev: T, next: T) => T): T => {
  const [reuser] = useState(() => createReuser(reuse));
  return reuser(value);
};
