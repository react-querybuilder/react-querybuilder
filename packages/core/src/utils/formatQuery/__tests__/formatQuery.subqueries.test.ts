/* @vitest-environment node */

import { getOperators } from 'drizzle-orm';
import { PgDialect, pgTable, text } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import type { FormatQueryOptions, RuleGroupType, RuleType } from '../../../types';
import { defaultRuleGroupProcessorCEL } from '../defaultRuleGroupProcessorCEL';
import { defaultRuleProcessorCEL } from '../defaultRuleProcessorCEL';
import { defaultRuleProcessorCypher } from '../defaultRuleProcessorCypher';
import { defaultRuleProcessorElasticSearch } from '../defaultRuleProcessorElasticSearch';
import { defaultRuleProcessorJSONata } from '../defaultRuleProcessorJSONata';
import { defaultRuleProcessorJsonLogic } from '../defaultRuleProcessorJsonLogic';
import { defaultRuleProcessorMongoDBQuery } from '../defaultRuleProcessorMongoDBQuery';
import { defaultRuleProcessorNL } from '../defaultRuleProcessorNL';
import { defaultRuleProcessorQdrant } from '../defaultRuleProcessorQdrant';
import { defaultRuleProcessorSpEL } from '../defaultRuleProcessorSpEL';
import { formatQuery } from '../formatQuery';

const columns = pgTable('t', { f: text('f').array(), a: text('a') });

/** Every format that supports match modes */
const formats = [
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
  'drizzle',
  'qdrant',
] as const;
type Format = (typeof formats)[number];

const format = (query: RuleGroupType, fmt: Format, options: FormatQueryOptions = {}): unknown => {
  const opts = { preset: 'postgresql', ...options, format: fmt } as const;
  if (fmt !== 'drizzle') return formatQuery(query, opts);
  const where = formatQuery(query, { ...opts, format: fmt })(columns, getOperators());
  return where && new PgDialect().sqlToQuery(where);
};

const group = (...rules: RuleGroupType['rules']): RuleGroupType => ({ combinator: 'and', rules });
const some = (field: string, ...rules: RuleGroupType['rules']): RuleType => ({
  field,
  operator: '=',
  match: { mode: 'some' },
  value: group(...rules),
});
const all = (field: string, ...rules: RuleGroupType['rules']): RuleType => ({
  ...some(field, ...rules),
  match: { mode: 'all' },
});
const x: RuleType = { field: 'x', operator: '=', value: 'y' };
const z: RuleType = { field: 'z', operator: '=', value: '5' };

describe('placeholders in subqueries', () => {
  const placeholders: RuleType[] = [
    { ...x, field: '~' },
    { ...x, operator: '~' },
    { ...x, value: '~' },
    { ...x, value: '~', valueSource: 'field' },
  ];
  const options = { placeholderValueName: '~' };

  describe.each(formats)('%s', fmt => {
    it.each(placeholders)('are ignored (%o)', p => {
      expect(format(group(some('f', p, x, z)), fmt, options)).toEqual(
        format(group(some('f', x, z)), fmt, options)
      );
      expect(format(group(some('f', x, group(z, p))), fmt, options)).toEqual(
        format(group(some('f', x, group(z))), fmt, options)
      );
      expect(format(group(some('f', x, some('g', x, p, z))), fmt, options)).toEqual(
        format(group(some('f', x, some('g', x, z))), fmt, options)
      );
    });
  });

  it.each<[Format, unknown]>([
    ['cel', 'f.all(elem_alias, elem_alias.x == "y")'],
    ['jsonata', '$count($filter(f, function($v) {$v.x = "y"})) = $count(f)'],
    ['spel', "f.?[x == 'y'].size() == f.size()"],
    ['cypher', "all(elem_alias IN f WHERE elem_alias.x = 'y')"],
    [
      'sql',
      `((select count(*) from unnest("f") as "elem_alias" where ("elem_alias" = 'y')) = array_length("f", 1))`,
    ],
    [
      'mongodb_query',
      {
        $expr: {
          $eq: [
            {
              $size: {
                $ifNull: [
                  {
                    $filter: {
                      input: '$f',
                      as: 'item',
                      cond: { $and: [{ $eq: ['$$item.x', 'y'] }] },
                    },
                  },
                  [],
                ],
              },
            },
            { $size: { $ifNull: ['$f', []] } },
          ],
        },
      },
    ],
    ['jsonlogic', { and: [{ all: [{ var: 'f' }, { and: [{ '==': [{ var: 'x' }, 'y'] }] }] }] }],
  ])('are omitted from the output (%s)', (fmt, expected) => {
    expect(format(group(all('f', placeholders[0], x)), fmt)).toEqual(expected);
  });
});

describe('subqueries w/ nothing left', () => {
  const muted = { ...x, muted: true };
  const placeholder = { ...x, field: '~' };
  const invalid = { ...x, operator: 'between', value: '1' };
  const subqueries = [
    [muted],
    [placeholder],
    [invalid],
    [muted, placeholder, invalid],
    [group(muted), placeholder],
    [{ ...group(muted), not: true }],
    [some('g', muted)],
    [],
  ];
  const matches: RuleType['match'][] = [
    { mode: 'all' },
    { mode: 'none' },
    { mode: 'some' },
    { mode: 'atLeast', threshold: 2 },
  ];

  // These don't have a fallback expression
  it.each(['jsonlogic', 'elasticsearch', 'qdrant', 'drizzle'] as const)(
    'omit the match rule (%s)',
    fmt => {
      const or = (...rules: RuleGroupType['rules']) => ({ combinator: 'or', rules });
      const a: RuleType = { field: 'a', operator: '=', value: 'b' };
      for (const rules of subqueries) {
        for (const match of matches) {
          for (const not of [false, true]) {
            const rule = { ...some('f'), match, value: { ...group(...rules), not } };
            expect(format(or(a, rule), fmt)).toEqual(format(or(a), fmt));
            expect(format(or(a, group(rule)), fmt)).toEqual(format(or(a), fmt));
          }
        }
      }
    }
  );

  it('use the fallback expression in other formats', () => {
    expect(format(group(all('f', muted)), 'cel')).toBe('f.all(elem_alias, 1 == 1)');
    expect(format(group(all('f', muted)), 'spel')).toBe('f.?[1 == 1].size() == f.size()');
  });
});

describe('validation of subquery rules', () => {
  const p: RuleType = { field: 'x', operator: '=', value: 'p', valueSource: 'parameter' };
  const invalid = { ...p, value: 'q' };
  const getParameters = (field: string) => (field === 'x' ? [{ name: 'p', label: 'p' }] : []);
  // Not affected by the validity of parameters
  const formatsWithParameters = formats.filter(f => f !== 'qdrant');

  it.each(formatsWithParameters)('gets parameters by the original field name (%s)', fmt => {
    for (const rules of [
      [p, z],
      [some('g', p, z), z],
      [{ ...group(p), not: true }, z],
    ]) {
      const query = group(some('f', ...rules));
      expect(format(query, fmt, { getParameters })).toEqual(format(query, fmt));
    }
    expect(format(group(some('f', invalid, x, z)), fmt, { getParameters })).toEqual(
      format(group(some('f', x, z)), fmt)
    );
  });

  it.each<[Format, unknown]>([
    ['cel', 'f.exists(elem_alias, elem_alias.x == p)'],
    ['jsonata', '$count($filter(f, function($v) {$v.x = "p"})) > 0'],
    ['mongodb_query', { 'f.x': 'p' }],
    ['cypher', "any(elem_alias IN f WHERE elem_alias.x = 'p')"],
    ['spel', 'f.?[x == p].size() >= 1'],
    ['jsonlogic', { and: [{ some: [{ var: 'f' }, { '==': [{ var: 'x' }, 'p'] }] }] }],
  ])('retains rules with valid parameters (%s)', (fmt, expected) => {
    expect(format(group(some('f', p)), fmt, { getParameters })).toEqual(expected);
  });

  it.each(formats)('passes original rules to validators (%s)', fmt => {
    const seen: RuleType[] = [];
    const validator = (r: RuleType) => seen.push(r) > 0;
    const [xWithPath, nested]: RuleType[] = [
      { ...x, path: [9] },
      { ...z, valueSource: 'field', value: 'z2' },
    ];
    format(group(some('f', xWithPath, some('g', nested))), fmt, {
      fields: ['x', 'z'].map(name => ({ name, label: name, validator })),
    });
    const expected = fmt === 'qdrant' ? [xWithPath] : [xWithPath, nested];
    expect(seen).toEqual(expect.arrayContaining(expected));
    expect(seen.filter(r => r.field !== 'x' && r.field !== 'z')).toEqual([]);
  });

  it('validates copies of rules as is', () => {
    const results: unknown[] = [];
    formatQuery(group(some('f', x)), {
      format: 'cel',
      ruleProcessor: (rule, opts, meta) => {
        const { validateRule } = opts as unknown as Parameters<
          typeof defaultRuleGroupProcessorCEL
        >[1];
        results.push(validateRule({ ...rule, operator: 'matches', value: '(' })[0]);
        return defaultRuleProcessorCEL(rule, opts, meta);
      },
    });
    expect(results).toEqual([undefined, false]);
  });

  it('passes original rules to a custom `validateRule`', () => {
    const seen: string[] = [];
    formatQuery(group(some('f', x, some('g', z))), {
      format: 'cel',
      ruleGroupProcessor: (rg, opts) =>
        defaultRuleGroupProcessorCEL(rg, {
          ...opts,
          validateRule: r => {
            seen.push(r.field);
            return [true, undefined];
          },
        }),
    });
    expect(seen).toEqual(['f', 'x', 'g', 'z']);
  });
});

describe('direct rule processor calls', () => {
  it.each([
    [defaultRuleProcessorCEL, 'f.exists(elem_alias, elem_alias.x == "y")'],
    [defaultRuleProcessorSpEL, "f.?[x == 'y'].size() >= 1"],
    [defaultRuleProcessorJSONata, '$count($filter(f, function($v) {$v.x = "y"})) > 0'],
    [defaultRuleProcessorCypher, "any(elem_alias IN f WHERE elem_alias.x = 'y')"],
    [defaultRuleProcessorNL, "(at least one item in f x is 'y')"],
    [defaultRuleProcessorJsonLogic, { some: [{ var: 'f' }, { '==': [{ var: 'x' }, 'y'] }] }],
    [defaultRuleProcessorMongoDBQuery, { 'f.x': 'y' }],
    [
      defaultRuleProcessorElasticSearch,
      { nested: { path: 'f', query: { bool: { must: [{ term: { 'f.x': 'y' } }] } } } },
    ],
    [
      defaultRuleProcessorQdrant,
      { nested: { key: 'f', filter: { must: [{ key: 'x', match: { value: 'y' } }] } } },
    ],
  ])('support match modes w/o options (%#)', (ruleProcessor, expected) => {
    expect(ruleProcessor(some('f', x))).toEqual(expected);
  });

  it('ignore invalid regular expressions', () => {
    const invalid = { ...x, operator: 'matches', value: '(' };
    expect(defaultRuleProcessorCEL(some('f', invalid, x))).toBe(
      'f.exists(elem_alias, elem_alias.x == "y")'
    );
  });
});
