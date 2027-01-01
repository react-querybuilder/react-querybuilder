import type { DefaultRuleType, RuleGroupType } from '../../types';
import { formatQuery } from '../formatQuery';
import { parseCEL } from '../parseCEL';
import { parseCypher, parseGQL } from '../parseCypher';
import { parseGremlin } from '../parseGremlin';
import { parseJSONata } from '../parseJSONata';
import { parseMongoDB } from '../parseMongoDB';
import { parseSpEL } from '../parseSpEL';
import { parseSQL } from '../parseSQL';

const big = '9007199254740993';
const rounded = 9007199254740992;

type Options = { bigIntOnOverflow?: boolean; listsAsArrays?: boolean };
type Parser = (input: string, options: Options) => { rules: unknown[] };

interface Case {
  parse: Parser;
  eq: (literal: string) => string;
  /** Integer literals other than plain decimals, equal to `big`. */
  integers: string[];
  /** Literals equal to `big` that aren't integers. */
  floats: string[];
  list?: (...literals: string[]) => string;
  between?: (a: string, b: string) => string;
}

const cypher = {
  eq: (v: string) => `f = ${v}`,
  integers: [],
  floats: [`${big}.0`],
  list: (...v: string[]) => `f IN [${v.join(', ')}]`,
  between: (a: string, b: string) => `${a} <= f AND f <= ${b}`,
};

const cases: Record<string, Case> = {
  parseCEL: {
    parse: parseCEL,
    eq: v => `f == ${v}`,
    integers: [`${big}u`, '0x20000000000001U'],
    floats: [`${big}.0`, `${big}e0`],
    list: (...v) => `f in [${v.join(', ')}]`,
  },
  parseSpEL: {
    parse: parseSpEL,
    eq: v => `f == ${v}`,
    integers: ['0x20000000000001', `${big}L`],
    floats: [`${big}.0`, `${big}d`, `${big}e0`],
    between: (a, b) => `f between {${a}, ${b}}`,
  },
  parseJSONata: {
    parse: parseJSONata,
    eq: v => `f = ${v}`,
    integers: [],
    floats: [`${big}.0`, `${big}e0`, `${big}e-0`],
    list: (...v) => `f in [${v.join(', ')}]`,
    between: (a, b) => `f >= ${a} and f <= ${b}`,
  },
  parseCypher: { ...cypher, parse: parseCypher },
  parseGQL: { ...cypher, parse: parseGQL },
  parseGremlin: {
    parse: parseGremlin,
    eq: v => `.has('f', ${v})`,
    integers: ['0x20000000000001', `0b1${'0'.repeat(52)}1`, `+${big}`, `${big}L`, `${big}n`],
    floats: [`${big}.0`, `${big}d`, `${big}m`, `${big}e0`],
    list: (...v) => `.has('f', within(${v.join(', ')}))`,
    between: (a, b) => `.has('f', between(${a}, ${b}))`,
  },
};

describe.each(Object.entries(cases))(
  '%s',
  (_name, { parse, eq, integers, floats, list, between }) => {
    const valueOf = (input: string, options: Options = { bigIntOnOverflow: true }) =>
      (parse(input, { listsAsArrays: true, ...options }).rules[0] as DefaultRuleType).value;

    it('rounds by default', () => {
      for (const literal of [big, ...integers, ...floats]) {
        expect(valueOf(eq(literal), {})).toBe(rounded);
        expect(valueOf(eq(literal), { bigIntOnOverflow: false })).toBe(rounded);
      }
      expect(valueOf(eq(`-${big}`), {})).toBe(-rounded);
    });

    it('generates bigints for unsafe integers only', () => {
      for (const literal of [big, ...integers]) {
        expect(valueOf(eq(literal))).toBe(BigInt(big));
      }
      expect(valueOf(eq(`-${big}`))).toBe(-BigInt(big));
      expect(valueOf(eq('9007199254740992'))).toBe(9007199254740992n);
      expect(valueOf(eq('9007199254740991'))).toBe(9007199254740991);
      expect(valueOf(eq('-9007199254740991'))).toBe(-9007199254740991);
      expect(valueOf(eq('1.5'))).toBe(1.5);
      expect(valueOf(eq('0'))).toBe(0);
      for (const literal of floats) expect(valueOf(eq(literal))).toBe(rounded);
      // Not affected by an earlier call
      expect(valueOf(eq(big), {})).toBe(rounded);
    });

    it('handles lists', () => {
      if (!list) return;
      expect(valueOf(list('1', big, `-${big}`))).toEqual([1, BigInt(big), -BigInt(big)]);
      expect(valueOf(list('1', big), {})).toEqual([1, rounded]);
    });

    it('handles "between" bounds', () => {
      if (!between) return;
      expect(valueOf(between(`-${big}`, big))).toEqual([-BigInt(big), BigInt(big)]);
      expect(valueOf(between('1', big))).toEqual([1, BigInt(big)]);
      expect(valueOf(between(`-${big}`, big), {})).toEqual([-rounded, rounded]);
    });
  }
);

it('keeps all digits in comma-separated values', () => {
  const options = { bigIntOnOverflow: true };
  expect(parseCEL(`f in [1, ${big}]`, options).rules[0]).toHaveProperty('value', `1,${big}`);
  expect(parseSpEL(`f between {1, ${big}}`, options).rules[0]).toHaveProperty('value', `1,${big}`);
});

it('handles literals on the left', () => {
  const expected = [{ field: 'f', operator: '>', value: BigInt(big) }];
  const options = { bigIntOnOverflow: true };
  expect(parseCEL(`${big} < f`, options).rules).toEqual(expected);
  expect(parseSpEL(`${big} < f`, options).rules).toEqual(expected);
  expect(parseJSONata(`${big} < f`, options).rules).toEqual(expected);
  expect(parseCypher(`${big} < f`, options).rules).toEqual(expected);
});

it('finds JSONata literals in the source', () => {
  const options = { bigIntOnOverflow: true };
  const valueOf = (literal: string) =>
    (parseJSONata(`f = ${literal}`, options).rules[0] as DefaultRuleType).value;
  expect(valueOf(`/* 1 */ - ${big}/* 2 */`)).toBe(-BigInt(big));
  expect(valueOf(`--${big}`)).toBe(BigInt(big));
  expect(valueOf('0.9007199254740993e16')).toBe(9007199254740992);
  expect(valueOf('1e20')).toBe(1e20);
  // Decimal places match the rounded value
  expect(valueOf(`9007199254740992.${big}`)).toBe(rounded);
  expect(valueOf(`-9007199254740992.${big}`)).toBe(-rounded);
  expect(parseJSONata(`f in [9007199254740992.${big}, ${big}]`, options).rules[0]).toHaveProperty(
    'value',
    [rounded, BigInt(big)]
  );
});

it('does not treat parenthesized JSONata integers as non-finite', () => {
  expect(parseJSONata(`f = (${big})`, { bigIntOnOverflow: true })).toEqual(
    parseJSONata(`f = (${big})`)
  );
});

it('parseMongoDB imports bigints from "mongodb_query"', () => {
  const query: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'a', operator: '=', value: BigInt(big) },
      { field: 'b', operator: '<', value: -BigInt(big) },
      { field: 'c', operator: 'in', value: [1, BigInt(big)] },
      { field: 'd', operator: 'between', value: [1, BigInt(big)] },
    ],
  };
  expect(parseMongoDB(formatQuery(query, 'mongodb_query'), { listsAsArrays: true })).toEqual(query);
});

it('parseSQL does not round large decimals to bigints', () => {
  const options = { bigIntOnOverflow: true, listsAsArrays: true };
  const valueOf = (sql: string) => (parseSQL(sql, options).rules[0] as DefaultRuleType).value;
  expect(valueOf(`f = ${big}`)).toBe(BigInt(big));
  expect(valueOf('f = 9007199254740992.5')).toBe(rounded);
  expect(valueOf('f = -9007199254740992.5')).toBe(-rounded);
  expect(valueOf(`f in (${big}, 9007199254740992.5)`)).toEqual([BigInt(big), rounded]);
});
