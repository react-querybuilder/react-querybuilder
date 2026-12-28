import { freeze } from 'immer';
import {
  defaultCoalesceMs,
  defaultCombinators,
  defaultMaxHistory,
  defaultOperatorLabelMap,
  defaultOperators,
} from '../defaults';
import type {
  BaseOptionMap,
  BaseTranslations,
  DiagnosticsResult,
  ExportFormat,
  ExportObjectFormats,
  FlexibleOption,
  FlexibleOptionList,
  FlexibleOptionListProp,
  FormatQueryOptions,
  FullCombinator,
  FullField,
  FullOperator,
  FullOption,
  FullOptionList,
  FullOptionRecord,
  InputType,
  MatchMode,
  MatchModeOptions,
  Option,
  OptionList,
  ParameterizedNamedSQL,
  ParameterizedSQL,
  Path,
  QueryHistoryOptions,
  QueryHistoryState,
  QueryValidator,
  RQBJsonLogic,
  RuleGroupProcessor,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleType,
  ToRuleGroupType,
  ToRuleGroupTypeIC,
  UpdateableProperties,
  UpdateValueMap,
  ValidationMap,
  ValueEditorType,
  ValueSourceFlexibleOptions,
  ValueSourceFullOptions,
  ValueSources,
} from '../types';
import { strictAbortReasonSet } from './abortReasons';
import { convertFromIC, convertToIC } from './convertQuery';
import { defaultValidator } from './defaultValidator';
import type { RuleContext, RuleGroupContext } from './deriveRuleContext';
import { deriveRuleContext, deriveRuleGroupContext, getFieldData } from './deriveRuleContext';
import type {
  defaultRuleGroupProcessorDrizzle,
  defaultRuleGroupProcessorPrismaORM,
  defaultRuleGroupProcessorSequelize,
  defaultRuleGroupProcessorTanStackDB,
} from './formatQuery';
import { formatQuery } from './formatQuery';
import { generateID } from './generateID';
import { getMatchModesUtil } from './getMatchModesUtil';
import { getRuleDefaultValue } from './getRuleDefaultValue';
import { getValueSourcesUtil } from './getValueSourcesUtil';
import type { InferFieldDefaultsProp } from './inferFieldDefaults';
import { inferFieldListDefaults } from './inferFieldDefaults';
import { isRuleGroup, isRuleGroupTypeIC } from './isRuleGroup';
import { prepareOptionList } from './optGroupUtils';
import type { InferOperatorsProp } from './optionResolvers';
import {
  resolveDefaultOperator,
  resolveOperatorList,
  resolveValueEditorType,
  resolveValueList,
} from './optionResolvers';
import { optionsEqual } from './optionsEqual';
import type { FindPathReturnType } from './pathUtils';
import { findPath, getParentPath, pathIsDisabled } from './pathUtils';
import { prepareRuleGroup } from './prepareQueryObjects';
import { clearHistory, recordHistory, redoHistory, undoHistory } from './queryHistory';
import type {
  AbortInfo,
  AbortReason,
  AddOptions,
  GroupOptions,
  UngroupOptions,
  GuardOptions,
  InsertOptions,
  MoveOptions,
  RemoveOptions,
  UpdateOptions,
} from './queryTools';
import { add, group, insert, move, remove, ungroup, update } from './queryTools';
import { regenerateIDs } from './regenerateIDs';
import { createRule, createRuleGroup } from './ruleFactory';
import { signatureOf } from './signature';
import type { TransformQueryOptions } from './transformQuery';
import { transformQuery } from './transformQuery';

/**
 * Thrown by {@link QueryManager} methods in `strict` mode when an operation cannot be carried
 * out because its target could not be used.
 *
 * @group Query Tools
 */
export class QueryManagerError extends Error {
  /** Why the operation was aborted. */
  readonly code: AbortReason;
  /** Full details about the aborted operation. */
  readonly info: AbortInfo;

  constructor(info: AbortInfo) {
    super(
      `QueryManager: "${info.operation}" aborted (${info.reason})${
        info.pathOrID === undefined ? '' : ` for target ${JSON.stringify(info.pathOrID)}`
      }.`
    );
    this.name = 'QueryManagerError';
    this.code = info.reason;
    this.info = info;
    // Required for `instanceof` to work when targeting ES5.
    Object.setPrototypeOf(this, QueryManagerError.prototype);
  }
}

/**
 * Per-call overrides for {@link QueryManager}'s abort handling. Every mutating method accepts
 * these alongside the options of the query tool it delegates to.
 *
 * @group Query Tools
 */
export interface StrictOptions {
  /**
   * Throw a {@link QueryManagerError} when an operation is aborted for one of the
   * {@link strictAbortReasons}. Overrides the manager's own `strict` option.
   */
  strict?: boolean;
  /**
   * Called whenever an operation is aborted, including for the non-error reasons
   * `"same-location"` and `"no-change"`. Runs before any `strict` throw, so an operation can be
   * both observed and enforced. Overrides the manager's own `onInvalidTarget` option.
   */
  onInvalidTarget?: (info: AbortInfo) => void;
}

/**
 * The `getDefaultField` option: either a field name or a function that picks one.
 *
 * Named separately from {@link QueryManagerOptions} so callers building the option value
 * conditionally can annotate the intermediate. TypeScript cannot reconcile the two arms of a
 * ternary against an inline union, which otherwise forces a cast.
 *
 * @group Query Tools
 */
export type DefaultFieldProp<F extends FullField = FullField> =
  | string
  | ((fieldsData: FullOptionList<F>) => string);

/**
 * The `getDefaultOperator` option: either an operator name or a function that picks one.
 *
 * Named separately from {@link QueryManagerOptions} for the same reason as
 * {@link DefaultFieldProp}.
 *
 * @group Query Tools
 */
export type DefaultOperatorProp<F extends FullField = FullField> =
  | string
  | ((field: string, misc: { fieldData: F }) => string);

/**
 * Options for {@link QueryManager}. Mirrors the subset of
 * {@link react-querybuilder!QueryBuilder QueryBuilder} props that affect query
 * _structure_ rather than rendering, so the same configuration objects can drive both.
 *
 * @group Query Tools
 */
export interface QueryManagerOptions<
  F extends FullField = FullField,
  O extends FullOperator = FullOperator,
  C extends FullCombinator = FullCombinator,
> {
  /** The fields available for rules. Accepts the same shapes as the `fields` prop. */
  fields?: FlexibleOptionListProp<F> | BaseOptionMap<F>;
  /** The operators available for rules. Accepts the same shapes as the `operators` prop. */
  operators?: FlexibleOptionListProp<O> | BaseOptionMap<O>;
  /** The combinators available for groups. Defaults to `defaultCombinators`. */
  combinators?: FlexibleOptionListProp<C> | BaseOptionMap<C>;
  /** Properties applied to every field in `fields`. */
  baseField?: Record<string, unknown>;
  /** Properties applied to every operator in `operators`. */
  baseOperator?: Record<string, unknown>;
  /** Properties applied to every combinator in `combinators`. */
  baseCombinator?: Record<string, unknown>;
  /** When `false`, an empty placeholder option is prepended to the field list. */
  autoSelectField?: boolean;
  /** When `false`, an empty placeholder option is prepended to each operator list. */
  autoSelectOperator?: boolean;
  /** When `false`, an empty placeholder option is prepended to each value list. */
  autoSelectValue?: boolean;
  /**
   * Translations, accepting the same shape as the `translations` prop. Only the placeholder
   * properties of `fields`, `operators`, and `values` are used, and only when the corresponding
   * `autoSelect*` option is `false`; the remaining keys describe UI elements that have no
   * meaning outside the `QueryBuilder` component. Labels are typed as `unknown` so the React
   * `Translations` type, whose labels are `ReactNode`, can be passed as-is.
   */
  translations?: Partial<BaseTranslations<unknown>>;
  /** The default `field` for rules created by {@link QueryManager.createRule}. */
  getDefaultField?: DefaultFieldProp<F>;
  /** The default `operator` for a given field. */
  getDefaultOperator?: DefaultOperatorProp<F>;
  /** Overrides the computed default `value` for a new rule. */
  getDefaultValue?: (rule: RuleType, misc: { fieldData: F }) => unknown;
  /**
   * Narrow the operator list per field by `datatype` (see {@link inferOperators}). Applies only
   * when neither `field.operators` nor `getOperators` provides a list.
   */
  inferOperators?: InferOperatorsProp<O>;
  /** Fill absent `inputType`/`valueEditorType` by `datatype` (see {@link inferFieldDefaults}). */
  inferFieldDefaults?: InferFieldDefaultsProp;
  /** The operators available for a given field. */
  getOperators?: (field: string, misc: { fieldData: F }) => FlexibleOptionList<O> | null;
  /** The value editor type for a given field/operator, which informs the default value. */
  getValueEditorType?: (field: string, operator: string, misc: { fieldData: F }) => ValueEditorType;
  /** The value list for a given field/operator, which informs the default value. */
  getValues?: (
    field: string,
    operator: string,
    misc: { fieldData: F }
  ) => FlexibleOptionList<Option>;
  /** The valid value sources for a given field/operator. */
  getValueSources?: (
    field: string,
    operator: string,
    misc: { fieldData: F }
  ) => ValueSources | ValueSourceFlexibleOptions;
  /** The valid match modes for a given field. */
  getMatchModes?: (
    field: string,
    misc: { fieldData: F }
  ) => boolean | MatchMode[] | FlexibleOption<MatchMode>[];
  /** The named parameters available for a given field/operator. */
  getParameters?: (
    field: string,
    operator: string,
    misc: { fieldData: F }
  ) => FlexibleOptionList<Option> | null;
  /** When `true`, multi-value defaults are arrays instead of comma-joined strings. */
  listsAsArrays?: boolean;
  /** When `true`, groups created by {@link QueryManager.createRuleGroup} contain one new rule. */
  addRuleToNewGroups?: boolean;
  /**
   * When updating a rule's `field`, reset its `operator`, `value`, and `valueSource` to their
   * defaults. Defaults to `true`, matching the `QueryBuilder` prop of the same name.
   */
  resetOnFieldChange?: boolean;
  /**
   * When updating a rule's `operator`, reset its `value` to the default. Defaults to `false`,
   * matching the `QueryBuilder` prop of the same name.
   */
  resetOnOperatorChange?: boolean;
  /**
   * The maximum depth at which groups may be added. As with the `QueryBuilder` prop of the same
   * name, a non-positive value means unlimited. Defaults to `Infinity`.
   */
  maxLevels?: number;
  /**
   * Honor `disabled` properties within the query, so mutations targeting a disabled rule or
   * group (or a descendant of a disabled group) are aborted. Updating a node's own `disabled`
   * property is always permitted. Defaults to `true`, matching the `QueryBuilder` component;
   * pass `false` to mutate freely regardless of the property.
   */
  respectDisabled?: boolean;
  /**
   * Paths that are disabled without the corresponding rule or group carrying a `disabled`
   * property. This mirrors the array form of the `QueryBuilder` `disabled` prop
   * (e.g. `disabled={[[2]]}`), which disables nodes by position rather than by data.
   *
   * A path is treated as disabled if it appears here or descends from a path that does. Honored
   * only when `respectDisabled` is `true`; as with the `disabled` property, a node's own
   * `disabled` can always be changed so it is never permanently locked.
   */
  disabledPaths?: Path[];
  /** Abort every mutation, as though the entire query were disabled. Defaults to `false`. */
  queryDisabled?: boolean;
  /** The input type for a given field/operator, surfaced by {@link QueryManager.getRuleContext}. */
  getInputType?: (field: string, operator: string, misc: { fieldData: F }) => InputType | null;
  /** Extra props for a subquery builder, surfaced by {@link QueryManager.getRuleContext}. */
  getSubQueryBuilderProps?: (field: string, misc: { fieldData: F }) => Record<string, unknown>;
  /**
   * Enables undo/redo recording. Pass `true` for the defaults, or an object to configure
   * `maxHistory` and/or `coalesceMs`. Disabled by default, so instances that never undo
   * retain no extra references.
   */
  history?: boolean | QueryHistoryOptions;
  /**
   * Throw a {@link QueryManagerError} when a mutation is aborted because its target could not
   * be used. Disabled by default, in which case such mutations are silent no-ops. Can be
   * overridden per call.
   */
  strict?: boolean;
  /**
   * Called whenever a mutation is aborted, including for the non-error reasons
   * `"same-location"` and `"no-change"`. Can be overridden per call.
   */
  onInvalidTarget?: (info: AbortInfo) => void;
  /**
   * Deep-freeze everything the manager hands out—the query, the field list, the field map, and
   * the combinator list—so accidental mutation throws in strict mode. Defaults to `true`.
   *
   * Pass `false` when the manager's output is handed to a framework that wraps objects in
   * proxies (Vue `reactive`, Solid stores) or otherwise needs to mutate them. This also disables
   * immer's auto-freeze for mutations made through the manager.
   *
   * The shallow copy returned by {@link QueryManager.getOptions} is frozen either way: it is a
   * one-level copy that no framework proxy is placed inside, so freezing it costs nothing and
   * still prevents callers from mutating the options snapshot they were handed.
   */
  freeze?: boolean;
  /** Validates the query. Defaults to {@link defaultValidator}. */
  validator?: QueryValidator;
  /** Generates `id` properties for new rules and groups. Defaults to {@link generateID}. */
  idGenerator?: () => string;
  /**
   * Clock used to time history coalescing. Defaults to `Date.now`.
   *
   * @internal Test seam. Exists so that history recording can be compared against the
   * `react-querybuilder/history` implementation without depending on wall-clock timing.
   */
  now?: () => number;
}

/** Everything {@link QueryManager.batch} restores when the batched function throws. */
interface QueryManagerSnapshot<RG extends RuleGroupTypeAny> {
  query: RG;
  past: RG[];
  future: RG[];
  lastSig: string | undefined;
  lastAt: number;
}

/**
 * What changed in the notification a {@link QueryManager.subscribe} listener is receiving.
 *
 * The two flags are independent, and at least one is always `true`. A single notification can
 * report both: a {@link QueryManager.batch batch} containing a
 * {@link QueryManager.reconfigure reconfigure} and a mutation emits one
 * `{ query: true, config: true }`.
 *
 * Listeners that ignore their argument keep working exactly as before — this exists so that a
 * framework adapter can skip the work a change does not affect (re-deriving option lists on a
 * query-only change, say) without diffing the manager's output to find out.
 *
 * @group Query Tools
 */
export interface SubscriptionChange {
  /** The query was replaced. */
  query: boolean;
  /** Options were applied, so option lists and any derived configuration may have changed. */
  config: boolean;
}

/**
 * A single rule or group encountered by {@link QueryManager.walk}, along with where it was found.
 *
 * @group Query Tools
 */ export interface QueryNode<RG extends RuleGroupTypeAny = RuleGroupType> {
  /** The rule or group itself. */
  node: RG | RuleType;
  /** The {@link Path} of `node` within the query. The root group's path is `[]`. */
  path: Path;
  /** The group containing `node`, or `null` for the root group. */
  parent: RG | null;
}

/**
 * Options for {@link QueryManager.walk} and its derivatives.
 *
 * @group Query Tools
 */
export interface WalkOptions {
  /**
   * Traverse only the subtree rooted at this path or `id` instead of the whole query. The node
   * itself is visited first. When the path or `id` can't be resolved, nothing is visited.
   */
  from?: Path | string;
  /** Visit only rules. Groups are still traversed, just not yielded (except as `parent`). */
  rulesOnly?: boolean;
  /** Visit only groups. */
  groupsOnly?: boolean;
}

/**
 * Coerces the result of a conditional query type back into something assignable to
 * {@link QueryManager}'s `RG` parameter, which TypeScript cannot verify on its own.
 */
type AsRuleGroup<T> = T extends RuleGroupTypeAny ? T : RuleGroupTypeAny;

/**
 * Key of the single own property holding every {@link QueryManager} instance's state.
 *
 * `#private` fields are unreachable from a `Proxy`: inside a method invoked through one, `this`
 * _is_ the proxy, and the private brand lives on the target, so every access throws
 * `TypeError: Cannot read private member`. Frameworks wrap objects in proxies routinely — Vue's
 * `reactive()`, and by extension Vue Test Utils' handling of mount props, do it implicitly — so
 * consumers hit that failure by accident rather than by choice.
 *
 * A `WeakMap` keyed by instance does not fix it either, for the same reason: `weakMap.get(this)`
 * misses the entry stored under the target. An ordinary own property is the only mechanism that
 * reads correctly through a proxy, because the `get` trap forwards to the target.
 *
 * The symbol is module-private and never exported. Reaching into the state bag (via
 * `Object.getOwnPropertySymbols`, say) is not a supported access path and its contents may change
 * in any release.
 */
const kState: unique symbol = /* @__PURE__ */ Symbol('QueryManager.state');

// The three possible notification payloads. Shared and frozen: subscribers receive them
// directly, and there is no per-notification data beyond the two flags.
const queryChange: SubscriptionChange = /* @__PURE__ */ freeze({ query: true, config: false });
const configChange: SubscriptionChange = /* @__PURE__ */ freeze({ query: false, config: true });
const queryAndConfigChange: SubscriptionChange = /* @__PURE__ */ freeze({
  query: true,
  config: true,
});

/**
 * Every mutable member of a {@link QueryManager}. The option-derived members are assigned by
 * `applyOptions`, which the constructor calls before anything else; the rest are initialized by
 * {@link createManagerState}.
 */
interface ManagerState<
  RG extends RuleGroupTypeAny,
  F extends FullField,
  O extends FullOperator,
  C extends FullCombinator,
> {
  query: RG;
  // The members below are derived from the options and are reassigned by `reconfigure`, so none
  // of them can be `readonly`. Anything handed out directly is frozen instead.
  options: QueryManagerOptions<F, O, C>;
  fields: FullOptionList<F>;
  fieldMap: Partial<FullOptionRecord<F>>;
  operators: FullOptionList<O>;
  combinators: FullOptionList<C>;
  idGenerator: () => string;
  validator: QueryValidator;
  strict: boolean;
  respectDisabled: boolean;
  onInvalidTarget: ((info: AbortInfo) => void) | undefined;
  freezeEnabled: boolean;
  readonly listeners: Set<(change: SubscriptionChange) => void>;
  historyEnabled: boolean;
  maxHistory: number;
  coalesceMs: number;
  now: () => number;
  /** Incremented by every {@link QueryManager.reconfigure} call. See `getConfigVersion`. */
  configVersion: number;
  past: RG[];
  future: RG[];
  lastSig: string | undefined;
  lastAt: number;
  batchDepth: number;
  batchSnapshot: QueryManagerSnapshot<RG> | undefined;
  /** Whether a history-stack method ran inside the batch currently in progress. */
  historyBypassed: boolean;
  /**
   * Whether a `reconfigure` ran inside the batch currently in progress. Its notification is
   * deferred to the batch's end and merged into that one, so a batch never emits two.
   */
  pendingConfigNotify: boolean;
  /**
   * The query the caches below were derived from. Caches are keyed on query _identity_ rather
   * than invalidated from `commit` because `undo`, `redo`, and `batch`'s rollback all assign
   * `query` directly.
   */
  cacheFor: RG | undefined;
  idPathIndex: Map<string, Path> | undefined;
  validation: boolean | ValidationMap | undefined;
}

/**
 * Builds the state bag. The option-derived members are left unset for `applyOptions` to fill in,
 * hence the assertion.
 */
const createManagerState = <
  RG extends RuleGroupTypeAny,
  F extends FullField,
  O extends FullOperator,
  C extends FullCombinator,
>(): ManagerState<RG, F, O, C> => {
  const state = {
    listeners: new Set<(change: SubscriptionChange) => void>(),
    configVersion: 0,
    past: [],
    future: [],
    lastAt: 0,
    batchDepth: 0,
    historyBypassed: false,
    pendingConfigNotify: false,
  } as unknown as ManagerState<RG, F, O, C>;

  // Vue's `reactive()` skips any object carrying a truthy `__v_skip` — this is exactly what
  // `markRaw` sets. Without it the bag would be lazily deep-proxied on first access, so every
  // internal read (the cached-reader path, `index`, `walkFrom`) would go through a proxy, and
  // `idPathIndex` would become a reactive `Map` for no benefit. Set here rather than by importing
  // `markRaw`, which would make core depend on a framework.
  Object.defineProperty(state, '__v_skip', { value: true, enumerable: false });

  return state;
};

/**
 * Stateful wrapper around the {@link add}/{@link remove}/{@link update}/{@link move}/
 * {@link insert}/{@link group} query tools, plus rule/group factories, {@link defaultValidator
 * validation}, and {@link formatQuery formatting}.
 *
 * The query is held internally, so each method takes the same arguments as its `queryTools`
 * counterpart minus the leading `query` parameter, and returns the manager itself for chaining.
 * Mutations use the non-`InPlace` tools, so a query previously handed out by
 * {@link QueryManager.getQuery} is never modified. Under `freeze: false` that remains true, but
 * as a convention rather than a runtime-enforced guarantee.
 *
 * ```ts
 * const q = new QueryManager(undefined, { fields });
 * q.add(q.createRule()).add({ field: 'firstName', operator: '=', value: 'Steve' });
 * q.format('sql');
 * ```
 *
 * Like the underlying query tools, methods are a no-op when the target path or `id` can't be
 * resolved (including attempts to remove the root group). By default nothing is thrown; pass
 * `strict: true` to raise a {@link QueryManagerError} instead, or `onInvalidTarget` to observe
 * aborted operations without changing control flow.
 *
 * @group Query Tools
 */
export class QueryManager<
  RG extends RuleGroupTypeAny = RuleGroupType,
  F extends FullField = FullField,
  O extends FullOperator = FullOperator,
  C extends FullCombinator = FullCombinator,
> {
  /**
   * All instance state, rather than `#private` fields. See `kState` for why.
   *
   * The property itself is symbol-keyed and installed by the constructor; this accessor exists
   * because `isolatedDeclarations` cannot emit a computed property name keyed by a symbol the
   * module does not export, and exporting it would put it in the public API surface. A
   * prototype accessor is proxy-safe for the same reason the own property is: `this` is the
   * proxy, and the `get` trap forwards to the target.
   */
  private get state(): ManagerState<RG, F, O, C> {
    return (this as unknown as Record<typeof kState, ManagerState<RG, F, O, C>>)[kState];
  }

  constructor(query?: RG, options: QueryManagerOptions<F, O, C> = {}) {
    // Every subsequent member access goes through this property, so it has to be installed
    // before anything else runs. `applyOptions` fills in the option-derived members.
    Object.defineProperty(this, kState, {
      value: createManagerState<RG, F, O, C>(),
      enumerable: false,
      writable: false,
      configurable: false,
    });

    this.applyOptions(options);

    this.state.query = this.freeze(
      query
        ? prepareRuleGroup(query, { idGenerator: this.state.idGenerator })
        : this.createRuleGroup()
    );
  }

  /**
   * Deep-freezes `x` unless the `freeze` option is `false`. Every value the manager hands out
   * directly goes through here; the shallow copies returned by {@link QueryManager.getOptions}
   * and passed to `applyOptions` are frozen unconditionally instead.
   */
  private freeze<T>(x: T): T {
    return this.state.freezeEnabled ? freeze(x, true) : x;
  }

  /**
   * Assigns `options` and every field derived from it. Shared by the constructor and
   * {@link QueryManager.reconfigure}, so the two can never drift apart. Does not touch the
   * query, the history stacks, the caches, or the subscriber list.
   */
  private applyOptions(options: QueryManagerOptions<F, O, C>): void {
    this.state.options = options;
    this.state.freezeEnabled = options.freeze ?? true;
    this.state.idGenerator = options.idGenerator ?? generateID;
    this.state.validator = options.validator ?? defaultValidator;
    this.state.strict = options.strict ?? false;
    this.state.respectDisabled = options.respectDisabled ?? true;
    this.state.onInvalidTarget = options.onInvalidTarget;

    const history = options.history ?? false;
    const historyOptions: QueryHistoryOptions = typeof history === 'object' ? history : {};
    this.state.historyEnabled = history !== false;
    this.state.maxHistory = historyOptions.maxHistory ?? defaultMaxHistory;
    this.state.coalesceMs = historyOptions.coalesceMs ?? defaultCoalesceMs;
    this.state.now = options.now ?? Date.now;

    const { optionList: fields, optionsMap: fieldMap } = inferFieldListDefaults<F>(
      prepareOptionList<F>({
        optionList: options.fields,
        baseOption: options.baseField,
        autoSelectOption: options.autoSelectField,
        placeholder: options.translations?.fields,
      }),
      options.inferFieldDefaults
    );
    // Both are frozen (unless `freeze` is `false`) because `getFields` and `getFieldData` hand
    // their contents out directly. `prepareOptionList` builds the map's values as separate
    // objects from the list's, so freezing one does not freeze the other.
    this.state.fields = this.freeze(fields);
    this.state.fieldMap = this.freeze(fieldMap);

    this.state.operators = prepareOptionList<O>({
      optionList: (options.operators ?? defaultOperators) as FlexibleOptionListProp<O>,
      baseOption: options.baseOperator,
      labelMap: defaultOperatorLabelMap,
      autoSelectOption: options.autoSelectOperator,
      placeholder: options.translations?.operators,
    }).optionList;

    // Frozen because `getCombinators` hands this array out directly; see also `fields`.
    this.state.combinators = this.freeze(
      prepareOptionList<C>({
        optionList: (options.combinators ?? defaultCombinators) as FlexibleOptionListProp<C>,
        baseOption: options.baseCombinator,
      }).optionList
    );
  }

  // #region Internal resolution

  /** Resolves the field configuration for a field name. */
  private fieldData(field: string): F {
    return ((this.state.fieldMap as Record<string, F | undefined>)[field] ?? {}) as F;
  }

  /** Resolves the operator list for a field, mirroring `QueryBuilder`'s precedence. */
  private operatorsFor(field: string): FullOptionList<O> {
    return resolveOperatorList<F, O>({
      field,
      fieldData: this.fieldData(field),
      getOperators: this.state.options.getOperators,
      operators: this.state.operators,
      inferOperators: this.state.options.inferOperators,
      baseOption: this.state.options.baseOperator,
      autoSelectOption: this.state.options.autoSelectOperator,
      placeholder: this.state.options.translations?.operators,
    });
  }

  /** Resolves the default operator for a field, mirroring `QueryBuilder`'s precedence. */
  private defaultOperator(field: string): string {
    return resolveDefaultOperator<F>({
      field,
      fieldData: this.fieldData(field),
      getDefaultOperator: this.state.options.getDefaultOperator,
      getOperators: (f: string) => this.operatorsFor(f),
    });
  }

  private valueSourcesFor(field: string, operator: string) {
    return getValueSourcesUtil<F, string>(
      this.fieldData(field),
      operator,
      this.state.options.getValueSources
    );
  }

  private matchModesFor(field: string): MatchModeOptions {
    return getMatchModesUtil<F>(this.fieldData(field), this.state.options.getMatchModes);
  }

  private valuesFor(field: string, operator: string): FullOptionList<Option> {
    return resolveValueList<F>({
      field,
      operator,
      fieldData: this.fieldData(field),
      getValues: this.state.options.getValues,
      autoSelectOption: this.state.options.autoSelectValue,
      placeholder: this.state.options.translations?.values,
    });
  }

  private valueEditorTypeFor(field: string, operator: string): ValueEditorType {
    return resolveValueEditorType<F>({
      field,
      operator,
      fieldData: this.fieldData(field),
      getValueEditorType: this.state.options.getValueEditorType,
    });
  }

  /** Computes the default `value` for a rule, mirroring `QueryBuilder`'s precedence. */
  private defaultValue(rule: RuleType): unknown {
    const { getDefaultValue, getParameters, listsAsArrays } = this.state.options;
    return getRuleDefaultValue<F>(rule, {
      fieldData: this.fieldData(rule.field),
      fields: this.state.fields,
      listsAsArrays,
      getValueEditorType: (f, o) => this.valueEditorTypeFor(f, o),
      getValues: (f, o) => this.valuesFor(f, o),
      getDefaultValue: getDefaultValue && ((r, misc) => getDefaultValue(r, misc)),
      getParameters: getParameters && ((f, o, misc) => this.parametersFor(f, o, misc)),
    });
  }

  /**
   * Resolves the parameter list for a field/operator pair, normalized the same way as every
   * other option list. Shared by `defaultValue` and {@link QueryManager.getRuleContext} so both
   * see the same shape.
   */
  private parametersFor(
    field: string,
    operator: string,
    misc: { fieldData: F }
  ): FullOptionList<Option> {
    return prepareOptionList<FullOption>({
      optionList: this.state.options.getParameters?.(field, operator, misc) ?? [],
      autoSelectOption: this.state.options.autoSelectValue,
    }).optionList;
  }

  /** Defaults shared by every mutating method, overridable per call. */
  private guardOptions(): GuardOptions & { freeze: boolean } {
    const { maxLevels } = this.state.options;

    return {
      // Spread by every tool call the manager makes, so the `freeze` option lives here rather
      // than in `toolOptions`, which `remove` does not use.
      freeze: this.state.freezeEnabled,
      // `QueryBuilder` treats a non-positive `maxLevels` as unlimited; match that.
      maxLevels: (maxLevels ?? 0) > 0 ? Number(maxLevels) : Infinity,
      respectDisabled: this.state.respectDisabled,
      disabledPaths: this.state.options.disabledPaths,
      queryDisabled: this.state.options.queryDisabled,
    };
  }

  private toolOptions() {
    return {
      combinators: this.state.combinators,
      idGenerator: this.state.idGenerator,
      ...this.guardOptions(),
    };
  }

  /**
   * Builds the `onAbort` handler passed to the query tools, applying the per-call overrides on
   * top of the manager's own options.
   */
  private onAbort({ strict, onInvalidTarget }: StrictOptions): (info: AbortInfo) => void {
    const strictMain = strict ?? this.state.strict;
    const handler = onInvalidTarget ?? this.state.onInvalidTarget;

    return info => {
      // The handler always runs, for every reason, before `strict` is considered.
      handler?.(info);

      if (strictMain && strictAbortReasonSet.has(info.reason)) {
        throw new QueryManagerError(info);
      }
    };
  }

  /** Defaults for {@link update}, so resets mirror `QueryBuilder`'s behavior. */
  private updateOptions(): UpdateOptions {
    return {
      getRuleDefaultOperator: f => this.defaultOperator(f),
      getRuleDefaultValue: r => this.defaultValue(r),
      getValueSources: (f, o) => this.valueSourcesFor(f, o),
      getMatchModes: f => this.matchModesFor(f),
      resetOnFieldChange: this.state.options.resetOnFieldChange,
      resetOnOperatorChange: this.state.options.resetOnOperatorChange,
      ...this.guardOptions(),
    };
  }

  /**
   * Applies a new query, recording history and notifying subscribers as appropriate. Every
   * mutation funnels through here. A tool that could not resolve its target returns the same
   * query object, which is treated as a no-op.
   */
  private commit(next: RG): void {
    const prev = this.state.query;
    if (prev === next) return;

    this.state.query = next;

    // Within a batch, history and notification are deferred until the outermost call ends,
    // so a batch produces one undo step and one notification.
    if (this.state.batchDepth > 0) return;

    this.record(prev, next);
    this.notify(queryChange);
  }

  /** Records a change in the history stacks, if history is enabled. */
  private record(prev: RG, next: RG): void {
    if (!this.state.historyEnabled) return;
    const { maxHistory, coalesceMs } = this.state;
    this.applyHistory(
      recordHistory(this.historyFrom(prev), next, this.state.now(), { maxHistory, coalesceMs })
    );
  }

  /** The current history, with `present` as the current query. */
  private historyFrom(present: RG): QueryHistoryState<RG> {
    const { past, future, lastSig, lastAt } = this.state;
    return { past, present, future, lastSig, lastAt };
  }

  private applyHistory({ past, present, future, lastSig, lastAt }: QueryHistoryState<RG>): void {
    this.state.past = past;
    this.state.query = present;
    this.state.future = future;
    this.state.lastSig = lastSig;
    this.state.lastAt = lastAt;
  }

  private notify(change: SubscriptionChange): void {
    for (const listener of this.state.listeners) listener(change);
  }

  /**
   * Records that a history-stack method ran inside the current batch. Those methods manage
   * `past`/`future` themselves, so the batch must not also record an entry on completion —
   * doing so would push a duplicate onto `past` and clear the redo stack that `undo` just
   * populated.
   */
  private markHistoryBypassed(): void {
    if (this.state.batchDepth > 0) this.state.historyBypassed = true;
  }

  /**
   * Discards every cached derivation when the query has been replaced since they were computed.
   * Called at the top of each cached reader.
   */
  private ensureCache(): void {
    if (this.state.cacheFor === this.state.query) return;

    this.state.cacheFor = this.state.query;
    this.state.idPathIndex = undefined;
    this.state.validation = undefined;
  }

  /**
   * The single traversal implementation. Combinator strings in independent-combinator groups
   * are skipped.
   *
   * @yields The subtree rooted at `node`, depth-first in pre-order, starting with `node` itself.
   */
  private *walkFrom(node: RG | RuleType, path: Path, parent: RG | null): Generator<QueryNode<RG>> {
    yield { node, path, parent };

    if (!isRuleGroup(node)) return;

    const startGroup = node as RG;
    for (const [index, child] of startGroup.rules.entries()) {
      // Independent-combinator groups interleave combinator strings among the rules.
      if (typeof child === 'string') continue;
      yield* this.walkFrom(child as RG | RuleType, [...path, index], startGroup);
    }
  }

  /** Builds (once per query) the `id` to {@link Path} index backing `findID`/`getPathOfID`. */
  private index(): Map<string, Path> {
    this.ensureCache();

    if (!this.state.idPathIndex) {
      const index = new Map<string, Path>();
      for (const { node, path } of this.walkFrom(this.state.query, [], null)) {
        // The first occurrence wins, matching `findID`'s depth-first search order.
        if (node.id !== undefined && !index.has(node.id)) index.set(node.id, path);
      }
      this.state.idPathIndex = index;
    }

    return this.state.idPathIndex;
  }

  /** Resolves a path or `id` to a path, or `null` when the `id` isn't present. */
  private toPath(pathOrID: Path | string): Path | null {
    return typeof pathOrID === 'string' ? (this.index().get(pathOrID) ?? null) : pathOrID;
  }

  // #endregion

  // #region State access

  /**
   * The current query. The returned object is structurally shared, so it is safe to retain and
   * compare by reference to detect changes. It is also frozen unless the `freeze` option is
   * `false`.
   *
   * Like {@link QueryManager.subscribe}, this method is bound to the instance, so it can be
   * passed as a bare reference (e.g. as the `getSnapshot` argument to `useSyncExternalStore`).
   */
  getQuery = (): RG => this.state.query;

  /** Replaces the current query, ensuring every rule and group has an `id`. */
  setQuery(query: RG): this {
    this.commit(this.freeze(prepareRuleGroup(query, { idGenerator: this.state.idGenerator })));
    return this;
  }

  // #endregion

  // #region Factories

  /**
   * Creates a rule using the configured fields, operators, and defaults. The rule is not added
   * to the query—pass it to {@link QueryManager.add} or {@link QueryManager.insert}.
   */
  createRule(): RuleType {
    return createRule<F>({
      fields: this.state.fields,
      getDefaultField: this.state.options.getDefaultField,
      getRuleDefaultOperator: f => this.defaultOperator(f),
      getValueSources: (f, o) => this.valueSourcesFor(f, o),
      getMatchModes: f => this.matchModesFor(f),
      getRuleDefaultValue: r => this.defaultValue(r),
      idGenerator: this.state.idGenerator,
    });
  }

  /**
   * Creates a group. Pass `true` for a group with independent combinators. The group is not
   * added to the query—pass it to {@link QueryManager.add} or {@link QueryManager.insert}.
   */
  createRuleGroup(independentCombinators?: boolean): RG {
    return createRuleGroup<C>(
      {
        combinators: this.state.combinators,
        addRuleToNewGroups: this.state.options.addRuleToNewGroups,
        createRule: () => this.createRule(),
        idGenerator: this.state.idGenerator,
      },
      independentCombinators
    ) as RG;
  }

  // #endregion

  // #region Mutators

  /**
   * Adds a rule or group to the end of the group at `parentPathOrID`, which defaults to the
   * root group.
   */
  add(
    ruleOrGroup: RG | RuleType,
    parentPathOrID: Path | string = [],
    options: AddOptions & StrictOptions = {}
  ): this {
    const { strict, onInvalidTarget, ...toolOptions } = options;
    this.commit(
      add(this.state.query, ruleOrGroup, parentPathOrID, {
        ...this.toolOptions(),
        ...toolOptions,
        onAbort: this.onAbort({ strict, onInvalidTarget }),
      })
    );
    return this;
  }

  /** Removes the rule or group at the given path or `id`. The root group cannot be removed. */
  remove(pathOrID: Path | string, options: RemoveOptions & StrictOptions = {}): this {
    const { strict, onInvalidTarget, ...toolOptions } = options;
    this.commit(
      remove(this.state.query, pathOrID, {
        ...this.guardOptions(),
        ...toolOptions,
        onAbort: this.onAbort({ strict, onInvalidTarget }),
      })
    );
    return this;
  }

  /** Updates a single property of the rule or group at the given path or `id`. */
  update(
    prop: UpdateableProperties,
    value: unknown,
    pathOrID: Path | string,
    options?: UpdateOptions & StrictOptions
  ): this;
  /** Updates multiple properties using parallel arrays of names and values. */
  update(
    props: UpdateableProperties[],
    values: unknown[],
    pathOrID: Path | string,
    options?: UpdateOptions & StrictOptions
  ): this;
  /** Updates multiple properties using a map of names to values. */
  update(
    props: UpdateValueMap,
    pathOrID: Path | string,
    options?: UpdateOptions & StrictOptions
  ): this;
  update(a: unknown, b?: unknown, c?: unknown, d?: unknown): this {
    // The property map form shifts `pathOrID` and `options` one position earlier.
    const optionsIndex = typeof a === 'string' || Array.isArray(a) ? 3 : 2;
    const args = [a, b, c, d];
    const { strict, onInvalidTarget, ...toolOptions }: UpdateOptions & StrictOptions =
      args[optionsIndex] ?? {};
    args[optionsIndex] = {
      ...this.updateOptions(),
      ...toolOptions,
      onAbort: this.onAbort({ strict, onInvalidTarget }),
    };

    // oxlint-disable-next-line typescript/no-explicit-any
    this.commit((update as any)(this.state.query, ...args.slice(0, optionsIndex + 1)));
    return this;
  }

  /** Moves the rule or group at `oldPathOrID` to `newPath`, or shifts it `'up'`/`'down'`. */
  move(
    oldPathOrID: Path | string,
    newPath: Path | 'up' | 'down',
    options: MoveOptions & StrictOptions = {}
  ): this {
    const { strict, onInvalidTarget, ...toolOptions } = options;
    this.commit(
      move(this.state.query, oldPathOrID, newPath, {
        ...this.toolOptions(),
        ...toolOptions,
        onAbort: this.onAbort({ strict, onInvalidTarget }),
      })
    );
    return this;
  }

  /**
   * Inserts a rule or group at the given path. Unlike the other methods, this accepts a path
   * only—inserting _at_ an `id` would be ambiguous.
   */
  insert(
    ruleOrGroup: RG | RuleType,
    path: Path,
    options: InsertOptions & StrictOptions = {}
  ): this {
    const { strict, onInvalidTarget, ...toolOptions } = options;
    this.commit(
      insert(this.state.query, ruleOrGroup, path, {
        ...this.toolOptions(),
        ...toolOptions,
        onAbort: this.onAbort({ strict, onInvalidTarget }),
      })
    );
    return this;
  }

  /**
   * Creates a new group at `targetPathOrID` containing the rules/groups currently at
   * `targetPathOrID` and `sourcePathOrID`.
   */
  group(
    sourcePathOrID: Path | string,
    targetPathOrID: Path | string,
    options: GroupOptions & StrictOptions = {}
  ): this {
    const { strict, onInvalidTarget, ...toolOptions } = options;
    this.commit(
      group(this.state.query, sourcePathOrID, targetPathOrID, {
        ...this.toolOptions(),
        ...toolOptions,
        onAbort: this.onAbort({ strict, onInvalidTarget }),
      })
    );
    return this;
  }

  /**
   * Replaces the group at `pathOrID` with its own rules in the parent group. The group's
   * `combinator`, `not`, `id`, `muted`, and `disabled` properties are discarded; an empty group
   * is simply removed.
   */
  ungroup(pathOrID: Path | string, options: UngroupOptions & StrictOptions = {}): this {
    const { strict, onInvalidTarget, ...toolOptions } = options;
    this.commit(
      ungroup(this.state.query, pathOrID, {
        ...this.toolOptions(),
        ...toolOptions,
        onAbort: this.onAbort({ strict, onInvalidTarget }),
      })
    );
    return this;
  }

  // #endregion

  // #region Configuration

  /**
   * The options currently in effect, as a frozen shallow copy. Reflects everything applied by
   * the constructor and any subsequent {@link QueryManager.reconfigure} calls, but not the
   * defaults filled in for options that were never provided.
   */
  getOptions(): Readonly<QueryManagerOptions<F, O, C>> {
    return freeze({ ...this.state.options });
  }

  /**
   * Updates the manager's configuration in place, keeping the current query, the undo/redo
   * history, and every subscriber. Use this to propagate new `translations`, `fields`,
   * `operators`, and so on without discarding state:
   *
   * ```ts
   * q.reconfigure({ translations: { fields: { placeholderLabel: 'Choisir un champ' } } });
   * ```
   *
   * The incoming options are shallow-merged over the current ones, so keys left out are
   * preserved. Passing a key explicitly as `undefined` resets it to its default. Object-valued
   * options like `translations` are replaced wholesale rather than deep-merged — spread the
   * current value in yourself to patch one key. Pass `{ replace: true }` to discard the
   * existing options entirely and start from the incoming set.
   *
   * The query is never rewritten, even when the new options no longer describe it: a rule whose
   * `field` is not in the new `fields` list is left as-is. Call
   * {@link QueryManager.validate validate} to detect that, or `setQuery(getQuery())` to
   * re-normalize.
   *
   * History options are honored immediately: lowering `maxHistory` trims the undo stack, and
   * turning history off clears both stacks.
   *
   * A call that resolves to the configuration already in effect is a **no-op**: nothing is
   * re-derived, {@link QueryManager.getConfigVersion} does not change, and subscribers are not
   * notified. Equality is structural for data and by identity for functions
   * ({@link optionsEqual}), so a caller that rebuilds its options object on every render — which
   * every framework adapter does — does not force a reconfigure as long as the data is the same.
   * Rebuilding a callback per render _does_ count as a change; memoize it to avoid that.
   *
   * Otherwise subscribers are notified once and `getConfigVersion` is incremented. Inside a
   * {@link QueryManager.batch batch} the options are still applied immediately — configuration
   * is not part of a batch's rollback — but the notification is deferred and merged into the
   * batch's single notification.
   */
  reconfigure(
    options: Partial<QueryManagerOptions<F, O, C>>,
    config?: { replace?: boolean }
  ): this {
    const merged = config?.replace ? { ...options } : { ...this.state.options, ...options };

    // Gate on the merged result rather than the argument, so `reconfigure({})` behaves like
    // `reconfigure(currentOptions)`. `reconcileHistoryConfig` is skipped along with everything
    // else, which is only correct because `history` is part of the comparison — `optionsEqual`
    // descends into nested plain objects rather than comparing them by identity.
    if (optionsEqual(this.state.options, merged)) return this;

    this.applyOptions(freeze(merged));

    // `ensureCache` is keyed on query identity, and the query has not changed, so it will not
    // clear this on its own. Validation depends on `validator` and `fields`, both of which may
    // have just changed. `idPathIndex` is derived from the query alone and stays valid.
    this.state.validation = undefined;

    this.reconcileHistoryConfig();

    ++this.state.configVersion;

    // Inside a batch the notification is deferred and merged into the batch's own, so a batch
    // containing a `reconfigure` still emits exactly one. The configuration itself is applied
    // immediately either way — it is not part of a batch's rollback.
    if (this.state.batchDepth > 0) {
      this.state.pendingConfigNotify = true;
    } else {
      this.notify(configChange);
    }

    return this;
  }

  /**
   * Brings the history stacks in line with the current history configuration. Unlike
   * {@link QueryManager.clearHistory}, this does _not_ set `historyBypassed`: it reflects a
   * configuration change rather than a deliberate history repositioning, so a later mutation in
   * the same batch must still be recorded normally.
   *
   * Called by {@link QueryManager.reconfigure} and again after a failed
   * {@link QueryManager.batch batch} restores its snapshot, since that snapshot predates the
   * configuration change (configuration is not part of a batch's rollback).
   */
  private reconcileHistoryConfig(): void {
    if (this.state.historyEnabled) {
      // Only ever shrinks; a raised `maxHistory` simply allows more entries from here on.
      if (this.state.past.length > this.state.maxHistory) {
        this.state.past.splice(0, this.state.past.length - this.state.maxHistory);
      }
    } else {
      this.applyHistory(clearHistory(this.historyFrom(this.state.query)));
    }
  }

  /**
   * A counter incremented by every {@link QueryManager.reconfigure} call. Because reconfiguring
   * leaves the query object untouched, subscribers that compare query identity alone cannot see
   * it; this provides a snapshot that does change.
   *
   * Bound to the instance, so it can be passed directly to `useSyncExternalStore` alongside
   * {@link QueryManager.subscribe}. The `useQueryManager` hook from `react-querybuilder`
   * already does this.
   */
  getConfigVersion = (): number => this.state.configVersion;

  // #endregion

  // #region Cloning

  /**
   * Creates an independent manager with the same configuration and the current query.
   *
   * Subscribers and history are _not_ carried over: the clone starts with no listeners and an
   * empty undo stack. Because every mutation produces a new query object, the two managers
   * share the initial query safely and diverge from the first change.
   *
   * Pass `{ regenerateIDs: true }` to give every rule and group in the clone a new `id`, which
   * is useful when both queries will be used together (e.g. inserted into the same tree).
   */
  clone(options?: { regenerateIDs?: boolean }): QueryManager<RG, F, O, C> {
    const query = options?.regenerateIDs
      ? regenerateIDs(this.state.query, { idGenerator: this.state.idGenerator })
      : this.state.query;
    return new QueryManager<RG, F, O, C>(query, this.state.options);
  }

  // #endregion

  // #region Subscriptions

  /**
   * Registers a listener called after every change to the query, and returns a function that
   * unregisters it. Mutations that resolve to a no-op do not notify, and a
   * {@link QueryManager.batch batch} notifies once no matter how many changes it contains.
   *
   * Together with {@link QueryManager.getQuery}, this satisfies React's `useSyncExternalStore`
   * contract. Both methods are bound to the instance, so they are stable references across
   * renders and can be passed directly:
   *
   * ```ts
   * const query = useSyncExternalStore(q.subscribe, q.getQuery);
   * ```
   *
   * In React, prefer the `useQueryManager` hook from `react-querybuilder`, which wraps this.
   *
   * The listener receives a {@link SubscriptionChange} describing what changed. It is optional:
   * a zero-argument listener — including `useSyncExternalStore`'s `onStoreChange` — is still a
   * valid listener and behaves as it always has.
   */
  subscribe = (listener: (change: SubscriptionChange) => void): (() => void) => {
    this.state.listeners.add(listener);
    return () => {
      this.state.listeners.delete(listener);
    };
  };

  // #endregion

  // #region Batching

  /**
   * Runs `fn`, deferring history recording and subscriber notification until it returns. The
   * whole batch becomes a single undo step and triggers a single notification, or neither if
   * the query ends up unchanged.
   *
   * Batches may be nested; only the outermost one commits. If `fn` throws, the query and its
   * history are restored to their pre-batch state and the error propagates, so a batch either
   * applies completely or not at all.
   *
   * {@link QueryManager.undo}, {@link QueryManager.redo}, and {@link QueryManager.clearHistory}
   * may be called inside a batch; their notifications are deferred like everything else. Because
   * they manage the history stacks themselves, a batch containing one of them records no entry of
   * its own, leaving the stacks exactly as those methods left them.
   */
  batch(fn: () => void): this {
    this.state.batchDepth++;
    if (this.state.batchDepth === 1) {
      this.state.batchSnapshot = {
        query: this.state.query,
        past: [...this.state.past],
        future: [...this.state.future],
        lastSig: this.state.lastSig,
        lastAt: this.state.lastAt,
      };
    }

    try {
      fn();
    } catch (error) {
      // Only the outermost batch rolls back; `batchDepth` has not been decremented yet.
      if (this.state.batchDepth === 1) {
        const snapshot = this.state.batchSnapshot!;
        // History is restored alongside the query because `undo`/`redo` may have run inside
        // the batch, which mutates the stacks directly.
        this.state.query = snapshot.query;
        this.state.past = snapshot.past;
        this.state.future = snapshot.future;
        this.state.lastSig = snapshot.lastSig;
        this.state.lastAt = snapshot.lastAt;
        // The snapshot predates any `reconfigure` call made inside the batch, and configuration
        // is not rolled back, so the restored stacks must be re-reconciled against it.
        this.reconcileHistoryConfig();
      }
      throw error;
    } finally {
      this.state.batchDepth--;

      if (this.state.batchDepth === 0) {
        const { query: base } = this.state.batchSnapshot!;
        this.state.batchSnapshot = undefined;

        const queryChanged = base !== this.state.query;
        // A `reconfigure` inside the batch deferred its notification to here. It fires even on
        // the rollback path, because options are not rolled back — the configuration change
        // survived, so subscribers must hear about it.
        const configChanged = this.state.pendingConfigNotify;
        this.state.pendingConfigNotify = false;

        if (queryChanged) {
          // `undo`/`redo`/`clearHistory` already positioned the stacks deliberately; recording
          // here would duplicate the batch's own base entry and discard the redo stack.
          if (!this.state.historyBypassed) this.record(base, this.state.query);
        }
        // One notification for the whole batch, describing everything that happened in it.
        if (queryChanged || configChanged) {
          this.notify(
            queryChanged ? (configChanged ? queryAndConfigChange : queryChange) : configChange
          );
        }
        this.state.historyBypassed = false;
      }
    }

    return this;
  }

  // #endregion

  // #region History

  /** Whether there is a previous query to restore. Always `false` unless `history` is enabled. */
  canUndo(): boolean {
    return this.state.past.length > 0;
  }

  /** Whether there is an undone query to restore. Always `false` unless `history` is enabled. */
  canRedo(): boolean {
    return this.state.future.length > 0;
  }

  /** Restores the previous query. No-op when {@link QueryManager.canUndo} is `false`. */
  undo(): this {
    if (this.state.past.length === 0) return this;

    this.applyHistory(undoHistory(this.historyFrom(this.state.query)));
    this.markHistoryBypassed();
    // Within a batch, the outermost call notifies once for everything.
    if (this.state.batchDepth === 0) this.notify(queryChange);

    return this;
  }

  /** Restores the most recently undone query. No-op when {@link QueryManager.canRedo} is `false`. */
  redo(): this {
    if (this.state.future.length === 0) return this;

    this.applyHistory(redoHistory(this.historyFrom(this.state.query)));
    this.markHistoryBypassed();
    if (this.state.batchDepth === 0) this.notify(queryChange);

    return this;
  }

  /** Discards all undo/redo history without changing the current query. */
  clearHistory(): this {
    this.markHistoryBypassed();
    this.applyHistory(clearHistory(this.historyFrom(this.state.query)));
    return this;
  }

  /**
   * The recorded history: `past` oldest first, `future` newest first. Both are copies, so
   * mutating them does not affect the manager.
   */
  getHistory(): { past: RG[]; future: RG[] } {
    return { past: [...this.state.past], future: [...this.state.future] };
  }

  // #endregion

  // #region Validation

  /**
   * Validates the current query with the configured validator.
   *
   * The result is cached until the query changes, so a custom `validator` with side effects (or
   * one that depends on anything other than the query) may run fewer times than expected.
   */
  validate(): boolean | ValidationMap {
    this.ensureCache();
    this.state.validation ??= this.state.validator(this.state.query);
    return this.state.validation;
  }

  // #endregion

  // #region Formatting

  /** Generates a JSON string from the current query. */
  format(): string;
  /** Generates a result based on the provided rule group processor. */
  format<TResult = unknown>(
    options: FormatQueryOptions & { ruleGroupProcessor: RuleGroupProcessor<TResult> }
  ): TResult;
  /** Generates a {@link ParameterizedSQL} object from the current query. */
  format(
    options: 'parameterized' | (FormatQueryOptions & { format: 'parameterized' })
  ): ParameterizedSQL;
  /** Generates a {@link ParameterizedNamedSQL} object from the current query. */
  format(
    options: 'parameterized_named' | (FormatQueryOptions & { format: 'parameterized_named' })
  ): ParameterizedNamedSQL;
  /** Generates a JsonLogic object from the current query. */
  format(options: 'jsonlogic' | (FormatQueryOptions & { format: 'jsonlogic' })): RQBJsonLogic;
  /** Generates an ElasticSearch query object from the current query. */
  format(
    options: 'elasticsearch' | (FormatQueryOptions & { format: 'elasticsearch' })
    // oxlint-disable-next-line typescript/no-explicit-any
  ): Record<string, any>;
  /** Generates a Pinecone metadata filter object from the current query. */
  format(
    options: 'pinecone' | (FormatQueryOptions & { format: 'pinecone' })
  ): Record<string, unknown>;
  /** Generates a Chroma `where` filter object from the current query. */
  format(options: 'chroma' | (FormatQueryOptions & { format: 'chroma' })): Record<string, unknown>;
  /** Generates a Weaviate `where` filter object from the current query. */
  format(
    options: 'weaviate' | (FormatQueryOptions & { format: 'weaviate' })
  ): Record<string, unknown>;
  /** Generates a Milvus boolean filter expression from the current query. */
  format(options: 'milvus' | (FormatQueryOptions & { format: 'milvus' })): string;
  /** Generates a Qdrant `Filter` object from the current query. */
  format(options: 'qdrant' | (FormatQueryOptions & { format: 'qdrant' })): Record<string, unknown>;
  /** Generates a MongoDB query object from the current query. */
  format(
    options: 'mongodb_query' | (FormatQueryOptions & { format: 'mongodb_query' })
    // oxlint-disable-next-line typescript/no-explicit-any
  ): Record<string, any>;
  /** Generates a Prisma ORM (version 7 or earlier) query object from the current query. */
  format(
    options: 'prisma' | (FormatQueryOptions & { format: 'prisma' })
    // oxlint-disable-next-line typescript/no-explicit-any
  ): Record<string, any>;
  /** Generates a Prisma ORM 8+ query function from the current query. */
  format(
    options: 'prisma_orm' | (FormatQueryOptions & { format: 'prisma_orm' })
  ): ReturnType<typeof defaultRuleGroupProcessorPrismaORM>;
  /** Generates a Drizzle ORM query object from the current query. */
  format(
    options: 'drizzle' | (FormatQueryOptions & { format: 'drizzle' })
  ): ReturnType<typeof defaultRuleGroupProcessorDrizzle>;
  /** Generates a TanStack DB query object from the current query. */
  format(
    options: 'tanstack_db' | (FormatQueryOptions & { format: 'tanstack_db' })
  ): ReturnType<typeof defaultRuleGroupProcessorTanStackDB>;
  /** Generates a Sequelize ORM query object from the current query. */
  format(
    options: 'sequelize' | (FormatQueryOptions & { format: 'sequelize' })
  ): ReturnType<typeof defaultRuleGroupProcessorSequelize>;
  /** Generates a diagnostics result from the current query. */
  format(
    options: 'diagnostics' | (FormatQueryOptions & { format: 'diagnostics' })
  ): DiagnosticsResult;
  /** Generates a query string in the requested format. */
  format(options: Exclude<ExportFormat, ExportObjectFormats>): string;
  /** Generates a query string in the requested format. */
  format(
    options: FormatQueryOptions & { format: Exclude<ExportFormat, ExportObjectFormats> }
  ): string;
  /** Generates a query string in the requested format. */
  format(options: FormatQueryOptions): string;
  format(options?: FormatQueryOptions | ExportFormat): unknown {
    return formatQuery(this.state.query, options as FormatQueryOptions);
  }

  // #endregion

  // #region Traversal

  /**
   * Yields every rule and group in the query, depth-first in pre-order, starting with the root
   * group itself. Combinator strings in independent-combinator groups are skipped.
   *
   * ```ts
   * for (const { node, path, parent } of qm.walk({ rulesOnly: true })) {
   *   console.log(path, node.field);
   * }
   * ```
   *
   * Traversal operates on the query as it was when iteration began, so mutating the manager
   * mid-iteration does not affect a walk already in progress. Because generators are lazy, that
   * happens on the first iteration step rather than when `walk` is called.
   *
   * @yields Every rule and group in the query, subject to `options`.
   */
  *walk(options: WalkOptions = {}): Generator<QueryNode<RG>> {
    const { from, rulesOnly, groupsOnly } = options;

    let start: RG | RuleType = this.state.query;
    let startPath: Path = [];
    let startParent: RG | null = null;

    if (from !== undefined) {
      const path = this.toPath(from);
      const node = path && findPath(path, this.state.query);
      // An unresolvable path or `id` yields nothing rather than falling back to the root.
      if (!path || !node) return;
      start = node as RG | RuleType;
      startPath = path;
      startParent =
        path.length === 0 ? null : (findPath(getParentPath(path), this.state.query) as RG);
    }

    for (const entry of this.walkFrom(start, startPath, startParent)) {
      if (rulesOnly && isRuleGroup(entry.node)) continue;
      if (groupsOnly && !isRuleGroup(entry.node)) continue;
      yield entry;
    }
  }

  /** Yields every rule in the query. Shorthand for `walk({ ...options, rulesOnly: true })`. */
  rules(options: Omit<WalkOptions, 'rulesOnly' | 'groupsOnly'> = {}): Generator<QueryNode<RG>> {
    return this.walk({ ...options, rulesOnly: true });
  }

  /**
   * Yields every group in the query, including the root group. Shorthand for
   * `walk({ ...options, groupsOnly: true })`.
   */
  groups(options: Omit<WalkOptions, 'rulesOnly' | 'groupsOnly'> = {}): Generator<QueryNode<RG>> {
    return this.walk({ ...options, groupsOnly: true });
  }

  /** Returns the first node matching `predicate`, or `null` if there is none. */
  find(
    predicate: (entry: QueryNode<RG>) => boolean,
    options: WalkOptions = {}
  ): QueryNode<RG> | null {
    for (const entry of this.walk(options)) {
      if (predicate(entry)) return entry;
    }
    return null;
  }

  /** Returns every node matching `predicate`. */
  filter(predicate: (entry: QueryNode<RG>) => boolean, options: WalkOptions = {}): QueryNode<RG>[] {
    const results: QueryNode<RG>[] = [];
    for (const entry of this.walk(options)) {
      if (predicate(entry)) results.push(entry);
    }
    return results;
  }

  /** Equivalent to {@link QueryManager.walk} with no options, enabling `for...of` and spread. */
  [Symbol.iterator](): Generator<QueryNode<RG>> {
    return this.walk();
  }

  // #endregion

  // #region Path utilities

  /**
   * Returns the rule or group at the given path, or `null` if the path can't be resolved.
   *
   * Unlike the standalone {@link findPath}, which can return `undefined` for an out-of-range
   * index, unresolvable paths are always normalized to `null` here.
   */
  findPath(path: Path): FindPathReturnType {
    return findPath(path, this.state.query) ?? null;
  }

  /**
   * Returns the rule or group with the given `id`, or `null` if there is none. Backed by an
   * index built once per query, so repeated lookups are constant time.
   */
  findID(id: string): FindPathReturnType {
    const path = this.index().get(id);
    // A path from the index always resolves, so no normalization is needed here.
    return path === undefined ? null : findPath(path, this.state.query);
  }

  /**
   * Returns the {@link Path} of the rule or group with the given `id`, or `null` if there is
   * none. Backed by an index built once per query, so repeated lookups are constant time.
   */
  getPathOfID(id: string): Path | null {
    return this.index().get(id) ?? null;
  }

  /**
   * Determines whether the rule or group at the given path is disabled, either itself or by an
   * ancestor group.
   */
  pathIsDisabled(path: Path): boolean {
    return pathIsDisabled(path, this.state.query);
  }

  /** Returns the rule or group at the given path or `id`, or `null` if it can't be resolved. */
  getNode(pathOrID: Path | string): FindPathReturnType {
    const path = this.toPath(pathOrID);
    return path === null ? null : (findPath(path, this.state.query) ?? null);
  }

  /**
   * Returns the rule at the given path or `id`, or `null` if it can't be resolved _or_ resolves
   * to a group.
   */
  getRule(pathOrID: Path | string): RuleType | null {
    const node = this.getNode(pathOrID);
    return node && !isRuleGroup(node) ? node : null;
  }

  /**
   * Returns the group at the given path or `id`, or `null` if it can't be resolved _or_
   * resolves to a rule.
   */
  getGroup(pathOrID: Path | string): RG | null {
    const node = this.getNode(pathOrID);
    return node && isRuleGroup(node) ? (node as RG) : null;
  }

  /**
   * Returns the group containing the rule or group at the given path or `id`. Returns `null`
   * for the root group, which has no parent, and when the target can't be resolved.
   */
  getParent(pathOrID: Path | string): RG | null {
    const path = this.toPath(pathOrID);
    if (path === null || path.length === 0) return null;
    // Confirm the target itself exists, so a bogus path doesn't return a real parent.
    if (!findPath(path, this.state.query)) return null;
    // An existing non-root node always has a parent group.
    return findPath(getParentPath(path), this.state.query) as RG;
  }

  // #endregion

  // #region Rule configuration

  /**
   * The normalized field list, as the `QueryBuilder` component would render it. Needed to
   * populate a field selector.
   */
  getFields(): FullOptionList<F> {
    return this.state.fields;
  }

  /**
   * The normalized combinator list, as the `QueryBuilder` component would render it. Needed to
   * populate a combinator selector.
   */
  getCombinators(): FullOptionList<C> {
    return this.state.combinators;
  }

  /**
   * The field configuration for a field name. When the field isn't configured, returns the same
   * minimal fallback (`{ name, value, label }`, all set to the field name) that
   * {@link QueryManager.getRuleContext} reports as `fieldData`, so both access paths agree.
   */
  getFieldData(field: string): F {
    return getFieldData(field, this.state.fieldMap) as F;
  }

  /** The operator list for a field, mirroring `QueryBuilder`'s precedence. */
  getOperators(field: string): FullOptionList<O> {
    return this.operatorsFor(field);
  }

  /** The value sources available for a field/operator pair. */
  getValueSources(field: string, operator: string): ValueSourceFullOptions {
    return this.valueSourcesFor(field, operator);
  }

  /** The match modes available for a field. */
  getMatchModes(field: string): MatchModeOptions {
    return this.matchModesFor(field);
  }

  /** The value option list for a field/operator pair. */
  getValues(field: string, operator: string): FullOptionList<Option> {
    return this.valuesFor(field, operator);
  }

  /** The value editor type for a field/operator pair. */
  getValueEditorType(field: string, operator: string): ValueEditorType {
    return this.valueEditorTypeFor(field, operator);
  }

  /**
   * The default `operator` for a field, identical to the operator
   * {@link QueryManager.createRule} would assign to a new rule on that field.
   */
  getRuleDefaultOperator(field: string): string {
    return this.defaultOperator(field);
  }

  /**
   * The default `value` for a rule, identical to the value {@link QueryManager.createRule} and
   * {@link QueryManager.update} would assign after a field or operator change.
   */
  getRuleDefaultValue(rule: RuleType): unknown {
    return this.defaultValue(rule);
  }

  /**
   * The flattened field record backing {@link QueryManager.getFieldData}, keyed by field name
   * with option groups flattened away.
   *
   * Treat the result as read-only. It may or may not be frozen depending on configuration, so
   * do not rely on frozen-ness to prevent mutation.
   */
  getFieldMap(): Partial<FullOptionRecord<F>> {
    return this.state.fieldMap;
  }

  /**
   * Resolves everything about a rule that depends on the field/operator configuration—field data,
   * operators, value editor type, value list, value sources, match modes, and validation result.
   * Returns `null` when the target can't be resolved or isn't a rule.
   *
   * This is the same derivation the `useRule` hook performs, so a non-React implementation can
   * render a rule without reimplementing the configuration precedence rules.
   */
  getRuleContext(pathOrID: Path | string): RuleContext<F> | null {
    const rule = this.getRule(pathOrID);
    if (!rule) return null;

    const validation = this.validate();

    return deriveRuleContext<F>(
      rule,
      {
        fields: this.state.fields as OptionList<F>,
        fieldMap: this.state.fieldMap,
        getInputType: (f: string, o: string, misc: { fieldData: F }) =>
          this.state.options.getInputType?.(f, o, misc) ?? null,
        getMatchModes: (f: string) => this.matchModesFor(f),
        getOperators: (f: string) => this.operatorsFor(f),
        getParameters: (f: string, o: string, misc: { fieldData: F }) =>
          this.parametersFor(f, o, misc),
        getValueEditorType: (f: string, o: string) => this.valueEditorTypeFor(f, o),
        getValues: (f: string, o: string) => this.valuesFor(f, o),
        getValueSources: (f: string, o: string) => this.getValueSources(f, o),
        getSubQueryBuilderProps: (f: string, misc: { fieldData: F }) =>
          this.state.options.getSubQueryBuilderProps?.(f, misc) ?? {},
      },
      {
        validationMap: typeof validation === 'boolean' ? {} : validation,
        id: rule.id,
      }
    );
  }

  /**
   * Resolves everything about a rule group that depends on the combinator configuration, plus its
   * validation result. Returns `null` when the target can't be resolved or isn't a group.
   *
   * This is the same derivation the `useRuleGroup` hook performs.
   */
  getRuleGroupContext(pathOrID: Path | string = []): RuleGroupContext<C> | null {
    const ruleGroup = this.getGroup(pathOrID);
    if (!ruleGroup) return null;

    const validation = this.validate();

    return deriveRuleGroupContext<C>(ruleGroup, this.state.combinators, {
      validationMap: typeof validation === 'boolean' ? {} : validation,
      id: ruleGroup.id,
    });
  }

  // #endregion

  // #region Query inspection

  /** Whether the current query uses independent combinators. */
  isIC(): boolean {
    return isRuleGroupTypeIC(this.state.query);
  }

  /**
   * Returns the signature describing how the current query differs from `other`, as used by
   * this manager's history coalescing.
   */
  signatureOf(other: RuleGroupTypeAny): string {
    return signatureOf(this.state.query, other);
  }

  /** Generates a {@link DiagnosticsResult}. Shorthand for `format('diagnostics')`. */
  diagnostics(): DiagnosticsResult {
    return formatQuery(this.state.query, 'diagnostics');
  }

  /**
   * Returns the current query, so `JSON.stringify(queryManager)` produces the same output as
   * `JSON.stringify(queryManager.getQuery())`.
   */
  toJSON(): RG {
    return this.state.query;
  }

  // #endregion

  // #region Transforms

  /**
   * Returns a new manager with the same configuration and the current query converted to use
   * independent combinators. Idempotent, and never modifies this manager. As with
   * {@link QueryManager.clone}, subscribers and history are not carried over.
   */
  toIC(): QueryManager<AsRuleGroup<ToRuleGroupTypeIC<RG>>, F, O, C> {
    return new QueryManager(
      convertToIC(this.state.query) as AsRuleGroup<ToRuleGroupTypeIC<RG>>,
      this.state.options
    );
  }

  /**
   * Returns a new manager with the same configuration and the current query converted to use a
   * single combinator per group. Idempotent, and never modifies this manager. As with
   * {@link QueryManager.clone}, subscribers and history are not carried over.
   */
  fromIC(): QueryManager<AsRuleGroup<ToRuleGroupType<RG>>, F, O, C> {
    return new QueryManager(
      convertFromIC(this.state.query) as AsRuleGroup<ToRuleGroupType<RG>>,
      this.state.options
    );
  }

  /**
   * Runs {@link transformQuery} against the current query and returns its result.
   *
   * Unlike {@link QueryManager.toIC}/{@link QueryManager.fromIC}, this returns the raw
   * transformed value rather than a new manager, since `transformQuery` can produce arbitrary
   * shapes that are no longer valid queries. This manager is never modified.
   */
  // oxlint-disable-next-line typescript/no-explicit-any, typescript/no-unnecessary-type-parameters
  transform<T = any>(options?: TransformQueryOptions<RG>): T {
    // oxlint-disable-next-line typescript/no-explicit-any
    return (transformQuery as any)(this.state.query, options);
  }

  // #endregion
}
