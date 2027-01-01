import type {
  DefaultRuleGroupType,
  ExpressionNode,
  FullField,
  JsonLogicReservedOperations,
  OptionGroup,
  RQBJsonLogic,
  RuleGroupType,
  RuleGroupTypeIC,
  RuleType,
  ValueSources,
} from '../../types';
import { isRuleGroup } from '../isRuleGroup';
import { toFullOption } from '../optGroupUtils';
import type { ParseJsonLogicOptions } from './parseJsonLogic';
import { parseJsonLogic } from './parseJsonLogic';

const emptyRuleGroup: DefaultRuleGroupType = { combinator: 'and', rules: [] };

it('ignores invalid logic', () => {
  expect(
    parseJsonLogic({
      and: [{ '===': [{ var: 'f1' }, { '+': [1, 1] }] }, { '!': false }, { '!!': false }],
    })
  ).toEqual(emptyRuleGroup);
});

describe('valueSource: "value"', () => {
  it('handles basic boolean operations', () => {
    expect(
      parseJsonLogic({
        or: [
          { '!': { '==': [{ var: 'f1' }, 'Test'] } },
          { '==': [{ var: 'f1' }, 'Test'] },
          { '==': ['Test', { var: 'f1' }] },
          { '!=': [{ var: 'f1' }, 'Test'] },
          { '===': [{ var: 'f1' }, 'Test'] },
          { '!==': [{ var: 'f1' }, 'Test'] },
          { '==': [{ var: 'f1' }, null] },
          { '!=': [{ var: 'f1' }, null] },
          { '>': [{ var: 'f1' }, 1214] },
          { '>=': [{ var: 'f1' }, 1214] },
          { '<': [{ var: 'f1' }, 1214] },
          { '<=': [{ var: 'f1' }, 1214] },
          { '<': ['Test', { var: 'f1' }, 'Test2'] },
          { '<': [12, { var: 'f1' }, 14] },
          { '<': [true, { var: 'f1' }, false] },
          { '<=': ['Test', { var: 'f1' }, 'Test2'] },
          { '<=': ['Test,Comma', { var: 'f1' }, 'Test2'] },
          { '<=': [12, { var: 'f1' }, 14] },
          { '<=': [true, { var: 'f1' }, false] },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        { combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'Test' }], not: true },
        { field: 'f1', operator: '=', value: 'Test' },
        { field: 'f1', operator: '=', value: 'Test' },
        { field: 'f1', operator: '!=', value: 'Test' },
        { field: 'f1', operator: '=', value: 'Test' },
        { field: 'f1', operator: '!=', value: 'Test' },
        { field: 'f1', operator: 'null', value: null },
        { field: 'f1', operator: 'notNull', value: null },
        { field: 'f1', operator: '>', value: 1214 },
        { field: 'f1', operator: '>=', value: 1214 },
        { field: 'f1', operator: '<', value: 1214 },
        { field: 'f1', operator: '<=', value: 1214 },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>', value: 'Test' },
            { field: 'f1', operator: '<', value: 'Test2' },
          ],
        },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>', value: 12 },
            { field: 'f1', operator: '<', value: 14 },
          ],
        },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>', value: true },
            { field: 'f1', operator: '<', value: false },
          ],
        },
        { field: 'f1', operator: 'between', value: 'Test,Test2' },
        { field: 'f1', operator: 'between', value: String.raw`Test\,Comma,Test2` },
        { field: 'f1', operator: 'between', value: '12,14' },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>=', value: true },
            { field: 'f1', operator: '<=', value: false },
          ],
        },
      ],
    });
  });

  it('handles substring operations', () => {
    expect(
      parseJsonLogic({
        or: [
          { startsWith: [{ var: 'f1' }, 'Test'] },
          { endsWith: [{ var: 'f1' }, 'Test'] },
          { in: [{ var: 'f1' }, 'Test'] },
          { '!': { startsWith: [{ var: 'f1' }, 'Test'] } },
          { '!': { endsWith: [{ var: 'f1' }, 'Test'] } },
          { '!': { in: [{ var: 'f1' }, 'Test'] } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        { field: 'f1', operator: 'beginsWith', value: 'Test' },
        { field: 'f1', operator: 'endsWith', value: 'Test' },
        { field: 'f1', operator: 'contains', value: 'Test' },
        { field: 'f1', operator: 'doesNotBeginWith', value: 'Test' },
        { field: 'f1', operator: 'doesNotEndWith', value: 'Test' },
        { field: 'f1', operator: 'doesNotContain', value: 'Test' },
      ],
    });
  });

  it('handles negated operations as the only rules', () => {
    expect(parseJsonLogic({ '!': { '<=': [12, { var: 'f1' }, 14] } })).toEqual({
      combinator: 'and',
      rules: [{ field: 'f1', operator: 'notBetween', value: '12,14' }],
    });
    expect(parseJsonLogic({ '!': { in: [{ var: 'f1' }, [12, 14]] } })).toEqual({
      combinator: 'and',
      rules: [{ field: 'f1', operator: 'notIn', value: '12,14' }],
    });
    expect(parseJsonLogic({ '!': { startsWith: [{ var: 'f1' }, 'Test'] } })).toEqual({
      combinator: 'and',
      rules: [{ field: 'f1', operator: 'doesNotBeginWith', value: 'Test' }],
    });
    expect(parseJsonLogic({ '!': { endsWith: [{ var: 'f1' }, 'Test'] } })).toEqual({
      combinator: 'and',
      rules: [{ field: 'f1', operator: 'doesNotEndWith', value: 'Test' }],
    });
    expect(parseJsonLogic({ '!': { in: [{ var: 'f1' }, 'Test'] } })).toEqual({
      combinator: 'and',
      rules: [{ field: 'f1', operator: 'doesNotContain', value: 'Test' }],
    });
  });

  it('handles negated groups', () => {
    expect(parseJsonLogic({ '!': { and: [{ '==': [{ var: 'f1' }, 'Test'] }] } })).toEqual({
      combinator: 'and',
      not: true,
      rules: [{ field: 'f1', operator: '=', value: 'Test' }],
    });
  });

  it('handles "between" and "in" operations', () => {
    expect(
      parseJsonLogic({
        or: [
          { '!': { '<': ['Test', { var: 'f1' }, 'Test2'] } },
          { '!': { '<': [12, { var: 'f1' }, 14] } },
          { '!': { '<': [true, { var: 'f1' }, false] } },
          { '!': { '<=': ['Test', { var: 'f1' }, 'Test2'] } },
          { '!': { '<=': [12, { var: 'f1' }, 14] } },
          { '!': { '<=': [true, { var: 'f1' }, false] } },
          { '!': { in: [{ var: 'f1' }, ['Test', 'Test2']] } },
          { '!': { in: [{ var: 'f1' }, ['Te,st', 'Test2']] } },
          { '!': { in: [{ var: 'f1' }, [12, 14]] } },
          { '!': { in: [{ var: 'f1' }, [true, false]] } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>', value: 'Test' },
            { field: 'f1', operator: '<', value: 'Test2' },
          ],
        },
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>', value: 12 },
            { field: 'f1', operator: '<', value: 14 },
          ],
        },
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>', value: true },
            { field: 'f1', operator: '<', value: false },
          ],
        },
        { field: 'f1', operator: 'notBetween', value: 'Test,Test2' },
        { field: 'f1', operator: 'notBetween', value: '12,14' },
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>=', value: true },
            { field: 'f1', operator: '<=', value: false },
          ],
        },
        { field: 'f1', operator: 'notIn', value: 'Test,Test2' },
        { field: 'f1', operator: 'notIn', value: String.raw`Te\,st,Test2` },
        { field: 'f1', operator: 'notIn', value: '12,14' },
        { field: 'f1', operator: 'notIn', value: 'true,false' },
      ],
    });
  });
});

describe('valueSource: "field"', () => {
  it('handles basic boolean operators', () => {
    expect(
      parseJsonLogic({
        or: [
          { '!': { '==': [{ var: 'f1' }, { var: 'f2' }] } },
          { '==': [{ var: 'f1' }, { var: 'f2' }] },
          { '!=': [{ var: 'f1' }, { var: 'f2' }] },
          { '===': [{ var: 'f1' }, { var: 'f2' }] },
          { '!==': [{ var: 'f1' }, { var: 'f2' }] },
          { '>': [{ var: 'f1' }, { var: 'f2' }] },
          { '>=': [{ var: 'f1' }, { var: 'f2' }] },
          { '<': [{ var: 'f1' }, { var: 'f2' }] },
          { '<=': [{ var: 'f1' }, { var: 'f2' }] },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        {
          combinator: 'and',
          not: true,
          rules: [{ field: 'f1', operator: '=', value: 'f2', valueSource: 'field' }],
        },
        { field: 'f1', operator: '=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '!=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '!=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '>', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '>=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '<', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '<=', value: 'f2', valueSource: 'field' },
      ],
    });
  });

  it('handles substring operations', () => {
    expect(
      parseJsonLogic({
        or: [
          { startsWith: [{ var: 'f1' }, { var: 'f2' }] },
          { endsWith: [{ var: 'f1' }, { var: 'f2' }] },
          { in: [{ var: 'f1' }, { var: 'f2' }] },
          { '!': { startsWith: [{ var: 'f1' }, { var: 'f2' }] } },
          { '!': { endsWith: [{ var: 'f1' }, { var: 'f2' }] } },
          { '!': { in: [{ var: 'f1' }, { var: 'f2' }] } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        { field: 'f1', operator: 'beginsWith', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: 'endsWith', value: 'f2', valueSource: 'field' },
        { field: 'f2', operator: 'contains', value: 'f1', valueSource: 'field' },
        { field: 'f1', operator: 'doesNotBeginWith', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: 'doesNotEndWith', value: 'f2', valueSource: 'field' },
        { field: 'f2', operator: 'doesNotContain', value: 'f1', valueSource: 'field' },
      ],
    });
  });

  it('handles "between" and "in" operations', () => {
    expect(
      parseJsonLogic({
        or: [
          { '!': { '<': [{ var: 'f2' }, { var: 'f1' }, { var: 'f3' }] } },
          { '!': { '<': [{ var: 'f2' }, { var: 'f1' }, { var: 'f3' }] } },
          { '!': { '<': [{ var: 'f2' }, { var: 'f1' }, { var: 'f3' }] } },
          { '!': { '<=': [{ var: 'f2' }, { var: 'f1' }, { var: 'f3' }] } },
          { '!': { '<=': [{ var: 'f2' }, { var: 'f1' }, { var: 'f3' }] } },
          { '!': { '<=': [{ var: 'f2' }, { var: 'f1' }, { var: 'f3' }] } },
          { '!': { in: [{ var: 'f1' }, [{ var: 'f2' }, { var: 'f3' }]] } },
          { '!': { in: [{ var: 'f1' }, [{ var: 'f2' }, { var: 'f3' }]] } },
          { '!': { in: [{ var: 'f1' }, [{ var: 'f2' }, { var: 'f3' }]] } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>', value: 'f2', valueSource: 'field' },
            { field: 'f1', operator: '<', value: 'f3', valueSource: 'field' },
          ],
        },
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>', value: 'f2', valueSource: 'field' },
            { field: 'f1', operator: '<', value: 'f3', valueSource: 'field' },
          ],
        },
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>', value: 'f2', valueSource: 'field' },
            { field: 'f1', operator: '<', value: 'f3', valueSource: 'field' },
          ],
        },
        { field: 'f1', operator: 'notBetween', value: 'f2,f3', valueSource: 'field' },
        { field: 'f1', operator: 'notBetween', value: 'f2,f3', valueSource: 'field' },
        { field: 'f1', operator: 'notBetween', value: 'f2,f3', valueSource: 'field' },
        { field: 'f1', operator: 'notIn', value: 'f2,f3', valueSource: 'field' },
        { field: 'f1', operator: 'notIn', value: 'f2,f3', valueSource: 'field' },
        { field: 'f1', operator: 'notIn', value: 'f2,f3', valueSource: 'field' },
      ],
    });
    expect(
      parseJsonLogic({
        '<=': [{ '>': [{ var: 'f2' }, { var: 'f3' }] }, { var: 'f1' }, true],
      } as unknown as RQBJsonLogic)
    ).toEqual(emptyRuleGroup);
  });
});

it('parses JsonLogic as string', () => {
  expect(parseJsonLogic('{"and":[{"==":[{"var": "f1"},12]},{"==":[{"var": "f2"},14]}]}')).toEqual({
    combinator: 'and',
    rules: [
      { field: 'f1', operator: '=', value: 12 },
      { field: 'f2', operator: '=', value: 14 },
    ],
  });
});

it('validates fields', () => {
  const getValueSources = (field: string): ValueSources =>
    field === 'f4' ? ['field'] : ['value', 'field'];
  const fields: FullField[] = [
    { name: 'f1', label: 'Field 1', c: '1or2', comparator: 'c' },
    { name: 'f2', label: 'Field 2', c: '1or2', comparator: 'c' },
    { name: 'f3', label: 'Field 3', c: '3', comparator: 'c' },
    { name: 'f4', label: 'Field 4', c: '4', comparator: 'c' },
  ].map(o => toFullOption(o));
  const fieldsAsOptGroup: OptionGroup<FullField>[] = [{ label: 'OptGroup', options: fields }];
  const fieldsAsObject: Record<string, FullField> = {};
  for (const f of fields) {
    fieldsAsObject[f.name] = f;
  }
  const jsonLogicForFields: RQBJsonLogic = {
    and: [
      { '==': [{ var: 'f1' }, { var: 'f2' }] },
      { '==': [{ var: 'f1' }, { var: 'f3' }] },
      { '===': [{ var: 'f1' }, { var: 'f1' }] },
      { '===': [{ var: 'f4' }, 'Test'] },
      { '===': [{ var: 'f_missing' }, 'Test'] },
      { in: [{ var: 'f1' }, [{ var: 'f2' }, { var: 'f3' }]] },
    ],
  };
  const ruleGroupForFields: DefaultRuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f1', operator: '=', value: 'f2', valueSource: 'field' }],
  };

  expect(parseJsonLogic(jsonLogicForFields, { getValueSources, fields })).toEqual(
    ruleGroupForFields
  );
  expect(parseJsonLogic(jsonLogicForFields, { getValueSources, fields: fieldsAsOptGroup })).toEqual(
    ruleGroupForFields
  );
  expect(parseJsonLogic(jsonLogicForFields, { getValueSources, fields: fieldsAsObject })).toEqual(
    ruleGroupForFields
  );
});

it('invalidates primitives as root object', () => {
  // JsonLogic accepts these but there's not enough information to create a rule
  expect(parseJsonLogic(true)).toEqual(emptyRuleGroup);
  expect(parseJsonLogic(1214)).toEqual(emptyRuleGroup);
  expect(parseJsonLogic('Test')).toEqual(emptyRuleGroup);
});

it('parses custom operations', () => {
  const jsonLogicOperations = {
    regex: (val: { var: string; source: string }[]) => ({
      field: val[0].var,
      operator: 'contains',
      value: val[1].source,
    }),
    emptyGroup: () => ({ combinator: 'and', rules: [] }),
  };
  expect(
    parseJsonLogic({ regex: [{ var: 'f1' }, /test/] } as unknown as RQBJsonLogic, {
      jsonLogicOperations,
    })
  ).toEqual({ combinator: 'and', rules: [{ field: 'f1', operator: 'contains', value: 'test' }] });
  expect(
    parseJsonLogic(
      {
        and: [{ regex: [{ var: 'f1' }, /test/] }, { emptyGroup: null }],
      } as unknown as RQBJsonLogic,
      { jsonLogicOperations }
    )
  ).toEqual({
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'contains', value: 'test' },
      { combinator: 'and', rules: [] },
    ],
  });
});

it.each([
  ['and group', 'and', { combinator: 'fooAnd', rules: [] }],
  ['and rule', 'and', { field: 'fooAnd', operator: '=', value: 'and' }],
  ['and false', 'and', false],
  ['or group', 'or', { combinator: 'fooOr', rules: [] }],
  ['or rule', 'or', { field: 'fooOr', operator: '=', value: 'or' }],
  ['or false', 'or', false],
  ['! group', '!', { combinator: 'fooNot', rules: [], not: true }],
  ['! rule', '!', { field: 'fooNot', operator: '=', value: '!' }],
  ['! false', '!', false],
  ['!! group', '!!', { combinator: 'fooNotNot', rules: [], not: true }],
  ['!! rule', '!!', { field: 'fooNotNot', operator: '=', value: '!!' }],
  ['!! false', '!!', false],
] satisfies [string, JsonLogicReservedOperations, RuleGroupType | RuleType | false][])(
  'parses custom group operations (%s)',
  (_, op, result) => {
    expect(
      parseJsonLogic({ [op]: [] } as RQBJsonLogic, { jsonLogicOperations: { [op]: () => result } })
    ).toEqual(
      result
        ? isRuleGroup(result)
          ? result
          : { combinator: 'and', rules: [result] }
        : { combinator: 'and', rules: [] }
    );
  }
);

it('validates the second operand as the field for `in` with two fields', () => {
  const fields: FullField[] = [
    { name: 'f1', label: 'Field 1', valueSources: ['value'] as ValueSources },
    { name: 'f2', label: 'Field 2', valueSources: ['field'] as ValueSources },
  ].map(o => toFullOption(o));
  expect(parseJsonLogic({ in: [{ var: 'f1' }, { var: 'f2' }] }, { fields })).toEqual({
    combinator: 'and',
    rules: [{ field: 'f2', operator: 'contains', value: 'f1', valueSource: 'field' }],
  });
  expect(parseJsonLogic({ in: [{ var: 'f2' }, { var: 'f1' }] }, { fields })).toEqual(
    emptyRuleGroup
  );
});

it('returns a group for an outermost double negation', () => {
  expect(parseJsonLogic({ '!!': { '==': [{ var: 'f1' }, 1] } })).toEqual({
    combinator: 'and',
    rules: [{ field: 'f1', operator: '=', value: 1 }],
  });
});

describe('negation of negated groups', () => {
  const rule = { field: 'f1', operator: '=', value: 1 };
  const eq: RQBJsonLogic = { '==': [{ var: 'f1' }, 1] };

  it.each([
    ['rule', eq, { combinator: 'and', rules: [rule] }],
    ['"and" group', { and: [eq, eq] }, { combinator: 'and', rules: [rule, rule] }],
    ['"or" group', { or: [eq, eq] }, { combinator: 'or', rules: [rule, rule] }],
    [
      'exclusive range',
      { '<': [1, { var: 'f1' }, 5] },
      {
        combinator: 'and',
        rules: [
          { field: 'f1', operator: '>', value: 1 },
          { field: 'f1', operator: '<', value: 5 },
        ],
      },
    ],
  ] as [string, RQBJsonLogic, DefaultRuleGroupType][])(
    'preserves both negations (%s)',
    (_, logic, group) => {
      const once = { ...group, not: true };
      const twice = { combinator: 'and', rules: [once], not: true };
      expect(parseJsonLogic({ '!': logic })).toEqual(once);
      expect(parseJsonLogic({ '!': { '!': logic } })).toEqual(twice);
      expect(parseJsonLogic({ '!': { '!': { '!': logic } } })).toEqual({
        combinator: 'and',
        rules: [twice],
        not: true,
      });
    }
  );

  it('preserves negation of groups from custom operations', () => {
    const logic = { '!': { custom: [] } } as unknown as RQBJsonLogic;
    const group = { combinator: 'and', rules: [rule], not: true };
    expect(parseJsonLogic(logic, { jsonLogicOperations: { custom: () => group } })).toEqual({
      combinator: 'and',
      rules: [group],
      not: true,
    });
    const groupIC: RuleGroupTypeIC = { rules: [rule], not: true };
    expect(
      parseJsonLogic(logic, {
        jsonLogicOperations: { custom: () => groupIC },
        independentCombinators: true,
      })
    ).toEqual({ rules: [groupIC], not: true });
    expect(parseJsonLogic(logic, { jsonLogicOperations: { custom: () => groupIC } })).toEqual({
      combinator: 'and',
      rules: [group],
      not: true,
    });
  });

  it('converts custom groups with independent combinators', () => {
    const custom = (): RuleGroupTypeIC => ({ rules: [rule, 'or', rule] });
    const options = { jsonLogicOperations: { custom } };
    const logic = { custom: [] } as unknown as RQBJsonLogic;
    const group = { combinator: 'or', rules: [rule, rule] };
    expect(parseJsonLogic(logic, options)).toEqual(group);
    expect(parseJsonLogic({ and: [logic] }, options)).toEqual({
      combinator: 'and',
      rules: [group],
    });
    expect(parseJsonLogic({ '!': { '!': logic } }, options)).toEqual({
      combinator: 'and',
      rules: [{ ...group, not: true }],
      not: true,
    });
    expect(parseJsonLogic(logic, { ...options, independentCombinators: true })).toEqual(custom());
  });
});

describe('mixed-type lists', () => {
  const list = ['a', 1, true, 9007199254740993n];
  const inList = (els: unknown[]) => ({ in: [{ var: 'f1' }, els] }) as unknown as RQBJsonLogic;

  it('imports lists of strings, numbers, bigints, and booleans', () => {
    const logic: RQBJsonLogic = { and: [inList(list), { '!': inList(list) }] };
    expect(parseJsonLogic(logic, { listsAsArrays: true })).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f1', operator: 'in', value: list },
        { field: 'f1', operator: 'notIn', value: list },
      ],
    });
    expect(parseJsonLogic(logic)).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f1', operator: 'in', value: 'a,1,true,9007199254740993' },
        { field: 'f1', operator: 'notIn', value: 'a,1,true,9007199254740993' },
      ],
    });
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a field', { var: 'f2' }],
    ['an operation', { '+': [1, 2] }],
    ['an array', ['b']],
  ])('ignores lists containing %s', (_, el) => {
    for (const listsAsArrays of [true, false]) {
      expect(parseJsonLogic(inList(['a', el]), { listsAsArrays })).toEqual(emptyRuleGroup);
      expect(parseJsonLogic({ '!': inList(['a', el]) }, { listsAsArrays })).toEqual(emptyRuleGroup);
    }
  });
});

describe('bigint bounds', () => {
  const big = 9007199254740993n;
  const between = (op: '<' | '<=', from: unknown, to: unknown) =>
    ({ [op]: [from, { var: 'f1' }, to] }) as unknown as RQBJsonLogic;

  it('imports inclusive bounds', () => {
    const logic: RQBJsonLogic = {
      and: [between('<=', big, big + 2n), { '!': between('<=', 1, big) }],
    };
    expect(parseJsonLogic(logic, { listsAsArrays: true })).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f1', operator: 'between', value: [big, big + 2n] },
        { field: 'f1', operator: 'notBetween', value: [1, big] },
      ],
    });
    expect(parseJsonLogic(logic)).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f1', operator: 'between', value: '9007199254740993,9007199254740995' },
        { field: 'f1', operator: 'notBetween', value: '1,9007199254740993' },
      ],
    });
  });

  it('imports exclusive bounds', () => {
    expect(parseJsonLogic(between('<', 1, big))).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f1', operator: '>', value: 1 },
        { field: 'f1', operator: '<', value: big },
      ],
    });
  });

  it.each([
    ['number', 1, 5],
    ['bigint', 1n, 5n],
  ])('validates the field for exclusive %s bounds', (_, from, to) => {
    const fields: FullField[] = [toFullOption({ name: 'f2', label: 'Field 2' })];
    const range = between('<', from, to);
    expect(parseJsonLogic(range, { fields })).toEqual(emptyRuleGroup);
    expect(parseJsonLogic({ '!': range }, { fields })).toEqual(emptyRuleGroup);
    // Subquery fields aren't validated
    expect(parseJsonLogic({ none: [{ var: 'f2' }, range] }, { fields })).toEqual({
      combinator: 'and',
      rules: [
        {
          field: 'f2',
          operator: '=',
          match: { mode: 'none' },
          value: {
            combinator: 'and',
            rules: [
              { field: 'f1', operator: '>', value: from },
              { field: 'f1', operator: '<', value: to },
            ],
          },
        },
      ],
    });
  });

  it('respects custom "and" operations for exclusive bounds', () => {
    const rule = { field: 'f1', operator: 'custom', value: '' };
    const range = between('<', 1n, 5n);
    expect(parseJsonLogic(range, { jsonLogicOperations: { and: () => false } })).toEqual(
      emptyRuleGroup
    );
    expect(parseJsonLogic({ or: [range] }, { jsonLogicOperations: { and: () => rule } })).toEqual({
      combinator: 'or',
      rules: [rule],
    });
    for (const rules of [[], [rule]]) {
      const group = { combinator: 'and', rules };
      expect(
        parseJsonLogic({ or: [range] }, { jsonLogicOperations: { and: () => group } })
      ).toEqual({ combinator: 'or', rules: [group] });
    }
  });

  it('wraps rules from custom "and" operations for exclusive bounds', () => {
    const rule = { field: 'f1', operator: 'custom', value: '' };
    const range = between('<', 1n, 5n);
    const jsonLogicOperations = { and: () => rule };
    for (const logic of [range, { '!!': range }] as RQBJsonLogic[]) {
      expect(parseJsonLogic(logic, { jsonLogicOperations })).toEqual({
        combinator: 'and',
        rules: [rule],
      });
      expect(parseJsonLogic(logic, { jsonLogicOperations, independentCombinators: true })).toEqual({
        rules: [rule],
      });
    }
    expect(parseJsonLogic({ '!': range }, { jsonLogicOperations })).toEqual({
      combinator: 'and',
      rules: [rule],
      not: true,
    });
  });

  it('imports literal bounds when `getExpression` is provided', () => {
    const getExpression = () => null;
    expect(parseJsonLogic(between('<=', 1n, big), { getExpression, listsAsArrays: true })).toEqual({
      combinator: 'and',
      rules: [{ field: 'f1', operator: 'between', value: [1n, big] }],
    });
  });

  it('ignores or splits bounds of different types', () => {
    expect(parseJsonLogic(between('<=', 'a', big))).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f1', operator: '>=', value: 'a' },
        { field: 'f1', operator: '<=', value: big },
      ],
    });
    expect(parseJsonLogic(between('<', big, true))).toEqual(emptyRuleGroup);
  });
});

describe('ranges with one invalid bound', () => {
  const range = (op: '<' | '<=', from: unknown, to: unknown) =>
    ({ [op]: [from, { var: 'f1' }, to] }) as unknown as RQBJsonLogic;
  const f2 = { var: 'f2' };
  const f3 = { var: 'f3' };
  const missing = { var: 'f_missing' };

  it.each([
    ['number', 1, 5],
    ['bigint', 1n, 5n],
  ])('ignores exclusive %s ranges if either operator is invalid', (_, from, to) => {
    const fields: FullField[] = [toFullOption({ name: 'f1', label: 'Field 1' })];
    const logic = range('<', from, to);
    for (const invalidOp of ['<', '>']) {
      const getValueSources = (_f: string, op: string): ValueSources =>
        op === invalidOp ? ['field'] : ['value'];
      for (const l of [logic, { '!': logic }, { or: [logic] }] as RQBJsonLogic[]) {
        expect(parseJsonLogic(l, { fields, getValueSources })).toEqual(emptyRuleGroup);
      }
    }
  });

  it.each([
    ['inherited', Object.create({ and: () => false })],
    ['non-enumerable', Object.defineProperty({}, 'and', { value: () => false })],
  ])('disregards %s custom "and" operations', (_, jsonLogicOperations) => {
    const fields: FullField[] = ['f1', 'f2'].map(name => toFullOption({ name, label: name }));
    const getValueSources = (): ValueSources => ['value', 'field'];
    expect(
      parseJsonLogic(range('<', f2, missing), { fields, getValueSources, jsonLogicOperations })
    ).toEqual(emptyRuleGroup);
  });

  it('imports inclusive field ranges if "field" is the only value source', () => {
    const fields: FullField[] = ['f1', 'f2', 'f3'].map(name => toFullOption({ name, label: name }));
    const getValueSources = (): ValueSources => ['field'];
    const options = { fields, getValueSources, listsAsArrays: true };
    expect(parseJsonLogic(range('<=', f2, f3), options)).toEqual({
      combinator: 'and',
      rules: [{ field: 'f1', operator: 'between', value: ['f2', 'f3'], valueSource: 'field' }],
    });
    expect(parseJsonLogic(range('<=', f2, missing), options)).toEqual(emptyRuleGroup);
    expect(parseJsonLogic(range('<=', 1, 5), options)).toEqual(emptyRuleGroup);
  });

  it.each(['<', '<='] as const)('ignores "%s" ranges if either bound field is invalid', op => {
    const getValueSources = (): ValueSources => ['value', 'field'];
    const fields: FullField[] = ['f1', 'f2', 'f3'].map(name => toFullOption({ name, label: name }));
    for (const listsAsArrays of [true, false]) {
      const options = { fields, getValueSources, listsAsArrays };
      for (const logic of [range(op, f2, missing), range(op, missing, f3)]) {
        expect(parseJsonLogic(logic, options)).toEqual(emptyRuleGroup);
        expect(parseJsonLogic({ '!': logic }, options)).toEqual(emptyRuleGroup);
      }
      expect(parseJsonLogic(range(op, f2, f3), options)).toEqual({
        combinator: 'and',
        rules:
          op === '<'
            ? [
                { field: 'f1', operator: '>', value: 'f2', valueSource: 'field' },
                { field: 'f1', operator: '<', value: 'f3', valueSource: 'field' },
              ]
            : [
                {
                  field: 'f1',
                  operator: 'between',
                  value: listsAsArrays ? ['f2', 'f3'] : 'f2,f3',
                  valueSource: 'field',
                },
              ],
      });
    }
  });
});

it('translates lists as arrays', () => {
  expect(
    parseJsonLogic(
      {
        and: [
          { '<=': [12, { var: 'f1' }, 14] },
          { '<=': [{ var: 'f2' }, { var: 'f1' }, { var: 'f3' }] },
          { in: [{ var: 'f1' }, [12, 14]] },
          { in: [{ var: 'f1' }, [{ var: 'f2' }, { var: 'f3' }]] },
        ],
      },
      { listsAsArrays: true }
    )
  ).toEqual({
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'between', value: [12, 14] },
      { field: 'f1', operator: 'between', value: ['f2', 'f3'], valueSource: 'field' },
      { field: 'f1', operator: 'in', value: [12, 14] },
      { field: 'f1', operator: 'in', value: ['f2', 'f3'], valueSource: 'field' },
    ],
  });
});

it('parses array match modes', () => {
  expect(parseJsonLogic({ all: [{ var: 'f1' }, { '<': [{ var: '' }, 14] }] })).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'f1',
        operator: '=',
        value: { combinator: 'and', rules: [{ field: '', operator: '<', value: 14 }] },
        match: { mode: 'all' },
      },
    ],
  });
  expect(parseJsonLogic({ none: [{ var: 'f1' }, { '<': [{ var: '' }, 14] }] })).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'f1',
        operator: '=',
        value: { combinator: 'and', rules: [{ field: '', operator: '<', value: 14 }] },
        match: { mode: 'none' },
      },
    ],
  });
  expect(parseJsonLogic({ some: [{ var: 'f1' }, { '<': [{ var: '' }, 14] }] })).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'f1',
        operator: '=',
        value: { combinator: 'and', rules: [{ field: '', operator: '<', value: 14 }] },
        match: { mode: 'some' },
      },
    ],
  });
  expect(parseJsonLogic({ all: [{ var: 'f1' }, { '<': [{ var: 'age' }, 14] }] })).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'f1',
        operator: '=',
        value: { combinator: 'and', rules: [{ field: 'age', operator: '<', value: 14 }] },
        match: { mode: 'all' },
      },
    ],
  });
  expect(
    parseJsonLogic({
      all: [{ var: 'f1' }, { and: [{ '>': [{ var: 'age' }, 12] }, { '<': [{ var: 'age' }, 14] }] }],
    })
  ).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'f1',
        operator: '=',
        value: {
          combinator: 'and',
          rules: [
            { field: 'age', operator: '>', value: 12 },
            { field: 'age', operator: '<', value: 14 },
          ],
        },
        match: { mode: 'all' },
      },
    ],
  });
  expect(parseJsonLogic({ all: [{ var: 'f1' }, false] })).toEqual({
    combinator: 'and',
    rules: [
      // {
      //   field: 'f1',
      //   operator: '=',
      //   value: { combinator: 'and', rules: [] },
      //   match: { mode: 'all' },
      // },
    ],
  });
});

it('parses subproperty references in subqueries when fields option is provided', () => {
  // Without the inSubquery fix, {"var": "name"} would fail field validation
  // since "name" is not in the top-level fields list
  const fields: FullField[] = [{ name: 'items', label: 'Items', value: 'items' }];
  expect(
    parseJsonLogic({ all: [{ var: 'items' }, { '==': [{ var: 'name' }, 'Widget'] }] }, { fields })
  ).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'items',
        operator: '=',
        value: { combinator: 'and', rules: [{ field: 'name', operator: '=', value: 'Widget' }] },
        match: { mode: 'all' },
      },
    ],
  });
  // Empty var (primitive array element) also works with fields
  expect(
    parseJsonLogic(
      { some: [{ var: 'tags' }, { in: ['foo', { var: '' }] }] },
      { fields: [{ name: 'tags', label: 'Tags', value: 'tags' }] as FullField[] }
    )
  ).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'tags',
        operator: '=',
        value: { combinator: 'and', rules: [{ field: '', operator: 'contains', value: 'foo' }] },
        match: { mode: 'some' },
      },
    ],
  });
});

it('generates query with independent combinators', () => {
  expect(
    parseJsonLogic(
      { and: [{ '==': [{ var: 'f1' }, 'Test'] }, { '==': ['Test', { var: 'f1' }] }] },
      { independentCombinators: true }
    )
  ).toEqual({
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      'and',
      { field: 'f1', operator: '=', value: 'Test' },
    ],
  });
});

it('generates IDs', () => {
  expect(parseJsonLogic({ '===': [{ var: 'firstName' }, 'Steve'] }, { generateIDs: true })).toEqual(
    expect.objectContaining({
      id: expect.any(String),
      combinator: 'and',
      rules: [{ id: expect.any(String), field: 'firstName', operator: '=', value: 'Steve' }],
    })
  );
});

it('handles empty options object', () => {
  expect(parseJsonLogic({ '===': [{ var: 'f1' }, 1] }, {})).toEqual({
    combinator: 'and',
    rules: [{ field: 'f1', operator: '=', value: 1 }],
  });
});

it('parses regex op as matches/doesNotMatch', () => {
  const logic = {
    and: [
      { regex: [{ var: 'f' }, 'a.b', 'gi'] },
      { '!': { regex: [{ var: 'f' }, 'x+'] } },
      { regex: [{ var: 'f' }, 1] },
      { regex: ['f', 'x'] },
    ],
  } as unknown as RQBJsonLogic;
  // Not parsed unless `parseRegex: true` or field declares regex operators
  expect(parseJsonLogic(logic)).toEqual(emptyRuleGroup);
  expect(parseJsonLogic(logic, { parseRegex: true })).toEqual({
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'matches', value: 'a.b', regexFlags: 'i' },
      { field: 'f', operator: 'doesNotMatch', value: 'x+' },
    ],
  });
  expect(parseJsonLogic(logic, { parseRegex: false })).toEqual(emptyRuleGroup);
  expect(parseJsonLogic(logic, { fields: [{ name: 'g', label: 'G' }] })).toEqual(emptyRuleGroup);
  expect(
    parseJsonLogic(
      { some: [{ var: 'fs' }, { regex: [{ var: '' }, 'x'] }] } as unknown as RQBJsonLogic,
      { parseRegex: true }
    )
  ).toEqual({
    combinator: 'and',
    rules: [
      {
        field: 'fs',
        operator: '=',
        match: { mode: 'some' },
        value: { combinator: 'and', rules: [{ field: '', operator: 'matches', value: 'x' }] },
      },
    ],
  });
});

describe('fields in subqueries (#1219)', () => {
  const fields = [{ name: 'f', label: 'f' }];
  const getValueSources = (): ValueSources => ['value', 'field'];
  const some = (rule: object) => ({ some: [{ var: 'f' }, rule] }) as RQBJsonLogic;
  const match = (rule: object) => ({
    combinator: 'and',
    rules: [
      {
        field: 'f',
        operator: '=',
        match: { mode: 'some' },
        value: { combinator: 'and', rules: [rule] },
      },
    ],
  });

  it.each([
    [{ in: [{ var: 'x' }, [1, 2]] }, { field: 'x', operator: 'in', value: '1,2' }],
    [
      { in: [{ var: 'x' }, [{ var: 'y' }, { var: 'z' }]] },
      { field: 'x', operator: 'in', value: 'y,z', valueSource: 'field' },
    ],
    [{ '<=': [1, { var: 'x' }, 2] }, { field: 'x', operator: 'between', value: '1,2' }],
    [
      { '<=': [{ var: 'y' }, { var: 'x' }, { var: 'z' }] },
      { field: 'x', operator: 'between', value: 'y,z', valueSource: 'field' },
    ],
  ])('keeps %j', (logic, rule) => {
    expect(parseJsonLogic(some(logic), { fields, getValueSources })).toEqual(match(rule));
  });

  it('keeps expression operands', () => {
    const node: ExpressionNode = { kind: 'value', value: 1 };
    const getExpression: ParseJsonLogicOptions['getExpression'] = (n, { fieldExists }) =>
      fieldExists('y') ? node : null;
    const expr = { '+': [{ var: 'y' }, 1] };
    for (const [logic, value, operator] of [
      [{ '==': [{ var: 'x' }, expr] }, node, '='],
      [{ '<=': [expr, { var: 'x' }, expr] }, [node, node], 'between'],
    ] as const) {
      expect(parseJsonLogic(some(logic), { fields, getExpression })).toEqual(
        match({ field: 'x', operator, value, valueSource: 'expression' })
      );
      expect(parseJsonLogic(logic as RQBJsonLogic, { fields, getExpression }).rules).toEqual([]);
    }
  });
});

describe('array operands of unary operators (#1239)', () => {
  const eq = { '==': [{ var: 'a' }, 1] };
  const rule = { field: 'a', operator: '=', value: 1 };
  const parse = (logic: object) => parseJsonLogic(logic as RQBJsonLogic);

  it.each([
    [{ '!': [eq] }, { combinator: 'and', not: true, rules: [rule] }],
    [{ '!!': [eq] }, { combinator: 'and', rules: [rule] }],
    [
      { '!': [{ '!': [eq] }] },
      { combinator: 'and', not: true, rules: [{ combinator: 'and', not: true, rules: [rule] }] },
    ],
    [{ '!': [eq, false] }, { combinator: 'and', not: true, rules: [rule] }],
    [{ '!': [] }, { combinator: 'and', rules: [] }],
    [{ '!!': [] }, { combinator: 'and', rules: [] }],
  ])('imports %j', (logic, expected) => {
    expect(parse(logic)).toEqual(expected);
  });
});
