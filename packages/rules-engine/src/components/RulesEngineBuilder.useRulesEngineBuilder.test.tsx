// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import * as React from 'react';
import { QueryBuilderStateContext, queryBuilderStore } from 'react-querybuilder';
import { Provider } from 'react-redux';
import type { RulesEngine } from '../types';
import { useRulesEngineBuilder } from './RulesEngineBuilder.useRulesEngineBuilder';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <Provider store={queryBuilderStore} context={QueryBuilderStateContext}>
    {children}
  </Provider>
);

describe('useRulesEngineBuilder memoization', () => {
  it('keeps merged translations referentially stable across re-renders', () => {
    const { result, rerender } = renderHook(() => useRulesEngineBuilder(), { wrapper });
    const first = result.current.schema.translations;
    rerender();
    expect(result.current.schema.translations).toBe(first);
  });

  it('keeps merged classnames referentially stable across re-renders', () => {
    const { result, rerender } = renderHook(() => useRulesEngineBuilder(), { wrapper });
    const first = result.current.classnames;
    rerender();
    expect(result.current.classnames).toBe(first);
  });
});

describe('useRulesEngineBuilder callbacks', () => {
  const conditions: RulesEngine['conditions'] = [
    { id: 'c0', antecedent: { id: 'g0', combinator: 'and', rules: [] } },
  ];
  const defaultConsequent = { type: 'log' };

  it.each(['conditions first', 'default consequent first'])(
    'retains both updates from the same tick (%s)',
    order => {
      const { result } = renderHook(() => useRulesEngineBuilder(), { wrapper });
      const { onChange, onDefaultConsequentChange } = result.current;
      const updates = [
        () => onChange(conditions),
        () => onDefaultConsequentChange(defaultConsequent),
      ];
      if (order !== 'conditions first') updates.reverse();
      act(() => {
        for (const update of updates) update();
      });
      expect(result.current.rulesEngine).toMatchObject({ conditions, defaultConsequent });
      expect(result.current.onChange).toBe(onChange);
      expect(result.current.onDefaultConsequentChange).toBe(onDefaultConsequentChange);
    }
  );

  it('accepts updates before the store is seeded', () => {
    const onRulesEngineChange = vi.fn<(re: RulesEngine) => void>();
    renderHook(
      () => {
        const { onChange, onDefaultConsequentChange } = useRulesEngineBuilder({
          defaultRulesEngine: { id: 'root', conditions: [] },
          enableMountRulesEngineChange: false,
          onRulesEngineChange,
        });
        React.useLayoutEffect(() => {
          onChange(conditions);
          onDefaultConsequentChange(defaultConsequent);
        }, [onChange, onDefaultConsequentChange]);
      },
      { wrapper }
    );
    expect(onRulesEngineChange).toHaveBeenLastCalledWith({
      id: 'root',
      conditions,
      defaultConsequent,
    });
  });
});
