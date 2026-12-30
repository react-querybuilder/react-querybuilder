/**
 * Shared, **React-free** input matrix for `formatQuery` and the parsers: named values, operators,
 * group shapes, option sets, and curated combinations of them.
 *
 * Case names are stable; tests key exceptions by them. Import by relative path, not through
 * `utils/testing/index.ts` (see `queryFixtures.ts`).
 */

import type {
  DefaultOperatorName,
  ExportFormat,
  FormatQueryOptions,
  MatchConfig,
  ParseNumbersPropConfig,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleType,
  SQLPreset,
  ValueSource,
} from '../../packages/core/src/types';

// ─── Values ──────────────────────────────────────────────────────────────────

/** Characters that some languages treat as line terminators, plus near misses. */
export const controlStrings: Record<string, string> = {
  LF: 'a\nb',
  CR: 'a\rb',
  CRLF: 'a\r\nb',
  tab: 'a\tb',
  'U+2028': 'a\u2028b',
  'U+2029': 'a\u2029b',
  // Must stay distinct from the actual characters
  'backslash + n': String.raw`a\nb`,
  'backslash + r': String.raw`a\rb`,
  'backslash + LF': 'a\\\nb',
};

export const plainStrings: Record<string, string> = {
  plain: 'abc',
  empty: '',
  'single quote': `O'Brien`,
  'double quote': 'a"b',
  backslash: String.raw`a\b`,
  'trailing backslash': 'a\\',
  'trailing percent': '50%',
  underscore: 'a_b',
  dollar: '$x',
  slash: 'a/b',
  hyphen: 'a-b',
  accented: 'café',
  NUL: 'a\0b',
  'regex syntax': 'a.b*(c)[d]',
  'numeric string': '42',
  'overflowing numeric string': '1e999',
  'spaced numeric string': '- 1',
};

export const nonStrings: Record<string, unknown> = {
  integer: 42,
  zero: 0,
  negative: -7,
  decimal: 1.5,
  true: true,
  false: false,
  null: null,
  undefined,
  NaN: Number.NaN,
  Infinity: Number.POSITIVE_INFINITY,
  '-Infinity': Number.NEGATIVE_INFINITY,
  'unsafe bigint': 9007199254740993n,
};

export const lists: Record<string, unknown> = {
  'empty list': [],
  'one item': ['a'],
  strings: ['a', 'b'],
  numbers: [1, 2],
  'mixed types': ['a', 1, true],
  'items with commas': ['a,b', 'c'],
  'items with quotes': [`O'Brien`, 'a"b'],
  'comma-separated string': 'a, b',
  'empty string item': ['', 'a'],
};

export const ranges: Record<string, unknown> = {
  ordered: [1, 10],
  reversed: [10, 1],
  equal: [5, 5],
  'one bound': [1],
  'non-numeric': ['a', 'm'],
  'numeric strings': ['1', '10'],
  bigint: [9007199254740993n, 9007199254740995n],
  'comma-separated string': '1,10',
};

/** Patterns for `matches`/`doesNotMatch`. All are valid in every regex dialect. */
export const patterns: Record<string, Pick<RuleType, 'value' | 'regexFlags'>> = {
  plain: { value: 'abc' },
  anchored: { value: '^a.*b$' },
  class: { value: String.raw`\d+` },
  slash: { value: 'a/b' },
  'single quote': { value: `O'Brien` },
  'double quote': { value: 'a"b' },
  'escaped backslash': { value: String.raw`a\\b` },
  'ignore case': { value: 'abc', regexFlags: 'i' },
  LF: { value: 'a\nb' },
  CR: { value: 'a\rb' },
  CRLF: { value: 'a\r\nb' },
  'U+2028': { value: 'a\u2028b' },
  'escaped backslash + n': { value: String.raw`a\\nb` },
};

// ─── Operators, value sources, options ───────────────────────────────────────

export type OperatorKind = 'comparison' | 'string' | 'regex' | 'list' | 'range' | 'nullary';

/** Every default operator, by the kind of value it accepts. */
export const operatorKinds: Record<DefaultOperatorName, OperatorKind> = {
  '=': 'comparison',
  '!=': 'comparison',
  '<': 'comparison',
  '>': 'comparison',
  '<=': 'comparison',
  '>=': 'comparison',
  contains: 'string',
  beginsWith: 'string',
  endsWith: 'string',
  doesNotContain: 'string',
  doesNotBeginWith: 'string',
  doesNotEndWith: 'string',
  matches: 'regex',
  doesNotMatch: 'regex',
  in: 'list',
  notIn: 'list',
  between: 'range',
  notBetween: 'range',
  null: 'nullary',
  notNull: 'nullary',
};

export const operatorsOfKind = (...kinds: OperatorKind[]): DefaultOperatorName[] =>
  (Object.keys(operatorKinds) as DefaultOperatorName[]).filter(op =>
    kinds.includes(operatorKinds[op])
  );

export const valueSources = Object.keys({
  value: true,
  field: true,
  parameter: true,
  expression: true,
} satisfies Record<ValueSource, true>).filter(
  // Needs `@react-querybuilder/expr`
  vs => vs !== 'expression'
) as Exclude<ValueSource, 'expression'>[];

export const parseNumbersVariants = Object.keys({
  strict: true,
  'strict-limited': true,
  native: true,
  'native-limited': true,
  enhanced: true,
  'enhanced-limited': true,
} satisfies Record<Exclude<ParseNumbersPropConfig, boolean>, true>) as Exclude<
  ParseNumbersPropConfig,
  boolean
>[];

export const sqlPresets = Object.keys({
  ansi: true,
  sqlite: true,
  postgresql: true,
  mysql: true,
  mssql: true,
  oracle: true,
} satisfies Record<SQLPreset, true>) as SQLPreset[];

export const optionSets: Record<string, FormatQueryOptions> = {
  defaults: {},
  'parseNumbers: true': { parseNumbers: true },
  'parseNumbers: false': { parseNumbers: false },
  ...Object.fromEntries(parseNumbersVariants.map(p => [`parseNumbers: ${p}`, { parseNumbers: p }])),
  preserveValueOrder: { preserveValueOrder: true },
};

/** Additional option sets for the "sql" and "parameterized*" formats. */
export const sqlOptionSets: Record<string, FormatQueryOptions> = {
  escapeLikeWildcards: { escapeLikeWildcards: true },
  ...Object.fromEntries(sqlPresets.map(preset => [`preset: ${preset}`, { preset }])),
};

// ─── Formats ─────────────────────────────────────────────────────────────────

export type ParserName =
  | 'parseSQL'
  | 'parseCEL'
  | 'parseSpEL'
  | 'parseJSONata'
  | 'parseJsonLogic'
  | 'parseMongoDB'
  | 'parseCypher'
  | 'parseGremlin'
  | 'parseSPARQL';

export type ImportableFormat =
  | 'sql'
  | 'mongodb_query'
  | 'cel'
  | 'jsonlogic'
  | 'spel'
  | 'jsonata'
  | 'cypher'
  | 'gql'
  | 'sparql'
  | 'gremlin';

/** Every export format, and the parser that can import its output (if any). */
export const formatParsers: Record<ImportableFormat, ParserName> &
  Record<Exclude<ExportFormat, ImportableFormat>, null> = {
  json: null,
  json_without_ids: null,
  sql: 'parseSQL',
  // Same syntax as "sql"; values are separate
  parameterized: null,
  parameterized_named: null,
  // Deprecated; same query as "mongodb_query"
  mongodb: null,
  mongodb_query: 'parseMongoDB',
  cel: 'parseCEL',
  jsonlogic: 'parseJsonLogic',
  spel: 'parseSpEL',
  elasticsearch: null,
  jsonata: 'parseJSONata',
  natural_language: null,
  ldap: null,
  drizzle: null,
  tanstack_db: null,
  prisma: null,
  prisma_orm: null,
  sequelize: null,
  cypher: 'parseCypher',
  gql: 'parseCypher',
  sparql: 'parseSPARQL',
  gremlin: 'parseGremlin',
  pinecone: null,
  chroma: null,
  qdrant: null,
  weaviate: null,
  milvus: null,
  diagnostics: null,
};

// ─── Cases ───────────────────────────────────────────────────────────────────

export interface MatrixCase {
  /** Unique and stable. */
  name: string;
  query: RuleGroupTypeAny;
}

const rule = (operator: string, value: unknown, other: Partial<RuleType> = {}): RuleType => ({
  field: 'f1',
  operator,
  value,
  ...other,
});

const and = (...rules: RuleGroupType['rules']): RuleGroupType => ({ combinator: 'and', rules });

const cross = (
  operators: readonly string[],
  values: Record<string, unknown>,
  suffix = ''
): MatrixCase[] =>
  operators.flatMap(op =>
    Object.entries(values).map(([valueName, value]) => ({
      name: `${op} ${valueName}${suffix}`,
      query: and(rule(op, value)),
    }))
  );

const mapValues = <T, U>(obj: Record<string, T>, fn: (value: T) => U): Record<string, U> =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v)]));

/** Control characters with every operator that accepts a string. */
export const controlCases: MatrixCase[] = [
  ...cross(operatorsOfKind('comparison', 'string'), controlStrings),
  ...cross(
    operatorsOfKind('list'),
    mapValues(controlStrings, s => [s, 'z'])
  ),
  ...cross(
    operatorsOfKind('range'),
    mapValues(controlStrings, s => [s, 'z'])
  ),
];

export const valueCases: MatrixCase[] = [
  ...cross(['=', '!=', ...operatorsOfKind('string')], plainStrings),
  ...cross(['=', '!=', '<', 'contains'], nonStrings),
  ...cross(operatorsOfKind('list'), lists),
  ...cross(operatorsOfKind('range'), ranges),
  ...cross(operatorsOfKind('nullary'), { check: null }),
];

export const patternCases: MatrixCase[] = operatorsOfKind('regex').flatMap(op =>
  Object.entries(patterns).map(([name, { value, regexFlags }]) => ({
    name: `${op} ${name}`,
    query: and(rule(op, value, regexFlags ? { regexFlags } : {})),
  }))
);

export const valueSourceCases: MatrixCase[] = valueSources
  .filter(vs => vs !== 'value')
  .flatMap(valueSource =>
    [
      rule('=', 'f2', { valueSource }),
      rule('<', 'f2', { valueSource }),
      rule('contains', 'f2', { valueSource }),
      rule('beginsWith', 'f2', { valueSource }),
      rule('endsWith', 'f2', { valueSource }),
      rule('doesNotContain', 'f2', { valueSource }),
      rule('in', ['f2', 'f3'], { valueSource }),
      rule('notIn', ['f2', 'f3'], { valueSource }),
      rule('between', ['f2', 'f3'], { valueSource }),
      rule('notBetween', ['f2', 'f3'], { valueSource }),
    ].map(r => ({ name: `${r.operator} (${valueSource})`, query: and(r) }))
  );

const r1: RuleType = { field: 'f1', operator: '=', value: 'a' };
const r2: RuleType = { field: 'f2', operator: '=', value: 'b' };
const r3: RuleType = { field: 'f3', operator: '=', value: 'c' };
const r4: RuleType = { field: 'f4', operator: '=', value: 'd' };

const matchRule = (match: MatchConfig, value: RuleGroupTypeAny): RuleType => ({
  field: 'f1',
  operator: '=',
  match,
  value,
});

export const groupCases: MatrixCase[] = [
  { name: 'empty query', query: and() },
  { name: 'and', query: and(r1, r2, r3) },
  { name: 'or', query: { combinator: 'or', rules: [r1, r2, r3] } },
  { name: 'uppercase OR', query: { combinator: 'OR', rules: [r1, r2] } },
  { name: 'mixed case Or', query: { combinator: 'Or', rules: [r1, r2] } },
  { name: 'uppercase AND', query: { combinator: 'AND', rules: [r1, r2] } },
  { name: 'or in and', query: and(r1, { combinator: 'or', rules: [r2, r3] }) },
  { name: 'and in or', query: { combinator: 'or', rules: [r1, and(r2, r3)] } },
  { name: 'nested uppercase OR', query: and(r1, { combinator: 'OR', rules: [r2, r3] }) },
  {
    name: 'three levels',
    query: and(r1, { combinator: 'or', rules: [r2, and(r3, r4)] }),
  },
  { name: 'negated and', query: { ...and(r1, r2), not: true } },
  { name: 'negated or', query: { combinator: 'or', not: true, rules: [r1, r2] } },
  { name: 'negated single rule', query: { ...and(r1), not: true } },
  { name: 'nested negated and', query: and(r1, { ...and(r2, r3), not: true }) },
  {
    name: 'nested negated or',
    query: and(r1, { combinator: 'or', not: true, rules: [r2, r3] }),
  },
  {
    name: 'negated in or',
    query: { combinator: 'or', rules: [r1, { ...and(r2, r3), not: true }] },
  },
  {
    name: 'double negation',
    query: { combinator: 'and', not: true, rules: [r1, { ...and(r2, r3), not: true }] },
  },
  { name: 'empty nested group', query: and(r1, and(), r2) },
  { name: 'empty negated nested group', query: and(r1, { ...and(), not: true }, r2) },
  { name: 'muted rule', query: and(r1, { ...r2, muted: true }, r3) },
  { name: 'muted group', query: and(r1, { ...and(r2, r3), muted: true }, r4) },
  { name: 'between in or', query: { combinator: 'or', rules: [rule('between', [1, 10]), r2] } },
  {
    name: 'notBetween in and',
    query: and(rule('notBetween', [1, 10]), r2),
  },
  { name: 'in in and', query: and(rule('in', ['a', 'b']), r2) },
  { name: 'notIn in or', query: { combinator: 'or', rules: [rule('notIn', ['a', 'b']), r2] } },
  { name: 'IC and', query: { rules: [r1, 'and', r2, 'and', r3] } },
  { name: 'IC or', query: { rules: [r1, 'or', r2, 'or', r3] } },
  { name: 'IC mixed', query: { rules: [r1, 'and', r2, 'or', r3] } },
  { name: 'IC uppercase', query: { rules: [r1, 'AND', r2, 'OR', r3] } },
  { name: 'IC negated', query: { not: true, rules: [r1, 'and', r2] } },
  { name: 'IC nested', query: { rules: [r1, 'and', { rules: [r2, 'or', r3] }] } },
];

export const matchModeCases: MatrixCase[] = [
  { name: 'match all', query: and(matchRule({ mode: 'all' }, and(r2))) },
  { name: 'match some', query: and(matchRule({ mode: 'some' }, and(r2))) },
  { name: 'match none', query: and(matchRule({ mode: 'none' }, and(r2))) },
  {
    name: 'match atLeast 2',
    query: and(matchRule({ mode: 'atLeast', threshold: 2 }, and(r2))),
  },
  { name: 'match atMost 2', query: and(matchRule({ mode: 'atMost', threshold: 2 }, and(r2))) },
  {
    name: 'match exactly 2',
    query: and(matchRule({ mode: 'exactly', threshold: 2 }, and(r2))),
  },
  {
    name: 'nested match',
    query: and(matchRule({ mode: 'some' }, and(matchRule({ mode: 'all' }, and(r2))))),
  },
  {
    name: 'match with LF',
    query: and(matchRule({ mode: 'some' }, and({ ...r2, value: controlStrings.LF }))),
  },
];

export const matrixCases: MatrixCase[] = [
  ...controlCases,
  ...valueCases,
  ...patternCases,
  ...valueSourceCases,
  ...groupCases,
  ...matchModeCases,
];

/** Look up cases by name; throws on unknown names so typos can't silently skip a case. */
export const pickCases = (...names: string[]): MatrixCase[] =>
  names.map(name => {
    const found = matrixCases.find(c => c.name === name);
    if (!found) throw new Error(`Unknown matrix case: ${name}`);
    return found;
  });
