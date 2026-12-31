import { defaultPlaceholderFieldName, defaultPlaceholderOperatorName } from '../../../defaults';
import type { RuleGroupType, RuleGroupTypeIC, RuleProcessor, RuleType } from '../../../types';
import { add } from '../../queryTools';
import { defaultRuleProcessorGremlin } from '../defaultRuleProcessorGremlin';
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
  gremlinGraphProcessor,
  listContainsQuery,
  listDoesNotContainQuery,
  regexNegationQuery,
  regexQuery,
} from './graphTestUtils';

const gremlinString = `.hasNot('firstName').has('lastName').has('firstName', within('Test', 'This')).has('lastName', without('Test', 'This')).has('firstName', between('Test', 'This')).has('firstName', between('Test', 'This')).has('lastName', outside('Test', 'This')).has('age', between('12', '14')).has('age', '26').has('isMusician', true).has('isLucky', false).not(__.or(__.has('gender', 'M'), __.has('job', neq('Programmer')), __.has('email', containing('@')))).or(__.has('lastName', notContaining('ab')), __.has('job', startingWith('Prog')), __.has('email', endingWith('com')), __.has('job', notStartingWith('Man')), __.has('email', notEndingWith('fr'))).has('invalid', '')`;
const gremlinStringForValueSourceField = `.hasNot('firstName').has('lastName').has('firstName', within(middleName, lastName)).has('lastName', without(middleName, lastName)).has('firstName', between(middleName, lastName)).has('firstName', between(middleName, lastName)).has('lastName', outside(middleName, lastName)).has('age', iq).has('isMusician', isCreative).not(__.or(__.has('gender', someLetter), __.has('job', neq(isBetweenJobs)), __.has('email', containing(atSign)))).or(__.has('lastName', notContaining(firstName)), __.has('job', startingWith(jobPrefix)), __.has('email', endingWith(dotCom)), __.has('job', notStartingWith(hasNoJob)), __.has('email', notEndingWith(isInvalid)))`;

it('formats Gremlin correctly', () => {
  const gremlinQuery = add(query, { field: 'invalid', operator: 'invalid', value: '' }, []);
  expect(formatQuery(gremlinQuery, 'gremlin')).toBe(gremlinString);
  expect(formatQuery(queryWithValueSourceField, 'gremlin')).toBe(gremlinStringForValueSourceField);
});

it('handles operator case variations', () => {
  expect(formatQuery(queryAllOperators, 'gremlin')).toBe(
    formatQuery(queryAllOperatorsRandomCase, 'gremlin')
  );
});

it('escapes quotes when appropriate', () => {
  expect(formatQuery(testQuerySQ, 'gremlin')).toBe(`.has('f1', 'Te\\'st')`);
  expect(formatQuery(testQueryDQ, 'gremlin')).toBe(`.has('f1', 'Te"st')`);
});

it('independent combinators', () => {
  expect(formatQuery(queryIC, 'gremlin')).toBe(
    `.or(__.and(__.has('firstName', 'Test'), __.has('middleName', 'Test')), __.has('lastName', 'Test'))`
  );

  expect(
    formatQuery(
      { rules: [{ field: 'field', operator: '=', value: '' }, 'and', { rules: [] }] },
      'gremlin'
    )
  ).toBe(`.has('field', '')`);
});

it('handles parseNumbers', () => {
  expect(formatQuery(queryForNumberParsing, { format: 'gremlin', parseNumbers: true })).toBe(
    `.has('f', gt('NaN')).has('f', 0).has('f', 0).has('f', 0).or(__.has('f', lt(1.5)), __.has('f', gt(1.5))).has('f', within(0, 1, 2)).has('f', within(0, 1, 2)).has('f', within(0, 'abc', 2)).has('f', between(0, 1)).has('f', between(0, 1)).has('f', between(0, 'abc')).has('f', between('[object Object]', '[object Object]'))`
  );
});

it('strips dotted field names to last segment', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'a.b.name', operator: '=', value: 'test' }],
  };
  expect(formatQuery(q, 'gremlin')).toBe(`.has('name', 'test')`);
});

describe('validation', () => {
  const validationResults: Record<string, string> = {
    'should invalidate gremlin': '',
    'should invalidate gremlin even if fields are valid': '',
    'should invalidate gremlin rule by validator function': `.has('field2', '')`,
    'should invalidate gremlin rule specified by validationMap': `.has('field2', '')`,
    'should invalidate gremlin outermost group': '',
    'should invalidate gremlin inner group': '',
    'should convert gremlin inner group with no rules to fallbackExpression': `.has('field', '')`,
    'should invalidate gremlin following combinator of first rule': `.or(__.has('field2', ''), __.has('field3', ''))`,
    'should invalidate gremlin preceding combinator of non-first rule': `.or(__.has('field', ''), __.has('field3', ''))`,
  };

  for (const vtd of getValidationTestData('gremlin')) {
    if (validationResults[vtd.title] !== undefined) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toBe(validationResults[vtd.title]);
      });
    }
  }
});

it('handles null, bigint, empty notIn, and short notBetween values', () => {
  expect(
    formatQuery(
      {
        combinator: 'and',
        rules: [
          { field: 'f', operator: '=', value: null },
          { field: 'f', operator: '=', value: BigInt(42) },
          { field: 'f', operator: 'notIn', value: '' },
          { field: 'f', operator: 'notBetween', value: 'a' },
        ],
      },
      'gremlin'
    )
  ).toBe(`.has('f', null).has('f', 42)`);
});

describe('ruleProcessor', () => {
  const queryForRuleProcessor: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'custom_operator', value: 'v1' },
      { field: 'f2', operator: '=', value: 'v2' },
    ],
  };

  it('handles custom Gremlin rule processor', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? r.operator : defaultRuleProcessorGremlin(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'gremlin', ruleProcessor })).toBe(
      `custom_operator.has('f2', 'v2')`
    );
  });

  it('handles custom Gremlin rule processor returning false', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? false : defaultRuleProcessorGremlin(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'gremlin', ruleProcessor })).toBe(
      `.has('f2', 'v2')`
    );
  });

  it('handles custom Gremlin rule processor returning empty string', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? '' : defaultRuleProcessorGremlin(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'gremlin', ruleProcessor })).toBe(
      `.has('f2', 'v2')`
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
          {
            combinator: 'and',
            rules: [
              { field: defaultPlaceholderFieldName, operator: '=', value: 'nested1' },
              { field: 'f5', operator: defaultPlaceholderOperatorName, value: 'nested2' },
              { field: 'f6', operator: '=', value: 'PLACEHOLDER' },
              { field: 'f7', operator: '=', value: 'v7' },
            ],
          },
        ],
      },
      { format: 'gremlin', placeholderValueName: 'PLACEHOLDER' }
    )
  ).toBe(`.has('f4', 'v4').has('f7', 'v7')`);
});

describe('regex (custom ruleProcessor)', () => {
  it('matchesRegex', () => {
    expect(
      formatQuery(regexQuery(), { format: 'gremlin', ruleProcessor: gremlinGraphProcessor })
    ).toBe(`.has('madeUpName', regex('.*man$'))`);
  });

  it('doesNotMatchRegex', () => {
    expect(
      formatQuery(regexNegationQuery(), { format: 'gremlin', ruleProcessor: gremlinGraphProcessor })
    ).toBe(`.has('madeUpName', notRegex('^S.*'))`);
  });
});

describe('list containment (custom ruleProcessor)', () => {
  it('listContains', () => {
    expect(
      formatQuery(listContainsQuery(), { format: 'gremlin', ruleProcessor: gremlinGraphProcessor })
    ).toBe(`.has('nicknames', containing('Cap'))`);
  });

  it('listDoesNotContain', () => {
    expect(
      formatQuery(listDoesNotContainQuery(), {
        format: 'gremlin',
        ruleProcessor: gremlinGraphProcessor,
      })
    ).toBe(`.has('nicknames', notContaining('Spidey'))`);
  });
});

describe('case-insensitive (custom ruleProcessor)', () => {
  it('equalsIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveEqualsQuery(), {
        format: 'gremlin',
        ruleProcessor: gremlinGraphProcessor,
      })
    ).toBe(`.has('firstName', eq('steve').ignoreCase())`);
  });

  it('containsIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveContainsQuery(), {
        format: 'gremlin',
        ruleProcessor: gremlinGraphProcessor,
      })
    ).toBe(`.has('madeUpName', containing('spider').ignoreCase())`);
  });

  it('beginsWithIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveBeginsWithQuery(), {
        format: 'gremlin',
        ruleProcessor: gremlinGraphProcessor,
      })
    ).toBe(`.has('madeUpName', startingWith('super').ignoreCase())`);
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
    expect(formatQuery(matchesQuery, 'gremlin')).toBe(
      `.has('f', regex('(?im)a\\\\d\\'+')).has('g', notRegex('x|y'))`
    );
  });

  it('valueSource field falls back to contains', () => {
    expect(formatQuery(regexFieldQuery, 'gremlin')).toBe(
      `.has('f', containing(g)).has('f', notContaining(g))`
    );
  });
});

it('sorts numeric between values unless preserveValueOrder', () => {
  const q = (operator: string, value: unknown) => ({
    combinator: 'and',
    rules: [{ field: 'n', operator, value }],
  });
  const fq = (operator: string, value: unknown, preserveValueOrder?: boolean) =>
    formatQuery(q(operator, value), { format: 'gremlin', parseNumbers: true, preserveValueOrder });
  expect(fq('between', '6,5')).toBe(fq('between', '5,6'));
  expect(fq('notBetween', [6, 5])).toBe(fq('notBetween', [5, 6]));
  expect(fq('between', '6,5', true)).not.toBe(fq('between', '5,6'));
  expect(formatQuery(q('between', '6,5'), 'gremlin')).not.toBe(
    formatQuery(q('between', '5,6'), 'gremlin')
  );
});

it('honors top-level combinator and not', () => {
  const rules = [
    { field: 'a', operator: '=', value: 'x' },
    { field: 'b', operator: '=', value: 'y' },
  ];
  expect(formatQuery({ combinator: 'or', rules }, 'gremlin')).toBe(
    `.or(__.has('a', 'x'), __.has('b', 'y'))`
  );
  expect(formatQuery({ combinator: 'and', not: true, rules }, 'gremlin')).toBe(
    `.not(__.and(__.has('a', 'x'), __.has('b', 'y')))`
  );
  expect(formatQuery({ combinator: 'or', rules: [] }, 'gremlin')).toBe('');
});

it('drops invalid IC rules w/ their preceding combinator before grouping', () => {
  const a = { field: 'a', operator: '=', value: 'x' };
  const b = { field: 'b', operator: '=', value: 'y' };
  const c = { field: 'c', operator: '=', value: 'z' };
  const rules: RuleGroupTypeIC['rules'] = [a, 'or', b, 'and', c];
  const fields = [
    { name: 'a', label: 'a' },
    { name: 'b', label: 'b', validator: () => false },
    { name: 'c', label: 'c' },
  ];
  expect(formatQuery({ rules }, { format: 'gremlin', fields })).toBe(
    `.and(__.has('a', 'x'), __.has('c', 'z'))`
  );
  expect(
    formatQuery({ rules: [{ rules: [b] }, 'or', ...rules] }, { format: 'gremlin', fields })
  ).toBe(`.and(__.has('a', 'x'), __.has('c', 'z'))`);
  expect(formatQuery({ rules: [a, 'OR', b, 'and', c] }, 'gremlin')).toBe(
    `.or(__.has('a', 'x'), __.and(__.has('b', 'y'), __.has('c', 'z')))`
  );
});

it('escapes newlines in string literals', () => {
  const fq = (operator: string, value: unknown, field = 'f') =>
    formatQuery({ combinator: 'and', rules: [{ field, operator, value }] }, 'gremlin');
  expect(fq('=', 'a\nb\rc\r\nd')).toBe(String.raw`.has('f', 'a\nb\rc\r\nd')`);
  expect(fq('contains', 'a\nb')).toBe(String.raw`.has('f', containing('a\nb'))`);
  expect(fq('in', ['a\nb', 'c'])).toBe(String.raw`.has('f', within('a\nb', 'c'))`);
  expect(fq('matches', 'a\nb')).toBe(String.raw`.has('f', regex('a\nb'))`);
  expect(fq('=', 'x', "f\n'g")).toBe(String.raw`.has('f\n\'g', 'x')`);
  // Backslash + n stays distinct
  expect(fq('=', String.raw`a\nb`)).toBe(String.raw`.has('f', 'a\\nb')`);
});

it('escapes newlines regardless of escapeQuotes', () => {
  expect(
    defaultRuleProcessorGremlin(
      { field: 'f', operator: '=', value: "a\n'b" },
      { escapeQuotes: false }
    )
  ).toBe(String.raw`.has('f', 'a\n'b')`);
});

describe('match modes', () => {
  const before = { field: 'a', operator: '=', value: 'b' };
  const after = { field: 'c', operator: '=', value: 'd' };
  const matchRule = queryWithMatchModes.rules[0] as RuleType;

  it('omits rules with match modes', () => {
    expect(formatQuery(queryWithMatchModes, 'gremlin')).toBe(``);
    expect(formatQuery({ combinator: 'and', rules: [matchRule, before] }, 'gremlin')).toBe(
      `.has('a', 'b')`
    );
    expect(formatQuery({ rules: [before, 'and', matchRule, 'or', after] }, 'gremlin')).toBe(
      `.or(__.has('a', 'b'), __.has('c', 'd'))`
    );
  });

  it('omits rules with invalid match modes', () => {
    for (const rule of [
      { ...before, match: { mode: 'all' as const } },
      { ...matchRule, match: { mode: 'atLeast' as const } },
      { ...matchRule, match: { mode: 'exactly' as const, threshold: -1 } },
    ]) {
      expect(formatQuery({ combinator: 'and', rules: [rule, after] }, 'gremlin')).toBe(
        `.has('c', 'd')`
      );
    }
  });

  it('treats negated groups of omitted rules as empty', () => {
    const negatedGroup = { combinator: 'and', not: true, rules: [matchRule] };
    expect(formatQuery({ combinator: 'and', rules: [before, negatedGroup] }, 'gremlin')).toBe(
      `.has('a', 'b')`
    );
    expect(formatQuery(negatedGroup, 'gremlin')).toBe(``);
  });
});
