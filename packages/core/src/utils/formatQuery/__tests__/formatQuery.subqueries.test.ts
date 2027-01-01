/* @vitest-environment node */

import { getOperators } from 'drizzle-orm';
import { PgDialect, pgTable, text } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import type {
  Field,
  FormatQueryOptions,
  FullField,
  RuleGroupType,
  RuleProcessor,
  RuleType,
} from '../../../types';
import { isRuleGroup } from '../../isRuleGroup';
import { getOption } from '../../optGroupUtils';
import { defaultRuleGroupProcessorCEL } from '../defaultRuleGroupProcessorCEL';
import { defaultRuleProcessorCEL } from '../defaultRuleProcessorCEL';
import { defaultRuleProcessorCypher } from '../defaultRuleProcessorCypher';
import { defaultRuleProcessorDrizzle } from '../defaultRuleProcessorDrizzle';
import { defaultRuleProcessorElasticSearch } from '../defaultRuleProcessorElasticSearch';
import { defaultRuleProcessorJSONata } from '../defaultRuleProcessorJSONata';
import { defaultRuleProcessorJsonLogic } from '../defaultRuleProcessorJsonLogic';
import { defaultRuleProcessorMongoDB } from '../defaultRuleProcessorMongoDB';
import { defaultRuleProcessorMongoDBQuery } from '../defaultRuleProcessorMongoDBQuery';
import { defaultRuleProcessorNL } from '../defaultRuleProcessorNL';
import { defaultRuleProcessorParameterized } from '../defaultRuleProcessorParameterized';
import { defaultRuleProcessorQdrant } from '../defaultRuleProcessorQdrant';
import { defaultRuleProcessorSpEL } from '../defaultRuleProcessorSpEL';
import { defaultRuleProcessorSQL } from '../defaultRuleProcessorSQL';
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
  ];
  const matches: RuleType['match'][] = [
    { mode: 'all' },
    { mode: 'none' },
    { mode: 'some' },
    { mode: 'atLeast', threshold: 2 },
  ];

  it.each(formats)('omit the match rule (%s)', fmt => {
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
  });

  it.each(formats)('omit the match rule if the whole subquery is muted (%s)', fmt => {
    const a: RuleType = { field: 'a', operator: '=', value: 'b' };
    const rule = { ...some('f'), value: { ...group(x), muted: true } };
    expect(format(group(a, rule), fmt)).toEqual(format(group(a), fmt));
  });

  // These don't have a fallback expression
  it.each(['jsonlogic', 'elasticsearch', 'qdrant', 'drizzle'] as const)(
    'omit the match rule if originally empty (%s)',
    fmt => {
      const a: RuleType = { field: 'a', operator: '=', value: 'b' };
      for (const match of matches) {
        const rule = { ...some('f'), match };
        expect(format(group(a, rule), fmt)).toEqual(format(group(a), fmt));
      }
    }
  );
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

describe('field data in subqueries', () => {
  const field = (name: string, props: Partial<FullField> = {}): Field => ({
    name,
    label: name,
    ...props,
  });
  const number = { inputType: 'number' };
  const parseNumbers = 'strict-limited';

  describe.each(formats)('%s', fmt => {
    /** Asserts that `z` is exported as a number (or not) */
    const expectNumber = (fields: Field[], nest: (r: RuleType) => RuleType, isNumber = true) =>
      expect(format(group(nest(z)), fmt, { parseNumbers, fields })).toEqual(
        format(group(nest(z)), fmt, { fields, parseNumbers: isNumber })
      );
    const inF = (r: RuleType) => some('f', x, r);
    const inG = (r: RuleType) => some('f', x, some('g', x, r));

    it('uses `subproperties`, then the full name, then the bare name', () => {
      expectNumber([field('f', { subproperties: [field('z', number)] })], inF);
      expectNumber([field('f'), field('f.z', number), field('z')], inF);
      expectNumber([field('f'), field('z', number)], inF);
      expectNumber([field('f', { subproperties: [field('z')] }), field('f.z', number)], inF, false);
      expectNumber([field('f'), field('f.z'), field('z', number)], inF, false);
      expectNumber([field('f', number)], inF, false);
    });

    it('supports option groups and options w/o a `name`', () => {
      const subproperties = [
        { label: 'Group', options: [{ value: 'z', label: 'Z', inputType: 'number' }] },
      ] as unknown as FullField['subproperties'];
      expectNumber([field('f', { subproperties })], inF);
    });

    it('supports multiple levels', () => {
      const g = field('g', { subproperties: [field('z', number)] });
      expectNumber([field('f', { subproperties: [g] })], inG);
      expectNumber([field('f'), field('g', { subproperties: [field('z', number)] })], inG);
      expectNumber([field('f'), field('f.g.z', number), field('z')], inG);
      expectNumber(
        // Properties of outer arrays aren't available
        [field('f', { subproperties: [field('g'), field('z', number)] }), field('z')],
        inG,
        false
      );
    });

    it('uses the `inputType` of the specific subfield', () => {
      const fields = [field('f', { subproperties: [field('x', number), field('z')] })];
      const xFive = { ...x, value: '5' };
      const actual = format(group(some('f', xFive, z)), fmt, { parseNumbers, fields });
      const expected = format(group(some('f', xFive, { ...z, value: 'str' })), fmt, {
        parseNumbers: true,
        fields,
      });
      expect(JSON.stringify(actual)).toBe(JSON.stringify(expected).replace('str', '5'));
    });

    it('uses validators', () => {
      const invalid = field('z', { validator: () => false });
      const withSubfields = (...subproperties: Field[]) => ({
        fields: [field('f', { subproperties }), invalid],
      });
      const w = { ...x, value: 'w' };
      expect(format(group(some('f', x, z, w)), fmt, withSubfields(field('x'), invalid))).toEqual(
        format(group(some('f', x, w)), fmt, withSubfields(field('x')))
      );
      // `subproperties` take precedence even if they don't have a validator
      expect(format(group(some('f', x, z)), fmt, withSubfields(field('z')))).toEqual(
        format(group(some('f', x, z)), fmt, {
          fields: [field('f', { subproperties: [field('z')] })],
        })
      );
    });

    it('passes subfield data to `getParameters`', () => {
      const seen: unknown[] = [];
      const p: RuleType = { ...z, valueSource: 'parameter' };
      const sub = field('z', { datatype: 'sub' });
      format(group(some('f', p)), fmt, {
        fields: [field('f', { subproperties: [sub] }), field('z')],
        getParameters: (name, _op, misc) => {
          seen.push([name, misc?.fieldData.datatype]);
          return [];
        },
      });
      expect(seen).toContainEqual(['z', 'sub']);
      expect(new Set(seen.map(s => JSON.stringify(s))).size).toBe(1);
    });
  });

  it.each(formats.filter(f => f !== 'qdrant'))(
    'uses the array field for elements w/o properties, except its validator (%s)',
    fmt => {
      const element = { ...z, field: '' };
      const fields = [field('f', { ...number, validator: r => isRuleGroup(r.value) })];
      expect(format(group(some('f', element, element)), fmt, { parseNumbers, fields })).toEqual(
        format(group(some('f', element, element)), fmt, { parseNumbers: true })
      );
    }
  );

  it('uses configuration for elements w/o properties', () => {
    const element = { ...z, field: '' };
    const fields = [
      { ...field('f'), subproperties: [{ name: '', label: 'value', inputType: 'number' }] },
    ];
    expect(format(group(some('f', element)), 'cel', { parseNumbers, fields })).toBe(
      'f.exists(elem_alias, elem_alias == 5)'
    );
    expect(format(group(some('f', element)), 'natural_language', { parseNumbers, fields })).toBe(
      '(for at least one item in f, value is 5)'
    );
  });

  it.each<[Format, unknown, unknown]>([
    ['cel', 'f.all(elem_alias, elem_alias.z == 5)', '1 == 1'],
    ['spel', 'f.?[z == 5].size() == f.size()', '1 == 1'],
    ['jsonata', '$count($filter(f, function($v) {$v.z = 5})) = $count(f)', '(1 = 1)'],
    ['cypher', 'all(elem_alias IN f WHERE elem_alias.z = 5)', '(1 = 1)'],
    ['jsonlogic', { and: [{ all: [{ var: 'f' }, { '==': [{ var: 'z' }, 5] }] }] }, false],
    ['natural_language', '(for every item in f, Zed is 5)', '1 is 1'],
  ])('applies to single-rule subqueries (%s)', (fmt, asNumber, invalid) => {
    const opts = (props: Partial<FullField>) => ({
      parseNumbers: 'strict-limited' as const,
      fields: [field('f', { subproperties: [field('z', { label: 'Zed', ...props })] })],
    });
    expect(format(group(all('f', z)), fmt, opts(number))).toEqual(asNumber);
    expect(format(group(all('f', z)), fmt, opts({ validator: () => false }))).toEqual(invalid);
  });

  it("doesn't use the array field's `inputType` in single-rule subqueries (jsonlogic)", () => {
    expect(
      format(group(some('f', z)), 'jsonlogic', { parseNumbers, fields: [field('f', number)] })
    ).toEqual({ and: [{ some: [{ var: 'f' }, { '==': [{ var: 'z' }, '5'] }] }] });
  });

  it('uses labels of subfields and outer fields (natural_language)', () => {
    const fields = [
      field('f', { label: 'F', subproperties: [field('x', { label: 'Sub X' }), field('g')] }),
      field('x', { label: 'X' }),
      field('a', { label: 'A' }),
    ];
    const xIs = (value: string): RuleType => ({ ...x, value, valueSource: 'field' });
    const fmt = 'natural_language';
    expect(format(group(some('f', xIs('a'))), fmt, { fields })).toBe(
      '(for at least one item in F, Sub X is the same as the value in A)'
    );
    expect(format(group(some('f', xIs('x'))), fmt, { fields })).toBe(
      '(for at least one item in F, Sub X is the same as the value in Sub X)'
    );
    expect(format(group(some('f', some('g', xIs('x')))), fmt, { fields })).toBe(
      '(for at least one item in F, (at least one item in g X is the same as the value in X))'
    );
  });
});

describe('params in subqueries', () => {
  const a: RuleType = { field: 'a', operator: '=', value: 'a' };
  const inner = (value: unknown, operator = '='): RuleType => ({ field: 'x', operator, value });
  const deep = group(
    a,
    some('f', inner('b'), some('g', inner('c'), inner(['d', 'e'], 'in')), inner('f')),
    { combinator: 'or', rules: [some('f', inner(['g', 'h'], 'between')), inner('i')] },
    { ...a, value: 'j' }
  );
  const letters = [...'abcdefghij'];

  it.each([
    [{}, '$'],
    [{ paramPrefix: '@p' }, '@p'],
    [{ paramPrefix: ':' }, ':'],
  ] as const)('are numbered consecutively (%o)', (options, prefix) => {
    const { sql, params } = formatQuery(deep, {
      format: 'parameterized',
      preset: 'postgresql',
      ...options,
    });
    expect(params).toEqual(letters);
    expect(sql.split(/[ (),]/).filter(s => s.startsWith(prefix))).toEqual(
      letters.map((_, i) => `${prefix}${i + 1}`)
    );
  });

  it('are numbered consecutively (exact output)', () => {
    expect(
      formatQuery(group(a, some('f', inner('y')), a), {
        format: 'parameterized',
        preset: 'postgresql',
      })
    ).toEqual({
      sql: '("a" = $1 and exists (select 1 from unnest("f") as "elem_alias" where ("elem_alias" = $2)) and "a" = $3)',
      params: ['a', 'y', 'a'],
    });
  });

  it('remain unnumbered w/o `numberedParams`', () => {
    const { sql, params } = formatQuery(deep, {
      format: 'parameterized',
      preset: 'postgresql',
      numberedParams: false,
    });
    expect(params).toEqual(letters);
    expect(sql.match(/\?/g)).toHaveLength(letters.length);
  });

  it.each([
    {},
    { paramPrefix: ':' },
    { paramsKeepPrefix: true },
    { paramPrefix: '@', paramsKeepPrefix: true },
  ])('have unique names (%o)', options => {
    const { sql, params } = formatQuery(deep, {
      format: 'parameterized_named',
      preset: 'postgresql',
      ...options,
    });
    const prefix = options.paramPrefix ?? '$';
    const names = sql.split(/[ (),]/).filter(s => s.startsWith(prefix));
    expect(names.map(n => params[options.paramsKeepPrefix ? n : n.slice(1)])).toEqual(letters);
    expect(Object.keys(params)).toHaveLength(letters.length);
  });

  it('have unique names w/ custom rule processors', () => {
    const query = group(some('f', inner('b'), inner('c')), some('f', inner('d')), a);
    const base = { format: 'parameterized_named', preset: 'postgresql' } as const;
    // Named w/o `getNextNamedParam`
    const seen: unknown[] = [];
    const { params } = formatQuery(query, {
      ...base,
      ruleProcessor: (rule, opts, meta) => {
        seen.push(opts?.fieldParamNames);
        return rule.value === 'b'
          ? { sql: 'b = :elem_alias_1', params: { elem_alias_1: 'b' } }
          : defaultRuleProcessorParameterized(rule, opts, meta);
      },
    });
    expect(params).toEqual({ elem_alias_1: 'b', elem_alias_2: 'c', elem_alias_3: 'd', a_1: 'a' });
    expect(seen.at(-1)).toEqual({ elem_alias: ['elem_alias_2', 'elem_alias_3'] });

    // Replaces `getNextNamedParam`
    let n = 0;
    expect(
      formatQuery(query, {
        ...base,
        ruleProcessor: (rule, opts, meta) =>
          defaultRuleProcessorParameterized(
            rule,
            { ...opts, getNextNamedParam: () => `p${++n}` },
            meta
          ),
      }).params
    ).toEqual({ p1: 'b', p2: 'c', p3: 'd', p4: 'a' });
  });
});

describe('custom rule processors that copy rules', () => {
  const ruleProcessors: Record<Format, RuleProcessor> = {
    sql: defaultRuleProcessorSQL,
    parameterized: defaultRuleProcessorParameterized,
    parameterized_named: defaultRuleProcessorParameterized,
    mongodb: defaultRuleProcessorMongoDB,
    mongodb_query: defaultRuleProcessorMongoDBQuery,
    cel: defaultRuleProcessorCEL,
    spel: defaultRuleProcessorSpEL,
    jsonata: defaultRuleProcessorJSONata,
    jsonlogic: defaultRuleProcessorJsonLogic,
    elasticsearch: defaultRuleProcessorElasticSearch,
    natural_language: defaultRuleProcessorNL,
    cypher: defaultRuleProcessorCypher,
    drizzle: defaultRuleProcessorDrizzle,
    qdrant: defaultRuleProcessorQdrant,
  };
  const named = (name: string, props: Partial<FullField> = {}) => ({ name, label: name, ...props });
  const number = { inputType: 'number' };
  const deep = group(some('f', x, some('g', x, some('h', z, x))));

  it.each(formats)('look up nested fields by full name (%s)', fmt => {
    const options = { fields: [named('f'), named('f.g.h.z', number), named('z')] };
    const ruleProcessor: RuleProcessor = (rule, opts, meta) =>
      ruleProcessors[fmt]({ ...rule }, { ...opts }, meta);
    const actual = format(deep, fmt, { ...options, parseNumbers: 'strict-limited', ruleProcessor });
    expect(actual).toEqual(format(deep, fmt, { ...options, parseNumbers: true }));
    expect(actual).not.toEqual(format(deep, fmt, options));
  });

  it("don't use properties of outer arrays (natural_language)", () => {
    const g = named('g');
    const fields = [
      named('f', { subproperties: [g, named('z', { label: 'Outer' })] as FullField[] }),
    ];
    expect(
      format(group(some('f', some('g', z))), 'natural_language', {
        fields,
        ruleProcessor: (rule, opts) => defaultRuleProcessorNL({ ...rule }, opts),
      })
    ).toBe("(for at least one item in f, (at least one item in g z is '5'))");
  });

  it('receive the original rule processor', () => {
    const seen = new Set<unknown>();
    const ruleProcessor: RuleProcessor = (rule, opts) => {
      seen.add(opts?.ruleProcessor);
      return defaultRuleProcessorCEL(rule, opts);
    };
    format(deep, 'cel', { ruleProcessor });
    expect([...seen]).toEqual([ruleProcessor]);
  });
});

describe('field data passed to custom rule processors', () => {
  it('has the original names and labels (cypher)', () => {
    const seen: unknown[] = [];
    const subproperties = [{ name: 'x', label: 'X' }] as FullField[];
    format(group(some('f', x, { ...x, field: '' })), 'cypher', {
      fields: [{ name: 'f', label: 'Items', subproperties }],
      ruleProcessor: (rule, opts) => {
        const { value, label } = opts?.fieldData ?? {};
        seen.push([rule.field, value, label, getOption(opts!.fields!, rule.field)?.name]);
        return defaultRuleProcessorCypher(rule, opts);
      },
    });
    expect(seen).toEqual([
      ['f', 'f', 'Items', 'f'],
      ['elem_alias.x', 'x', 'X', undefined],
      ['elem_alias', 'f', 'Items', undefined],
    ]);
  });

  it('is prepared once per subquery', () => {
    const countReads = (ruleCount: number) => {
      let reads = 0;
      const sub = {
        label: 'X',
        value: 'x',
        get name() {
          reads++;
          return 'x';
        },
      };
      format(group(some('f', ...Array.from({ length: ruleCount }, () => x))), 'cel', {
        fields: [{ name: 'f', label: 'f', subproperties: [sub] }],
      });
      return reads;
    };
    expect(countReads(50)).toBe(countReads(1));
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

describe.each(['json', 'json_without_ids'] as const)('"%s" subquery parseNumbers', fmt => {
  const query: RuleGroupType = group(
    some('f', { field: 'x', operator: '=', value: '1' }, some('y', x, z), {
      field: '',
      operator: 'in',
      value: '2,3',
    })
  );
  const values = (parseNumbers: FormatQueryOptions['parseNumbers']) => {
    const rg = JSON.parse(
      formatQuery(query, {
        format: fmt,
        parseNumbers,
        fields: [
          {
            name: 'f',
            label: 'f',
            inputType: 'number',
            subproperties: [
              { name: 'x', label: 'x', inputType: 'number' },
              { name: 'y', label: 'y', subproperties: [{ name: 'z', label: 'z' }] },
            ],
          },
        ],
      })
    );
    const [a, b, c] = rg.rules[0].value.rules;
    return [a.value, b.value.rules[1].value, c.value];
  };

  it('parses subquery values', () => {
    expect(values(true)).toStrictEqual([1, 5, [2, 3]]);
  });

  it('resolves subfields for limited methods', () => {
    expect(values('strict-limited')).toStrictEqual([1, '5', [2, 3]]);
  });
});
