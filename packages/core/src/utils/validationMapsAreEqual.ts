import type { ValidationMap, ValidationResult } from '../types';

const resultsAreEqual = (a: boolean | ValidationResult, b: boolean | ValidationResult): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const { reasons: reasonsA, ...restA } = a;
  const { reasons: reasonsB, ...restB } = b;
  return (
    // Not covered by `rest*` if `valid` is an inherited getter
    a.valid === b.valid &&
    // Custom validators may add properties beyond `valid` and `reasons`
    shallowEqual(restA, restB) &&
    shallowEqual(reasonsA, reasonsB) &&
    // Not covered by `shallowEqual` if either array is sparse
    reasonsA?.length === reasonsB?.length
  );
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
