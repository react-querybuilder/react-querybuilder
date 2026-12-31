/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import { formatQuery } from '../formatQuery';

const fq = (operator: string, value: unknown, parseNumbers?: boolean) =>
  formatQuery(
    { combinator: 'and', rules: [{ field: 'f', operator, value }] },
    { format: 'prisma', parseNumbers }
  );

const max = BigInt(Number.MAX_SAFE_INTEGER);

describe.each([undefined, false, true])('prisma `bigint`s (parseNumbers: %s)', parseNumbers => {
  it.each([
    [0n, 0],
    [1n, 1],
    [max, Number.MAX_SAFE_INTEGER],
    [-max, -Number.MAX_SAFE_INTEGER],
    [max + 1n, max + 1n],
    [-max - 1n, -max - 1n],
    [max + 2n, max + 2n],
    [2n ** 70n, 2n ** 70n],
  ])('converts %s only if safe', (value, expected) => {
    expect(fq('=', value, parseNumbers)).toStrictEqual({ f: expected });
    expect(fq('!=', value, parseNumbers)).toStrictEqual({ f: { not: expected } });
    expect(fq('>', value, parseNumbers)).toStrictEqual({ f: { gt: expected } });
    expect(fq('in', [value], parseNumbers)).toStrictEqual({ f: { in: [expected] } });
    expect(fq('notIn', [value], parseNumbers)).toStrictEqual({ f: { notIn: [expected] } });
    expect(fq('between', [value, value], parseNumbers)).toStrictEqual({
      f: { gte: expected, lte: expected },
    });
  });

  it('orders mixed `between` bounds', () => {
    const big = max + 2n;
    // `parseNumbers: false` disables reordering
    const [lo, hi] = parseNumbers === false ? [big, 1] : [1, big];
    expect(fq('between', [big, 1n], parseNumbers)).toStrictEqual({ f: { gte: lo, lte: hi } });
    expect(fq('notBetween', [big, 1n], parseNumbers)).toStrictEqual({
      OR: [{ f: { lt: lo } }, { f: { gt: hi } }],
    });
  });
});
