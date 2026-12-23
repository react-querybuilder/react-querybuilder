import type { FullField } from '@react-querybuilder/core';
import { controlKeys, defaultTranslations } from '@react-querybuilder/core';
import { renderHook } from '@testing-library/react';
import type { ComponentType, ReactNode } from 'react';
import { createElement } from 'react';
import { QueryBuilderContext } from '../components';
import { defaultControlElements } from '../defaults';
import type { ControlElementsProp, QueryBuilderContextProps, Translations } from '../types';
import { useMergedContext } from './useMergedContext';

type CE = ControlElementsProp<FullField, string>;

// oxlint-disable-next-line typescript/no-explicit-any
const comp = (): ComponentType<any> => () => null;

const getWrapper =
  (context: QueryBuilderContextProps) =>
  ({ children }: { children: ReactNode }) =>
    createElement(QueryBuilderContext.Provider, { value: context }, children);

const mergeControls = (props: CE | undefined, context: CE | undefined, finalize: boolean) =>
  renderHook(() => useMergedContext({ controlElements: props, finalize }), {
    wrapper: getWrapper({ controlElements: context }),
  }).result.current.controlElements as CE;

const mergeTranslations = (
  props: Partial<Translations> | undefined,
  context: Partial<Translations> | undefined,
  finalize: boolean
) =>
  renderHook(() => useMergedContext({ translations: props, finalize }), {
    wrapper: getWrapper({ translations: context }),
  }).result.current.translations;

it('merges context', () => {
  const customTranslations: Partial<Translations> = { addRule: { label: 'Add Rule' } };
  const hookResult = renderHook(useMergedContext, {
    initialProps: { finalize: false, translations: customTranslations },
  });
  expect(hookResult.result.current).toMatchObject(
    expect.objectContaining({ translations: customTranslations })
  );

  hookResult.rerender({ finalize: true, translations: customTranslations });
  expect(hookResult.result.current).toMatchObject(
    expect.objectContaining({
      translations: {
        ...defaultTranslations,
        addRule: { ...defaultTranslations.addRule, label: 'Add Rule' },
      },
    })
  );
});

describe('controlElements', () => {
  it('uses defaults for every control when finalized', () => {
    const result = mergeControls(undefined, undefined, true);
    expect(Object.keys(result).toSorted()).toEqual([...controlKeys].toSorted());
    for (const key of controlKeys) {
      expect(result[key]).toBe(defaultControlElements[key]);
    }
  });

  it('only defaults valueEditor when not finalized', () => {
    const result = mergeControls(undefined, undefined, false);
    for (const key of controlKeys) {
      expect(result[key]).toBe(
        key === 'valueEditor' ? defaultControlElements.valueEditor : undefined
      );
    }
  });

  it.each([true, false])('prefers props over context (finalize: %s)', finalize => {
    for (const key of controlKeys) {
      const [propComp, contextComp] = [comp(), comp()];
      expect(mergeControls({ [key]: propComp }, { [key]: contextComp }, finalize)[key]).toBe(
        propComp
      );
      expect(mergeControls(undefined, { [key]: contextComp }, finalize)[key]).toBe(contextComp);
    }
  });

  it.each([true, false])('renders nothing for null controls (finalize: %s)', finalize => {
    const contextComp = comp();
    for (const key of ['addRuleAction', 'fieldSelector', 'valueEditor'] as const) {
      const fromProps = mergeControls({ [key]: null }, { [key]: contextComp }, finalize)[key];
      expect(fromProps).not.toBe(contextComp);
      expect((fromProps as () => ReactNode)()).toBeNull();
      const fromContext = mergeControls(undefined, { [key]: null }, finalize)[key];
      expect((fromContext as () => ReactNode)()).toBeNull();
    }
    // `dragHandle` receives a ref
    expect(mergeControls({ dragHandle: null }, undefined, finalize).dragHandle).toHaveProperty(
      'render'
    );
  });

  it('ignores null bulk overrides', () => {
    const contextComp = comp();
    for (const key of ['actionElement', 'valueSelector'] as const) {
      const nulled = { [key]: null } as unknown as CE;
      expect(mergeControls(nulled, { [key]: contextComp }, true)[key]).toBe(contextComp);
      expect(mergeControls(nulled, undefined, true)[key]).toBe(defaultControlElements[key]);
      expect(mergeControls(nulled, undefined, false)[key]).toBeUndefined();
    }
  });

  it.each([
    ['actionElement', 'addRuleAction'],
    ['valueSelector', 'fieldSelector'],
  ] as const)('applies %s in order of precedence', (bulkKey, key) => {
    const [propBulk, contextBulk, specific] = [comp(), comp(), comp()];
    const props = { [bulkKey]: propBulk };
    const context = { [bulkKey]: contextBulk };

    expect(mergeControls(props, { ...context, [key]: specific }, true)[key]).toBe(propBulk);
    expect(mergeControls(props, { [key]: null }, true)[key]).toBe(propBulk);
    expect(mergeControls({ ...props, [key]: specific }, context, true)[key]).toBe(specific);
    expect(mergeControls(undefined, { ...context, [key]: specific }, true)[key]).toBe(specific);
    expect(mergeControls(undefined, context, true)[key]).toBe(contextBulk);

    // Not applied until finalized
    expect(mergeControls(props, context, false)[key]).toBeUndefined();
    // Not applied to controls without a matching suffix
    expect(mergeControls(props, context, true).shiftActions).toBe(
      defaultControlElements.shiftActions
    );
  });
});

describe('translations', () => {
  it('prefers props, then context, then defaults, per property', () => {
    expect(
      mergeTranslations(
        { addRule: { label: 'P' }, fields: { title: 'P' } },
        { addRule: { label: 'C', title: 'C' }, fields: { placeholderName: 'C' } },
        true
      )
    ).toEqual({
      ...defaultTranslations,
      addRule: { label: 'P', title: 'C' },
      fields: { ...defaultTranslations.fields, title: 'P', placeholderName: 'C' },
    });
  });

  it('only includes provided properties when not finalized', () => {
    expect(mergeTranslations(undefined, undefined, false)).toEqual({});
    expect(mergeTranslations({ addRule: { label: 'P' } }, { undo: { title: 'C' } }, false)).toEqual(
      { addRule: { label: 'P' }, undo: { title: 'C' } }
    );
  });
});

describe('reference stability', () => {
  const [addRuleAction, valueEditor] = [comp(), comp()];
  const getProps = () => ({
    finalize: true as const,
    controlClassnames: { rule: ['a', { b: true }] },
    controlElements: { addRuleAction } as CE,
    translations: { addRule: { label: 'P' } } as Partial<Translations>,
  });

  it('returns the same object when inline props are equivalent', () => {
    const { result, rerender } = renderHook(useMergedContext<FullField, string, true>, {
      initialProps: getProps(),
    });
    const initial = result.current;
    rerender(getProps());
    expect(result.current).toBe(initial);
  });

  it('only updates what changed', () => {
    const { result, rerender } = renderHook(useMergedContext<FullField, string, true>, {
      initialProps: getProps(),
    });
    let prev = result.current;

    rerender({ ...getProps(), controlElements: { addRuleAction, valueEditor } });
    expect(result.current.controlElements.valueEditor).toBe(valueEditor);
    expect(result.current.controlClassnames).toBe(prev.controlClassnames);
    expect(result.current.translations).toBe(prev.translations);

    rerender(getProps());
    expect(result.current.controlElements.valueEditor).toBe(defaultControlElements.valueEditor);
    prev = result.current;

    rerender({ ...getProps(), translations: { addRule: { label: 'P2' } } });
    expect(result.current.translations.addRule.label).toBe('P2');
    expect(result.current.controlElements).toBe(prev.controlElements);

    rerender({ ...getProps(), translations: { addRule: undefined } });
    expect(result.current.translations).toEqual(defaultTranslations);

    rerender({ ...getProps(), controlClassnames: { rule: ['a'] } });
    expect(result.current.controlClassnames.rule).toBe('a');
    expect(result.current.controlElements).toBe(prev.controlElements);
  });
});
