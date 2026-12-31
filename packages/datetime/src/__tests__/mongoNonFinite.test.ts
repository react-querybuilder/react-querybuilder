/* @vitest-environment node */

import { formatQuery } from '@react-querybuilder/core';
import { describe, expect, it } from 'vitest';
import { getDatetimeRuleProcessorMongoDB } from '../getDatetimeRuleProcessorMongoDB';
import { rqbDateTimeLibraryAPI } from '../rqbDateTimeLibraryAPI.jsdate';

describe('"mongodb" date/time non-finite values', () => {
  const ruleProcessor = getDatetimeRuleProcessorMongoDB(rqbDateTimeLibraryAPI);

  it.each([2n ** 1024n, Number.NaN, Number.NEGATIVE_INFINITY])('omits %s', value => {
    expect(
      ruleProcessor({ field: 'f', operator: '=', value }, { fieldData: { name: 'f' } as never })
    ).toBe('');
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: '=', value }] },
        { format: 'mongodb', ruleProcessor }
      )
    ).toBe('{"$and":[{"$expr":true}]}');
  });
});

// Like Mongoose subdocuments: internal cycles removed by `toJSON`
it('serializes values with cycles removed by `toJSON`', () => {
  const value: Record<string, unknown> = { toJSON: () => 'x' };
  value.parent = value;
  expect(
    getDatetimeRuleProcessorMongoDB(rqbDateTimeLibraryAPI)(
      { field: 'f', operator: '=', value },
      { fieldData: { name: 'f' } as never }
    )
  ).toBe('{"f":"x"}');
});
