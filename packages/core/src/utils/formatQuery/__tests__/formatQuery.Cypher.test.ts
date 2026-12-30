import type {
  Field,
  MatchMode,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleGroupTypeIC,
  RuleProcessor,
  RuleType,
  ValueProcessorOptions,
} from '../../../types';
import { add } from '../../queryTools';
import { defaultRuleProcessorCypher } from '../defaultRuleProcessorCypher';
import { formatQuery } from '../formatQuery';
import {
  getValidationTestData,
  query,
  queryAllOperators,
  queryAllOperatorsRandomCase,
  queryForNumberParsing,
  queryIC,
  queryWithMatchModes,
  queryWithNestedMatchModes,
  queryWithValueSourceField,
  testQueryDQ,
  testQuerySQ,
} from '../formatQueryTestUtils';
import {
  caseInsensitiveBeginsWithQuery,
  caseInsensitiveContainsQuery,
  caseInsensitiveEqualsQuery,
  cypherGraphProcessor,
  listContainsQuery,
  listDoesNotContainQuery,
  regexNegationQuery,
  regexQuery,
} from './graphTestUtils';

const cypherString = `firstName IS NULL AND lastName IS NOT NULL AND firstName IN ['Test', 'This'] AND NOT lastName IN ['Test', 'This'] AND 'Test' <= firstName AND firstName <= 'This' AND 'Test' <= firstName AND firstName <= 'This' AND NOT ('Test' <= lastName AND lastName <= 'This') AND '12' <= age AND age <= '14' AND age = '26' AND isMusician = true AND isLucky = false AND NOT (gender = 'M' OR job <> 'Programmer' OR email CONTAINS '@') AND (NOT lastName CONTAINS 'ab' OR job STARTS WITH 'Prog' OR email ENDS WITH 'com' OR NOT job STARTS WITH 'Man' OR NOT email ENDS WITH 'fr') AND invalid invalid ''`;
const cypherStringForValueSourceField = `firstName IS NULL AND lastName IS NOT NULL AND firstName IN [middleName, lastName] AND NOT lastName IN [middleName, lastName] AND middleName <= firstName AND firstName <= lastName AND middleName <= firstName AND firstName <= lastName AND NOT (middleName <= lastName AND lastName <= lastName) AND age = iq AND isMusician = isCreative AND NOT (gender = someLetter OR job <> isBetweenJobs OR email CONTAINS atSign) AND (NOT lastName CONTAINS firstName OR job STARTS WITH jobPrefix OR email ENDS WITH dotCom OR NOT job STARTS WITH hasNoJob OR NOT email ENDS WITH isInvalid)`;

it('formats Cypher correctly', () => {
  const cypherQuery = add(query, { field: 'invalid', operator: 'invalid', value: '' }, []);
  expect(formatQuery(cypherQuery, 'cypher')).toBe(cypherString);
  expect(formatQuery(queryWithValueSourceField, 'cypher')).toBe(cypherStringForValueSourceField);
});

it('handles operator case variations', () => {
  expect(formatQuery(queryAllOperators, 'cypher')).toBe(
    formatQuery(queryAllOperatorsRandomCase, 'cypher')
  );
});

it('escapes quotes when appropriate', () => {
  expect(formatQuery(testQuerySQ, 'cypher')).toBe(`f1 = 'Te\\'st'`);
  expect(formatQuery(testQueryDQ, 'cypher')).toBe(`f1 = 'Te"st'`);
});

it('independent combinators', () => {
  expect(formatQuery(queryIC, 'cypher')).toBe(
    `firstName = 'Test' AND middleName = 'Test' OR lastName = 'Test'`
  );

  expect(
    formatQuery(
      { rules: [{ field: 'field', operator: '=', value: '' }, 'and', { rules: [] }] },
      'cypher'
    )
  ).toBe(`field = '' AND (1 = 1)`);
});

it('handles parseNumbers', () => {
  expect(formatQuery(queryForNumberParsing, { format: 'cypher', parseNumbers: true })).toBe(
    `f > 'NaN' AND f = 0 AND f = 0 AND f = 0 AND (f < 1.5 OR f > 1.5) AND f IN [0, 1, 2] AND f IN [0, 1, 2] AND f IN [0, 'abc', 2] AND 0 <= f AND f <= 1 AND 0 <= f AND f <= 1 AND 0 <= f AND f <= 'abc' AND '[object Object]' <= f AND f <= '[object Object]'`
  );
});

it('formats GQL identically to Cypher', () => {
  const cypherQuery = add(query, { field: 'invalid', operator: 'invalid', value: '' }, []);
  expect(formatQuery(cypherQuery, 'gql')).toBe(formatQuery(cypherQuery, 'cypher'));
});

describe('validation', () => {
  const validationResults: Record<string, string> = {
    'should invalidate cypher': '(1 = 1)',
    'should invalidate cypher even if fields are valid': '(1 = 1)',
    'should invalidate cypher rule by validator function': `field2 = ''`,
    'should invalidate cypher rule specified by validationMap': `field2 = ''`,
    'should invalidate cypher outermost group': '(1 = 1)',
    'should invalidate cypher inner group': '(1 = 1)',
    'should convert cypher inner group with no rules to fallbackExpression': `field = '' AND (1 = 1)`,
    'should invalidate cypher following combinator of first rule': `field2 = '' OR field3 = ''`,
    'should invalidate cypher preceding combinator of non-first rule': `field = '' OR field3 = ''`,
  };

  for (const vtd of getValidationTestData('cypher')) {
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
      'cypher'
    )
  ).toBe(`f = null AND f <> 'x' AND f = 42`);
});

describe('ruleProcessor', () => {
  const queryForRuleProcessor: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'custom_operator', value: 'v1' },
      { field: 'f2', operator: '=', value: 'v2' },
    ],
  };

  it('handles custom Cypher rule processor', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? r.operator : defaultRuleProcessorCypher(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'cypher', ruleProcessor })).toBe(
      "custom_operator AND f2 = 'v2'"
    );
  });

  it('handles custom Cypher rule processor returning false', () => {
    const ruleProcessor: RuleProcessor = r =>
      r.operator === 'custom_operator' ? false : defaultRuleProcessorCypher(r);
    expect(formatQuery(queryForRuleProcessor, { format: 'cypher', ruleProcessor })).toBe(
      "f2 = 'v2'"
    );
  });
});

describe('regex (custom ruleProcessor)', () => {
  it('matchesRegex', () => {
    expect(
      formatQuery(regexQuery(), { format: 'cypher', ruleProcessor: cypherGraphProcessor })
    ).toBe(`madeUpName =~ '.*man$'`);
  });

  it('doesNotMatchRegex', () => {
    expect(
      formatQuery(regexNegationQuery(), { format: 'cypher', ruleProcessor: cypherGraphProcessor })
    ).toBe(`NOT madeUpName =~ '^S.*'`);
  });
});

describe('list containment (custom ruleProcessor)', () => {
  it('listContains', () => {
    expect(
      formatQuery(listContainsQuery(), { format: 'cypher', ruleProcessor: cypherGraphProcessor })
    ).toBe(`'Cap' IN nicknames`);
  });

  it('listDoesNotContain', () => {
    expect(
      formatQuery(listDoesNotContainQuery(), {
        format: 'cypher',
        ruleProcessor: cypherGraphProcessor,
      })
    ).toBe(`NOT 'Spidey' IN nicknames`);
  });
});

describe('case-insensitive (custom ruleProcessor)', () => {
  it('equalsIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveEqualsQuery(), {
        format: 'cypher',
        ruleProcessor: cypherGraphProcessor,
      })
    ).toBe(`toLower(firstName) = toLower('steve')`);
  });

  it('containsIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveContainsQuery(), {
        format: 'cypher',
        ruleProcessor: cypherGraphProcessor,
      })
    ).toBe(`toLower(madeUpName) CONTAINS toLower('spider')`);
  });

  it('beginsWithIgnoreCase', () => {
    expect(
      formatQuery(caseInsensitiveBeginsWithQuery(), {
        format: 'cypher',
        ruleProcessor: cypherGraphProcessor,
      })
    ).toBe(`toLower(madeUpName) STARTS WITH toLower('super')`);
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
    expect(formatQuery(matchesQuery, 'cypher')).toBe(
      `f =~ '(?im)[\\\\s\\\\S]*(?:a\\\\d\\'+)[\\\\s\\\\S]*' AND NOT g =~ '[\\\\s\\\\S]*(?:x|y)[\\\\s\\\\S]*'`
    );
  });

  it('valueSource field falls back to contains', () => {
    expect(formatQuery(regexFieldQuery, 'cypher')).toBe('f CONTAINS g AND NOT f CONTAINS g');
  });
});

it('sorts numeric between values unless preserveValueOrder', () => {
  const q = (operator: string, value: unknown) => ({
    combinator: 'and',
    rules: [{ field: 'n', operator, value }],
  });
  const fq = (operator: string, value: unknown, preserveValueOrder?: boolean) =>
    formatQuery(q(operator, value), { format: 'cypher', parseNumbers: true, preserveValueOrder });
  expect(fq('between', '6,5')).toBe(fq('between', '5,6'));
  expect(fq('notBetween', [6, 5])).toBe(fq('notBetween', [5, 6]));
  expect(fq('between', '6,5', true)).not.toBe(fq('between', '5,6'));
  expect(formatQuery(q('between', '6,5'), 'cypher')).not.toBe(
    formatQuery(q('between', '5,6'), 'cypher')
  );
});

it('sorts adjacent bigint between values beyond MAX_SAFE_INTEGER', () => {
  const bigQuery = {
    combinator: 'and',
    rules: [{ field: 'n', operator: 'between', value: [9007199254740993n, 9007199254740992n] }],
  };
  expect(formatQuery(bigQuery, 'cypher')).toBe('9007199254740992 <= n AND n <= 9007199254740993');
});

describe('match modes', () => {
  const matchQuery = (
    value: RuleGroupTypeAny,
    match: RuleType['match'] = { mode: 'some' }
  ): RuleGroupType => ({
    combinator: 'and',
    rules: [{ field: 'n.fs', operator: '=', match, value }],
  });
  const xIsY = { combinator: 'and', rules: [{ field: 'x', operator: '=', value: 'y' }] };

  it('supports all match modes', () => {
    const el = `elem_alias IN fs WHERE elem_alias CONTAINS 'S'`;
    const elFv = `elem_alias IN fs WHERE elem_alias.fv CONTAINS 'S'`;
    expect(formatQuery(queryWithMatchModes, 'cypher')).toBe(
      [
        `all(${el})`,
        `all(${elFv})`,
        `none(${el})`,
        `any(${el})`,
        `any(${el})`,
        `none(${el})`,
        `size([${el}]) >= 2`,
        `size([${elFv}]) >= 2`,
        `size([${el}]) >= (size(fs) * 0.5)`,
        `size([${el}]) <= 2`,
        `size([${el}]) <= (size(fs) * 0.5)`,
        `size([${el}]) = 2`,
        `size([${el}]) = (size(fs) * 0.5)`,
        `all(${el} AND elem_alias CONTAINS 'S')`,
        `size([${el} AND elem_alias CONTAINS 'S']) >= 2`,
      ].join(' AND ')
    );
  });

  it('assigns a distinct element alias to each subquery nesting level', () => {
    expect(formatQuery(queryWithNestedMatchModes, 'cypher')).toBe(
      `any(elem_alias IN fs WHERE all(elem_alias_1 IN elem_alias.fv WHERE elem_alias_1 CONTAINS 'S'))`
    );
  });

  it('formats groups within subqueries', () => {
    expect(
      formatQuery(
        matchQuery({
          rules: [
            { field: 'a b', operator: '=', value: "it's" },
            'OR',
            { not: true, rules: [{ field: 'c', operator: 'null', value: '' }] },
          ],
        }),
        'cypher'
      )
    ).toBe(
      `any(elem_alias IN n.fs WHERE elem_alias.\`a b\` = 'it\\'s' OR NOT (elem_alias.c IS NULL))`
    );
  });

  it('scopes value fields to the element unless it has no properties', () => {
    const fieldRule = { field: 'x', operator: '=', value: 'y', valueSource: 'field' as const };
    for (const [rule, expected] of [
      [fieldRule, 'elem_alias.x = elem_alias.y'],
      [
        { ...fieldRule, operator: 'in', value: 'y, z' },
        'elem_alias.x IN [elem_alias.y, elem_alias.z]',
      ],
      [
        { ...fieldRule, operator: 'notBetween', value: ['y', 'z'] },
        'NOT (elem_alias.y <= elem_alias.x AND elem_alias.x <= elem_alias.z)',
      ],
      [{ ...fieldRule, value: null }, 'elem_alias.x = null'],
      [{ ...fieldRule, field: '', value: 'n.y' }, 'elem_alias = n.y'],
    ] as const) {
      expect(
        formatQuery(matchQuery({ combinator: 'and', rules: [rule as RuleType] }), 'cypher')
      ).toBe(`any(elem_alias IN n.fs WHERE ${expected})`);
    }
  });

  it('skips placeholders within subqueries', () => {
    expect(
      formatQuery(
        matchQuery({
          combinator: 'and',
          rules: [
            { field: '~', operator: '=', value: '' },
            { field: 'z', operator: '=', value: '~', valueSource: 'field' },
            ...xIsY.rules,
          ],
        }),
        { format: 'cypher', placeholderValueName: '~' }
      )
    ).toBe(`any(elem_alias IN n.fs WHERE elem_alias.x = 'y')`);
  });

  it('handles empty subqueries', () => {
    const emptyQuery = matchQuery({ combinator: 'and', rules: [] });
    expect(formatQuery(emptyQuery, 'cypher')).toBe('any(elem_alias IN n.fs WHERE (1 = 1))');
    expect(formatQuery(emptyQuery, { format: 'cypher', fallbackExpression: '' })).toBe('');
  });

  it('omits rules with invalid match modes', () => {
    expect(formatQuery(matchQuery(xIsY, { mode: 'atLeast' }), 'cypher')).toBe('(1 = 1)');
    expect(formatQuery(matchQuery(xIsY, { mode: 'invalid' as MatchMode }), 'cypher')).toBe(
      '(1 = 1)'
    );
    expect(formatQuery(matchQuery(xIsY, { mode: 'exactly', threshold: -1 }), 'cypher')).toBe(
      '(1 = 1)'
    );
    expect(
      formatQuery(
        {
          combinator: 'and',
          rules: [{ field: 'f', operator: '=', value: 'v', match: { mode: 'all' } }],
        },
        'cypher'
      )
    ).toBe('(1 = 1)');
  });
});

describe('match mode options', () => {
  const some = (rule: RuleType, field = 'fs'): RuleType => ({
    field,
    operator: '=',
    match: { mode: 'some' },
    value: { combinator: 'and', rules: [rule] },
  });
  const two = (field: string): RuleType => ({ field, operator: '=', value: '2' });

  it('works without options', () => {
    const subquery: RuleType = {
      ...some(two('x')),
      value: {
        combinator: 'and',
        rules: [
          two('x'),
          { field: '~', operator: '=', value: '' },
          { field: 'x', operator: '~', value: '' },
          { field: 'x', operator: 'matches', value: '(' },
          some({ field: '', operator: '=', value: "it's" }, 'ys'),
        ],
      },
    };
    const expected = String.raw`any(elem_alias IN fs WHERE elem_alias.x = '2' AND any(elem_alias_1 IN elem_alias.ys WHERE elem_alias_1 = 'it\'s'))`;
    expect(defaultRuleProcessorCypher(subquery)).toBe(expected);
    expect(
      formatQuery(
        { combinator: 'and', rules: [subquery] },
        { format: 'cypher', ruleProcessor: r => defaultRuleProcessorCypher(r) }
      )
    ).toBe(expected);
    const partialOptions = { validationMap: { a: false } } as ValueProcessorOptions;
    expect(defaultRuleProcessorCypher(some({ ...two('x'), id: 'a' }), partialOptions)).toBe(
      'any(elem_alias IN fs WHERE (1 = 1))'
    );
    expect(defaultRuleProcessorCypher(some(two('x')), { parseNumbers: true })).toBe(
      'any(elem_alias IN fs WHERE elem_alias.x = 2)'
    );
    expect(
      defaultRuleProcessorCypher({ ...subquery, value: { combinator: 'and', rules: [] } })
    ).toBe('any(elem_alias IN fs WHERE (1 = 1))');
  });

  it('uses the metadata of list elements and their properties', () => {
    const number = { inputType: 'number' as const };
    const subproperties = [
      { name: 'score', label: 'Score', ...number },
      { name: 'text', label: 'Text' },
      { name: 'items', label: 'Items', subproperties: [{ value: 'n', label: 'N', ...number }] },
    ];
    const cypher = (rule: RuleType, fields: Field[]) =>
      formatQuery(
        { combinator: 'and', rules: [rule] },
        { format: 'cypher', parseNumbers: 'strict-limited', fields }
      );
    const objects = [
      { name: 'fs', label: 'Fs', subproperties },
      // Same name as a subproperty
      { name: 'text', label: 'Text', ...number },
    ];
    expect(cypher(some(two('score')), objects)).toBe(
      'any(elem_alias IN fs WHERE elem_alias.score = 2)'
    );
    expect(cypher(some(two('text')), objects)).toBe(
      `any(elem_alias IN fs WHERE elem_alias.text = '2')`
    );
    expect(cypher(some(some(two('n'), 'items')), objects)).toBe(
      'any(elem_alias IN fs WHERE any(elem_alias_1 IN elem_alias.items WHERE elem_alias_1.n = 2))'
    );
    expect(
      cypher(some(two('score')), [
        { name: 'fs', label: 'Fs', subproperties: [{ label: 'Group', options: subproperties }] },
      ])
    ).toBe('any(elem_alias IN fs WHERE elem_alias.score = 2)');
    expect(cypher(some(two('')), [{ name: 'fs', label: 'Fs', ...number }])).toBe(
      'any(elem_alias IN fs WHERE elem_alias = 2)'
    );
  });

  it('drops subqueries containing only omitted rules', () => {
    const invalid: RuleType = { ...some(two('x')), match: { mode: 'atLeast' } };
    expect(formatQuery({ combinator: 'or', rules: [two('a'), some(invalid)] }, 'cypher')).toBe(
      `a = '2'`
    );
  });
});

describe('match modes (gql)', () => {
  const before = { field: 'a', operator: '=', value: 'b' };
  const after = { field: 'c', operator: '=', value: 'd' };
  const matchRule = queryWithMatchModes.rules[0] as RuleType;

  it('omits rules with match modes', () => {
    expect(formatQuery(queryWithMatchModes, 'gql')).toBe(`(1 = 1)`);
    expect(formatQuery({ combinator: 'and', rules: [matchRule, before] }, 'gql')).toBe(`a = 'b'`);
    expect(formatQuery({ rules: [before, 'and', matchRule, 'or', after] }, 'gql')).toBe(
      `a = 'b' OR c = 'd'`
    );
  });

  it('omits rules with invalid match modes', () => {
    for (const rule of [
      { ...before, match: { mode: 'all' as const } },
      { ...matchRule, match: { mode: 'atLeast' as const } },
      { ...matchRule, match: { mode: 'exactly' as const, threshold: -1 } },
    ]) {
      expect(formatQuery({ combinator: 'and', rules: [rule, after] }, 'gql')).toBe(`c = 'd'`);
    }
  });

  it('treats negated groups of omitted rules as empty', () => {
    const negatedGroup = { combinator: 'and', not: true, rules: [matchRule] };
    expect(formatQuery({ combinator: 'and', rules: [before, negatedGroup] }, 'gql')).toBe(
      `a = 'b'`
    );
    expect(formatQuery(negatedGroup, 'gql')).toBe(`(1 = 1)`);
  });

  it('drops nested groups containing only omitted rules', () => {
    const omitted = { combinator: 'and', rules: [matchRule] };
    const nested = { combinator: 'and', rules: [omitted] };
    const omittedIC = { rules: [matchRule, 'or', matchRule] } satisfies RuleGroupTypeIC;
    const empty = { combinator: 'and', rules: [] };
    const emptyIn = { combinator: 'and', rules: [{ field: 'f', operator: 'in', value: [] }] };
    for (const group of [omitted, nested]) {
      expect(formatQuery({ combinator: 'or', rules: [before, group] }, 'gql')).toBe(`a = 'b'`);
      expect(formatQuery({ combinator: 'or', rules: [group] }, 'gql')).toBe('(1 = 1)');
    }
    expect(formatQuery({ rules: [before, 'and', omittedIC, 'or', after] }, 'gql')).toBe(
      `a = 'b' OR c = 'd'`
    );
    for (const group of [empty, emptyIn]) {
      expect(formatQuery({ combinator: 'or', rules: [before, group] }, 'gql')).toBe(
        `a = 'b' OR (1 = 1)`
      );
    }
  });
});
