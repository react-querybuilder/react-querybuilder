// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import * as React from 'react';
import { queryBuilderStore } from 'react-querybuilder';
import type { RqbState } from '../redux/types';
import type { ConditionProps, RulesEngine, RulesEngineProps, SchemaRE } from '../types';
import { removeRE, updateRE } from '../utils';
import { RulesEngineBuilder } from './RulesEngineBuilder';

const consequentTypes = [
  { name: 'log', label: 'Log' },
  { name: 'warn', label: 'Warn' },
];

const makeRE = (...types: string[]): RulesEngine => ({
  conditions: types.map(type => ({
    antecedent: { combinator: 'and', rules: [] },
    consequent: { type },
  })),
});

const storedREs = () =>
  Object.values((queryBuilderStore.getState() as unknown as RqbState).rulesEngines);

/** Condition body exposing its props without rendering a nested query builder. */
const makeProbe = () => {
  const probe: { schema: SchemaRE; ids: (string | undefined)[] } = {
    schema: undefined as unknown as SchemaRE,
    ids: [],
  };
  const Body = (props: ConditionProps) => {
    React.useEffect(() => {
      probe.schema = props.schema;
      probe.ids[props.conditionPath[0]] = props.condition.id;
    });
    return null;
  };
  return { probe, components: { conditionBuilderBody: Body } };
};

const Controlled = ({
  initial,
  onChange,
  ...props
}: RulesEngineProps & { initial: RulesEngine; onChange?: (re: RulesEngine) => void }) => {
  const [re, setRE] = React.useState(initial);
  const onRulesEngineChange = React.useCallback(
    (next: RulesEngine) => {
      onChange?.(next);
      setRE(next);
    },
    [onChange]
  );
  return (
    <RulesEngineBuilder {...props} rulesEngine={re} onRulesEngineChange={onRulesEngineChange} />
  );
};

describe('generated ids', () => {
  it.each([1, 2])('mounts a controlled rules engine without ids (%d conditions)', count => {
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled
        initial={makeRE(...Array.from({ length: count }, () => 'log'))}
        onChange={onChange}
        consequentTypes={consequentTypes}
      />
    );
    expect(screen.getAllByText('Then')).toHaveLength(count);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].id).toBeTruthy();
  });

  it('keeps ids stable across re-renders', () => {
    const { probe, components } = makeProbe();
    const re = makeRE('log', 'warn');
    const { rerender } = render(<RulesEngineBuilder rulesEngine={re} components={components} />);
    const ids = [...probe.ids];
    expect(ids.every(Boolean)).toBe(true);
    rerender(<RulesEngineBuilder rulesEngine={re} components={components} showBranches />);
    expect(probe.ids).toEqual(ids);
  });

  it('keeps ids stable with an inline idGenerator', () => {
    const { probe, components } = makeProbe();
    const re = makeRE('log', 'warn');
    let n = 0;
    const renderRE = (rulesEngine: RulesEngine, prefix: string) => (
      <RulesEngineBuilder
        rulesEngine={rulesEngine}
        components={components}
        idGenerator={() => `${prefix}${n++}`}
      />
    );
    const { rerender } = render(renderRE(re, 'a'));
    const ids = [...probe.ids];
    expect(ids.every(id => id?.startsWith('a'))).toBe(true);
    rerender(renderRE(re, 'b'));
    expect(probe.ids).toEqual(ids);
    // New rules engine is prepared with the latest generator
    rerender(renderRE(makeRE('log', 'warn'), 'c'));
    expect(probe.ids.every(id => id?.startsWith('c'))).toBe(true);
  });

  it('retains ids on the first update when the mount change is disabled', () => {
    const { probe, components } = makeProbe();
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled
        initial={makeRE('log')}
        onChange={onChange}
        components={components}
        enableMountRulesEngineChange={false}
      />
    );
    const ids = [...probe.ids];
    act(() => probe.schema.updateCondition([0], 'consequent', { type: 'warn' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].conditions[0].id).toBe(ids[0]);
    expect(probe.ids).toEqual(ids);
  });

  it('prepares conditions without ids when the root has an id', () => {
    const { probe, components } = makeProbe();
    const onChange = vi.fn<(re: RulesEngine) => void>();
    const [parent, sibling] = makeRE('log', 'warn').conditions;
    render(
      <Controlled
        initial={{
          id: 'root',
          conditions: [{ ...parent, id: 'c0', conditions: makeRE('log').conditions }, sibling],
        }}
        onChange={onChange}
        components={components}
      />
    );
    const [re] = onChange.mock.calls[0];
    expect(re.id).toBe('root');
    expect(re.conditions[0].id).toBe('c0');
    expect(re.conditions[0].conditions?.[0].id).toBeTruthy();
    expect(re.conditions[1].id).toBeTruthy();
    expect(probe.ids).toEqual(re.conditions.map(c => c.id));
  });

  it('retains generated ids after an unprepared rules engine is dispatched', () => {
    const { probe, components } = makeProbe();
    render(<RulesEngineBuilder defaultRulesEngine={makeRE('log')} components={components} />);
    act(() => probe.schema.dispatchRulesEngine({ id: 'root', ...makeRE('log', 'warn') }));
    const ids = [...probe.ids];
    expect(ids).toHaveLength(2);
    expect(ids.every(Boolean)).toBe(true);
    act(() => probe.schema.updateCondition([0], 'consequent', { type: 'warn' }));
    expect(probe.ids).toEqual(ids);
  });

  it('does not replace a prepared rules engine containing match modes', () => {
    const re: RulesEngine = {
      id: 'root',
      conditions: [
        {
          id: 'c0',
          antecedent: {
            id: 'g0',
            combinator: 'and',
            rules: [
              {
                id: 'r0',
                field: 'f',
                operator: '=',
                match: { mode: 'all' },
                value: { id: 'g1', combinator: 'and', rules: [] },
              },
            ],
          },
        },
      ],
    };
    const { components } = makeProbe();
    render(<RulesEngineBuilder defaultRulesEngine={re} components={components} />);
    expect(storedREs()[0]).toBe(re);
  });

  it('does not replace a prepared rules engine containing NaN values', () => {
    const re: RulesEngine = {
      id: 'root',
      conditions: [
        {
          id: 'c0',
          antecedent: {
            id: 'g0',
            combinator: 'and',
            rules: [{ id: 'r0', field: 'f', operator: '=', value: Number.NaN }],
          },
        },
      ],
    };
    const { components } = makeProbe();
    render(<RulesEngineBuilder defaultRulesEngine={re} components={components} />);
    expect(storedREs()[0]).toBe(re);
  });
});

describe('updateCondition', () => {
  it('retains multiple updates from the same tick', () => {
    const { probe, components } = makeProbe();
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled initial={makeRE('log', 'log')} onChange={onChange} components={components} />
    );
    act(() => {
      probe.schema.updateCondition([0], 'consequent', { type: 'first' });
      probe.schema.updateCondition([1], 'consequent', { type: 'second' });
    });
    expect(onChange.mock.lastCall![0].conditions.map(c => c.consequent?.type)).toEqual([
      'first',
      'second',
    ]);
  });

  describe('structural changes in the same tick', () => {
    const typesOf = (re: { conditions: { consequent?: { type: string } }[] }) =>
      re.conditions.map(c => c.consequent?.type);

    it.each(['a', undefined])('follows a moved condition (id: %s)', id => {
      const { probe, components } = makeProbe();
      const onChange = vi.fn<(re: RulesEngine) => void>();
      const initial = makeRE('a', 'b');
      initial.conditions[0].id = id;
      render(<Controlled initial={initial} onChange={onChange} components={components} />);
      act(() => {
        probe.schema.moveCondition([0], 'down');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(onChange.mock.lastCall![0])).toEqual(['b', 'edited']);
      // Paths are relative to the new render
      act(() => probe.schema.updateCondition([0], 'consequent', { type: 'edited-b' }));
      expect(typesOf(onChange.mock.lastCall![0])).toEqual(['edited-b', 'edited']);
    });

    it('ignores an update to a removed condition', () => {
      const { probe, components } = makeProbe();
      const onChange = vi.fn<(re: RulesEngine) => void>();
      render(<Controlled initial={makeRE('a', 'b')} onChange={onChange} components={components} />);
      onChange.mockClear();
      act(() => {
        probe.schema.removeCondition([0]);
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b']);
    });

    it('follows a moved condition when removing, moving, and adding', () => {
      const { probe, components } = makeProbe();
      render(
        <RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b', 'c')} components={components} />
      );
      act(() => {
        probe.schema.moveCondition([0], 'down');
        probe.schema.moveCondition([0], 'down');
        probe.schema.addCondition([0]);
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b', 'c', 'a']);
      expect(storedREs()[0].conditions[2].conditions).toHaveLength(1);
      act(() => {
        probe.schema.moveCondition([2], 'up');
        probe.schema.removeCondition([2]);
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b', 'c']);
    });

    it('ignores changes to a removed condition', () => {
      const { probe, components } = makeProbe();
      render(
        <RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b', 'c')} components={components} />
      );
      act(() => {
        probe.schema.removeCondition([0]);
        probe.schema.removeCondition([0]);
        probe.schema.moveCondition([0], 'down');
        probe.schema.addCondition([0]);
      });
      const [re] = storedREs();
      expect(typesOf(re as RulesEngine)).toEqual(['b', 'c']);
      expect(re.conditions.some(c => c.conditions)).toBe(false);
    });

    it('updates a condition that replaced a removed one', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.removeCondition([1]);
        probe.schema.addCondition([]);
        probe.schema.updateCondition([1], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['a', 'edited']);
    });

    it('updates a re-added condition at the path of a removed one', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      const b = storedREs()[0].conditions[1];
      act(() => {
        probe.schema.removeCondition([1]);
        probe.schema.removeCondition([0]);
        probe.schema.addCondition([], b);
        probe.schema.updateCondition([0], 'id', 'new-b');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(storedREs()[0].conditions).toHaveLength(1);
      expect(storedREs()[0].conditions[0]).toMatchObject({
        id: 'new-b',
        consequent: { type: 'edited' },
      });
    });

    it('updates a rendered condition nested in a re-added one', () => {
      const { probe, components } = makeProbe();
      const [a, b] = makeRE('a', 'b').conditions;
      const initial: RulesEngine = {
        conditions: [
          { ...a, conditions: makeRE('a0').conditions },
          { ...b, conditions: makeRE('b0').conditions },
        ],
      };
      render(<RulesEngineBuilder defaultRulesEngine={initial} components={components} />);
      const readded = storedREs()[0].conditions[1];
      act(() => {
        probe.schema.removeCondition([1]);
        probe.schema.removeCondition([0]);
        probe.schema.addCondition([], readded);
        probe.schema.updateCondition([0, 0], 'consequent', { type: 'edited' });
      });
      expect(storedREs()[0].conditions[0].conditions?.[0].consequent?.type).toBe('edited');
    });

    it('follows a moved condition after its id changes', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.updateCondition([0], 'id', 'temp-id');
        probe.schema.updateCondition([0], 'id', 'new-id');
        probe.schema.moveCondition([0], 'down');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b', 'edited']);
      expect(storedREs()[0].conditions[1].id).toBe('new-id');
      act(() => probe.schema.updateCondition([0], 'consequent', { type: 'edited-b' }));
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['edited-b', 'edited']);
    });

    it('follows conditions that swap ids', () => {
      const { probe, components } = makeProbe();
      const initial = makeRE('a', 'b');
      initial.conditions[0].id = 'a';
      initial.conditions[1].id = 'b';
      render(<RulesEngineBuilder defaultRulesEngine={initial} components={components} />);
      act(() => {
        probe.schema.updateCondition([0], 'id', 'temp');
        probe.schema.updateCondition([1], 'id', 'a');
        probe.schema.updateCondition([0], 'id', 'b');
        probe.schema.moveCondition([0], 'down');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited-a' });
        probe.schema.updateCondition([1], 'consequent', { type: 'edited-b' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['edited-b', 'edited-a']);
    });

    it('ignores an update to a removed condition when its replacement has a new id', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.updateCondition([1], 'id', 'new-b');
        probe.schema.removeCondition([0]);
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b']);
    });

    it('forgets an id change that the host rejected', () => {
      const { probe, components } = makeProbe();
      const re = makeRE('a', 'b');
      render(<RulesEngineBuilder rulesEngine={re} components={components} />);
      act(() => probe.schema.updateCondition([0], 'id', 'rejected'));
      const onDispatch = vi.fn<(types: (string | undefined)[]) => void>();
      act(() => {
        probe.schema.moveCondition([0], 'down');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
        onDispatch(typesOf(probe.schema.getRulesEngine() as RulesEngine));
      });
      expect(onDispatch).toHaveBeenCalledWith(['b', 'edited']);
    });

    it('accepts unrendered paths by way of dispatchRulesEngine', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.moveCondition([0], 'down');
        probe.schema.dispatchRulesEngine(removeRE(probe.schema.getRulesEngine(), [1]));
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b']);
    });

    it('updates a dispatched rules engine without ids', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.dispatchRulesEngine(makeRE('x', 'y'));
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['edited', 'y']);
    });

    it('does not confuse a condition with a root that has the same id', () => {
      const { probe, components } = makeProbe();
      const initial: RulesEngine = { id: 'same', ...makeRE('a', 'b') };
      initial.conditions[0].id = 'same';
      render(<RulesEngineBuilder defaultRulesEngine={initial} components={components} />);
      act(() => {
        probe.schema.moveCondition([0], 'down');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b', 'edited']);
      expect(storedREs()[0]).not.toHaveProperty('consequent');
    });

    it('follows a rendered condition when an added one reuses its old id', () => {
      const { probe, components } = makeProbe();
      const initial = makeRE('a');
      initial.conditions[0].id = 'a';
      render(<RulesEngineBuilder defaultRulesEngine={initial} components={components} />);
      act(() => {
        probe.schema.updateCondition([0], 'id', 'x');
        probe.schema.addCondition([], { ...makeRE('c').conditions[0], id: 'a' });
        probe.schema.updateCondition([1], 'id', 'y');
        probe.schema.updateCondition([0], 'id', 'z');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['edited', 'c']);
    });

    it('ignores an update to a removed condition when its id is reused at another path', () => {
      const { probe, components } = makeProbe();
      const initial = makeRE('a', 'b');
      initial.conditions[0].id = 'a';
      render(<RulesEngineBuilder defaultRulesEngine={initial} components={components} />);
      act(() => {
        probe.schema.removeCondition([0]);
        probe.schema.addCondition([], { ...makeRE('c').conditions[0], id: 'a' });
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b', 'c']);
    });

    it('follows a moved condition after its id is cleared', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.updateCondition([0], 'id', undefined);
        probe.schema.moveCondition([0], 'down');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b', 'edited']);
    });

    it('follows a moved condition when onMoveCondition changes its id', () => {
      const { probe, components } = makeProbe();
      const onMoveCondition: RulesEngineProps['onMoveCondition'] = (condition, ...args) =>
        updateRE(args[3], 'id', 'new', condition.id!);
      render(
        <RulesEngineBuilder
          defaultRulesEngine={makeRE('a', 'b')}
          components={components}
          onMoveCondition={onMoveCondition}
        />
      );
      act(() => {
        probe.schema.moveCondition([0], 'down');
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['b', 'edited']);
      expect(storedREs()[0].conditions[1].id).toBe('new');
    });

    it('follows conditions reordered by way of dispatchRulesEngine', () => {
      const { probe, components } = makeProbe();
      render(
        <RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b', 'c')} components={components} />
      );
      act(() => {
        const re = probe.schema.getRulesEngine() as RulesEngine;
        const [a, b, c] = re.conditions;
        // Matched by reference and `id`, respectively; `a` is removed
        probe.schema.dispatchRulesEngine({ ...re, conditions: [c, { ...b }] } as RulesEngine);
        probe.schema.updateCondition([2], 'consequent', { type: 'edited-c' });
        probe.schema.updateCondition([1], 'consequent', { type: 'edited-b' });
        probe.schema.updateCondition([0], 'consequent', { type: `edited-${a.id}` });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['edited-c', 'edited-b']);
    });

    it('follows nested conditions when their array is replaced', () => {
      const { probe, components } = makeProbe();
      const [a] = makeRE('a').conditions;
      const initial: RulesEngine = {
        conditions: [{ ...a, conditions: makeRE('a0', 'a1').conditions }],
      };
      render(<RulesEngineBuilder defaultRulesEngine={initial} components={components} />);
      act(() => {
        const nested = probe.schema.getRulesEngine().conditions[0].conditions!;
        probe.schema.updateCondition([0], 'conditions', [nested[1], nested[0]]);
        probe.schema.updateCondition([0, 0], 'consequent', { type: 'edited' });
      });
      const [parent] = (storedREs()[0] as RulesEngine).conditions;
      expect(typesOf({ conditions: parent.conditions! })).toEqual(['a1', 'edited']);
    });

    it('does not lose track of conditions after an attempt to remove the root', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.removeCondition([]);
        probe.schema.updateCondition([0], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['edited', 'b']);
    });

    it('does not lose track of conditions that are already first or last', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a', 'b')} components={components} />);
      act(() => {
        probe.schema.moveCondition([0], 'up');
        probe.schema.moveCondition([1], 'down');
        probe.schema.moveCondition([1], 'up');
        probe.schema.updateCondition([1], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['edited', 'a']);
    });

    it('updates a newly added condition', () => {
      const { probe, components } = makeProbe();
      render(<RulesEngineBuilder defaultRulesEngine={makeRE('a')} components={components} />);
      act(() => {
        probe.schema.addCondition([]);
        probe.schema.updateCondition([1], 'consequent', { type: 'edited' });
      });
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual(['a', 'edited']);
    });
  });

  it.each([
    { strict: false, enabled: false },
    { strict: false, enabled: true },
    { strict: true, enabled: false },
    { strict: true, enabled: true },
  ])(
    'retains an update from a child layout effect on mount (StrictMode: $strict, mount change: $enabled)',
    ({ strict, enabled }) => {
      // Renders the default nested query builders, which report their queries on mount
      const Header = ({ conditionPath, schema }: ConditionProps) => {
        const hasRun = React.useRef(false);
        React.useLayoutEffect(() => {
          if (hasRun.current || conditionPath[0] !== 0) return;
          hasRun.current = true;
          schema.updateCondition(conditionPath, 'consequent', { type: 'warn' });
        }, [conditionPath, schema]);
        return null;
      };
      const onChange = vi.fn<(re: RulesEngine) => void>();
      const ui = (
        <Controlled
          initial={makeRE('log', 'log')}
          onChange={onChange}
          components={{ conditionBuilderHeader: Header }}
          consequentTypes={consequentTypes}
          enableMountRulesEngineChange={enabled}
        />
      );
      render(strict ? <React.StrictMode>{ui}</React.StrictMode> : ui);
      expect(onChange).toHaveBeenCalledTimes(enabled ? 2 : 1);
      for (const re of [...onChange.mock.calls.map(([arg]) => arg), storedREs()[0]]) {
        expect(re.conditions.map(c => c.consequent?.type)).toEqual(['warn', 'log']);
      }
      expect(screen.getAllByDisplayValue('Warn')).toHaveLength(1);
    }
  );

  it.each<[string, (schema: SchemaRE) => void, string[]]>([
    ['addCondition', s => s.addCondition([], makeRE('c').conditions[0]), ['a', 'b', 'c']],
    ['removeCondition', s => s.removeCondition([0]), ['b']],
    ['moveCondition', s => s.moveCondition([0], 'down'), ['b', 'a']],
  ])('retains %s from a child layout effect on mount', (_name, change, expected) => {
    let initial: unknown;
    const Header = ({ conditionPath, schema }: ConditionProps) => {
      const hasRun = React.useRef(false);
      React.useLayoutEffect(() => {
        if (hasRun.current || initial || conditionPath[0] !== 0) return;
        hasRun.current = true;
        initial = schema.getRulesEngine();
        change(schema);
      }, [conditionPath, schema]);
      return null;
    };
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled
        initial={makeRE('a', 'b')}
        onChange={onChange}
        components={{ conditionBuilderHeader: Header, conditionBuilderBody: () => null }}
        enableMountRulesEngineChange={false}
      />
    );
    expect(initial).toMatchObject(makeRE('a', 'b'));
    expect(onChange).toHaveBeenCalledTimes(1);
    for (const re of [onChange.mock.calls[0][0], storedREs()[0]]) {
      expect(re.conditions.map(c => c.consequent?.type)).toEqual(expected);
    }
  });

  it('keeps the schema stable after an update', () => {
    const { probe, components } = makeProbe();
    render(<RulesEngineBuilder defaultRulesEngine={makeRE('log')} components={components} />);
    const { schema } = probe;
    act(() => schema.updateCondition([0], 'consequent', { type: 'warn' }));
    expect(storedREs()[0].conditions[0].consequent?.type).toBe('warn');
    expect(probe.schema).toBe(schema);
  });

  it.each([true, false])('never emits undefined on mount (mount change: %s)', enabled => {
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled
        initial={makeRE('log', 'warn')}
        onChange={onChange}
        enableMountRulesEngineChange={enabled}
      />
    );
    expect(onChange).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(onChange).not.toHaveBeenCalledWith(undefined);
  });

  it('does not revert to the previous rules engine when the prop is replaced', () => {
    const onChange = vi.fn<(re: RulesEngine) => void>();
    let replace: (re: RulesEngine) => void = () => {};
    const Wrapper = () => {
      const [re, setRE] = React.useState(() => makeRE('log', 'log'));
      replace = setRE;
      const onRulesEngineChange = React.useCallback((next: RulesEngine) => {
        onChange(next);
        setRE(next);
      }, []);
      return (
        <RulesEngineBuilder
          rulesEngine={re}
          onRulesEngineChange={onRulesEngineChange}
          consequentTypes={consequentTypes}
        />
      );
    };
    render(<Wrapper />);
    onChange.mockClear();
    act(() => replace(makeRE('warn', 'warn', 'warn')));
    expect(screen.getAllByText('Then')).toHaveLength(3);
    expect(screen.getAllByDisplayValue('Warn')).toHaveLength(3);
    for (const [re] of onChange.mock.calls) {
      expect(re.conditions.map(c => c.consequent?.type)).toEqual(['warn', 'warn', 'warn']);
    }
  });

  it.each(['layout', 'passive'])(
    'bases updates from child %s effects on the replacement rules engine',
    effectType => {
      const useTestEffect = effectType === 'layout' ? React.useLayoutEffect : React.useEffect;
      const Body = ({ condition, conditionPath, schema }: ConditionProps) => {
        const type = condition.consequent?.type;
        useTestEffect(() => {
          if (type?.startsWith('new')) {
            schema.updateCondition(conditionPath, 'consequent', { type: `updated-${type}` });
          }
        }, [conditionPath, schema, type]);
        return null;
      };
      const components = { conditionBuilderBody: Body };
      const onChange = vi.fn<(re: RulesEngine) => void>();
      let replace: (re: RulesEngine) => void = () => {};
      const Wrapper = () => {
        const [re, setRE] = React.useState(() => makeRE('old', 'old'));
        replace = setRE;
        const onRulesEngineChange = React.useCallback((next: RulesEngine) => {
          onChange(next);
          setRE(next);
        }, []);
        return (
          <RulesEngineBuilder
            rulesEngine={re}
            onRulesEngineChange={onRulesEngineChange}
            components={components}
          />
        );
      };
      render(<Wrapper />);
      onChange.mockClear();
      act(() => replace(makeRE('new0', 'new1', 'new2')));
      const typesOf = (re: RulesEngine) => re.conditions.map(c => c.consequent?.type);
      expect(onChange.mock.calls.map(([re]) => typesOf(re))).toEqual([
        ['updated-new0', 'new1', 'new2'],
        ['updated-new0', 'updated-new1', 'new2'],
        ['updated-new0', 'updated-new1', 'updated-new2'],
      ]);
      expect(typesOf(storedREs()[0] as RulesEngine)).toEqual([
        'updated-new0',
        'updated-new1',
        'updated-new2',
      ]);
    }
  );

  it('restores the prop when an update made during replacement is rejected', () => {
    const Body = ({ condition, conditionPath, schema }: ConditionProps) => {
      const type = condition.consequent?.type;
      React.useLayoutEffect(() => {
        if (type === 'new') schema.updateCondition(conditionPath, 'consequent', { type: 'child' });
      }, [conditionPath, schema, type]);
      return null;
    };
    const components = { conditionBuilderBody: Body };
    const { rerender } = render(
      <RulesEngineBuilder rulesEngine={makeRE('old')} components={components} />
    );
    rerender(<RulesEngineBuilder rulesEngine={makeRE('new')} components={components} />);
    expect(storedREs()[0].conditions[0].consequent?.type).toBe('new');
  });
});

describe('teardown', () => {
  it('removes state from the store on unmount', () => {
    const { unmount } = render(<RulesEngineBuilder defaultRulesEngine={makeRE('log')} />);
    expect(storedREs()).toHaveLength(1);
    unmount();
    expect(storedREs()).toHaveLength(0);
  });

  it('does not restore state when updated after unmount', () => {
    const { probe, components } = makeProbe();
    const onChange = vi.fn<(re: RulesEngine) => void>();
    const { unmount } = render(
      <Controlled initial={makeRE('a', 'b')} onChange={onChange} components={components} />
    );
    unmount();
    onChange.mockClear();
    probe.schema.updateCondition([0], 'consequent', { type: 'c' });
    probe.schema.updateCondition([1], 'consequent', { type: 'd' });
    expect(storedREs()).toHaveLength(0);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.lastCall![0].conditions.map(c => c.consequent?.type)).toEqual(['c', 'd']);
  });

  it('retains updates from layout effects in every StrictMode pass', () => {
    let count = 0;
    const Body = ({ conditionPath, schema }: ConditionProps) => {
      React.useLayoutEffect(() => {
        schema.updateCondition(conditionPath, 'consequent', { type: `t${++count}` });
      }, [conditionPath, schema]);
      return null;
    };
    render(
      <React.StrictMode>
        <RulesEngineBuilder
          defaultRulesEngine={makeRE('a')}
          components={{ conditionBuilderBody: Body }}
        />
      </React.StrictMode>
    );
    expect(count).toBeGreaterThan(1);
    expect(storedREs()).toHaveLength(1);
    expect(storedREs()[0].conditions[0].consequent?.type).toBe(`t${count}`);
  });

  it('works uncontrolled in StrictMode', () => {
    const onRulesEngineChange = vi.fn();
    const { unmount } = render(
      <React.StrictMode>
        <RulesEngineBuilder
          defaultRulesEngine={makeRE('log')}
          onRulesEngineChange={onRulesEngineChange}
        />
      </React.StrictMode>
    );
    expect(onRulesEngineChange).toHaveBeenCalledTimes(1);
    expect(storedREs()).toHaveLength(1);
    fireEvent.click(screen.getByText('+ Condition'));
    expect(screen.getByText('Else If')).toBeInTheDocument();
    expect(storedREs()[0].conditions).toHaveLength(2);
    unmount();
    expect(storedREs()).toHaveLength(0);
  });
});

describe('getConsequentTypes', () => {
  it('renders per-condition lists and falls back to consequentTypes', () => {
    const getConsequentTypes: RulesEngineProps['getConsequentTypes'] = ([index]) =>
      index === 0 ? [{ name: 'custom', label: 'Custom' }] : null;
    render(
      <Controlled
        initial={makeRE('custom', 'log')}
        consequentTypes={consequentTypes}
        getConsequentTypes={getConsequentTypes}
      />
    );
    const optionsOf = (displayValue: string) =>
      within(screen.getByDisplayValue(displayValue))
        .getAllByRole('option')
        .map(o => o.textContent);
    expect(optionsOf('Custom')).toEqual(['Custom']);
    expect(optionsOf('Log')).toEqual(['Log', 'Warn']);
  });

  it('seeds new conditions based on the path where they are inserted', () => {
    const { probe, components } = makeProbe();
    const getConsequentTypes: RulesEngineProps['getConsequentTypes'] = path => [
      { name: `t${path.join('-')}`, label: 'T' },
    ];
    render(
      <RulesEngineBuilder
        defaultRulesEngine={makeRE('t0')}
        components={components}
        getConsequentTypes={getConsequentTypes}
        addConsequentToNewConditions
      />
    );
    act(() => probe.schema.addCondition([]));
    act(() => probe.schema.addCondition([0]));
    act(() => probe.schema.addCondition([0]));
    const { conditions } = storedREs()[0];
    expect(conditions[1].consequent?.type).toBe('t1');
    expect(conditions[0].conditions?.map(c => c.consequent?.type)).toEqual(['t0-0', 't0-1']);
  });

  it('renders default consequents with the same list used to create them', () => {
    const getConsequentTypes: RulesEngineProps['getConsequentTypes'] = path => [
      {
        name: `custom${path.length}`,
        label: `Custom ${path.length}`,
        properties: [{ name: 'message', label: `Message ${path.length}` }],
      },
    ];
    const antecedent = { combinator: 'and', rules: [] };
    render(
      <Controlled
        initial={{
          conditions: [
            { antecedent, conditions: [{ antecedent }], defaultConsequent: { type: 'custom1' } },
          ],
        }}
        consequentTypes={consequentTypes}
        getConsequentTypes={getConsequentTypes}
      />
    );
    expect(screen.getByDisplayValue('Custom 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Message 1')).toBeInTheDocument();
    fireEvent.click(screen.getByText('+ Else'));
    expect(screen.getByDisplayValue('Custom 0')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Message 0'), { target: { value: 'hi' } });
    expect(storedREs()[0].defaultConsequent).toEqual({
      type: 'custom0',
      params: { message: 'hi' },
    });
  });
});
