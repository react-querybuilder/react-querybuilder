import type { RQBJsonLogic, RuleGroupTypeAny } from '../../types';
import { formatQuery } from '../formatQuery';
import { parseCEL } from '../parseCEL';
import { parseCypher } from '../parseCypher';
import { parseJSONata } from '../parseJSONata';
import { parseJsonLogic } from '../parseJsonLogic';
import { parseMongoDB } from '../parseMongoDB';
import { parseSPARQL } from '../parseSPARQL';
import { parseSpEL } from '../parseSpEL';
import { parseSQL } from '../parseSQL';

type Options = { independentCombinators?: boolean; fields?: { name: string; label: string }[] };
type Format = 'sql' | 'cel' | 'spel' | 'jsonata' | 'sparql' | 'cypher' | 'mongodb_query';

const parsers: Record<Format, (q: string, o?: Options) => RuleGroupTypeAny> = {
  sql: (q, o) => parseSQL(q, o as object),
  cel: (q, o) => parseCEL(q, o as object),
  spel: (q, o) => parseSpEL(q, o as object),
  jsonata: (q, o) => parseJSONata(q, o as object),
  sparql: (q, o) => parseSPARQL(q, o as object),
  cypher: (q, o) => parseCypher(q, o as object),
  mongodb_query: (q, o) => parseMongoDB(q, o as object),
};

const variable = (format: Format, name: string) => (format === 'sparql' ? `?${name}` : name);
const rule = (format: Format, name: string, value: number) => ({
  field: variable(format, name),
  operator: '=',
  value,
});
const empty = { combinator: 'and', rules: [] };
const and = (...rules: unknown[]) => ({ combinator: 'and', rules });
const orGroup = (...rules: unknown[]) => ({ combinator: 'or', rules });
const not = <T extends object>(group: T) => ({ ...group, not: true });
const notEmpty = not(and(empty));

const formats = Object.keys(parsers) as Format[];
const stringFormats = formats.filter(f => f !== 'mongodb_query');

const syntax = {
  sql: { one: '1 = 1', or: 'or', not: 'not ' },
  cel: { one: '1 == 1', or: '||', not: '!' },
  spel: { one: '1 == 1', or: 'or', not: '!' },
  jsonata: { one: '1 = 1', or: 'or', not: '$not' },
  sparql: { one: '1 = 1', or: '||', not: '!' },
  cypher: { one: '1 = 1', or: 'OR', not: 'NOT ' },
};

const exported = (format: Format, query: unknown) =>
  formatQuery(query as RuleGroupTypeAny, { format, parseNumbers: true });
const parseBack = (format: Format, query: unknown, options?: Options) =>
  parsers[format](exported(format, query), options);

// SPARQL and Cypher add a root group around other groups
const atRoot = (format: Format, group: object) =>
  format === 'sparql' || format === 'cypher' ? and(group) : group;

describe('match-all conditions (#1234)', () => {
  describe.each(formats)('%s', format => {
    const a = rule(format, 'a', 1);

    it('keeps an empty group within "or"', () => {
      const query = orGroup(a, empty);
      expect(parseBack(format, query)).toEqual(atRoot(format, query));
    });

    it('keeps an empty group within a negated group', () => {
      const query = not(orGroup(a, empty));
      const wrapped = not(and(orGroup(a, empty)));
      const expected = {
        sql: query,
        cel: wrapped,
        spel: wrapped,
        jsonata: wrapped,
        sparql: and(wrapped),
        cypher: and(wrapped),
        mongodb_query: query,
      }[format];
      expect(parseBack(format, query)).toEqual(expected);
    });

    it.each([
      ['single', notEmpty],
      ['double', not(and(notEmpty))],
      ['triple', not(and(not(and(notEmpty))))],
    ])('preserves %s negation when re-exported', (_, negation) => {
      for (const query of [orGroup(a, negation), and(a, negation), negation]) {
        const output = exported(format, query);
        const parsed = parsers[format](output);
        for (const target of ['sql', 'cel'] as const) {
          // Parsers may add wrapper groups, which only add parentheses
          const normalize = (q: unknown) => `${exported(target, q)}`.replaceAll(/[()]|\?/g, '');
          expect(normalize(parsed)).toBe(normalize(query));
        }
      }
    });
  });

  describe.each(stringFormats)('%s', format => {
    const { one, or: orOp, not: notOp } = syntax[format];
    const a = rule(format, 'a', 1);
    const aText = `${variable(format, 'a')} ${format === 'cel' || format === 'spel' ? '==' : '='} 1`;
    const input = `${aText} ${orOp} ${one}`;
    const expected = atRoot(format, orGroup(a, empty));

    it('imports a match-all as an empty group', () => {
      expect(parsers[format](input)).toEqual(expected);
      expect(parsers[format](`${aText} ${orOp} (${one})`)).toEqual(expected);
    });

    it('keeps empty groups when `fields` is provided', () => {
      const fields = [{ name: variable(format, 'a'), label: 'a' }];
      expect(parsers[format](input, { fields })).toEqual(expected);
    });

    it('imports a negated match-all as a negated group containing an empty group', () => {
      const wrapped = format === 'cypher' || format === 'sparql';
      expect(parsers[format](`${notOp}(${one})`)).toEqual(wrapped ? and(notEmpty) : notEmpty);
    });
  });

  it.each([
    [{ $or: [{ a: 1 }, { $not: {} }] }, orGroup({ field: 'a', operator: '=', value: 1 }, notEmpty)],
    [{ $not: { $expr: true } }, notEmpty],
    [{ $nor: [{}] }, notEmpty],
    [{ $not: { $not: {} } }, not(and(notEmpty))],
  ])('wraps negated match-all from MongoDB: %j', (input, expected) => {
    expect(parseMongoDB(input)).toEqual(expected);
  });

  it.each<Format>(['sql', 'cel', 'spel', 'jsonata'])(
    'handles independent combinators: %s',
    format => {
      const a = rule(format, 'a', 1);
      const independentCombinators = true;
      const query = { rules: [a, 'or', { rules: [] }, 'or', rule(format, 'b', 2)] };
      expect(parseBack(format, query, { independentCombinators })).toEqual(query);

      const negated = { rules: [a, 'or', { not: true, rules: [{ rules: [] }] }] };
      const result = parseBack(format, negated, { independentCombinators });
      expect(exported(format, result).replaceAll(/[()]/g, '')).toBe(
        exported(format, negated).replaceAll(/[()]/g, '')
      );
      expect(exported('sql', result)).toContain('NOT ((1 = 1))');
    }
  );

  it.each(['(1 = 1; false)', '(a = 1; false)', '(a = 1 and a = 2; false)', '(1 = 1)[false]'])(
    'jsonata: drops "or" groups w/ blocks whose result may differ from first expression: %s',
    input => {
      expect(parseJSONata(`${input} or a = 2`)).toEqual(and());
    }
  );

  it.each(['(false; true)', '(false)[true]', 'false[0]', '1[0] = 0', '1 = 0[0]'])(
    'jsonata: does not skip modified constants: %s',
    input => {
      expect(parseJSONata(`a = 2 or ${input}`)).toEqual(and());
    }
  );

  it.each([
    ['sql', 'a % 1 and b % 2 or c = 3'],
    ['sql', 'a % 1 xor b % 2 or c = 3'],
    ['cel', 'a % 1 == 0 && b % 2 == 0 || c == 3'],
    ['spel', 'f() and g() or c == 3'],
    ['jsonata', '$f() and $g() or c = 3'],
    ['jsonata', '(a = 1; false) and (b = 2)[false] or c = 3'],
  ] as const)('%s: drops "or" groups w/ unsupported "and" groups: %s', (format, input) => {
    expect(parsers[format](input)).toEqual(and());
  });

  it.each(['and', 'or'])('jsonLogic: drops "or" groups w/ unsupported "%s" groups', key => {
    const c = { '==': [{ var: 'c' }, 3] };
    const query = { or: [{ [key]: [{ '%': [{ var: 'a' }, 1] }] }, c] } as RQBJsonLogic;
    expect(parseJsonLogic(query)).toEqual(and());
    expect(parseJsonLogic({ or: [{ [key]: [] }, c] } as RQBJsonLogic).rules).toHaveLength(2);
  });

  it.each(['1e0', '1.0E+0', '10e-1', '0.1e1', '.01E+2', '100.00e-2'])(
    'sparql: treats %s as exactly one',
    one => {
      const a = rule('sparql', 'a', 2);
      expect(parseSPARQL(`${one} = 1 || ?a = 2`)).toEqual(and(orGroup(empty, a)));
    }
  );

  it.each([
    ['sql', '1.00000000000000001 = 1'],
    ['sparql', '1.00000000000000001 = 1'],
    ['sparql', 'true = true'],
    ['jsonata', '1[false] = 1'],
    ['sql', '1 = 0'],
    ['sql', "'1' = '1'"],
    ['sql', '1 <> 1'],
    ['sql', '(1, 1) = 1'],
    ['cel', '1 != 1'],
    ['cel', '2 == 2'],
    ['cel', '"1" == "1"'],
    ['spel', '1 != 1'],
    ['spel', "'1' == '1'"],
    ['jsonata', '1 != 1'],
    ['jsonata', '"1" = "1"'],
    ['sparql', '1 != 1'],
    ['sparql', '"1" = "1"'],
  ] as const)('%s: does not treat %s as match-all', (format, input) => {
    const { one } = syntax[format];
    const eq = format === 'cel' || format === 'spel' ? '==' : '=';
    // Unsupported conditions are only omitted individually from "and" groups
    const op = format === 'cel' || format === 'sparql' ? '&&' : 'and';
    const query = `${input} ${op} ${one} ${op} ${variable(format, 'a')} ${eq} 2`;
    const a = rule(format, 'a', 2);
    // Only the real match-all is imported
    expect(parsers[format](query)).toEqual(and(empty, a));
  });
});
