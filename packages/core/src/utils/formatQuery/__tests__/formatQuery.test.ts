import type { FormatQueryOptions, RuleGroupType, RuleType } from '../../../types';
import { convertToIC } from '../../convertQuery';
import { prepareRuleGroup } from '../../prepareQueryObjects';
import { defaultRuleProcessorLDAP } from '../defaultRuleProcessorLDAP';
import { formatQuery } from '../formatQuery';
import { query, queryForNumberParsing, queryWithValueSourceField } from '../formatQueryTestUtils';
import {
  bigIntJsonParseReviver,
  bigIntJsonStringifyReplacer,
  getLikeWildcards,
  getQuoteFieldNamesWithArray,
  getSQLConcat,
  wrapLikeFragment,
} from '../utils';

it('renders parsed numeric quantities in text formats', () => {
  const quantityQuery: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f', operator: '>', value: '1,234' }],
  };
  const expected: Record<string, string> = {
    sql: '(f > 1234)',
    gremlin: ".has('f', gt(1234))",
    cypher: 'f > 1234',
    gql: 'f > 1234',
    sparql: '?f > 1234',
    cel: 'f > 1234',
    spel: 'f > 1234',
    jsonata: 'f > 1234',
    ldap: '(&(f>=1234)(!(f=1234)))',
  };
  for (const [format, output] of Object.entries(expected)) {
    expect(
      formatQuery(quantityQuery, {
        format: format as FormatQueryOptions['format'],
        parseNumbers: true,
      })
    ).toBe(output);
  }

  const inQuery: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f', operator: 'in', value: ['1,234', '5'] }],
  };
  expect(formatQuery(inQuery, { format: 'sql', parseNumbers: true })).toBe('(f in (1234, 5))');
  expect(formatQuery(inQuery, { format: 'cypher', parseNumbers: true })).toBe('f IN [1234, 5]');
  expect(formatQuery(inQuery, { format: 'gremlin', parseNumbers: true })).toBe(
    ".has('f', within(1234, 5))"
  );
  expect(defaultRuleProcessorLDAP(inQuery.rules[0] as never, { parseNumbers: true })).toBe(
    '(|(f=1234)(f=5))'
  );
});

it('keeps every digit of large integer strings in text formats', () => {
  const bigQuery: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f', operator: '>', value: '9223372036854775808' }],
  };
  expect(formatQuery(bigQuery, { format: 'sql', parseNumbers: true })).toBe(
    '(f > 9223372036854775808)'
  );
});

it('keeps fractional digits when removing separators in text formats', () => {
  for (const value of ['9_007_199_254_740_992.5', '9,007,199,254,740,992.5']) {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: '>', value }] },
        { format: 'sql', parseNumbers: true }
      )
    ).toBe('(f > 9007199254740992.5)');
  }
});

it('writes separated numbers in a form every text format accepts', () => {
  const values: Record<string, string> = {
    '+1,234': '1234',
    '-1,234': '-1234',
    '.1_234': '0.1234',
    '-.1_234': '-0.1234',
    '0,123': '123',
    '0,000.5': '0.5',
  };
  for (const [value, expected] of Object.entries(values)) {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [{ field: 'f', operator: '>', value }],
    };
    expect(formatQuery(query, { format: 'sql', parseNumbers: true })).toBe(`(f > ${expected})`);
    expect(formatQuery(query, { format: 'jsonata', parseNumbers: true })).toBe(`f > ${expected}`);
  }
});

it('formats JSON correctly', () => {
  expect(formatQuery(query)).toBe(JSON.stringify(query, null, 2));
  expect(formatQuery(query, {})).toBe(JSON.stringify(query, null, 2));
  expect(formatQuery(query, 'json')).toBe(JSON.stringify(query, null, 2));
  expect(formatQuery(queryWithValueSourceField)).toBe(
    JSON.stringify(queryWithValueSourceField, null, 2)
  );
  expect(formatQuery(queryWithValueSourceField, {})).toBe(
    JSON.stringify(queryWithValueSourceField, null, 2)
  );
  expect(formatQuery(queryWithValueSourceField, 'json')).toBe(
    JSON.stringify(queryWithValueSourceField, null, 2)
  );
});

it('handles invalid type correctly', () => {
  // @ts-expect-error 'null' is not a valid format
  expect(formatQuery(query, 'null')).toBe('');
});

it('handles json_without_ids correctly', () => {
  const queryToTest: RuleGroupType<RuleType & { extraProperty: string }> & {
    extraProperty: string;
  } = {
    id: 'root',
    combinator: 'and',
    rules: [
      {
        id: 'inner',
        field: 'firstName',
        value: '',
        operator: 'null',
        valueSource: 'value',
        extraProperty: 'extraProperty',
      },
    ],
    not: false,
    extraProperty: 'extraProperty',
  };
  const expectedResult = JSON.parse(
    '{"rules":[{"field":"firstName","value":"","operator":"null","valueSource":"value","extraProperty":"extraProperty"}],"combinator":"and","not":false,"extraProperty":"extraProperty"}'
  );
  expect(JSON.parse(formatQuery(prepareRuleGroup(queryToTest), 'json_without_ids'))).toEqual(
    expectedResult
  );
});

describe('parseNumbers', () => {
  it.each([
    ['true', { parseNumbers: true }],
    ['strict', { parseNumbers: 'strict' }],
    [
      'strict-limited',
      { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
    ],
  ] satisfies [string, FormatQueryOptions][])('parses numbers for json (%s)', (_, opts) => {
    const allNumbersParsed = `{
  "combinator": "and",
  "rules": [
    {
      "field": "f",
      "operator": ">",
      "value": "NaN"
    },
    {
      "field": "f",
      "operator": "=",
      "value": 0
    },
    {
      "field": "f",
      "operator": "=",
      "value": 0
    },
    {
      "field": "f",
      "operator": "=",
      "value": 0
    },
    {
      "combinator": "or",
      "rules": [
        {
          "field": "f",
          "operator": "<",
          "value": 1.5
        },
        {
          "field": "f",
          "operator": ">",
          "value": 1.5
        }
      ]
    },
    {
      "field": "f",
      "operator": "in",
      "value": [
        0,
        1,
        2
      ]
    },
    {
      "field": "f",
      "operator": "in",
      "value": [
        0,
        1,
        2
      ]
    },
    {
      "field": "f",
      "operator": "in",
      "value": "0, abc, 2"
    },
    {
      "field": "f",
      "operator": "between",
      "value": [
        0,
        1
      ]
    },
    {
      "field": "f",
      "operator": "between",
      "value": [
        0,
        1
      ]
    },
    {
      "field": "f",
      "operator": "between",
      "value": "0, abc"
    },
    {
      "field": "f",
      "operator": "between",
      "value": 1
    },
    {
      "field": "f",
      "operator": "between",
      "value": 1
    },
    {
      "field": "f",
      "operator": "between",
      "value": [
        1
      ]
    },
    {
      "field": "f",
      "operator": "between",
      "value": [
        {},
        {}
      ]
    }
  ]
}`;
    expect(formatQuery(queryForNumberParsing, { ...opts, format: 'json' })).toBe(allNumbersParsed);
  });

  it.each([
    ['true', { parseNumbers: true }],
    ['strict', { parseNumbers: 'strict' }],
    [
      'strict-limited',
      { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
    ],
  ] satisfies [string, FormatQueryOptions][])(
    'parses numbers for json_without_ids (%s)',
    (_, opts) => {
      const allNumbersParsed = JSON.parse(
        '{"rules":[{"field":"f","value":"NaN","operator":">"},{"field":"f","value":0,"operator":"="},{"field":"f","value":0,"operator":"="},{"field":"f","value":0,"operator":"="},{"rules":[{"field":"f","value":1.5,"operator":"<"},{"field":"f","value":1.5,"operator":">"}],"combinator":"or"},{"field":"f","value":[0,1,2],"operator":"in"},{"field":"f","value":[0,1,2],"operator":"in"},{"field":"f","value":"0, abc, 2","operator":"in"},{"field":"f","value":[0,1],"operator":"between"},{"field":"f","value":[0,1],"operator":"between"},{"field":"f","value":"0, abc","operator":"between"},{"field":"f","value":1,"operator":"between"},{"field":"f","value":1,"operator":"between"},{"field":"f","value":[1],"operator":"between"},{"field":"f","value":[{},{}],"operator":"between"}],"combinator":"and"}'
      );
      expect(
        JSON.parse(
          formatQuery(prepareRuleGroup(queryForNumberParsing), {
            ...opts,
            format: 'json_without_ids',
          })
        )
      ).toEqual(allNumbersParsed);
    }
  );

  it.each([
    ['true', { parseNumbers: true }],
    ['strict', { parseNumbers: 'strict' }],
    [
      'strict-limited',
      { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
    ],
  ] satisfies [string, FormatQueryOptions][])(
    'parses numbers for json_without_ids with independentCombinators (%s)',
    (_, opts) => {
      const allNumbersParsed = JSON.parse(
        '{"rules":[{"field":"f","value":"NaN","operator":">"},"and",{"field":"f","value":0,"operator":"="},"and",{"field":"f","value":0,"operator":"="},"and",{"field":"f","value":0,"operator":"="},"and",{"rules":[{"field":"f","value":1.5,"operator":"<"},"or",{"field":"f","value":1.5,"operator":">"}]},"and",{"field":"f","value":[0,1,2],"operator":"in"},"and",{"field":"f","value":[0,1,2],"operator":"in"},"and",{"field":"f","value":"0, abc, 2","operator":"in"},"and",{"field":"f","value":[0,1],"operator":"between"},"and",{"field":"f","value":[0,1],"operator":"between"},"and",{"field":"f","value":"0, abc","operator":"between"},"and",{"field":"f","value":1,"operator":"between"},"and",{"field":"f","value":1,"operator":"between"},"and",{"field":"f","value":[1],"operator":"between"},"and",{"field":"f","value":[{},{}],"operator":"between"}]}'
      );
      expect(
        JSON.parse(
          formatQuery(prepareRuleGroup(convertToIC(queryForNumberParsing)), {
            ...opts,
            format: 'json_without_ids',
          })
        )
      ).toEqual(allNumbersParsed);
    }
  );

  it('parses numbers only when inputType is number', () => {
    expect(
      JSON.parse(
        formatQuery(
          {
            rules: [
              { field: 'f1', operator: '=', value: '123' },
              'and',
              { field: 'f2', operator: '=', value: '123' },
            ],
          },
          {
            format: 'json_without_ids',
            parseNumbers: 'strict-limited',
            fields: [
              { name: 'f1', label: 'f1', inputType: 'number' },
              { name: 'f2', label: 'f2' },
            ],
          }
        )
      )
    ).toEqual(
      JSON.parse(
        '{"rules":[{"field":"f1","operator":"=","value":123},"and",{"field":"f2","operator":"=","value":"123"}]}'
      )
    );
  });
});

it('quoteFieldNamesWithArray handles null', () => {
  expect(getQuoteFieldNamesWithArray(null)).toEqual(['', '']);
});

it('handles custom ruleGroupProcessor correctly', () => {
  expect(formatQuery(query, { ruleGroupProcessor: () => '' })).toBe('');
});

describe('JSON.stringify/parse utils', () => {
  const qry: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f', operator: '=', value: 1214n }],
  };
  const queryAsString = `{"combinator":"and","rules":[{"field":"f","operator":"=","value":{"$bigint":"1214"}}]}`;

  it('stringifies bigints correctly', () => {
    expect(JSON.stringify(qry, bigIntJsonStringifyReplacer)).toMatch(`"value":{"$bigint":"1214"}`);
  });
  it('parses bigints correctly', () => {
    expect(JSON.parse(queryAsString, bigIntJsonParseReviver)).toEqual(qry);
  });
});

describe('SQL concat/LIKE utils', () => {
  it('getSQLConcat joins with the infix operator or CONCAT', () => {
    expect(getSQLConcat()('a', 'b')).toBe('a || b');
    expect(getSQLConcat('+')('a', 'b')).toBe('a + b');
    expect(getSQLConcat('CONCAT')('a', 'b', 'c')).toBe('CONCAT(a, b, c)');
  });

  it('getLikeWildcards returns the correct markers, defaulting to none', () => {
    expect(getLikeWildcards('contains')).toEqual(['%', '%']);
    expect(getLikeWildcards('beginswith')).toEqual(['', '%']);
    expect(getLikeWildcards('endswith')).toEqual(['%', '']);
    expect(getLikeWildcards('=')).toEqual(['', '']);
  });

  it('wrapLikeFragment wraps per operator and dialect', () => {
    expect(wrapLikeFragment('UPPER(x)', 'beginswith')).toBe(`UPPER(x) || '%'`);
    expect(wrapLikeFragment('UPPER(x)', 'endswith')).toBe(`'%' || UPPER(x)`);
    expect(wrapLikeFragment('UPPER(x)', 'contains')).toBe(`'%' || UPPER(x) || '%'`);
    expect(wrapLikeFragment('UPPER(x)', 'contains', { concatOperator: 'CONCAT' })).toBe(
      `CONCAT('%', UPPER(x), '%')`
    );
    expect(wrapLikeFragment('UPPER(x)', 'beginswith', { quoteValuesWith: '"' })).toBe(
      `UPPER(x) || "%"`
    );
    // No wildcards for a non-string operator: fragment returned untouched
    expect(wrapLikeFragment('UPPER(x)', '=')).toBe('UPPER(x)');
  });
});
