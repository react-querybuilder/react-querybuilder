import type { ValidationMap, ValidationResult } from '../types';

const resultsAreEqual = (a: boolean | ValidationResult, b: boolean | ValidationResult): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const { reasons: reasonsA, ...restA } = a;
  const { reasons: reasonsB, ...restB } = b;
  // Custom validators may add properties beyond `valid` and `reasons`
  return shallowEqual(restA, restB) && shallowEqual(reasonsA, reasonsB);
};

const shallowEqual = (
  a: object | undefined,
  b: object | undefined,
  valuesAreEqual: (a: never, b: never) => boolean = Object.is
): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      k => Object.hasOwn(b, k) && valuesAreEqual(a[k as keyof object], b[k as keyof object])
    )
  );
};

/**
 * Determines if two validation maps have the same keys and equivalent results. `reasons` arrays
 * are compared shallowly, so object reasons that are recreated by the validator are not equal.
 */
export const validationMapsAreEqual = (a: ValidationMap, b: ValidationMap): boolean =>
  shallowEqual(a, b, resultsAreEqual);
