import type { ParseNumberMethod } from '../../types';
import { parseNumber } from '../parseNumber';

const plainNumberRegex = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Rewrites numeric quantities such as `"1,234"`, `"1_234"` or `"1 1/2"` as plain
 * numbers. Plain numeric strings are only trimmed, so large integers keep every digit.
 */
export const toPlainNumber = (v: unknown, parseNumbers?: ParseNumberMethod): unknown => {
  const trimmed = typeof v === 'string' ? v.trim() : v;
  return typeof trimmed !== 'string' || plainNumberRegex.test(trimmed)
    ? trimmed
    : String(parseNumber(trimmed, { parseNumbers, bigIntOnOverflow: true }));
};
