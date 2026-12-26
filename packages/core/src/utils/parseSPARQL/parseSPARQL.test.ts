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

  it('round-trips strings, IRIs, and prefixed names', () => {
    const value = ['001', '10:30', 'http://x/y', '<http://x/y>', 'ex:b', '?b', 'a:b) || (1 = 1'];
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [
        ...value.map(v => ({ field: '?a', operator: '=', value: v })),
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
