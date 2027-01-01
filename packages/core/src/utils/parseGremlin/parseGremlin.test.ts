import type { DefaultRuleType } from '../../types';
import { formatQuery } from '../formatQuery';
import { parseGremlin } from './parseGremlin';

describe('parseGremlin', () => {
  it('parses has() equality', () => {
    const result = parseGremlin("g.V().has('name', 'Alice')");
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(1);
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.field).toBe('name');
    expect(rule.operator).toBe('=');
    expect(rule.value).toBe('Alice');
  });

  it('parses predicate functions', () => {
    const predicates: [string, string, unknown][] = [
      ["has('age', gt(30))", '>', 30],
      ["has('age', lt(30))", '<', 30],
      ["has('age', gte(30))", '>=', 30],
      ["has('age', lte(30))", '<=', 30],
      ["has('age', neq(30))", '!=', 30],
    ];

    for (const [step, expectedOp, expectedValue] of predicates) {
      const result = parseGremlin(`g.V().${step}`);
      const rule = result.rules.find(r => 'field' in r && r.field === 'age') as DefaultRuleType;
      expect(rule).toBeDefined();
      expect(rule.operator).toBe(expectedOp);
      expect(rule.value).toBe(expectedValue);
    }
  });

  it('parses text predicates', () => {
    const ops: [string, string][] = [
      ['containing', 'contains'],
      ['notContaining', 'doesNotContain'],
      ['startingWith', 'beginsWith'],
      ['notStartingWith', 'doesNotBeginWith'],
      ['endingWith', 'endsWith'],
      ['notEndingWith', 'doesNotEndWith'],
    ];

    for (const [predicate, expectedOp] of ops) {
      const result = parseGremlin(`g.V().has('name', ${predicate}('test'))`);
      const rule = result.rules[0] as DefaultRuleType;
      expect(rule.operator).toBe(expectedOp);
      expect(rule.value).toBe('test');
    }
  });

  it('parses within (in)', () => {
    const result = parseGremlin("g.V().has('status', within('active', 'pending'))");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('in');
    expect(rule.value).toEqual(['active', 'pending']);
  });

  it('parses without (notIn)', () => {
    const result = parseGremlin("g.V().has('status', without('inactive'))");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('notIn');
    expect(rule.value).toEqual(['inactive']);
  });

  it('parses between', () => {
    const result = parseGremlin("g.V().has('age', between(25, 65))");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('between');
    expect(rule.value).toEqual([25, 65]);
  });

  it('parses outside (notBetween)', () => {
    const result = parseGremlin("g.V().has('age', outside(25, 65))");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('notBetween');
    expect(rule.value).toEqual([25, 65]);
  });

  it('parses predicates qualified with their class', () => {
    expect(
      parseGremlin(".has('a', P.gt(1)).has('b', P.within(1, 2)).has('c', TextP.containing('x'))")
        .rules
    ).toEqual([
      { field: 'a', operator: '>', value: 1 },
      { field: 'b', operator: 'in', value: [1, 2] },
      { field: 'c', operator: 'contains', value: 'x' },
    ]);
  });

  it('ignores values that are not literals', () => {
    for (const value of [
      'gt(1).and(lt(5))',
      'P.gt(1).or(P.lt(5))',
      'gt(foo(1))',
      'foo(1)',
      'P.not(within(1, 2))',
      "__.out('knows')",
      "'b', 1",
      '1 + 2',
      '[1, 2]',
      '1.2.3d',
      'P.gt(1 + limit)',
      'limit()',
      'NaN',
      'Double.NaN',
      'BigDecimal.ONE',
      'java.lang.Math.PI',
      'T.id',
      '__',
      'gt(Integer.MAX_VALUE)',
      'regex(limit)',
      'constructor(limit)',
      'between(limit, 1)',
      'within(1, limit)',
    ]) {
      expect(parseGremlin(`.has('a', ${value}).has('c', 3)`).rules).toEqual([
        { field: 'c', operator: '=', value: 3 },
      ]);
    }
    for (const value of ['P.gt(30)', '1 + 2', 'limit']) {
      expect(parseGremlin(`.has('a', '${value}')`).rules).toEqual([
        { field: 'a', operator: '=', value },
      ]);
    }
  });

  it('parses bare literals', () => {
    const literals: [string, unknown][] = [
      ['true', true],
      ['false', false],
      ['null', null],
      ['-1.5', -1.5],
      ['1e3', 1000],
      ['30L', 30],
      ['1.5d', 1.5],
      ['-2e3f', -2000],
    ];

    for (const [literal, value] of literals) {
      expect(parseGremlin(`.has('a', ${literal}).has('a', neq(${literal}))`).rules).toEqual([
        { field: 'a', operator: '=', value },
        { field: 'a', operator: '!=', value },
      ]);
    }
  });

  it('parses hasNot (null check)', () => {
    const result = parseGremlin("g.V().hasNot('email')");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('null');
    expect(rule.field).toBe('email');
  });

  it('parses has() with single arg (notNull/exists)', () => {
    const result = parseGremlin("g.V().has('email')");
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('notNull');
    expect(rule.field).toBe('email');
  });

  it('skips hasLabel steps (pattern)', () => {
    const result = parseGremlin("g.V().hasLabel('Person').has('age', gt(30))");
    // hasLabel should be skipped, only has() returned
    expect(result.rules.length).toBe(1);
    expect((result.rules[0] as DefaultRuleType).field).toBe('age');
  });

  it('skips out/in/both traversal steps', () => {
    const result = parseGremlin("g.V().hasLabel('Person').out('knows').has('name', 'Alice')");
    expect(result.rules.length).toBe(1);
    expect((result.rules[0] as DefaultRuleType).field).toBe('name');
  });

  it('skips as() steps', () => {
    const result = parseGremlin("g.V().hasLabel('Person').as('a').has('age', gt(30))");
    expect(result.rules.length).toBe(1);
    expect((result.rules[0] as DefaultRuleType).field).toBe('age');
  });

  it('parses bare .has() chain', () => {
    const result = parseGremlin(".has('age', gt(30)).has('name', 'Alice')");
    expect(result.rules.length).toBe(2);
  });

  it('handles empty traversal', () => {
    const result = parseGremlin('g.V()');
    expect(result.rules.length).toBe(0);
  });

  it('handles empty string', () => {
    const result = parseGremlin('');
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(0);
  });

  it('parses multiple has() steps as AND', () => {
    const result = parseGremlin("g.V().has('age', gt(30)).has('name', 'Alice')");
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(2);
  });
});

describe('regex', () => {
  it('parses regex/notRegex w/ parseRegex', () => {
    expect(
      parseGremlin(".has('f', regex('(?im)a\\\\d\\'+')).has('g', TextP.notRegex('x|y'))", {
        parseRegex: true,
      }).rules
    ).toEqual([
      { field: 'f', operator: 'matches', value: "a\\d'+", regexFlags: 'im' },
      { field: 'g', operator: 'doesNotMatch', value: 'x|y' },
    ]);
  });

  it('falls back to contains', () => {
    expect(parseGremlin(".has('f', regex('(?i)a')).has('g', notRegex('b'))").rules).toEqual([
      { field: 'f', operator: 'contains', value: '(?i)a' },
      { field: 'g', operator: 'doesNotContain', value: 'b' },
    ]);
  });
});

describe('quote/escape-aware parsing (#1135)', () => {
  const tricky = ['a,b', 'a)', '(c', "it's", String.raw`back\slash`, 'x.y'];

  it('round-trips values w/ special chars', () => {
    for (const operator of ['in', 'notIn', 'between']) {
      const value = operator === 'between' ? tricky.slice(0, 2) : tricky;
      const query = { combinator: 'and', rules: [{ field: 's', operator, value }] };
      expect(parseGremlin(formatQuery(query, 'gremlin'))).toEqual(query);
    }
    for (const value of tricky) {
      const query = { combinator: 'and', rules: [{ field: 's', operator: '=', value }] };
      expect(parseGremlin(formatQuery(query, 'gremlin'))).toEqual(query);
    }
  });

  it('handles escaped props and double-quoted args', () => {
    expect(parseGremlin(String.raw`.has('it\'s').hasNot('a\'b').has("x", "y")`)).toEqual({
      combinator: 'and',
      rules: [
        { field: "it's", operator: 'notNull', value: null },
        { field: "a'b", operator: 'null', value: null },
      ],
    });
    expect(parseGremlin(`.has('s', within("a,b", 'c'))`).rules).toEqual([
      { field: 's', operator: 'in', value: ['a,b', 'c'] },
    ]);
  });
});

describe('compound steps', () => {
  const a = { field: 'a', operator: '=', value: 1 };
  const b = { field: 'b', operator: '=', value: 2 };
  const c = { field: 'c', operator: '=', value: 3 };

  it('parses and(), or(), and not()', () => {
    expect(parseGremlin("g.V().or(__.has('a', 1), __.has('b', 2))")).toEqual({
      combinator: 'or',
      rules: [a, b],
    });
    expect(parseGremlin(".has('a', 1).or(__.has('b', 2), __.has('c', 3))")).toEqual({
      combinator: 'and',
      rules: [a, { combinator: 'or', rules: [b, c] }],
    });
    expect(parseGremlin(".and(__.has('a', 1), __.or(__.has('b', 2), __.has('c', 3)))")).toEqual({
      combinator: 'and',
      rules: [a, { combinator: 'or', rules: [b, c] }],
    });
    expect(parseGremlin(".not(__.has('a', 1))")).toEqual({
      combinator: 'and',
      not: true,
      rules: [a],
    });
    expect(parseGremlin(".not(__.not(__.has('a', 1)))")).toEqual({
      combinator: 'and',
      not: true,
      rules: [{ combinator: 'and', not: true, rules: [a] }],
    });
  });

  it('groups chained steps within an argument', () => {
    expect(parseGremlin(".or(has('a', 1).has('b', 2), has('c', 3))")).toEqual({
      combinator: 'or',
      rules: [{ combinator: 'and', rules: [a, b] }, c],
    });
  });

  it('ignores arguments without filters', () => {
    expect(parseGremlin(".has('a', 1).or(__.out('knows')).not()")).toEqual({
      combinator: 'and',
      rules: [a],
    });
  });

  it('ignores or() and not() steps that are only partially supported', () => {
    for (const step of [
      "or(__.has('a', 1), __.out('knows'))",
      "or(__.has('a', 1), __.out('knows').has('b', 2))",
      "or(__.has('a', 1), __.hasLabel('Person').has('b', 2))",
      "or(__.has('a', 1), __.and(__.has('b', 2), __.out('knows')))",
      "or(__.has('a', 1), __.has('b', 2).or().has('b', 3))",
      "or(__.has('a', 1), __)",
      "not(__.hasLabel('Person').has('a', 1))",
      "not(__.has('a', 1).as('x'))",
      "not(__.has('a', 1).dedup())",
      "not(__.has('a', 1).has('b', unknown(2)))",
      "or(__.has('a', 1), __.has('b', gt(1).and(lt(5))))",
      "or(__.has('a', 1), __.has('b', 1 + 2))",
      "not(__.has('a', P.gt(1 + limit)))",
      "or(__.has('a', 1), __.identity().has('b', 2))",
      "not(__.has('a', 1).or().has('b', 2))",
      "not(__.has('a', 1).and().has('b', 2))",
      "not(__.and(__.has('a', 1), __.out('knows')))",
    ]) {
      expect(parseGremlin(`.has('c', 3).${step}`)).toEqual({ combinator: 'and', rules: [c] });
    }
  });

  it('imports negated empty groups (#1256)', () => {
    const none = { combinator: 'and', not: true, rules: [] };
    const fields = [{ name: 'a', label: 'a' }];
    for (const query of [
      none,
      { combinator: 'or', rules: [a, none] },
      { combinator: 'and', rules: [a, none] },
    ]) {
      const gremlin = formatQuery(query, { format: 'gremlin', parseNumbers: true });
      expect(parseGremlin(gremlin)).toEqual(query);
      expect(parseGremlin(gremlin, { fields })).toEqual(query);
    }
  });

  it('ignores and(), or(), and not() steps with missing or extra arguments (#1200)', () => {
    for (const step of [
      "not(__.has('a', 1), __.has('b', 2))",
      "not(__.has('a', 1), )",
      "not(, __.has('a', 1))",
      'not()',
      'not( )',
      'not(,)',
      ...['and', 'or'].flatMap(name => [
        `${name}(__.has('a', 1), )`,
        `${name}(, __.has('a', 1))`,
        `${name}(__.has('a', 1), , __.has('b', 2))`,
        `${name}()`,
        `${name}(\n)`,
        `${name}(,)`,
      ]),
    ]) {
      const expected = { combinator: 'and', rules: [c] };
      expect(parseGremlin(`.has('c', 3).${step}`)).toEqual(expected);
      expect(parseGremlin(`.has('c', 3).or(__.has('a', 1), __.${step})`)).toEqual(expected);
      expect(parseGremlin(`.has('c', 3).not(__.${step})`)).toEqual(expected);
      expect(parseGremlin(`.has('c', 3).not(__.and(__.has('a', 1), __.${step}))`)).toEqual(
        expected
      );
      expect(parseGremlin(`.and(__.has('c', 3), __.${step})`)).toEqual({
        combinator: 'and',
        rules: [c],
      });
    }
    expect(parseGremlin(".or(__.has('a', ','), __.has('b', 2))").rules).toHaveLength(2);
  });

  it('keeps the supported parts of and()', () => {
    for (const step of [
      "and(__.has('a', 1), __.has('b', 2), __.out('knows'))",
      "and(__.has('a', 1), __.hasLabel('Person').has('b', 2))",
      "and(__.has('a', 1), __.has('b', 2).out('knows').has('c', 3))",
      "and(__.has('a', 1), __.identity().has('b', 2))",
      "and(__.has('a', 1), __.has('b', 2), __.or(__.has('c', 3), __.out('knows')))",
      "and(__.has('a', 1), __.has('b', 2), __.has('c', 3).or().has('c', 4))",
      "and(__.has('a', 1), __.has('b', 2), __.has('c', 3).dedup().or().has('c', 4))",
      "and(__.has('a', 1), __.has('b', 2), __.has('c', 3).out('knows').or().has('c', 4))",
      "and(__.has('a', 1), __.has('b', 2).dedup().has('c', 3))",
    ]) {
      expect(parseGremlin(`.${step}`)).toEqual({ combinator: 'and', rules: [a, b] });
    }
  });

  it('resets the root group if all rules are filtered out', () => {
    const fields = [{ name: 'z', label: 'z' }];
    for (const query of [".not(__.has('a', 1))", ".or(__.has('a', 1), __.has('b', 2))"]) {
      expect(parseGremlin(query, { fields })).toEqual({ combinator: 'and', rules: [] });
    }
  });

  it('applies the fields option to nested rules', () => {
    expect(
      parseGremlin(".has('a', 1).or(__.has('b', 2), __.has('c', 3))", {
        fields: [
          { name: 'a', label: 'a' },
          { name: 'b', label: 'b' },
        ],
      })
    ).toEqual({ combinator: 'and', rules: [a] });
  });

  it('round-trips nested groups', () => {
    for (const query of [
      { combinator: 'or', rules: [a, b] },
      { combinator: 'or', not: true, rules: [a, { combinator: 'and', rules: [b, c] }] },
      { combinator: 'and', rules: [a, { combinator: 'or', not: true, rules: [b, c] }] },
    ]) {
      expect(parseGremlin(formatQuery(query, 'gremlin'))).toEqual(query);
    }
  });
});

describe('escape sequences', () => {
  const value = (literal: string) =>
    (parseGremlin(`.has('f', ${literal})`).rules[0] as DefaultRuleType)?.value;

  it('decodes escape sequences', () => {
    expect(value(String.raw`'a\nb\rc\td\be\ff'`)).toBe('a\nb\rc\td\be\ff');
    expect(value(String.raw`"a\nb"`)).toBe('a\nb');
    expect(value(String.raw`'\u00e9\uD83D\uDE00'`)).toBe('é😀');
    expect(value(String.raw`'a\\nb'`)).toBe(String.raw`a\nb`);
    expect(value(String.raw`'a\\\nb'`)).toBe('a\\\nb');
    expect(value(String.raw`'\'\"\\'`)).toBe(`'"\\`);
  });

  it('drops the backslash from unknown escape sequences', () => {
    expect(value(String.raw`'a\qb\u12'`)).toBe('aqbu12');
  });

  it('decodes escape sequences in property names and patterns', () => {
    const steps = String.raw`.has('a\nb').hasNot('c\nd').has('e\nf', regex('g\nh\\d'))`;
    expect(parseGremlin(steps, { parseRegex: true }).rules).toEqual([
      { field: 'a\nb', operator: 'notNull', value: null },
      { field: 'c\nd', operator: 'null', value: null },
      { field: 'e\nf', operator: 'matches', value: 'g\nh\\d' },
    ]);
  });

  it('accepts raw line terminators', () => {
    for (const c of ['\n', '\r', '\r\n', '\u2028', '\u2029', '\\\\\n']) {
      const expected = `a${c.replace('\\\\', '\\')}b`;
      expect(value(`'a${c}b'`)).toBe(expected);
      expect(value(`neq('a${c}b')`)).toBe(expected);
      expect(value(`regex('a${c}b')`)).toBe(expected);
    }
  });

  it('ignores steps with blank arguments', () => {
    for (const s of [' ', '\n', 'gt( )', 'gt(\n)', 'within(\n)']) {
      expect(parseGremlin(`.has('a',${s})`).rules).toEqual([]);
    }
  });

  it('ignores predicates with missing or extra arguments', () => {
    for (const s of [
      'between(1, )',
      'between(, 2)',
      'between(1)',
      'between(1, 2, 3)',
      'outside(1, )',
      'outside(1)',
      'within(1, , 2)',
      'within(1, 2,)',
      'gt(1, )',
      'gt(1, 2)',
      'gte(1, 2)',
      'lt(1, 2)',
      'lte(1, 2)',
      'P.neq(1, 2)',
      "containing('a', 'b')",
      "notContaining('a', 'b')",
      "startingWith('a', 'b')",
      "notStartingWith('a', 'b')",
      "endingWith('a', 'b')",
      "TextP.notEndingWith('a', 'b')",
    ]) {
      expect(parseGremlin(`.has('a', ${s}).has('c', 3)`).rules).toEqual([
        { field: 'c', operator: '=', value: 3 },
      ]);
      for (const step of [`or(__.has('b', 2), __.has('a', ${s}))`, `not(__.has('a', ${s}))`]) {
        expect(parseGremlin(`.${step}.has('c', 3)`).rules).toEqual([
          { field: 'c', operator: '=', value: 3 },
        ]);
      }
    }
  });

  it('removes line continuations', () => {
    expect(value("'a\\\nb\\\r\nc\\\rd'")).toBe('abcd');
  });

  it('parses unclosed steps in linear time', () => {
    const start = performance.now();
    parseGremlin(`.has('a',${'\n'.repeat(100_000)}x`);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('comparisons between fields (#1190)', () => {
  const f1 = { field: 'f1', valueSource: 'field' } as const;

  it('round-trips rules', () => {
    const query = {
      combinator: 'or',
      rules: [
        ...[
          '=',
          '!=',
          '<',
          '<=',
          '>',
          '>=',
          'contains',
          'beginsWith',
          'endsWith',
          'doesNotContain',
          'doesNotBeginWith',
          'doesNotEndWith',
        ].map(operator => ({ ...f1, operator, value: 'f2' })),
        { ...f1, operator: '=', value: 'n.f2' },
        ...['in', 'notIn', 'between', 'notBetween'].map(operator => ({
          ...f1,
          operator,
          value: ['f2', 'f3'],
        })),
      ],
    };
    expect(parseGremlin(formatQuery(query, 'gremlin'))).toEqual(query);
  });

  it('keeps literals as values', () => {
    expect(
      parseGremlin(".has('a', true).has('a', null).has('a', 'f2').has('a', Infinity)").rules
    ).toEqual([true, null, 'f2', Infinity].map(value => ({ field: 'a', operator: '=', value })));
  });

  it('validates fields', () => {
    const fields = ['f1', 'f2'].map(name => ({ name, label: name }));
    const gremlin = ".has('f1', f2).has('f1', f3).has('f1', within(f2, f3)).has('f1', 1)";
    const value = { field: 'f1', operator: '=', value: 1 };
    expect(parseGremlin(gremlin, { fields }).rules).toEqual([value]);
    expect(
      parseGremlin(gremlin, { fields, getValueSources: () => ['value', 'field'] }).rules
    ).toEqual([{ ...f1, operator: '=', value: 'f2' }, value]);
  });
});
