import type {
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleType,
  FullField,
  OptionGroup,
  ValueSources,
  RuleType,
} from '../../types';
import { formatQuery } from '../formatQuery';
import { isRuleGroup } from '../isRuleGroup';
import { toFullOption } from '../optGroupUtils';
import { parseMongoDB } from './parseMongoDB';

const emptyRuleGroup: DefaultRuleGroupType = { combinator: 'and', rules: [] };

describe('valueSource: "value"', () => {
  it('handles basic boolean operations', () => {
    expect(
      parseMongoDB({
        $or: [
          { f1: null },
          { f1: { $ne: null } },
          { f1: { $not: { $eq: 'Test' } } },
          { $not: { f1: 'Test' } },
          { $not: { f1: { $eq: 'Test' } } },
          { f1: 'Test' },
          { f1: 'Test', f2: 'Test2' },
          { f1: { $eq: 'Test' } },
          { f1: { $ne: 'Test' } },
          { f1: { $gt: 1214 } },
          { f1: { $gte: 1214 } },
          { f1: { $lt: 1214 } },
          { f1: { $lte: 1214 } },
          { f1: { $gt: 'Test', $lt: 'Test2' } },
          { f1: { $gt: 12, $lt: 14 } },
          { f1: { $gt: true, $lt: false } },
          { f1: { $gte: 'Test', $lte: 'Test2' } },
          { f1: { $gte: 12, $lte: 14 } },
          { f1: { $gte: true, $lte: false } },
          { f1: { $gte: 12, $lt: 14 } },
          { $expr: { $eq: ['$f1', 'Test'] } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        { field: 'f1', operator: 'null', value: null },
        { field: 'f1', operator: 'notNull', value: null },
        { field: 'f1', operator: '!=', value: 'Test' },
        { field: 'f1', operator: '!=', value: 'Test' },
        { field: 'f1', operator: '!=', value: 'Test' },
        { field: 'f1', operator: '=', value: 'Test' },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '=', value: 'Test' },
            { field: 'f2', operator: '=', value: 'Test2' },
          ],
        },
        { field: 'f1', operator: '=', value: 'Test' },
        { field: 'f1', operator: '!=', value: 'Test' },
        { field: 'f1', operator: '>', value: 1214 },
        { field: 'f1', operator: '>=', value: 1214 },
        { field: 'f1', operator: '<', value: 1214 },
        { field: 'f1', operator: '<=', value: 1214 },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>', value: 'Test' },
            { field: 'f1', operator: '<', value: 'Test2' },
          ],
        },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>', value: 12 },
            { field: 'f1', operator: '<', value: 14 },
          ],
        },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>', value: true },
            { field: 'f1', operator: '<', value: false },
          ],
        },
        { field: 'f1', operator: 'between', value: 'Test,Test2' },
        { field: 'f1', operator: 'between', value: '12,14' },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>=', value: true },
            { field: 'f1', operator: '<=', value: false },
          ],
        },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>=', value: 12 },
            { field: 'f1', operator: '<', value: 14 },
          ],
        },
        { field: 'f1', operator: '=', value: 'Test' },
      ],
    });
  });

  it('handles substring operations', () => {
    expect(
      parseMongoDB({
        $or: [
          { f1: { $regex: '^Test' } },
          { f1: { $regex: 'Test$' } },
          { f1: { $regex: 'Test' } },
          { f1: { $regex: 'T' } },
          { f1: { $regex: /^Test/ } },
          { f1: { $regex: /Test$/ } },
          { f1: { $regex: /Test/ } },
          { f1: { $not: { $regex: '^Test' } } },
          { f1: { $not: { $regex: 'Test$' } } },
          { f1: { $not: { $regex: 'Test' } } },
          { $not: { f1: { $regex: '^Test' } } },
          { $not: { f1: { $regex: 'Test$' } } },
          { $not: { f1: { $regex: 'Test' } } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        { field: 'f1', operator: 'beginsWith', value: 'Test' },
        { field: 'f1', operator: 'endsWith', value: 'Test' },
        { field: 'f1', operator: 'contains', value: 'Test' },
        { field: 'f1', operator: 'contains', value: 'T' },
        { field: 'f1', operator: 'beginsWith', value: 'Test' },
        { field: 'f1', operator: 'endsWith', value: 'Test' },
        { field: 'f1', operator: 'contains', value: 'Test' },
        { field: 'f1', operator: 'doesNotBeginWith', value: 'Test' },
        { field: 'f1', operator: 'doesNotEndWith', value: 'Test' },
        { field: 'f1', operator: 'doesNotContain', value: 'Test' },
        { field: 'f1', operator: 'doesNotBeginWith', value: 'Test' },
        { field: 'f1', operator: 'doesNotEndWith', value: 'Test' },
        { field: 'f1', operator: 'doesNotContain', value: 'Test' },
      ],
    });
  });

  it('handles "between" and "in" operations', () => {
    expect(
      parseMongoDB({
        $or: [
          { $and: [{ f1: { $gte: 'Test' } }, { f1: { $lte: 'Test2' } }] },
          { $and: [{ f1: { $gte: 'Test,Comma' } }, { f1: { $lte: 'Test2' } }] },
          { $and: [{ f1: { $gte: 12 } }, { f1: { $lte: 14 } }] },
          { $and: [{ f1: { $lte: 14 } }, { f1: { $gte: 12 } }] },
          { $and: [{ f1: { $gte: false } }, { f1: { $lte: true } }] },
          { $and: [{ f1: { $gte: 14 } }, { f1: { $lte: 12 } }] },
          { f1: { $gte: 'Test', $lte: 'Test2' } },
          { f1: { $gte: 'Test,Comma', $lte: 'Test2' } },
          { f1: { $gte: 12, $lte: 14 } },
          { f1: { $gte: false, $lte: true } },
          { $or: [{ f1: { $lt: 'Test' } }, { f1: { $gt: 'Test2' } }] },
          { $or: [{ f1: { $lt: 'Test,Comma' } }, { f1: { $gt: 'Test2' } }] },
          { $or: [{ f1: { $lt: 12 } }, { f1: { $gt: 14 } }] },
          { $or: [{ f1: { $gt: 14 } }, { f1: { $lt: 12 } }] },
          { $or: [{ f1: { $lt: false } }, { f1: { $gt: true } }] },
          { $or: [{ f1: { $lt: 14 } }, { f1: { $gt: 12 } }] },
          { $not: { f1: { $gte: 'Test', $lte: 'Test2' } } },
          { $not: { f1: { $gte: 'Test,Comma', $lte: 'Test2' } } },
          { $not: { f1: { $gte: 12, $lte: 14 } } },
          { $not: { f1: { $gte: false, $lte: true } } },
          { f1: { $in: ['Test', 'Test2'] } },
          { f1: { $in: ['Te,st', 'Test2'] } },
          { f1: { $in: [12, 14] } },
          { f1: { $in: [true, false] } },
          { f1: { $nin: ['Test', 'Test2'] } },
          { f1: { $nin: [12, 14] } },
          { f1: { $nin: [true, false] } },
          { f1: { $not: { $gt: 14, $gte: 12 } } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        { field: 'f1', operator: 'between', value: 'Test,Test2' },
        { field: 'f1', operator: 'between', value: String.raw`Test\,Comma,Test2` },
        { field: 'f1', operator: 'between', value: '12,14' },
        { field: 'f1', operator: 'between', value: '12,14' },
        { field: 'f1', operator: 'between', value: 'false,true' },
        {
          combinator: 'and',
          rules: [
            { field: 'f1', operator: '>=', value: 14 },
            { field: 'f1', operator: '<=', value: 12 },
          ],
        },
        { field: 'f1', operator: 'between', value: 'Test,Test2' },
        { field: 'f1', operator: 'between', value: String.raw`Test\,Comma,Test2` },
        { field: 'f1', operator: 'between', value: '12,14' },
        { field: 'f1', operator: 'between', value: 'false,true' },
        { field: 'f1', operator: 'notBetween', value: 'Test,Test2' },
        { field: 'f1', operator: 'notBetween', value: String.raw`Test\,Comma,Test2` },
        { field: 'f1', operator: 'notBetween', value: '12,14' },
        { field: 'f1', operator: 'notBetween', value: '12,14' },
        { field: 'f1', operator: 'notBetween', value: 'false,true' },
        {
          combinator: 'or',
          rules: [
            { field: 'f1', operator: '<', value: 14 },
            { field: 'f1', operator: '>', value: 12 },
          ],
        },
        { field: 'f1', operator: 'notBetween', value: 'Test,Test2' },
        { field: 'f1', operator: 'notBetween', value: String.raw`Test\,Comma,Test2` },
        { field: 'f1', operator: 'notBetween', value: '12,14' },
        { field: 'f1', operator: 'notBetween', value: 'false,true' },
        { field: 'f1', operator: 'in', value: 'Test,Test2' },
        { field: 'f1', operator: 'in', value: String.raw`Te\,st,Test2` },
        { field: 'f1', operator: 'in', value: '12,14' },
        { field: 'f1', operator: 'in', value: 'true,false' },
        { field: 'f1', operator: 'notIn', value: 'Test,Test2' },
        { field: 'f1', operator: 'notIn', value: '12,14' },
        { field: 'f1', operator: 'notIn', value: 'true,false' },
        {
          combinator: 'and',
          not: true,
          rules: [
            { field: 'f1', operator: '>', value: 14 },
            { field: 'f1', operator: '>=', value: 12 },
          ],
        },
      ],
    });
  });
});

describe('valueSource: "field"', () => {
  it('handles basic boolean operators', () => {
    expect(
      parseMongoDB({
        $or: [
          { $expr: { $eq: ['$f1', '$f2'] } },
          { $expr: { $ne: ['$f1', '$f2'] } },
          { $expr: { $gt: ['$f1', '$f2'] } },
          { $expr: { $gte: ['$f1', '$f2'] } },
          { $expr: { $lt: ['$f1', '$f2'] } },
          { $expr: { $lte: ['$f1', '$f2'] } },
          { $not: { $expr: { $eq: ['$f1', '$f2'] } } },
        ],
      })
    ).toEqual({
      combinator: 'or',
      rules: [
        { field: 'f1', operator: '=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '!=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '>', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '>=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '<', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '<=', value: 'f2', valueSource: 'field' },
        { field: 'f1', operator: '!=', value: 'f2', valueSource: 'field' },
      ],
    });
  });

  it('handles "in" operations', () => {
    expect(parseMongoDB({ $or: [{ $expr: { $in: ['$f1', ['$f2', '$f3']] } }] })).toEqual({
      combinator: 'or',
      rules: [{ field: 'f1', operator: 'in', value: 'f2,f3', valueSource: 'field' }],
    });
    const rule = { $expr: { $in: ['$f1', ['$f2', '$f3']] } };
    const fields = ['f1', 'f2', 'f3'].map(name => ({ name, label: name }));
    const getValueSources = (): ValueSources => ['value', 'field'];
    for (const listsAsArrays of [true, false]) {
      const opts = { fields, getValueSources, listsAsArrays };
      expect(parseMongoDB(rule, opts).rules).toHaveLength(1);
      expect(parseMongoDB(rule, { ...opts, fields: fields.slice(0, 2) }).rules).toEqual([]);
    }
  });

  describe('without $expr (#1190)', () => {
    const wrap = (...rules: DefaultRuleGroupType['rules']): DefaultRuleGroupType => ({
      combinator: 'and',
      rules,
    });
    const f1 = { field: 'f1', valueSource: 'field' } as const;

    it('round-trips comparisons and ranges', () => {
      const rules: DefaultRuleType[] = [
        ...(['=', '!=', '<', '<=', '>', '>='] as const).map(operator => ({
          ...f1,
          operator,
          value: 'a.b',
        })),
        { ...f1, operator: 'between', value: ['f2', 'f3'] },
        { ...f1, operator: 'notBetween', value: ['f2', 'f3'] },
      ];
      for (const query of [
        ...rules.map(r => wrap(r)),
        wrap(...rules),
        { combinator: 'or', rules },
        wrap({ combinator: 'or', not: true, rules }),
      ] as DefaultRuleGroupType[]) {
        const mongo = formatQuery(query, 'mongodb_query');
        expect(parseMongoDB(mongo, { listsAsArrays: true })).toEqual(
          query.rules.length === 1 && 'rules' in query.rules[0] ? wrap(...query.rules) : query
        );
      }
      expect(parseMongoDB({ $gte: ['$f1', '$f2'], $lte: ['$f1', '$f3'], f4: 1 })).toEqual(
        wrap(
          { ...f1, operator: 'between', value: 'f2,f3' },
          { field: 'f4', operator: '=', value: 1 }
        )
      );
    });

    it('combines ranges within $and/$or', () => {
      expect(parseMongoDB({ $and: [{ $lte: ['$f1', '$f3'] }, { $gte: ['$f1', '$f2'] }] })).toEqual(
        wrap({ ...f1, operator: 'between', value: 'f2,f3' })
      );
      expect(parseMongoDB({ $gte: ['$f1', '$f2'], $lte: ['$f4', '$f3'] })).toEqual(
        wrap(
          { ...f1, operator: '>=', value: 'f2' },
          { field: 'f4', operator: '<=', value: 'f3', valueSource: 'field' }
        )
      );
    });

    it('validates fields', () => {
      const fields = ['f1', 'f2'].map(name => ({ name, label: name }));
      const query = {
        $and: [
          { $eq: ['$f1', '$f2'] },
          { $eq: ['$f1', '$f3'] },
          { $eq: ['$f3', '$f1'] },
          { $eq: ['$f1', '$f1'] },
          { $gte: ['$f1', '$f2'], $lte: ['$f1', '$f3'] },
        ],
      };
      expect(parseMongoDB(query, { fields })).toEqual(wrap());
      expect(parseMongoDB(query, { fields, getValueSources: () => ['value', 'field'] })).toEqual(
        wrap({ ...f1, operator: '=', value: 'f2' })
      );
    });

    it('drops invalid ranges entirely', () => {
      const fields = ['f1', 'f2'].map(name => ({ name, label: name }));
      const opts = { fields, getValueSources: (): ValueSources => ['value', 'field'] };
      const range = { $gte: ['$f1', '$f3'], $lte: ['$f1', '$f2'] };
      const notRange = { $or: [{ $lt: ['$f1', '$f3'] }, { $gt: ['$f1', '$f2'] }] };
      for (const query of [range, notRange, { $nor: [range] }]) {
        expect(parseMongoDB(query, opts)).toEqual(wrap());
      }
    });

    it('never keeps only one bound of a split range', () => {
      const fields = ['f1', 'f2'].map(name => ({ name, label: name }));
      const opts = { fields, getValueSources: (): ValueSources => ['value', 'field'] };
      const lower = { $gte: ['$f1', '$f3'] };
      const upper = { $lte: ['$f1', '$f2'] };
      for (const $and of [
        [lower, upper],
        [upper, lower],
        [{ $expr: lower }, { $expr: upper }],
      ]) {
        for (const query of [{ $and }, { $nor: [{ $and }] }, { $not: { $and } }]) {
          expect(parseMongoDB(query, opts)).toEqual(wrap());
        }
      }
    });

    it('keeps both bounds of a range if only "between"/"notBetween" is disallowed', () => {
      const getValueSources = (_field: string, operator: string): ValueSources =>
        /between/i.test(operator) ? ['value'] : ['value', 'field'];
      const fields = ['f1', 'f2', 'f3'].map(name => ({ name, label: name }));
      const opts = { fields, getValueSources };
      const [gte, lte] = [{ $gte: ['$f1', '$f2'] }, { $lte: ['$f1', '$f3'] }];
      const [lt, gt] = [{ $lt: ['$f1', '$f2'] }, { $gt: ['$f1', '$f3'] }];
      const and = wrap(
        { ...f1, operator: '>=', value: 'f2' },
        { ...f1, operator: '<=', value: 'f3' }
      );
      const or = {
        combinator: 'or',
        rules: [
          { ...f1, operator: '<', value: 'f2' },
          { ...f1, operator: '>', value: 'f3' },
        ],
      };
      for (const [query, group] of [
        [{ $and: [gte, lte] }, and],
        [{ $and: [{ $expr: gte }, { $expr: lte }] }, and],
        [{ ...gte, ...lte }, and],
        [{ $or: [lt, gt] }, or],
        [{ $or: [{ $expr: lt }, { $expr: gt }] }, or],
      ]) {
        expect(parseMongoDB(query, opts)).toEqual(group as DefaultRuleGroupType);
        expect(parseMongoDB({ $nor: [query] }, opts)).toEqual({
          ...(group as DefaultRuleGroupType),
          not: true,
        });
        // One invalid bound
        expect(parseMongoDB(query, { ...opts, fields: fields.slice(0, 2) })).toEqual(wrap());
      }
    });

    it('keeps match-all clauses of $or as empty groups', () => {
      const ne = { $expr: { $ne: ['$f1', '$f2'] } };
      const rule = { ...f1, operator: '!=', value: 'f2' };
      for (const matchAll of [
        {},
        { $expr: true },
        { $comment: 'x' },
        { $expr: true, $comment: 'x' },
        { $and: [{ $expr: true }, {}] },
      ]) {
        expect(parseMongoDB({ $or: [matchAll, ne] })).toEqual({
          combinator: 'or',
          rules: [wrap(), rule],
        });
        // Nested
        expect(parseMongoDB({ $or: [ne, { $or: [matchAll] }] })).toEqual({
          combinator: 'or',
          rules: [rule, { combinator: 'or', rules: [wrap()] }],
        });
      }
      const query: DefaultRuleGroupType = {
        combinator: 'or',
        rules: [{ field: 'a', operator: '=', value: 1 }, wrap()],
      };
      expect(parseMongoDB(formatQuery(query, 'mongodb_query'))).toEqual(query);
    });

    it('ignores $or, $nor, and $not with unsupported conditions', () => {
      const f = { field: 'f', operator: '=', value: 1 };
      for (const unsupported of [
        { $where: 'this.f1.includes(this.f2)' },
        { $gte: ['$f1', '$f2'], $lte: ['$f1', 5] },
        { $expr: { $eq: ['$f1', '$$NOW'] } },
        { $expr: { $eq: ['$$ROOT.f1', 1] } },
        { $expr: { $in: ['$f1', ['$f2', 1]] } },
        { $expr: { $eq: ['$f1', { $abs: '$f2' }] } },
        { $expr: { $cmp: ['$f1', '$f2'] } },
        { c: { $size: 2 } },
        { c: { $exists: true } },
        { c: { $gt: 1, $size: 2 } },
        { c: { $not: { $size: 2 } } },
        { c: { $not: { $gt: 1, $size: 2 } } },
        { c: { $not: /x/ } },
        { c: { $in: 5 } },
        { c: { $nin: 5 } },
        { c: { $regex: null } },
        { c: { $gt: 1, $options: 'i' } },
        { c: {} },
        { c: { d: 1 } },
        { c: [1] },
        { c: new Date(0) },
        { c: /x/ },
        { $expr: null },
        { $expr: false },
        { $and: [] },
        { $or: [1] },
        { $nor: {} },
      ]) {
        const and = { $and: [{ $eq: ['$f1', '$f2'] }, unsupported] };
        for (const query of [
          { $or: [{ a: 1 }, unsupported] },
          { $or: [{ a: 1 }, and] },
          { $nor: [and] },
          { $not: and },
          { $or: [{ a: 1 }, { $nor: [and] }] },
        ]) {
          expect(parseMongoDB({ $and: [query, { f: 1 }] }).rules).toEqual([f]);
        }
        expect(
          parseMongoDB({ $and: [{ $or: [{ f: 1 }, { f: 1 }] }, unsupported] }).rules
        ).toContainEqual({ combinator: 'or', rules: [f, f] });
      }
      expect(parseMongoDB({ $or: [{ f: 1, $comment: 'x' }, { f: 1 }] }).rules).toEqual([f, f]);
    });

    it('ignores field-level $not with unsupported conditions', () => {
      expect(parseMongoDB({ c: { $not: { $gt: 1, $size: 2 } } })).toEqual(wrap());
      expect(parseMongoDB({ c: { $lt: 9, $not: { $gt: 1, $size: 2 } } })).toEqual(
        wrap({ field: 'c', operator: '<', value: 9 })
      );
    });

    it('ignores $or with operands rejected by getExpression', () => {
      const $or = [{ a: 1 }, { $expr: { $eq: ['$f1', { $abs: '$f2' }] } }];
      expect(parseMongoDB({ $or }, { getExpression: () => null })).toEqual(wrap());
      expect(
        parseMongoDB(
          { $or },
          {
            fields: ['a', 'f1'].map(name => ({ name, label: name })),
            getExpression: (_node, ctx) =>
              ctx.fieldExists('f1') && ctx.fieldExists('f2')
                ? { kind: 'field', field: 'f2' }
                : null,
          }
        )
      ).toEqual(wrap());
    });

    it('ignores variables compared to expressions', () => {
      const e = { $abs: '$f2' };
      const getExpression = () => ({ kind: 'field', field: 'f2' }) as const;
      for (const $expr of [
        { $gt: ['$$NOW', e] },
        { $gt: [e, '$$NOW'] },
        { $and: [{ $gte: ['$$NOW', e] }, { $lte: ['$$NOW', e] }] },
        { $or: [{ $lt: ['$$NOW', e] }, { $gt: ['$$NOW', e] }] },
      ]) {
        expect(parseMongoDB({ $expr }, { getExpression })).toEqual(wrap());
        expect(parseMongoDB({ $or: [{ a: 1 }, { $expr }] }, { getExpression })).toEqual(wrap());
      }
    });

    it('accepts RegExp-like objects from other realms', () => {
      const $regex = Object.create({ source: '^x' });
      expect(parseMongoDB({ f: { $regex } })).toEqual(
        wrap({ field: 'f', operator: 'beginsWith', value: 'x' })
      );
    });

    it('ignores $or with invalid fields', () => {
      const fields = [{ name: 'f', label: 'f' }];
      for (const invalid of [
        1,
        null,
        { $gt: 1 },
        { $in: [1] },
        { $nin: [1] },
        { $regex: 'x' },
        { $not: { $gt: 1 } },
      ]) {
        expect(parseMongoDB({ $or: [{ f: 1 }, { g: invalid }] }, { fields })).toEqual(wrap());
      }
    });

    it('allows custom operators to handle otherwise unsupported conditions', () => {
      const custom = (field: string) => ({ field, operator: '=', value: 'custom' });
      const additionalOperators = { $not: custom, $size: custom };
      const { $not, $size } = additionalOperators;
      const rules = [
        { field: 'a', operator: '=', value: 1 },
        { field: 'c', operator: '=', value: 'custom' },
      ];
      expect(
        parseMongoDB(
          { $or: [{ a: 1 }, { c: { $not: { $exists: true } } }] },
          { additionalOperators: { $not } }
        )
      ).toEqual({ combinator: 'or', rules });
      expect(
        parseMongoDB({ $or: [{ a: 1 }, { c: { $size: 2 } }] }, { additionalOperators: { $size } })
      ).toEqual({ combinator: 'or', rules });
    });

    it('supports ranges and lists within $expr', () => {
      const between = {
        $and: [{ $expr: { $gte: ['$f1', '$f2'] } }, { $expr: { $lte: ['$f1', '$f3'] } }],
      };
      expect(parseMongoDB(between)).toEqual(wrap({ ...f1, operator: 'between', value: 'f2,f3' }));
      const fields = ['f1', 'f2'].map(name => ({ name, label: name }));
      expect(
        parseMongoDB(
          { $expr: { $in: ['$f1', ['$f2']] } },
          { fields, getValueSources: () => ['field'] }
        )
      ).toEqual(wrap({ ...f1, operator: 'in', value: 'f2' }));
      expect(parseMongoDB({ $expr: { $nin: ['$f1', ['$f2']] } })).toEqual(
        wrap({ ...f1, operator: 'notIn', value: 'f2' })
      );
    });

    it('ignores other operands', () => {
      for (const operands of [
        ['$f1', 1],
        ['$f1', 'f2'],
        ['$f1', '$$v'],
        ['$f1', '$'],
        ['$f1'],
        ['$f1', '$f2', '$f3'],
        '$f1',
        null,
      ]) {
        expect(parseMongoDB({ $and: [{ $eq: operands }, { f: 1 }] })).toEqual(
          wrap({ field: 'f', operator: '=', value: 1 })
        );
      }
      expect(parseMongoDB({ $cmp: ['$f1', '$f2'] })).toEqual(wrap());
      expect(parseMongoDB({ constructor: 1 }).rules).toEqual([
        { field: 'constructor', operator: '=', value: 1 },
      ]);
    });
  });
});

it('reverses formatQuery string-match regexes', () => {
  const wrap = (rule: DefaultRuleType): DefaultRuleGroupType => ({
    combinator: 'and',
    rules: [rule],
  });
  expect(parseMongoDB({ f: { $regex: '^a$' } })).toEqual(
    wrap({ field: 'f', operator: '=', value: 'a' })
  );
  expect(parseMongoDB({ f: { $not: { $regex: '^a$' } } })).toEqual(
    wrap({ field: 'f', operator: '!=', value: 'a' })
  );
  expect(parseMongoDB({ f: { $regex: String.raw`^a\.b` } })).toEqual(
    wrap({ field: 'f', operator: 'beginsWith', value: 'a.b' })
  );
  // Real regex syntax kept as-is
  expect(parseMongoDB({ f: { $regex: 'a.b' } })).toEqual(
    wrap({ field: 'f', operator: 'contains', value: 'a.b' })
  );
  const ops: DefaultOperatorName[] = [
    'contains',
    'beginsWith',
    'endsWith',
    'doesNotContain',
    'doesNotBeginWith',
    'doesNotEndWith',
  ];
  for (const operator of ops) {
    for (const value of ['Stev', 'a.b', '(a|b)*[x]{2}?+^$y', 'x-y/z', 'a\\']) {
      const q = wrap({ field: 'f', operator, value });
      expect(parseMongoDB(formatQuery(q, 'mongodb_query'))).toEqual(q);
    }
  }
});

it('parses MongoDB as string', () => {
  expect(parseMongoDB(JSON.stringify({ $and: [{ f1: 12 }, { f2: 14 }] }))).toEqual({
    combinator: 'and',
    rules: [
      { field: 'f1', operator: '=', value: 12 },
      { field: 'f2', operator: '=', value: 14 },
    ],
  });
});

it('validates fields', () => {
  const getValueSources = (field: string): ValueSources =>
    field === 'f4' ? ['field'] : ['value', 'field'];
  const fields: FullField[] = [
    { name: 'f1', label: 'Field 1', c: '1or2', comparator: 'c' },
    { name: 'f2', label: 'Field 2', c: '1or2', comparator: 'c' },
    { name: 'f3', label: 'Field 3', c: '3', comparator: 'c' },
    { name: 'f4', label: 'Field 4', c: '4', comparator: 'c' },
  ].map(o => toFullOption(o));
  const fieldsAsOptGroup = [
    { label: 'OptGroup', options: fields },
  ] satisfies OptionGroup<FullField>[];
  const fieldsAsObject: Record<string, FullField> = {};
  for (const f of fields) {
    fieldsAsObject[f.name] = f;
  }
  const mongoDbRulesForFields = {
    $and: [
      // This one should pass...
      { $expr: { $eq: ['$f1', '$f2'] } },
      // ...the rest should be ignored as invalid
      { f_missing: null },
      { f_missing: { $ne: null } },
      { f_missing: { $eq: 'Test' } },
      { f_missing: { $ne: 'Test' } },
      { f_missing: { $gt: 'Test' } },
      { f_missing: { $gte: 'Test' } },
      { f_missing: { $lt: 'Test' } },
      { f_missing: { $lte: 'Test' } },
      { f_missing: { $regex: 'Test' } },
      { f_missing: { $regex: '^Test' } },
      { f_missing: { $regex: 'Test$' } },
      { $expr: { $eq: ['$f1', '$f3'] } },
      { $expr: { $eq: ['$f1', '$f1'] } },
      { $expr: { $eq: ['$f4', '$Test'] } },
      { $expr: { $eq: ['$f_missing', '$Test'] } },
      { $expr: { $in: ['$f1', ['$f2', '$f3']] } },
    ],
  };
  const ruleGroupForFields: DefaultRuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f1', operator: '=', value: 'f2', valueSource: 'field' }],
  };

  expect(parseMongoDB(mongoDbRulesForFields, { getValueSources, fields })).toEqual(
    ruleGroupForFields
  );
  expect(
    parseMongoDB(mongoDbRulesForFields, { getValueSources, fields: fieldsAsOptGroup })
  ).toEqual(ruleGroupForFields);
  expect(parseMongoDB(mongoDbRulesForFields, { getValueSources, fields: fieldsAsObject })).toEqual(
    ruleGroupForFields
  );
});

it('ignores invalid stuff', () => {
  expect(parseMongoDB('Test')).toEqual(emptyRuleGroup);
  expect(parseMongoDB('"Test"')).toEqual(emptyRuleGroup);
  expect(parseMongoDB('0')).toEqual(emptyRuleGroup);
  expect(parseMongoDB({ f1: {} })).toEqual(emptyRuleGroup);
  expect(parseMongoDB({ $and: ['Test'] })).toEqual(emptyRuleGroup);
  expect(parseMongoDB({ $and: [{}, {}] })).toEqual(emptyRuleGroup);
  expect(parseMongoDB({ $or: ['Test'] })).toEqual(emptyRuleGroup);
  expect(parseMongoDB({ $expr: { $eq: 'invalid' } })).toEqual(emptyRuleGroup);
});

it('translates lists as arrays', () => {
  expect(
    parseMongoDB(
      {
        $and: [
          { f1: { $gte: 12, $lte: 14 } },
          { f1: { $in: [12, 14] } },
          { f1: { $nin: [12, 14] } },
          { $and: [{ f1: { $gte: 12 } }, { f1: { $lte: 14 } }] },
          { $and: [{ f1: { $lte: 14 } }, { f1: { $gte: 12 } }] },
          { $or: [{ f1: { $gt: 14 } }, { f1: { $lt: 12 } }] },
          { $or: [{ f1: { $lt: 12 } }, { f1: { $gt: 14 } }] },
        ],
      },
      { listsAsArrays: true }
    )
  ).toEqual({
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'between', value: [12, 14] },
      { field: 'f1', operator: 'in', value: [12, 14] },
      { field: 'f1', operator: 'notIn', value: [12, 14] },
      { field: 'f1', operator: 'between', value: [12, 14] },
      { field: 'f1', operator: 'between', value: [12, 14] },
      { field: 'f1', operator: 'notBetween', value: [12, 14] },
      { field: 'f1', operator: 'notBetween', value: [12, 14] },
    ],
  });
});

it('handles custom operators', () => {
  expect(
    parseMongoDB(
      {
        $and: [
          { f1: { $gte: 12, $lte: 14 } },
          { f1: 26 },
          { f2: { $x: {} } },
          { f2: { $x: {}, $y: { f1: 12 } } },
          { f2: { $y: [{ f1: 12 }, { f1: 14 }] } },
        ],
      },
      {
        additionalOperators: {
          $x: field => ({ field, operator: '=', value: 'x' }),
          $y: field => ({ field, operator: '=', value: 'y' }),
        },
      }
    )
  ).toEqual({
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'between', value: '12,14' },
      { field: 'f1', operator: '=', value: 26 },
      { field: 'f2', operator: '=', value: 'x' },
      {
        combinator: 'and',
        rules: [
          { field: 'f2', operator: '=', value: 'x' },
          { field: 'f2', operator: '=', value: 'y' },
        ],
      },
      { field: 'f2', operator: '=', value: 'y' },
    ],
  });
});

it('prevents operator negation', () => {
  expect(
    parseMongoDB(
      {
        $and: [
          { f1: { $not: { $eq: 'Test' } } },
          { $not: { f1: 'Test' } },
          { $not: { f1: { $eq: 'Test' } } },
        ],
      },
      { preventOperatorNegation: true }
    )
  ).toEqual({
    combinator: 'and',
    rules: [
      { combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'Test' }], not: true },
      { combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'Test' }], not: true },
      { combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'Test' }], not: true },
    ],
  });
});

it('generates query with independent combinators', () => {
  expect(parseMongoDB({ f1: 'Test', f2: 'Test' }, { independentCombinators: true })).toEqual({
    rules: [
      { field: 'f1', operator: '=', value: 'Test' },
      'and',
      { field: 'f2', operator: '=', value: 'Test' },
    ],
  });
});

it('generates IDs', () => {
  expect(parseMongoDB({ firstName: 'Steve' }, { generateIDs: true })).toEqual(
    expect.objectContaining({
      id: expect.any(String),
      combinator: 'and',
      rules: [{ id: expect.any(String), field: 'firstName', operator: '=', value: 'Steve' }],
    })
  );
});

it('handles empty options object', () => {
  expect(parseMongoDB({ f1: 1 }, {})).toEqual({
    combinator: 'and',
    rules: [{ field: 'f1', operator: '=', value: 1 }],
  });
});

describe('matches/doesNotMatch', () => {
  const fields: FullField[] = [
    toFullOption({
      name: 'f',
      label: 'F',
      operators: [
        { name: 'matches', label: 'M' },
        { name: 'contains', label: 'C' },
      ],
    }),
  ];
  it('parses $regex as matches when opted in', () => {
    expect(
      parseMongoDB(
        {
          $and: [
            { f: { $regex: 'a.b', $options: 'gi' } },
            { f: { $not: { $regex: '^x+$' } } },
            { f: /y/im },
            { f: { $regex: 'plain' } },
            { f: { $regex: '^pre' } },
            { f: { $regex: 'suf$' } },
            { f: { $regex: '^eq$' } },
          ],
        },
        { fields }
      )
    ).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f', operator: 'matches', value: 'a.b', regexFlags: 'i' },
        { field: 'f', operator: 'doesNotMatch', value: '^x+$' },
        { field: 'f', operator: 'matches', value: 'y', regexFlags: 'im' },
        { field: 'f', operator: 'contains', value: 'plain' },
        { field: 'f', operator: 'beginsWith', value: 'pre' },
        { field: 'f', operator: 'endsWith', value: 'suf' },
        { field: 'f', operator: '=', value: 'eq' },
      ],
    });
  });
  it('drops invalid fields / keeps legacy when not opted in', () => {
    expect(
      parseMongoDB(
        { f: { $regex: 'a.b' } },
        { parseRegex: true, fields: [{ name: 'g', label: 'G' }] }
      )
    ).toEqual(emptyRuleGroup);
    expect(parseMongoDB({ f: { $regex: '^a.b', $options: 'i' } })).toEqual({
      combinator: 'and',
      rules: [{ field: 'f', operator: 'beginsWith', value: 'a.b' }],
    });
    expect(
      parseMongoDB(
        { f: { $regex: '^pre' }, g: { $regex: 'suf$' }, h: { $regex: '^eq$' } },
        { parseRegex: true }
      )
    ).toEqual({
      combinator: 'and',
      rules: [
        { field: 'f', operator: 'beginsWith', value: 'pre' },
        { field: 'g', operator: 'endsWith', value: 'suf' },
        { field: 'h', operator: '=', value: 'eq' },
      ],
    });
  });
  it('round-trips formatQuery "mongodb_query" output', () => {
    for (const value of ['a.b', '^(a|b)$', 'x/y+']) {
      for (const operator of ['matches', 'doesNotMatch'] as const) {
        const q: DefaultRuleGroupType = {
          combinator: 'and',
          rules: [{ field: 'f', operator, value, regexFlags: 'im' }],
        };
        expect(parseMongoDB(formatQuery(q, 'mongodb_query'), { parseRegex: true })).toEqual(q);
      }
    }
  });
});

describe('$nor (#1135)', () => {
  it('round-trips negated groups', () => {
    const query: DefaultRuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'a', operator: '=', value: 'x' },
        {
          combinator: 'or',
          not: true,
          rules: [
            { field: 'b', operator: '=', value: 'y' },
            { field: 'c', operator: '=', value: 'z' },
          ],
        },
      ],
    };
    expect(parseMongoDB(formatQuery(query, 'mongodb_query'))).toEqual(query);
  });

  it('parses $nor variants', () => {
    const b = { field: 'b', operator: '=', value: 'y' };
    const c = { field: 'c', operator: '=', value: 'z' };
    expect(parseMongoDB({ $nor: [{ b: 'y' }] })).toEqual({
      combinator: 'and',
      not: true,
      rules: [b],
    });
    expect(parseMongoDB({ a: 'x', $nor: [{ b: 'y' }] })).toEqual({
      combinator: 'and',
      rules: [
        { field: 'a', operator: '=', value: 'x' },
        { combinator: 'and', not: true, rules: [b] },
      ],
    });
    expect(parseMongoDB({ $nor: [{ b: 'y' }, { c: 'z' }] })).toEqual({
      combinator: 'or',
      not: true,
      rules: [b, c],
    });
    expect(parseMongoDB({ $nor: [{ $nor: [{ b: 'y' }, { c: 'z' }] }] })).toEqual({
      combinator: 'and',
      not: true,
      rules: [{ combinator: 'or', not: true, rules: [b, c] }],
    });
    for (const $nor of [[], {}, [1], [{ $bogus: 1 }]]) {
      expect(parseMongoDB({ $nor })).toEqual({ combinator: 'and', rules: [] });
    }
  });

  it('treats empty $nor clause as match-all', () => {
    const matchNone = { combinator: 'and', not: true, rules: [{ combinator: 'and', rules: [] }] };
    expect(parseMongoDB({ $nor: [{}, { b: 'y' }] })).toEqual(matchNone);
    expect(parseMongoDB({ $nor: [{}] })).toEqual(matchNone);
    expect(parseMongoDB({ $nor: [{ $expr: true }] })).toEqual(matchNone);
    expect(parseMongoDB({ $nor: [{ b: 'y' }, { $expr: true, $comment: 'x' }] })).toEqual(matchNone);
    expect(parseMongoDB({ $nor: [{ $and: [{ $expr: true }, {}] }] })).toEqual(matchNone);
    expect(parseMongoDB({ $nor: [{ $expr: false }, { b: 'y' }] })).not.toEqual(matchNone);
    expect(parseMongoDB({ $nor: [{ $and: [] }, { b: 'y' }] })).not.toEqual(matchNone);
    expect(parseMongoDB({ $nor: [{ $expr: true, b: 'y' }] })).not.toEqual(matchNone);
    // parse-format-parse
    const once = parseMongoDB({ $nor: [{}] });
    expect(parseMongoDB(formatQuery(once, 'mongodb_query'))).toEqual(matchNone);
  });

  it('treats $not of a match-all condition as match-none', () => {
    const matchNone = { combinator: 'and', not: true, rules: [{ combinator: 'and', rules: [] }] };
    const b = { field: 'b', operator: '=', value: 'y' };
    for (const $not of [{}, { $expr: true }, { $comment: 'x' }, { $and: [{ $expr: true }, {}] }]) {
      expect(parseMongoDB({ $not })).toEqual(matchNone);
      expect(parseMongoDB({ $and: [{ b: 'y' }, { $not }] })).toEqual({
        combinator: 'and',
        rules: [b, matchNone],
      });
      expect(parseMongoDB({ $not: { $not } })).toEqual({
        combinator: 'and',
        not: true,
        rules: [matchNone],
      });
    }
  });

  it('drops unparseable $nor clauses', () => {
    expect(parseMongoDB({ $nor: [{ $bogus: 1 }, { b: 'y' }] })).toEqual({
      combinator: 'and',
      not: true,
      rules: [{ field: 'b', operator: '=', value: 'y' }],
    });
  });
});

it('round-trips "between" values ending in a backslash (#1146)', () => {
  const q = parseMongoDB({ name: { $gte: 'a\\', $lte: 'b' } });
  expect(q.rules[0]).toMatchObject({ operator: 'between', value: String.raw`a\\,b` });
  expect(formatQuery(q, 'sql')).toBe(String.raw`(name between 'a\' and 'b')`);
});

it('decodes line terminators in string-match patterns', () => {
  expect(parseMongoDB({ f: { $regex: String.raw`^a\nb` } }).rules).toEqual([
    { field: 'f', operator: 'beginsWith', value: 'a\nb' },
  ]);
  expect(parseMongoDB({ f: { $regex: /a\nb$/ } }).rules).toEqual([
    { field: 'f', operator: 'endsWith', value: 'a\nb' },
  ]);
});

describe('fields in compact ranges (#1253)', () => {
  const fields = [{ name: 'f1', label: 'f1' }];
  const range = { $gte: 1, $lte: 5 };
  const lower = { field: 'f1', operator: '>=', value: 1 };
  const upper = { field: 'f1', operator: '<=', value: 5 };

  it('ignores ranges of invalid fields', () => {
    expect(parseMongoDB({ f2: range }, { fields }).rules).toEqual([]);
    expect(parseMongoDB({ $or: [{ f2: range }, { f1: 1 }] }, { fields }).rules).toEqual([]);
    expect(parseMongoDB({ f1: range }, { fields }).rules).toEqual([
      { field: 'f1', operator: 'between', value: '1,5' },
    ]);
  });

  it('imports bounds separately if only "between" is disallowed', () => {
    const getValueSources = (_f: string, operator: string): ValueSources =>
      operator === 'between' ? ['field'] : ['value'];
    for (const query of [{ f1: range }, { $and: [{ f1: { $gte: 1 } }, { f1: { $lte: 5 } }] }]) {
      expect(parseMongoDB(query, { fields, getValueSources })).toEqual({
        combinator: 'and',
        rules: [lower, upper],
      });
    }
  });
});

describe('ranges with one invalid bound (#1253)', () => {
  const fields = [{ name: 'f', label: 'f' }];
  const nine = { field: 'f', operator: '=', value: 9 };

  describe.each(['>=', '<=', '>', '<'])('%s disallowed', disallowed => {
    const getValueSources = (_f: string, operator: string): ValueSources =>
      /between/i.test(operator) || operator === disallowed ? ['field'] : ['value'];
    const options = { fields, getValueSources };
    const ranges: Record<string, unknown>[] = disallowed.endsWith('=')
      ? [
          { f: { $gte: 1, $lte: 5 } },
          { $and: [{ f: { $gte: 1 } }, { f: { $lte: 5 } }] },
          { $and: [{ f: { $lte: 5 } }, { f: { $gte: 1 } }] },
        ]
      : [{ $or: [{ f: { $lt: 1 } }, { f: { $gt: 5 } }] }];

    it.each(ranges)('drops all of %j', range => {
      expect(parseMongoDB(range, options).rules).toEqual([]);
      expect(parseMongoDB({ $not: range }, options).rules).toEqual([]);
      expect(parseMongoDB({ $or: [range, { f: 9 }] }, options).rules).toEqual([]);
      expect(parseMongoDB({ $and: [range, { f: 9 }] }, options).rules).toEqual([nine]);
    });
  });

  it.each([
    ['>=', 'between', { f: { $gte: 1, $lte: 5 } }],
    ['<=', 'between', { $and: [{ f: { $gte: 1 } }, { f: { $lte: 5 } }] }],
    ['>', 'notBetween', { $or: [{ f: { $lt: 1 } }, { f: { $gt: 5 } }] }],
  ])('%s disallowed: keeps allowed "%s"', (disallowed, operator, range) => {
    const getValueSources = (_f: string, op: string): ValueSources =>
      op === disallowed ? ['field'] : ['value'];
    expect(parseMongoDB(range, { fields, getValueSources }).rules).toEqual([
      { field: 'f', operator, value: '1,5' },
    ]);
  });

  it.each([
    ['$and', '$gte', '$lte'],
    ['$or', '$lt', '$gt'],
  ] as const)('keeps results of custom handlers in %s', (boolOp, op1, op2) => {
    const custom = (field: string, operator: string, value: unknown): RuleType => ({
      field,
      operator,
      value,
    });
    const additionalOperators = { [op1]: custom, [op2]: custom };
    const getValueSources = (_f: string, op: string): ValueSources =>
      op === '=' ? ['value'] : ['field'];
    const options = { fields, getValueSources, additionalOperators };
    const rules = [
      { field: 'f', operator: op1, value: 1 },
      { field: 'f', operator: op2, value: 5 },
    ];
    const clauses = [{ f: { [op1]: 1 } }, { f: { [op2]: 5 } }];
    expect(parseMongoDB({ [boolOp]: clauses }, options)).toEqual({
      combinator: boolOp.slice(1),
      rules,
    });
  });

  it.each(['$gte', '$lte'])('validates only the built-in bound beside a custom %s', customOp => {
    const custom = (): RuleType => nine;
    const getValueSources = (_f: string, op: string): ValueSources =>
      op === '=' ? ['value'] : ['field'];
    const options = { fields, getValueSources, additionalOperators: { [customOp]: custom } };
    for (const query of [
      { f: { $gte: 1, $lte: 5 } },
      { $and: [{ f: { $gte: 1 } }, { f: { $lte: 5 } }] },
    ]) {
      expect(parseMongoDB(query, options).rules).toEqual([nine]);
    }
  });

  it('drops all of a negated compact range', () => {
    const getValueSources = (_f: string, operator: string): ValueSources =>
      operator === 'between' || operator === '<=' ? ['field'] : ['value'];
    expect(
      parseMongoDB({ f: { $not: { $gte: 1, $lte: 5 } } }, { fields, getValueSources }).rules
    ).toEqual([]);
  });
});

describe('unsupported values (#1254)', () => {
  const g = { field: 'g', operator: '=', value: 1 };
  const bad: [string, unknown][] = [
    ['regex', /^x/],
    ['object', { $abs: '$f2' }],
    ['array', ['$f2']],
  ];

  describe.each(bad)('%s', (_, v) => {
    it.each<[string, Record<string, unknown>]>([
      ['$in', { f1: { $in: [v, 'y'] } }],
      ['$nin', { f1: { $nin: [v] } }],
      ['$expr $eq', { $expr: { $eq: ['$f1', v] } }],
      ['$expr $in', { $expr: { $in: ['$f1', [v, 1]] } }],
      ['$expr $nin', { $expr: { $nin: ['$f1', [v]] } }],
    ])('is ignored in %s', (_1, query) => {
      for (const listsAsArrays of [false, true]) {
        expect(parseMongoDB(query, { listsAsArrays }).rules).toEqual([]);
        expect(parseMongoDB({ $or: [query, { g: 1 }] }, { listsAsArrays }).rules).toEqual([]);
        expect(parseMongoDB({ $nor: [query, { g: 1 }] }, { listsAsArrays })).toEqual({
          combinator: 'and',
          not: true,
          rules: [g],
        });
        expect(parseMongoDB({ $and: [query, { g: 1 }] }, { listsAsArrays }).rules).toEqual([g]);
      }
    });

    it.each<[string, Record<string, unknown>, string]>([
      ['compact', { f1: { $gte: v, $lte: 5 } }, '<='],
      ['$and', { $and: [{ f1: { $gte: v } }, { f1: { $lte: 5 } }] }, '<='],
      ['$or', { $or: [{ f1: { $lt: 5 } }, { f1: { $gt: v } }] }, ''],
    ])('is not used as a bound in %s ranges', (_2, query, remaining) => {
      const result = JSON.stringify(parseMongoDB(query));
      expect(result).not.toContain('between');
      if (!(v instanceof RegExp)) return;
      expect(parseMongoDB(query).rules).toEqual(
        remaining ? [{ field: 'f1', operator: remaining, value: 5 }] : []
      );
      expect(parseMongoDB({ $or: [query, { g: 1 }] }).rules).toEqual([]);
    });
  });

  it('ignores nested arrays within `$expr`', () => {
    expect(parseMongoDB({ $expr: { $eq: ['$f1', [['$f2']]] } }).rules).toEqual([]);
    expect(parseMongoDB({ $expr: { $eq: ['$f1', [1, 2]] } }).rules).toEqual([]);
  });

  it('ignores them as literals compared to expressions', () => {
    const getExpression = () => ({ kind: 'value' as const, value: 1 });
    const expr = { $abs: '$f' };
    for (const operands of [
      [expr, [['$f2']]],
      [[1], expr],
      [expr, /x/],
    ]) {
      const query = { $or: [{ $expr: { $eq: operands } }, { g: 1 }] };
      expect(parseMongoDB(query, { getExpression }).rules).toEqual([]);
    }
  });

  it('handles null and class instances', () => {
    const date = new Date(0);
    expect(parseMongoDB({ f: { $in: [null, 'a'] } }).rules).toEqual([]);
    expect(parseMongoDB({ f: { $in: [date] } }).rules).toEqual([]);
    expect(parseMongoDB({ f: { $in: [null, date] } }, { listsAsArrays: true }).rules).toEqual([
      { field: 'f', operator: 'in', value: [null, date] },
    ]);
    // Bounds that can't be joined are imported separately
    expect(parseMongoDB({ f: { $gte: date, $lte: null } }).rules).toEqual([
      { field: 'f', operator: '>=', value: date },
      { field: 'f', operator: '<=', value: null },
    ]);
  });
});

describe('objects and arrays in direct comparisons (#1254)', () => {
  const date = { $date: '2024-01-01T00:00:00Z' };

  it.each<[string, string, unknown]>([
    ['$gte', '>=', date],
    ['$eq', '=', [1, 2]],
    ['$eq', '=', { a: 1 }],
    ['$ne', '!=', []],
    ['$lt', '<', ['$f2']],
  ])('keeps them: %s %s %j', (mdbOperator, operator, value) => {
    expect(parseMongoDB({ f: { [mdbOperator]: value } }).rules).toEqual([
      { field: 'f', operator, value },
    ]);
  });

  it.each(['$eq', '$ne', '$gt', '$gte', '$lt', '$lte'])('rejects regexes: %s', op => {
    expect(parseMongoDB({ $or: [{ f: { [op]: /x/ } }, { g: 1 }] }).rules).toEqual([]);
  });

  it.each([false, true])('keeps object bounds as separate rules (%s)', listsAsArrays => {
    const rules = [
      { field: 'f', operator: '>=', value: date },
      { field: 'f', operator: '<=', value: date },
    ];
    for (const query of [
      { f: { $gte: date, $lte: date } },
      { $and: [{ f: { $gte: date } }, { f: { $lte: date } }] },
    ]) {
      expect(parseMongoDB(query, { listsAsArrays })).toEqual({ combinator: 'and', rules });
    }
  });
});

describe('literal bounds beside expression bounds (#1254)', () => {
  const getExpression = () => ({ kind: 'value' as const, value: 1 });
  const expr = { $abs: '$g' };

  it.each<[string, unknown]>([
    ['array', [['$h']]],
    ['regex', /x/],
  ])('rejects %s', (_, v) => {
    for (const [op, lo, hi] of [
      ['$and', '$gte', '$lte'],
      ['$or', '$lt', '$gt'],
    ]) {
      for (const [from, to] of [
        [expr, v],
        [v, expr],
      ]) {
        const range = { $expr: { [op]: [{ [lo]: ['$f', from] }, { [hi]: ['$f', to] }] } };
        expect(parseMongoDB({ $or: [range, { g: 1 }] }, { getExpression }).rules).toEqual([]);
      }
    }
  });
});

describe('null bounds (#1254)', () => {
  it.each<[string, Record<string, unknown>, [string, number | null][]]>([
    [
      '$and',
      { $and: [{ f: { $gte: null } }, { f: { $lte: 5 } }] },
      [
        ['>=', null],
        ['<=', 5],
      ],
    ],
    [
      '$or',
      { $or: [{ f: { $gt: null } }, { f: { $lt: -5 } }] },
      [
        ['>', null],
        ['<', -5],
      ],
    ],
  ])('keeps them in %s ranges', (_, query, rules) => {
    const result = parseMongoDB(query, { listsAsArrays: true });
    expect(JSON.stringify(result)).not.toContain('undefined');
    const expected = rules.map(([operator, value]) => ({ field: 'f', operator, value }));
    expect(isRuleGroup(result.rules[0]) ? result.rules[0].rules : result.rules).toEqual(expected);
  });
});

describe('large integers in string input (#1230)', () => {
  const big = 9_007_199_254_740_993n;
  const options = { bigIntOnOverflow: true, listsAsArrays: true };
  const value = (json: string) => parseMongoDB(`{ "f": ${json} }`, options).rules[0];

  it.each<[string, unknown]>([
    ['9007199254740993', big],
    ['-9007199254740993', -big],
    ['123456789012345678901234567890', 123_456_789_012_345_678_901_234_567_890n],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
    ['9007199254740993.5', 9_007_199_254_740_994],
    ['9007199254740993.0', 9_007_199_254_740_992],
    ['9007199254740993e0', 9_007_199_254_740_992],
    ['1E+30', 1e30],
    ['"9007199254740993"', '9007199254740993'],
    [String.raw`"a\" : 9007199254740993, \\"`, 'a" : 9007199254740993, \\'],
  ])('parses %s', (json, expected) => {
    expect(value(json)).toEqual({ field: 'f', operator: '=', value: expected });
  });

  it('parses nested values', () => {
    const json = `{ "$and": [
      { "a": { "$in": [9007199254740993, "9007199254740993", 1, null] } },
      { "b": { "$gte": -9007199254740993, "$lte": 9007199254740993 } },
      { "__proto__": 9007199254740993 }
    ] }`;
    expect(parseMongoDB(json, options).rules).toEqual([
      { field: 'a', operator: 'in', value: [big, '9007199254740993', 1, null] },
      { field: 'b', operator: 'between', value: [-big, big] },
      { field: '__proto__', operator: '=', value: big },
    ]);
  });

  it('parses deeply nested values', () => {
    const depth = 100_000;
    const json = `${'['.repeat(depth)}9007199254740993${']'.repeat(depth)}`;
    let v: unknown = (value(`{ "$eq": ${json} }`) as RuleType).value;
    for (let i = 0; i < depth; i++) v = (v as unknown[])[0];
    expect(v).toBe(big);
  });

  it('round-trips the "mongodb" format', () => {
    const query = { combinator: 'and', rules: [{ field: 'f', operator: '=', value: big }] };
    expect(parseMongoDB(formatQuery(query, 'mongodb'), options)).toEqual(query);
  });

  it('rounds them without `bigIntOnOverflow`', () => {
    expect(parseMongoDB('{ "f": 9007199254740993 }').rules).toEqual([
      { field: 'f', operator: '=', value: 9_007_199_254_740_992 },
    ]);
  });

  it.each(['{ 9007199254740993: 1 }', '{ "f": 09007199254740993 }', '{ "f": "a }'])(
    'still rejects invalid JSON: %s',
    json => {
      expect(parseMongoDB(json, options)).toEqual(emptyRuleGroup);
    }
  );
});
