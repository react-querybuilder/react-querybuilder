import type {
  DefaultCombinatorName,
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeIC,
  DefaultRuleType,
  Field,
  FullField,
  OptionGroup,
  ValueSources,
} from '../../types';
import type { Except } from '../../types/typeUtils';
import { joinWith, splitBy } from '../arrayUtils';
import { formatQuery } from '../formatQuery';
import { toFullOption } from '../optGroupUtils';
import { CELParser } from './celParser';
import type { ParseCELOptionsIC, ParseCELOptionsStandard } from './parseCEL';
import { parseCEL } from './parseCEL';
import type { CELExpression } from './types';
import { isCELIdentifier, isCELMember, isCELNumericLiteral, isCELStringLiteral } from './utils';

const wrapRule = (
  rule?: DefaultRuleType | DefaultRuleType[],
  combinator: DefaultCombinatorName = 'and'
): DefaultRuleGroupType => ({
  combinator,
  rules: rule ? (Array.isArray(rule) ? rule : [rule]) : [],
});
const wrapRuleIC = (rule?: DefaultRuleType): DefaultRuleGroupTypeIC => ({
  rules: rule ? [rule] : [],
});

const expectParseCEL = (
  parseResult: DefaultRuleGroupType | string,
  expectedResult: DefaultRuleGroupType,
  options?: Except<ParseCELOptionsStandard, 'independentCombinators'>
) => {
  expect(
    typeof parseResult === 'string'
      ? options
        ? parseCEL(parseResult, options)
        : parseCEL(parseResult)
      : parseResult
  ).toEqual(expectedResult);
};
const expectParseCELic = (
  parseResult: DefaultRuleGroupTypeIC | string,
  expectedResult: DefaultRuleGroupTypeIC,
  options?: Except<ParseCELOptionsIC, 'independentCombinators'>
) => {
  expect(
    typeof parseResult === 'string'
      ? parseCEL(parseResult, { ...options, independentCombinators: true })
      : parseResult
  ).toEqual(expectedResult);
};

it('works for basic relations', () => {
  expectParseCEL('f1 == "Test"', wrapRule({ field: 'f1', operator: '=', value: 'Test' }));
  expectParseCEL('f1.f2 == "Test"', wrapRule({ field: 'f1.f2', operator: '=', value: 'Test' }));
  expectParseCEL(
    'f1.f2.f3 == "Test"',
    wrapRule({ field: 'f1.f2.f3', operator: '=', value: 'Test' })
  );
  expectParseCEL('(f1 == "Test")', wrapRule({ field: 'f1', operator: '=', value: 'Test' }));
  expectParseCEL('f1 != "Test"', wrapRule({ field: 'f1', operator: '!=', value: 'Test' }));
  expectParseCEL('f1 > 1', wrapRule({ field: 'f1', operator: '>', value: 1 }));
  expectParseCEL('f1 >= 1', wrapRule({ field: 'f1', operator: '>=', value: 1 }));
  expectParseCEL('f1 < 1', wrapRule({ field: 'f1', operator: '<', value: 1 }));
  expectParseCEL('f1 <= 1', wrapRule({ field: 'f1', operator: '<=', value: 1 }));
  expectParseCEL('f1 == 12.14', wrapRule({ field: 'f1', operator: '=', value: 12.14 }));
  expectParseCEL('f1 == 0x1214', wrapRule({ field: 'f1', operator: '=', value: 0x1214 }));
  expectParseCEL('f1 == 0x1214u', wrapRule({ field: 'f1', operator: '=', value: 0x1214 }));
  expectParseCEL('f1 == -0xaF', wrapRule({ field: 'f1', operator: '=', value: -0xaf }));
  expectParseCEL('f1 in [0x5, 0x6U]', wrapRule({ field: 'f1', operator: 'in', value: '5,6' }));
  expectParseCEL('f1 == 1214u', wrapRule({ field: 'f1', operator: '=', value: 1214 }));
  expectParseCEL('f1 == null', wrapRule({ field: 'f1', operator: 'null', value: null }));
  expectParseCEL('f1 != null', wrapRule({ field: 'f1', operator: 'notNull', value: null }));
  expectParseCEL('f1 == true', wrapRule({ field: 'f1', operator: '=', value: true }));
  expectParseCEL('f1 == false', wrapRule({ field: 'f1', operator: '=', value: false }));
  // flips operators
  expectParseCEL('"Test" == f1', wrapRule({ field: 'f1', operator: '=', value: 'Test' }));
  expectParseCEL('"Test" == f1.f2', wrapRule({ field: 'f1.f2', operator: '=', value: 'Test' }));
  expectParseCEL(
    '"Test" == f1.f2.f3',
    wrapRule({ field: 'f1.f2.f3', operator: '=', value: 'Test' })
  );
  expectParseCEL('1214 > f1', wrapRule({ field: 'f1', operator: '<', value: 1214 }));
  expectParseCEL('1214 >= f1', wrapRule({ field: 'f1', operator: '<=', value: 1214 }));
  expectParseCEL('1214 < f1', wrapRule({ field: 'f1', operator: '>', value: 1214 }));
  expectParseCEL('1214 <= f1', wrapRule({ field: 'f1', operator: '>=', value: 1214 }));
});

it('negates basic relations', () => {
  expectParseCEL('!(f1 == "Test")', wrapRule({ field: 'f1', operator: '!=', value: 'Test' }));
  expectParseCEL('!(f1 != "Test")', wrapRule({ field: 'f1', operator: '=', value: 'Test' }));
  expectParseCEL('!(f1 > 1)', wrapRule({ field: 'f1', operator: '<=', value: 1 }));
  expectParseCEL('!(f1 >= 1)', wrapRule({ field: 'f1', operator: '<', value: 1 }));
  expectParseCEL('!(f1 < 1)', wrapRule({ field: 'f1', operator: '>=', value: 1 }));
  expectParseCEL('!(f1 <= 1)', wrapRule({ field: 'f1', operator: '>', value: 1 }));
  expectParseCEL('!("Test" == f1)', wrapRule({ field: 'f1', operator: '!=', value: 'Test' }));
});

it('handles every letter within strings', () => {
  for (const value of 'abcdefghijklmnopqrstuvwxyz') {
    expectParseCEL(`f1 == "${value}"`, wrapRule({ field: 'f1', operator: '=', value }));
  }
});

it('handles multi-line strings', () => {
  for (const q of `'"`) {
    expectParseCEL(
      `f1 == ${q}${q}${q}multi-line\nstring${q}${q}${q}`,
      wrapRule({ field: 'f1', operator: '=', value: 'multi-line\nstring' })
    );
  }
});

it('handles "like" comparisons', () => {
  expectParseCEL(
    'f1.contains("Test")',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Test' })
  );
  expectParseCEL(
    'f1.f2.f3.contains("Test")',
    wrapRule({ field: 'f1.f2.f3', operator: 'contains', value: 'Test' })
  );
  expectParseCEL(
    'f1.startsWith("Test")',
    wrapRule({ field: 'f1', operator: 'beginsWith', value: 'Test' })
  );
  expectParseCEL(
    'f1.endsWith("Test")',
    wrapRule({ field: 'f1', operator: 'endsWith', value: 'Test' })
  );
  expectParseCEL(
    'f1.contains(f2)',
    wrapRule({ field: 'f1', operator: 'contains', value: 'f2', valueSource: 'field' })
  );
  expectParseCEL(
    'f1.startsWith(f2)',
    wrapRule({ field: 'f1', operator: 'beginsWith', value: 'f2', valueSource: 'field' })
  );
  expectParseCEL(
    'f1.endsWith(f2)',
    wrapRule({ field: 'f1', operator: 'endsWith', value: 'f2', valueSource: 'field' })
  );
});

it('negates "like" comparisons', () => {
  expectParseCEL(
    '!f1.contains("Test")',
    wrapRule({ field: 'f1', operator: 'doesNotContain', value: 'Test' })
  );
  expectParseCEL(
    '!f1.contains(f2)',
    wrapRule({ field: 'f1', operator: 'doesNotContain', value: 'f2', valueSource: 'field' })
  );
  expectParseCEL(
    '!f1.f2.contains("Test")',
    wrapRule({ field: 'f1.f2', operator: 'doesNotContain', value: 'Test' })
  );
  expectParseCEL(
    '!(f1.contains("Test"))',
    wrapRule({ field: 'f1', operator: 'doesNotContain', value: 'Test' })
  );
  expectParseCEL(
    '!(f1.startsWith("Test"))',
    wrapRule({ field: 'f1', operator: 'doesNotBeginWith', value: 'Test' })
  );
  expectParseCEL(
    '!(f1.f2.startsWith("Test"))',
    wrapRule({ field: 'f1.f2', operator: 'doesNotBeginWith', value: 'Test' })
  );
  expectParseCEL(
    '!(f1.endsWith("Test"))',
    wrapRule({ field: 'f1', operator: 'doesNotEndWith', value: 'Test' })
  );
});

it('handles dynamic property accessors', () => {
  // Basic bracket notation
  expectParseCEL(
    'obj["property"] == "value"',
    wrapRule({ field: 'obj["property"]', operator: '=', value: 'value' })
  );

  // Bracket notation with special characters
  expectParseCEL(
    'obj["my$property"] == "value"',
    wrapRule({ field: 'obj["my$property"]', operator: '=', value: 'value' })
  );

  // Bracket notation with various special characters
  expectParseCEL(
    'obj["property@with@symbols"] == "test"',
    wrapRule({ field: 'obj["property@with@symbols"]', operator: '=', value: 'test' })
  );

  expectParseCEL(
    'obj["property-with-dashes"] == "test"',
    wrapRule({ field: 'obj["property-with-dashes"]', operator: '=', value: 'test' })
  );

  expectParseCEL(
    'obj["property_with_underscores"] == "test"',
    wrapRule({ field: 'obj["property_with_underscores"]', operator: '=', value: 'test' })
  );

  // Nested bracket and dot notation
  expectParseCEL(
    'obj["bracket_property"].dot_property == "value"',
    wrapRule({ field: 'obj["bracket_property"].dot_property', operator: '=', value: 'value' })
  );

  // Multiple bracket notations
  expectParseCEL(
    'obj["first"]["second"] == "value"',
    wrapRule({ field: 'obj["first"]["second"]', operator: '=', value: 'value' })
  );
});

it('groups only when necessary', () => {
  expectParseCEL('(f1 == "Test" || f2 == "Test2")', {
    combinator: 'or',
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      { field: 'f2', operator: '=', value: 'Test2' },
    ],
  });
  expectParseCEL('((f1 == "Test" || f2 == "Test2"))', {
    combinator: 'or',
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      { field: 'f2', operator: '=', value: 'Test2' },
    ],
  });
});

it('handles parentheses', () => {
  expectParseCEL('(f1 == "Test" || f2 == "Test2") && f3 == "Test3"', {
    combinator: 'and',
    rules: [
      {
        combinator: 'or',
        rules: [
          { field: 'f1', operator: '=', value: 'Test' },
          { field: 'f2', operator: '=', value: 'Test2' },
        ],
      },
      { field: 'f3', operator: '=', value: 'Test3' },
    ],
  });
  expectParseCEL(
    '(((f1.contains("Test"))))',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Test' })
  );
});

it('works for conditional and/or', () => {
  expectParseCEL(
    'f1 == "Test" && f2 == "Test2"',
    wrapRule([
      { field: 'f1', operator: '=', value: 'Test' },
      { field: 'f2', operator: '=', value: 'Test2' },
    ])
  );
  expectParseCEL(
    'f1 == "Test" || f2 == "Test2"',
    wrapRule(
      [
        { field: 'f1', operator: '=', value: 'Test' },
        { field: 'f2', operator: '=', value: 'Test2' },
      ],
      'or'
    )
  );
  expectParseCEL('f1 == "Test" && f2 == "Test2" || f3 == "Test3"', {
    combinator: 'or',
    rules: [
      {
        combinator: 'and',
        rules: [
          { field: 'f1', operator: '=', value: 'Test' },
          { field: 'f2', operator: '=', value: 'Test2' },
        ],
      },
      { field: 'f3', operator: '=', value: 'Test3' },
    ],
  });
});

it('mixed and/or', () => {
  expectParseCEL(`firstName == 'Steve' && lastName == 'Vai' || middleName == null`, {
    combinator: 'or',
    rules: [
      {
        combinator: 'and',
        rules: [
          { field: 'firstName', operator: '=', value: 'Steve' },
          { field: 'lastName', operator: '=', value: 'Vai' },
        ],
      },
      { field: 'middleName', operator: 'null', value: null },
    ],
  });
  expectParseCEL(
    `firstName == 'Steve' && lastName == 'Vai' || middleName == null || isMusician == true`,
    {
      combinator: 'or',
      rules: [
        {
          combinator: 'and',
          rules: [
            { field: 'firstName', operator: '=', value: 'Steve' },
            { field: 'lastName', operator: '=', value: 'Vai' },
          ],
        },
        { field: 'middleName', operator: 'null', value: null },
        { field: 'isMusician', operator: '=', value: true },
      ],
    }
  );
  expectParseCEL(
    `firstName == 'Steve' && lastName == 'Vai' || middleName == null || isMusician == true || fieldName == 'Test'`,
    {
      combinator: 'or',
      rules: [
        {
          combinator: 'and',
          rules: [
            { field: 'firstName', operator: '=', value: 'Steve' },
            { field: 'lastName', operator: '=', value: 'Vai' },
          ],
        },
        { field: 'middleName', operator: 'null', value: null },
        { field: 'isMusician', operator: '=', value: true },
        { field: 'fieldName', operator: '=', value: 'Test' },
      ],
    }
  );
  expectParseCEL(`firstName == 'Steve' || lastName == 'Vai' && middleName == null`, {
    combinator: 'or',
    rules: [
      { field: 'firstName', operator: '=', value: 'Steve' },
      {
        combinator: 'and',
        rules: [
          { field: 'lastName', operator: '=', value: 'Vai' },
          { field: 'middleName', operator: 'null', value: null },
        ],
      },
    ],
  });
  expectParseCEL(`firstName == 'Steve' || lastName == 'Vai' || f1 == 'v1' && f2 == 'v2'`, {
    combinator: 'or',
    rules: [
      { field: 'firstName', operator: '=', value: 'Steve' },
      { field: 'lastName', operator: '=', value: 'Vai' },
      {
        combinator: 'and',
        rules: [
          { field: 'f1', operator: '=', value: 'v1' },
          { field: 'f2', operator: '=', value: 'v2' },
        ],
      },
    ],
  });
});

describe('fields and getValueSources', () => {
  const fields = (
    [
      { name: 'f1', label: 'f1' },
      { name: 'f2', label: 'f2', valueSources: ['value'] },
      { name: 'f3', label: 'f3', valueSources: ['field'] },
      { name: 'f4', label: 'f4', valueSources: () => ['value', 'field'] },
      { name: 'f5', label: 'f5', comparator: 'group', group: 'g1' },
      { name: 'f6', label: 'f6', comparator: 'group', group: 'g1' },
      { name: 'f7', label: 'f7', comparator: 'group', group: 'g2' },
      { name: 'f8', label: 'f8', comparator: 'group', group: 'g2' },
      { name: 'f9', label: 'f9', comparator: (f: FullField) => f.name === 'f1' },
      { name: 'f10', label: 'f10', comparator: (f: FullField) => f.group === 'g2' },
    ] satisfies Field[]
  ).map(o => toFullOption(o));
  const optionGroups: OptionGroup<FullField>[] = [{ label: 'Option Group1', options: fields }];
  const fieldsObject: Record<string, FullField> = {};
  for (const f of fields) {
    fieldsObject[f.name] = f;
  }
  const getValueSources = (): ValueSources => ['field'];

  it('sets the valueSource when fields are valid', () => {
    expectParseCEL(
      parseCEL(`f1 == 'Steve'`, { fields }),
      wrapRule({ field: 'f1', operator: '=', value: 'Steve' })
    );
    // fields as option groups
    expectParseCEL(
      parseCEL(`f3 == f1`, { fields: optionGroups }),
      wrapRule({ field: 'f3', operator: '=', value: 'f1', valueSource: 'field' })
    );
    // fields as object
    expectParseCEL(
      parseCEL(`f3 == f1`, { fields: fieldsObject }),
      wrapRule({ field: 'f3', operator: '=', value: 'f1', valueSource: 'field' })
    );
    // `f3` and `f4` allow the valueSource "field" and have no filter
    const baseFields = ['f3', 'f4'];
    for (const baseField of baseFields) {
      for (const f of fields) {
        expectParseCEL(
          parseCEL(`${baseField} == ${f.name}`, { fields }),
          f.name === baseField
            ? wrapRule()
            : wrapRule({ field: baseField, operator: '=', value: f.name, valueSource: 'field' })
        );
      }
    }
  });

  it('uses the getValueSources option', () => {
    expectParseCEL(
      parseCEL(`f5 == f6`, { fields, getValueSources }),
      wrapRule({ field: 'f5', operator: '=', value: 'f6', valueSource: 'field' })
    );
    expectParseCEL(
      parseCEL(`f8 == f7`, { fields, getValueSources }),
      wrapRule({ field: 'f8', operator: '=', value: 'f7', valueSource: 'field' })
    );
    expectParseCEL(
      parseCEL(`f9 == f1`, { fields, getValueSources }),
      wrapRule({ field: 'f9', operator: '=', value: 'f1', valueSource: 'field' })
    );
    expectParseCEL(
      parseCEL(`f10 == f7`, { fields, getValueSources }),
      wrapRule({ field: 'f10', operator: '=', value: 'f7', valueSource: 'field' })
    );
    expectParseCEL(
      parseCEL(`f10 == f8`, { fields, getValueSources }),
      wrapRule({ field: 'f10', operator: '=', value: 'f8', valueSource: 'field' })
    );
  });

  it('ignores invalid fields', () => {
    // `firstName` is not in the field list
    expectParseCEL(parseCEL(`firstName == 'Steve'`, { fields }), wrapRule());
    // A field cannot be compared to itself
    expectParseCEL(parseCEL(`f1 == f1`, { fields }), wrapRule());
    // A field cannot be compared to itself with a "like" comparison
    expectParseCEL(parseCEL(`f1.contains(f1)`, { fields }), wrapRule());
    // `f1` implicitly forbids the valueSource "field"
    expectParseCEL(parseCEL(`f1 == f2`, { fields }), wrapRule());
    // `f2` explicitly forbids the valueSource "field"
    expectParseCEL(parseCEL(`f2 == f1`, { fields }), wrapRule());
    // `f3` explicitly forbids the valueSource "value"
    expectParseCEL(parseCEL(`f3 == 'Steve'`, { fields }), wrapRule());
    // `f5` implicitly allows the valueSource "field" through getValueSources,
    // but `f7` is not a valid subordinate field
    expectParseCEL(parseCEL(`f5 == f7`, { fields, getValueSources }), wrapRule());
    // `f8` implicitly allows the valueSource "field" through getValueSources,
    // but `f6` is not a valid subordinate field
    expectParseCEL(parseCEL(`f8 == f6`, { fields, getValueSources }), wrapRule());
    // `f9` implicitly allows the valueSource "field" through getValueSources,
    // but `f10` is not a valid subordinate field
    expectParseCEL(parseCEL(`f9 == f10`, { fields, getValueSources }), wrapRule());
    // `f10` implicitly allows the valueSource "field" through getValueSources,
    // but `f5` is not a valid subordinate field
    expectParseCEL(parseCEL(`f10 == f5`, { fields, getValueSources }), wrapRule());
    // independent combinators
    const fieldsForIC = (
      [
        { name: 'f1', label: 'Field 1' },
        { name: 'f3', label: 'Field 3', valueSources: ['field'] },
      ] satisfies Field[]
    ).map(o => toFullOption(o));
    expectParseCELic(
      parseCEL('f1 == f2 && f3 == "f4" && f3 == f4', {
        fields: fieldsForIC,
        independentCombinators: true,
      }),
      wrapRuleIC()
    );
  });
});

it('handles "in" operator', () => {
  expectParseCEL(
    'f1 in ["Test","Test2"]',
    wrapRule({ field: 'f1', operator: 'in', value: 'Test,Test2' })
  );
  expectParseCEL(
    'f1 in ["Te,st","Test2"]',
    wrapRule({ field: 'f1', operator: 'in', value: String.raw`Te\,st,Test2` })
  );
  expectParseCEL(
    'f1 in [f2,f3]',
    wrapRule({ field: 'f1', operator: 'in', value: 'f2,f3', valueSource: 'field' })
  );
  expectParseCEL(
    'f1 in {"f2": "v2", "f3": "v3"}',
    wrapRule({ field: 'f1', operator: 'in', value: 'f2,f3' })
  );
  expectParseCEL(
    '!(f1 in ["Test","Test2"])',
    wrapRule({ field: 'f1', operator: 'notIn', value: 'Test,Test2' })
  );
});

it('outputs lists as arrays', () => {
  expectParseCEL(
    parseCEL('f1 in ["Test","Test2"]', { listsAsArrays: true }),
    wrapRule({ field: 'f1', operator: 'in', value: ['Test', 'Test2'] })
  );
  expectParseCEL(
    parseCEL('f1 in [f2,f3]', { listsAsArrays: true }),
    wrapRule({ field: 'f1', operator: 'in', value: ['f2', 'f3'], valueSource: 'field' })
  );
  expectParseCEL(
    parseCEL('f1 in {"f2": "v2", "f3": "v3"}', { listsAsArrays: true }),
    wrapRule({ field: 'f1', operator: 'in', value: ['f2', 'f3'] })
  );
});

it('handles multiple negations', () => {
  expectParseCEL(
    '!!!f1.contains("Test")',
    wrapRule({ field: 'f1', operator: 'doesNotContain', value: 'Test' })
  );
  expectParseCEL(
    '!!!!f1.contains("Test")',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Test' })
  );
  expectParseCEL(
    '!!!(f1.contains("Test"))',
    wrapRule({ field: 'f1', operator: 'doesNotContain', value: 'Test' })
  );
  expectParseCEL(
    '!!!!(f1.contains("Test"))',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Test' })
  );
});

it('handles independent combinators', () => {
  expectParseCELic('(f1 == "Test")', { rules: [{ field: 'f1', operator: '=', value: 'Test' }] });
  expectParseCELic('f1 == "Test"', { rules: [{ field: 'f1', operator: '=', value: 'Test' }] });
  expectParseCELic('f1 == "Test" && f2 == "Test2" || f3 == "Test3"', {
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      'and',
      { field: 'f2', operator: '=', value: 'Test2' },
      'or',
      { field: 'f3', operator: '=', value: 'Test3' },
    ],
  });
  expectParseCELic('!f1.f2.startsWith("Test") && f3 > 26 || !!f4.f5.endsWith("Test")', {
    rules: [
      { field: 'f1.f2', operator: 'doesNotBeginWith', value: 'Test' },
      'and',
      { field: 'f3', operator: '>', value: 26 },
      'or',
      { field: 'f4.f5', operator: 'endsWith', value: 'Test' },
    ],
  });
});

it('generates IDs', () => {
  expectParseCEL(
    `firstName == "Steve"`,
    expect.objectContaining({
      id: expect.any(String),
      ...wrapRule({ id: expect.any(String), field: 'firstName', operator: '=', value: 'Steve' }),
    }),
    { generateIDs: true }
  );
});

it('ignores things', () => {
  const expressionsToIgnore = [
    '',
    'f1 == f2 ? f3 : f4',
    'f1 == f2("")',
    '(f1 == f2(""))',
    'true',
    'f1 in ["Test",f2]',
    'f1 in {["f2"]: "v2", "f3": "v3"}',
    'f1 in {f2: "v2", "f3": "v3"}',
  ];

  for (const pr of expressionsToIgnore) {
    expectParseCEL(pr, wrapRule());
  }
});

it('handles custom expressions', () => {
  expectParseCEL(
    'opted_in_at.isBirthday(-1)',
    wrapRule({ field: 'opted_in_at', operator: 'isBirthday' as DefaultOperatorName, value: -1 }),
    {
      customExpressionHandler: expr => {
        if (
          isCELMember(expr) &&
          isCELIdentifier(expr.left!) &&
          !!expr.right &&
          expr.list?.value.length === 1 &&
          isCELNumericLiteral(expr.list.value[0])
        )
          return {
            field: expr.left.value,
            operator: expr.right.value,
            value: expr.list.value[0].value,
          };
        return null;
      },
    }
  );
});

it('handles custom expressions in subqueries', () => {
  const subqueryFields: FullField[] = [
    { name: 'user', value: 'user', label: 'User' },
    { name: 'user.features', value: 'user.features', label: 'User Features' },
    { name: 'features', value: 'features', label: 'Features' },
    { name: '', value: '', label: 'Empty Field' },
  ];

  for (const m of ['matches', 'isTall']) {
    expectParseCEL(
      `user.features.exists(elem_alias, elem_alias.${m}("tall"))`,
      wrapRule({
        field: 'user.features',
        operator: '=',
        match: { mode: 'some' },
        value: {
          combinator: 'and',
          rules: [{ field: '', operator: m as DefaultOperatorName, value: 'tall' }],
        },
      }),
      {
        fields: subqueryFields,
        customExpressionHandler: expr => {
          if (
            isCELMember(expr) &&
            isCELIdentifier(expr.left!) &&
            !!expr.right &&
            expr.list?.value.length === 1 &&
            isCELStringLiteral(expr.list.value[0])
          )
            return {
              field: expr.left.value,
              operator: expr.right.value,
              value: expr.list.value[0].value.slice(1, -1), // Remove quotes
            };
          return null;
        },
      }
    );
  }
});

describe('subqueries', () => {
  const subqueryFields: FullField[] = [
    { name: 'tourStops', value: 'tourStops', label: 'Tour Stops' },
    { name: 'city', value: 'city', label: 'City' },
    { name: 'stringArray', value: 'stringArray', label: 'String Array' },
    { name: 'users', value: 'users', label: 'Users' },
    { name: 'age', value: 'age', label: 'Age' },
    { name: 'active', value: 'active', label: 'Active' },
    { name: 'products', value: 'products', label: 'Products' },
    { name: 'category.name', value: 'category.name', label: 'Category Name' },
    { name: 'events', value: 'events', label: 'Events' },
    { name: 'type', value: 'type', label: 'Type' },
    { name: 'items', value: 'items', label: 'Items' },
    { name: 'price', value: 'price', label: 'Price' },
    { name: 'tags', value: 'tags', label: 'Tags' },
    { name: 'names', value: 'names', label: 'Names' },
    { name: 'scores', value: 'scores', label: 'Scores' },
    { name: 'email', value: 'email', label: 'Email' },
    { name: 'status', value: 'status', label: 'Status' },
    { name: 'orders', value: 'orders', label: 'Orders' },
    { name: 'total', value: 'total', label: 'Total' },
    { name: 'customer.premium', value: 'customer.premium', label: 'Customer Premium' },
    { name: 'verified', value: 'verified', label: 'Verified' },
    { name: 'admins', value: 'admins', label: 'Admins' },
    { name: '', value: '', label: 'Empty Field' }, // For primitive array operations,
  ];

  describe('.all()', () => {
    it('basic', () => {
      expectParseCEL(
        'tourStops.all(elem_alias, elem_alias.city == "Milan")',
        wrapRule({
          field: 'tourStops',
          operator: '=',
          match: { mode: 'all' },
          value: { combinator: 'and', rules: [{ field: 'city', operator: '=', value: 'Milan' }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('primitive array', () => {
      expectParseCEL(
        'stringArray.all(elem_alias, elem_alias.contains("test"))',
        wrapRule({
          field: 'stringArray',
          operator: '=',
          match: { mode: 'all' },
          value: { combinator: 'and', rules: [{ field: '', operator: 'contains', value: 'test' }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('complex condition', () => {
      expectParseCEL(
        'users.all(user, user.age >= 18 && user.active == true)',
        wrapRule({
          field: 'users',
          operator: '=',
          match: { mode: 'all' },
          value: {
            combinator: 'and',
            rules: [
              { field: 'age', operator: '>=', value: 18 },
              { field: 'active', operator: '=', value: true },
            ],
          },
        }),
        { fields: subqueryFields }
      );
    });
  });

  describe('nested subqueries', () => {
    it('parses depth-suffixed element aliases without shadowing', () => {
      expectParseCEL(
        'tourStops.exists(elem_alias, elem_alias.users.all(elem_alias_1, elem_alias_1.city == "Milan"))',
        wrapRule({
          field: 'tourStops',
          operator: '=',
          match: { mode: 'some' },
          value: {
            combinator: 'and',
            rules: [
              {
                field: 'users',
                operator: '=',
                match: { mode: 'all' },
                value: {
                  combinator: 'and',
                  rules: [{ field: 'city', operator: '=', value: 'Milan' }],
                },
              },
            ],
          },
        }),
        { fields: subqueryFields }
      );
    });
  });

  describe('.exists()', () => {
    it('basic', () => {
      expectParseCEL(
        'tourStops.exists(elem_alias, elem_alias.city == "Milan")',
        wrapRule({
          field: 'tourStops',
          operator: '=',
          match: { mode: 'some' },
          value: { combinator: 'and', rules: [{ field: 'city', operator: '=', value: 'Milan' }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('nested property', () => {
      expectParseCEL(
        'products.exists(item, item.category.name == "Electronics")',
        wrapRule({
          field: 'products',
          operator: '=',
          match: { mode: 'some' },
          value: {
            combinator: 'and',
            rules: [{ field: 'category.name', operator: '=', value: 'Electronics' }],
          },
        }),
        { fields: subqueryFields }
      );
    });

    it('multiple conditions using OR', () => {
      expectParseCEL(
        'events.exists(event, event.type == "click" || event.type == "view")',
        wrapRule({
          field: 'events',
          operator: '=',
          match: { mode: 'some' },
          value: {
            combinator: 'or',
            rules: [
              { field: 'type', operator: '=', value: 'click' },
              { field: 'type', operator: '=', value: 'view' },
            ],
          },
        }),
        { fields: subqueryFields }
      );
    });
  });

  describe('negated .exists() ("none" mode)', () => {
    it('basic negation', () => {
      expectParseCEL(
        '!!!tourStops.exists(elem_alias, elem_alias.city == "Milan")',
        {
          combinator: 'and',
          not: true,
          rules: [
            {
              field: 'tourStops',
              operator: '=',
              match: { mode: 'some' },
              value: {
                combinator: 'and',
                rules: [{ field: 'city', operator: '=', value: 'Milan' }],
              },
            },
          ],
        },

        // Alternative:

        // wrapRule({
        //   field: 'tourStops',
        //   operator: '=',
        //   match: { mode: 'none' },
        //   value: { combinator: 'and', rules: [{ field: 'city', operator: '=', value: 'Milan' }] },
        // }),
        { fields: subqueryFields }
      );
    });

    it('basic negation (ic)', () => {
      expectParseCELic(
        '!!!tourStops.exists(elem_alias, elem_alias.city == "Milan")',
        {
          not: true,
          rules: [
            {
              field: 'tourStops',
              operator: '=',
              match: { mode: 'some' },
              value: { rules: [{ field: 'city', operator: '=', value: 'Milan' }] },
            },
          ],
        },
        { fields: subqueryFields }
      );
    });

    it('group negation', () => {
      expectParseCEL(
        '!tourStops.all(elem_alias, elem_alias.city == "Milan" || elem_alias.city == "Siena")',
        {
          combinator: 'and',
          not: true,
          rules: [
            {
              field: 'tourStops',
              operator: '=',
              match: { mode: 'all' },
              value: {
                combinator: 'or',
                rules: [
                  { field: 'city', operator: '=', value: 'Milan' },
                  { field: 'city', operator: '=', value: 'Siena' },
                ],
              },
            },
          ],
        },
        { fields: subqueryFields }
      );
    });

    it('group negation (ic)', () => {
      expectParseCELic(
        '!tourStops.all(elem_alias, elem_alias.city == "Milan" || elem_alias.city == "Siena")',
        {
          not: true,
          rules: [
            {
              field: 'tourStops',
              operator: '=',
              match: { mode: 'all' },
              value: {
                rules: [
                  { field: 'city', operator: '=', value: 'Milan' },
                  'or',
                  { field: 'city', operator: '=', value: 'Siena' },
                ],
              },
            },
          ],
        },
        { fields: subqueryFields }
      );
    });

    it('with parentheses', () => {
      expectParseCEL(
        '!(items.exists(item, item.price > 100))',
        {
          combinator: 'and',
          not: true,
          rules: [
            {
              combinator: 'and',
              rules: [
                {
                  field: 'items',
                  operator: '=',
                  match: { mode: 'some' },
                  value: {
                    combinator: 'and',
                    rules: [{ field: 'price', operator: '>', value: 100 }],
                  },
                },
              ],
            },
          ],
        },
        { fields: subqueryFields }
      );
    });
  });

  describe('various operators', () => {
    it('contains operator', () => {
      expectParseCEL(
        'tags.exists(tag, tag.contains("important"))',
        wrapRule({
          field: 'tags',
          operator: '=',
          match: { mode: 'some' },
          value: {
            combinator: 'and',
            rules: [{ field: '', operator: 'contains', value: 'important' }],
          },
        }),
        { fields: subqueryFields }
      );
    });

    it('startsWith operator', () => {
      expectParseCEL(
        'names.all(name, name.startsWith("Mr"))',
        wrapRule({
          field: 'names',
          operator: '=',
          match: { mode: 'all' },
          value: { combinator: 'and', rules: [{ field: '', operator: 'beginsWith', value: 'Mr' }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('numeric comparison', () => {
      expectParseCEL(
        'scores.exists(score, score >= 90)',
        wrapRule({
          field: 'scores',
          operator: '=',
          match: { mode: 'some' },
          value: { combinator: 'and', rules: [{ field: '', operator: '>=', value: 90 }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('null checks', () => {
      expectParseCEL(
        'users.all(user, user.email != null)',
        wrapRule({
          field: 'users',
          operator: '=',
          match: { mode: 'all' },
          value: {
            combinator: 'and',
            rules: [{ field: 'email', operator: 'notNull', value: null }],
          },
        }),
        { fields: subqueryFields }
      );
    });
  });

  describe('ic', () => {
    it('.exists()', () => {
      expectParseCELic(
        'items.exists(item, item.price > 50)',
        {
          rules: [
            {
              field: 'items',
              operator: '=',
              match: { mode: 'some' },
              value: { rules: [{ field: 'price', operator: '>', value: 50 }] },
            },
          ],
        },
        { fields: subqueryFields }
      );
    });

    it('.all()', () => {
      expectParseCELic(
        'users.all(user, user.active == true)',
        {
          rules: [
            {
              field: 'users',
              operator: '=',
              match: { mode: 'all' },
              value: { rules: [{ field: 'active', operator: '=', value: true }] },
            },
          ],
        },
        { fields: subqueryFields }
      );
    });
  });

  it('complex nested properties', () => {
    expectParseCEL(
      'orders.exists(order, order.total > 100 && order.status == "shipped" && order.customer.premium == true)',
      wrapRule({
        field: 'orders',
        operator: '=',
        match: { mode: 'some' },
        value: {
          combinator: 'and',
          rules: [
            { field: 'total', operator: '>', value: 100 },
            { field: 'status', operator: '=', value: 'shipped' },
            { field: 'customer.premium', operator: '=', value: true },
          ],
        },
      }),
      { fields: subqueryFields }
    );
  });

  it('subqueries in larger expressions', () => {
    expectParseCEL(
      'status == "active" && items.exists(item, item.price > 100)',
      wrapRule([
        { field: 'status', operator: '=', value: 'active' },
        {
          field: 'items',
          operator: '=',
          match: { mode: 'some' },
          value: { combinator: 'and', rules: [{ field: 'price', operator: '>', value: 100 }] },
        },
      ]),
      { fields: subqueryFields }
    );

    expectParseCEL(
      'users.all(user, user.verified == true) || admins.exists(admin, admin.active == true)',
      wrapRule(
        [
          {
            field: 'users',
            operator: '=',
            match: { mode: 'all' },
            value: {
              combinator: 'and',
              rules: [{ field: 'verified', operator: '=', value: true }],
            },
          },
          {
            field: 'admins',
            operator: '=',
            match: { mode: 'some' },
            value: { combinator: 'and', rules: [{ field: 'active', operator: '=', value: true }] },
          },
        ],
        'or'
      ),
      { fields: subqueryFields }
    );
  });

  it('returns empty query for invalid subquery syntax', () => {
    // Missing second argument
    expectParseCEL(
      'tourStops.all(elem_alias)',
      { combinator: 'and', rules: [] },
      { fields: subqueryFields }
    );

    // Commented out: Ignore extra arguments
    // // Too many arguments
    // testParseCEL(
    //   'tourStops.exists(elem_alias, elem_alias.city == "Milan", extra)',
    //   { combinator: 'and', rules: [] },
    //   { fields: subqueryFields }
    // );

    // Invalid method name
    expectParseCEL(
      'tourStops.some(elem_alias, elem_alias.city == "Milan")',
      { combinator: 'and', rules: [] },
      { fields: subqueryFields }
    );

    // Non-identifier as field
    expectParseCEL(
      '"literal".all(elem_alias, elem_alias == "test")',
      { combinator: 'and', rules: [] },
      { fields: subqueryFields }
    );
  });

  describe('alias transformation edge cases', () => {
    it('transforms like expressions with alias', () => {
      expectParseCEL(
        'tourStops.exists(tourStop, tourStop.city.contains("Las "))',
        wrapRule({
          field: 'tourStops',
          operator: '=',
          match: { mode: 'some' },
          value: {
            combinator: 'and',
            rules: [{ field: 'city', operator: 'contains', value: 'Las ' }],
          },
        }),
        { fields: subqueryFields }
      );
    });

    it('transforms negated like expressions with alias', () => {
      expectParseCEL(
        'items.exists(item, !item.contains("test"))',
        wrapRule({
          field: 'items',
          operator: '=',
          match: { mode: 'some' },
          value: {
            combinator: 'and',
            rules: [{ field: '', operator: 'doesNotContain', value: 'test' }],
          },
        }),
        { fields: subqueryFields }
      );
    });

    it('transforms expressions with expression groups', () => {
      expectParseCEL(
        'items.exists(item, (item.price > 100))',
        wrapRule({
          field: 'items',
          operator: '=',
          match: { mode: 'some' },
          value: { combinator: 'and', rules: [{ field: 'price', operator: '>', value: 100 }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('transforms expressions with multiple negations', () => {
      expectParseCEL(
        'items.all(item, !!(item.active == true))',
        wrapRule({
          field: 'items',
          operator: '=',
          match: { mode: 'all' },
          value: { combinator: 'and', rules: [{ field: 'active', operator: '=', value: true }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('transforms like expressions with alias', () => {
      expectParseCEL(
        'items.exists(item, item.contains("test"))',
        wrapRule({
          field: 'items',
          operator: '=',
          match: { mode: 'some' },
          value: { combinator: 'and', rules: [{ field: '', operator: 'contains', value: 'test' }] },
        }),
        { fields: subqueryFields }
      );
    });

    it('transforms complex nested expressions with negated like expressions', () => {
      expectParseCEL(
        'items.exists(item, item.name.contains("test") && !item.description.contains("old"))',
        wrapRule({
          field: 'items',
          operator: '=',
          match: { mode: 'some' },
          value: {
            combinator: 'and',
            rules: [
              { field: 'name', operator: 'contains', value: 'test' },
              { field: 'description', operator: 'doesNotContain', value: 'old' },
            ],
          },
        }),
        { fields: subqueryFields }
      );
    });

    it('strips the alias from negated chains and subqueries', () => {
      expect(parseCEL('x.all(i, !i.a.b.startsWith("c"))').rules[0]).toHaveProperty('value', {
        combinator: 'and',
        rules: [{ field: 'a.b', operator: 'doesNotBeginWith', value: 'c' }],
      });
      expect(parseCEL('x.all(i, !i.y.exists(j, j == 1))').rules[0]).toHaveProperty('value', {
        combinator: 'and',
        not: true,
        rules: [
          {
            field: 'y',
            operator: '=',
            match: { mode: 'some' },
            value: { combinator: 'and', rules: [{ field: '', operator: '=', value: 1 }] },
          },
        ],
      });
    });
  });
});

describe('matches/doesNotMatch', () => {
  const rf = { combinator: 'and' as const };
  it('parses regex when opted in', () => {
    expect(
      parseCEL(`f.matches("(?i)a\\\\d") && !f.matches("^x") && f.matches(g)`, { parseRegex: true })
    ).toEqual({
      ...rf,
      rules: [
        { field: 'f', operator: 'matches', value: 'a\\d', regexFlags: 'i' },
        { field: 'f', operator: 'doesNotMatch', value: '^x' },
        { field: 'f', operator: 'matches', value: 'g', valueSource: 'field' },
      ],
    });
  });
  it('ignores regex w/o opt-in or invalid field', () => {
    expect(parseCEL(`f.matches("a")`)).toEqual({ ...rf, rules: [] });
    const fields = [{ name: 'f', label: 'F', operators: [{ name: 'matches', label: 'm' }] }];
    expect(parseCEL(`f.matches("a")`, { fields })).toEqual({
      ...rf,
      rules: [{ field: 'f', operator: 'matches', value: 'a' }],
    });
    expect(parseCEL(`f.matches("a") && f.matches(g)`, { fields, parseRegex: true })).toEqual({
      ...rf,
      rules: [{ field: 'f', operator: 'matches', value: 'a' }],
    });
  });
});

it('round-trips matches', () => {
  const q = wrapRule({ field: 'f', operator: 'matches', value: 'a\\d', regexFlags: 'i' });
  expect(parseCEL(formatQuery(q, 'cel'), { parseRegex: true })).toEqual(q);
});

it('rejects matches on invalid field', () => {
  expect(
    parseCEL(`f.matches("a")`, { parseRegex: true, fields: [{ name: 'g', label: 'G' }] })
  ).toEqual({ combinator: 'and', rules: [] });
});

describe('grammar precedence', () => {
  const parser = new CELParser();
  // Renders the AST w/ explicit grouping
  const show = (n: CELExpression): string => {
    const x = n as CELExpression & Record<string, CELExpression & { value?: unknown }>;
    if (n.type === 'Relation') return `(${show(x.left)} ${x.operator} ${show(x.right)})`;
    if (n.type === 'ConditionalExpr')
      return `(${show(x.condition)} ? ${show(x.valueIfTrue)} : ${show(x.valueIfFalse)})`;
    if (n.type === 'ConditionalAnd') return `(${show(x.left)} && ${show(x.right)})`;
    if (n.type === 'ConditionalOr') return `(${show(x.left)} || ${show(x.right)})`;
    if (n.type === 'Multiplication') return `(${show(x.left)} * ${show(x.right)})`;
    if (n.type === 'Subtraction') return `(${show(x.left)} - ${show(x.right)})`;
    if (n.type === 'List') {
      const items = (x.value as unknown as { value: CELExpression[] }).value;
      return `[${items.map(show).join(', ')}]`;
    }
    return `${(n as CELExpression & { value: unknown }).value}`;
  };
  const p = (cel: string) => show(parser.parse(cel).value);

  it('binds arithmetic tighter than relations', () => {
    expect(p('a >= 1.5 * b')).toBe('(a >= (1.5 * b))');
    expect(p('a * 2 > b - 1 && c == d')).toBe('(((a * 2) > (b - 1)) && (c == d))');
  });

  it('binds ternary loosest, right-associative', () => {
    expect(p('a > 1 ? b : c')).toBe('((a > 1) ? b : c)');
    expect(p('a && b ? x : y')).toBe('((a && b) ? x : y)');
    expect(p('x ? y : z ? u : v')).toBe('(x ? y : (z ? u : v))');
  });

  it('distinguishes subtraction from negative literals', () => {
    expect(p('a >= b-1')).toBe('(a >= (b - 1))');
    expect(p('a - -2.5 > -3')).toBe('((a - -2.5) > -3)');
    expect(p('a == - 4')).toBe('(a == -4)');
  });

  it('groups mixed relations left-associatively', () => {
    expect(p('a == b in [true, false]')).toBe('((a == b) in [true, false])');
    expect(p('a < b == c')).toBe('((a < b) == c)');
  });
});

describe('string escapes (#1135)', () => {
  const v = (cel: string) => (parseCEL(`s == ${cel}`).rules[0] as DefaultRuleType).value;

  it('lexes escaped quotes and unescapes', () => {
    expect(v(String.raw`"a\"b"`)).toBe('a"b');
    expect(v(String.raw`'a\'b'`)).toBe("a'b");
    expect(v(String.raw`"a\\b"`)).toBe(String.raw`a\b`);
    expect(v(String.raw`"a\\"`)).toBe('a\\');
    expect(v(String.raw`"""a\"""b"""`)).toBe('a"""b');
    expect(v(String.raw`'''a\'''b'''`)).toBe("a'''b");
    expect(v(`"""a"b""c"""`)).toBe('a"b""c');
    expect(v(`'''a'b''c'''`)).toBe("a'b''c");
  });

  it('unescapes all CEL escape sequences', () => {
    expect(v('"\\a\\b\\f\\n\\r\\t\\v\\?\\`"')).toBe('\u0007\b\f\n\r\t\v?`');
    expect(v(String.raw`"\x41\X42\u0043\U0001F600\101"`)).toBe('ABC\u{1F600}A');
    expect(v(String.raw`"\UFFFFFFFF"`)).toBe(String.raw`\UFFFFFFFF`);
  });

  it('does not unescape raw strings', () => {
    expect(v(String.raw`r"a\nb"`)).toBe(String.raw`a\nb`);
    expect(v(String.raw`R'a\'`)).toBe('a\\');
    expect(v(String.raw`r"""a\"b"""`)).toBe(String.raw`a\"b`);
    expect(v(String.raw`r'''a\'b'''`)).toBe(String.raw`a\'b`);
  });

  it('round-trips values with quotes and backslashes', () => {
    for (const value of [
      'a"b',
      String.raw`a\b`,
      String.raw`a\"b`,
      '\\',
      "a'b",
      String.raw`\u0041`,
      'a\nb',
      'a\rb',
      'a\r\nb',
    ]) {
      for (const operator of ['=', 'contains', 'beginsWith', 'endsWith', 'in'] as const) {
        const q = wrapRule({ field: 's', operator, value });
        // `in` values are serialized lists; compare against canonical (re-joined) form
        const expected =
          operator === 'in'
            ? wrapRule({ field: 's', operator, value: joinWith(splitBy(value)) })
            : q;
        expect(parseCEL(formatQuery(q, 'cel'))).toEqual(expected);
      }
    }
  });
});

describe('hexadecimal bigints (#1229)', () => {
  const big = 0x20_00_00_00_00_00_01n;

  it.each([
    ['0x20000000000001', big],
    ['-0x20000000000001', -big],
    ['0x20000000000001u', big],
    ['0x5', 5],
    ['-0x5', -5],
  ])('imports %s', (literal, value) => {
    expect(parseCEL(`f == ${literal} && g == 1`, { bigIntOnOverflow: true }).rules).toEqual([
      { field: 'f', operator: '=', value },
      { field: 'g', operator: '=', value: 1 },
    ]);
  });
});

describe('lists of fields (#1235)', () => {
  const fields = ['a', 'b', 'c'].map(name => ({ name, label: name }));
  const getValueSources = (): ValueSources => ['value', 'field'];
  const options: ParseCELOptionsStandard = { fields, getValueSources };
  const rule = (operator: string, value: string | string[]) => ({
    field: 'a',
    operator,
    value,
    valueSource: 'field',
  });

  it.each([
    ['a in [b, c]', 'in', ['b', 'c']],
    ['!(a in [b, c])', 'notIn', ['b', 'c']],
    ['a in [b]', 'in', ['b']],
  ])('imports %s', (cel, operator, values) => {
    expect(parseCEL(cel, options).rules).toEqual([rule(operator, values.join(','))]);
    expect(parseCEL(cel, { ...options, listsAsArrays: true }).rules).toEqual([
      rule(operator, values),
    ]);
  });

  it.each(['a in [b, d]', 'a in [a, b]', 'a in [constructor]'])('ignores %s', cel => {
    expect(parseCEL(cel, options).rules).toEqual([]);
    expect(parseCEL(cel, { ...options, listsAsArrays: true }).rules).toEqual([]);
  });

  it('requires the "field" value source', () => {
    expect(parseCEL('a in [b, c]', { fields }).rules).toEqual([]);
  });
});

describe('empty lists and argument lists (#1275)', () => {
  it.each([
    ['b in []', 'in'],
    ['!(b in [])', 'notIn'],
  ])('round-trips %s', (cel, operator) => {
    const query = parseCEL(cel);
    expect(query.rules).toEqual([{ field: 'b', operator, value: '' }]);
    expect(formatQuery(query, 'cel')).toBe(cel);
    expect(parseCEL(cel, { listsAsArrays: true }).rules).toEqual([
      { field: 'b', operator, value: [] },
    ]);
  });

  it.each(['x.size() >= 1', 'a == f()', 'a == .f()', 'x.size()'])('only ignores %s', cel => {
    expect(parseCEL(`${cel} && b == 1`).rules).toEqual([{ field: 'b', operator: '=', value: 1 }]);
  });
});

describe('negated custom expressions (#1273)', () => {
  it.each(['custom', 'doesNotCustom'])('negates handler results with "%s"', operator => {
    const rule = { field: 'b', operator, value: 'x' };
    const options: ParseCELOptionsStandard = { customExpressionHandler: () => ({ ...rule }) };
    const negated = { combinator: 'and', rules: [rule], not: true };

    for (const cel of ['!b.matches("x")', '!(b.matches("x"))']) {
      expect(parseCEL(cel, options)).toEqual(negated);
    }
    expect(parseCEL('!(((b.matches("x"))))', options)).toEqual({
      combinator: 'and',
      rules: [{ combinator: 'and', rules: [rule] }],
      not: true,
    });
    expect(parseCEL('!(b.custom("x"))', options)).toEqual({
      combinator: 'and',
      rules: [{ combinator: 'and', rules: [rule] }],
      not: true,
    });
    expect(parseCEL('!!b.matches("x")', options).rules).toEqual([rule]);
    expect(
      parseCEL('!b.matches("x")', {
        customExpressionHandler: () => ({ ...rule }),
        independentCombinators: true,
      })
    ).toEqual({ rules: [rule], not: true });
  });
});

describe('map keys (#1261)', () => {
  const fields = ['a', 'b', 'c'].map(name => ({ name, label: name }));
  const options: ParseCELOptionsStandard = {
    fields,
    getValueSources: () => ['value', 'field'],
    listsAsArrays: true,
  };

  it('imports identifier keys as fields', () => {
    expect(parseCEL('a in {b: 1, c: 2}', options).rules).toEqual([
      { field: 'a', operator: 'in', value: ['b', 'c'], valueSource: 'field' },
    ]);
  });

  it.each(['a in {d: 1}', 'a in {b: 1, "c": 2}', 'a in {f(): 1}'])('ignores %s', cel => {
    expect(parseCEL(cel, options).rules).toEqual([]);
  });

  it('imports non-finite keys like list items', () => {
    expect(parseCEL('a in {double("NaN"): 1}', options).rules).toEqual([
      { field: 'a', operator: 'in', value: [Number.NaN] },
    ]);
  });

  it('requires the "field" value source', () => {
    expect(parseCEL('a in {b: 1}', { fields }).rules).toEqual([]);
  });
});

describe('subquery aliases (#1260)', () => {
  const value = (cel: string) => (parseCEL(cel).rules[0] as DefaultRuleType | undefined)?.value;
  const leaf = { field: 'a', operator: 'in', value: 'b', valueSource: 'field' };

  it.each(['x.all(i, i.a in [i.b])', 'x.all(i, i.a in {i.b: 1})'])('strips it in %s', cel => {
    expect(value(cel)).toEqual({ combinator: 'and', rules: [leaf] });
  });

  it.each([
    'i.y.exists(j, j.c == i.b)',
    'i.y.exists(j, i.b == j.c)',
    'i.y.exists(j, !i.b.contains("c"))',
    'i.y.exists(j, j.c in [i])',
    'i["a"] == 1',
    'i.y.all(j, j.z.all(i, i["a"] == 1))',
    'i.y.all(j, j.z.all(k, k.a == i.b))',
    '!i["a"].contains("q")',
  ])('ignores %s', condition => {
    expect(parseCEL(`x.all(i, ${condition})`).rules).toEqual([]);
    expect(parseCEL(`!x.all(i, ${condition})`).rules).toEqual([]);
  });

  const subquery = (field: string, mode: string, rules: unknown[], combinator = 'and') => ({
    field,
    operator: '=',
    match: { mode },
    value: { combinator, rules },
  });
  const eq = (field: string) => ({ field, operator: '=', value: 1 });

  it.each([
    ['x.all(i, i.y.all(i, i.a == 1))', subquery('y', 'all', [eq('a')])],
    ['x.all(i, i.y.all(j, j.i == 1))', subquery('y', 'all', [eq('i')])],
    [
      'x.all(i, i.y.all(j, j.z.all(i, i.a == 1)))',
      subquery('y', 'all', [subquery('z', 'all', [eq('a')])]),
    ],
    [
      'x.all(i, i.y.all(j, j.z.exists(i, i.a == 1 || i.b == 1)))',
      subquery('y', 'all', [subquery('z', 'some', [eq('a'), eq('b')], 'or')]),
    ],
  ])('allows shadowed aliases and properties named like outer aliases in %s', (cel, inner) => {
    expect(parseCEL(cel).rules).toEqual([subquery('x', 'all', [inner])]);
  });

  it.each([
    ['f(i.b + 1)', 'f(b + 1)'],
    ['(i.b < i.c ? i.b : i.c)', '(b < c ? b : c)'],
    ['i.b.f(i.c) + 1', 'b.f(c) + 1'],
    ['i.b.f(g(i.c), [i.d]) + 1', 'b.f(g(c), [d]) + 1'],
  ])('strips it from expression operand %s', (operand, stripped) => {
    const capture = (cel: string) => {
      const operands: unknown[] = [];
      parseCEL(cel, {
        getExpression: node => {
          operands.push(node);
          return null;
        },
      });
      return operands;
    };
    const expected = capture(`a == ${stripped}`);

    expect(expected).toHaveLength(1);
    expect(capture(`x.all(i, i.a == ${operand})`)).toEqual(expected);
  });

  it('keeps nested subquery bodies intact when checking outer aliases', () => {
    expect(parseCEL('x.all(i, i.y.exists(j, j.c == i.b) && i.a == 1)').rules).toHaveLength(1);
    expect(value('x.all(i, i.y.exists(j, j.c == i.b) && i.a == 1)')).toEqual({
      combinator: 'and',
      rules: [{ field: 'a', operator: '=', value: 1 }],
    });
  });
});

describe('subquery fields (#1260)', () => {
  const fields = [{ name: 'x', label: 'x' }];
  const inner = (field: string, mode: string, value: unknown) => ({
    field,
    operator: '=',
    match: { mode },
    value: { combinator: 'and', rules: [value] },
  });
  const leaf = { field: 'a', operator: 'in', value: '1' };

  it('does not validate inner fields', () => {
    expect(parseCEL('x.all(i, i.a in [1])', { fields }).rules).toEqual([inner('x', 'all', leaf)]);
    expect(parseCEL('!x.exists(i, i.y.all(j, j.a in [1]))', { fields }).rules).toEqual([
      inner('x', 'some', inner('y', 'all', leaf)),
    ]);
  });

  it('still validates outer fields, including after a subquery', () => {
    expect(parseCEL('z.all(i, i.a in [1])', { fields }).rules).toEqual([]);
    expect(parseCEL('x.all(i, i.a in [1]) && a == 1', { fields }).rules).toEqual([
      inner('x', 'all', leaf),
    ]);
  });

  it('ignores top-level field operators for inner "matches"', () => {
    const regexFields = [...fields, { name: 'a', label: 'a', operators: [{ name: 'matches' }] }];
    const cel = 'x.all(i, i.a.matches("b"))';
    expect(parseCEL(cel, { fields: regexFields as FullField[] }).rules).toEqual([]);
    expect(parseCEL(cel, { fields, parseRegex: true }).rules).toEqual([
      inner('x', 'all', { field: 'a', operator: 'matches', value: 'b' }),
    ]);
  });
});
