import type {
  DefaultRuleGroupTypeAny,
  DefaultRuleType,
  RQBJsonLogic,
  ValueSources,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import { formatQuery } from '../formatQuery';
import { parseCEL } from '../parseCEL';
import { parseCypher, parseGQL } from '../parseCypher';
import { parseGremlin } from '../parseGremlin';
import { parseJSONata } from '../parseJSONata';
import { parseJsonLogic } from '../parseJsonLogic';
import { parseMongoDB } from '../parseMongoDB';
import { parseSPARQL } from '../parseSPARQL';
import { parseSpEL } from '../parseSpEL';
import { parseSQL } from '../parseSQL';

/** `z` stands for a condition that can't be imported */
type Tree = 'a' | 'b' | 'c' | 'z' | ['and' | 'or', ...Tree[]] | ['not', Tree];
type Options = Pick<ParserCommonOptions, 'fields' | 'independentCombinators'>;

interface Format {
  parse: (q: never, o?: never) => DefaultRuleGroupTypeAny;
  leaf: (field: string) => unknown;
  unsupported: unknown;
  group: (op: 'and' | 'or' | 'not', args: never[]) => unknown;
  root?: (q: never) => unknown;
  fieldPrefix?: string;
}

const infix =
  (and: string, or: string, not: string): Format['group'] =>
  (op, args) =>
    op === 'not' ? `${not}(${args[0]})` : `(${args.join(op === 'and' ? and : or)})`;

const cypher: Omit<Format, 'parse'> = {
  leaf: f => `${f} = 1`,
  unsupported: 'b IN [c, 1]',
  group: infix(' AND ', ' OR ', 'NOT '),
};

const formats: Record<string, Format> = {
  parseSQL: {
    parse: parseSQL,
    leaf: f => `${f} = 1`,
    unsupported: 'b = c + 1',
    group: infix(' and ', ' or ', 'not '),
  },
  parseCEL: {
    parse: parseCEL,
    leaf: f => `${f} == 1`,
    unsupported: 'b == c + 1',
    group: infix(' && ', ' || ', '!'),
  },
  parseSpEL: {
    parse: parseSpEL,
    leaf: f => `${f} == 1`,
    unsupported: 'b == c + 1',
    group: infix(' and ', ' or ', '!'),
  },
  parseJSONata: {
    parse: parseJSONata,
    leaf: f => `${f} = 1`,
    unsupported: 'b = c + 1',
    group: infix(' and ', ' or ', '$not'),
  },
  parseJsonLogic: {
    parse: parseJsonLogic,
    leaf: f => ({ '==': [{ var: f }, 1] }),
    unsupported: { '==': [{ var: 'b' }, { '+': [{ var: 'c' }, 1] }] },
    group: (op, args) => (op === 'not' ? { '!': args[0] } : { [op]: args }),
  },
  parseMongoDB: {
    parse: parseMongoDB,
    leaf: f => ({ [f]: 1 }),
    unsupported: { b: { $size: 1 } },
    group: (op, args) => ({ [`$${op}`]: op === 'not' ? args[0] : args }),
  },
  parseCypher: { ...cypher, parse: parseCypher },
  parseGQL: { ...cypher, parse: parseGQL },
  parseSPARQL: {
    parse: parseSPARQL,
    leaf: f => `?${f} = 1`,
    unsupported: 'STRLEN(?b) = 1',
    group: infix(' && ', ' || ', '!'),
    fieldPrefix: '?',
  },
  parseGremlin: {
    parse: parseGremlin,
    leaf: f => `__.has('${f}', 1)`,
    unsupported: "__.has('b', gt(0).and(lt(2)))",
    group: (op, args) => `__.${op}(${args.join(', ')})`,
    root: q => `g.V().${(q as string).slice(3)}`,
  },
};

const render = (format: Format, tree: Tree, z: unknown): unknown =>
  tree === 'z'
    ? z
    : typeof tree === 'string'
      ? format.leaf(tree)
      : format.group(tree[0], tree.slice(1).map(t => render(format, t as Tree, z)) as never[]);

/** Summarizes a query, disregarding groups that only add parentheses */
const summarize = (r: DefaultRuleType | DefaultRuleGroupTypeAny | string): string => {
  if (typeof r === 'string') return r;
  if (!('rules' in r)) {
    const field = r.field.replace('?', '');
    return r.operator === '!=' ? `not(${field})` : field;
  }
  const rules = (r.rules as (DefaultRuleType | DefaultRuleGroupTypeAny | string)[]).filter(
    m => typeof m !== 'string'
  );
  const combinator = 'combinator' in r ? r.combinator : (r.rules[1] ?? 'and');
  const members = rules.map(m => summarize(m)).join(' ');
  const summary = rules.length === 1 ? members : `${combinator}(${members})`;
  return r.not ? `not(${summary})` : summary;
};

const nothing = 'and()';

const cases: [Tree, string][] = [
  // Nothing omitted
  [['or', 'a', 'b'], 'or(a b)'],
  [['not', ['and', 'a', 'b']], 'not(and(a b))'],
  [['not', ['not', ['or', 'a', 'b']]], 'not(not(or(a b)))'],
  [['or', 'a', ['not', ['and', 'b', 'c']]], 'or(a not(and(b c)))'],
  // Part of "and"
  [['and', 'a', 'z'], 'a'],
  [['and', ['or', 'a', 'b'], 'z'], 'or(a b)'],
  [['and', 'z', 'z'], nothing],
  // Part of "or"
  [['or', 'a', 'z'], nothing],
  [['or', 'z', 'a', 'b'], nothing],
  [['and', 'a', ['or', 'b', 'z']], 'a'],
  // Part of a negation
  [['not', 'z'], nothing],
  [['not', ['and', 'a', 'z']], nothing],
  [['not', ['or', 'a', 'z']], nothing],
  [['and', 'a', ['not', ['and', 'b', 'z']]], 'a'],
  // Deeper
  [['or', 'a', ['and', 'b', 'z']], nothing],
  [['or', 'a', ['and', 'z', 'z']], nothing],
  [['and', 'c', ['or', 'a', ['not', ['and', 'b', 'z']]]], 'c'],
  [['and', 'c', ['not', ['or', 'a', ['and', 'b', 'z']]]], 'c'],
  [['not', ['not', ['and', 'a', 'z']]], nothing],
  [['and', 'c', ['not', ['not', ['or', 'a', 'z']]]], 'c'],
  // Siblings of omitted groups are unaffected
  [
    [
      'and',
      ['or', 'a', 'z'],
      ['not', ['and', 'b', 'z']],
      ['or', 'b', 'c'],
      ['not', ['and', 'a', 'b']],
    ],
    'and(or(b c) not(and(a b)))',
  ],
];

describe.each(Object.entries(formats))('%s: partially supported groups (#1236)', (name, format) => {
  const { parse, root = q => q, fieldPrefix = '' } = format;
  const fields = ['a', 'b', 'c'].map(f => ({ name: `${fieldPrefix}${f}`, label: f }));
  const run = (tree: Tree, z: unknown, options: Options) =>
    summarize(parse(root(render(format, tree, z) as never) as never, options as never));
  const omissions: [string, unknown, Options][] = [
    ['unsupported condition', format.unsupported, {}],
    ['invalid field', format.leaf('z'), { fields }],
  ];

  describe.each(omissions)('%s', (_, z, options) => {
    it.each(cases)('%j => %s', (tree, expected) => {
      expect(run(tree, z, options)).toBe(expected);
    });

    // The other parsers don't support this option
    if (/SQL|CEL|SpEL|JSONata|JsonLogic|MongoDB/.test(name)) {
      it.each(cases)('independent combinators: %j', (tree, expected) => {
        // These two convert the final query; the others drop any incomplete sequence, even "and"
        const isConverted = name === 'parseJsonLogic' || name === 'parseMongoDB';
        expect(run(tree, z, { ...options, independentCombinators: true })).toBe(
          isConverted || !JSON.stringify(tree).includes('z') ? expected : nothing
        );
      });
    }
  });
});

const empty = { combinator: 'and', rules: [] };
const rule = (field: string, value: unknown = 1, operator = '=') => ({ field, operator, value });
const and = (...rules: unknown[]) => ({ combinator: 'and', rules });
const fields = ['a', 'b'].map(name => ({ name, label: name }));

describe('format-specific groups (#1236)', () => {
  it('SQL: drops incomplete "xor" groups', () => {
    expect(parseSQL('a = 1 xor z = 1', { fields })).toEqual(empty);
    expect(parseSQL('a = 1 xor b = 1 and z = 1', { fields })).toEqual(empty);
    expect(parseSQL('a = 1 or b = 1 xor a = 2 and z = 1', { fields })).toEqual(empty);
    expect(parseSQL('a = 1 xor b = 1', { fields })).toEqual({
      combinator: 'xor',
      rules: [rule('a'), rule('b')],
    });
  });

  it('CEL: drops incomplete negated subqueries', () => {
    const f = [...fields, { name: 'list', label: 'list' }];
    const sub = rule('list');
    const match = { ...sub, match: { mode: 'some' }, value: and(rule('a')) };
    const cel = 'list.exists(i, i.a == 1 && i.z == f(""))';
    expect(parseCEL(cel, { fields: f })).toEqual(and(match));
    expect(parseCEL(`!!${cel}`, { fields: f })).toEqual(and(match));
    expect(parseCEL(`!${cel}`, { fields: f })).toEqual(empty);
    expect(parseCEL(`b == 1 || ${cel}`, { fields: f })).toEqual(empty);
  });

  it('CEL: only an odd number of negations is a negation', () => {
    expect(parseCEL('!!(a == 1 && z == 1)', { fields }).rules).toEqual([and(rule('a'))]);
    expect(parseCEL('!!!(a == 1 && z == 1)', { fields })).toEqual(empty);
  });

  it('CEL: drops groups with conditions rejected by `customExpressionHandler`', () => {
    const customExpressionHandler = () => null;
    expect(parseCEL('a == 1 || b.isBirthday(1)', { customExpressionHandler })).toEqual(empty);
    expect(parseCEL('a == 1 && b.isBirthday(1)', { customExpressionHandler })).toEqual(
      and(rule('a'))
    );
  });

  describe('constants', () => {
    const constants: [string, (q: string) => DefaultRuleGroupTypeAny, string[], string, string][] =
      [
        ['SQL', parseSQL, ['false', '(FALSE)', '1 = 0', '1 <> 1', 'not true'], ' or ', ' and '],
        ['CEL', parseCEL, ['false', '(false)', '1 == 0', '1 != 1', '!true'], ' || ', ' && '],
        ['SpEL', parseSpEL, ['false', '(false)', '1 == 0', '1 != 1', '!true'], ' or ', ' and '],
        [
          'JSONata',
          parseJSONata,
          ['false', '(false)', '1 = 0', '1 != 1', '$not(true)'],
          ' or ',
          ' and ',
        ],
      ];

    it.each(constants)(
      '%s: skips those that do not affect the group',
      (_, parse, falses, or, conj) => {
        const [a, b] = ['CEL', 'SpEL'].includes(_) ? ['a == 1', 'b == 1'] : ['a = 1', 'b = 1'];
        const not = falses.at(-1)!.replace(/\(?true\)?$/, '');
        const either = { combinator: 'or', rules: [rule('a'), rule('b')] };
        for (const f of falses) {
          const t = `${not}(${f})`;
          expect(parse([a, f].join(or))).toEqual({ combinator: 'or', rules: [rule('a')] });
          expect(parse([a, f, b].join(or))).toEqual(either);
          // Within "and", which is within "or"
          expect(parse(`${a}${or}${b}${conj}${t}`)).toEqual({
            combinator: 'or',
            rules: [rule('a'), and(rule('b'))],
          });
          // These do affect the group
          expect(parse([a, t].join(or))).toEqual(empty);
          expect(parse(`${a}${or}${b}${conj}${f}`)).toEqual(empty);
          // Groups of constants
          for (const group of [`(${f}${or}${f})`, `(${f}${conj}${t})`, `${f}${conj}${f}`]) {
            expect(parse([a, group].join(or))).toEqual({ combinator: 'or', rules: [rule('a')] });
          }
          expect(parse(`${a}${or}${b}${conj}(${t}${conj}${t})`)).toEqual({
            combinator: 'or',
            rules: [rule('a'), and(rule('b'))],
          });
          expect(parse([a, `(${f}${or}${t})`].join(or))).toEqual(empty);
        }
        // Not a constant
        expect(parse([a, '(1 < 0)'].join(or))).toEqual(empty);
      }
    );

    it('compares large integers and decimals exactly', () => {
      const [n, m] = ['9007199254740992', '9007199254740993'];
      const or = { combinator: 'or', rules: [rule('a')] };
      for (const f of [
        `${n} = ${m}`,
        `not (${n} <> ${m})`,
        '0.1 = 0.10000000000000000001',
        '0x20000000000000 = 0x20000000000001',
        '10 = 1.5',
      ]) {
        expect(parseSQL(`a = 1 or ${f}`)).toEqual(or);
        expect(parseSQL(`a = 1 or ${f}`, { bigIntOnOverflow: true })).toEqual(or);
      }
      for (const t of [`${n} = ${n}`, '0.50 = 0.5', '0 = 0.0', '-1.0 = -1']) {
        expect(parseSQL(`a = 1 and ${t}`).rules).toEqual([rule('a')]);
      }
      const bigIntOnOverflow = true;
      expect(parseCEL(`a == 1 || ${n} == ${m}`, { bigIntOnOverflow })).toEqual(or);
      expect(parseSpEL(`a == 1 or ${n} == ${m}`, { bigIntOnOverflow })).toEqual(or);
      // `bigint` vs. `number`
      expect(parseCEL('a == 1 || 10000000000000000 != 1e16', { bigIntOnOverflow })).toEqual(or);
      expect(parseSpEL('a == 1 or 10000000000000000L != 1e16', { bigIntOnOverflow })).toEqual(or);
      expect(parseCEL('a == 1 || 1e20 != 1e20')).toEqual(or);
      expect(parseSQL('a = 1 and 0x1 = 1').rules).toEqual([rule('a')]);
      expect(parseSQL('a = 1 or 0x1 = 1')).toEqual(empty);
      // JSONata: negated, parenthesized
      for (const f of [`-(${m}) = -${n}`, `-((-${m})) = ${n}`, `- -(${m}) = ${n}`]) {
        expect(parseJSONata(`a = 1 or ${f}`, { bigIntOnOverflow })).toEqual(or);
      }
      expect(parseJSONata(`a = 1 or -(${m}) != -${n}`, { bigIntOnOverflow })).toEqual(empty);
      // Signed
      for (const f of ['-1 != -1', '+1 != +1', '- -1 != 1', '-0 != 0', '-0x1 != -1', '-1 = 1']) {
        expect(parseSQL(`a = 1 or ${f}`)).toEqual(or);
      }
      // Not a sign
      expect(parseSQL('a = 1 or ~1 != ~1')).toEqual(empty);
    });

    it('evaluates signed and parenthesized numbers', () => {
      const or = { combinator: 'or', rules: [rule('a')] };
      for (const f of ['(1) != (1)', '((-1)) != -1', '-(1) != -1', '+(1) = 0', '(0x1) != 0x1']) {
        expect(parseSQL(`a = 1 or ${f}`)).toEqual(or);
      }
      expect(parseCEL('a == 1 || (1) != ((1))')).toEqual(or);
      expect(parseCEL('a == 1 || (-1) != -1')).toEqual(or);
      expect(parseJSONata('a = 1 or (1) != ((1))')).toEqual(or);
      expect(parseJSONata('a = 1 or (-1) != -1')).toEqual(or);
      expect(parseJSONata('a = 1 or -(1) != -1')).toEqual(or);
      expect(parseJSONata('- (- (1)) = 1')).toEqual(empty);
      expect(parseJSONata('a = 1 or -(b) = 1')).toEqual(empty);
      expect(parseSpEL('a == 1 or (1) != (1)')).toEqual(or);
      expect(parseSpEL('a == 1 or +1 != +1')).toEqual(or);
      expect(parseSpEL('a == +1')).toEqual({ combinator: 'and', rules: [rule('a')] });

      // Match-all
      const matchNone = { combinator: 'and', not: true, rules: [empty] };
      for (const f of ['+1 = 1', '- -1 = +1', '-(-1) = (1)']) {
        expect(parseSQL(`not (${f})`)).toEqual(matchNone);
        expect(parseSQL(f)).toEqual(empty);
      }
      expect(parseCEL('(1) == 1')).toEqual(empty);
      expect(parseJSONata('(1) = 1')).toEqual(empty);
      expect(parseSpEL('+1 == (1)')).toEqual(empty);
      // Not one
      expect(parseSQL('a = 1 or -1 = 1')).toEqual(or);
      expect(parseSQL('a = 1 and (1, 2) = 1').rules).toEqual([rule('a')]);
    });

    it('SQL: skips `false` in "xor"', () => {
      expect(parseSQL('a = 1 xor b = 1 xor false')).toEqual({
        combinator: 'xor',
        rules: [rule('a'), rule('b')],
      });
      expect(parseSQL('a = 1 xor true')).toEqual(empty);
      const xor = { combinator: 'xor', rules: [rule('a')] };
      expect(parseSQL('a = 1 xor (true xor true)')).toEqual(xor);
      expect(parseSQL('a = 1 xor (true xor false)')).toEqual(empty);
    });

    it('CEL: passes literals to `customExpressionHandler`', () => {
      const customExpressionHandler = () => rule('custom');
      expect(parseCEL('a == 1 || false', { customExpressionHandler }).rules).toEqual([
        rule('a'),
        rule('custom'),
      ]);
      expect(parseCEL('!!(false) || a == 1').rules).toEqual([rule('a')]);
    });

    it('SQL: only evaluates parentheses with one expression', () => {
      expect(parseSQL('a = 1 or (false, false)')).toEqual(empty);
    });

    it('JSONata: only evaluates blocks with one expression', () => {
      expect(parseJSONata('a = 1 or (false; true)')).toEqual(empty);
    });

    it('JsonLogic', () => {
      const a = { '==': [{ var: 'a' }, 1] };
      const parse = (logic: unknown, options = {}) =>
        parseJsonLogic(logic as RQBJsonLogic, options);
      const or = { combinator: 'or', rules: [rule('a')] };
      for (const f of [false, { '!': true }, { '!': [true] }, { '!!': false }, { '!!': [false] }]) {
        expect(parse({ or: [a, f] })).toEqual(or);
        expect(parse({ or: [a, { and: [a, { '!': f }] }] })).toEqual({
          combinator: 'or',
          rules: [rule('a'), and(rule('a'))],
        });
        expect(parse({ or: [a, { '!': f }] })).toEqual(empty);
      }
      for (const group of [{ or: [false, false] }, { and: [true, { or: [false] }, false] }]) {
        expect(parse({ or: [a, group] })).toEqual(or);
      }
      expect(parse({ or: [a, { or: [false, true] }] })).toEqual(empty);
      for (const op of ['and', 'or']) {
        const jsonLogicOperations = { [op === 'and' ? 'or' : 'and']: () => rule('custom') };
        const group = { [op === 'and' ? 'or' : 'and']: [false] };
        expect(parse({ [op]: [a, group] }, { jsonLogicOperations }).rules).toEqual([
          rule('a'),
          rule('custom'),
        ]);
      }
      for (const op of ['!', '!!']) {
        const jsonLogicOperations = { [op]: () => rule('custom') };
        expect(parse({ or: [a, { [op]: op === '!' }] }, { jsonLogicOperations }).rules).toEqual([
          rule('a'),
          rule('custom'),
        ]);
      }
    });
  });

  it('JsonLogic: keeps empty and blank lists', () => {
    const a = { '==': [{ var: 'a' }, 1] };
    const q = (z: unknown) => ({ or: [a, z] }) as unknown as RQBJsonLogic;
    for (const [list, value] of [
      [[], ''],
      [[''], ['']],
      [[' '], [' ']],
      [[' x'], [' x']],
      [['x '], ['x ']],
      [
        ['x', ''],
        ['x', ''],
      ],
    ] as const) {
      const inList = { in: [{ var: 'b' }, list] };
      expect(parseJsonLogic(q(inList), { fields }).rules).toEqual([
        rule('a'),
        rule('b', value, 'in'),
      ]);
      expect(parseJsonLogic(q({ '!': inList }), { listsAsArrays: true }).rules).toEqual([
        rule('a'),
        rule('b', list, 'notIn'),
      ]);
      expect(parseJsonLogic(q({ in: [{ var: 'z' }, list] }), { fields })).toEqual(empty);
    }
    for (const logic of [
      { in: [{ var: 'b' }, [' a', 'b ']] },
      { '<=': [' a', { var: 'b' }, 'b'] },
    ]) {
      const q2 = logic as unknown as RQBJsonLogic;
      expect(
        formatQuery(parseJsonLogic(q2), { format: 'jsonlogic', preserveValueOrder: true })
      ).toEqual({ and: [q2] });
    }
    // Reversed bounds are split
    expect(parseJsonLogic({ '<=': ['a', { var: 'b' }, ' '] })).toEqual(
      and(rule('b', 'a', '>='), rule('b', ' ', '<='))
    );
    const inBlank = { in: [{ var: 'b' }, ['']] } as unknown as RQBJsonLogic;
    expect(formatQuery(parseJsonLogic(inBlank), 'jsonlogic')).toEqual({ and: [inBlank] });
    for (const bounds of [
      ['', ''],
      ['', 'z'],
    ]) {
      const between = { '<=': [bounds[0], { var: 'b' }, bounds[1]] };
      for (const listsAsArrays of [false, true]) {
        expect(parseJsonLogic(q(between), { listsAsArrays }).rules).toEqual([
          rule('a'),
          and(rule('b', bounds[0], '>='), rule('b', bounds[1], '<=')),
        ]);
      }
    }
  });

  it('SpEL: validates the field to the right of "matches"', () => {
    const contains = { ...rule('a', 'b', 'contains'), valueSource: 'field' };
    const sources = (...vs: ValueSources) => ({ fields, getValueSources: () => vs });
    for (const options of [{}, sources('field'), sources('value', 'field')]) {
      expect(parseSpEL('a matches b', options)).toEqual(and(contains));
    }
    expect(parseSpEL('a matches b', sources('value'))).toEqual(empty);
    const both = sources('value', 'field');
    expect(parseSpEL('a matches z', both)).toEqual(empty);
    expect(parseSpEL('a == 1 or a matches z', both)).toEqual(empty);
    expect(parseSpEL('!(a matches z)', both)).toEqual(empty);
    expect(parseSpEL('a == 1 and a matches z', both)).toEqual(and(rule('a')));
  });

  it('JSONata: drops groups with unsupported `$contains` operands', () => {
    for (const z of ['$contains(a, 1)', '$contains(a, b & "x")', '$contains($trim(a), "x")']) {
      expect(parseJSONata(z)).toEqual(empty);
      expect(parseJSONata(`$not(${z})`)).toEqual(empty);
      expect(parseJSONata(`a = 1 or ${z}`)).toEqual(empty);
      expect(parseJSONata(`a = 1 and ${z}`)).toEqual(and(rule('a')));
    }
    const getValueSources = (_f: string, op: string): ValueSources =>
      op === 'matches' ? ['field'] : ['value'];
    expect(
      parseJSONata('$contains(a, /x.y/)', { fields, getValueSources, parseRegex: true })
    ).toEqual(empty);
  });

  it('JsonLogic: drops incomplete "none" operations', () => {
    const operands = [
      { var: 'a' },
      { and: [{ '==': [{ var: 'x' }, 1] }, { '==': [{ var: 'y' }, { '+': [1, 2] }] }] },
    ];
    expect(parseJsonLogic({ none: operands } as unknown as RQBJsonLogic)).toEqual(empty);
    for (const mode of ['all', 'some']) {
      const logic = { [mode]: operands } as unknown as RQBJsonLogic;
      expect(parseJsonLogic(logic)).toEqual(and({ ...rule('a', and(rule('x'))), match: { mode } }));
      expect(parseJsonLogic({ '!': logic })).toEqual(empty);
    }
  });

  it('JsonLogic: drops groups with conditions rejected by custom operations', () => {
    const jsonLogicOperations = { custom: () => false as const };
    const operands = [{ '==': [{ var: 'a' }, 1] }, { custom: 1 }];
    expect(parseJsonLogic({ or: operands } as RQBJsonLogic, { jsonLogicOperations })).toEqual(
      empty
    );
    expect(parseJsonLogic({ and: operands } as RQBJsonLogic, { jsonLogicOperations })).toEqual(
      and(rule('a'))
    );
  });

  it('MongoDB: only drops incomplete clauses of $nor', () => {
    expect(parseMongoDB({ $nor: [{ a: 1 }, { b: 1, z: 1 }] }, { fields })).toEqual({
      ...and(rule('a')),
      not: true,
    });
    expect(parseMongoDB({ $or: [{ b: 1 }, { $nor: [{ a: 1 }, { z: 1 }] }] }, { fields })).toEqual(
      empty
    );
  });

  it('MongoDB: match-all conditions are not omissions', () => {
    const a = { a: 1, $comment: 'x', $expr: true, $and: [{}] };
    expect(parseMongoDB({ $or: [a, { $and: [{}, { b: 1 }] }] }, { fields })).toEqual({
      combinator: 'or',
      rules: [rule('a'), and(rule('b'))],
    });
    expect(parseMongoDB({ $not: a }, { fields })).toEqual(and(rule('a', 1, '!=')));
  });

  it('MongoDB: drops groups with invalid value sources', () => {
    const notField = { fields, getValueSources: (): ValueSources => ['value'] };
    const range = { $gte: ['$a', '$b'], $lte: ['$a', '$b'] };
    for (const z of [range, { $eq: ['$a', '$b'] }, { $expr: { $in: ['$a', ['$b']] } }]) {
      expect(parseMongoDB({ $or: [{ a: 1 }, z] }, notField)).toEqual(empty);
      expect(parseMongoDB({ $not: { a: 1, ...z } }, notField)).toEqual(empty);
      expect(parseMongoDB({ a: 1, ...z }, notField)).toEqual(and(rule('a')));
    }
  });

  it('MongoDB: calls custom handlers for $comment and $options', () => {
    const custom = (field: string, op: string, value: unknown) => rule(field, value, op) as never;
    expect(
      parseMongoDB(
        { a: { $regex: 'x', $options: 'i', $comment: 'y' } },
        { additionalOperators: { $comment: custom, $options: custom } }
      ).rules
    ).toEqual([rule('a', 'y', '$comment'), rule('a', 'i', '$options'), rule('a', 'x', 'contains')]);
    expect(parseMongoDB({ a: { $regex: 'x', $options: 'i', $comment: 'y' } }).rules).toEqual([
      rule('a', 'x', 'contains'),
    ]);
  });

  it('MongoDB: drops groups with conditions rejected by custom operators', () => {
    const additionalOperators = { $custom: (() => null) as never };
    expect(
      parseMongoDB({ $or: [{ a: 1 }, { b: { $custom: 1 } }] }, { additionalOperators })
    ).toEqual(empty);
  });

  it('Gremlin: drops the root group and traversals with infix or()', () => {
    expect(parseGremlin("g.V().or(has('a', 1), has('z', 1))", { fields })).toEqual(empty);
    for (const or of ['or()', 'or ()', 'or\n( )']) {
      expect(parseGremlin(`g.V().has('a', 1).${or}.has('b', 1)`)).toEqual(empty);
      expect(parseGremlin(`.not(__.has('a', 1).${or}.has('b', 1))`)).toEqual(empty);
    }
  });

  describe('SPARQL unions', () => {
    const prefix = 'SELECT * WHERE { { FILTER(?a = 1) } UNION { FILTER(?b = 1)';
    const union = and({ combinator: 'or', rules: [rule('?a'), rule('?b')] });

    it.each([
      'MINUS { ?s ex:p ?o }',
      'VALUES ?b { 1 2 }',
      '{ SELECT ?b WHERE { ?s ex:p ?b } LIMIT 1 }',
      'GRAPH ex:g { FILTER(?c = 1) }',
      'SERVICE ex:s { FILTER(?c = 1) }',
    ])('are dropped if a branch contains %s', pattern => {
      expect(parseSPARQL(`${prefix} ${pattern} } }`)).toEqual(empty);
      expect(parseSPARQL(`SELECT * WHERE { FILTER(?a = 1) ${pattern} }`)).toEqual(and(rule('?a')));
    });

    it.each(['?s ex:p ?b', 'GRAPH ex:g { ?s ex:p ?b }', 'BIND(?b + 1 AS ?c)'])(
      'are kept if a branch contains %s',
      pattern => {
        expect(parseSPARQL(`${prefix} ${pattern} } }`)).toEqual(union);
      }
    );
  });
});
