import { clsx, objectKeys } from '@react-querybuilder/core';
import { defaultClassnamesRE } from '../defaults';
import type { ClassnamesRE } from '../types';

type MergeClassnamesREParams = (Partial<ClassnamesRE> | undefined)[];

const joinClassnamesByName = (name: keyof ClassnamesRE, args: MergeClassnamesREParams) => {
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
 * Merges a list of partial {@link ClassnamesRE} definitions into a single definition.
 */
export const mergeClassnamesRE = (...args: MergeClassnamesREParams): ClassnamesRE => {
  const result = {} as ClassnamesRE;
  for (const name of objectKeys(defaultClassnamesRE)) {
    result[name] = joinClassnamesByName(name, args);
  }
  return result;
};
