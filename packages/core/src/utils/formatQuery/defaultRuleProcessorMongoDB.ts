import type { RuleProcessor } from '../../types';
import { defaultRuleProcessorMongoDBQuery } from './defaultRuleProcessorMongoDBQuery';
import { containsNonFinite } from './internalUtils';
import { stringifyWithBigInts } from './utils';

/**
 * Default rule processor used by {@link formatQuery} for "mongodb" format.
 *
 * Note that the "mongodb" format is deprecated in favor of the "mongodb_query" format.
 *
 * @group Export
 */
export const defaultRuleProcessorMongoDB: RuleProcessor = (rule, options) => {
  const queryObj = defaultRuleProcessorMongoDBQuery(rule, options);
  // JSON has no `NaN`/`Infinity` (they'd become `null`)
  return queryObj && !containsNonFinite(queryObj) ? stringifyWithBigInts(queryObj) : '';
};
