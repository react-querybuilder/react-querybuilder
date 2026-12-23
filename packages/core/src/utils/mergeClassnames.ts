import { defaultControlClassnames } from '../defaults';
import type { Classnames } from '../types';
import { clsx } from './clsx';
import { objectKeys } from './objectUtils';

type MergeClassnamesParams = (Partial<Classnames> | undefined)[];

const joinClassnamesByName = (name: keyof Classnames, args: MergeClassnamesParams) => {
  let result = '';
  for (let i = 0; i < args.length; i++) {
    const v = args[i]?.[name];
    if (!v) continue;
    // clsx only needed for array/object values; plain strings (common case) pass through
    const s = typeof v === 'string' ? v : clsx(v);
    if (s) result = result ? `${result} ${s}` : s;
  }
  return result;
};

/**
 * Merges a list of partial {@link Classnames} definitions into a single definition.
 */
export const mergeClassnames = (...args: MergeClassnamesParams): Classnames => {
  const result = {} as Classnames;
  for (const name of objectKeys(defaultControlClassnames)) {
    result[name] = joinClassnamesByName(name, args);
  }
  return result;
};
