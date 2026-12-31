/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import { formatQuery } from '../formatQuery';

const query = (operator: string, value: unknown, valueSource?: 'field') => ({
  combinator: 'and',
  rules: [{ field: 'f', operator, value, valueSource }],
});

const f = { var: 'f' };
const operators = [
  ['contains', 'contains', false, (v: unknown) => ({ in: [v, f] })],
  ['doesNotContain', 'contains', true, (v: unknown) => ({ in: [v, f] })],
  ['beginsWith', 'startsWith', false, (v: unknown) => ({ startsWith: [f, v] })],
  ['doesNotBeginWith', 'startsWith', true, (v: unknown) => ({ startsWith: [f, v] })],
  ['endsWith', 'endsWith', false, (v: unknown) => ({ endsWith: [f, v] })],
  ['doesNotEndWith', 'endsWith', true, (v: unknown) => ({ endsWith: [f, v] })],
] as const;

describe.each(operators)('"%s" operands', (operator, prismaOp, negated, jsonLogicOp) => {
  const prisma = (v: unknown) => {
    const where = { f: { [prismaOp]: v } };
    return negated ? { NOT: where } : where;
  };
  const jsonLogic = (v: unknown) => ({ and: [negated ? { '!': jsonLogicOp(v) } : jsonLogicOp(v)] });

  it.each([
    [['a'], 'a'],
    [['a', 'b'], 'a,b'],
    [[12], '12'],
    [[], ''],
  ])('unwraps %o', (value, expected) => {
    expect(formatQuery(query(operator, value), 'prisma')).toStrictEqual(prisma(expected));
    expect(formatQuery(query(operator, value), 'jsonlogic')).toStrictEqual(jsonLogic(expected));
  });

  it('applies `parseNumbers` to unwrapped "jsonlogic" values', () => {
    expect(
      formatQuery(query(operator, ['12']), { format: 'jsonlogic', parseNumbers: true })
    ).toStrictEqual(jsonLogic(12));
  });

  it('handles non-string values', () => {
    for (const value of [12, 12n, true]) {
      expect(formatQuery(query(operator, value), 'prisma')).toStrictEqual(prisma(`${value}`));
    }
    expect(formatQuery(query(operator, null), 'prisma')).toStrictEqual(prisma(null));
    // Array membership
    expect(formatQuery(query(operator, 12), 'jsonlogic')).toStrictEqual(jsonLogic(12));
  });

  it('does not parse joined arrays as numbers', () => {
    for (const value of [
      ['1', '234'],
      [1, 234],
    ]) {
      expect(
        formatQuery(query(operator, value), { format: 'jsonlogic', parseNumbers: true })
      ).toStrictEqual(jsonLogic('1,234'));
    }
  });

  it('passes objects through', () => {
    const bare = Object.assign(Object.create(null), { a: 1 });
    for (const value of [{ a: 1 }, bare, [{ a: 1 }]]) {
      expect(formatQuery(query(operator, value), 'prisma')).toStrictEqual(prisma(value));
    }
  });

  it('keeps field references', () => {
    expect(formatQuery(query(operator, ['g'], 'field'), 'jsonlogic')).toStrictEqual(
      jsonLogic({ var: 'g' })
    );
  });
});

describe('non-string operators', () => {
  it.each(['=', 'null', 'notNull'])("don't stringify the value (%s)", operator => {
    expect(() => formatQuery(query(operator, Object.create(null)), 'prisma')).not.toThrow();
  });
});
