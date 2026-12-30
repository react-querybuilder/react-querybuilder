import type { ParseNumberMethod } from '../../types';
import { parseNumber } from '../parseNumber';

const plainNumberRegex = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Rewrites numeric quantities such as `"1,234"`, `"1_234"` or `"1 1/2"` as plain
 * numbers. Plain numeric strings are only trimmed, and digit separators are only removed,
 * so large integers and long decimals keep every digit.
 */
export const toPlainNumber = (v: unknown, parseNumbers?: ParseNumberMethod): unknown => {
  if (typeof v !== 'string') return v;
  const trimmed = v.trim();
  // `parseFloat` stops at the first separator, so "native" keeps its own result
  const plain = parseNumbers === 'native' ? trimmed : trimmed.replaceAll(/(?<=\d)[,_](?=\d)/g, '');
  return plainNumberRegex.test(plain)
    ? plain
    : String(parseNumber(trimmed, { parseNumbers, bigIntOnOverflow: true }));
};
