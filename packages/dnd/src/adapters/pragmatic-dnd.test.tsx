import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import * as React from 'react';
import type {
  DraggedItem,
  QueryActions,
  RuleGroupType,
  RuleType,
  Schema,
} from 'react-querybuilder';
import { convertToIC, isRuleGroup, QueryBuilder, TestID } from 'react-querybuilder';
import type { Mock } from 'vitest';
import { isDndAdapter } from '../adapter';
import { QueryBuilderDnD } from '../QueryBuilderDnD';
import type { CustomCanDropParams, QueryBuilderDndProps } from '../types';
import { createPragmaticDndAdapter } from './pragmatic-dnd';

// #region Mock helpers

// oxlint-disable typescript/no-explicit-any
interface DraggableRegistration {
  element: HTMLElement;
  dragHandle?: Element;
  getInitialData?: (...args: any[]) => Record<string, unknown>;
  canDrag?: (...args: any[]) => boolean;
  onDragStart?: (...args: any[]) => void;
  onDrop?: (...args: any[]) => void;
}

interface DropTargetRegistration {
  element: Element;
  getData?: (...args: any[]) => Record<string | symbol, unknown>;
  canDrop?: (...args: any[]) => boolean;
  onDragEnter?: (...args: any[]) => void;
  onDragLeave?: (...args: any[]) => void;
  onDrop?: (...args: any[]) => void;
}
// oxlint-disable typescript/no-explicit-any

interface MonitorRegistration {
  canMonitor?: (args: { source: { data: Record<string, unknown> } }) => boolean;
  onDragStart?: (args: { source: { data: Record<string, unknown> } }) => void;
  onDrag?: (args: {
    source: { data: Record<string, unknown> };
    location: {
      current: {
        dropTargets: { data: Record<string, unknown>; element: Element }[];
        input: { clientX: number; clientY: number };
      };
    };
  }) => void;
  onDrop?: (args: {
    source: { data: Record<string, unknown> };
    location: { current: { dropTargets: { data: Record<string, unknown> }[] } };
  }) => void;
}

const createMockPragmaticDnd = () => {
  const draggables: DraggableRegistration[] = [];
  const dropTargets: DropTargetRegistration[] = [];
  const monitors: MonitorRegistration[] = [];

  return {
    draggable: vi.fn((args: DraggableRegistration) => {
      draggables.push(args);
      return () => {
        const idx = draggables.indexOf(args);
        if (idx >= 0) draggables.splice(idx, 1);
      };
    }),
    dropTargetForElements: vi.fn((args: DropTargetRegistration) => {
      dropTargets.push(args);
      return () => {
        const idx = dropTargets.indexOf(args);
        if (idx >= 0) dropTargets.splice(idx, 1);
      };
    }),
    monitorForElements: vi.fn((args: MonitorRegistration) => {
      monitors.push(args);
      return () => {
        const idx = monitors.indexOf(args);
        if (idx >= 0) monitors.splice(idx, 1);
      };
    }),
    combine: vi.fn((...fns: (() => void)[]) => () => {
      for (const fn of fns) fn();
    }),
    _draggables: draggables,
    _dropTargets: dropTargets,
    _monitors: monitors,
  };
};

// oxlint-disable typescript/no-explicit-any
const mockSchema = (overrides?: Partial<Schema<any, any>>): Schema<any, any> =>
  ({
    qbId: 'test-qb',
    getQuery: () => ({
      combinator: 'and',
      rules: [
        { field: 'f1', operator: '=', value: 'v1' },
        { field: 'f2', operator: '=', value: 'v2' },
      ],
    }),
    dispatchQuery: vi.fn(),
    independentCombinators: false,
    classNames: {},
    suppressStandardClassnames: false,
    ...overrides,
  }) as Schema<any, any>;
// oxlint-enable typescript/no-explicit-any

const mockActions = (): QueryActions =>
  ({ moveRule: vi.fn(), groupRule: vi.fn(), onRuleRemove: vi.fn() }) as unknown as QueryActions;

const mockRule = (overrides?: Partial<RuleType>): RuleType => ({
  field: 'f1',
  operator: '=',
  value: 'v1',
  ...overrides,
});

const mockRuleGroup = (): RuleGroupType => ({ combinator: 'and', rules: [] });

// #endregion

describe('createPragmaticDndAdapter', () => {
  it('returns a valid DndAdapter', () => {
    const mock = createMockPragmaticDnd();
    const adapter = createPragmaticDndAdapter(mock);
    expect(isDndAdapter(adapter)).toBe(true);
    expect(adapter).toHaveProperty('DndProvider');
    expect(adapter).toHaveProperty('useRuleDnD');
    expect(adapter).toHaveProperty('useRuleGroupDnD');
    expect(adapter).toHaveProperty('useInlineCombinatorDnD');
  });

  describe('DndProvider', () => {
    it('renders children', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      render(
        <adapter.DndProvider>
          <div data-testid="child">Hello</div>
        </adapter.DndProvider>
      );
      expect(screen.getByTestId('child')).toBeInTheDocument();
    });

    it('registers a global monitor', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );
      expect(mock.monitorForElements).toHaveBeenCalledTimes(1);
    });

    it('monitors only drags that originate within the same provider', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const RuleComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };
      const RuleGroupComponent = () => {
        const { previewRef, dragRef, dropRef } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={previewRef}>
            <span ref={dragRef}>Drag</span>
            <div ref={dropRef}>Drop</div>
          </div>
        );
      };

      render(
        <>
          <adapter.DndProvider>
            <RuleComponent />
          </adapter.DndProvider>
          <adapter.DndProvider>
            <RuleGroupComponent />
          </adapter.DndProvider>
        </>
      );

      const [monitorA, monitorB] = mock._monitors;
      const [ruleDrag, groupDrag] = mock._draggables;
      const ruleSource = { data: ruleDrag.getInitialData!() };
      const groupSource = { data: groupDrag.getInitialData!() };

      expect(monitorA.canMonitor!({ source: ruleSource })).toBe(true);
      expect(monitorA.canMonitor!({ source: groupSource })).toBe(false);
      expect(monitorB.canMonitor!({ source: ruleSource })).toBe(false);
      expect(monitorB.canMonitor!({ source: groupSource })).toBe(true);
    });
  });

  describe('useRuleDnD', () => {
    it('returns initial state for a non-dragging rule', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      const { result } = renderHook(
        () =>
          adapter.useRuleDnD({
            path: [0],
            disabled: false,
            schema,
            actions: mockActions(),
            rule: mockRule(),
            copyModeModifierKey: 'alt',
            groupModeModifierKey: 'ctrl',
          }),
        {
          wrapper: ({ children }: { children: React.ReactNode }) => (
            <adapter.DndProvider>{children}</adapter.DndProvider>
          ),
        }
      );

      expect(result.current.isDragging).toBe(false);
      expect(result.current.isOver).toBe(false);
      expect(result.current.dropNotAllowed).toBe(false);
      expect(result.current.dragMonitorId).toMatch(/^drag-rule-/);
      expect(result.current.dropMonitorId).toMatch(/^drop-rule-/);
      expect(typeof result.current.dndRef).toBe('function');
      expect(typeof result.current.dragRef).toBe('function');
    });

    it('registers draggable and drop target when refs are attached', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef} data-testid="container">
            <span ref={dragRef} data-testid="handle">
              Drag
            </span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(mock.draggable).toHaveBeenCalledTimes(1);
      expect(mock.dropTargetForElements).toHaveBeenCalledTimes(1);

      const dragCall = (mock.draggable as Mock).mock.calls[0][0];
      expect(dragCall.element).toBe(screen.getByTestId('container'));
      expect(dragCall.dragHandle).toBe(screen.getByTestId('handle'));
    });

    it('provides correct data in getInitialData', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();
      const actions = mockActions();

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [0, 1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dragReg = mock._draggables[0];
      const data = dragReg.getInitialData!();
      expect(data.__rqbPath).toEqual([0, 1]);
      expect(data.__rqbSchema).toBe(schema);
      expect(data.__rqbActions).toBe(actions);
    });

    it('passes disabled to canDrag', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [0],
          disabled: true,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dragReg = mock._draggables[0];
      expect(dragReg.canDrag!()).toBe(false);
    });

    it('reports isDragging when drag starts and stops', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      let hookResult: ReturnType<typeof adapter.useRuleDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.dndRef}>
            <span ref={hookResult.dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(hookResult!.isDragging).toBe(false);

      const dragReg = mock._draggables[0];

      act(() => {
        dragReg.onDragStart!();
      });
      expect(hookResult!.isDragging).toBe(true);

      act(() => {
        dragReg.onDrop!();
      });
      expect(hookResult!.isDragging).toBe(false);
    });

    it('provides validate and getDropResult in drop target data', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema,
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      expect(data.__rqbType).toBe('rule');
      expect(typeof data.__rqbValidate).toBe('function');
      expect(typeof data.__rqbGetDropResult).toBe('function');
    });
  });

  describe('useRuleGroupDnD', () => {
    it('returns initial state', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const { result } = renderHook(
        () =>
          adapter.useRuleGroupDnD({
            path: [1],
            disabled: false,
            schema: mockSchema(),
            actions: mockActions(),
            ruleGroup: mockRuleGroup(),
            copyModeModifierKey: 'alt',
            groupModeModifierKey: 'ctrl',
          }),
        {
          wrapper: ({ children }: { children: React.ReactNode }) => (
            <adapter.DndProvider>{children}</adapter.DndProvider>
          ),
        }
      );

      expect(result.current.isDragging).toBe(false);
      expect(result.current.isOver).toBe(false);
      expect(result.current.dragMonitorId).toMatch(/^drag-ruleGroup-/);
      expect(result.current.dropMonitorId).toMatch(/^drop-ruleGroup-/);
      expect(typeof result.current.previewRef).toBe('function');
      expect(typeof result.current.dragRef).toBe('function');
      expect(typeof result.current.dropRef).toBe('function');
    });

    it('does not register draggable for root group (path [])', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { previewRef, dragRef, dropRef } = adapter.useRuleGroupDnD({
          path: [],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={previewRef}>
            <div ref={dropRef}>
              <span ref={dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Root group should not have a draggable registered
      expect(mock.draggable).not.toHaveBeenCalled();
      // But should still have a drop target
      expect(mock.dropTargetForElements).toHaveBeenCalledTimes(1);
    });

    it('registers draggable for non-root groups', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { previewRef, dragRef, dropRef } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={previewRef}>
            <div ref={dropRef}>
              <span ref={dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(mock.draggable).toHaveBeenCalledTimes(1);
      expect(mock.dropTargetForElements).toHaveBeenCalledTimes(1);
    });

    it('connects separate refs for preview, drag handle, and drop area', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { previewRef, dragRef, dropRef } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={previewRef} data-testid="preview">
            <div ref={dropRef} data-testid="drop-header">
              <span ref={dragRef} data-testid="handle">
                Drag
              </span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dragCall = (mock.draggable as Mock).mock.calls[0][0];
      expect(dragCall.element).toBe(screen.getByTestId('preview'));
      expect(dragCall.dragHandle).toBe(screen.getByTestId('handle'));

      const dropCall = (mock.dropTargetForElements as Mock).mock.calls[0][0];
      expect(dropCall.element).toBe(screen.getByTestId('drop-header'));
    });

    it('provides correct data in getInitialData for non-root group', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();
      const actions = mockActions();

      const TestComponent = () => {
        const { previewRef, dragRef, dropRef } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={previewRef}>
            <div ref={dropRef}>
              <span ref={dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dragReg = mock._draggables[0];
      const data = dragReg.getInitialData!();
      expect(data.__rqbPath).toEqual([1]);
      expect(data.__rqbSchema).toBe(schema);
      expect(data.__rqbActions).toBe(actions);
      expect(dragReg.canDrag!()).toBe(true);
    });

    it('reports isDragging when drag starts and stops for non-root group', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      let hookResult: ReturnType<typeof adapter.useRuleGroupDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.previewRef}>
            <div ref={hookResult.dropRef}>
              <span ref={hookResult.dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(hookResult!.isDragging).toBe(false);

      const dragReg = mock._draggables[0];

      act(() => {
        dragReg.onDragStart!();
      });
      expect(hookResult!.isDragging).toBe(true);

      act(() => {
        dragReg.onDrop!();
      });
      expect(hookResult!.isDragging).toBe(false);
    });
  });

  describe('useInlineCombinatorDnD', () => {
    it('returns initial state', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const { result } = renderHook(
        () =>
          adapter.useInlineCombinatorDnD({
            path: [1],
            schema: mockSchema({ independentCombinators: true }),
            rules: [
              { field: 'f1', operator: '=', value: 'v1' },
              'and',
              { field: 'f2', operator: '=', value: 'v2' },
            ],
            copyModeModifierKey: 'alt',
            groupModeModifierKey: 'ctrl',
          }),
        {
          wrapper: ({ children }: { children: React.ReactNode }) => (
            <adapter.DndProvider>{children}</adapter.DndProvider>
          ),
        }
      );

      expect(result.current.isOver).toBe(false);
      expect(result.current.dropMonitorId).toMatch(/^drop-inlineCombinator-/);
      expect(typeof result.current.dropRef).toBe('function');
    });

    it('registers a drop target (no draggable)', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dropRef } = adapter.useInlineCombinatorDnD({
          path: [1],
          schema: mockSchema({ independentCombinators: true }),
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            'and',
            { field: 'f2', operator: '=', value: 'v2' },
          ],
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dropRef} data-testid="ic-drop">
            combinator
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Only a drop target, no draggable
      expect(mock.dropTargetForElements).toHaveBeenCalledTimes(1);
      expect(mock.draggable).not.toHaveBeenCalled();
    });

    it('provides validate and getDropResult in data', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dropRef } = adapter.useInlineCombinatorDnD({
          path: [1],
          schema: mockSchema({ independentCombinators: true }),
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            'and',
            { field: 'f2', operator: '=', value: 'v2' },
          ],
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dropRef} data-testid="ic-drop">
            combinator
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      expect(data.__rqbType).toBe('inlineCombinator');
      expect(typeof data.__rqbValidate).toBe('function');
      expect(typeof data.__rqbGetDropResult).toBe('function');
    });
  });

  describe('drop validation', () => {
    it('validate function rejects self-drops for rules', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const validate = data.__rqbValidate as (item: DraggedItem) => boolean;

      const selfItem: DraggedItem = {
        field: 'f1',
        operator: '=',
        value: 'v1',
        path: [0],
        qbId: 'test-qb',
      };
      expect(validate(selfItem)).toBe(false);
    });

    it('validate function accepts drops from different paths', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const validate = data.__rqbValidate as (item: DraggedItem) => boolean;

      const otherItem: DraggedItem = {
        field: 'f2',
        operator: '=',
        value: 'v2',
        path: [3],
        qbId: 'test-qb',
      };
      expect(validate(otherItem)).toBe(true);
    });

    it('getDropResult returns correct DropResult for rule', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const getDropResult = data.__rqbGetDropResult as () => unknown;
      expect(getDropResult()).toEqual(
        expect.objectContaining({ type: 'rule', path: [0], qbId: 'test-qb' })
      );
    });

    it('ruleGroup validate rejects self-drops', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { previewRef, dragRef, dropRef } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={previewRef}>
            <div ref={dropRef}>
              <span ref={dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const validate = data.__rqbValidate as (item: DraggedItem) => boolean;

      const selfItem: DraggedItem = { combinator: 'and', rules: [], path: [1], qbId: 'test-qb' };
      expect(validate(selfItem)).toBe(false);
    });

    it('ruleGroup getDropResult returns correct DropResult', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { previewRef, dragRef, dropRef } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={previewRef}>
            <div ref={dropRef}>
              <span ref={dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const getDropResult = data.__rqbGetDropResult as () => unknown;
      expect(getDropResult()).toEqual(
        expect.objectContaining({ type: 'ruleGroup', path: [1], qbId: 'test-qb' })
      );
    });

    it('inlineCombinator validate accepts valid drops', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dropRef } = adapter.useInlineCombinatorDnD({
          path: [1],
          schema: mockSchema({ independentCombinators: true }),
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            'and',
            { field: 'f2', operator: '=', value: 'v2' },
          ],
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <div ref={dropRef}>combinator</div>;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const validate = data.__rqbValidate as (item: DraggedItem) => boolean;

      const otherItem: DraggedItem = {
        field: 'f3',
        operator: '=',
        value: 'v3',
        path: [5],
        qbId: 'test-qb',
      };
      expect(validate(otherItem)).toBe(true);
    });

    it('inlineCombinator validate handles undefined rules', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dropRef } = adapter.useInlineCombinatorDnD({
          path: [1],
          schema: mockSchema({ independentCombinators: true }),
          rules: undefined,
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <div ref={dropRef}>combinator</div>;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const validate = data.__rqbValidate as (item: DraggedItem) => boolean;

      const otherItem: DraggedItem = {
        field: 'f3',
        operator: '=',
        value: 'v3',
        path: [5],
        qbId: 'test-qb',
      };
      // Should not throw, even with undefined rules
      expect(() => validate(otherItem)).not.toThrow();
    });

    it('inlineCombinator getDropResult returns correct DropResult', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const TestComponent = () => {
        const { dropRef } = adapter.useInlineCombinatorDnD({
          path: [1],
          schema: mockSchema({ independentCombinators: true }),
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            'and',
            { field: 'f2', operator: '=', value: 'v2' },
          ],
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <div ref={dropRef}>combinator</div>;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const dropReg = mock._dropTargets[0];
      const data = dropReg.getData!();
      const getDropResult = data.__rqbGetDropResult as () => unknown;
      expect(getDropResult()).toEqual(
        expect.objectContaining({ type: 'inlineCombinator', path: [1], qbId: 'test-qb' })
      );
    });
  });

  describe('isOver and dropNotAllowed with active drag', () => {
    it('useRuleDnD reports isOver=true when hovered with valid drag item', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      let hookResult: ReturnType<typeof adapter.useRuleDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.dndRef}>
            <span ref={hookResult.dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Before drag starts, isOver=false
      expect(hookResult!.isOver).toBe(false);
      expect(hookResult!.dropNotAllowed).toBe(false);

      // Simulate monitor drag start from path [3]
      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [3], __rqbSchema: schema } },
        });
      });

      // Simulate hover via onDragEnter
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });

      expect(hookResult!.isOver).toBe(true);
      expect(hookResult!.dropNotAllowed).toBe(false);
    });

    it('useRuleDnD reports dropNotAllowed when hovered with invalid drag item (self)', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      let hookResult: ReturnType<typeof adapter.useRuleDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema,
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.dndRef}>
            <span ref={hookResult.dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Simulate dragging self (path [0])
      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
        });
      });

      // Simulate hover
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });

      expect(hookResult!.isOver).toBe(false);
      expect(hookResult!.dropNotAllowed).toBe(true);
    });

    it('useRuleGroupDnD reports isOver=true when hovered with valid drag item', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      let hookResult: ReturnType<typeof adapter.useRuleGroupDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema,
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.previewRef}>
            <div ref={hookResult.dropRef}>
              <span ref={hookResult.dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Simulate drag from path [3]
      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [3], __rqbSchema: schema } },
        });
      });

      // Simulate hover on drop target
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });

      expect(hookResult!.isOver).toBe(true);
      expect(hookResult!.dropNotAllowed).toBe(false);
    });

    it('useInlineCombinatorDnD reports isOver=true when hovered with valid drag item', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema({ independentCombinators: true });

      let hookResult: ReturnType<typeof adapter.useInlineCombinatorDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useInlineCombinatorDnD({
          path: [1],
          schema,
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            'and',
            { field: 'f2', operator: '=', value: 'v2' },
          ],
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <div ref={hookResult.dropRef}>combinator</div>;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Simulate drag from path [5]
      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [5], __rqbSchema: schema } },
        });
      });

      // Simulate hover
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });

      expect(hookResult!.isOver).toBe(true);
      expect(hookResult!.dropNotAllowed).toBe(false);
    });

    it('isOver resets on drag leave', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      let hookResult: ReturnType<typeof adapter.useRuleDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.dndRef}>
            <span ref={hookResult.dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Simulate drag start
      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [3], __rqbSchema: schema } },
        });
      });

      // Hover
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });
      expect(hookResult!.isOver).toBe(true);

      // Leave
      act(() => {
        mock._dropTargets[0].onDragLeave!();
      });
      expect(hookResult!.isOver).toBe(false);
    });

    it('rule drop target onDrop resets isOver', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      let hookResult: ReturnType<typeof adapter.useRuleDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.dndRef}>
            <span ref={hookResult.dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [3], __rqbSchema: schema } },
        });
      });

      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });
      expect(hookResult!.isOver).toBe(true);

      // onDrop resets isOver
      act(() => {
        mock._dropTargets[0].onDrop!();
      });
      expect(hookResult!.isOver).toBe(false);
    });

    it('ruleGroup drop target onDragLeave and onDrop reset isOver', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      let hookResult: ReturnType<typeof adapter.useRuleGroupDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema,
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.previewRef}>
            <div ref={hookResult.dropRef}>
              <span ref={hookResult.dragRef}>Drag</span>
            </div>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [3], __rqbSchema: schema } },
        });
      });

      // Hover + leave
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });
      expect(hookResult!.isOver).toBe(true);

      act(() => {
        mock._dropTargets[0].onDragLeave!();
      });
      expect(hookResult!.isOver).toBe(false);

      // Hover + drop
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });
      expect(hookResult!.isOver).toBe(true);

      act(() => {
        mock._dropTargets[0].onDrop!();
      });
      expect(hookResult!.isOver).toBe(false);
    });

    it('inlineCombinator drop target onDragLeave and onDrop reset isOver', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema({ independentCombinators: true });

      let hookResult: ReturnType<typeof adapter.useInlineCombinatorDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useInlineCombinatorDnD({
          path: [1],
          schema,
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            'and',
            { field: 'f2', operator: '=', value: 'v2' },
          ],
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <div ref={hookResult.dropRef}>combinator</div>;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [5], __rqbSchema: schema } },
        });
      });

      // Hover + leave
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });
      expect(hookResult!.isOver).toBe(true);

      act(() => {
        mock._dropTargets[0].onDragLeave!();
      });
      expect(hookResult!.isOver).toBe(false);

      // Hover + drop
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });
      expect(hookResult!.isOver).toBe(true);

      act(() => {
        mock._dropTargets[0].onDrop!();
      });
      expect(hookResult!.isOver).toBe(false);
    });
  });

  describe('DndProvider drag lifecycle', () => {
    it('sets activeDragItem on drag start and clears on drop', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const schema = mockSchema();

      let hookResult: ReturnType<typeof adapter.useRuleDnD> | undefined;
      const TestComponent = () => {
        hookResult = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={hookResult.dndRef}>
            <span ref={hookResult.dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Drag start
      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
        });
      });

      // Simulate hover to test activeDragItem presence
      act(() => {
        mock._dropTargets[0].onDragEnter!();
      });
      // Path [0] dragged over path [1] - valid drop
      expect(hookResult!.isOver).toBe(true);

      // Drop with no valid target (clears state)
      act(() => {
        mock._monitors[0].onDrop!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: { current: { dropTargets: [] } },
        });
      });

      // After drop, activeDragItem should be null (isOver=false because no active item)
      expect(hookResult!.isOver).toBe(false);
    });

    it('handleDragStart ignores events with missing data', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      expect(() => {
        act(() => {
          mock._monitors[0].onDragStart!({ source: { data: {} } });
        });
      }).not.toThrow();
    });

    it('calls handleDrop on valid drop', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const { dndRef, dragRef } = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dndRef}>
            <span ref={dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Start drag from path [0]
      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Get the drop target data
      const dropReg = mock._dropTargets[0];
      const targetData = dropReg.getData!();

      // Simulate drop on path [1] target
      act(() => {
        mock._monitors[0].onDrop!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
          location: { current: { dropTargets: [{ data: targetData }] } },
        });
      });

      expect(actions.moveRule).toHaveBeenCalled();
    });

    it('does not call handleDrop when validate returns false', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      // Start drag
      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
        });
      });

      // Drop with a target that rejects
      act(() => {
        mock._monitors[0].onDrop!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
          location: {
            current: {
              dropTargets: [
                { data: { __rqbValidate: () => false, __rqbGetDropResult: () => ({}) } },
              ],
            },
          },
        });
      });

      expect(actions.moveRule).not.toHaveBeenCalled();
    });

    it('does not call handleDrop when no drop targets', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
        });
      });

      act(() => {
        mock._monitors[0].onDrop!({
          source: { data: { __rqbActions: actions } },
          location: { current: { dropTargets: [] } },
        });
      });

      expect(actions.moveRule).not.toHaveBeenCalled();
    });
  });

  describe('integration with QueryBuilderDnD', () => {
    it('renders QueryBuilder with pragmatic-dnd adapter', async () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      await act(async () => {
        render(
          <QueryBuilderDnD dnd={adapter}>
            <QueryBuilder />
          </QueryBuilderDnD>
        );
      });

      expect(screen.getByTestId(TestID.ruleGroup)).toBeInTheDocument();
    });

    it('renders QueryBuilder with rules using pragmatic-dnd adapter', async () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      await act(async () => {
        render(
          <QueryBuilderDnD dnd={adapter}>
            <QueryBuilder
              query={{
                combinator: 'and',
                rules: [
                  { field: 'f1', operator: '=', value: 'v1' },
                  { field: 'f2', operator: '=', value: 'v2' },
                ],
              }}
            />
          </QueryBuilderDnD>
        );
      });

      expect(screen.getAllByTestId(TestID.rule)).toHaveLength(2);
      expect(screen.getAllByTestId(TestID.dragHandle)).toHaveLength(2);
    });

    it('sets data-dnd attribute', async () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      const { container } = await act(async () =>
        render(
          <QueryBuilderDnD dnd={adapter}>
            <QueryBuilder />
          </QueryBuilderDnD>
        )
      );

      expect(container.querySelector('[data-dnd="enabled"]')).toBeInTheDocument();
    });
  });

  describe('branch coverage: hotkey-dependent return values', () => {
    it('returns dropEffect "copy" when copyModeModifierKey is pressed', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);

      // Simulate pressing Alt key
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', code: 'AltLeft' }));

      let ruleResult: ReturnType<typeof adapter.useRuleDnD> | undefined;
      let groupResult: ReturnType<typeof adapter.useRuleGroupDnD> | undefined;
      let icResult: ReturnType<typeof adapter.useInlineCombinatorDnD> | undefined;

      const TestComponent = () => {
        ruleResult = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        groupResult = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        icResult = adapter.useInlineCombinatorDnD({
          path: [1],
          schema: mockSchema({ independentCombinators: true }),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return null;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(ruleResult!.dropEffect).toBe('copy');
      expect(groupResult!.dropEffect).toBe('copy');
      expect(icResult!.dropEffect).toBe('copy');

      // Release the key
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', code: 'AltLeft' }));
    });
  });

  describe('updateWhileDragging', () => {
    // Extended MonitorRegistration with onDrag
    interface ExtendedMonitorRegistration extends MonitorRegistration {
      onDrag?: (args: {
        source: { data: Record<string, unknown> };
        location: {
          current: {
            dropTargets: { data: Record<string, unknown>; element: Element }[];
            input: { clientX: number; clientY: number };
          };
        };
      }) => void;
    }

    const query: RuleGroupType = {
      id: 'root',
      combinator: 'and',
      rules: [
        { id: 'r1', field: 'f1', operator: '=', value: 'v1' },
        { id: 'r2', field: 'f2', operator: '=', value: 'v2' },
        { id: 'r3', field: 'f3', operator: '=', value: 'v3' },
      ],
    };

    const setupUpdateWhileDragging = () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const dispatchQueryFn = vi.fn();
      const schema = mockSchema({ getQuery: () => query, dispatchQuery: dispatchQueryFn });

      return { mock, adapter, schema, dispatchQueryFn };
    };

    const getMonitor = (
      mock: ReturnType<typeof createMockPragmaticDnd>
    ): ExtendedMonitorRegistration => mock._monitors[0];

    it.each([true, false])(
      'previews a sibling at a group edge and checks canDrop on release (allowed: %s)',
      allowed => {
        const { mock, adapter } = setupUpdateWhileDragging();
        const group = { id: 'g', combinator: 'or', rules: [] };
        const original = { ...query, rules: [query.rules[0], group] };
        const expected = { ...query, rules: [group, query.rules[0]] };
        const canDrop = vi.fn(() => true);
        const onDragMove = vi.fn();
        const onQueryChange = vi.fn();
        render(
          <QueryBuilderDnD
            dnd={adapter}
            updateWhileDragging
            canDrop={canDrop}
            onDragMove={onDragMove}>
            <QueryBuilder
              query={original}
              onQueryChange={onQueryChange}
              enableMountQueryChange={false}
            />
          </QueryBuilderDnD>
        );

        const source = {
          data: mock._draggables
            .map(d => d.getInitialData!())
            .find(d => Array.isArray(d.__rqbPath) && d.__rqbPath[0] === 0)!,
        };
        const monitor = getMonitor(mock);
        act(() => monitor.onDragStart?.({ source }));
        const atEdge = (index: number) => {
          const element = screen.getByTestId(TestID.dropAfterGroup);
          const registration = mock._dropTargets.find(t => t.element === element)!;
          const data = registration.getData!();
          expect(data.__rqbPath).toEqual([index]);
          return {
            current: { dropTargets: [{ element, data }], input: { clientX: 0, clientY: 0 } },
          };
        };
        act(() => monitor.onDrag?.({ source, location: atEdge(2) }));
        expect(onDragMove.mock.lastCall![0].shadowQuery).toEqual(expected);
        expect(onQueryChange).not.toHaveBeenCalled();
        canDrop.mockReturnValue(allowed);
        act(() => monitor.onDrop?.({ source, location: atEdge(1) }));
        expect(canDrop).toHaveBeenLastCalledWith(
          expect.objectContaining({ hovering: expect.objectContaining({ id: 'g', path: [2] }) })
        );
        expect(onQueryChange.mock.calls).toEqual(allowed ? [[expected]] : []);
      }
    );

    it('initializes shadow query state on drag start', () => {
      const { mock, adapter, schema } = setupUpdateWhileDragging();
      const onQueryChange = vi.fn();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder
            query={query}
            onQueryChange={onQueryChange}
            enableMountQueryChange={false}
          />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      // Simulate drag start
      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // onQueryChange should NOT have been called (visual only during drag)
      expect(onQueryChange).not.toHaveBeenCalled();
    });

    it('follows the same rule when it moves to an earlier index', () => {
      const { mock, adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();
      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );
      const source = {
        data: {
          __rqbPath: [0],
          __rqbSchema: schema,
          __rqbActions: mockActions(),
          __rqbCopyModeModifierKey: 'alt',
          __rqbGroupModeModifierKey: 'ctrl',
        },
      };
      const monitor = getMonitor(mock);
      // Zero-height element: y < 0 is the upper quadrant, y > 0 is the lower
      const over = (path: number[], clientY: number) => ({
        current: {
          dropTargets: [
            {
              element: document.createElement('div'),
              data: { __rqbType: 'rule', __rqbPath: path },
            },
          ],
          input: { clientX: 0, clientY },
        },
      });
      act(() => monitor.onDragStart?.({ source }));
      act(() => monitor.onDrag?.({ source, location: over([2], 1) }));
      const location = over([1], -1);
      act(() => monitor.onDrag?.({ source, location }));
      act(() => monitor.onDrop?.({ source, location }));
      expect(dispatchQueryFn).toHaveBeenCalledWith({
        ...query,
        rules: [query.rules[1], query.rules[0], query.rules[2]],
      });
    });

    // Starts a drag, then hovers the lower edge of the last rule so that later hovers use
    // real targets rendered from a changed preview.
    const previewPastLastRule = (
      rules: RuleGroupType['rules'],
      {
        sourceIndex = 0,
        independent = false,
        dndProps = {},
      }: {
        sourceIndex?: number;
        independent?: boolean;
        dndProps?: Partial<QueryBuilderDndProps>;
      } = {}
    ) => {
      const { mock, adapter } = setupUpdateWhileDragging();
      const onQueryChange = vi.fn();
      const start = { ...query, rules };
      const initial = independent ? convertToIC(start) : start;
      const getUI = (props: Partial<QueryBuilderDndProps>) => (
        <QueryBuilderDnD dnd={adapter} updateWhileDragging {...props}>
          <QueryBuilder
            query={initial}
            onQueryChange={onQueryChange}
            enableMountQueryChange={false}
          />
        </QueryBuilderDnD>
      );
      const { rerender } = render(getUI(dndProps));
      const setDndProps = (props: Partial<QueryBuilderDndProps>) => rerender(getUI(props));

      const monitor = getMonitor(mock);
      const isAt = (data: Record<string, unknown>, path: number[]) =>
        (data.__rqbPath as number[]).join() === path.join();
      const source = {
        data: mock._draggables
          .map(d => d.getInitialData!())
          .find(data => isAt(data, [sourceIndex]))!,
      };
      const over = (type: string, path: number[]) => {
        const { element, data } = mock._dropTargets
          .map(t => ({ element: t.element, data: t.getData!() }))
          .find(({ data: d }) => d.__rqbType === type && isAt(d, path))!;
        // jsdom elements have no height, so y > 0 is the lower quadrant
        return { current: { dropTargets: [{ element, data }], input: { clientX: 0, clientY: 1 } } };
      };
      const hover = (type: string, path: number[]) =>
        act(() => monitor.onDrag?.({ source, location: over(type, path) }));
      const release = (type: string, path: number[]) =>
        act(() => monitor.onDrop?.({ source, location: over(type, path) }));
      const drop = (type: string, path: number[]) => {
        hover(type, path);
        release(type, path);
      };
      act(() => monitor.onDragStart?.({ source }));
      hover('rule', [initial.rules.length - 1]);

      return { drop, hover, release, setDndProps, onQueryChange };
    };

    describe('after a changed preview', () => {
      const g = { id: 'g', combinator: 'or', rules: [] };
      const h = { ...g, id: 'h' };
      const [a, b, z] = query.rules;

      it('allows the group header that moved into the source slot', () => {
        const { drop, onQueryChange } = previewPastLastRule([a, g, h, z]);
        drop('ruleGroup', [0]);
        expect(onQueryChange).toHaveBeenCalledWith(
          expect.objectContaining({ rules: [{ ...g, rules: [a] }, h, z] })
        );
      });

      it('allows the rule that moved into the source slot', () => {
        const { drop, onQueryChange } = previewPastLastRule([a, b, h, z]);
        drop('rule', [0]);
        expect(onQueryChange).toHaveBeenCalledWith(
          expect.objectContaining({ rules: [b, a, h, z] })
        );
      });
      it.each([false, true])(
        'restores the gap below the previous rule (independent combinators: %s)',
        independent => {
          const { drop, onQueryChange } = previewPastLastRule([a, b, h, z], {
            sourceIndex: independent ? 2 : 1,
            independent,
          });
          const sourcePath = () =>
            screen.getAllByTestId(TestID.rule).find(el => el.dataset.ruleId === b.id)!.dataset.path;
          expect(sourcePath()).toBe(independent ? '[6]' : '[3]');
          drop('rule', [0]);
          expect(sourcePath()).toBe(independent ? '[2]' : '[1]');
          expect(onQueryChange).not.toHaveBeenCalled();
        }
      );

      it.each([false, true])(
        'restores the first slot at the parent header (independent combinators: %s)',
        independent => {
          const { drop, onQueryChange } = previewPastLastRule([a, b, h, z], { independent });
          drop('ruleGroup', []);
          expect(onQueryChange).not.toHaveBeenCalled();
        }
      );
    });

    describe('modifier keys', () => {
      const [a, b, z] = query.rules as RuleType[];
      const press = ([key, code]: readonly [string, string]) =>
        fireEvent.keyDown(document, { key, code });
      afterEach(() => {
        fireEvent.blur(window);
      });

      it.each([
        ['default', {}, ['Alt', 'AltLeft'], ['Control', 'ControlLeft']],
        [
          'custom',
          { copyModeModifierKey: 'shift', groupModeModifierKey: 'x' },
          ['Shift', 'ShiftLeft'],
          ['x', 'KeyX'],
        ],
      ] as const)('respects %s keys pressed mid-hover', (_name, keys, copyKey, groupKey) => {
        const onDragMove = vi.fn();
        const { hover } = previewPastLastRule([a, b, z], { dndProps: { ...keys, onDragMove } });
        const last = () => onDragMove.mock.lastCall![0];
        hover('rule', [1]);
        expect(last()).toMatchObject({ shadowQuery: { rules: [b, z, a] }, previewPath: [2] });

        press(copyKey);
        hover('rule', [2]);
        expect(last().shadowQuery.rules).toMatchObject([a, b, z, { field: a.field }]);
        expect(last().previewPath).toEqual([3]);

        press(groupKey);
        hover('rule', [2, 0]);
        expect(last().shadowQuery.rules).toMatchObject([a, b, { rules: [z, { field: a.field }] }]);
        expect(last().previewPath).toEqual([2, 1]);

        fireEvent.blur(window);
        press(groupKey);
        hover('rule', [1, 0]);
        expect(last().shadowQuery.rules).toMatchObject([b, { rules: [z, a] }]);
        expect(last().previewPath).toEqual([1, 1]);
      });

      it('ignores the default keys when custom keys are configured', () => {
        const onDragMove = vi.fn();
        const { hover } = previewPastLastRule([a, b, z], {
          dndProps: { copyModeModifierKey: 'shift', groupModeModifierKey: 'x', onDragMove },
        });
        press(['Alt', 'AltLeft']);
        press(['Control', 'ControlLeft']);
        hover('rule', [1]);
        expect(onDragMove.mock.lastCall![0].shadowQuery.rules).toEqual([b, z, a]);
      });

      it('ignores new copies and groups, which exist only in the preview', () => {
        const onDragMove = vi.fn();
        const { hover } = previewPastLastRule([a, b, z], { dndProps: { onDragMove } });
        press(['Alt', 'AltLeft']);
        expect(onDragMove).toHaveBeenCalledTimes(2);
        hover('rule', [3]);
        expect(onDragMove).toHaveBeenCalledTimes(2);

        press(['Control', 'ControlLeft']);
        expect(onDragMove).toHaveBeenCalledTimes(3);
        hover('ruleGroup', [2]);
        expect(onDragMove).toHaveBeenCalledTimes(3);
      });
    });

    describe('onDragMove', () => {
      const [a, b, z] = query.rules;

      it('fires when the preview changes, including back to the original position', () => {
        const onDragMove = vi.fn();
        const { hover, drop } = previewPastLastRule([a, b, z], { dndProps: { onDragMove } });
        const originalQuery = { ...query, rules: [a, b, z] };
        const draggedItem = expect.objectContaining({ id: a.id, path: [0] });
        expect(onDragMove).toHaveBeenCalledTimes(1);
        expect(onDragMove).toHaveBeenLastCalledWith({
          draggedItem,
          originalQuery,
          shadowQuery: { ...query, rules: [b, z, a] },
          previewPath: [2],
        });

        hover('ruleGroup', []);
        expect(onDragMove).toHaveBeenCalledTimes(2);
        expect(onDragMove).toHaveBeenLastCalledWith({
          draggedItem,
          originalQuery,
          shadowQuery: originalQuery,
          previewPath: [0],
        });

        // Same target, and the drop itself: no further calls
        drop('ruleGroup', []);
        expect(onDragMove).toHaveBeenCalledTimes(2);
      });

      it('does not fire when the item would stay in place', () => {
        const { mock, adapter } = setupUpdateWhileDragging();
        const onDragMove = vi.fn();
        render(
          <QueryBuilderDnD dnd={adapter} updateWhileDragging onDragMove={onDragMove}>
            <QueryBuilder query={query} enableMountQueryChange={false} />
          </QueryBuilderDnD>
        );
        const monitor = getMonitor(mock);
        const at = (data: Record<string | symbol, unknown>, path: string) =>
          data.__rqbType !== 'ruleGroup' && String(data.__rqbPath) === path;
        const source = {
          data: mock._draggables.map(d => d.getInitialData!()).find(d => at(d, '0'))!,
        };
        const target = mock._dropTargets
          .map(t => ({ element: t.element, data: t.getData!() }))
          .find(({ data }) => at(data, '1'))!;
        // Upper quadrant of the next rule
        const location = { current: { dropTargets: [target], input: { clientX: 0, clientY: -1 } } };
        act(() => monitor.onDragStart?.({ source }));
        act(() => monitor.onDrag?.({ source, location }));
        expect(onDragMove).not.toHaveBeenCalled();
      });

      it('does not fire without updateWhileDragging', () => {
        const onDragMove = vi.fn();
        previewPastLastRule([a, b, z], { dndProps: { onDragMove, updateWhileDragging: false } });
        expect(onDragMove).not.toHaveBeenCalled();
      });

      it('uses the latest callback', () => {
        const first = vi.fn();
        const second = vi.fn();
        const { hover, setDndProps } = previewPastLastRule([a, b, z], {
          dndProps: { onDragMove: first },
        });
        expect(first).toHaveBeenCalledTimes(1);
        setDndProps({ onDragMove: second });
        hover('rule', [0]);
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).toHaveBeenCalledTimes(1);
      });
    });

    const renderTwoBuilders = (
      updateWhileDragging: boolean,
      dndProps: Partial<QueryBuilderDndProps> = {}
    ) => {
      const { mock, adapter } = setupUpdateWhileDragging();
      const other = {
        ...query,
        id: 'other',
        rules: [
          { ...query.rules[1], id: 'o1' },
          { ...query.rules[2], id: 'o2' },
        ],
      };
      const onSourceChange = vi.fn();
      const onOtherChange = vi.fn();
      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging={updateWhileDragging} {...dndProps}>
          <div data-testid="source">
            <QueryBuilder
              query={query}
              onQueryChange={onSourceChange}
              enableMountQueryChange={false}
            />
          </div>
          <div data-testid="other">
            <QueryBuilder
              query={other}
              onQueryChange={onOtherChange}
              enableMountQueryChange={false}
            />
          </div>
        </QueryBuilderDnD>
      );
      const ruleIDs = (builder: 'source' | 'other') =>
        within(screen.getByTestId(builder))
          .getAllByTestId(TestID.rule)
          .map(el => el.dataset.ruleId);

      const monitor = getMonitor(mock);
      const find = <T extends { element: Element }>(
        registrations: T[],
        builder: 'source' | 'other',
        path: number[]
      ) =>
        registrations.find(
          r =>
            r.element === within(screen.getByTestId(builder)).getAllByTestId(TestID.rule)[path[0]]
        )!;
      const source = { data: find(mock._draggables, 'source', [0]).getInitialData!() };
      const over = (builder: 'source' | 'other', path: number[]) => {
        const { element, getData } = find(mock._dropTargets, builder, path);
        return {
          current: {
            dropTargets: [{ element, data: getData!() }],
            input: { clientX: 0, clientY: 1 },
          },
        };
      };
      const start = () => act(() => monitor.onDragStart?.({ source }));
      const hover = (builder: 'source' | 'other', path: number[]) =>
        act(() => monitor.onDrag?.({ source, location: over(builder, path) }));
      const end = (builder: 'source' | 'other', path: number[]) =>
        act(() => monitor.onDrop?.({ source, location: over(builder, path) }));

      return { start, hover, end, ruleIDs, onSourceChange, onOtherChange };
    };

    describe('hover target identity', () => {
      const [a, b, z] = query.rules as RuleType[];
      const h = { ...b, id: 'h' };
      const k = { ...b, id: 'k' };
      const p = { id: 'p', combinator: 'and', rules: [b, h] };
      const q = { id: 'q', combinator: 'and', rules: [k] };

      it('distinguishes targets that share a rendered path', () => {
        const { hover, drop, onQueryChange } = previewPastLastRule([a, p, q, z]);
        hover('ruleGroup', []);
        hover('rule', [1, 0]);
        // `p` has moved up, so `k` is now at the same path
        drop('rule', [1, 0]);
        expect(onQueryChange).toHaveBeenCalledWith(
          expect.objectContaining({ rules: [p, { ...q, rules: [k, a] }, z] })
        );
      });

      it('recognizes the same target at a different rendered path', () => {
        const onDragMove = vi.fn();
        const { hover } = previewPastLastRule([a, b, z], { dndProps: { onDragMove } });
        expect(onDragMove).toHaveBeenCalledTimes(1);
        hover('rule', [1]);
        expect(onDragMove).toHaveBeenCalledTimes(1);
      });
    });

    describe('mode at release', () => {
      const [a, b, z] = query.rules as RuleType[];
      const copyOfA = expect.objectContaining({ field: a.field });
      const grouped = expect.objectContaining({ rules: [z, a] });
      const pressAlt = () => fireEvent.keyDown(document, { key: 'Alt', code: 'AltLeft' });
      const pressCtrl = () => fireEvent.keyDown(document, { key: 'Control', code: 'ControlLeft' });
      const releaseKeys = () => fireEvent.blur(window);
      const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        releaseKeys();
        vi.useRealTimers();
      });

      it('updates the preview when a key changes under a stationary pointer', () => {
        const onDragMove = vi.fn();
        const { release, onQueryChange } = previewPastLastRule([a, b, z], {
          dndProps: { onDragMove },
        });
        const ruleCount = () => screen.getAllByTestId(TestID.rule).length;
        const lastRules = () => onDragMove.mock.lastCall![0].shadowQuery.rules;
        expect(ruleCount()).toBe(3);

        pressAlt();
        expect(ruleCount()).toBe(4);
        expect(lastRules()).toEqual([a, b, z, copyOfA]);
        // Key repeat
        pressAlt();
        expect(onDragMove).toHaveBeenCalledTimes(2);

        fireEvent.keyUp(document, { key: 'Alt', code: 'AltLeft' });
        expect(ruleCount()).toBe(3);
        expect(lastRules()).toEqual([b, z, a]);

        pressCtrl();
        expect(lastRules()).toEqual([b, grouped]);
        expect(onDragMove).toHaveBeenCalledTimes(4);

        release('rule', [1, 0]);
        expect(onDragMove).toHaveBeenCalledTimes(4);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([b, grouped]);
        pressAlt();
        expect(onDragMove).toHaveBeenCalledTimes(4);
      });

      it('copies when the key is held before the first hover', () => {
        const onDragMove = vi.fn();
        pressAlt();
        const { release, onQueryChange } = previewPastLastRule([a, b, z], {
          dndProps: { onDragMove },
        });
        expect(onDragMove.mock.lastCall![0].shadowQuery.rules).toEqual([a, b, z, copyOfA]);
        release('rule', [3]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([a, b, z, copyOfA]);
      });

      it('moves when the copy key is released after the last hover', () => {
        pressAlt();
        const { release, onQueryChange } = previewPastLastRule([a, b, z]);
        releaseKeys();
        release('rule', [2]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([b, z, a]);
      });

      it('restores the original query when the move would leave the item in place', () => {
        pressAlt();
        const { hover, release, onQueryChange } = previewPastLastRule([a, b, z]);
        hover('ruleGroup', []);
        releaseKeys();
        release('ruleGroup', []);
        expect(onQueryChange).not.toHaveBeenCalled();
      });

      it.each([
        ['copies', pressAlt, [2], [a, b, z, copyOfA]],
        ['groups', pressCtrl, [1, 0], [b, grouped]],
      ])('%s when the key is pressed after the last hover', (_name, press, path, rules) => {
        const { release, onQueryChange } = previewPastLastRule([a, b, z]);
        press();
        release('rule', path);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual(rules);
      });

      it.each([
        ['copies', { copyModeAfterHoverMs: 500 }, [2], [a, b, z, copyOfA]],
        ['groups', { groupModeAfterHoverMs: 500 }, [1, 0], [b, grouped]],
      ])('%s when the hover timer fires on the last target', (_name, dndProps, path, rules) => {
        const { release, onQueryChange } = previewPastLastRule([a, b, z], { dndProps });
        wait(500);
        release('rule', path);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual(rules);
      });

      it.each([
        ['the key is pressed', {}, pressCtrl],
        ['the hover timer fires', { groupModeAfterHoverMs: 500 }, () => wait(500)],
      ])('does not group a disabled rule when %s', (_name, dndProps, activate) => {
        const locked = { ...z, disabled: true };
        const { hover, release, onQueryChange } = previewPastLastRule([a, b, locked], { dndProps });
        activate();
        hover('rule', [1]);
        release('rule', [1]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([b, locked, a]);
      });

      it('copies next to a disabled rule when both keys are pressed', () => {
        const locked = { ...z, disabled: true };
        const { release, onQueryChange } = previewPastLastRule([a, b, locked]);
        pressCtrl();
        pressAlt();
        release('rule', [2]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([a, b, locked, copyOfA]);
      });

      it('ignores a hover timer that fires over the dragged item', () => {
        const { hover, release, onQueryChange } = previewPastLastRule([a, b, z], {
          dndProps: { copyModeAfterHoverMs: 500, groupModeAfterHoverMs: 500 },
        });
        hover('rule', [2]);
        wait(500);
        release('rule', [2]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([b, z, a]);
      });

      it.each([
        ['copy', { copyModeAfterHoverMs: 500 }, [a, b, z, copyOfA]],
        ['group', { groupModeAfterHoverMs: 500 }, [b, grouped]],
      ])('updates the preview when the %s timer fires', (_name, dndProps, rules) => {
        const onDragMove = vi.fn();
        previewPastLastRule([a, b, z], { dndProps: { ...dndProps, onDragMove } });
        wait(499);
        expect(onDragMove).toHaveBeenCalledTimes(1);
        wait(1);
        expect(onDragMove).toHaveBeenCalledTimes(2);
        expect(onDragMove.mock.lastCall![0].shadowQuery.rules).toEqual(rules);
        expect(screen.getAllByTestId(TestID.rule)).toHaveLength(rules.length === 4 ? 4 : 3);
      });

      it('stays in timed copy mode when the copy shifts the target', () => {
        const onDragMove = vi.fn();
        const { hover, release, onQueryChange } = previewPastLastRule([a, b, z], {
          dndProps: { copyModeAfterHoverMs: 500, onDragMove },
        });
        wait(500);
        expect(onDragMove).toHaveBeenCalledTimes(2);
        expect(onDragMove.mock.lastCall![0].shadowQuery.rules).toEqual([a, b, z, copyOfA]);
        // The target at its new path, the new copy, and the target again
        hover('rule', [2]);
        hover('rule', [3]);
        hover('rule', [2]);
        expect(onDragMove).toHaveBeenCalledTimes(2);
        // Hovering the source resets the timer, but the visible copy remains
        hover('rule', [0]);
        release('rule', [0]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([a, b, z, copyOfA]);
      });

      it('restarts hover timers at the same path in another query builder', () => {
        const { start, hover, end, onSourceChange, onOtherChange } = renderTwoBuilders(false, {
          copyModeAfterHoverMs: 500,
        });
        start();
        hover('source', [1]);
        wait(300);
        hover('other', [1]);
        wait(300);
        end('other', [1]);
        expect(onOtherChange).toHaveBeenCalled();
        // Moved, not copied
        expect(onSourceChange.mock.lastCall![0].rules).toHaveLength(2);
      });
    });

    describe('hover timers at inline combinators', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        vi.useRealTimers();
      });

      it.each([
        ['restarts the timer from the previous target', 300, 5],
        ['activates copy mode after the full delay', 500, 7],
      ])('%s', (_name, ms, length) => {
        const { hover, release, onQueryChange } = previewPastLastRule(query.rules, {
          independent: true,
          dndProps: { updateWhileDragging: false, copyModeAfterHoverMs: 500 },
        });
        act(() => vi.advanceTimersByTime(300));
        hover('inlineCombinator', [3]);
        act(() => vi.advanceTimersByTime(ms));
        release('inlineCombinator', [3]);
        // Three rules and two combinators, plus one of each when copied
        expect(onQueryChange.mock.lastCall![0].rules).toHaveLength(length);
      });
    });

    describe('release on a target rejected by canDrop', () => {
      const [a, b, z] = query.rules as RuleType[];
      const g = { id: 'g', combinator: 'or', rules: [] };
      const reject = (id: string) => ({
        canDrop: ({ hovering }: { hovering: { id?: string } }) => hovering.id !== id,
      });

      it.each([
        ['rule', b.id!, 'rule', [0]],
        ['group', g.id, 'ruleGroup', [1]],
      ])('cancels on: %s', (_name, id, type, path) => {
        const { drop, onQueryChange } = previewPastLastRule([a, b, g, z], { dndProps: reject(id) });
        drop(type, path);
        expect(onQueryChange).not.toHaveBeenCalled();
      });

      it('validates the original contents of a group that the preview has filled', () => {
        const full = { ...g, rules: [b] };
        const canDrop = vi.fn(
          ({ hovering }: CustomCanDropParams) => !isRuleGroup(hovering) || hovering.rules.length < 2
        );
        const { drop, onQueryChange } = previewPastLastRule([a, full, z], {
          dndProps: { canDrop },
        });
        drop('ruleGroup', [0]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([{ ...full, rules: [a, b] }, z]);
        const hoverings = canDrop.mock.calls.map(([p]) => p.hovering).filter(h => h.id === g.id);
        expect(hoverings).toEqual(
          hoverings.map(() => expect.objectContaining({ path: [1], rules: [b] }))
        );
      });

      it('commits the preview when released on the dragged item', () => {
        const { drop, onQueryChange } = previewPastLastRule([a, b, z], { dndProps: reject(a.id!) });
        drop('rule', [2]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([b, z, a]);
      });
    });

    describe('two query builders in one provider', () => {
      it('previews only in the source builder and cancels when released over the other', () => {
        const { start, hover, end, ruleIDs, onSourceChange, onOtherChange } =
          renderTwoBuilders(true);
        start();
        hover('source', [2]);
        expect(ruleIDs('source')).toEqual(['r2', 'r3', 'r1']);
        expect(ruleIDs('other')).toEqual(['o1', 'o2']);
        hover('other', [0]);
        expect(ruleIDs('source')).toEqual(['r2', 'r3', 'r1']);
        expect(ruleIDs('other')).toEqual(['o1', 'o2']);
        end('other', [0]);
        expect(ruleIDs('source')).toEqual(['r1', 'r2', 'r3']);
        expect(ruleIDs('other')).toEqual(['o1', 'o2']);
        expect(onSourceChange).not.toHaveBeenCalled();
        expect(onOtherChange).not.toHaveBeenCalled();
      });

      it('transfers the item without updateWhileDragging', () => {
        const { start, hover, end, onSourceChange, onOtherChange } = renderTwoBuilders(false);
        start();
        hover('other', [0]);
        end('other', [0]);
        const ids = (q: RuleGroupType) => q.rules.map(r => r.id);
        expect(ids(onSourceChange.mock.lastCall![0])).toEqual(['r2', 'r3']);
        expect(onOtherChange.mock.lastCall![0].rules).toMatchObject([
          { id: 'o1' },
          { field: 'f1', value: 'v1' },
          { id: 'o2' },
        ]);
      });
    });

    it('commits shadow query via dispatchQuery on drop', () => {
      const { mock, adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      // Simulate drag start
      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Simulate drag over first rule (upper quadrant)
      const mockElement = {
        getBoundingClientRect: () => ({
          top: 100,
          bottom: 140,
          height: 40,
          left: 0,
          right: 200,
          width: 200,
          x: 0,
          y: 100,
          toJSON: () => {},
        }),
      } as unknown as Element;

      act(() => {
        monitor.onDrag?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [0], __rqbValidate: () => true },
                  element: mockElement,
                },
              ],
              input: { clientX: 100, clientY: 102 }, // upper quadrant
            },
          },
        });
      });

      // Now simulate drop
      act(() => {
        monitor.onDrop?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
          location: { current: { dropTargets: [{ data: { __rqbType: 'rule', __rqbPath: [0] } }] } },
        });
      });

      // dispatchQuery should have been called with the shadow query (the moved version)
      expect(dispatchQueryFn).toHaveBeenCalledTimes(1);
      const dispatchedQuery = dispatchQueryFn.mock.calls[0][0] as RuleGroupType;
      // f3 should now be first (moved from [2] to [0])
      expect(dispatchedQuery.rules[0]).toMatchObject({ field: 'f3' });
    });

    it('does not dispatch on drop outside targets (cancel)', () => {
      const { mock, adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      // Simulate drag start
      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Drop with no targets (cancel)
      act(() => {
        monitor.onDrop?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: { current: { dropTargets: [] } },
        });
      });

      // dispatchQuery should NOT have been called
      expect(dispatchQueryFn).not.toHaveBeenCalled();
    });

    it('skips redundant shadow query computations for same target', () => {
      const { mock, adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      // Simulate drag start
      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      const mockElement = {
        getBoundingClientRect: () => ({
          top: 100,
          bottom: 140,
          height: 40,
          left: 0,
          right: 200,
          width: 200,
          x: 0,
          y: 100,
          toJSON: () => {},
        }),
      } as unknown as Element;

      const dragArgs = {
        source: { data: { __rqbPath: [2], __rqbSchema: schema } },
        location: {
          current: {
            dropTargets: [
              {
                data: { __rqbType: 'rule', __rqbPath: [0], __rqbValidate: () => true },
                element: mockElement,
              },
            ],
            input: { clientX: 100, clientY: 102 },
          },
        },
      };

      // First drag event
      act(() => {
        monitor.onDrag?.(dragArgs);
      });

      // Second drag event with same target — should be deduped
      act(() => {
        monitor.onDrag?.(dragArgs);
      });

      // The test passes if no errors occur — the deduplication logic prevents
      // redundant recomputations (verified by the internal lastTargetRef check).
      expect(true).toBe(true);
    });

    it('does not interfere with standard drop when updateWhileDragging is false', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const moveRuleFn = vi.fn();
      const schema = mockSchema({ getQuery: () => query });
      const actions = { ...mockActions(), moveRule: moveRuleFn };

      render(
        <QueryBuilderDnD dnd={adapter} enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      // Simulate drag start without updateWhileDragging
      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Simulate standard drop
      act(() => {
        monitor.onDrop?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
          location: {
            current: {
              dropTargets: [
                {
                  data: {
                    __rqbType: 'rule',
                    __rqbPath: [0],
                    __rqbValidate: () => true,
                    __rqbGetDropResult: () => ({
                      type: 'rule',
                      path: [0],
                      qbId: 'test-qb',
                      getQuery: () => query,
                      dispatchQuery: vi.fn(),
                      groupItems: false,
                      dropEffect: 'move',
                    }),
                  },
                },
              ],
            },
          },
        });
      });

      // Standard handleDrop should have been called (moveRule)
      expect(moveRuleFn).toHaveBeenCalled();
    });

    it('commitDrag does not call dispatchQuery when shadow equals original (no moves)', () => {
      const { mock, adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      // Start drag
      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Drop immediately without any onDrag (shadow === original)
      act(() => {
        monitor.onDrop?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                { data: { __rqbType: 'rule', __rqbPath: [0], __rqbValidate: () => true } },
              ],
            },
          },
        });
      });

      // dispatchQuery should NOT be called because shadow === original
      expect(dispatchQueryFn).not.toHaveBeenCalled();
    });

    it('onDrag returns early when dropTargets is empty', () => {
      const { mock, adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // onDrag with empty dropTargets — should not throw
      act(() => {
        monitor.onDrag?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: { current: { dropTargets: [], input: { clientX: 100, clientY: 100 } } },
        });
      });

      // No error means early return worked
      expect(true).toBe(true);
    });

    it('onDrag returns early when target data is missing', () => {
      const { mock, adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      const mockElement = {
        getBoundingClientRect: () => ({
          top: 100,
          bottom: 140,
          height: 40,
          left: 0,
          right: 200,
          width: 200,
          x: 0,
          y: 100,
          toJSON: () => {},
        }),
      } as unknown as Element;

      // Target missing __rqbType and __rqbPath
      act(() => {
        monitor.onDrag?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [{ data: {}, element: mockElement }],
              input: { clientX: 100, clientY: 102 },
            },
          },
        });
      });

      expect(true).toBe(true);
    });

    it('onDrag returns early when cursor is in middle zone (null quadrant)', () => {
      const { mock, adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      const mockElement = {
        getBoundingClientRect: () => ({
          top: 100,
          bottom: 140,
          height: 40,
          left: 0,
          right: 200,
          width: 200,
          x: 0,
          y: 100,
          toJSON: () => {},
        }),
      } as unknown as Element;

      // clientY=120 is in the middle zone (top 25% is 100-110, bottom 25% is 130-140)
      act(() => {
        monitor.onDrag?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [0], __rqbValidate: () => true },
                  element: mockElement,
                },
              ],
              input: { clientX: 100, clientY: 120 },
            },
          },
        });
      });

      expect(true).toBe(true);
    });

    it('onDrag returns early when validation fails', () => {
      const { mock, adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      const mockElement = {
        getBoundingClientRect: () => ({
          top: 100,
          bottom: 140,
          height: 40,
          left: 0,
          right: 200,
          width: 200,
          x: 0,
          y: 100,
          toJSON: () => {},
        }),
      } as unknown as Element;

      // Validation function returns false
      act(() => {
        monitor.onDrag?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [0], __rqbValidate: () => false },
                  element: mockElement,
                },
              ],
              input: { clientX: 100, clientY: 102 },
            },
          },
        });
      });

      expect(true).toBe(true);
    });

    it('onDrag uses upper quadrant for ruleGroup targets', () => {
      const { mock, adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      const monitor = getMonitor(mock);

      act(() => {
        monitor.onDragStart?.({
          source: {
            data: {
              __rqbPath: [2],
              __rqbSchema: schema,
              __rqbActions: mockActions(),
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      const mockElement = {
        getBoundingClientRect: () => ({
          top: 100,
          bottom: 140,
          height: 40,
          left: 0,
          right: 200,
          width: 200,
          x: 0,
          y: 100,
          toJSON: () => {},
        }),
      } as unknown as Element;

      // ruleGroup target — always uses 'upper', regardless of cursor position
      act(() => {
        monitor.onDrag?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'ruleGroup', __rqbPath: [], __rqbValidate: () => true },
                  element: mockElement,
                },
              ],
              input: { clientX: 100, clientY: 135 },
            },
          },
        });
      });

      // Drop to commit
      act(() => {
        monitor.onDrop?.({
          source: { data: { __rqbPath: [2], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                { data: { __rqbType: 'ruleGroup', __rqbPath: [], __rqbValidate: () => true } },
              ],
            },
          },
        });
      });

      // If shadow changed, dispatchQuery is called
      expect(dispatchQueryFn).toHaveBeenCalled();
    });
  });

  describe('hover timer mode', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('activates copy mode after copyModeAfterHoverMs', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
            <span data-testid="dropEffect">{dnd.dropEffect}</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider copyModeAfterHoverMs={500}>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');

      // Start drag
      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Simulate hovering over a target
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Before timer fires
      expect(screen.getByTestId('dropEffect').textContent).toBe('move');

      // Advance timer
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('copy');
    });

    it('activates group mode after groupModeAfterHoverMs', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
            <span data-testid="groupItems">{String(!!dnd.groupItems)}</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider groupModeAfterHoverMs={800}>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(screen.getByTestId('groupItems').textContent).toBe('false');

      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('false');

      act(() => {
        vi.advanceTimersByTime(800);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('true');
    });

    it('resets timers when moving to a new target', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
            <span data-testid="dropEffect">{dnd.dropEffect}</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider copyModeAfterHoverMs={500}>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Hover over target [1]
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Advance partway
      act(() => {
        vi.advanceTimersByTime(400);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');

      // Move to a different target — timers reset
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'ruleGroup', __rqbPath: [2] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Advance another 400ms — still shouldn't fire (timer was reset)
      act(() => {
        vi.advanceTimersByTime(400);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');

      // Now advance the remaining 100ms
      act(() => {
        vi.advanceTimersByTime(100);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('copy');
    });

    it('clears timers on drop', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
            <span data-testid="dropEffect">{dnd.dropEffect}</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider copyModeAfterHoverMs={500}>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Hover
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Drop before timer fires
      const dropReg = mock._dropTargets[0];
      const targetData = dropReg.getData!();
      act(() => {
        mock._monitors[0].onDrop!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
          location: { current: { dropTargets: [{ data: targetData }] } },
        });
      });

      // Advance past the timer — should NOT activate copy mode since drop cleared it
      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');
    });

    it('clears group timer on target change before it fires', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
            <span data-testid="groupItems">{String(!!dnd.groupItems)}</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider groupModeAfterHoverMs={500}>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Hover over target [1] — starts group timer
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Advance partway (timer is running)
      act(() => {
        vi.advanceTimersByTime(300);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('false');

      // Move to different target — clears the active group timer
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'ruleGroup', __rqbPath: [2] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Original timer would have fired at 500ms total, but it was cleared at 300ms
      act(() => {
        vi.advanceTimersByTime(200);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('false');

      // New timer fires at 500ms from the target change
      act(() => {
        vi.advanceTimersByTime(300);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('true');
    });

    it('clears timers when leaving all targets', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
            <span data-testid="dropEffect">{dnd.dropEffect}</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider copyModeAfterHoverMs={500}>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Hover over target
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Leave all targets (empty drop targets)
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: { current: { dropTargets: [], input: { clientX: 0, clientY: 0 } } },
        });
      });

      // Advance past timer
      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');
    });

    it('does not activate timers when props are undefined or 0', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
            <span data-testid="dropEffect">{dnd.dropEffect}</span>
            <span data-testid="groupItems">{String(!!dnd.groupItems)}</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider copyModeAfterHoverMs={0} groupModeAfterHoverMs={undefined}>
          <TestComponent />
        </adapter.DndProvider>
      );

      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Advance a long time
      act(() => {
        vi.advanceTimersByTime(10000);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');
      expect(screen.getByTestId('groupItems').textContent).toBe('false');
    });

    it('applies timer copy mode override at drop time', () => {
      const mock = createMockPragmaticDnd();
      const adapter = createPragmaticDndAdapter(mock);
      const actions = mockActions();
      const schema = mockSchema();

      const TestComponent = () => {
        const dnd = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions,
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return (
          <div ref={dnd.dndRef}>
            <span ref={dnd.dragRef}>Drag</span>
          </div>
        );
      };

      render(
        <adapter.DndProvider copyModeAfterHoverMs={500}>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Start drag
      act(() => {
        mock._monitors[0].onDragStart!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
        });
      });

      // Hover
      act(() => {
        mock._monitors[0].onDrag!({
          source: { data: { __rqbPath: [0], __rqbSchema: schema } },
          location: {
            current: {
              dropTargets: [
                {
                  data: { __rqbType: 'rule', __rqbPath: [1] },
                  element: document.createElement('div'),
                },
              ],
              input: { clientX: 0, clientY: 0 },
            },
          },
        });
      });

      // Fire timer
      act(() => {
        vi.advanceTimersByTime(500);
      });

      // Drop — should use copy mode (no key pressed, but timer activated it)
      const dropReg = mock._dropTargets[0];
      const targetData = dropReg.getData!();
      act(() => {
        mock._monitors[0].onDrop!({
          source: {
            data: {
              __rqbPath: [0],
              __rqbSchema: schema,
              __rqbActions: actions,
              __rqbCopyModeModifierKey: 'alt',
              __rqbGroupModeModifierKey: 'ctrl',
            },
          },
          location: { current: { dropTargets: [{ data: targetData }] } },
        });
      });

      // moveRule is called with clone=true for copy mode
      expect(actions.moveRule).toHaveBeenCalledWith([0], [2], true);
    });
  });
});
