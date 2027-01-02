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
import { formatQuery } from '../formatQuery';
import { toFullOption } from '../optGroupUtils';
import type { ParseJSONataOptions } from './parseJSONata';
import { parseJSONata } from './parseJSONata';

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

const expectParseJSONata = (
  parseResult: DefaultRuleGroupType | string,
  expectedResult: DefaultRuleGroupType,
  options?: Except<ParseJSONataOptions, 'independentCombinators'>
) => {
  expect(
    typeof parseResult === 'string'
      ? options
        ? parseJSONata(parseResult, options)
        : parseJSONata(parseResult)
      : parseResult
  ).toEqual(expectedResult);
};
const expectParseJSONataIC = (
  parseResult: DefaultRuleGroupTypeIC | string,
  expectedResult: DefaultRuleGroupTypeIC,
  options?: Except<ParseJSONataOptions, 'independentCombinators'>
) => {
  expect(
    typeof parseResult === 'string'
      ? parseJSONata(parseResult, { ...options, independentCombinators: true })
      : parseResult
  ).toEqual(expectedResult);
};

it('works for basic relations', () => {
  expectParseJSONata('f1 = "Test"', wrapRule({ field: 'f1', operator: '=', value: 'Test' }));
  expectParseJSONata('f1.f2 = "Test"', wrapRule({ field: 'f1.f2', operator: '=', value: 'Test' }));
  expectParseJSONata(
    'f1.f2.f3 = "Test"',
    wrapRule({ field: 'f1.f2.f3', operator: '=', value: 'Test' })
  );
  expectParseJSONata('(f1 = "Test")', wrapRule({ field: 'f1', operator: '=', value: 'Test' }));
  expectParseJSONata('f1 != "Test"', wrapRule({ field: 'f1', operator: '!=', value: 'Test' }));
  expectParseJSONata('f1 > 1', wrapRule({ field: 'f1', operator: '>', value: 1 }));
  expectParseJSONata('f1 >= 1', wrapRule({ field: 'f1', operator: '>=', value: 1 }));
  expectParseJSONata('f1 < 1', wrapRule({ field: 'f1', operator: '<', value: 1 }));
  expectParseJSONata('f1 <= 1', wrapRule({ field: 'f1', operator: '<=', value: 1 }));
  expectParseJSONata('f1 = 12.14', wrapRule({ field: 'f1', operator: '=', value: 12.14 }));
  // JSONata does not support hexadecimal literals (JSON number syntax only)
  expectParseJSONata('f1 = null', wrapRule({ field: 'f1', operator: 'null', value: null }));
  expectParseJSONata('f1 != null', wrapRule({ field: 'f1', operator: 'notNull', value: null }));
  expectParseJSONata('f1 = true', wrapRule({ field: 'f1', operator: '=', value: true }));
  expectParseJSONata('f1 = false', wrapRule({ field: 'f1', operator: '=', value: false }));
  // flips operators
  expectParseJSONata('"Test" = f1', wrapRule({ field: 'f1', operator: '=', value: 'Test' }));
  expectParseJSONata('"Test" = f1.f2', wrapRule({ field: 'f1.f2', operator: '=', value: 'Test' }));
  expectParseJSONata(
    '"Test" = f1.f2.f3',
    wrapRule({ field: 'f1.f2.f3', operator: '=', value: 'Test' })
  );
  expectParseJSONata('1214 > f1', wrapRule({ field: 'f1', operator: '<', value: 1214 }));
  expectParseJSONata('1214 >= f1', wrapRule({ field: 'f1', operator: '<=', value: 1214 }));
  expectParseJSONata('1214 < f1', wrapRule({ field: 'f1', operator: '>', value: 1214 }));
  expectParseJSONata('1214 <= f1', wrapRule({ field: 'f1', operator: '>=', value: 1214 }));
});

it.each([
  { expectPJ: expectParseJSONata, w: wrapRule, rgt: '' },
  { expectPJ: expectParseJSONataIC, w: wrapRuleIC, rgt: ' (ic)' },
  // oxlint-disable-next-line typescript/no-explicit-any
])('compacts "between" rule groups$rgt', ({ expectPJ, w }: any) => {
  expectPJ('f1 >= 0 and f1 <= 1', w({ field: 'f1', operator: 'between', value: [0, 1] }));
  expectPJ('f1 <= 1 and f1 >= 0', w({ field: 'f1', operator: 'between', value: [0, 1] }));
  expectPJ('f1 < 0 or f1 > 1', w({ field: 'f1', operator: 'notBetween', value: [0, 1] }));
  expectPJ('f1 > 1 or f1 < 0', w({ field: 'f1', operator: 'notBetween', value: [0, 1] }));
  expectPJ(
    'f1 >= f2 and f1 <= f3',
    w({ field: 'f1', operator: 'between', value: ['f2', 'f3'], valueSource: 'field' })
  );
});

it('handles every letter within strings', () => {
  for (const value of 'abcdefghijklmnopqrstuvwxyz') {
    expectParseJSONata(`f1 = "${value}"`, wrapRule({ field: 'f1', operator: '=', value }));
  }
});

it('handles multi-line strings', () => {
  expectParseJSONata(
    `f1 = "multi-line\nstring"`,
    wrapRule({ field: 'f1', operator: '=', value: 'multi-line\nstring' })
  );
});

it('handles "like" comparisons', () => {
  expectParseJSONata(
    '$contains(f1, "Test")',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Test' })
  );
  expectParseJSONata(
    '$contains(f1.f2.f3, "Test")',
    wrapRule({ field: 'f1.f2.f3', operator: 'contains', value: 'Test' })
  );
  expectParseJSONata(
    '$contains(f1, /Test/i)',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Test' })
  );
  expectParseJSONata(
    '$contains(f1, /Te.st/)',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Te.st' })
  );
  expectParseJSONata('f1 = /Te.st/i', wrapRule({ field: 'f1', operator: '=', value: 'Te.st' }));
  expect(JSON.parse(JSON.stringify(parseJSONata('$contains(f1, /Test/i)')))).toEqual(
    parseJSONata('$contains(f1, /Test/i)')
  );
  expectParseJSONata(
    '$contains(f1, /^Test/)',
    wrapRule({ field: 'f1', operator: 'beginsWith', value: 'Test' })
  );
  expectParseJSONata(
    '$contains(f1, /Test$/)',
    wrapRule({ field: 'f1', operator: 'endsWith', value: 'Test' })
  );
  expectParseJSONata(
    '$contains(f1, /^Test$/)',
    wrapRule({ field: 'f1', operator: '=', value: 'Test' })
  );
  expectParseJSONata(
    String.raw`$contains(f1, /^a\.b\x2dc\/d/)`,
    wrapRule({ field: 'f1', operator: 'beginsWith', value: 'a.b-c/d' })
  );
  expectParseJSONata(
    String.raw`$contains(f1, /^\d+/)`,
    wrapRule({ field: 'f1', operator: 'beginsWith', value: String.raw`\d+` })
  );
  expectParseJSONata(
    '$contains(f1, f2)',
    wrapRule({ field: 'f1', operator: 'contains', value: 'f2', valueSource: 'field' })
  );
});

it('negates "like" comparisons', () => {
  expectParseJSONata(
    '$not($contains(f1, "Test"))',
    wrapRule({ field: 'f1', operator: 'doesNotContain', value: 'Test' })
  );
  expectParseJSONata(
    '$not($contains(f1, /^Test/))',
    wrapRule({ field: 'f1', operator: 'doesNotBeginWith', value: 'Test' })
  );
  expectParseJSONata(
    '$not($contains(f1, /^Test$/))',
    wrapRule({ field: 'f1', operator: '!=', value: 'Test' })
  );
  // `$not` on a non-`$contains` equality still produces a negated group
  expectParseJSONata('$not(f1 = "Test")', {
    combinator: 'and',
    not: true,
    rules: [{ field: 'f1', operator: '=', value: 'Test' }],
  });
});

it('round-trips formatQuery "jsonata" string-match output', () => {
  const ops: DefaultOperatorName[] = [
    'contains',
    'beginsWith',
    'endsWith',
    'doesNotContain',
    'doesNotBeginWith',
    'doesNotEndWith',
  ];
  for (const operator of ops) {
    for (const value of ['Stev', 'a.b', '(a|b)*[x]{2}?+^$y', 'x-y/z']) {
      const rule = { field: 'f1', operator, value };
      expectParseJSONata(formatQuery(wrapRule(rule), 'jsonata'), wrapRule(rule));
    }
  }
});

it('ignores path predicates, blocks, and other modifiers', () => {
  for (const jsonata of [
    'b[c = 1].d = 2',
    '(a = 1; b = 2)',
    'a{"x": y} = 1',
    'a#$i.b = 1',
    'a@$i.b = 1',
    'a[] = 1',
    'a.b[] = 1',
    'a^(b) = 1',
    'a = 1[0]',
    'a = "x"[0]',
    'a = true[0]',
    'a = null[0]',
    'a = (1/0)[0]',
    'a = $toMillis(b)',
    'a = $toMillis[0]("2000-01-01")',
    '$not[1](a = 1)',
    '$not{"k": 1}(a = 1)',
    '$contains[1](a, "b")',
    '$substring[1](a, 0, $length(b)) = b',
    '$substring(a, 0, $length[0](b)) = b',
    'a = $toMillis("2000-01-01")[0]',
    'a = 1 {"k": 1}',
    'a in [1, 2][0]',
    'a in [1, 2]{"k": 1}',
    'a in [1[0]]',
    '$not(a = 1)[0]',
    '$not(a = 1){"k": 1}',
    '$not(a = 1, b = 2)',
    '$contains(a, "b")[0]',
    '$contains(a, "b"){"k": 1}',
    '$contains(a, "b", "c")',
  ]) {
    expectParseJSONata(jsonata, wrapRule());
    expectParseJSONata(`${jsonata} or z = 1`, wrapRule());
  }
});

it('imports field-to-field beginsWith/endsWith', () => {
  for (const operator of [
    'beginsWith',
    'endsWith',
    'doesNotBeginWith',
    'doesNotEndWith',
  ] as const) {
    const rule: DefaultRuleType = { field: 'a.c', operator, value: 'b', valueSource: 'field' };
    const jsonata = formatQuery(wrapRule(rule), 'jsonata');
    expectParseJSONata(
      jsonata,
      operator.startsWith('doesNot')
        ? wrapRule(rule)
        : wrapRule({ field: 'a.c', operator, value: 'b', valueSource: 'field' })
    );
    expectParseJSONata(jsonata, wrapRule(), { fields: [{ name: 'a.c', label: 'A' }] });
    expectParseJSONata(jsonata, wrapRule(rule), {
      fields: [
        { name: 'a.c', label: 'A', valueSources: ['field'] },
        { name: 'b', label: 'B' },
      ],
    });
  }
  for (const jsonata of [
    '$substring(a, 1, $length(b)) = b',
    '$substring("a", 0, $length(b)) = b',
    '$substring(a, 0, $length(b)) = c',
    '$substring(a, 0, $length(b)) != b',
    '$substring(a, 0, $length(b)) = "b"',
    '$substring(a, $length(c) - $length(b)) = b',
    '$substring(a, $length(a) + $length(b)) = b',
    '$substring(a, 0, $length(b))[0] = b',
  ]) {
    expectParseJSONata(jsonata, wrapRule());
  }
});

it('validates negated string matches against the negated operator', () => {
  const cases = [
    ['contains', 'doesNotContain', '$contains(a, b)', 'field'],
    ['beginsWith', 'doesNotBeginWith', '$substring(a, 0, $length(b)) = b', 'field'],
    ['endsWith', 'doesNotEndWith', '$substring(a, $length(a) - $length(b)) = b', 'field'],
    ['contains', 'doesNotContain', '$contains(a, "b")', 'value'],
    ['beginsWith', 'doesNotBeginWith', '$contains(a, /^b/)', 'value'],
    ['=', '!=', '$contains(a, /^b$/)', 'value'],
  ] as const;
  for (const [positive, negative, jsonata, valueSource] of cases) {
    for (const allowed of [positive, negative]) {
      const options = {
        fields: [
          { name: 'a', label: 'a' },
          { name: 'b', label: 'b' },
        ],
        getValueSources: (_f: string, op: string): ValueSources =>
          op === allowed ? ['field', 'value'] : [valueSource === 'field' ? 'value' : 'field'],
      };
      for (const operator of [positive, negative]) {
        const input = operator === positive ? jsonata : `$not(${jsonata})`;
        const rule: DefaultRuleType = { field: 'a', operator, value: 'b' };
        if (valueSource === 'field') rule.valueSource = 'field';
        expectParseJSONata(input, wrapRule(operator === allowed ? rule : undefined), options);
      }
    }
  }
  for (const [operator, jsonata] of [
    ['matches', '$contains(a, /b+/)'],
    ['doesNotMatch', '$not($contains(a, /b+/))'],
  ] as const) {
    for (const allowed of ['matches', 'doesNotMatch']) {
      expectParseJSONata(
        jsonata,
        wrapRule(operator === allowed ? { field: 'a', operator, value: 'b+' } : undefined),
        {
          parseRegex: true,
          fields: [{ name: 'a', label: 'a' }],
          getValueSources: (_f, op) => (op === allowed ? ['value'] : ['field']),
        }
      );
    }
  }
});

it('requires matching paths in field-to-field beginsWith/endsWith', () => {
  for (const jsonata of [
    '$substring(a, 0, $length(`b.c`)) = b.c',
    '$substring(a, 0, $length(b.c)) = `b.c`',
    '$substring(a.b, $length(`a.b`) - $length(c)) = c',
  ]) {
    expectParseJSONata(jsonata, wrapRule());
    expectParseJSONata(`$not(${jsonata})`, wrapRule());
  }
});

it('handles date values', () => {
  expectParseJSONata(
    'birthDate = $toMillis("1954-10-03")',
    wrapRule({ field: 'birthDate', operator: '=', value: '1954-10-03' })
  );
  expectParseJSONata(
    'birthDate = $toMillis("1960-06-06", "invalid-format-string")',
    wrapRule({ field: 'birthDate', operator: '=', value: '1960-06-06' })
  );
});

it('groups only when necessary', () => {
  expectParseJSONata('(f1 = "Test" or f2 = "Test2")', {
    combinator: 'or',
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      { field: 'f2', operator: '=', value: 'Test2' },
    ],
  });
  expectParseJSONata('((f1 = "Test" or f2 = "Test2"))', {
    combinator: 'or',
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      { field: 'f2', operator: '=', value: 'Test2' },
    ],
  });
});

it('handles parentheses', () => {
  expectParseJSONata('(f1 = "Test" or f2 = "Test2") and f3 = "Test3"', {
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
  expectParseJSONata(
    '((($contains(f1, "Test"))))',
    wrapRule({ field: 'f1', operator: 'contains', value: 'Test' })
  );
});

it('works for conditional and/or', () => {
  expectParseJSONata(
    'f1 = "Test" and f2 = "Test2"',
    wrapRule([
      { field: 'f1', operator: '=', value: 'Test' },
      { field: 'f2', operator: '=', value: 'Test2' },
    ])
  );
  expectParseJSONata(
    'f1 = "Test" or f2 = "Test2"',
    wrapRule(
      [
        { field: 'f1', operator: '=', value: 'Test' },
        { field: 'f2', operator: '=', value: 'Test2' },
      ],
      'or'
    )
  );
  expectParseJSONata('f1 = "Test" and f2 = "Test2" or f3 = "Test3"', {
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
  expectParseJSONata(`firstName = 'Steve' and lastName = 'Vai' or middleName = null`, {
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
  expectParseJSONata(
    `firstName = 'Steve' and lastName = 'Vai' or middleName = null or isMusician = true`,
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
  expectParseJSONata(
    `firstName = 'Steve' and lastName = 'Vai' or middleName = null or isMusician = true or fieldName = 'Test'`,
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
  expectParseJSONata(`firstName = 'Steve' or lastName = 'Vai' and middleName = null`, {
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
  expectParseJSONata(`firstName = 'Steve' or lastName = 'Vai' or f1 = 'v1' and f2 = 'v2'`, {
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
    expectParseJSONata(
      parseJSONata(`f1 = 'Steve'`, { fields }),
      wrapRule({ field: 'f1', operator: '=', value: 'Steve' })
    );
    // fields as option groups
    expectParseJSONata(
      parseJSONata(`f3 = f1`, { fields: optionGroups }),
      wrapRule({ field: 'f3', operator: '=', value: 'f1', valueSource: 'field' })
    );
    // fields as object
    expectParseJSONata(
      parseJSONata(`f3 = f1`, { fields: fieldsObject }),
      wrapRule({ field: 'f3', operator: '=', value: 'f1', valueSource: 'field' })
    );
    // `f3` and `f4` allow the valueSource "field" and have no filter
    const baseFields = ['f3', 'f4'];
    for (const baseField of baseFields) {
      for (const f of fields) {
        expectParseJSONata(
          parseJSONata(`${baseField} = ${f.name}`, { fields }),
          f.name === baseField
            ? wrapRule()
            : wrapRule({ field: baseField, operator: '=', value: f.name, valueSource: 'field' })
        );
      }
    }
  });

  it('uses the getValueSources option', () => {
    expectParseJSONata(
      parseJSONata(`f5 = f6`, { fields, getValueSources }),
      wrapRule({ field: 'f5', operator: '=', value: 'f6', valueSource: 'field' })
    );
    expectParseJSONata(
      parseJSONata(`f8 = f7`, { fields, getValueSources }),
      wrapRule({ field: 'f8', operator: '=', value: 'f7', valueSource: 'field' })
    );
    expectParseJSONata(
      parseJSONata(`f9 = f1`, { fields, getValueSources }),
      wrapRule({ field: 'f9', operator: '=', value: 'f1', valueSource: 'field' })
    );
    expectParseJSONata(
      parseJSONata(`f10 = f7`, { fields, getValueSources }),
      wrapRule({ field: 'f10', operator: '=', value: 'f7', valueSource: 'field' })
    );
    expectParseJSONata(
      parseJSONata(`f10 = f8`, { fields, getValueSources }),
      wrapRule({ field: 'f10', operator: '=', value: 'f8', valueSource: 'field' })
    );
  });

  it('ignores invalid fields', () => {
    // `firstName` is not in the field list
    expectParseJSONata(parseJSONata(`firstName = 'Steve'`, { fields }), wrapRule());
    // A field cannot be compared to itself
    expectParseJSONata(parseJSONata(`f1 = f1`, { fields }), wrapRule());
    // A field cannot be compared to itself with a "like" comparison
    expectParseJSONata(parseJSONata(`$contains(f1, f1)`, { fields }), wrapRule());
    // `f1` implicitly forbids the valueSource "field"
    expectParseJSONata(parseJSONata(`f1 = f2`, { fields }), wrapRule());
    // `f2` explicitly forbids the valueSource "field"
    expectParseJSONata(parseJSONata(`f2 = f1`, { fields }), wrapRule());
    // `f3` explicitly forbids the valueSource "value"
    expectParseJSONata(parseJSONata(`f3 = 'Steve'`, { fields }), wrapRule());
    // `f5` implicitly allows the valueSource "field" through getValueSources,
    // but `f7` is not a valid subordinate field
    expectParseJSONata(parseJSONata(`f5 = f7`, { fields, getValueSources }), wrapRule());
    // `f8` implicitly allows the valueSource "field" through getValueSources,
    // but `f6` is not a valid subordinate field
    expectParseJSONata(parseJSONata(`f8 = f6`, { fields, getValueSources }), wrapRule());
    // `f9` implicitly allows the valueSource "field" through getValueSources,
    // but `f10` is not a valid subordinate field
    expectParseJSONata(parseJSONata(`f9 = f10`, { fields, getValueSources }), wrapRule());
    // `f10` implicitly allows the valueSource "field" through getValueSources,
    // but `f5` is not a valid subordinate field
    expectParseJSONata(parseJSONata(`f10 = f5`, { fields, getValueSources }), wrapRule());
    // independent combinators
    const fieldsForIC = (
      [
        { name: 'f1', label: 'Field 1' },
        { name: 'f3', label: 'Field 3', valueSources: ['field'] },
      ] satisfies Field[]
    ).map(o => toFullOption(o));
    expectParseJSONataIC(
      parseJSONata('f1 = f2 and f3 = "f4" and f3 = f4', {
        fields: fieldsForIC,
        independentCombinators: true,
      }),
      wrapRuleIC()
    );
  });
});

it('handles "in" operator', () => {
  expectParseJSONata(
    'f1 in ["Test","Test2"]',
    wrapRule({ field: 'f1', operator: 'in', value: ['Test', 'Test2'] })
  );
  expectParseJSONata(
    'f1 in [f2,f3]',
    wrapRule({ field: 'f1', operator: 'in', value: ['f2', 'f3'], valueSource: 'field' })
  );
});

it('handles empty lists', () => {
  const rule: DefaultRuleType = { field: 'f1', operator: 'in', value: [] };
  expectParseJSONata('f1 in []', wrapRule(rule));
  expectParseJSONata('$not(f1 in [])', { ...wrapRule(rule), not: true });
  expect(parseJSONata('f1 in []', { independentCombinators: true })).toEqual(wrapRuleIC(rule));

  const fields: Field[] = [{ name: 'f1', label: 'F1' }];
  expectParseJSONata('f1 in []', wrapRule(rule), { fields });
  expectParseJSONata('f2 in []', wrapRule(), { fields });
});

it('handles multiple negations', () => {
  expectParseJSONata('$not($not($not($contains(f1, "Test"))))', {
    combinator: 'and',
    not: true,
    rules: [
      {
        combinator: 'and',
        not: true,
        rules: [{ field: 'f1', operator: 'doesNotContain', value: 'Test' }],
      },
    ],
  });
  expectParseJSONata('$not($not($not($not($contains(f1, "Test")))))', {
    combinator: 'and',
    not: true,
    rules: [
      {
        combinator: 'and',
        not: true,
        rules: [
          {
            combinator: 'and',
            not: true,
            rules: [{ field: 'f1', operator: 'doesNotContain', value: 'Test' }],
          },
        ],
      },
    ],
  });
});

it('handles independent combinators', () => {
  expectParseJSONataIC('f1 = "Test"', { rules: [{ field: 'f1', operator: '=', value: 'Test' }] });
  expectParseJSONataIC('(f1 = "Test")', { rules: [{ field: 'f1', operator: '=', value: 'Test' }] });
  expectParseJSONataIC('$not(f1 = "Test")', {
    not: true,
    rules: [{ field: 'f1', operator: '=', value: 'Test' }],
  });
  expectParseJSONataIC('f1 = "Test" and f2 = "Test2" or f3 = "Test3"', {
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      'and',
      { field: 'f2', operator: '=', value: 'Test2' },
      'or',
      { field: 'f3', operator: '=', value: 'Test3' },
    ],
  });
});

it('generates IDs', () => {
  expectParseJSONata(
    `firstName = "Steve"`,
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
    'f1 = f2 ? f3 : f4',
    'f1 = f2("")',
    '(f1 = f2(""))',
    'true',
    'f1 in ["Test",f2]',
    'f1 in {["f2"]: "v2", "f3": "v3"}',
  ];

  for (const pr of expressionsToIgnore) {
    expectParseJSONata(pr, wrapRule());
  }
});

it('handles matches/doesNotMatch', () => {
  const fields: Field[] = [
    {
      name: 'f',
      label: 'F',
      operators: [
        { name: 'matches', label: 'M' },
        { name: 'doesNotMatch', label: 'DNM' },
      ],
    },
  ];
  expectParseJSONata(
    '$contains(f, /a.b/im) and $not($contains(f, /^x$/))',
    wrapRule([
      { field: 'f', operator: 'matches', value: 'a.b', regexFlags: 'im' },
      { field: 'f', operator: 'doesNotMatch', value: '^x$' },
    ]),
    { fields }
  );
  expectParseJSONata(
    '$contains(f, /^x/)',
    wrapRule({ field: 'f', operator: 'matches', value: '^x' }),
    { parseRegex: true }
  );
  // field validation rejects matches
  expectParseJSONata('$contains(f, /^x/)', wrapRule(), {
    parseRegex: true,
    fields: [{ name: 'g', label: 'G' }],
  });
  // not opted in → legacy
  expectParseJSONata(
    '$contains(f, /^x/)',
    wrapRule({ field: 'f', operator: 'beginsWith', value: 'x' })
  );
});

it('round-trips formatQuery "jsonata" matches output', () => {
  for (const value of ['a.b', 'x/y', String.raw`a\\/b`, '^(a|b)$']) {
    for (const operator of ['matches', 'doesNotMatch'] as const) {
      const rule: DefaultRuleType = { field: 'f1', operator, value, regexFlags: 'i' };
      expectParseJSONata(formatQuery(wrapRule(rule), 'jsonata'), wrapRule(rule), {
        parseRegex: true,
      });
    }
  }
});

it('decodes line terminators in string-match patterns', () => {
  for (const operator of [
    'beginsWith',
    'endsWith',
    'doesNotBeginWith',
    'doesNotEndWith',
  ] as const) {
    for (const value of ['a\nb', 'a\rb', 'a\r\nb', 'a\u2028b', 'a\u2029b', String.raw`a\nb`]) {
      const query = wrapRule({ field: 'f1', operator, value });
      expect(parseJSONata(formatQuery(query, 'jsonata'))).toEqual(query);
    }
  }
  expect(parseJSONata(String.raw`$contains(f1, /^a\nb/)`)).toEqual(
    wrapRule({ field: 'f1', operator: 'beginsWith', value: 'a\nb' })
  );
  // Actual regex syntax is kept as is
  expect(parseJSONata(String.raw`$contains(f1, /^a\n\d/)`)).toEqual(
    wrapRule({ field: 'f1', operator: 'beginsWith', value: String.raw`a\n\d` })
  );
});
