import type { DefaultRuleGroupType, DefaultRuleType, RuleGroupType } from '../../types';
import { formatQuery } from '../formatQuery';
import { parseSPARQL } from './parseSPARQL';

describe('parseSPARQL', () => {
  it('parses a full SPARQL query (extracts only FILTER conditions)', () => {
    const result = parseSPARQL(`
      SELECT ?person ?age
      WHERE {
        ?person foaf:age ?age .
        FILTER (?age > 30)
      }
    `);
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBeGreaterThanOrEqual(1);
    const filterRule = result.rules.find(
      r => 'operator' in r && r.operator === '>'
    ) as DefaultRuleType;
    expect(filterRule).toBeDefined();
    expect(filterRule.value).toBe(30);
  });

  it('parses a bare expression (auto-detect)', () => {
    const result = parseSPARQL('?age > 30 && ?name != "Alice"');
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(2);
  });

  it('parses comparison operators', () => {
    const ops: [string, string][] = [
      ['?x = 42', '='],
      ['?x != 42', '!='],
      ['?x < 42', '<'],
      ['?x > 42', '>'],
      ['?x <= 42', '<='],
      ['?x >= 42', '>='],
    ];

    for (const [expr, expectedOp] of ops) {
      const result = parseSPARQL(expr);
      expect(result.rules.length).toBe(1);
      expect((result.rules[0] as DefaultRuleType).operator).toBe(expectedOp);
    }
  });

  it('parses CONTAINS function', () => {
    const result = parseSPARQL('CONTAINS(?name, "Smith")');
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('contains');
    expect(rule.value).toBe('Smith');
  });

  it('parses STRSTARTS function', () => {
    const result = parseSPARQL('STRSTARTS(?name, "J")');
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('beginsWith');
    expect(rule.value).toBe('J');
  });

  it('parses STRENDS function', () => {
    const result = parseSPARQL('STRENDS(?name, "son")');
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('endsWith');
    expect(rule.value).toBe('son');
  });

  it('parses BOUND function (notNull)', () => {
    const result = parseSPARQL('BOUND(?x)');
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('notNull');
  });

  it('parses !BOUND function (null)', () => {
    const result = parseSPARQL('!BOUND(?x)');
    const rule = result.rules[0] as DefaultRuleType;
    expect(rule.operator).toBe('null');
  });

  it('parses && as AND', () => {
    const result = parseSPARQL('?age > 25 && ?name = "Alice"');
    expect(result.rules.length).toBe(2);
  });

  it('parses || as OR', () => {
    const result = parseSPARQL('?age > 25 || ?name = "Alice"');
    expect(result.rules.length).toBe(1);
    const group = result.rules[0];
    expect('combinator' in group && group.combinator).toBe('or');
  });

  it('keeps && groups within ||', () => {
    expect(parseSPARQL('?a = 1 || (?b = 2 && ?c = 3)')).toEqual({
      combinator: 'and',
      rules: [
        {
          combinator: 'or',
          rules: [
            { field: '?a', operator: '=', value: 1 },
            {
              combinator: 'and',
              rules: [
                { field: '?b', operator: '=', value: 2 },
                { field: '?c', operator: '=', value: 3 },
              ],
            },
          ],
        },
      ],
    });
  });

  it('parses IN and NOT IN', () => {
    const inRule = { field: '?a', operator: 'in', value: [1, 'x', '?b'] };
    const notInRule = { ...inRule, operator: 'notIn' };
    expect(parseSPARQL('?a IN (1, "x", ?b)').rules).toEqual([inRule]);
    expect(parseSPARQL('?a NOT IN (1, "x", ?b)').rules).toEqual([notInRule]);
    expect(parseSPARQL('!(?a IN (1, "x", ?b))').rules).toEqual([notInRule]);
    expect(parseSPARQL('!(?a NOT IN (1, "x", ?b))').rules).toEqual([inRule]);
    expect(parseSPARQL('?a IN ()').rules).toEqual([{ field: '?a', operator: 'in', value: [] }]);
  });

  it('ignores IN and NOT IN w/ operands that are not terms', () => {
    expect(parseSPARQL('?a IN (1 + 2)').rules).toEqual([]);
    expect(parseSPARQL('STRLEN(?a) NOT IN (1, 2)').rules).toEqual([]);
  });

  it('parses prefixed xsd:boolean literals', () => {
    for (const value of [true, false]) {
      const rule = { field: '?a', operator: '=', value };
      expect(parseSPARQL(`?a = "${value}"^^xsd:boolean`).rules).toEqual([rule]);
      expect(
        parseSPARQL(formatQuery({ rules: [rule], combinator: 'and' }, 'sparql')).rules
      ).toEqual([rule]);
    }
  });

  it('only treats xsd:boolean literals as booleans', () => {
    const valueOf = (literal: string) =>
      (parseSPARQL(`?a = ${literal}`).rules[0] as DefaultRuleType).value;
    expect(valueOf('"1"^^xsd:boolean')).toBe(true);
    expect(valueOf('"0"^^xsd:boolean')).toBe(false);
    expect(valueOf('"true"^^<http://www.w3.org/2001/XMLSchema#boolean>')).toBe(true);
    expect(valueOf('"enabled"^^<https://example.org/types#boolean>')).toBe('enabled');
  });

  it('only converts literals with numeric datatypes to numbers', () => {
    const valueOf = (literal: string) =>
      (parseSPARQL(`?a = ${literal}`).rules[0] as DefaultRuleType).value;
    expect(valueOf('"001"')).toBe('001');
    expect(valueOf('"1"@en')).toBe('1');
    expect(valueOf('"1"^^ex:custom')).toBe('1');
    expect(valueOf('"1"^^<https://example.org/types#integer>')).toBe('1');
    expect(valueOf('"1"^^xsd:string')).toBe('1');
    expect(valueOf('"x"^^xsd:integer')).toBe('x');
    expect(valueOf('""^^xsd:integer')).toBe('');
    expect(valueOf('"1"^^xsd:int')).toBe(1);
    expect(valueOf('"1.5"^^xsd:decimal')).toBe(1.5);
    expect(valueOf('-1')).toBe(-1);
    expect(valueOf('1e3')).toBe(1000);
    expect(parseSPARQL('?a IN ("001", 1)').rules).toEqual([
      { field: '?a', operator: 'in', value: ['001', 1] },
    ]);
    expect(parseSPARQL('CONTAINS(?a, "1")').rules).toEqual([
      { field: '?a', operator: 'contains', value: '1' },
    ]);
  });

  it('flips comparisons w/ a literal on the left', () => {
    const flips = { '=': '=', '!=': '!=', '<': '>', '>': '<', '<=': '>=', '>=': '<=' };
    for (const [op, operator] of Object.entries(flips)) {
      expect(parseSPARQL(`20 ${op} ?a`).rules).toEqual([{ field: '?a', operator, value: 20 }]);
    }
  });

  it('ignores conditions that cannot be represented', () => {
    for (const expr of [
      '1 IN (?a, ?b)',
      '1 = 2',
      'STRLEN(?a) = 1',
      '1 = STRLEN(?a)',
      '?a = 1 + 2',
      'CONTAINS("abc", ?a)',
      'CONTAINS(LCASE(?a), "x")',
      '!(1 IN (?a))',
      '1 IN (?a) || 2 IN (?b)',
    ]) {
      expect(parseSPARQL(expr).rules).toEqual([]);
    }
  });

  it('omits "or" groups and negations w/ unsupported conditions', () => {
    const a1 = { field: '?a', operator: '=', value: 1 };
    const c3 = { field: '?c', operator: '=', value: 3 };
    for (const expr of [
      '?a = 1 || STRLEN(?b) = 2',
      'STRLEN(?b) = 2 || ?a = 1',
      '?a = 1 || (?d = 4 && STRLEN(?b) = 2)',
      '!(?a = 1 || STRLEN(?b) = 2)',
      '!(?a = 1 && STRLEN(?b) = 2)',
      '!(STRLEN(?b) = 2 && ?a = 1)',
      '!(!(?a = 1 && STRLEN(?b) = 2))',
      '?a = 1 || EXISTS { ?a ?b ?c }',
      '?a = 1 || REGEX(?b, ?p)',
    ]) {
      expect(parseSPARQL(expr).rules).toEqual([]);
      expect(parseSPARQL(`(${expr}) && ?c = 3`).rules).toEqual([c3]);
    }
    // Top-level conjuncts are independent
    expect(parseSPARQL('?a = 1 && STRLEN(?b) = 2 && ?c = 3').rules).toEqual([a1, c3]);
  });

  it('skips boolean literals that have no effect', () => {
    const a1 = { field: '?a', operator: '=', value: 1 };
    const b2 = { field: '?b', operator: '=', value: 2 };
    const rulesOf = (expr: string) => parseSPARQL(expr).rules;
    for (const expr of [
      '?a = 1 || false',
      'false || ?a = 1',
      'false || false || ?a = 1',
      '?a = 1 || "0"^^xsd:boolean',
    ]) {
      expect(rulesOf(expr)).toEqual([{ combinator: 'or', rules: [a1] }]);
    }
    expect(rulesOf('?a = 1 || (true && ?b = 2)')).toEqual([{ combinator: 'or', rules: [a1, b2] }]);
    expect(rulesOf('!(?a = 1 && true)')).toEqual([{ ...a1, operator: '!=' }]);
    // These change the result, so they can't be skipped
    for (const expr of [
      '?a = 1 || true',
      '?a = 1 || (true && true)',
      '?a = 1 || (false && ?b = 2)',
      '?a = 1 || "false"',
      'false || false',
      '!(true && true)',
    ]) {
      expect(rulesOf(expr)).toEqual([]);
    }
  });

  it('omits UNIONs w/ unsupported conditions', () => {
    const union = (filter: string) =>
      parseSPARQL(
        `SELECT * WHERE { { ?s ?p ?a . FILTER(?a = 1) } UNION { ${filter} } FILTER(?c = 3) }`
      ).rules;
    const a1 = { field: '?a', operator: '=', value: 1 };
    const b2 = { field: '?b', operator: '=', value: 2 };
    const c3 = { field: '?c', operator: '=', value: 3 };
    expect(union('FILTER(?b = 2)')).toEqual([{ combinator: 'or', rules: [a1, b2] }, c3]);
    expect(union('FILTER(?b = 2) FILTER(STRLEN(?b) = 2)')).toEqual([c3]);
    expect(union('OPTIONAL { FILTER(STRLEN(?b) = 2) }')).toEqual([c3]);
    expect(union('{ FILTER(STRLEN(?b) = 2) } ?s ?p ?b')).toEqual([c3]);
    expect(union('FILTER(?b = 2) OPTIONAL { ?s ?p ?d . FILTER(?d = 4) }')).toEqual([c3]);
    // Unconditional branch
    expect(union('?s ?p ?b')).toEqual([c3]);
    // Nested UNION w/o conditions
    expect(union('FILTER(?b = 2) { ?s ?p ?d } UNION { ?s ?p ?e }')).toEqual([
      { combinator: 'or', rules: [a1, b2] },
      c3,
    ]);
  });

  it('omits OPTIONAL filters', () => {
    expect(
      parseSPARQL(
        'SELECT * WHERE { ?s ?p ?a OPTIONAL { ?s ?p ?b . FILTER(?b > 1) } FILTER(?a = 1) }'
      ).rules
    ).toEqual([{ field: '?a', operator: '=', value: 1 }]);
  });

  it('respects bigIntOnOverflow', () => {
    const valueOf = (literal: string, bigIntOnOverflow?: boolean) =>
      (parseSPARQL(`?a = ${literal}`, { bigIntOnOverflow }).rules[0] as DefaultRuleType).value;
    const big = '9007199254740993';
    expect(valueOf(big)).toBe(Number(big));
    expect(valueOf(big, true)).toBe(BigInt(big));
    expect(valueOf(`-${big}`, true)).toBe(-BigInt(big));
    expect(valueOf(`"${big}"^^xsd:integer`, true)).toBe(BigInt(big));
    expect(valueOf(`"${big}"^^xsd:double`, true)).toBe(Number(big));
    expect(valueOf(`${big}.5`, true)).toBe(Number(`${big}.5`));
    expect(valueOf('42', true)).toBe(42);
    expect(formatQuery(parseSPARQL(`?a = ${big}`, { bigIntOnOverflow: true }), 'sparql')).toBe(
      `?a = ${big}`
    );
  });

  it('round-trips strings, IRIs, and prefixed names', () => {
    const value = ['001', '10:30', 'http://x/y', '<http://x/y>', 'ex:b', '?b', 'a:b) || (1 = 1'];
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [
        ...value.map(v => ({
          field: '?a',
          operator: '=',
          value: v,
          ...(v === '?b' && { valueSource: 'field' as const }),
        })),
        { field: '?a', operator: 'in', value },
        { field: '<http://x/y>', operator: 'notIn', value },
      ],
    };
    expect(parseSPARQL(formatQuery(query, 'sparql'))).toEqual(query);
  });

  it('round-trips in/notIn and nested groups', () => {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [
        {
          combinator: 'or',
          rules: [
            { field: '?a', operator: 'in', value: [1, 2] },
            {
              combinator: 'and',
              rules: [
                { field: '?b', operator: 'notIn', value: ['x', 'y'] },
                { field: '?c', operator: '=', value: 'z' },
              ],
            },
          ],
        },
      ],
    };
    expect(parseSPARQL(formatQuery(query, 'sparql'))).toEqual(query);
  });

  it('skips triple patterns (BGPs) and returns only FILTERs', () => {
    const result = parseSPARQL(`
      SELECT ?person ?name
      WHERE {
        ?person rdf:type foaf:Person .
        ?person foaf:name ?name .
      }
    `);
    // BGPs should be skipped — no rules returned
    expect(result.rules.length).toBe(0);
  });

  it('handles empty query', () => {
    const result = parseSPARQL('');
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(0);
  });

  it('handles parse errors gracefully', () => {
    const result = parseSPARQL('NOT VALID SPARQL @@@');
    expect(result.combinator).toBe('and');
    expect(result.rules.length).toBe(0);
  });

  it('handles empty WHERE block', () => {
    const result = parseSPARQL('SELECT ?x WHERE { }');
    expect(result.rules.length).toBe(0);
  });

  describe('prefixed names', () => {
    const ageGt30 = [{ field: '?age', operator: '>', value: 30 }];

    it('handles undeclared empty prefix', () => {
      expect(parseSPARQL('SELECT ?p WHERE { ?p :age ?age . FILTER(?age > 30) }').rules).toEqual(
        ageGt30
      );
    });

    it('handles declared empty prefix', () => {
      expect(
        parseSPARQL('PREFIX : <http://x/> SELECT ?p WHERE { ?p :age ?age . FILTER(?age > 30) }')
          .rules
      ).toEqual(ageGt30);
    });

    it('preserves empty prefix in values', () => {
      expect(parseSPARQL('?x = :foo').rules).toEqual([
        { field: '?x', operator: '=', value: ':foo' },
      ]);
      expect(parseSPARQL('SELECT * WHERE { FILTER(?x = :foo) }').rules).toEqual([
        { field: '?x', operator: '=', value: ':foo' },
      ]);
    });

    it('preserves named prefix and full IRI in values', () => {
      expect(parseSPARQL('?x = ex:foo').rules).toEqual([
        { field: '?x', operator: '=', value: 'ex:foo' },
      ]);
      expect(parseSPARQL('?x = <http://x/foo>').rules).toEqual([
        { field: '?x', operator: '=', value: '<http://x/foo>' },
      ]);
    });

    it('does not treat blank nodes as prefixed names', () => {
      expect(parseSPARQL('SELECT * WHERE { ?s ?p _:b . FILTER(?age > 30) }').rules).toEqual(
        ageGt30
      );
    });

    it('handles prefixes containing hyphens and dots', () => {
      expect(
        parseSPARQL('SELECT * WHERE { ?s my-ns:a ?x . ?s a.b:c ?age . FILTER(?age > 30) }').rules
      ).toEqual(ageGt30);
    });

    it('handles undeclared prefixes w/ any valid prefix or local name', () => {
      for (const value of [
        'éx:b',
        'e·x:a',
        'ex:été',
        'ex:cafe\u0301',
        'ex:',
        ':',
        'ex:%20a',
        String.raw`ex:\/a`,
        'ex::a',
        '\u{10400}:a',
        'urn:a',
        'http:a',
      ]) {
        const query: RuleGroupType = {
          combinator: 'and',
          rules: [{ field: '?a', operator: '=', value }],
        };
        expect(formatQuery(query, 'sparql')).toBe(`?a = ${value}`);
        expect(parseSPARQL(formatQuery(query, 'sparql'))).toEqual(query);
      }
    });

    it('handles declared non-ASCII prefixes', () => {
      expect(
        parseSPARQL('PREFIX éx: <http://x/> SELECT * WHERE { ?s éx:b ?age . FILTER(?age > 30) }')
          .rules
      ).toEqual(ageGt30);
    });

    it('ignores colons in strings that resemble prefixed names', () => {
      const query: RuleGroupType = {
        combinator: 'and',
        rules: ['é: x', 'a : b', '10:30', 'http://x/y'].map(value => ({
          field: '?a',
          operator: '=',
          value,
        })),
      };
      expect(parseSPARQL(formatQuery(query, 'sparql'))).toEqual(query);
    });

    it('treats prefix names as case-sensitive', () => {
      // `ex` undeclared despite `EX` declaration → needs stub
      expect(
        parseSPARQL(
          'PREFIX EX: <http://x/> SELECT * WHERE { ?s EX:a ?t . ?s ex:b ?age . FILTER(?age > 30) }'
        ).rules
      ).toEqual(ageGt30);
      // lowercase `prefix` keyword still recognized as a declaration (no duplicate stub)
      expect(
        parseSPARQL('prefix ex: <http://x/> SELECT * WHERE { ?s ex:b ?age . FILTER(?age > 30) }')
          .rules
      ).toEqual(ageGt30);
    });

    it('ignores colons in IRIs and string literals', () => {
      expect(
        parseSPARQL('SELECT * WHERE { ?s <urn:a:b> ?t . FILTER(?t = "12:30" && ?age > 30) }').rules
      ).toEqual([{ field: '?t', operator: '=', value: '12:30' }, ...ageGt30]);
    });
  });
});

describe('regex', () => {
  it('round-trips w/ parseRegex', () => {
    const query: DefaultRuleGroupType = {
      combinator: 'and',
      rules: [
        { field: '?f', operator: 'matches', value: "a\\d'+", regexFlags: 'im' },
        { field: '?g', operator: 'doesNotMatch', value: 'x|y' },
      ],
    };
    expect(parseSPARQL(formatQuery(query, 'sparql'), { parseRegex: true })).toEqual(query);
  });

  it('ignores non-literal pattern/flags', () => {
    expect(parseSPARQL('REGEX(?f, ?p) && REGEX(?g, "x", ?fl)', { parseRegex: true }).rules).toEqual(
      []
    );
  });

  it('falls back to contains', () => {
    expect(parseSPARQL('REGEX(?f, "a.c", "x") && !REGEX(?g, "b")').rules).toEqual([
      { field: '?f', operator: 'contains', value: 'a.c' },
      { field: '?g', operator: 'doesNotContain', value: 'b' },
    ]);
  });
});

describe('comparisons between fields (#1190)', () => {
  const a = { field: '?a', valueSource: 'field' } as const;

  it('round-trips rules', () => {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [
        ...['=', '!=', '<', '<=', '>', '>=', 'contains', 'beginsWith', 'endsWith'].map(
          operator => ({ ...a, operator, value: '?b' })
        ),
        ...['doesNotContain', 'doesNotBeginWith', 'doesNotEndWith'].map(operator => ({
          ...a,
          operator,
          value: '?b',
        })),
        ...['in', 'notIn'].map(operator => ({ ...a, operator, value: ['?b', '?c'] })),
      ],
    };
    expect(parseSPARQL(formatQuery(query, 'sparql'))).toEqual(query);
  });

  it('imports "between" bounds', () => {
    const query = {
      combinator: 'and',
      rules: [{ ...a, operator: 'between', value: ['?b', '?c'] }],
    };
    expect(parseSPARQL(formatQuery(query, 'sparql')).rules).toEqual([
      { ...a, operator: '>=', value: '?b' },
      { ...a, operator: '<=', value: '?c' },
    ]);
  });

  it('does not treat IRIs or mixed lists as fields', () => {
    expect(parseSPARQL('?a = <http://x/y> && ?a = ex:b && ?a IN (?b, 1)').rules).toEqual([
      { field: '?a', operator: '=', value: '<http://x/y>' },
      { field: '?a', operator: '=', value: 'ex:b' },
      { field: '?a', operator: 'in', value: ['?b', 1] },
    ]);
  });

  it('validates fields', () => {
    const fields = ['?a', '?b'].map(name => ({ name, label: name }));
    const sparql = '?a = ?b && ?a = ?c && ?a IN (?b, ?c) && ?a IN (?c, 1) && ?a = 1';
    const value = { field: '?a', operator: '=', value: 1 };
    expect(parseSPARQL(sparql, { fields }).rules).toEqual([value]);
    expect(
      parseSPARQL(sparql, { fields, getValueSources: () => ['value', 'field'] }).rules
    ).toEqual([{ ...a, operator: '=', value: '?b' }, value]);
  });
});
