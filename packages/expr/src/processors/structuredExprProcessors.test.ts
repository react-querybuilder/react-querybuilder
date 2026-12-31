import type { FormatQueryOptions, RuleGroupType, RuleType } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import * as dz from 'drizzle-orm';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  expressionRuleProcessorDrizzle,
  expressionRuleProcessorMongoDB,
  expressionRuleProcessorMongoDBQuery,
  expressionRuleProcessorPrismaORM,
  getExpressionRuleProcessorPrismaORM,
} from '../index';
import type { ExpressionNode, ResolvedExpressions } from '../types';

const field = (f: string): ExpressionNode => ({ kind: 'field', field: f });
const value = (v: unknown, valueType?: string): ExpressionNode => ({
  kind: 'value',
  value: v,
  valueType,
});
const fn = (name: string, ...args: ExpressionNode[]): ExpressionNode => ({
  kind: 'func',
  fn: name,
  args,
});
const param = (p: string): ExpressionNode => ({ kind: 'parameter', parameter: p });

const exprRule = (
  rule: Partial<RuleType> & { operator: string },
  { lhs, rhs, rhs2 }: ResolvedExpressions = {}
): RuleType => {
  const result = { field: '(expression)', value: '', ...rule } as RuleType;
  if (lhs) result.lhs = lhs;
  if (rhs || rhs2) {
    result.value = rhs2 ? [rhs, rhs2] : rhs;
    result.valueSource = 'expression';
  }
  return result;
};

const group = (...rules: RuleType[]): RuleGroupType => ({ combinator: 'and', rules });

describe('MongoDBQuery processor', () => {
  const mq = (q: RuleGroupType) =>
    formatQuery(q, { format: 'mongodb_query', ruleProcessor: expressionRuleProcessorMongoDBQuery });

  it('serializes arithmetic comparison', () => {
    expect(
      mq(
        group(
          exprRule(
            { operator: '>=' },
            { lhs: fn('multiply', field('price'), field('qty')), rhs: value(100, 'number') }
          )
        )
      )
    ).toEqual({ $expr: { $gte: [{ $multiply: ['$price', '$qty'] }, 100] } });
  });

  it('emits a parameter node as a string literal (paradigm B)', () => {
    expect(
      mq(
        group(
          exprRule(
            { operator: '>=' },
            { lhs: fn('multiply', field('price'), param('rate')), rhs: value(100, 'number') }
          )
        )
      )
    ).toEqual({ $expr: { $gte: [{ $multiply: ['$price', 'rate'] }, 100] } });
  });

  it('serializes abs/mod/min/max/upper/lower', () => {
    expect(
      mq(
        group(exprRule({ operator: '=' }, { lhs: fn('abs', field('d')), rhs: value(1, 'number') }))
      )
    ).toEqual({ $expr: { $eq: [{ $abs: '$d' }, 1] } });
    expect(
      mq(
        group(
          exprRule(
            { operator: '=' },
            { lhs: fn('mod', field('n'), value(2, 'number')), rhs: value(0, 'number') }
          )
        )
      )
    ).toEqual({ $expr: { $eq: [{ $mod: ['$n', 2] }, 0] } });
    expect(
      mq(
        group(
          exprRule(
            { operator: '<' },
            { lhs: fn('min', field('a'), field('b')), rhs: value(5, 'number') }
          )
        )
      )
    ).toEqual({ $expr: { $lt: [{ $min: ['$a', '$b'] }, 5] } });
    expect(
      mq(
        group(
          exprRule(
            { operator: '>' },
            { lhs: fn('max', field('a'), field('b')), rhs: value(5, 'number') }
          )
        )
      )
    ).toEqual({ $expr: { $gt: [{ $max: ['$a', '$b'] }, 5] } });
    expect(
      mq(group(exprRule({ operator: '=', value: 'ACME' }, { lhs: fn('upper', field('name')) })))
    ).toEqual({ $expr: { $eq: [{ $toUpper: '$name' }, 'ACME'] } });
    expect(
      mq(group(exprRule({ operator: '=', value: 'acme' }, { lhs: fn('lower', field('name')) })))
    ).toEqual({ $expr: { $eq: [{ $toLower: '$name' }, 'acme'] } });
  });

  it('serializes null/notnull', () => {
    expect(
      mq(group(exprRule({ operator: 'null' }, { lhs: fn('add', field('a'), field('b')) })))
    ).toEqual({ $expr: { $eq: [{ $add: ['$a', '$b'] }, null] } });
    expect(
      mq(group(exprRule({ operator: 'notnull' }, { lhs: fn('add', field('a'), field('b')) })))
    ).toEqual({ $expr: { $ne: [{ $add: ['$a', '$b'] }, null] } });
  });

  it('serializes between/notbetween', () => {
    expect(
      mq(
        group(
          exprRule(
            { operator: 'between' },
            { lhs: fn('abs', field('d')), rhs: value(1, 'number'), rhs2: value(5, 'number') }
          )
        )
      )
    ).toEqual({ $expr: { $and: [{ $gte: [{ $abs: '$d' }, 1] }, { $lte: [{ $abs: '$d' }, 5] }] } });
    expect(
      mq(
        group(
          exprRule(
            { operator: 'notbetween' },
            { lhs: fn('abs', field('d')), rhs: value(1, 'number'), rhs2: value(5, 'number') }
          )
        )
      )
    ).toEqual({ $expr: { $or: [{ $lt: [{ $abs: '$d' }, 1] }, { $gt: [{ $abs: '$d' }, 5] }] } });
  });

  it('supports field-sourced rhs with expression lhs', () => {
    expect(
      mq(
        group(
          exprRule(
            { operator: '=', valueSource: 'field', value: 'expected' },
            { lhs: fn('abs', field('d')) }
          )
        )
      )
    ).toEqual({ $expr: { $eq: [{ $abs: '$d' }, '$expected'] } });
  });

  it('omits rule with unknown function', () => {
    const out = mq(
      group(exprRule({ operator: '=' }, { lhs: fn('bogus', field('a')), rhs: value(1, 'number') }))
    );
    expect(JSON.stringify(out)).not.toContain('bogus');
  });

  it('defers to stock processor without expressions; applies plain-value between to lhs', () => {
    const plain = group({ field: 'x', operator: '=', value: '1' } as RuleType);
    expect(mq(plain)).toEqual(formatQuery(plain, { format: 'mongodb_query' }));
    const plainBetween = group(
      exprRule({ operator: 'between', value: ['1', '5'] }, { lhs: fn('abs', field('d')) })
    );
    expect(mq(plainBetween)).toEqual({
      $expr: { $and: [{ $gte: [{ $abs: '$d' }, 1] }, { $lte: [{ $abs: '$d' }, 5] }] },
    });
    // String bounds wrapped in $literal
    const strBetween = group(
      exprRule({ operator: 'between', value: ['$a', 'z'] }, { lhs: field('d') })
    );
    expect(mq(strBetween)).toEqual({
      $expr: { $and: [{ $gte: ['$d', { $literal: '$a' }] }, { $lte: ['$d', 'z'] }] },
    });
    // Numeric-typed string expression bounds coerced to numbers
    const typedBetween = group(
      exprRule(
        { operator: 'between' },
        { lhs: field('d'), rhs: value('1', 'number'), rhs2: value('5', 'number') }
      )
    );
    expect(mq(typedBetween)).toEqual({
      $expr: { $and: [{ $gte: ['$d', 1] }, { $lte: ['$d', 5] }] },
    });
    // Scalar `$` strings wrapped too
    expect(mq(group(exprRule({ operator: '=', value: '$a' }, { lhs: field('d') })))).toEqual({
      $expr: { $eq: ['$d', { $literal: '$a' }] },
    });
    // Unsupported operator w/ lhs defers to the stock processor (lhs ignored).
    const unsupported = group(
      exprRule({ field: 'd', operator: 'in', value: [1, 2] }, { lhs: fn('abs', field('d')) })
    );
    expect(mq(unsupported)).toEqual(formatQuery(unsupported, { format: 'mongodb_query' }));
    const partial = group(
      exprRule({ field: 'd', operator: 'between', value: [1] }, { lhs: fn('abs', field('d')) })
    );
    expect(mq(partial)).toEqual(formatQuery(partial, { format: 'mongodb_query' }));
  });

  it('uses plain-field lhs when only rhs is an expression', () => {
    expect(
      mq(group(exprRule({ operator: '=', field: 'x' }, { rhs: fn('abs', field('d')) })))
    ).toEqual({ $expr: { $eq: ['$x', { $abs: '$d' }] } });
  });

  it('omits incomplete expression between', () => {
    // A between whose expression bounds are incomplete (rhs present, rhs2 missing) is omitted.
    const rule = {
      field: '(expression)',
      operator: 'between',
      valueSource: 'expression',
      value: [fn('abs', field('d'))],
      lhs: field('x'),
    } as unknown as RuleType;
    const out = mq(group(rule));
    expect(JSON.stringify(out)).not.toContain('$abs');
  });

  it('mongodb (deprecated) wrapper stringifies', () => {
    const q = group(
      exprRule(
        { operator: '>=' },
        { lhs: fn('multiply', field('price'), field('qty')), rhs: value(100, 'number') }
      )
    );
    const out = formatQuery(q, {
      format: 'mongodb',
      ruleProcessor: expressionRuleProcessorMongoDB,
    });
    expect(out).toContain('$multiply');
    expect(typeof out).toBe('string');
  });

  it('mongodb (deprecated) wrapper keeps all digits of bigints', () => {
    const big = 9007199254740993n;
    const toMongoDB = (rule: RuleType) =>
      formatQuery(group(rule), {
        format: 'mongodb',
        ruleProcessor: expressionRuleProcessorMongoDB,
      });
    expect(toMongoDB({ field: 'f', operator: '=', value: big })).toBe(`{"f":${big}}`);
    expect(
      toMongoDB(
        exprRule({ operator: '=' }, { lhs: fn('add', field('price'), value(1)), rhs: value(big) })
      )
    ).toBe(`{"$expr":{"$eq":[{"$add":["$price",1]},${big}]}}`);
  });
});

describe('Drizzle processor', () => {
  const t = pgTable('t', {
    price: integer('price'),
    qty: integer('qty'),
    name: text('name'),
    d: integer('d'),
    a: integer('a'),
    b: integer('b'),
    n: integer('n'),
    total: integer('total'),
    expected: integer('expected'),
  });
  const columns: Record<string, unknown> = {
    price: t.price,
    qty: t.qty,
    name: t.name,
    d: t.d,
    a: t.a,
    b: t.b,
    n: t.n,
    total: t.total,
    expected: t.expected,
  };
  const context = { columns, drizzleOperators: dz };
  const dialect = new PgDialect();

  const dq = (q: RuleGroupType, preset: 'postgresql' | 'sqlite' = 'postgresql') => {
    const sqlObj = formatQuery(q, {
      format: 'drizzle',
      ruleProcessor: expressionRuleProcessorDrizzle,
      context,
      preset,
    }) as (c: unknown, o: unknown) => unknown;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return dialect.sqlToQuery(sqlObj(columns, dz) as any);
  };

  it('serializes arithmetic comparison', () => {
    const { sql, params } = dq(
      group(
        exprRule(
          { operator: '>=' },
          { lhs: fn('multiply', field('price'), field('qty')), rhs: value(100, 'number') }
        )
      )
    );
    expect(sql).toBe('("t"."price" * "t"."qty") >= $1');
    expect(params).toEqual([100]);
  });

  it('emits a parameter node as a bound string literal (paradigm B)', () => {
    const { sql, params } = dq(
      group(
        exprRule(
          { operator: '>=' },
          { lhs: fn('multiply', field('price'), param('rate')), rhs: value(100, 'number') }
        )
      )
    );
    expect(sql).toBe('("t"."price" * $1) >= $2');
    expect(params).toEqual(['rate', 100]);
  });

  it('serializes abs between', () => {
    const { sql, params } = dq(
      group(
        exprRule(
          { operator: 'between' },
          { lhs: fn('abs', field('d')), rhs: value(1, 'number'), rhs2: value(5, 'number') }
        )
      )
    );
    expect(sql).toBe('abs("t"."d") between $1 and $2');
    expect(params).toEqual([1, 5]);
  });

  it('serializes upper equality', () => {
    const { sql } = dq(
      group(exprRule({ operator: '=', value: 'ACME' }, { lhs: fn('upper', field('name')) }))
    );
    expect(sql).toBe('upper("t"."name") = $1');
  });

  it('serializes least/greatest and sqlite min/max', () => {
    expect(
      dq(
        group(
          exprRule(
            { operator: '<' },
            { lhs: fn('min', field('a'), field('b')), rhs: value(5, 'number') }
          )
        )
      ).sql
    ).toBe('least("t"."a", "t"."b") < $1');
    expect(
      dq(
        group(
          exprRule(
            { operator: '<' },
            { lhs: fn('min', field('a'), field('b')), rhs: value(5, 'number') }
          )
        ),
        'sqlite'
      ).sql
    ).toBe('min("t"."a", "t"."b") < $1');
  });

  it('serializes null/notnull', () => {
    expect(
      dq(group(exprRule({ operator: 'null' }, { lhs: fn('add', field('a'), field('b')) }))).sql
    ).toBe('("t"."a" + "t"."b") is null');
    expect(
      dq(group(exprRule({ operator: 'notnull' }, { lhs: fn('add', field('a'), field('b')) }))).sql
    ).toBe('("t"."a" + "t"."b") is not null');
  });

  it('serializes field-sourced rhs', () => {
    const { sql } = dq(
      group(
        exprRule(
          { operator: '=', valueSource: 'field', value: 'expected' },
          { lhs: fn('abs', field('d')) }
        )
      )
    );
    expect(sql).toBe('abs("t"."d") = "t"."expected"');
  });

  it('omits (undefined) when expression uses an unknown function', () => {
    const out = formatQuery(
      group(exprRule({ operator: '=' }, { lhs: fn('bogus', field('a')), rhs: value(1, 'number') })),
      {
        format: 'drizzle',
        ruleProcessor: expressionRuleProcessorDrizzle,
        context,
        preset: 'postgresql',
      }
    );
    // Rule omitted → group still yields a callable Drizzle builder (no `bogus`).
    expect(out).toBeDefined();
  });
});

describe('Prisma ORM processor', () => {
  // Fragments render as strings; bound values are rendered as `$value`
  class Fragment {
    constructor(public sql: string) {}
    returns() {
      return this;
    }
  }
  const str = (v: unknown) => (v instanceof Fragment ? v.sql : `$${v}`);
  const method = (f: string, op: string) => (v: unknown) => new Fragment(`${f}.${op}(${str(v)})`);
  const model = new Proxy(
    {},
    {
      get: (_t, f: string) =>
        Object.assign(new Fragment(f), {
          eq: method(f, 'eq'),
          gte: method(f, 'gte'),
          lte: method(f, 'lte'),
        }),
    }
  );
  const getFns = (codecId: string) => ({
    and: (...x: unknown[]) =>
      Object.assign(new Fragment(x.map(v => str(v)).join(' and ')), { returnType: { codecId } }),
    or: (...x: unknown[]) => new Fragment(x.map(v => str(v)).join(' or ')),
    raw: (s: TemplateStringsArray, ...v: unknown[]) =>
      new Fragment(String.raw({ raw: s }, ...v.map(x => str(x)))),
  });

  const pq = (
    rule: RuleType,
    codecId = 'sqlite/bool@1',
    ruleProcessor = expressionRuleProcessorPrismaORM,
    options: FormatQueryOptions = {}
  ) =>
    (
      formatQuery(group(rule), { ...options, format: 'prisma_orm', ruleProcessor })(model, {
        fns: getFns(codecId),
      }) as Fragment
    ).sql;

  it('serializes comparisons', () => {
    const lhs = fn('add', field('a'), field('b'));
    for (const [operator, symbol] of [
      ['=', '='],
      ['!=', '<>'],
      ['<', '<'],
      ['<=', '<='],
      ['>', '>'],
      ['>=', '>='],
    ]) {
      expect(pq(exprRule({ operator, value: 1 }, { lhs }))).toBe(`(a + b) ${symbol} $1`);
    }
  });

  it('serializes string matching', () => {
    const rule = (operator: string) => exprRule({ operator, value: 'x' }, { lhs: field('a') });
    expect(pq(rule('contains'))).toBe(`a like ('%' || $x || '%')`);
    expect(pq(rule('doesNotContain'))).toBe(`a not like ('%' || $x || '%')`);
    expect(pq(rule('beginsWith'))).toBe(`a like ($x || '%')`);
    expect(pq(rule('doesNotBeginWith'))).toBe(`a not like ($x || '%')`);
    expect(pq(rule('endsWith'))).toBe(`a like ('%' || $x)`);
    expect(pq(rule('doesNotEndWith'))).toBe(`a not like ('%' || $x)`);
  });

  it('escapes `like` wildcards in plain values', () => {
    const esc = (rule: RuleType) => pq(rule, undefined, undefined, { escapeLikeWildcards: true });
    const plain = { operator: 'contains', value: String.raw`5%\_` };
    const lhs = field('a');
    expect(esc(exprRule(plain, { lhs }))).toBe(String.raw`a like ('%' || $5\%\\\_ || '%')`);
    expect(pq(exprRule(plain, { lhs }))).toBe(String.raw`a like ('%' || $5%\_ || '%')`);
    expect(esc(exprRule({ ...plain, operator: '=' }, { lhs }))).toBe(String.raw`a = $5%\_`);
    expect(esc(exprRule({ ...plain, value: 'b_c', valueSource: 'field' }, { lhs }))).toBe(
      `a like ('%' || b_c || '%')`
    );
    expect(esc(exprRule({ operator: 'contains' }, { lhs, rhs: value('%') }))).toBe(
      `a like ('%' || $% || '%')`
    );
  });

  it('serializes unary and between operators', () => {
    const lhs = fn('abs', field('a'));
    const range = { rhs: value(1), rhs2: field('b') };
    expect(pq(exprRule({ operator: 'null' }, { lhs }))).toBe('abs(a) is null');
    expect(pq(exprRule({ operator: 'notNull' }, { lhs }))).toBe('abs(a) is not null');
    expect(pq(exprRule({ operator: 'between' }, { lhs, ...range }))).toBe(
      'abs(a) between $1 and b'
    );
    expect(pq(exprRule({ field: 'c', operator: 'notBetween' }, range))).toBe(
      'c not between $1 and b'
    );
    expect(pq(exprRule({ operator: 'between' }, { lhs, rhs: value(1) }))).toBe('');
  });

  it('only parses plain between bounds if both are numeric', () => {
    const between = (v: unknown) =>
      pq(exprRule({ operator: 'between', value: v }, { lhs: field('a') }), 'pg/bool@1', undefined, {
        parseNumbers: true,
      });
    expect(between(['10', 'x'])).toBe('a between $10 and $x');
    expect(between(['10', '20'])).toBe('a between cast($10 as integer) and cast($20 as integer)');
    const rhs = { rhs: value('10'), rhs2: value('x') };
    expect(
      pq(exprRule({ field: 'a', operator: 'between' }, rhs), 'pg/bool@1', undefined, {
        parseNumbers: true,
      })
    ).toBe('a between cast($10 as integer) and $x');
  });

  it('casts numbers for PostgreSQL only', () => {
    const rule = (v: unknown) => exprRule({ field: 'a', operator: '=' }, { rhs: value(v) });
    expect(pq(rule(1.5))).toBe('a = $1.5');
    const pg = (v: unknown) => pq(rule(v), 'pg/bool@1');
    expect(pg(1.5)).toBe('a = cast($1.5 as numeric)');
    expect(pg(2)).toBe('a = cast($2 as integer)');
    expect(pg(2n)).toBe('a = cast($2 as integer)');
    expect(pg(2_147_483_647)).toBe('a = cast($2147483647 as integer)');
    expect(pg(-2_147_483_648)).toBe('a = cast($-2147483648 as integer)');
    expect(pg(2_147_483_648)).toBe('a = cast($2147483648 as bigint)');
    expect(pg(-3_000_000_000n)).toBe('a = cast($-3000000000 as bigint)');
    expect(pg(2n ** 63n - 1n)).toBe('a = cast($9223372036854775807 as bigint)');
    expect(pg(-(2n ** 63n))).toBe('a = cast($-9223372036854775808 as bigint)');
    expect(pg(2n ** 63n)).toBe('a = cast($9223372036854775808 as numeric)');
    expect(pg(2 ** 63)).toBe('a = cast($9223372036854776000 as numeric)');
    expect(pg('x')).toBe('a = $x');
  });

  it('resolves plain values', () => {
    const lhs = fn('abs', field('a'));
    expect(pq(exprRule({ operator: '=', value: 'b', valueSource: 'field' }, { lhs }))).toBe(
      'abs(a) = b'
    );
    expect(
      expressionRuleProcessorPrismaORM(exprRule({ operator: '=', value: '5' }, { lhs }), {
        parseNumbers: true,
        context: { prismaModel: model, prismaFns: getFns('pg/bool@1') },
      })
    ).toMatchObject({ sql: 'abs(a) = cast($5 as integer)' });
  });

  it('supports custom serializers', () => {
    const ruleProcessor = getExpressionRuleProcessorPrismaORM({
      soundex: (raw, _o, x) => raw`soundex(${x})`,
    });
    const rule = exprRule({ operator: '=', value: 'x' }, { lhs: fn('soundex', field('a')) });
    expect(pq(rule, undefined, ruleProcessor)).toBe('soundex(a) = $x');
    expect(pq(rule)).toBe('');
  });

  it('omits match mode rules', () => {
    const rule = { operator: '=', value: group(), match: { mode: 'some' as const } };
    expect(pq(exprRule(rule, { lhs: field('a') }))).toBe('');
  });

  it('omits rules with invalid expressions', () => {
    const bad = fn('bogus', field('a'));
    expect(pq(exprRule({ operator: '=' }, { lhs: field('a'), rhs: bad }))).toBe('');
    expect(pq(exprRule({ operator: 'between' }, { rhs: field('a'), rhs2: bad }))).toBe('');
  });

  it('defers to the default processor', () => {
    expect(pq({ field: 'a', operator: '=', value: 'x' })).toBe('a.eq($x)');
    const lhs = fn('abs', field('a'));
    expect(pq(exprRule({ operator: 'invalid' }, { lhs }))).toBe('');
    expect(pq(exprRule({ operator: 'between' }, { lhs }))).toBe('');
    expect(expressionRuleProcessorPrismaORM(exprRule({ operator: '=' }, { lhs }))).toBeUndefined();
  });
});
