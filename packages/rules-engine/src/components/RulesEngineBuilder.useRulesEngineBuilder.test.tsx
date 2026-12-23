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

  it('only updates classnames when inline values change', () => {
    const { result, rerender } = renderHook(
      ({ cn }) => useRulesEngineBuilder({ classnames: { blockLabel: ['a', { [cn]: true }] } }),
      { wrapper, initialProps: { cn: 'b' } }
    );
    const first = result.current.classnames;
    expect(first.blockLabel).toBe('a b');
    rerender({ cn: 'b' });
    expect(result.current.classnames).toBe(first);
    rerender({ cn: 'c' });
    expect(result.current.classnames.blockLabel).toBe('a c');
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

  describe.each([false, true])('before the store is seeded (StrictMode: %s)', strict => {
    it.each([false, true])('retains updates (mount change: %s)', enableMountRulesEngineChange => {
      const onRulesEngineChange = vi.fn<(re: RulesEngine) => void>();
      const { result } = renderHook(
        () => {
          const re = useRulesEngineBuilder({
            defaultRulesEngine: { id: 'root', conditions: [] },
            enableMountRulesEngineChange,
            onRulesEngineChange,
          });
          const { onChange, onDefaultConsequentChange } = re;
          const hasRun = React.useRef(false);
          React.useLayoutEffect(() => {
            // Run once so StrictMode's second pass can't mask a lost update
            if (hasRun.current) return;
            hasRun.current = true;
            onChange(conditions);
            onDefaultConsequentChange(defaultConsequent);
          }, [onChange, onDefaultConsequentChange]);
          return re;
        },
        {
          wrapper: strict
            ? ({ children }) => <React.StrictMode>{wrapper({ children })}</React.StrictMode>
            : wrapper,
        }
      );
      const expected = { id: 'root', conditions, defaultConsequent };
      expect(onRulesEngineChange).toHaveBeenCalledTimes(enableMountRulesEngineChange ? 3 : 2);
      expect(onRulesEngineChange).toHaveBeenLastCalledWith(expected);
      expect(result.current.rulesEngine).toEqual(expected);
      expect(result.current.schema.getRulesEngine()).toEqual(expected);
    });
  });
});
