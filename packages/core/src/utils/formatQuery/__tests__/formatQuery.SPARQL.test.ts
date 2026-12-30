import { defaultPlaceholderFieldName, defaultPlaceholderOperatorName } from '../../../defaults';
import type { RuleGroupType, RuleGroupTypeIC, RuleProcessor, RuleType } from '../../../types';
import { add } from '../../queryTools';
import { defaultRuleProcessorSPARQL } from '../defaultRuleProcessorSPARQL';
import { formatQuery } from '../formatQuery';
import {
  getValidationTestData,
  query,
  queryAllOperators,
  queryAllOperatorsRandomCase,
  queryForNumberParsing,
  queryIC,
  queryWithMatchModes,
  queryWithValueSourceField,
  testQueryDQ,
  testQuerySQ,
} from '../formatQueryTestUtils';
import {
  caseInsensitiveBeginsWithQuery,
  caseInsensitiveContainsQuery,
  caseInsensitiveEqualsQuery,
  regexNegationQuery,
  regexQuery,
  sparqlGraphProcessor,
  sparqlTypedLiteralProcessor,
} from './graphTestUtils';

const sparqlString = `!BOUND(?firstName) && BOUND(?lastName) && ?firstName IN ("Test", "This") && ?lastName NOT IN ("Test", "This") && ?firstName >= "Test" && ?firstName <= "This" && ?firstName >= "Test" && ?firstName <= "This" && (?lastName < "Test" || ?lastName > "This") && ?age >= "12" && ?age <= "14" && ?age = "26" && ?isMusician = "true"^^xsd:boolean && ?isLucky = "false"^^xsd:boolean && !(?gender = "M" || ?job != "Programmer" || CONTAINS(?email, "@")) && (!CONTAINS(?lastName, "ab") || STRSTARTS(?job, "Prog") || STRENDS(?email, "com") || !STRSTARTS(?job, "Man") || !STRENDS(?email, "fr")) && ?invalid invalid ""`;
const sparqlStringForValueSourceField = `!BOUND(?firstName) && BOUND(?lastName) && ?firstName IN (?middleName, ?lastName) && ?lastName NOT IN (?middleName, ?lastName) && ?firstName >= ?middleName && ?firstName <= ?lastName && ?firstName >= ?middleName && ?firstName <= ?lastName && (?lastName < ?middleName || ?lastName > ?lastName) && ?age = ?iq && ?isMusician = ?isCreative && !(?gender = ?someLetter || ?job != ?isBetweenJobs || CONTAINS(?email, ?atSign)) && (!CONTAINS(?lastName, ?firstName) || STRSTARTS(?job, ?jobPrefix) || STRENDS(?email, ?dotCom) || !STRSTARTS(?job, ?hasNoJob) || !STRENDS(?email, ?isInvalid))`;

it('formats SPARQL correctly', () => {
  const sparqlQuery = add(query, { field: 'invalid', operator: 'invalid', value: '' }, []);
  expect(formatQuery(sparqlQuery, 'sparql')).toBe(sparqlString);
  expect(formatQuery(queryWithValueSourceField, 'sparql')).toBe(sparqlStringForValueSourceField);
});

it('handles operator case variations', () => {
  expect(formatQuery(queryAllOperators, 'sparql')).toBe(
    formatQuery(queryAllOperatorsRandomCase, 'sparql')
  );
});

it('escapes quotes when appropriate', () => {
  expect(formatQuery(testQuerySQ, 'sparql')).toBe(`?f1 = "Te'st"`);
  expect(formatQuery(testQueryDQ, 'sparql')).toBe(`?f1 = "Te\\"st"`);
});

it('independent combinators', () => {
  expect(formatQuery(queryIC, 'sparql')).toBe(
    `?firstName = "Test" && ?middleName = "Test" || ?lastName = "Test"`
  );

  expect(
    formatQuery(
      { rules: [{ field: 'field', operator: '=', value: '' }, 'and', { rules: [] }] },
      'sparql'
    )
  ).toBe(`?field = "" && 1 = 1`);
});

it('handles parseNumbers', () => {
  expect(formatQuery(queryForNumberParsing, { format: 'sparql', parseNumbers: true })).toBe(
    `?f > "NaN" && ?f = 0 && ?f = 0 && ?f = 0 && (?f < 1.5 || ?f > 1.5) && ?f IN (0, 1, 2) && ?f IN (0, 1, 2) && ?f IN (0, "abc", 2) && ?f >= 0 && ?f <= 1 && ?f >= 0 && ?f <= 1 && ?f >= 0 && ?f <= "abc" && ?f >= "{}" && ?f <= "{}"`
  );
});

describe('validation', () => {
  const validationResults: Record<string, string> = {
    'should invalidate sparql': '1 = 1',
    'should invalidate sparql even if fields are valid': '1 = 1',
    'should invalidate sparql rule by validator function': `?field2 = ""`,
    'should invalidate sparql rule specified by validationMap': `?field2 = ""`,
    'should invalidate sparql outermost group': '1 = 1',
    'should invalidate sparql inner group': '1 = 1',
    'should convert sparql inner group with no rules to fallbackExpression': `?field = "" && 1 = 1`,
    'should invalidate sparql following combinator of first rule': `?field2 = "" || ?field3 = ""`,
    'should invalidate sparql preceding combinator of non-first rule': `?field = "" || ?field3 = ""`,
  };

  for (const vtd of getValidationTestData('sparql')) {
    if (validationResults[vtd.title] !== undefined) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toBe(validationResults[vtd.title]);
      });
    }
  }
});

it('handles null, bigint, and <> operator values', () => {
  expect(
    formatQuery(
      {
        combinator: 'and',
        rules: [
          { field: 'f', operator: '=', value: null },
          { field: 'f', operator: '<>', value: 'x' },
          { field: 'f', operator: '=', value: BigInt(42) },
        ],
      },
      'sparql'
    )
  ).toBe(`?f = "" && ?f != "x" && ?f = 42`);
});

it('handles SPARQL variable refs, URIs, and prefixed names', () => {
  expect(
    formatQuery(
      {
        combinator: 'and',
        rules: [
          { field: 'f', operator: '=', value: '?x' },
          { field: 'f', operator: '=', value: '<http://example.org>' },
          { field: 'f', operator: '=', value: 'rdf:type' },
        ],
      },
      'sparql'
    )
  ).toBe(`?f = ?x && ?f = <http://example.org> && ?f = rdf:type`);
});

it('quotes strings that only resemble variable refs, IRIs, or prefixed names', () => {
  const fq = (value: unknown, operator = '=') =>
    formatQuery({ combinator: 'and', rules: [{ field: 'f', operator, value }] }, 'sparql');

  for (const value of [
    '10:30',
    'http://x.org/y',
    'mailto:a@b.c',
    'Note: x',
    '_:b',
    'ex:a.',
    'a:b) || (1 = 1',
    '? || true',
    '?',
    '?x = 1',
    '<x> || <y>',
    '< 1 || 1 = 1',
    '?ª',
    '?a-b',
    '<urn:a b>',
    '<urn:a\u0001b>',
    // Escapes that decode to characters not allowed in IRIs
    String.raw`<urn:\u003E || true || ?a = <urn:b>`,
    String.raw`<urn:\u003E>`,
    String.raw`<urn:\u0020>`,
    String.raw`<urn:\U0000003e>`,
    String.raw`<urn:\u005Cu003E>`,
    String.raw`<urn:\uD800>`,
    String.raw`<urn:\U00110000>`,
    String.raw`<urn:\u00>`,
  ]) {
    expect(fq(value)).toBe(`?f = "${value.replaceAll('\\', String.raw`\\`)}"`);
    expect(fq([value], 'in')).toBe(`?f IN ("${value.replaceAll('\\', String.raw`\\`)}")`);
  }
  expect(fq('a:b" || 1 = 1 || "')).toBe(String.raw`?f = "a:b\" || 1 = 1 || \""`);

  for (const value of [
    '?été',
    '<>',
    '<urn:a:b>',
    ':a',
    'ex:',
    'my-ns.x:a.b-c',
    'ex:a%20b',
    String.raw`ex:a\/b`,
    '?a·b',
    '?cafe\u0301',
    '?\u{10400}',
    'ex:a·b',
    'ex:cafe\u0301',
    'e·x:a',
    '<urn:a\u00A0b>',
    '<urn:a\u0085b>',
  ]) {
    expect(fq(value)).toBe(`?f = ${value}`);
  }

  // Escaped IRIs are decoded
  expect(fq(String.raw`<urn:\u0061>`)).toBe('?f = <urn:a>');
  expect(fq(String.raw`<urn:\U0001F600>`)).toBe('?f = <urn:\u{1F600}>');
});

it('handles empty notin and short notBetween', () => {
  expect(
    formatQuery(
      {
        combinator: 'and',
        rules: [
          { field: 'f', operator: 'notin', value: [] },
          { field: 'f', operator: 'notBetween', value: 'a' },
          { field: 'g', operator: '=', value: 'ok' },
        ],
      },
      'sparql'
    )
  ).toBe(`?g = "ok"`);
});

describe('ruleProcessor', () => {
  const queryForRuleProcessor: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'custom_operator', value: 'v1' },
      { field: 'f2', operator: '=', value: 'v2' },
    ],
  };

  it('handles custom SPARQL rule processor', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? r.operator : defaultRuleProcessorSPARQL(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'sparql', ruleProcessor })).toBe(
      `custom_operator && ?f2 = "v2"`
    );
  });

  it('handles custom SPARQL rule processor returning false', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? false : defaultRuleProcessorSPARQL(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'sparql', ruleProcessor })).toBe(
      `?f2 = "v2"`
    );
  });

  it('handles custom SPARQL rule processor returning empty string', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? '' : defaultRuleProcessorSPARQL(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'sparql', ruleProcessor })).toBe(
      `?f2 = "v2"`
    );
  });
});

it('skips rules with placeholder field, operator, or value', () => {
  expect(
    formatQuery(
      {
        combinator: 'and',
        rules: [
          { field: defaultPlaceholderFieldName, operator: '=', value: 'v1' },
          { field: 'f2', operator: defaultPlaceholderOperatorName, value: 'v2' },
          { field: 'f3', operator: '=', value: 'PLACEHOLDER' },
          { field: 'f4', operator: '=', value: 'v4' },
        ],
      },
      { format: 'sparql', placeholderValueName: 'PLACEHOLDER' }
    )
  ).toBe(`?f4 = "v4"`);
});

it('returns empty string for invalid inner group', () => {
  expect(
    formatQuery(
      {
        id: 'root',
        combinator: 'and',
        rules: [
          { field: 'f1', operator: '=', value: 'v1' },
          { id: 'inner', combinator: 'and', rules: [{ field: 'f2', operator: '=', value: 'v2' }] },
        ],
      },
      { format: 'sparql', validator: () => ({ inner: false }) }
    )
  ).toBe(`?f1 = "v1"`);
});

describe('regex (custom ruleProcessor)', () => {
  it('matchesRegex', () => {
    expect(
      formatQuery(regexQuery('?'), { format: 'sparql', ruleProcessor: sparqlGraphProcessor })
    ).toBe(`REGEX(?madeUpName, ".*man$")`);
  });

  it('doesNotMatchRegex', () => {
    expect(
      formatQuery(regexNegationQuery('?'), {
        format: 'sparql',
        ruleProcessor: sparqlGraphProcessor,
      })
    ).toBe(`!REGEX(?madeUpName, "^S.*")`);
  });
});

describe('typed literals (custom ruleProcessor)', () => {
  const fields = [
    { name: '?age', label: 'Age', inputType: 'number' as const },
    { name: '?birthDate', label: 'Birth Date', inputType: 'date' as const },
    { name: '?timestamp', label: 'Timestamp', inputType: 'datetime-local' as const },
  ];

  it('emits xsd:integer for integer values', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: '?age', operator: '>', value: '42' }] },
        { format: 'sparql', ruleProcessor: sparqlTypedLiteralProcessor, fields }
      )
    ).toBe(`?age > "42"^^xsd:integer`);
  });

  it('emits xsd:decimal for decimal values', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: '?age', operator: '=', value: '3.14' }] },
        { format: 'sparql', ruleProcessor: sparqlTypedLiteralProcessor, fields }
      )
    ).toBe(`?age = "3.14"^^xsd:decimal`);
  });

  it('emits xsd:date for date fields', () => {
    expect(
      formatQuery(
        {
          combinator: 'and',
          rules: [{ field: '?birthDate', operator: '>=', value: '2000-01-15' }],
        },
        { format: 'sparql', ruleProcessor: sparqlTypedLiteralProcessor, fields }
      )
    ).toBe(`?birthDate >= "2000-01-15"^^xsd:date`);
  });

  it('emits xsd:dateTime for datetime-local fields', () => {
    expect(
      formatQuery(
        {
          combinator: 'and',
          rules: [{ field: '?timestamp', operator: '<', value: '2024-01-15T10:30:00' }],
        },
        { format: 'sparql', ruleProcessor: sparqlTypedLiteralProcessor, fields }
      )
    ).toBe(`?timestamp < "2024-01-15T10:30:00"^^xsd:dateTime`);
  });

  it('falls back to default for string fields', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: '?name', operator: '=', value: 'Steve' }] },
        { format: 'sparql', ruleProcessor: sparqlTypedLiteralProcessor }
      )
    ).toBe(`?name = "Steve"`);
  });
});

describe('case-insensitive (custom ruleProcessor)', () => {
  it('equalsIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveEqualsQuery('?'), {
        format: 'sparql',
        ruleProcessor: sparqlGraphProcessor,
      })
    ).toBe(`LCASE(?firstName) = LCASE("steve")`);
  });

  it('containsIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveContainsQuery('?'), {
        format: 'sparql',
        ruleProcessor: sparqlGraphProcessor,
      })
    ).toBe(`CONTAINS(LCASE(?madeUpName), LCASE("spider"))`);
  });

  it('beginsWithIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveBeginsWithQuery('?'), {
        format: 'sparql',
        ruleProcessor: sparqlGraphProcessor,
      })
    ).toBe(`STRSTARTS(LCASE(?madeUpName), LCASE("super"))`);
  });
});

describe('regex', () => {
  const matchesQuery: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'matches', value: "a\\d'+", regexFlags: 'igm' },
      { field: 'g', operator: 'doesNotMatch', value: 'x|y' },
    ],
  };
  const regexFieldQuery: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'matches', value: 'g', valueSource: 'field' },
      { field: 'f', operator: 'doesNotMatch', value: 'g', valueSource: 'field' },
    ],
  };

  it('matches/doesNotMatch', () => {
    expect(formatQuery(matchesQuery, 'sparql')).toBe(
      `REGEX(?f, "a\\\\d'+", "im") && !REGEX(?g, "x|y")`
    );
  });

  it('valueSource field falls back to contains', () => {
    expect(formatQuery(regexFieldQuery, 'sparql')).toBe('CONTAINS(?f, ?g) && !CONTAINS(?f, ?g)');
  });
});

it('sorts numeric between values unless preserveValueOrder', () => {
  const q = (operator: string, value: unknown) => ({
    combinator: 'and',
    rules: [{ field: 'n', operator, value }],
  });
  const fq = (operator: string, value: unknown, preserveValueOrder?: boolean) =>
    formatQuery(q(operator, value), { format: 'sparql', parseNumbers: true, preserveValueOrder });
  expect(fq('between', '6,5')).toBe(fq('between', '5,6'));
  expect(fq('notBetween', [6, 5])).toBe(fq('notBetween', [5, 6]));
  expect(fq('between', '6,5', true)).not.toBe(fq('between', '5,6'));
  expect(formatQuery(q('between', '6,5'), 'sparql')).not.toBe(
    formatQuery(q('between', '5,6'), 'sparql')
  );
});

it('escapes newlines in string literals', () => {
  const fq = (operator: string, value: unknown) =>
    formatQuery({ combinator: 'and', rules: [{ field: 'f', operator, value }] }, 'sparql');
  expect(fq('=', 'a\nb\rc\r\nd')).toBe(String.raw`?f = "a\nb\rc\r\nd"`);
  expect(fq('contains', 'a\nb')).toBe(String.raw`CONTAINS(?f, "a\nb")`);
  expect(fq('in', ['a\nb', 'c'])).toBe(String.raw`?f IN ("a\nb", "c")`);
  expect(fq('matches', 'a\nb')).toBe(String.raw`REGEX(?f, "a\nb")`);
  // Backslash + n stays distinct
  expect(fq('=', String.raw`a\nb`)).toBe(String.raw`?f = "a\\nb"`);
});

it('escapes newlines regardless of escapeQuotes', () => {
  expect(
    defaultRuleProcessorSPARQL(
      { field: 'f', operator: '=', value: 'a\n"b' },
      { escapeQuotes: false }
    )
  ).toBe(String.raw`?f = "a\n"b"`);
});

describe('match modes', () => {
  const before = { field: 'a', operator: '=', value: 'b' };
  const after = { field: 'c', operator: '=', value: 'd' };
  const matchRule = queryWithMatchModes.rules[0] as RuleType;

  it('omits rules with match modes', () => {
    expect(formatQuery(queryWithMatchModes, 'sparql')).toBe(`1 = 1`);
    expect(formatQuery({ combinator: 'and', rules: [matchRule, before] }, 'sparql')).toBe(
      `?a = "b"`
    );
    expect(formatQuery({ rules: [before, 'and', matchRule, 'or', after] }, 'sparql')).toBe(
      `?a = "b" || ?c = "d"`
    );
  });

  it('omits rules with invalid match modes', () => {
    for (const rule of [
      { ...before, match: { mode: 'all' as const } },
      { ...matchRule, match: { mode: 'atLeast' as const } },
      { ...matchRule, match: { mode: 'exactly' as const, threshold: -1 } },
    ]) {
      expect(formatQuery({ combinator: 'and', rules: [rule, after] }, 'sparql')).toBe(`?c = "d"`);
    }
  });

  it('treats negated groups of omitted rules as empty', () => {
    const negatedGroup = { combinator: 'and', not: true, rules: [matchRule] };
    expect(formatQuery({ combinator: 'and', rules: [before, negatedGroup] }, 'sparql')).toBe(
      `?a = "b"`
    );
    expect(formatQuery(negatedGroup, 'sparql')).toBe(`1 = 1`);
  });

  it('drops nested groups containing only omitted rules', () => {
    const omitted = { combinator: 'and', rules: [matchRule] };
    const nested = { combinator: 'and', rules: [omitted] };
    const omittedIC = { rules: [matchRule, 'or', matchRule] } satisfies RuleGroupTypeIC;
    const empty = { combinator: 'and', rules: [] };
    const emptyIn = { combinator: 'and', rules: [{ field: 'f', operator: 'in', value: [] }] };
    for (const group of [omitted, nested]) {
      expect(formatQuery({ combinator: 'or', rules: [before, group] }, 'sparql')).toBe(`?a = "b"`);
      expect(formatQuery({ combinator: 'or', rules: [group] }, 'sparql')).toBe('1 = 1');
    }
    expect(formatQuery({ rules: [before, 'and', omittedIC, 'or', after] }, 'sparql')).toBe(
      `?a = "b" || ?c = "d"`
    );
    for (const group of [empty, emptyIn]) {
      expect(formatQuery({ combinator: 'or', rules: [before, group] }, 'sparql')).toBe(
        `?a = "b" || 1 = 1`
      );
    }
  });
});
