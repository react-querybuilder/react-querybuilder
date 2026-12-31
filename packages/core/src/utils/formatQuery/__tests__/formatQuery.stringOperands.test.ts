/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import { parseSPARQL } from '../../parseSPARQL';
import { formatQuery } from '../formatQuery';

const fq = (format: 'cypher' | 'gql' | 'gremlin' | 'sparql', operator: string, value: unknown) =>
  formatQuery(
    { combinator: 'and', rules: [{ field: 'f', operator, value }] },
    { format, parseNumbers: true }
  );

const operators = [
  ['contains', 'f CONTAINS @', ".has('f', containing(@))", 'CONTAINS(?f, @)'],
  ['doesNotContain', 'NOT f CONTAINS @', ".has('f', notContaining(@))", '!CONTAINS(?f, @)'],
  ['beginsWith', 'f STARTS WITH @', ".has('f', startingWith(@))", 'STRSTARTS(?f, @)'],
  ['doesNotBeginWith', 'NOT f STARTS WITH @', ".has('f', notStartingWith(@))", '!STRSTARTS(?f, @)'],
  ['endsWith', 'f ENDS WITH @', ".has('f', endingWith(@))", 'STRENDS(?f, @)'],
  ['doesNotEndWith', 'NOT f ENDS WITH @', ".has('f', notEndingWith(@))", '!STRENDS(?f, @)'],
];

describe.each(operators)('graph formats "%s"', (operator, cypher, gremlin, sparql) => {
  it.each([
    ['12', '12'],
    [12, '12'],
    [12n, '12'],
    [Number.NaN, 'NaN'],
    [Number.POSITIVE_INFINITY, 'Infinity'],
    [true, 'true'],
    [['12'], '12'],
    [[12, 'a'], '12,a'],
    ['', ''],
  ])('quotes %o', (value, text) => {
    expect(fq('cypher', operator, value)).toBe(cypher.replace('@', `'${text}'`));
    expect(fq('gql', operator, value)).toBe(cypher.replace('@', `'${text}'`));
    expect(fq('gremlin', operator, value)).toBe(gremlin.replace('@', `'${text}'`));
    expect(fq('sparql', operator, value)).toBe(sparql.replace('@', `"${text}"`));
  });

  it('keeps `null`, SPARQL terms, and field references', () => {
    expect(fq('cypher', operator, null)).toBe(cypher.replace('@', 'null'));
    expect(fq('gremlin', operator, null)).toBe(gremlin.replace('@', 'null'));
    expect(fq('sparql', operator, null)).toBe(sparql.replace('@', '""'));
    expect(fq('sparql', operator, '?g')).toBe(sparql.replace('@', '?g'));
  });
});

describe.each(['contains', 'doesNotContain', 'beginsWith', 'endsWith'])(
  '"sparql" %s w/ term-like values',
  operator => {
    it.each(['a:b', 'urn:x', ':30', 'ex:a"b', '<http://a/b>', String.raw`<http://a/\u0062>`])(
      'quotes %s',
      value => {
        for (const v of [value, [value]]) {
          const result = fq('sparql', operator, v);
          expect(result).toContain(`(?f, "`);
          expect(parseSPARQL(result).rules).toEqual([{ field: '?f', operator, value }]);
        }
      }
    );
  }
);

it('keeps objects as JSON in "sparql" string operators', () => {
  expect(fq('sparql', 'contains', { a: 1 })).toBe(String.raw`CONTAINS(?f, "{\"a\":1}")`);
});
