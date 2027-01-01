import type { ValueSources } from '../../types';
import type { RQBJsonLogic } from '../../types';
import { formatQuery } from '../formatQuery';
import { parseCypher } from '../parseCypher/parseCypher';
import { parseGremlin } from '../parseGremlin/parseGremlin';
import { parseJSONata } from '../parseJSONata/parseJSONata';
import { parseJsonLogic } from '../parseJsonLogic/parseJsonLogic';
import { parseMongoDB } from '../parseMongoDB/parseMongoDB';
import { isMergeableRange } from '../parserUtils';
import { parseSpEL } from '../parseSpEL/parseSpEL';
import { parseSQL } from '../parseSQL/parseSQL';

const gte = (value: unknown, field = 'f') => ({ field, operator: '>=', value });
const lte = (value: unknown, field = 'f') => ({ field, operator: '<=', value });
const lt = (value: unknown, field = 'f') => ({ field, operator: '<', value });
const gt = (value: unknown, field = 'f') => ({ field, operator: '>', value });
const and = (...rules: unknown[]) => ({ combinator: 'and', rules });
const or = (...rules: unknown[]) => ({ combinator: 'or', rules });
const not = (...rules: unknown[]) => ({ combinator: 'and', not: true, rules });

const fields = [
  { name: 'f', label: 'f' },
  { name: 'a', label: 'a' },
];
/** Disallows `op` w/ literal values */
const disallow = (op: string) => ({
  fields,
  getValueSources: (_f: string, o: string) =>
    (o === op ? ['parameter'] : ['value', 'field']) as ValueSources,
});

it.each<[unknown, unknown, boolean]>([
  [1, 5, true],
  [5, 5, true],
  [1, 9_007_199_254_740_993n, true],
  ['a', 'b', true],
  ['1', '5', true],
  [false, true, true],
  [5, 1, false],
  ['10', '9', false],
  ['9', '10', false],
  ['', 'z', false],
  ['a', '', false],
  [null, 5, false],
  [1, undefined, false],
  [1, '5', false],
  [Number.NaN, 5, false],
  [' ', 'a', false],
  [' b', 'a', false],
  [' a', 'b', true],
  ['1_000', '5', false],
  ['1 1/2', '1/2', false],
  ['9007199254740993', '9007199254740992', false],
])('isMergeableRange(%p, %p)', (lower, upper, expected) => {
  expect(isMergeableRange(lower, upper)).toBe(expected);
});

describe('parseMongoDB reversed and unmergeable bounds (#1267)', () => {
  it.each<[string, Record<string, unknown>, unknown]>([
    ['implicit', { f: { $gte: 5, $lte: 1 } }, and(gte(5), lte(1))],
    ['$and', { $and: [{ f: { $gte: 5 } }, { f: { $lte: 1 } }] }, and(gte(5), lte(1))],
    ['$or', { $or: [{ f: { $lt: 5 } }, { f: { $gt: 1 } }] }, or(lt(5), gt(1))],
    ['numeric strings', { f: { $gte: '9', $lte: '10' } }, and(gte('9'), lte('10'))],
    ['mixed types', { f: { $gte: 1, $lte: '5' } }, and(gte(1), lte('5'))],
    ['empty bound', { $and: [{ f: { $gte: '' } }, { f: { $lte: 5 } }] }, and(gte(''), lte(5))],
  ])('%s', (_, query, expected) => {
    expect(parseMongoDB(query)).toEqual(expected);
  });

  it('keeps the meaning on export', () => {
    const q = parseMongoDB({ a: { $gte: 5, $lte: 1 } });
    expect(formatQuery(q, { format: 'mongodb_query', parseNumbers: true })).toEqual({
      $and: [{ a: { $gte: 5 } }, { a: { $lte: 1 } }],
    });
  });
});

describe('parseMongoDB drops whole ranges (#1295)', () => {
  const a1 = { field: 'a', operator: '=', value: 1 };
  const comment = { f: { $lte: 5 }, $comment: 'x' };

  it.each<[string, Record<string, unknown>, unknown[]]>([
    ['extra key', { $and: [{ f: { $gte: 1 } }, comment] }, []],
    ['third clause', { $and: [{ f: { $gte: 1 } }, { f: { $lte: 5 } }, { a: 1 }] }, [a1]],
    ['$expr', { $and: [{ $expr: { $gte: ['$f', 1] } }, { $expr: { $lte: ['$f', 5] } }] }, []],
    ['$and w/ key', { $and: [{ f: { $gte: 1 } }], f: { $lte: 5 } }, []],
    ['nested $and', { $and: [{ $and: [{ f: { $gte: 1 } }] }, { f: { $lte: 5 } }] }, []],
    ['field bounds', { $and: [{ $gte: ['$f', '$a'] }, { $lte: ['$f', '$a'] }, { a: 1 }] }, [a1]],
    ['same object', { f: { $gte: 5, $lte: 1 }, a: 1 }, [a1]],
  ])('%s', (_, query, rules) => {
    expect(parseMongoDB(query, disallow('>=')).rules).toEqual(rules);
  });

  it('keeps bounds in separate scopes', () => {
    expect(
      parseMongoDB({ $or: [{ f: { $gte: 1 } }, { f: { $lte: 5 } }] }, disallow('>=')).rules
    ).toEqual([]);
    expect(
      parseMongoDB({ f: { $lte: 5 }, $or: [{ a: 1 }, { a: 2 }] }, disallow('>=')).rules
    ).toEqual([lte(5), or({ ...a1 }, { ...a1, value: 2 })]);
  });

  it('drops bounds w/ an expression on the left', () => {
    const getExpression = () => ({ kind: 'value' as const, value: 1 });
    for (const [op, other] of [
      ['$lte', '$lte'],
      ['$gte', '$gte'],
    ]) {
      const query = { $and: [{ $expr: { [op]: [{ $abs: 1 }, '$f'] } }, { f: { [other]: 5 } }] };
      expect(parseMongoDB(query, { ...disallow('>='), getExpression }).rules).toEqual([]);
    }
  });

  it('only drops fields w/ both bounds', () => {
    const query = { $and: [{ f: { $gte: 1 } }, { f: { $lte: 5 } }, { a: { $lte: 5 } }] };
    expect(parseMongoDB(query, disallow('>=')).rules).toEqual([lte(5, 'a')]);
    expect(
      parseMongoDB({ $and: [{ a: { $gte: 1 } }, ...query.$and] }, disallow('<=')).rules
    ).toEqual([]);
  });

  it('keeps a "between" alongside a lone disallowed bound', () => {
    expect(
      parseMongoDB({ $and: [{ f: { $gte: 1, $lte: 5 } }, { f: { $gte: 2 } }] }, disallow('>='))
        .rules
    ).toEqual([{ field: 'f', operator: 'between', value: '1,5' }]);
  });
});

describe('custom `$gte` handler w/ `$lte` (#1271)', () => {
  const additionalOperators = {
    $gte: (field: string, _op: string, value: unknown) => ({ field, operator: 'custom', value }),
  };
  const rules = and({ field: 'f', operator: 'custom', value: 1 }, lte(5));

  it.each<[string, Record<string, unknown>]>([
    ['implicit', { f: { $gte: 1, $lte: 5 } }],
    ['$and', { $and: [{ f: { $gte: 1 } }, { f: { $lte: 5 } }] }],
  ])('%s', (_, query) => {
    expect(parseMongoDB(query, { additionalOperators })).toEqual(rules);
  });

  it('runs the docs example', () => {
    expect(
      parseMongoDB(
        { lastName: { $myCustomOp: ['Vai', 'Vaughan'] } },
        {
          additionalOperators: {
            $myCustomOp: (field, _operator, value) => ({ field, operator: 'in', value }),
          },
        }
      )
    ).toEqual(and({ field: 'lastName', operator: 'in', value: ['Vai', 'Vaughan'] }));
  });
});

describe('reversed ranges in other parsers (#1267)', () => {
  it('parseSQL', () => {
    expect(parseSQL('f BETWEEN 5 AND 1')).toEqual(and(gte(5), lte(1)));
    expect(parseSQL('f NOT BETWEEN 5 AND 1')).toEqual(or(lt(5), gt(1)));
    expect(parseSQL('NOT (f BETWEEN 5 AND 1)')).toEqual(not(gte(5), lte(1)));
    expect(parseSQL('f BETWEEN 5 AND 1', { independentCombinators: true })).toEqual({
      rules: [gte(5), 'and', lte(1)],
    });
  });

  it('parseSQL w/ disallowed bound', () => {
    expect(parseSQL('f BETWEEN 5 AND 1', disallow('>='))).toEqual(and());
    expect(parseSQL('f BETWEEN 5 AND 1', disallow('<='))).toEqual(and());
    expect(parseSQL('a = 1 AND f BETWEEN 5 AND 1', disallow('>='))).toEqual(
      and({ field: 'a', operator: '=', value: 1 })
    );
    expect(parseSQL('a = 1 OR f BETWEEN 5 AND 1', disallow('>='))).toEqual(and());
    expect(parseSQL('f NOT BETWEEN 5 AND 1', disallow('<')).rules).toEqual([]);
    expect(parseSQL('NOT (f BETWEEN 5 AND 1)', disallow('>=')).rules).toEqual([]);
    const none = { fields, getValueSources: () => ['parameter'] as ValueSources };
    expect(parseSQL('f BETWEEN 5 AND 1', none).rules).toEqual([]);
  });

  it('parseSpEL', () => {
    expect(parseSpEL('f between {5,1}')).toEqual(and(gte(5), lte(1)));
    expect(parseSpEL('!(f between {5,1})')).toEqual(not(and(gte(5), lte(1))));
    expect(parseSpEL('f between {5,1}', { independentCombinators: true })).toEqual({
      rules: [gte(5), 'and', lte(1)],
    });
    const none = { fields, getValueSources: () => ['parameter'] as ValueSources };
    expect(parseSpEL('f between {5,1}', none).rules).toEqual([]);
    for (const op of ['>=', '<=']) {
      expect(parseSpEL('f between {5,1}', disallow(op)).rules).toEqual([]);
    }
  });

  it('parseGremlin', () => {
    // `between` excludes its upper bound
    expect(parseGremlin("has('f', between(5, 1))")).toEqual(and(gte(5), lt(1)));
    expect(parseGremlin("has('f', between('9', '10'))")).toEqual(and(gte('9'), lt('10')));
    expect(parseGremlin("not(__.has('f', between(5, 1)))")).toEqual(not(gte(5), lt(1)));
    expect(parseGremlin("has('f', outside(5, 1))")).toEqual(or(lt(5), gt(1)));
    for (const op of ['>=', '<']) {
      expect(parseGremlin("has('f', between(5, 1))", disallow(op))).toEqual(and());
    }
    for (const op of ['<', '>']) {
      expect(parseGremlin("has('f', outside(5, 1))", disallow(op))).toEqual(and());
    }
    expect(parseGremlin("has('f', between(5, 1))", disallow('<='))).toEqual(and(gte(5), lt(1)));
  });

  it('parseJsonLogic', () => {
    const logic = { '<=': [5, { var: 'f' }, 1] } as unknown as RQBJsonLogic;
    expect(parseJsonLogic(logic)).toEqual(and(gte(5), lte(1)));
    expect(parseJsonLogic({ '!': logic })).toEqual(not(gte(5), lte(1)));
    expect(parseJsonLogic({ '<=': ['', { var: 'f' }, 'z'] })).toEqual(and(gte(''), lte('z')));
    for (const op of ['>=', '<=']) {
      expect(parseJsonLogic(logic, disallow(op))).toEqual(and());
      expect(parseJsonLogic({ '!': logic }, disallow(op))).toEqual(and());
    }
  });

  it('parseJSONata', () => {
    expect(parseJSONata('f >= 5 and f <= 1')).toEqual(and(gte(5), lte(1)));
    expect(parseJSONata('f <= 1 and f >= 5')).toEqual(and(lte(1), gte(5)));
    expect(parseJSONata('f < 5 or f > 1')).toEqual(or(lt(5), gt(1)));
    const field = { field: 'f', operator: '>=', value: 'g', valueSource: 'field' };
    expect(parseJSONata('f >= g and f <= 5')).toEqual(and(field, lte(5)));
    expect(parseJSONata('f >= 5 and f <= 1', { independentCombinators: true })).toEqual({
      rules: [gte(5), 'and', lte(1)],
    });
  });

  it('does not merge expression comparisons', () => {
    const getExpression = (node: unknown) => ({ kind: 'value' as const, value: node });
    const { rules } = parseJSONata('$abs(a) >= 1 and $abs(b) <= 5', { getExpression });
    expect(rules).toHaveLength(2);
    expect(rules).toEqual([
      expect.objectContaining({ operator: '>=', lhs: expect.anything() }),
      expect.objectContaining({ operator: '<=', lhs: expect.anything() }),
    ]);
  });

  it('parseCypher', () => {
    expect(parseCypher('5 <= f AND f <= 1')).toEqual(and(gte(5), lte(1)));
    expect(parseCypher('NOT (5 <= f AND f <= 1)')).toEqual(and(not(gte(5), lte(1))));
  });
});
