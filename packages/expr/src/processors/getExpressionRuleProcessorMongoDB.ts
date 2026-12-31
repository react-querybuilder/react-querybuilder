import type { RuleProcessor } from '@react-querybuilder/core';
import { stringifyFinite } from '@react-querybuilder/core';
import type { MongoAggSerializerRegistry } from '../types';
import { getExpressionRuleProcessorMongoDBQuery } from './getExpressionRuleProcessorMongoDBQuery';

/**
 * Generates a rule processor with expression support for use by
 * {@link @react-querybuilder/core!formatQuery formatQuery} with the (deprecated) "mongodb"
 * format. Wraps {@link getExpressionRuleProcessorMongoDBQuery}, JSON-stringifying its output.
 */
export const getExpressionRuleProcessorMongoDB =
  (serializers?: MongoAggSerializerRegistry): RuleProcessor =>
  (rule, options) => {
    const queryObj = getExpressionRuleProcessorMongoDBQuery(serializers)(rule, options);
    if (!queryObj || typeof queryObj !== 'object') return queryObj;
    return stringifyFinite(queryObj);
  };
