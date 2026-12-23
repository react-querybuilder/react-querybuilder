import type {
  Classnames,
  FullField,
  QueryBuilderFlags,
  RuleGroupTypeAny,
} from '@react-querybuilder/core';
import {
  controlKeys,
  defaultTranslations,
  mergeAnyTranslation,
  mergeClassnames,
  objectKeys,
  preferFlagProps,
  preferProp,
} from '@react-querybuilder/core';
import type { ComponentType, ForwardRefExoticComponent, RefAttributes } from 'react';
import { forwardRef, useContext, useMemo } from 'react';
import { QueryBuilderContext } from '../components';
import { defaultControlElements } from '../defaults';
import type {
  Controls,
  DragHandleProps,
  QueryBuilderContextProps,
  Translations,
  TranslationsFull,
} from '../types';
import { useReusedValue } from './useReusedValue';

export type UseMergedContextParams<
  F extends FullField = FullField,
  O extends string = string,
  Finalize extends boolean | undefined = undefined,
> = QueryBuilderContextProps<F, O> & {
  initialQuery?: RuleGroupTypeAny;
  qbId?: string;
  /**
   * When true, props and context are merged with defaults to ensure all properties
   * are defined. Action elements and value selectors are merged with their respective
   * bulk override components. Only needs to be true when run from `QueryBuilder`.
   */
  finalize?: Finalize;
};

export interface UseMergedContext<
  F extends FullField = FullField,
  O extends string = string,
  Finalize extends boolean | undefined = undefined,
>
  extends QueryBuilderContextProps<F, O>, QueryBuilderFlags {
  enableDragAndDrop: Finalize extends true ? boolean : boolean | undefined;
  initialQuery?: RuleGroupTypeAny;
  qbId?: string;
  controlElements: Finalize extends true ? Controls<F, O> : Partial<Controls<F, O>>;
  controlClassnames: Classnames;
  translations: Finalize extends true ? TranslationsFull : Partial<Translations>;
}

const nullComp = () => null;
const nullFwdComp: ForwardRefExoticComponent<DragHandleProps & RefAttributes<HTMLElement>> =
  /* @__PURE__ */ forwardRef(nullComp);
const emptyObject = {} as const;

// oxlint-disable-next-line typescript/no-explicit-any
type AnyControls = { [K in keyof Controls<FullField, string>]?: ComponentType<any> | null };
type AnyTranslations = Record<string, Record<string, unknown> | undefined>;

const defaultTranslationsMap = defaultTranslations as Record<string, Record<string, unknown>>;

// Assumes `prev` and `next` always have the same keys
const reuseShallow = <T extends object>(prev: T, next: T): T =>
  prev === next || objectKeys(next).every(key => prev[key] === next[key]) ? prev : next;

const reuseControlElements = (prev: AnyControls, next: AnyControls): AnyControls =>
  prev === next || controlKeys.every(key => prev[key] === next[key]) ? prev : next;

const reuseTranslations = (prev: AnyTranslations, next: AnyTranslations): AnyTranslations =>
  prev === next ||
  objectKeys(defaultTranslationsMap).every(
    el =>
      prev[el] === next[el] ||
      objectKeys(defaultTranslationsMap[el]).every(key => prev[el]?.[key] === next[el]?.[key])
  )
    ? prev
    : next;

const resolveControlElement = (
  name: keyof AnyControls,
  props: AnyControls,
  context: AnyControls,
  finalize: boolean | undefined
): AnyControls[keyof AnyControls] => {
  // `valueEditor` gets its default even when not finalizing
  const getDefault = () =>
    finalize || name === 'valueEditor' ? (defaultControlElements as AnyControls)[name] : undefined;

  // `null` doesn't disable the bulk overrides themselves
  if (name === 'actionElement' || name === 'valueSelector') {
    return props[name] ?? context[name] ?? getDefault();
  }

  const nc = name === 'dragHandle' ? nullFwdComp : nullComp;
  const bulkOverride = finalize
    ? name.endsWith('Action')
      ? 'actionElement'
      : name.endsWith('Selector')
        ? 'valueSelector'
        : undefined
    : undefined;

  for (const source of [props, context]) {
    if (source[name] === null) return nc;
    const comp = source[name] ?? (bulkOverride && source[bulkOverride]);
    if (comp) return comp;
  }
  return getDefault();
};

const mergeControlElements = (
  props: AnyControls,
  context: AnyControls,
  finalize: boolean | undefined
): AnyControls => {
  const result: AnyControls = {};
  for (const name of controlKeys) {
    const comp = resolveControlElement(name, props, context, finalize);
    if (comp !== undefined) result[name] = comp;
  }
  return result;
};

const mergePropContextTranslations = (
  props: AnyTranslations,
  context: AnyTranslations,
  finalize: boolean | undefined
): AnyTranslations => {
  const result: AnyTranslations = {};
  for (const el of objectKeys(defaultTranslationsMap)) {
    const keyPropContextMap: Record<string, [unknown, unknown]> = {};
    for (const key of objectKeys(defaultTranslationsMap[el])) {
      keyPropContextMap[key] = [props[el]?.[key], context[el]?.[key]];
    }
    Object.assign(
      result,
      mergeAnyTranslation(el, keyPropContextMap, finalize ? defaultTranslationsMap : undefined)
    );
  }
  return result;
};

/**
 * Merges inherited context values with props, giving precedence to props.
 *
 * @group Hooks
 */
export const useMergedContext = <
  F extends FullField = FullField,
  O extends string = string,
  Finalize extends boolean | undefined = undefined,
>({
  finalize,
  ...props
}: UseMergedContextParams<F, O, Finalize>): UseMergedContext<F, O, Finalize> => {
  const rqbContext: QueryBuilderContextProps<F, O> = useContext(QueryBuilderContext);

  // `props` is new on every render, so compare the resulting primitives instead of memoizing
  const queryBuilderFlags = useReusedValue(
    preferFlagProps(props, rqbContext, finalize),
    reuseShallow
  );

  // Drag-and-drop should be disabled if context sets it to false because
  // QueryBuilderDnD might not have loaded react-dnd yet. Therefore we prefer
  // the prop here only if context is true or undefined.
  const enableDragAndDrop = finalize
    ? rqbContext.enableDragAndDrop !== false &&
      preferProp(false, props.enableDragAndDrop, rqbContext.enableDragAndDrop)
    : (props.enableDragAndDrop ?? rqbContext.enableDragAndDrop!);

  const mergedClassnames = useMemo(
    // Classname defaults are all empty strings, so a base/defaults argument
    // contributes nothing to the merge; merge context and props directly.
    () => mergeClassnames(rqbContext.controlClassnames, props.controlClassnames),
    [rqbContext.controlClassnames, props.controlClassnames]
  );

  // Compare the output since inline array/object classnames are never equal
  const controlClassnames = useReusedValue(mergedClassnames, reuseShallow);

  // Consumers often define these inline, so reuse the previous objects if they're equivalent
  const propsCE = useReusedValue<AnyControls>(
    (props.controlElements as AnyControls | undefined) ?? emptyObject,
    reuseControlElements
  );
  const contextCE = useReusedValue<AnyControls>(
    (rqbContext.controlElements as AnyControls | undefined) ?? emptyObject,
    reuseControlElements
  );
  const controlElements = useMemo(
    () => mergeControlElements(propsCE, contextCE, finalize),
    [contextCE, finalize, propsCE]
  ) as Finalize extends true ? Controls<F, O> : Partial<Controls<F, O>>;

  const propsT = useReusedValue<AnyTranslations>(
    (props.translations as AnyTranslations | undefined) ?? emptyObject,
    reuseTranslations
  );
  const contextT = useReusedValue<AnyTranslations>(
    (rqbContext.translations as AnyTranslations | undefined) ?? emptyObject,
    reuseTranslations
  );
  const translations = useMemo(
    () => mergePropContextTranslations(propsT, contextT, finalize),
    [contextT, finalize, propsT]
  ) as Finalize extends true ? TranslationsFull : Partial<Translations>;

  const { initialQuery, qbId } = props;

  return useMemo(
    () => ({
      ...queryBuilderFlags,
      controlClassnames,
      controlElements,
      enableDragAndDrop,
      translations,
      initialQuery,
      qbId,
    }),
    [
      controlClassnames,
      controlElements,
      enableDragAndDrop,
      initialQuery,
      qbId,
      queryBuilderFlags,
      translations,
    ]
  );
};
