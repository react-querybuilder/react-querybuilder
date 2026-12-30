import type { DefaultRuleGroupType, DefaultRuleType } from '../../types';
import { formatQuery } from '../formatQuery';
import { parseCypher, parseGQL } from './parseCypher';

describe('parseCypher', () => {
  it('parses a full MATCH + WHERE query (extracts only WHERE conditions)', () => {
    const result = parseCypher('MATCH (a:Person) WHERE a.age > 30');
    expect(result.combinator).toBe('and');
    // Should NOT contain pattern rules — only filter conditions
    expect(result.rules.length).toBe(1);
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.field).toBe('a.age');
    expect(rule.operator).toBe('>');
    expect(rule.value).toBe(30);
  });

  it('parses a WHERE clause without MATCH', () => {
    const result = parseCypher('WHERE a.age > 30');
    expect(result.rules.length).toBe(1);
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.field).toBe('a.age');
    expect(rule.operator).toBe('>');
    expect(rule.value).toBe(30);
  });

  it('parses a bare expression (auto-detect)', () => {
    const result = parseCypher("a.age > 30 AND a.name = 'Alice'");
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(2);
  });

  it('parses relationship patterns and only returns WHERE conditions', () => {
    const result = parseCypher("MATCH (a:Person)-[:KNOWS]->(b:Person) WHERE a.name = 'Alice'");
    expect(result.rules.length).toBe(1);
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.field).toBe('a.name');
    expect(rule.operator).toBe('=');
    expect(rule.value).toBe('Alice');
  });

  it('parses multiple WHERE conditions with AND', () => {
    const result = parseCypher("MATCH (a:Person) WHERE a.age > 25 AND a.name = 'Alice'");
    expect(result.rules.length).toBe(2);
    expect((result.rules[0] as DefaultRuleType).field).toBe('a.age');
    expect((result.rules[1] as DefaultRuleType).field).toBe('a.name');
  });

  it('parses string operators', () => {
    const result = parseCypher("MATCH (a:Person) WHERE a.name STARTS WITH 'J'");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('beginsWith');
    expect(rule.value).toBe('J');
  });

  it('parses ENDS WITH', () => {
    const result = parseCypher("a.name ENDS WITH 'son'");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('endsWith');
    expect(rule.value).toBe('son');
  });

  it('parses CONTAINS', () => {
    const result = parseCypher("a.name CONTAINS 'test'");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('contains');
    expect(rule.value).toBe('test');
  });

  it('parses IS NULL', () => {
    const result = parseCypher('MATCH (a:Person) WHERE a.email IS NULL');
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('null');
    expect(rule.field).toBe('a.email');
  });

  it('parses IS NOT NULL', () => {
    const result = parseCypher('a.email IS NOT NULL');
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('notNull');
  });

  it('parses IN lists', () => {
    const result = parseCypher("MATCH (a:Person) WHERE a.status IN ['active', 'pending']");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('in');
    expect(rule.value).toEqual(['active', 'pending']);
  });

  it('parses NOT IN lists', () => {
    const result = parseCypher("a.status NOT IN ['inactive']");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('notIn');
    expect(rule.value).toEqual(['inactive']);
  });

  it('parses OR groups', () => {
    const result = parseCypher("a.age > 25 OR a.name = 'Alice'");
    expect(result.rules.length).toBe(1);
    const group = result.rules[0];
    expect('combinator' in group && group.combinator).toBe('or');
  });

  it('parses NOT groups', () => {
    const result = parseCypher('NOT (a.age < 18)');
    expect(result.rules.length).toBe(1);
    const group = result.rules[0];
    expect('not' in group && group.not).toBe(true);
  });

  it('handles empty query', () => {
    const result = parseCypher('');
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(0);
  });

  it('handles invalid syntax gracefully', () => {
    const result = parseCypher('NOT A VALID CYPHER %%%');
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(0);
  });

  it('ignores MATCH and RETURN clauses', () => {
    const result = parseCypher('MATCH (a:Person) WHERE a.age > 30 RETURN a');
    expect(result.rules.length).toBe(1);
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.field).toBe('a.age');
  });

  it('returns empty rules when no WHERE clause', () => {
    const result = parseCypher('MATCH (a:Person) RETURN a');
    expect(result.rules.length).toBe(0);
  });
});

describe('parseGQL', () => {
  it('parses the same as parseCypher', () => {
    const cypher = parseCypher('MATCH (a:Person) WHERE a.age > 30');
    const gql = parseGQL('MATCH (a:Person) WHERE a.age > 30');
    expect(gql.rules.length).toBe(cypher.rules.length);
    expect((gql.rules[0] as DefaultRuleType).field).toBe(
      (cypher.rules[0] as DefaultRuleType).field
    );
  });
});

describe('keyword-prefixed identifiers', () => {
  it.each([
    'notes',
    'order',
    'index',
    'android',
    'matches',
    'wherever',
    'returned',
    'contains_x',
    'nullable',
    'trueValue',
    'falsey',
    'isNullish',
  ])('parses field %s', field => {
    expect(parseCypher(`${field} = 1`)).toEqual({
      combinator: 'and',
      rules: [{ field, operator: '=', value: 1 }],
    });
  });

  it('does not split multi-word keywords', () => {
    expect(parseCypher('NOT index = 1')).toEqual({
      combinator: 'and',
      rules: [
        { combinator: 'and', not: true, rules: [{ field: 'index', operator: '=', value: 1 }] },
      ],
    });
    expect(parseCypher('a IS NULLx')).toEqual({ combinator: 'and', rules: [] });
  });

  it('parses literals case-insensitively', () => {
    expect(parseCypher('a = TRUE AND b = False AND c = NULL')).toEqual({
      combinator: 'and',
      rules: [
        { field: 'a', operator: '=', value: true },
        { field: 'b', operator: '=', value: false },
        { field: 'c', operator: '=', value: null },
      ],
    });
  });

  it('parses clause keywords as field names', () => {
    expect(parseCypher('match = 1 AND where = 2 AND p.return = 3')).toEqual({
      combinator: 'and',
      rules: [
        { field: 'match', operator: '=', value: 1 },
        { field: 'where', operator: '=', value: 2 },
        { field: 'p.return', operator: '=', value: 3 },
      ],
    });
    expect(parseCypher('WHERE where = 1')).toEqual({
      combinator: 'and',
      rules: [{ field: 'where', operator: '=', value: 1 }],
    });
  });

  it('round-trips formatQuery cypher output with bare fields', () => {
    const query: DefaultRuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'firstName', operator: 'beginsWith', value: 'Stev' },
        { field: 'lastName', operator: 'endsWith', value: 'n' },
        { field: 'notes', operator: 'contains', value: 'x' },
        { field: 'order', operator: 'in', value: ['a', 'b'] },
        { field: 'index', operator: 'notIn', value: ['c'] },
        { field: 'age', operator: '>', value: 28 },
        { field: 'android', operator: '<=', value: 3 },
        { field: 'isMusician', operator: '=', value: true },
        { field: 'nullable', operator: 'null', value: null },
        { field: 'matches', operator: 'notNull', value: null },
      ],
    };
    expect(parseCypher(formatQuery(query, 'cypher'))).toEqual(query);
  });
});

describe('string escapes', () => {
  it('unescapes string literals', () => {
    expect(
      parseCypher(
        String.raw`a = 'x\\y' AND b = 'x\'y' AND c = 'x\"y' AND d = '\\' AND e = 'x\\\'y'`
      ).rules
    ).toEqual([
      { field: 'a', operator: '=', value: String.raw`x\y` },
      { field: 'b', operator: '=', value: "x'y" },
      { field: 'c', operator: '=', value: 'x"y' },
      { field: 'd', operator: '=', value: '\\' },
      { field: 'e', operator: '=', value: String.raw`x\'y` },
    ]);
    expect(
      parseCypher(String.raw`a = '\t\b\n\r\f' AND b = 'Name: \u004Aohn' AND c = 'x\dy'`).rules
    ).toEqual([
      { field: 'a', operator: '=', value: '\t\b\n\r\f' },
      { field: 'b', operator: '=', value: 'Name: John' },
      { field: 'c', operator: '=', value: String.raw`x\dy` },
    ]);
  });

  it('round-trips formatQuery output w/ backslashes', () => {
    const query: DefaultRuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'a', operator: '=', value: String.raw`C:\temp` },
        { field: 'b', operator: 'contains', value: String.raw`\n` },
        { field: 'c', operator: 'beginsWith', value: String.raw`x\'y` },
        { field: 'd', operator: 'in', value: [String.raw`a\b`, '\\'] },
        { field: 'e', operator: 'between', value: ['a', 'z\\'] },
      ],
    };
    expect(parseCypher(formatQuery(query, 'cypher'))).toEqual(query);
    expect(parseGQL(formatQuery(query, 'gql'))).toEqual(query);
  });
});

describe('regex', () => {
  const query: DefaultRuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'matches', value: "a\\d'+", regexFlags: 'im' },
      { field: 'g', operator: 'doesNotMatch', value: 'x|y' },
    ],
  };

  it('round-trips w/ parseRegex', () => {
    expect(parseCypher(formatQuery(query, 'cypher'), { parseRegex: true })).toEqual(query);
    // Legacy `.*(?:p).*` wrapper
    expect(parseCypher("f =~ '.*(?:a).*'", { parseRegex: true }).rules).toEqual([
      { field: 'f', operator: 'matches', value: 'a' },
    ]);
  });

  it('uses field operators to decide', () => {
    const fields = [
      { name: 'f', label: 'F', operators: [{ name: 'matches', label: 'matches' }] },
      { name: 'g', label: 'G' },
    ];
    expect(parseCypher(formatQuery(query, 'cypher'), { fields }).rules).toEqual([
      query.rules[0],
      { field: 'g', operator: 'doesNotContain', value: String.raw`[\s\S]*(?:x|y)[\s\S]*` },
    ]);
  });

  it('falls back to contains w/ raw pattern', () => {
    expect(parseCypher("n.x =~ '(?i)ab'").rules).toEqual([
      { field: 'n.x', operator: 'contains', value: '(?i)ab' },
    ]);
  });

  it('anchors unwrapped full-match patterns', () => {
    expect(parseCypher("n.x =~ 'ab.*' OR n.y =~ '.*(?:a)|(?:b).*'", { parseRegex: true })).toEqual({
      combinator: 'and',
      rules: [
        {
          combinator: 'or',
          rules: [
            { field: 'n.x', operator: 'matches', value: '^(?:ab.*)$' },
            { field: 'n.y', operator: 'matches', value: '^(?:.*(?:a)|(?:b).*)$' },
          ],
        },
      ],
    });
  });

  it('handles non-string literal', () => {
    expect(parseCypher('n.x =~ 12', { parseRegex: true }).rules).toEqual([
      { field: 'n.x', operator: 'matches', value: '^(?:12)$' },
    ]);
  });
});

describe('literal-on-left comparisons (#1135)', () => {
  it('flips operators', () => {
    expect(
      parseCypher("20 < age AND 'x' = n AND 1 <> a AND 2 >= b AND 3 > c AND 4 <= d").rules
    ).toEqual([
      { field: 'age', operator: '>', value: 20 },
      { field: 'n', operator: '=', value: 'x' },
      { field: 'a', operator: '!=', value: 1 },
      { field: 'b', operator: '<=', value: 2 },
      { field: 'c', operator: '<', value: 3 },
      { field: 'd', operator: '>=', value: 4 },
    ]);
    expect(parseCypher('null = a OR true = b OR false = c').rules).toEqual([
      {
        combinator: 'or',
        rules: [
          { field: 'a', operator: '=', value: null },
          { field: 'b', operator: '=', value: true },
          { field: 'c', operator: '=', value: false },
        ],
      },
    ]);
  });

  it('round-trips between/notBetween', () => {
    for (const operator of ['between', 'notBetween'] as const) {
      const query: DefaultRuleGroupType = {
        combinator: 'and',
        rules: [
          { field: 'age', operator, value: [20, 30] },
          { field: 'n', operator: '=', value: 'x' },
        ],
      };
      expect(parseCypher(formatQuery(query, 'cypher'))).toEqual(query);
    }
  });

  it('does not merge non-between pairs', () => {
    expect(parseCypher('1 <= a AND b <= 2').rules).toEqual([
      { field: 'a', operator: '>=', value: 1 },
      { field: 'b', operator: '<=', value: 2 },
    ]);
    expect(parseCypher('a >= 1 AND a <= 2').rules).toEqual([
      { field: 'a', operator: '>=', value: 1 },
      { field: 'a', operator: '<=', value: 2 },
    ]);
    expect(parseCypher('1 <= a AND 3 <= a').rules).toHaveLength(2);
    expect(parseCypher('1 <= a AND a IS NULL').rules).toHaveLength(2);
    expect(parseCypher('1 <= a AND (a <= 2 OR a = 5)').rules).toHaveLength(2);
    expect(parseCypher('(1 <= a OR b = 1) AND a <= 2').rules).toHaveLength(2);
  });
});

it('decodes escape sequences in patterns', () => {
  expect(parseCypher(String.raw`f =~ 'a\nb\\d\q'`).rules).toEqual([
    { field: 'f', operator: 'contains', value: 'a\nb\\dq' },
  ]);
});

describe('empty groups (#1186)', () => {
  const a = { field: 'a', operator: '=', value: 1 };
  const b = { field: 'b', operator: '=', value: 2 };
  const empty: DefaultRuleGroupType = { combinator: 'and', rules: [] };

  it('imports the placeholder as an empty group', () => {
    for (const parse of [parseCypher, parseGQL]) {
      expect(parse('a = 1 AND (1 = 1)')).toEqual({ combinator: 'and', rules: [a, empty] });
      expect(parse('MATCH (n) WHERE a = 1 AND 1=1 RETURN n').rules).toEqual([a, empty]);
      expect(parse('(1 = 1)')).toEqual(empty);
    }
  });

  it('round-trips nested and negated empty groups', () => {
    const not: DefaultRuleGroupType = { combinator: 'and', not: true, rules: [empty] };
    for (const rules of [
      [a, empty],
      [empty, a],
      [empty, empty],
      [a, not],
      [not],
      [{ combinator: 'or', rules: [a, empty] }],
      [{ combinator: 'or', rules: [a, not] }, b],
      [{ combinator: 'or', rules: [{ combinator: 'and', rules: [a, empty] }, b] }],
    ] as DefaultRuleGroupType['rules'][]) {
      const cypher = formatQuery({ combinator: 'and', rules }, 'cypher');
      expect(parseCypher(cypher)).toEqual({ combinator: 'and', rules });
      expect(formatQuery(parseCypher(cypher), 'cypher')).toBe(cypher);
    }
    expect(parseCypher('a = 1 AND NOT (b = 2 OR (1 = 1))').rules).toEqual([
      a,
      { combinator: 'and', not: true, rules: [{ combinator: 'or', rules: [b, empty] }] },
    ]);
  });

  it('keeps empty groups when `fields` is provided', () => {
    const fields = [{ name: 'a', label: 'A' }];
    expect(parseCypher('a = 1 AND (1 = 1)', { fields }).rules).toEqual([a, empty]);
    expect(parseCypher('a = 1 AND NOT (1 = 1)', { fields }).rules).toEqual([
      a,
      { combinator: 'and', not: true, rules: [empty] },
    ]);
    // Groups emptied by `fields` are still dropped
    for (const s of ['b = 1 OR b = 2', 'b = 1 AND (1 = 1)']) {
      expect(parseCypher(`a = 1 AND NOT (${s})`, { fields }).rules).toEqual([a]);
    }
  });

  it('does not match other comparisons between literals', () => {
    for (const s of ['1 = 2', '1 = 1.5', '1 = 10', '11 = 1', '1 <> 1', "'1' = 1", '1 = 1 = 1']) {
      expect(parseCypher(`a = 1 AND ${s}`)).toEqual(empty);
    }
    expect(parseCypher('1 = a1').rules).toEqual([{ field: 'a1', operator: '=', value: 1 }]);
  });
});

describe('comparisons between fields (#1190)', () => {
  const f1 = { field: 'n.f1', valueSource: 'field' } as const;
  const x = { field: 'x', operator: '=', value: 1 };

  it('round-trips rules', () => {
    const rules = [
      ...(['=', '!=', '<', '<=', '>', '>=', 'contains', 'beginsWith', 'endsWith'] as const).map(
        operator => ({ ...f1, operator, value: 'm.f2' })
      ),
      ...(['in', 'notIn', 'between', 'notBetween'] as const).map(operator => ({
        ...f1,
        operator,
        value: ['f2', 'm.f3'],
      })),
    ];
    for (const parse of [parseCypher, parseGQL]) {
      for (const rule of rules) {
        for (const query of [
          { combinator: 'and', rules: [x, rule] },
          { combinator: 'and', rules: [{ combinator: 'and', not: true, rules: [x, rule] }] },
        ] as DefaultRuleGroupType[]) {
          expect(parse(formatQuery(query, 'cypher'))).toEqual(query);
        }
      }
    }
  });

  it('does not merge unrelated or mixed bounds', () => {
    expect(parseCypher('a <= b AND c <= d').rules).toHaveLength(2);
    expect(parseCypher('a < b AND b <= c').rules).toHaveLength(2);
    expect(parseCypher('1 <= b AND b <= c').rules).toEqual([
      { field: 'b', operator: '>=', value: 1 },
      { field: 'b', operator: '<=', value: 'c', valueSource: 'field' },
    ]);
    expect(parseCypher('a <= b AND b <= 1').rules).toEqual([
      { field: 'a', operator: '<=', value: 'b', valueSource: 'field' },
      { field: 'b', operator: '<=', value: 1 },
    ]);
  });

  it('does not treat numeric constants as fields', () => {
    expect(parseCypher('a = NaN AND b < Infinity').rules).toEqual([
      { field: 'a', operator: '=', value: 'NaN' },
      { field: 'b', operator: '<', value: 'Infinity' },
    ]);
  });

  it('imports field patterns', () => {
    const rule = { field: 'a', value: 'b', valueSource: 'field' };
    expect(parseCypher('a =~ b').rules).toEqual([{ ...rule, operator: 'contains' }]);
    expect(parseCypher('NOT a =~ b', { parseRegex: true }).rules).toEqual([
      { ...rule, operator: 'doesNotMatch' },
    ]);
  });

  it('ignores lists with both fields and values', () => {
    expect(parseCypher('x = 1 AND a IN [b, 2]').rules).toEqual([x]);
    for (const s of [
      'NOT a IN [b, 2]',
      'a IN [b, 2] OR a = 1',
      'NOT (a = 1 AND a IN [b, 2])',
      'a = 1 OR (a = 2 AND NOT (a IN [b, 2]))',
    ]) {
      expect(parseCypher(`x = 1 AND (${s})`).rules).toEqual([x]);
    }
  });

  it('validates fields', () => {
    const fields = ['a', 'b'].map(name => ({ name, label: name }));
    const cypher = 'a = b AND a = c AND a IN [b, c] AND c <= a AND a <= b AND a = 1';
    const value = { field: 'a', operator: '=', value: 1 };
    expect(parseCypher(cypher, { fields }).rules).toEqual([value]);
    expect(
      parseCypher(cypher, { fields, getValueSources: () => ['value', 'field'] }).rules
    ).toEqual([{ field: 'a', operator: '=', value: 'b', valueSource: 'field' }, value]);
  });
});
