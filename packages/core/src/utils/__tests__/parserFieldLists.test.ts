import type { ValueSources } from '../../types';
import { parseCEL } from '../parseCEL';
import { parseJSONata } from '../parseJSONata';
import { parseJsonLogic } from '../parseJsonLogic';
import { parseMongoDB } from '../parseMongoDB';
import { parseSQL } from '../parseSQL';

const fields = ['f', 'g'].map(name => ({ name, label: name }));
const getValueSources = (): ValueSources => ['value', 'field'];
const options = { fields, getValueSources };

describe('lists with invalid fields (#1235)', () => {
  it.each([
    ['CEL', () => parseCEL('!(f in [x, g])', options)],
    ['SQL', () => parseSQL('f not in (x, g)', options)],
    ['SQL, quoted', () => parseSQL('f not in (`x`, g)', options)],
    ['JSONata', () => parseJSONata('$not(f in [x, g])', options)],
    [
      'JsonLogic',
      () => parseJsonLogic({ '!': { in: [{ var: 'f' }, [{ var: 'x' }, { var: 'g' }]] } }, options),
    ],
    ['MongoDB', () => parseMongoDB({ $expr: { $nin: ['$f', ['$x', '$g']] } }, options)],
  ])('ignores the whole rule in %s', (_, parse) => {
    expect(parse().rules).toEqual([]);
  });

  it('keeps quoted names of valid fields in SQL', () => {
    expect(parseSQL('f in (`g`)', options).rules).toEqual([
      { field: 'f', operator: 'in', value: 'g', valueSource: 'field' },
    ]);
  });
});
