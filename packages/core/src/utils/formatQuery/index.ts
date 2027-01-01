/**
 * Converts a given query object into one of the supported {@link index!ExportFormat ExportFormat} formats.
 *
 * @module formatQuery
 */

import type { RuleProcessor, ValueProcessorByRule, ValueProcessorLegacy } from '../../types';
import { defaultRuleProcessorCEL } from './defaultRuleProcessorCEL';
import { defaultRuleProcessorMongoDB } from './defaultRuleProcessorMongoDB';
import { defaultRuleProcessorSpEL } from './defaultRuleProcessorSpEL';
import { defaultValueProcessorByRule } from './defaultValueProcessorByRule';

const generateValueProcessor =
  (vpbr: ValueProcessorByRule): ValueProcessorLegacy =>
  (field, operator, value, valueSource) =>
    vpbr({ field, operator, value, valueSource }, { parseNumbers: false });
/**
 * Default value processor used by {@link formatQuery} for "sql" format.
 *
 * @deprecated Prefer {@link defaultValueProcessorByRule}.
 *
 * @group Export
 */
export const defaultValueProcessor: ValueProcessorLegacy = /* @__PURE__ */ generateValueProcessor(
  defaultValueProcessorByRule
);
/**
 * @deprecated Prefer {@link defaultRuleProcessorMongoDB}.
 *
 * @group Export
 */
export const defaultMongoDBValueProcessor: ValueProcessorLegacy =
  /* @__PURE__ */ generateValueProcessor(defaultRuleProcessorMongoDB);
/**
 * @deprecated Prefer {@link defaultRuleProcessorCEL}.
 *
 * @group Export
 */
export const defaultCELValueProcessor: ValueProcessorLegacy =
  /* @__PURE__ */ generateValueProcessor(defaultRuleProcessorCEL);
/**
 * @deprecated Prefer {@link defaultRuleProcessorSpEL}.
 *
 * @group Export
 */
export const defaultSpELValueProcessor: ValueProcessorLegacy =
  /* @__PURE__ */ generateValueProcessor(defaultRuleProcessorSpEL);

export * from './defaultRuleGroupProcessorCEL';
export * from './defaultRuleGroupProcessorCypher';
export * from './defaultRuleGroupProcessorDrizzle';
export * from './defaultRuleGroupProcessorElasticSearch';
export * from './defaultRuleGroupProcessorGremlin';
export * from './defaultRuleGroupProcessorJSONata';
export * from './defaultRuleGroupProcessorJsonLogic';
export * from './defaultRuleGroupProcessorLDAP';
export * from './defaultRuleGroupProcessorMongoDB';
export * from './defaultRuleGroupProcessorMongoDBQuery';
export * from './defaultRuleGroupProcessorNL';
export * from './defaultRuleGroupProcessorParameterized';
export * from './defaultRuleGroupProcessorPrisma';
export * from './defaultRuleGroupProcessorPrismaORM';
export * from './defaultRuleGroupProcessorChroma';
export * from './defaultRuleGroupProcessorMilvus';
export * from './defaultRuleGroupProcessorPinecone';
export * from './defaultRuleGroupProcessorQdrant';
export * from './defaultRuleGroupProcessorWeaviate';
export * from './defaultRuleGroupProcessorSequelize';
export * from './defaultRuleGroupProcessorSPARQL';
export * from './defaultRuleGroupProcessorSpEL';
export * from './defaultRuleGroupProcessorSQL';
export * from './defaultRuleGroupProcessorTanStackDB';
export * from './defaultRuleGroupProcessorDiagnostics';
export * from './defaultRuleProcessorCypher';
export * from './defaultRuleProcessorDrizzle';
export * from './defaultRuleProcessorElasticSearch';
export * from './defaultRuleProcessorGremlin';
export * from './defaultRuleProcessorJSONata';
export * from './defaultRuleProcessorJsonLogic';
export * from './defaultRuleProcessorLDAP';
export * from './defaultRuleProcessorMongoDBQuery';
export * from './defaultRuleProcessorNL';
export * from './defaultRuleProcessorParameterized';
export * from './defaultRuleProcessorPrisma';
export * from './defaultRuleProcessorPrismaORM';
export * from './defaultRuleProcessorChroma';
export * from './defaultRuleProcessorMilvus';
export * from './defaultRuleProcessorPinecone';
export * from './defaultRuleProcessorQdrant';
export * from './defaultRuleProcessorWeaviate';
export * from './defaultRuleProcessorSequelize';
export * from './defaultRuleProcessorSPARQL';
export * from './defaultRuleProcessorSQL';
export * from './defaultRuleProcessorTanStackDB';
export * from './defaultValueProcessorNL';
export * from './formatCapabilities';
export * from './formatQuery';
export * from './negation';
export * from './utils';
export { toSpELNumber } from './defaultRuleProcessorSpEL';
export { toCELNumber } from './defaultRuleProcessorCEL';
export { isRenderedLess } from './internalUtils';
export {
  defaultRuleProcessorCEL,
  defaultRuleProcessorMongoDB,
  defaultRuleProcessorSpEL,
  defaultValueProcessorByRule,
};
/**
 * @deprecated Renamed to {@link defaultRuleProcessorCEL}.
 *
 * @group Export
 */
export const defaultValueProcessorCELByRule: RuleProcessor = defaultRuleProcessorCEL;
/**
 * @deprecated Renamed to {@link defaultRuleProcessorMongoDB}.
 *
 * @group Export
 */
export const defaultValueProcessorMongoDBByRule: RuleProcessor = defaultRuleProcessorMongoDB;
/**
 * @deprecated Renamed to {@link defaultRuleProcessorSpEL}.
 *
 * @group Export
 */
export const defaultValueProcessorSpELByRule: RuleProcessor = defaultRuleProcessorSpEL;
