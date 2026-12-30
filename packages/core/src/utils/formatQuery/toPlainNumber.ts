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
  if (plainNumberRegex.test(trimmed)) return trimmed;
  // `parseFloat` stops at the first separator, so "native" keeps its own result
  const plain = parseNumbers === 'native' ? trimmed : trimmed.replaceAll(/(?<=\d)[,_](?=\d)/g, '');
  if (!plainNumberRegex.test(plain)) {
    return String(parseNumber(trimmed, { parseNumbers, bigIntOnOverflow: true }));
  }
  // Some formats reject a leading "+", leading zeros, or a bare decimal point
  return plain
    .replace(/^\+/, '')
    .replace(/^(-?)0+(?=\d)/, '$1')
    .replace(/^(-?)\./, (_match, sign: string) => `${sign}0.`);
};
