import { verifyCELEvaluator } from '../../../../../../utils/cel-evaluator/verifyCELEvaluator';
import { transformQuery } from '../../transformQuery';
import {
  augmentedSuperUsers,
  dbTests,
  genObjectsMatchQuery,
  genStringsMatchQuery,
  matchModeTests,
  superUsers,
} from '../dbqueryTestUtils';
import { formatQuery } from '../formatQuery';

const celEvaluator = await verifyCELEvaluator();

const typemap = {
  firstName: 'string',
  lastName: 'string',
  enhanced: 'boolean',
  madeUpName: 'string',
  nickname: 'string',
  powerUpAge: 'number',
};
const augmentedTypemap = { ...typemap, nicknames: 'list', earlyPencilers: 'list' };

if (celEvaluator) {
  describe('CEL', () => {
    describe('common', () => {
      const data = superUsers('cel');
      for (const [
        name,
        { query: originalQuery, expectedResult, fqOptions, guardAgainstNull = [] },
      ] of Object.entries(
        dbTests(data)
        // CEL evaluator doesn't play well with nulls yet
      ).filter(([testName]) => testName !== 'null/notNull')) {
        const query = transformQuery(originalQuery, {
          ruleProcessor: r => ({
            ...r,
            field: `item.${r.field}`,
            ...(r.valueSource === 'field' ? { value: `item.${r.value}` } : {}),
          }),
        });
        test(name, async () => {
          const baseCEL = formatQuery(query, { format: 'cel', parseNumbers: true, ...fqOptions });
          // `has()` avoids "no such key" for missing fields
          const cel = [...guardAgainstNull.map(f => `has(item.${f})`), `(${baseCEL})`].join(' && ');
          const result = await celEvaluator({ data, cel, typemap });
          expect(result).toEqual(expectedResult.length > 0 ? expectedResult : null);
        });
      }
    });

    describe('match modes (strings)', () => {
      const data = augmentedSuperUsers('cel').map(u =>
        Object.fromEntries(Object.entries(u).filter(([k]) => !k.startsWith('early')))
      );
      for (const [name, mm, fn] of matchModeTests.strings) {
        const query = transformQuery(genStringsMatchQuery(mm), {
          ruleProcessor: r => ({ ...r, field: `item.${r.field}` }),
        });
        test(name, async () => {
          const cel = formatQuery(query, { format: 'cel', parseNumbers: true });
          const result = await celEvaluator({ data, cel, typemap: augmentedTypemap });
          // oxlint-disable-next-line typescript/no-explicit-any
          const expectedResult = data.filter((d: any) => fn(d));
          expect(result).toEqual(expectedResult.length > 0 ? expectedResult : null);
        });
      }
    });

    describe('match modes (objects)', () => {
      const data = augmentedSuperUsers('cel');
      for (const [name, mm, fn] of matchModeTests.objects) {
        const query = transformQuery(genObjectsMatchQuery(mm), {
          ruleProcessor: r => ({ ...r, field: `item.${r.field}` }),
        });
        test(name, async () => {
          const cel = formatQuery(query, { format: 'cel', parseNumbers: true });
          const result = await celEvaluator({ data, cel, typemap: augmentedTypemap });
          const expectedResult = data.filter(fn);
          expect(result).toEqual(expectedResult.length > 0 ? expectedResult : null);
        });
      }
    });
    describe('regex', () => {
      const data = superUsers('cel');
      for (const [name, operator, value, regexFlags, hit] of [
        ['matches', 'matches', '^[BS]', undefined, true],
        ['matches (flags)', 'matches', '^[bs]', 'i', true],
        ['doesNotMatch', 'doesNotMatch', '^[BS]', undefined, false],
      ] as const) {
        test(name, async () => {
          const q = {
            combinator: 'and',
            rules: [{ field: 'item.firstName', operator, value, regexFlags }],
          };
          const cel = formatQuery(q, 'cel');
          const result = await celEvaluator({ data, cel, typemap });
          // oxlint-disable-next-line typescript/no-explicit-any
          const expected = data.filter((d: any) => /^[BS]/.test(d.firstName) === hit);
          expect(result).toEqual(expected.length > 0 ? expected : null);
        });
      }
    });
  });
}
