import type { FormatQueryOptions, RuleGroupType, RuleProcessor } from '../../../types';
import { add } from '../../queryTools';
import { defaultRuleProcessorJSONata } from '../defaultRuleProcessorJSONata';
import { formatQuery } from '../formatQuery';
import {
  getValidationTestData,
  query,
  queryAllOperators,
  queryAllOperatorsRandomCase,
  queryForNumberParsing,
  queryForPreserveValueOrder,
  queryIC,
  queryWithMatchModes,
  queryWithValueSourceField,
  testQueryDQ,
} from '../formatQueryTestUtils';

const jsonataString = `firstName = null and lastName != null and firstName in ["Test", "This"] and $not(lastName in ["Test", "This"]) and firstName in [] and (firstName >= "Test" and firstName <= "This") and (firstName >= "Test" and firstName <= "This") and $not(lastName >= "Test" and lastName <= "This") and (age >= "12" and age <= "14") and age = "26" and isMusician = true and isLucky = false and $not(gender = "M" or job != "Programmer" or $contains(email, "@")) and ($not($contains(lastName, "ab")) or $contains(job, /^Prog/) or $contains(email, /com$/) or $not($contains(job, /^Man/)) or $not($contains(email, /fr$/)))`;
const jsonataStringForValueSourceField = `firstName = null and lastName != null and firstName in [middleName, lastName] and $not(lastName in [middleName, lastName]) and firstName in [] and (firstName >= middleName and firstName <= lastName) and (firstName >= middleName and firstName <= lastName) and $not(lastName >= middleName and lastName <= lastName) and age = iq and isMusician = isCreative and $not(gender = someLetter or job != isBetweenJobs or $contains(email, atSign)) and ($not($contains(lastName, firstName)) or $substring(job, 0, $length(jobPrefix)) = jobPrefix or $substring(email, $length(email) - $length(dotCom)) = dotCom or $not($substring(job, 0, $length(hasNoJob)) = hasNoJob) or $not($substring(email, $length(email) - $length(isInvalid)) = isInvalid))`;

it('formats JSONata correctly', () => {
  const jsonataQuery = add(query, { field: 'invalid', operator: 'invalid', value: '' }, []);
  expect(formatQuery(jsonataQuery, 'jsonata')).toBe(jsonataString);
  expect(formatQuery(queryWithValueSourceField, 'jsonata')).toBe(jsonataStringForValueSourceField);
  expect(
    formatQuery(
      { combinator: 'and', rules: [{ field: 'f', operator: 'between', value: [14, 12] }] },
      'jsonata'
    )
  ).toBe('(f >= 12 and f <= 14)');
});

it('handles operator case variations', () => {
  expect(formatQuery(queryAllOperators, 'jsonata')).toBe(
    formatQuery(queryAllOperatorsRandomCase, 'jsonata')
  );
});

it('escapes quotes when appropriate', () => {
  expect(formatQuery(testQueryDQ, 'jsonata')).toEqual(`f1 = "Te\\"st"`);
});

it('escapes backslashes in string values', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: '=', value: 'a\\' },
      { field: 'f', operator: 'contains', value: 'a\\"b' },
    ],
  };
  expect(formatQuery(q, 'jsonata')).toBe(String.raw`f = "a\\" and $contains(f, "a\\\"b")`);
});

it('independent combinators', () => {
  expect(formatQuery(queryIC, 'jsonata')).toBe(
    `firstName = "Test" and middleName = "Test" or lastName = "Test"`
  );

  expect(
    formatQuery(
      { rules: [{ field: 'field', operator: '=', value: '' }, 'and', { rules: [] }] },
      'jsonata'
    )
  ).toBe(`field = "" and (1 = 1)`);
});

describe('validation', () => {
  const validationResults: Record<string, string> = {
    'should invalidate jsonata': '(1 = 1)',
    'should invalidate jsonata even if fields are valid': '(1 = 1)',
    'should invalidate jsonata rule by validator function': `field2 = ""`,
    'should invalidate jsonata rule specified by validationMap': `field2 = ""`,
    'should invalidate jsonata outermost group': '(1 = 1)',
    'should invalidate jsonata inner group': '(1 = 1)',
    'should convert jsonata inner group with no rules to fallbackExpression':
      'field = "" and (1 = 1)',
    'should invalidate jsonata following combinator of first rule': 'field2 = "" or field3 = ""',
    'should invalidate jsonata preceding combinator of non-first rule': 'field = "" or field3 = ""',
  };

  for (const vtd of getValidationTestData('jsonata')) {
    if (validationResults[vtd.title] !== undefined) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toBe(validationResults[vtd.title]);
      });
    }
  }
});

it('ruleProcessor', () => {
  const queryForRuleProcessor: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'custom_operator', value: 'v1' },
      { field: 'f2', operator: '=', value: 'v2' },
    ],
  };

  const ruleProcessor: RuleProcessor = r =>
    r.operator === 'custom_operator' ? r.operator : defaultRuleProcessorJSONata(r);
  expect(formatQuery(queryForRuleProcessor, { format: 'jsonata', ruleProcessor })).toBe(
    'custom_operator and f2 = "v2"'
  );
  expect(
    formatQuery(queryForRuleProcessor, { format: 'jsonata', valueProcessor: ruleProcessor })
  ).toBe('custom_operator and f2 = "v2"');
});

it('parseNumbers', () => {
  const allNumbersParsed =
    'f > "NaN" and f = 0 and f = 0 and f = 0 and (f < 1.5 or f > 1.5) and f in [0, 1, 2] and f in [0, 1, 2] and f in [0, "abc", 2] and (f >= 0 and f <= 1) and (f >= 0 and f <= 1) and (f >= "0" and f <= "abc") and (f >= "[object Object]" and f <= "[object Object]")';
  for (const opts of [
    { parseNumbers: true },
    { parseNumbers: 'strict' },
    { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
  ] as FormatQueryOptions[]) {
    expect(formatQuery(queryForNumberParsing, { ...opts, format: 'jsonata' })).toBe(
      allNumbersParsed
    );
  }
  const queryForNumberParsingJSONata: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'beginsWith', value: 1 },
      { field: 'f', operator: 'endsWith', value: 1 },
    ],
  };
  expect(formatQuery(queryForNumberParsingJSONata, { format: 'jsonata', parseNumbers: true })).toBe(
    `$contains(f, /^1/) and $contains(f, /1$/)`
  );
});

it('handles quoteFieldNamesWith correctly', () => {
  const queryToTest: RuleGroupType = {
    id: 'g-root',
    combinator: 'and',
    rules: [
      { field: 'instrument', value: 'Guitar, Vocals', operator: 'in' },
      { field: 'lastName', value: 'Vai', operator: '=' },
      { field: 'lastName', value: 'firstName', operator: '!=', valueSource: 'field' },
    ],
    not: false,
  };

  expect(formatQuery(queryToTest, { format: 'jsonata', quoteFieldNamesWith: '`' })).toBe(
    '`instrument` in ["Guitar", "Vocals"] and `lastName` = "Vai" and `lastName` != `firstName`'
  );
});

it('handles fieldIdentifierSeparator correctly', () => {
  const queryToTest: RuleGroupType = {
    id: 'g-root',
    combinator: 'and',
    rules: [
      { field: 'musicians.instrument', value: 'Guitar, Vocals', operator: 'in' },
      { field: 'musicians.lastName', value: 'Vai', operator: '=' },
      {
        field: 'musicians.lastName',
        value: 'musicians.firstName',
        operator: '!=',
        valueSource: 'field',
      },
    ],
    not: false,
  };

  expect(
    formatQuery(queryToTest, {
      format: 'jsonata',
      quoteFieldNamesWith: '`',
      fieldIdentifierSeparator: '.',
    })
  ).toBe(
    '`musicians`.`instrument` in ["Guitar", "Vocals"] and `musicians`.`lastName` = "Vai" and `musicians`.`lastName` != `musicians`.`firstName`'
  );
});

it('preserveValueOrder', () => {
  expect(formatQuery(queryForPreserveValueOrder, { format: 'jsonata', parseNumbers: true })).toBe(
    `(f1 >= 12 and f1 <= 14) and (f2 >= 12 and f2 <= 14)`
  );
  expect(
    formatQuery(queryForPreserveValueOrder, {
      format: 'jsonata',
      parseNumbers: true,
      preserveValueOrder: true,
    })
  ).toBe(`(f1 >= 12 and f1 <= 14) and (f2 >= 14 and f2 <= 12)`);
});

it('parseNumbers with between operators', () => {
  const betweenQuery: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'age', operator: 'between', value: '22,34' },
      { field: 'score', operator: 'notBetween', value: ['10', '20'] },
    ],
  };

  // Without parseNumbers, values remain as quoted strings
  expect(formatQuery(betweenQuery, { format: 'jsonata' })).toBe(
    '(age >= "22" and age <= "34") and $not(score >= "10" and score <= "20")'
  );

  // Explicit parseNumbers: true - should parse numbers
  expect(formatQuery(betweenQuery, { format: 'jsonata', parseNumbers: true })).toBe(
    '(age >= 22 and age <= 34) and $not(score >= 10 and score <= 20)'
  );

  // parseNumbers: false - should NOT parse numbers (keep as strings)
  expect(formatQuery(betweenQuery, { format: 'jsonata', parseNumbers: false })).toBe(
    '(age >= "22" and age <= "34") and $not(score >= "10" and score <= "20")'
  );
});

it('handles match modes', () => {
  expect(formatQuery(queryWithMatchModes, 'jsonata')).toBe(
    `$count($filter(fs, function($v) {$contains($v, "S")})) = $count(fs) and $count($filter(fs, function($v) {$contains($v.fv, "S")})) = $count(fs) and $count($filter(fs, function($v) {$contains($v, "S")})) = 0 and $count($filter(fs, function($v) {$contains($v, "S")})) > 0 and $count($filter(fs, function($v) {$contains($v, "S")})) > 0 and $count($filter(fs, function($v) {$contains($v, "S")})) = 0 and $count($filter(fs, function($v) {$contains($v, "S")})) >= 2 and $count($filter(fs, function($v) {$contains($v.fv, "S")})) >= 2 and $count($filter(fs, function($v) {$contains($v, "S")})) >= ($count(fs) * 0.5) and $count($filter(fs, function($v) {$contains($v, "S")})) <= 2 and $count($filter(fs, function($v) {$contains($v, "S")})) <= ($count(fs) * 0.5) and $count($filter(fs, function($v) {$contains($v, "S")})) = 2 and $count($filter(fs, function($v) {$contains($v, "S")})) = ($count(fs) * 0.5) and $count($filter(fs, function($v) {$contains($v, "S") and $contains($v, "S")})) = $count(fs) and $count($filter(fs, function($v) {$contains($v, "S") and $contains($v, "S")})) >= 2`
  );
});

it('does not escape quote chars in field names (JSONata has no escape syntax)', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'a`b', operator: '=', value: 'c`d', valueSource: 'field' }],
  };
  expect(formatQuery(q, { format: 'jsonata', quoteFieldNamesWith: '`' })).toBe('`a`b` = `c`d`');
});

it('handles matches/doesNotMatch', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'matches', value: '^a/b\\/c$', regexFlags: 'gimsu' },
      { field: 'f', operator: 'doesNotMatch', value: 'x+' },
      { field: 'f', operator: 'matches', value: 'g', valueSource: 'field' },
      { field: 'f', operator: 'matches', value: 'a\\' },
    ],
  };
  expect(formatQuery(q, 'jsonata')).toBe(
    String.raw`$contains(f, /^a\/b\/c$/im) and $not($contains(f, /x+/)) and $contains(f, g)`
  );
  expect(defaultRuleProcessorJSONata({ field: 'f', operator: 'matches', value: 'a\\' }, {})).toBe(
    String.raw`$contains(f, /a\\/)`
  );
  expect(defaultRuleProcessorJSONata({ field: 'f', operator: 'matches', value: '' }, {})).toBe(
    '$contains(f, /(?:)/)'
  );
});

it('renders numeric values unquoted for in/between', () => {
  const fq = (operator: string, value: unknown) =>
    formatQuery({ combinator: 'and', rules: [{ field: 'n', operator, value }] }, 'jsonata');
  expect(fq('in', [5, 6])).toBe('n in [5, 6]');
  expect(fq('notIn', [5n, '6'])).toBe('$not(n in [5, "6"])');
  expect(fq('between', [4, 6])).toBe('(n >= 4 and n <= 6)');
  expect(fq('notBetween', [6, 4])).toBe('$not(n >= 4 and n <= 6)');
  expect(fq('between', '4,6')).toBe('(n >= "4" and n <= "6")');
});

it('renders boolean values unquoted for in/notIn', () => {
  const fq = (operator: string, value: unknown) =>
    formatQuery({ combinator: 'and', rules: [{ field: 'b', operator, value }] }, 'jsonata');
  expect(fq('in', [true, 'true'])).toBe('b in [true, "true"]');
  expect(fq('notIn', [false])).toBe('$not(b in [false])');
});

it('sorts numeric primitive between values when parseNumbers is false', () => {
  const q = (operator: string) => ({
    combinator: 'and',
    rules: [{ field: 'n', operator, value: [6, 4] }],
  });
  expect(formatQuery(q('between'), { format: 'jsonata', parseNumbers: false })).toBe(
    '(n >= 4 and n <= 6)'
  );
  expect(formatQuery(q('notBetween'), { format: 'jsonata', parseNumbers: false })).toBe(
    '$not(n >= 4 and n <= 6)'
  );
});

it('sorts bigint between values losslessly when parseNumbers is false', () => {
  const big = {
    combinator: 'and',
    rules: [{ field: 'n', operator: 'between', value: [9007199254740993n, 9007199254740992n] }],
  };
  expect(formatQuery(big, { format: 'jsonata', parseNumbers: false })).toBe(
    '(n >= 9007199254740992 and n <= 9007199254740993)'
  );
});
