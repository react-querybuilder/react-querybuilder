/**
 * Round trips every matrix case through `formatQuery` and the corresponding parser, for every
 * format that can be imported.
 *
 * Only the equivalences below are normalized, and only for the formats that need them. Anything
 * else is a bug or belongs in `knownLossy` with a reason. Entries that start to round-trip fail,
 * so the list can't go stale.
 */

import type { ImportableFormat, MatrixCase } from '../../../../../utils/testing/formatMatrix';
import {
  formatParsers,
  matchModeCases,
  matrixCases,
  nonStrings,
  operatorsOfKind,
  optionSets,
  patternCases,
  pickCases,
  sqlOptionSets,
  valueSourceCases,
} from '../../../../../utils/testing/formatMatrix';
import type { FormatQueryOptions, RuleGroupType, RuleGroupTypeAny, RuleType } from '../../types';
import { toArray } from '../arrayUtils';
import { convertFromIC } from '../convertQuery';
import { formatQuery } from '../formatQuery';
import { isRuleGroup, isRuleGroupTypeIC } from '../isRuleGroup';
import { parseCEL } from '../parseCEL';
import { parseCypher } from '../parseCypher';
import { parseGremlin } from '../parseGremlin';
import { parseJSONata } from '../parseJSONata';
import { parseJsonLogic } from '../parseJsonLogic';
import { parseMongoDB } from '../parseMongoDB';
import { parseSPARQL } from '../parseSPARQL';
import { parseSpEL } from '../parseSpEL';
import { parseSQL } from '../parseSQL';

// ─── Normalization ───────────────────────────────────────────────────────────

interface Equivalences {
  /** `between` ↔ `>=` and `<=`; `notBetween` ↔ `<` or `>`. */
  splitRanges?: boolean;
  /** `in` ↔ `=` rules joined by "or". */
  splitLists?: boolean;
  /** Negative operators ↔ negated groups containing the positive operator. */
  negatedOperators?: boolean;
  /** `a and (b and c)` ↔ `a and b and c`. */
  flatten?: boolean;
  /** Negated empty groups match nothing. They are ignored in other formats, like empty groups. */
  negatedEmptyGroups?: boolean;
  /** Raw line terminators in patterns ↔ their escape sequences. */
  regexSource?: boolean;
  /** Field names are prefixed with `?`. */
  variablePrefix?: boolean;
}

type RuleOrGroup = RuleType | RuleGroupType;

const positiveOperators: Record<string, string> = {
  '!=': '=',
  notIn: 'in',
  notBetween: 'between',
  notNull: 'null',
  doesNotContain: 'contains',
  doesNotBeginWith: 'beginsWith',
  doesNotEndWith: 'endsWith',
  doesNotMatch: 'matches',
};

const multiValueOperators = new Set<string>(operatorsOfKind('list', 'range'));

const normalizeRule = (rule: RuleType, eq: Equivalences): RuleOrGroup => {
  const r: RuleType = { ...rule };
  if (eq.variablePrefix) {
    r.field = r.field.replace(/^\?/, '');
    if (r.valueSource === 'field' && typeof r.value === 'string')
      r.value = r.value.replace(/^\?/, '');
  }
  if (eq.regexSource && /^(?:matches|doesNotMatch)$/.test(r.operator)) {
    r.value = new RegExp(r.value).source;
  }
  if (r.match) return { ...r, value: normalizeGroup(r.value, eq) };
  if (multiValueOperators.has(r.operator)) r.value = toArray(r.value);

  if (eq.splitRanges && /between$/i.test(r.operator) && r.value.length >= 2) {
    const [lo, hi] = r.value;
    const [combinator, loOp, hiOp] =
      r.operator === 'between' ? (['and', '>=', '<='] as const) : (['or', '<', '>'] as const);
    return {
      combinator,
      rules: [
        { ...r, operator: loOp, value: lo },
        { ...r, operator: hiOp, value: hi },
      ],
    };
  }
  const positive = eq.negatedOperators && positiveOperators[r.operator];
  if (positive) {
    return simplify({
      combinator: 'and',
      not: true,
      rules: [normalizeRule({ ...r, operator: positive }, eq)],
    });
  }
  if (eq.splitLists && r.operator === 'in' && r.value.length > 0) {
    const rules = (r.value as unknown[]).map(value =>
      Object.assign({}, r, { operator: '=', value })
    );
    return simplify({ combinator: 'or', rules });
  }
  return r;
};

/** Removes wrappers that have no effect. Never drops `not`. */
const simplify = (group: RuleGroupType): RuleOrGroup => {
  if (group.rules.length !== 1) return group;
  const [child] = group.rules;
  if (!group.not) return child;
  return isRuleGroup(child) && !child.not
    ? { ...child, not: true }
    : { combinator: 'and', not: true, rules: [child] };
};

const normalizeNested = (query: RuleGroupTypeAny, eq: Equivalences): RuleOrGroup | null => {
  const rg = isRuleGroupTypeIC(query) ? convertFromIC(query) : query;
  const combinator = rg.combinator.toLowerCase();
  const rules = rg.rules.flatMap((r): RuleOrGroup[] => {
    if (r.muted) return [];
    const child = isRuleGroup(r) ? normalizeNested(r, eq) : normalizeRule(r, eq);
    if (!child) return [];
    return eq.flatten && isRuleGroup(child) && !child.not && child.combinator === combinator
      ? (child.rules as RuleOrGroup[])
      : [child];
  });
  if (rules.length === 0 && rg.not && eq.negatedEmptyGroups) {
    return { combinator: 'and', not: true, rules: [] };
  }
  return rules.length > 0
    ? simplify({ combinator, ...(rg.not ? { not: true } : {}), rules })
    : null;
};

const normalizeGroup = (query: RuleGroupTypeAny, eq: Equivalences): RuleGroupType => {
  const normalized = normalizeNested(query, eq);
  if (!normalized) return { combinator: 'and', rules: [] };
  return isRuleGroup(normalized)
    ? (normalized as RuleGroupType)
    : { combinator: 'and', rules: [normalized] };
};

// ─── Pairs ───────────────────────────────────────────────────────────────────

interface Pair {
  // oxlint-disable-next-line typescript/no-explicit-any
  parse: (input: any, parseRegex: boolean, options: FormatQueryOptions) => RuleGroupTypeAny;
  equivalences?: Equivalences;
  formatOptions?: FormatQueryOptions;
}

const common = { listsAsArrays: true, bigIntOnOverflow: true } as const;

const pairs: Record<ImportableFormat, Pair> = {
  sql: {
    parse: (sql, parseRegex, { preset }) =>
      parseSQL(sql, { ...common, parseRegex, preset, parseParameters: { prefix: '$' } }),
    // Numbers are quoted by default; unescaped wildcards are indistinguishable from the operator's
    formatOptions: { parseNumbers: true, escapeLikeWildcards: true, preset: 'postgresql' },
  },
  mongodb_query: {
    parse: (q, parseRegex) => parseMongoDB(q, { ...common, parseRegex }),
    equivalences: { negatedEmptyGroups: true },
  },
  cel: {
    parse: (q, parseRegex) => parseCEL(q, { ...common, parseRegex }),
    equivalences: { splitRanges: true, negatedOperators: true },
  },
  jsonlogic: { parse: (q, parseRegex) => parseJsonLogic(q, { ...common, parseRegex }) },
  spel: {
    parse: (q, parseRegex) => parseSpEL(q, { ...common, parseRegex }),
    equivalences: { splitRanges: true, splitLists: true, negatedOperators: true },
  },
  jsonata: {
    parse: (q, parseRegex) => parseJSONata(q, { ...common, parseRegex }),
    equivalences: { negatedOperators: true, regexSource: true },
  },
  cypher: {
    parse: (q, parseRegex) => parseCypher(q, { parseRegex }),
    equivalences: { negatedOperators: true },
  },
  gql: {
    parse: (q, parseRegex) => parseCypher(q, { parseRegex }),
    equivalences: { negatedOperators: true },
  },
  sparql: {
    parse: (q, parseRegex) => parseSPARQL(q, { bigIntOnOverflow: true, parseRegex }),
    equivalences: {
      splitRanges: true,
      negatedOperators: true,
      flatten: true,
      variablePrefix: true,
    },
  },
  gremlin: { parse: (q, parseRegex) => parseGremlin(q, { parseRegex }) },
};

const importableFormats = (Object.keys(formatParsers) as (keyof typeof formatParsers)[]).filter(
  (f): f is ImportableFormat => formatParsers[f] !== null
);

// ─── Known lossy cases ───────────────────────────────────────────────────────

/** `[reason, case names]` */
type LossyEntry = [reason: string, names: string[]];

const cases = (operators: string[], valueNames: string[]) =>
  operators.flatMap(op => valueNames.map(v => `${op} ${v}`));

const comparisons = ['=', '!=', '<'];
const ranges = operatorsOfKind('range');
const nullish = ['null', 'undefined'];
const nonFinite = ['NaN', 'Infinity', '-Infinity'];

const stringifiedNonStrings: LossyEntry = [
  'String-match operators stringify other types',
  cases(['contains'], Object.keys(nonStrings)),
];
const skippedLists: LossyEntry = [
  'Rules with an empty list are skipped by the formatter or parser',
  cases(operatorsOfKind('list'), ['empty list']),
];
const skippedRanges: LossyEntry = [
  'Rules with fewer than two bounds are skipped',
  cases(ranges, ['one bound']),
];
const sortedBounds: LossyEntry = ['Bounds are sorted', cases(ranges, ['reversed'])];
const numericBounds: LossyEntry = [
  'Numeric strings are parsed when used as bounds',
  cases(ranges, ['numeric strings', 'comma-separated string']),
];
const quotedNullish: LossyEntry = [
  'Exported as the strings "null" and "undefined"',
  cases(comparisons, nullish),
];
const roundedBigints: LossyEntry = [
  'The parser rounds integers outside the safe range',
  [...cases(comparisons, ['unsafe bigint']), ...cases(ranges, ['bigint'])],
];
const parametersAsLiterals: LossyEntry = [
  'No parameter syntax; names are exported as string literals',
  valueSourceCases.filter(c => c.name.endsWith('(parameter)')).map(c => c.name),
];
const parametersAsFields: LossyEntry = [
  'Parameters are exported the same way as fields',
  parametersAsLiterals[1],
];
const fieldComparisons = valueSourceCases.filter(c => c.name.endsWith('(field)')).map(c => c.name);
const matchModes = matchModeCases.map(c => c.name);
const matchModesIgnored: LossyEntry = [
  'Match modes are not supported; the subquery is exported as a string',
  matchModes,
];

const cypherLossy: LossyEntry[] = [
  skippedLists,
  skippedRanges,
  sortedBounds,
  roundedBigints,
  parametersAsLiterals,
  matchModesIgnored,
  ['`undefined` is exported as `null`', cases([...comparisons, 'contains'], ['undefined'])],
  ['The parser rounds integers outside the safe range', ['contains unsafe bigint']],
  [
    'Non-finite numbers are exported as identifiers, which the parser imports as strings or rejects',
    cases([...comparisons, 'contains'], nonFinite),
  ],
  ['The parser does not set `valueSource` for identifiers', fieldComparisons],
  [
    'The parser rejects the `(1 = 1)` that replaces an empty group, and with it the whole query',
    ['empty nested group', 'empty negated nested group'],
  ],
];

const knownLossy: Record<ImportableFormat, LossyEntry[]> = {
  sql: [
    stringifiedNonStrings,
    skippedLists,
    skippedRanges,
    sortedBounds,
    numericBounds,
    quotedNullish,
    ['Non-finite numbers are exported as strings', cases(comparisons, nonFinite)],
    [
      'Numeric strings are parsed (`parseNumbers: true`)',
      cases(['=', '!='], ['numeric string', 'overflowing numeric string', 'spaced numeric string']),
    ],
    [
      '`%` could come from any string-match operator; imported as "contains"',
      cases(['beginsWith', 'endsWith', 'doesNotBeginWith', 'doesNotEndWith'], ['empty']),
    ],
    [
      'Booleans are exported as strings within lists',
      cases(operatorsOfKind('list'), ['mixed types']),
    ],
    ['The parser does not support match modes', matchModes],
    [
      'The parser does not support parameters in lists',
      cases(operatorsOfKind('list'), ['(parameter)']),
    ],
    [
      'The parser does not support parameters in `LIKE` patterns',
      parametersAsLiterals[1].filter(n =>
        /^(?:contains|doesNotContain|beginsWith|endsWith) /.test(n)
      ),
    ],
  ],
  mongodb_query: [
    stringifiedNonStrings,
    skippedRanges,
    sortedBounds,
    numericBounds,
    parametersAsLiterals,
    ['Comparison with `null` is a null check', cases(['=', '!='], ['null'])],
    ['`undefined` is ignored by the parser', ['= undefined']],
    ['bigints are exported as numbers', roundedBigints[1]],
    ['The parser does not support field comparisons', fieldComparisons],
    ['Match modes are imported as dotted fields or not at all', matchModes],
    [
      'Patterns without regex syntax are exported the same as "contains"',
      cases(operatorsOfKind('regex'), [
        'plain',
        'slash',
        'single quote',
        'double quote',
        'escaped backslash',
        'LF',
        'CR',
        'CRLF',
        'U+2028',
        'escaped backslash + n',
      ]),
    ],
  ],
  cel: [
    stringifiedNonStrings,
    skippedLists,
    skippedRanges,
    sortedBounds,
    numericBounds,
    quotedNullish,
    roundedBigints,
    parametersAsFields,
    ['"none" is imported as negated "some"', ['match none']],
    [
      'The parser does not support threshold match modes',
      ['match atLeast 2', 'match atMost 2', 'match exactly 2'],
    ],
  ],
  jsonlogic: [
    skippedLists,
    skippedRanges,
    sortedBounds,
    numericBounds,
    parametersAsLiterals,
    ['Comparison with `null` is a null check', cases(['=', '!='], ['null'])],
    ['The parser ignores bigint bounds', cases(ranges, ['bigint'])],
    ['The parser ignores lists of mixed types', cases(operatorsOfKind('list'), ['mixed types'])],
    [
      'The parser assumes the first `var` is the field, but it is the second for `in`',
      ['contains (field)', 'doesNotContain (field)'],
    ],
    [
      'The parser does not support threshold match modes',
      ['match atLeast 2', 'match atMost 2', 'match exactly 2'],
    ],
  ],
  spel: [
    stringifiedNonStrings,
    skippedLists,
    skippedRanges,
    sortedBounds,
    numericBounds,
    quotedNullish,
    roundedBigints,
    parametersAsFields,
    [
      '`spel2js` treats NUL as the end of the input',
      cases(['=', '!=', ...operatorsOfKind('string')], ['NUL']),
    ],
    [
      'The parser does not support `concat`',
      fieldComparisons.filter(n => /^(?:contains|doesNotContain|beginsWith|endsWith) /.test(n)),
    ],
    ['The parser does not support match modes', matchModes],
  ],
  jsonata: [
    stringifiedNonStrings,
    skippedRanges,
    sortedBounds,
    quotedNullish,
    roundedBigints,
    parametersAsLiterals,
    ['Empty lists are imported as lists of fields', cases(operatorsOfKind('list'), ['empty list'])],
    ['The parser does not support `$substring`', ['beginsWith (field)', 'endsWith (field)']],
    ['The parser does not support match modes', matchModes],
  ],
  cypher: cypherLossy,
  gql: cypherLossy,
  sparql: [
    skippedLists,
    skippedRanges,
    sortedBounds,
    parametersAsLiterals,
    matchModesIgnored,
    [
      '`null` and `undefined` are exported as empty strings',
      cases([...comparisons, 'contains'], nullish),
    ],
    ['The parser does not set `valueSource` for variables', fieldComparisons],
  ],
  gremlin: [
    skippedLists,
    skippedRanges,
    sortedBounds,
    roundedBigints,
    parametersAsLiterals,
    matchModesIgnored,
    ['`undefined` is exported as `null`', cases([...comparisons, 'contains'], ['undefined'])],
    ['The parser rounds integers outside the safe range', ['contains unsafe bigint']],
    ['The parser ignores `NaN`', cases([...comparisons, 'contains'], ['NaN'])],
    ['The parser does not support field comparisons', fieldComparisons],
  ],
};

const lossyReasons = (format: ImportableFormat): Map<string, string> =>
  new Map(
    knownLossy[format].flatMap(([reason, names]) =>
      names.map((name): [string, string] => [name, reason])
    )
  );

const optionCases = pickCases(
  ...cases(['=', 'contains', 'beginsWith', 'endsWith'], ['LF', 'CR', 'backslash + n']),
  ...cases(
    ['=', 'beginsWith', 'endsWith'],
    ['single quote', 'trailing backslash', 'numeric string']
  ),
  '= integer',
  'contains plain',
  'in numbers',
  'in LF',
  'between ordered',
  'between reversed',
  'between numeric strings',
  'or in and',
  'nested negated or'
);

// ─── Tests ───────────────────────────────────────────────────────────────────

const regexCaseNames = new Set(patternCases.map(c => c.name));

describe.each(importableFormats)('%s round trip', format => {
  const { parse, equivalences = {}, formatOptions } = pairs[format];
  const reasons = lossyReasons(format);
  const roundTrip = (query: RuleGroupTypeAny, options: FormatQueryOptions, regex = false) => {
    const opts = { ...formatOptions, ...options };
    // oxlint-disable-next-line typescript/no-explicit-any
    const exported = formatQuery(query as RuleGroupType, { ...opts, format } as any);
    return parse(exported, regex, opts);
  };

  const importCase = ({ name, query }: MatrixCase) =>
    normalizeGroup(roundTrip(query, {}, regexCaseNames.has(name)), equivalences);

  it.each(matrixCases.filter(c => !reasons.has(c.name)))('$name', matrixCase => {
    expect(importCase(matrixCase)).toEqual(normalizeGroup(matrixCase.query, equivalences));
  });

  it.each(matrixCases.filter(c => reasons.has(c.name)))('$name (known lossy)', matrixCase => {
    let actual: RuleGroupType | undefined;
    try {
      actual = importCase(matrixCase);
    } catch {
      // `parseSQL` throws on unsupported syntax
    }
    expect(actual).not.toEqual(normalizeGroup(matrixCase.query, equivalences));
  });

  // Some options change values, so compare the first import to the second
  it.each(Object.entries({ ...optionSets, ...(format === 'sql' ? sqlOptionSets : {}) }))(
    'is stable with %s',
    (_name, options) => {
      for (const { query } of optionCases) {
        const first = roundTrip(query, options);
        const second = roundTrip(first, options);
        expect(first.rules).not.toEqual([]);
        expect(normalizeGroup(second, equivalences)).toEqual(normalizeGroup(first, equivalences));
      }
    }
  );

  it('has no unknown or duplicate lossy cases', () => {
    const names = knownLossy[format].flatMap(([, n]) => n);
    expect(new Set(names).size).toBe(names.length);
    expect(pickCases(...names)).toHaveLength(names.length);
  });
});

describe('normalization', () => {
  const a: RuleType = { field: 'a', operator: '=', value: 1 };
  const b: RuleType = { field: 'b', operator: 'notIn', value: '1, 2' };
  const all: Equivalences = {
    splitRanges: true,
    splitLists: true,
    negatedOperators: true,
    flatten: true,
  };
  const normalize = (q: RuleGroupTypeAny) => normalizeGroup(q, all);

  it('detects lost negation and combinators', () => {
    const query: RuleGroupType = { combinator: 'or', rules: [a, b] };
    expect(normalize({ ...query, not: true })).not.toEqual(normalize(query));
    expect(normalize({ ...query, combinator: 'and' })).not.toEqual(normalize(query));
    const single: RuleGroupType = { combinator: 'and', rules: [a] };
    expect(normalize({ ...single, not: true })).not.toEqual(normalize(single));
    const outer: RuleGroupType = { combinator: 'and', not: true, rules: [{ ...query, not: true }] };
    expect(normalize(outer)).not.toEqual(normalize({ ...query, not: true }));
    expect(normalize(outer)).not.toEqual(normalize({ ...outer, not: false }));
  });

  it('treats equivalent forms as equal', () => {
    expect(normalize({ combinator: 'and', rules: [b] })).toEqual({
      combinator: 'or',
      not: true,
      rules: [
        { field: 'b', operator: '=', value: '1' },
        { field: 'b', operator: '=', value: '2' },
      ],
    });
  });
});
