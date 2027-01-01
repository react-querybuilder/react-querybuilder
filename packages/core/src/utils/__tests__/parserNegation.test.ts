import type { DefaultRuleGroupTypeAny } from '../../types';
import { parseCEL } from '../parseCEL';
import { parseJSONata } from '../parseJSONata';
import { parseMongoDB } from '../parseMongoDB';
import { parseSpEL } from '../parseSpEL';
import { parseSQL } from '../parseSQL';

const a = { field: 'a', operator: '=', value: 1 };
const b = { field: 'b', operator: '=', value: 2 };
const and = (...rules: unknown[]) => ({ combinator: 'and', rules });
const not = (...rules: unknown[]) => ({ combinator: 'and', not: true, rules });
const doubled = not(not(a, b));

describe('nested negations (#1237)', () => {
  it.each<[string, () => DefaultRuleGroupTypeAny]>([
    ['SQL', () => parseSQL('not (not (a = 1 and b = 2))')],
    ['SQL w/o outer parentheses', () => parseSQL('not not (a = 1 and b = 2)')],
    ['MongoDB', () => parseMongoDB({ $not: { $not: { $and: [{ a: 1 }, { b: 2 }] } } })],
  ])('keeps both in %s', (_, parse) => {
    expect(parse()).toEqual(doubled);
  });

  it.each<[string, () => DefaultRuleGroupTypeAny]>([
    ['CEL', () => parseCEL('!(!(a == 1 && b == 2))')],
    ['SpEL', () => parseSpEL('!(!(a == 1 and b == 2))')],
    ['JSONata', () => parseJSONata('$not($not(a = 1 and b = 2))')],
  ])('keeps both in %s', (_, parse) => {
    expect(parse()).toEqual(not(not(and(a, b))));
  });

  it('keeps both with independent combinators', () => {
    expect(parseSQL('not (not (a = 1 and b = 2))', { independentCombinators: true })).toEqual({
      not: true,
      rules: [{ not: true, rules: [a, 'and', b] }],
    });
  });

  it('wraps negated field-level `$not` in MongoDB', () => {
    const rules = [
      { field: 'a', operator: '>', value: 1 },
      { field: 'a', operator: '<', value: 5 },
    ];
    expect(parseMongoDB({ a: { $not: { $not: { $gt: 1, $lt: 5 } } } })).toEqual(not(not(...rules)));
    expect(
      parseMongoDB({ a: { $not: { $not: { $eq: 1 } } } }, { preventOperatorNegation: true })
    ).toEqual(not(not(a)));
    expect(parseMongoDB({ a: { $not: { $not: { $eq: 1 } } } })).toEqual(and(a));
  });

  it.each([
    ['!f.exists(i, i.x == 1)', true],
    ['!!f.exists(i, i.x == 1)', false],
    ['!!!f.all(i, i.x == 1)', true],
    ['!!a.f.exists(i, i.x == 1)', false],
  ])('counts negations of CEL subqueries: %s', (cel, negated) => {
    const query = parseCEL(cel);
    expect(!!query.not).toBe(negated);
    expect(query.rules).toMatchObject([{ operator: '=', value: { rules: [{ field: 'x' }] } }]);
  });
});
