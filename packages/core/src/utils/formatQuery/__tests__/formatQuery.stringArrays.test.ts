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

  it('applies `parseNumbers` to unwrapped "jsonlogic" values of "contains" only', () => {
    expect(
      formatQuery(query(operator, ['12']), { format: 'jsonlogic', parseNumbers: true })
    ).toStrictEqual(jsonLogic(prismaOp === 'contains' ? 12 : '12'));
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

describe('string operands w/ `parseNumbers`', () => {
  const opts = { parseNumbers: true } as const;
  const jsonLogic = (operator: string, value: unknown) =>
    formatQuery(query(operator, value), { ...opts, format: 'jsonlogic' });

  it.each(['007', '1.50', '1,234', '12'])('never parses "beginsWith"/"endsWith" %s', value => {
    expect(jsonLogic('beginsWith', value)).toStrictEqual({ and: [{ startsWith: [f, value] }] });
    expect(jsonLogic('doesNotEndWith', value)).toStrictEqual({
      and: [{ '!': { endsWith: [f, value] } }],
    });
    expect(formatQuery(query('beginsWith', value), { ...opts, format: 'natural_language' })).toBe(
      `f starts with '${value}'`
    );
  });

  it.each(['007', '1.50', '1,234'])('keeps non-canonical "contains" %s', value => {
    expect(jsonLogic('contains', value)).toStrictEqual({ and: [{ in: [value, f] }] });
    expect(formatQuery(query('contains', value), { ...opts, format: 'natural_language' })).toBe(
      `f contains '${value}'`
    );
  });

  it('never rounds large integer "contains" values', () => {
    const value = '9007199254740993';
    expect(jsonLogic('contains', value)).toStrictEqual({ and: [{ in: [value, f] }] });
    expect(formatQuery(query('contains', value), { ...opts, format: 'natural_language' })).toBe(
      `f contains ${value}`
    );
  });

  it.each([Object.create(null), { toString: null }])(
    'passes unstringifiable "contains" objects through',
    value => {
      for (const v of [value, [value]]) {
        expect(jsonLogic('contains', v)).toStrictEqual({ and: [{ in: [v, f] }] });
      }
    }
  );

  it('parses canonical "contains" values', () => {
    expect(jsonLogic('doesNotContain', '12')).toStrictEqual({ and: [{ '!': { in: [12, f] } }] });
    expect(
      formatQuery(query('contains', '9007199254740993'), {
        ...opts,
        bigIntOnOverflow: true,
        format: 'jsonlogic',
      })
    ).toStrictEqual({ and: [{ in: [9007199254740993n, f] }] });
    expect(formatQuery(query('contains', '12'), { ...opts, format: 'natural_language' })).toBe(
      'f contains 12'
    );
  });
});
