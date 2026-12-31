/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import type { RuleGroupType, RuleProcessor, RuleType } from '../../../types';
import { convertToIC } from '../../convertQuery';
import { defaultRuleProcessorDrizzle } from '../defaultRuleProcessorDrizzle';
import { defaultRuleProcessorElasticSearch } from '../defaultRuleProcessorElasticSearch';
import { defaultRuleProcessorJsonLogic } from '../defaultRuleProcessorJsonLogic';
import { defaultRuleProcessorParameterized } from '../defaultRuleProcessorParameterized';
import { defaultRuleProcessorQdrant } from '../defaultRuleProcessorQdrant';
import { formatQuery } from '../formatQuery';

const matchRule = (rules: RuleGroupType['rules'], threshold?: number): RuleType => ({
  field: 'f',
  operator: '=',
  match: { mode: threshold === undefined ? 'some' : 'atLeast', threshold },
  value: { combinator: 'and', rules },
});
const omitted = matchRule([{ field: '', operator: '=', value: 'y' }]);
const invalid = matchRule([{ field: '', operator: '=', value: 'y' }], -1);
const a: RuleType = { field: 'a', operator: '=', value: 'b' };
const group = (...rules: RuleGroupType['rules']): RuleGroupType => ({ combinator: 'and', rules });
const or = (...rules: RuleGroupType['rules']): RuleGroupType => ({ combinator: 'or', rules });

const and = (...args: unknown[]) => ['and', ...args];
const tanStackDbOperators = {
  eq: (x: unknown, y: unknown) => ['eq', x, y],
  or: (...args: unknown[]) => ['or', ...args],
  not: (x: unknown) => ['not', x],
  and,
};
const tanstack = (q: RuleGroupType) =>
  (
    formatQuery(q, { format: 'tanstack_db', context: { tanStackDbOperators } }) as unknown as (
      refs: unknown
    ) => unknown
  )({ t: { a: 't.a' } });

describe('groups with only omitted match rules', () => {
  it.each([
    group(omitted),
    { ...group(omitted), not: true },
    group(invalid, omitted),
    group(group(omitted)),
  ])('are dropped (%o)', nested => {
    const query = or(a, nested);
    expect(formatQuery(query, 'sql')).toBe("(a = 'b')");
    expect(formatQuery(query, 'parameterized')).toEqual({ sql: '(a = ?)', params: ['b'] });
    expect(formatQuery(query, 'parameterized_named')).toEqual({
      sql: '(a = :a_1)',
      params: { a_1: 'b' },
    });
    expect(tanstack(query)).toEqual(['eq', 't.a', 'b']);
  });

  it('are dropped from independent combinator queries', () => {
    const query = convertToIC(or(group(omitted), a));
    expect(formatQuery(query, 'sql')).toBe("(a = 'b')");
    expect(formatQuery(query, 'parameterized').sql).toBe('(a = ?)');
  });

  it('use the fallback at the top level', () => {
    for (const query of [group(omitted), group(group(omitted))]) {
      expect(formatQuery(query, 'sql')).toBe('(1 = 1)');
      expect(formatQuery(query, 'parameterized').sql).toBe('(1 = 1)');
      expect(tanstack(query)).toEqual(['eq', 1, 1]);
    }
  });

  it('keep originally empty groups', () => {
    const query = or(a, group(), group(group()));
    expect(formatQuery(query, 'sql')).toBe("(a = 'b' or (1 = 1) or ((1 = 1)))");
    expect(formatQuery(query, 'parameterized').sql).toBe('(a = ? or (1 = 1) or ((1 = 1)))');
    expect(tanstack(query)).toEqual(['or', ['eq', 't.a', 'b'], ['eq', 1, 1], ['eq', 1, 1]]);
  });

  it.each([matchRule([invalid]), matchRule([group(invalid)]), matchRule([matchRule([invalid])])])(
    'omit rules whose subquery rules are all omitted (postgresql) (%o)',
    rule => {
      const query = or(a, group(rule));
      const preset = 'postgresql';
      expect(formatQuery(query, { format: 'sql', preset })).toBe('("a" = \'b\')');
      expect(formatQuery(query, { format: 'parameterized', preset })).toEqual({
        sql: '("a" = $1)',
        params: ['b'],
      });
    }
  );
});

describe.each([
  'sql',
  'parameterized',
  'parameterized_named',
  'mongodb',
  'mongodb_query',
  'cel',
  'spel',
  'jsonata',
  'jsonlogic',
  'elasticsearch',
  'natural_language',
  'cypher',
  'gql',
  'sparql',
  'gremlin',
  'ldap',
  'prisma',
  'qdrant',
  'weaviate',
  'chroma',
  'pinecone',
  'milvus',
] as const)('omitted rules (%s)', format => {
  const options = { format, preset: 'postgresql', fallbackExpression: undefined } as const;
  const expected = formatQuery(or(a), options);
  const nested: RuleGroupType['rules'] = [
    group(invalid),
    { ...group(invalid), not: true },
    group(group(invalid)),
    matchRule([invalid]),
    { ...matchRule([invalid]), match: { mode: 'none' } },
    matchRule([invalid], 2),
    matchRule([group(invalid)]),
    matchRule([matchRule([invalid])]),
  ];

  it.each(nested)('omits groups and subqueries w/ nothing left (%o)', rule => {
    expect(formatQuery(or(a, rule), options)).toEqual(expected);
    expect(formatQuery(or(a, group(rule)), options)).toEqual(expected);
  });

  it('omits them from independent combinator queries', () => {
    expect(formatQuery(convertToIC(or(group(invalid), a)), options)).toEqual(expected);
  });
});

describe('natural_language XOR groups', () => {
  it('are dropped', () => {
    const format = 'natural_language';
    const xor = { combinator: 'xor', rules: [invalid] };
    expect(formatQuery(or(a, xor), format)).toBe(formatQuery(or(a), format));
  });
});

describe('subqueries of originally empty groups', () => {
  it.each([
    ['sql', '("a" = \'b\' or exists (select 1 from unnest("f") as "elem_alias" where (1 = 1)))'],
    ['cel', 'a == "b" || f.exists(elem_alias, 1 == 1)'],
    ['spel', "a == 'b' or f.?[1 == 1].size() >= 1"],
    ['jsonata', 'a = "b" or $count($filter(f, function($v) {(1 = 1)})) > 0'],
    ['mongodb_query', { $or: [{ a: 'b' }, { $and: [{ $expr: true }] }] }],
  ] as const)('are kept (%s)', (format, expected) => {
    expect(formatQuery(or(a, matchRule([])), { format, preset: 'postgresql' })).toEqual(expected);
  });
});

describe('subqueryDepth', () => {
  it.each(['jsonlogic', 'elasticsearch', 'qdrant'] as const)(
    'is incremented for subquery rules (%s)',
    format => {
      const sub: RuleType = { field: 'g', operator: '=', value: 'y' };
      for (const rg of [group(sub), { ...group(sub), not: true }, group(sub, sub)]) {
        const depths: unknown[] = [];
        const base = {
          jsonlogic: defaultRuleProcessorJsonLogic,
          elasticsearch: defaultRuleProcessorElasticSearch,
          qdrant: defaultRuleProcessorQdrant,
        }[format];
        formatQuery(group(matchRule(rg.rules), a), {
          format,
          ruleProcessor: (r, o) => {
            depths.push(o?.subqueryDepth ?? 0);
            return base(r.match ? { ...r, value: rg } : r, o);
          },
        });
        expect(depths).toEqual([0, ...rg.rules.map(() => 1), 0]);
      }
    }
  );
});

describe('direct calls w/ undefined options', () => {
  it('use defaults', () => {
    const rule = matchRule([{ field: 'g', operator: '=', value: 'y' }]);
    expect(
      defaultRuleProcessorJsonLogic(rule, { ruleProcessor: undefined, fields: undefined })
    ).toEqual({ some: [{ var: 'f' }, { '==': [{ var: 'g' }, 'y'] }] });
  });
});

describe('wrapped getNextNamedParam', () => {
  it('keeps manual and generated params distinct in subqueries', () => {
    const rule = matchRule([
      { field: 'x', operator: '=', value: 'b' },
      { field: 'x', operator: '=', value: 'c' },
    ]);
    const ruleProcessor: RuleProcessor = (r, o, meta) =>
      r.value === 'b'
        ? { sql: '$elem_alias_1', params: { elem_alias_1: 'b' } }
        : defaultRuleProcessorParameterized(
            r,
            { ...o, getNextNamedParam: f => o!.getNextNamedParam!(f) },
            meta
          );
    expect(
      formatQuery(group(rule), {
        format: 'parameterized_named',
        preset: 'postgresql',
        ruleProcessor,
      }).params
    ).toEqual({ elem_alias_1: 'b', elem_alias_2: 'c' });
  });
});

describe('drizzle subqueries', () => {
  const sql = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) =>
      String.raw({ raw: strings }, ...values),
    { raw: (v: string) => v }
  );
  const ops = { and, or: (...args: unknown[]) => ['or', ...args], not: and, sql, eq: and };
  const context = { columns: { f: 'f' }, drizzleOperators: ops };

  it.each([matchRule([invalid]), matchRule([group(invalid)]), matchRule([])])(
    'omit rules w/o a filter (%o)',
    rule => {
      expect(
        defaultRuleProcessorDrizzle(rule, {
          preset: 'postgresql',
          context,
          fields: [],
          validationMap: {},
          validateRule: () => [undefined, undefined],
          getParseNumberBoolean: () => undefined,
          ruleProcessor: defaultRuleProcessorDrizzle,
        } as never)
      ).toBeUndefined();
    }
  );
});
