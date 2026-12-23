import type {
  FullOptionList,
  Path,
  RuleGroupType,
  RuleGroupTypeAny,
} from '@react-querybuilder/core';
import {
  clsx,
  generateID,
  getFirstOption,
  mergeAnyTranslations,
  prepareOptionList,
} from '@react-querybuilder/core';
import {
  useCallback,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  defaultPlaceholderLabel,
  defaultPlaceholderName,
  isRuleGroupTypeIC,
  queryBuilderStore,
} from 'react-querybuilder';
import { defaultClassnamesRE, defaultTranslationsRE, standardClassnamesRE } from '../defaults';
import { useMergeComponents } from '../hooks';
import { getRulesEngineSelectorById, useRulesEngineBuilderSelector } from '../redux';
import {
  _RQB_INTERNAL_dispatchThunk,
  useRQB_INTERNAL_QueryBuilderDispatch,
  useRQB_INTERNAL_QueryBuilderStore,
} from '../redux/_internal';
import { rulesEngineSlice } from '../redux/rulesEngineSlice';
import type {
  ClassnamesRE,
  ComponentsRE,
  Consequent,
  FullConsequentTypeOption,
  RECondition,
  REConditionAny,
  REConditionCascade,
  REConditionIC,
  RulesEngine,
  RulesEngineAny,
  RulesEngineProps,
  SchemaRE,
  TranslationsFullRE,
} from '../types';
import {
  addRE,
  findConditionPath,
  getConditionPathOfID,
  mergeClassnamesRE,
  moveRE,
  prepareRulesEngine,
  removeRE,
  updateRE,
} from '../utils';

const defaultConditionIC: REConditionIC = { antecedent: { rules: [] } };
const defaultCondition: RECondition = { antecedent: { combinator: 'and', rules: [] } };
const returnTrue = () => true;
// Stable empty-object default; a fresh `{}` literal default would break the
// `translations` memo (new identity every render) and cascade into `schema`.
const emptyObject = {} as const;
// Avoids React 18's `useLayoutEffect` SSR warning
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

queryBuilderStore.addSlice(rulesEngineSlice);

/**
 * Prepares and manages state for {@link RulesEngineBuilder}.
 *
 * @group Hooks
 */
export const useRulesEngineBuilder = <RG extends RuleGroupTypeAny = RuleGroupType>(
  props: RulesEngineProps = {}
): {
  consequentTypes: FullOptionList<FullConsequentTypeOption>;
  classnames: ClassnamesRE;
  components: ComponentsRE;
  onChange: (conditions: REConditionCascade<RG>) => void;
  onDefaultConsequentChange: (defaultConsequent?: Consequent) => void;
  rulesEngine: RulesEngineAny;
  schema: SchemaRE;
  wrapperClassName: string;
  headerClassName: string;
  bodyClassName: string;
} => {
  const [reId] = useState(generateID);

  const {
    rulesEngine: rulesEngineProp,
    defaultRulesEngine: defaultRulesEngineProp,
    consequentTypes: consequentTypesProp,
    getConsequentTypes,
    enableMountRulesEngineChange = true,
    allowDefaultConsequents = true,
    allowNestedConditions = true,
    autoSelectConsequentType = true,
    suppressStandardClassnames = false,
    showBranches = false,
    showShiftActions = false,
    addConsequentToNewConditions = false,
    onRulesEngineChange,
    onAddCondition = returnTrue,
    onRemoveCondition = returnTrue,
    onMoveCondition = returnTrue,
    classnames: classnamesProp = defaultClassnamesRE,
    components: componentsProp,
    translations: translationsProp = emptyObject,
    queryBuilderProps,
    idGenerator = generateID,
  } = props;

  // #region Classnames
  const classnamesMerged = useMemo(
    // Classname defaults are all empty strings, so a base/defaults argument
    // contributes nothing to the merge; merge the prop directly.
    () => mergeClassnamesRE(classnamesProp),
    [classnamesProp]
  );
  const classnames = useMemo(
    (): ClassnamesRE => ({
      blockLabel: classnamesMerged.blockLabel,
      blockLabelElse: classnamesMerged.blockLabelElse,
      blockLabelIf: classnamesMerged.blockLabelIf,
      blockLabelIfElse: classnamesMerged.blockLabelIfElse,
      blockLabelThen: classnamesMerged.blockLabelThen,
      blockLabelWhen: classnamesMerged.blockLabelWhen,
      blockLabelAlways: classnamesMerged.blockLabelAlways,
      conditionBuilder: classnamesMerged.conditionBuilder,
      conditionBuilderBody: classnamesMerged.conditionBuilderBody,
      conditionBuilderHeader: classnamesMerged.conditionBuilderHeader,
      consequentBuilder: classnamesMerged.consequentBuilder,
      consequentBuilderBody: classnamesMerged.consequentBuilderBody,
      consequentBuilderHeader: classnamesMerged.consequentBuilderHeader,
      consequentBuilderStandalone: classnamesMerged.consequentBuilderStandalone,
      rulesEngineBuilder: classnamesMerged.rulesEngineBuilder,
      rulesEngineHeader: classnamesMerged.rulesEngineHeader,
      rulesEngineBody: classnamesMerged.rulesEngineBody,
      evaluationMode: classnamesMerged.evaluationMode,
      shiftActions: classnamesMerged.shiftActions,
    }),
    [
      classnamesMerged.blockLabel,
      classnamesMerged.blockLabelElse,
      classnamesMerged.blockLabelIf,
      classnamesMerged.blockLabelIfElse,
      classnamesMerged.blockLabelThen,
      classnamesMerged.blockLabelWhen,
      classnamesMerged.blockLabelAlways,
      classnamesMerged.conditionBuilder,
      classnamesMerged.conditionBuilderBody,
      classnamesMerged.conditionBuilderHeader,
      classnamesMerged.consequentBuilder,
      classnamesMerged.consequentBuilderBody,
      classnamesMerged.consequentBuilderHeader,
      classnamesMerged.consequentBuilderStandalone,
      classnamesMerged.rulesEngineBuilder,
      classnamesMerged.rulesEngineHeader,
      classnamesMerged.rulesEngineBody,
      classnamesMerged.evaluationMode,
      classnamesMerged.shiftActions,
    ]
  );
  const headerClassName = useMemo(
    () =>
      clsx(
        suppressStandardClassnames || standardClassnamesRE.rulesEngineHeader,
        classnames.rulesEngineHeader
      ),
    [classnames.rulesEngineHeader, suppressStandardClassnames]
  );
  const bodyClassName = useMemo(
    () =>
      clsx(
        suppressStandardClassnames || standardClassnamesRE.rulesEngineBody,
        classnames.rulesEngineBody
      ),
    [classnames.rulesEngineBody, suppressStandardClassnames]
  );
  const wrapperClassName = useMemo(
    () =>
      clsx(
        suppressStandardClassnames || standardClassnamesRE.rulesEngineBuilder,
        showBranches && standardClassnamesRE.rulesEngineBuilder + '-branches',
        classnames.rulesEngineBuilder
        // TODO: implement locking and validation
        // // custom conditional classes
        // rulesEngineDisabled && classnames.disabled,
        // typeof validationResult === 'boolean' && validationResult && classnames.valid,
        // typeof validationResult === 'boolean' && !validationResult && classnames.invalid,
        // // standard conditional classes
        // suppressStandardClassnames || {
        //   [standardClassnames.disabled]: rulesEngineDisabled,
        //   [standardClassnames.valid]: typeof validationResult === 'boolean' && validationResult,
        //   [standardClassnames.invalid]: typeof validationResult === 'boolean' && !validationResult,
        // }
      ),
    [classnames.rulesEngineBuilder, showBranches, suppressStandardClassnames]
  );
  // #endregion

  // #region Prop prep
  const components = useMergeComponents(componentsProp);

  const translations = useMemo(
    () =>
      mergeAnyTranslations(
        defaultTranslationsRE,
        translationsProp as Partial<TranslationsFullRE>
      ) as TranslationsFullRE,
    [translationsProp]
  );
  // #endregion

  // #region `consequentTypes`
  const { optionList: consequentTypes, defaultOption: defaultConsequentType } = useMemo(
    () =>
      prepareOptionList<FullConsequentTypeOption>({
        optionList: consequentTypesProp ?? [],
        placeholder: {
          placeholderName: defaultPlaceholderName,
          placeholderLabel: defaultPlaceholderLabel,
          placeholderGroupLabel: defaultPlaceholderLabel,
        },
        labelMap: {},
        baseOption: {},
        autoSelectOption: autoSelectConsequentType,
      }),
    [autoSelectConsequentType, consequentTypesProp]
  );

  const getConsequentTypesMain = useCallback(
    (conditionPath: Path, antecedent: RuleGroupTypeAny, context?: unknown) =>
      prepareOptionList<FullConsequentTypeOption>({
        optionList: getConsequentTypes?.(conditionPath, antecedent, context) ?? consequentTypes,
        placeholder: {
          placeholderName: defaultPlaceholderName,
          placeholderLabel: defaultPlaceholderLabel,
          placeholderGroupLabel: defaultPlaceholderLabel,
        },
        autoSelectOption: autoSelectConsequentType,
      }).optionList,
    [getConsequentTypes, consequentTypes, autoSelectConsequentType]
  );
  // #endregion

  // #region Default consequent type
  const getDefaultConsequentType = useCallback(
    (conditionPath: Path, antecedent: RuleGroupTypeAny, context?: unknown): string =>
      getFirstOption(getConsequentTypesMain(conditionPath, antecedent, context)) ??
      defaultConsequentType.value,
    [getConsequentTypesMain, defaultConsequentType]
  );
  // #endregion

  // #region Controlled vs uncontrolled mode

  // TODO: set up c/uc for RE
  // useControlledOrUncontrolled({
  //   defaultQuery: defaultQueryProp,
  //   queryProp,
  // });

  const qbStore = useRQB_INTERNAL_QueryBuilderStore();
  const queryBuilderDispatch = useRQB_INTERNAL_QueryBuilderDispatch();

  const rulesEngineSelector = useMemo(() => getRulesEngineSelectorById(reId), [reId]);
  const storeRulesEngine = useRulesEngineBuilderSelector(rulesEngineSelector);
  // Rules engine that has been committed (or retained on unmount) but not yet synced to the store
  const pendingRulesEngine = useRef<RulesEngineAny>(undefined);
  const getRulesEngine = useCallback(
    () => pendingRulesEngine.current ?? rulesEngineSelector(qbStore.getState()),
    [qbStore, rulesEngineSelector]
  );

  // const fallbackRulesEngine = useMemo(() => createRulesEngine(), [createRulesEngine]);
  const fallbackRulesEngine = useMemo<RulesEngine>(
    () => ({ conditions: [{ antecedent: { combinator: 'and', rules: [] } }] }),
    []
  );

  const candidateRulesEngine =
    rulesEngineProp ?? storeRulesEngine ?? defaultRulesEngineProp ?? fallbackRulesEngine;
  // Returns the same object if already prepared, e.g. when the user passes back the parameter from
  // the `onRulesEngineChange` callback. Memoized so that generated `id`s are stable across renders.
  // `idGenerator` is omitted from the deps so that an inline generator doesn't regenerate them.
  const rulesEngine = useMemo(
    (): RulesEngineAny => prepareRulesEngine(candidateRulesEngine, { idGenerator }),
    // oxlint-disable-next-line react/memo-dependencies, react/exhaustive-deps
    [candidateRulesEngine]
  );

  // Last committed rules engine, i.e. the one that descendants' props are based on. Updated in an
  // insertion effect so that it's current when descendants' layout effects run.
  const rulesEngineRef = useRef(rulesEngine);
  useInsertionEffect(() => {
    rulesEngineRef.current = rulesEngine;
  }, [rulesEngine]);

  // If the prepared rules engine doesn't match the one in the store (usually because a new
  // `rulesEngine` prop was passed in), update the store _without_ calling `onRulesEngineChange`.
  // Descendants' effects run before this component's, so the replacement is exposed to them in an
  // insertion effect (which precedes all layout effects, but can't dispatch) and then stored in a
  // layout effect (which precedes all passive effects). If a descendant dispatches an update in
  // between, that update is already based on the replacement and must not be overwritten.
  // Initial seeding is left to the mount effect below.
  useInsertionEffect(() => {
    if (storeRulesEngine && rulesEngine !== storeRulesEngine) {
      pendingRulesEngine.current = rulesEngine;
    }
  }, [rulesEngine, storeRulesEngine]);
  useIsomorphicLayoutEffect(() => {
    const pending = pendingRulesEngine.current;
    if (!pending) return;
    pendingRulesEngine.current = undefined;
    queryBuilderDispatch(
      _RQB_INTERNAL_dispatchThunk({
        payload: { reId, rulesEngine: pending },
        onRulesEngineChange: undefined,
      })
    );
  }, [rulesEngine, reId, storeRulesEngine, queryBuilderDispatch]);

  const antecedent1 = rulesEngine.conditions[0]?.antecedent;
  const independentCombinators = useMemo(() => isRuleGroupTypeIC(antecedent1), [antecedent1]);

  const hasRunMountRulesEngineChange = useRef(false);
  useEffect(() => {
    if (hasRunMountRulesEngineChange.current) return;
    hasRunMountRulesEngineChange.current = true;
    queryBuilderDispatch(
      _RQB_INTERNAL_dispatchThunk({
        // Descendants' effects may have already dispatched an update
        payload: { reId, rulesEngine: getRulesEngine() ?? rulesEngine },
        onRulesEngineChange:
          // Leave `onRulesEngineChange` undefined if `enableMountRulesEngineChange` is disabled
          enableMountRulesEngineChange && typeof onRulesEngineChange === 'function'
            ? onRulesEngineChange
            : undefined,
      })
    );
  }, [
    enableMountRulesEngineChange,
    getRulesEngine,
    onRulesEngineChange,
    reId,
    queryBuilderDispatch,
    rulesEngine,
  ]);

  // Remove this instance's state from the store on unmount. Keep it as pending so that the layout
  // effect above restores it, including any updates, after StrictMode's simulated unmount.
  useEffect(
    () => () => {
      pendingRulesEngine.current = getRulesEngine();
      queryBuilderDispatch(rulesEngineSlice.actions.unsetRulesEngineState({ reId }));
    },
    [getRulesEngine, queryBuilderDispatch, reId]
  );

  /**
   * Updates the redux-based rulesEngine, then calls `onRulesEngineChange` with the updated
   * rulesEngine object. NOTE: `useCallback` is only effective here when the user's
   * `onRulesEngineChange` handler is undefined or has a stable reference, which usually
   * means that it's wrapped in its own `useCallback`.
   */
  const dispatchRulesEngine = useCallback(
    (newRulesEngine: RulesEngineAny) => {
      pendingRulesEngine.current = undefined;
      queryBuilderDispatch(
        _RQB_INTERNAL_dispatchThunk({
          payload: { reId, rulesEngine: newRulesEngine },
          onRulesEngineChange,
        })
      );
    },
    [onRulesEngineChange, reId, queryBuilderDispatch]
  );
  // #endregion

  // #region Actions
  const onChange = useCallback(
    (conditions: REConditionCascade<RG>) => {
      // Store is empty until the mount effect runs
      const reLocal = getRulesEngine() ?? rulesEngineRef.current;
      const newRE = { ...reLocal, conditions } as RulesEngine;
      dispatchRulesEngine(newRE);
    },
    [dispatchRulesEngine, getRulesEngine]
  );

  const onDefaultConsequentChange = useCallback(
    (defaultConsequent?: Consequent) => {
      const reLocal = getRulesEngine() ?? rulesEngineRef.current;
      const newRE = { ...reLocal, defaultConsequent };
      dispatchRulesEngine(newRE);
    },
    [dispatchRulesEngine, getRulesEngine]
  );

  const addCondition = useCallback(
    (
      parentConditionPath: Path,
      condition: REConditionAny = independentCombinators ? defaultConditionIC : defaultCondition
    ) => {
      const reLocal = getRulesEngine();
      // v8 ignore if
      if (!reLocal) return;
      // if (pathIsDisabled(parentConditionPath, reLocal) || rulesEngineDisabled) {
      //   log({ reId, type: LogType.parentPathDisabled, condition, parentConditionPath, rulesEngine: reLocal });
      //   return;
      // }
      const nextCondition = onAddCondition(condition, parentConditionPath, reLocal);
      if (!nextCondition) {
        // log({ reId, type: LogType.onAddConditionFalse, condition, parentConditionPath, rulesEngine: reLocal });
        return;
      }
      const newCondition = nextCondition === true ? condition : nextCondition;
      const newConditionPath = [
        ...parentConditionPath,
        findConditionPath(parentConditionPath, reLocal)?.conditions?.length ?? 0,
      ];
      const conditionToAdd =
        addConsequentToNewConditions && !newCondition.consequent
          ? {
              ...newCondition,
              consequent: {
                type: getDefaultConsequentType(newConditionPath, newCondition.antecedent),
              },
            }
          : newCondition;
      const newRulesEngine = addRE(reLocal, conditionToAdd, parentConditionPath, {
        idGenerator,
      });
      // log({ reId, type: LogType.add, rulesEngine: reLocal, newRulesEngine, newCondition, parentConditionPath });
      dispatchRulesEngine(newRulesEngine);
    },
    [
      addConsequentToNewConditions,
      dispatchRulesEngine,
      getDefaultConsequentType,
      getRulesEngine,
      idGenerator,
      independentCombinators,
      onAddCondition,
    ]
  );

  const removeCondition = useCallback(
    (conditionPath: Path) => {
      const reLocal = getRulesEngine();
      // v8 ignore if
      if (!reLocal) return;
      // if (pathIsDisabled(path, reLocal) || rulesEngineDisabled) {
      //   log({ reId, type: LogType.pathDisabled, path, rulesEngine: reLocal });
      //   return;
      // }
      const condition = findConditionPath(conditionPath, reLocal);
      // v8 ignore else
      if (condition) {
        if (onRemoveCondition(condition as REConditionAny, conditionPath, reLocal)) {
          const newRE = removeRE(reLocal, conditionPath);
          // log({ reId, type: LogType.remove, rulesEngine: reLocal, newRE, path: conditionPath, condition });
          dispatchRulesEngine(newRE);
        } //else {
        //   log({ reId, type: LogType.onRemoveFalse, condition, path: conditionPath, rulesEngine: reLocal });
        // }
      }
    },
    [dispatchRulesEngine, getRulesEngine, onRemoveCondition]
  );

  const moveCondition = useCallback(
    (conditionPath: Path, direction: 'up' | 'down') => {
      const reLocal = getRulesEngine();
      // v8 ignore if
      if (!reLocal) return;
      const condition = findConditionPath(conditionPath, reLocal);
      // v8 ignore else
      if (condition) {
        const newRE = moveRE(reLocal, conditionPath, direction);
        const nextRE = onMoveCondition(
          condition as REConditionAny,
          conditionPath,
          direction,
          reLocal,
          newRE
        );
        if (!nextRE) return;
        dispatchRulesEngine(nextRE === true ? newRE : nextRE);
      }
    },
    [dispatchRulesEngine, getRulesEngine, onMoveCondition]
  );

  const updateCondition = useCallback(
    (conditionPath: Path, property: string, value: unknown) => {
      // Store is empty until the mount effect runs
      const reLocal = getRulesEngine() ?? rulesEngineRef.current;
      // `conditionPath` is relative to the last render, so if the condition has since been moved,
      // follow it by `id`. Paths not in the last render (new conditions) are used as is.
      const id =
        conditionPath.length > 0
          ? findConditionPath(conditionPath, rulesEngineRef.current)?.id
          : undefined;
      const currentPath =
        !id || findConditionPath(conditionPath, reLocal)?.id === id
          ? conditionPath
          : getConditionPathOfID(id, reLocal);
      // Condition has been removed
      if (!currentPath) return;
      const newRE = updateRE(reLocal, property, value, currentPath);
      // Nested query builders report their unchanged query on mount
      if (newRE === reLocal) return;
      dispatchRulesEngine(newRE);
    },
    [dispatchRulesEngine, getRulesEngine]
  );
  // #endregion

  // #region Schema
  const evaluationMode = rulesEngine.evaluationMode ?? 'cascade';
  const schema = useMemo(
    (): SchemaRE => ({
      addCondition,
      allowDefaultConsequents,
      allowNestedConditions,
      autoSelectConsequentType,
      classnames,
      components,
      consequentTypes,
      dispatchRulesEngine,
      evaluationMode,
      getRulesEngine,
      defaultConsequentType,
      getConsequentTypes: getConsequentTypesMain,
      getDefaultConsequentType,
      moveCondition,
      queryBuilderProps,
      reId,
      removeCondition,
      showShiftActions,
      suppressStandardClassnames,
      translations,
      updateCondition,
    }),
    [
      addCondition,
      allowDefaultConsequents,
      allowNestedConditions,
      autoSelectConsequentType,
      classnames,
      components,
      consequentTypes,
      defaultConsequentType,
      dispatchRulesEngine,
      evaluationMode,
      getConsequentTypesMain,
      getDefaultConsequentType,
      getRulesEngine,
      moveCondition,
      queryBuilderProps,
      reId,
      removeCondition,
      showShiftActions,
      suppressStandardClassnames,
      translations,
      updateCondition,
    ]
  );
  // #endregion

  return {
    classnames,
    components,
    consequentTypes,
    onChange,
    onDefaultConsequentChange,
    rulesEngine,
    schema,
    wrapperClassName,
    headerClassName,
    bodyClassName,
  };
};
