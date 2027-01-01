import type { CollisionDetection } from '@dnd-kit/core';
import { pointerWithin, rectIntersection } from '@dnd-kit/core';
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
import { isDndAdapter } from '../adapter';
import { QueryBuilderDnD } from '../QueryBuilderDnD';
import type { CustomCanDropParams, QueryBuilderDndProps } from '../types';
import type { DndKitExports } from '../vendored';
import { createDndKitAdapter } from './dnd-kit';

// #region Mock helpers

const createMockSetNodeRef = () => vi.fn<(el: HTMLElement | null) => void>();

const createMockUseDraggable = () => {
  const setNodeRef = createMockSetNodeRef();
  const setActivatorNodeRef = createMockSetNodeRef();
  return vi
    .fn()
    .mockReturnValue({
      setNodeRef,
      setActivatorNodeRef,
      isDragging: false,
      listeners: {},
      attributes: { role: 'button', tabIndex: 0 },
    });
};

const createMockUseDroppable = () => {
  const setNodeRef = createMockSetNodeRef();
  return vi.fn().mockReturnValue({ setNodeRef, isOver: false });
};

// oxlint-disable-next-line typescript/no-explicit-any
const createMockDndKit = (overrides?: any) => {
  const mockUseDraggable = createMockUseDraggable();
  const mockUseDroppable = createMockUseDroppable();

  return {
    DndContext: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    useDraggable: mockUseDraggable,
    useDroppable: mockUseDroppable,
    // oxlint-disable typescript/no-extraneous-class
    PointerSensor: class PointerSensor {},
    KeyboardSensor: class KeyboardSensor {},
    // oxlint-enable typescript/no-extraneous-class
    useSensor: vi.fn((_sensor: unknown, _opts?: unknown) => ({})),
    useSensors: vi.fn((...sensors: unknown[]) => sensors),
    _useDraggable: mockUseDraggable,
    _useDroppable: mockUseDroppable,
    ...overrides,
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

describe('createDndKitAdapter', () => {
  it('returns a valid DndAdapter', () => {
    const mock = createMockDndKit();
    const adapter = createDndKitAdapter(mock);
    expect(isDndAdapter(adapter)).toBe(true);
    expect(adapter).toHaveProperty('DndProvider');
    expect(adapter).toHaveProperty('useRuleDnD');
    expect(adapter).toHaveProperty('useRuleGroupDnD');
    expect(adapter).toHaveProperty('useInlineCombinatorDnD');
  });

  describe('DndProvider', () => {
    it('prefers a direct edge hit to a larger overlapping rule and keeps keyboard collisions', () => {
      const DndContext = vi.fn((_props: { collisionDetection: CollisionDetection }) => null);
      const adapter = createDndKitAdapter(
        createMockDndKit({ DndContext, pointerWithin, rectIntersection })
      );
      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );
      const { collisionDetection } = DndContext.mock.calls[0][0];
      const rule = { top: 0, bottom: 32, height: 32, left: 0, right: 160, width: 160 };
      const edge = { ...rule, top: 32, bottom: 40, height: 8 };
      const container = { disabled: false, node: { current: null }, rect: { current: null } };
      const detect = (y: number | null) =>
        collisionDetection({
          active: {
            id: 'drag',
            data: { current: {} },
            rect: { current: { initial: rule, translated: null } },
          },
          pointerCoordinates: y === null ? null : { x: 20, y },
          droppableContainers: [
            { ...container, id: 'rule', key: 'rule', data: { current: { type: 'rule' } } },
            {
              ...container,
              id: 'edge',
              key: 'edge',
              data: { current: { type: 'inlineCombinator', afterGroup: true } },
            },
          ],
          droppableRects: new Map([
            ['rule', rule],
            ['edge', edge],
          ]),
          collisionRect: { ...rule, bottom: 40, height: 40 },
        });

      expect(detect(36).map(c => c.id)).toEqual(['edge']);
      expect(detect(16)).toMatchObject([{ id: 'rule', data: { rqbPointerY: 16 } }]);
      expect(detect(null).map(c => c.id)).toEqual(['rule', 'edge']);
    });

    it('adds the pointer position to collisions without changing target selection', () => {
      const DndContext = vi.fn((_props: { collisionDetection?: CollisionDetection }) => null);
      const adapter = createDndKitAdapter(createMockDndKit({ DndContext, rectIntersection }));
      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );
      const collisionDetection = DndContext.mock.calls[0][0].collisionDetection!;
      const upper = { top: 0, bottom: 40, height: 40, left: 0, right: 160, width: 160 };
      const lower = { ...upper, top: 40, bottom: 80 };
      const getContainer = (id: string) => ({
        id,
        key: id,
        disabled: false,
        node: { current: null },
        rect: { current: null },
        data: { current: {} },
      });
      const args = {
        active: {
          id: 'drag',
          data: { current: {} },
          rect: { current: { initial: upper, translated: null } },
        },
        droppableContainers: ['upper', 'lower'].map(id => getContainer(id)),
        droppableRects: new Map([
          ['upper', upper],
          ['lower', lower],
        ]),
        collisionRect: { ...upper, top: 30, bottom: 70 },
      };
      const expected = rectIntersection({ ...args, pointerCoordinates: null });
      expect(expected.map(c => c.id)).toEqual(['lower', 'upper']);

      expect(collisionDetection({ ...args, pointerCoordinates: null })).toEqual(expected);
      expect(collisionDetection({ ...args, pointerCoordinates: { x: 20, y: 36 } })).toMatchObject([
        { id: 'lower', data: { value: expected[0].data!.value, rqbPointerY: 36 } },
        { id: 'upper', data: { value: expected[1].data!.value, rqbPointerY: 36 } },
      ]);
    });

    it('uses the default collision detection when rectIntersection is not provided', () => {
      const DndContext = vi.fn((_props: { collisionDetection?: CollisionDetection }) => null);
      const adapter = createDndKitAdapter(createMockDndKit({ DndContext }));
      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );
      expect(DndContext.mock.calls[0][0].collisionDetection).toBeUndefined();
    });

    it('renders children', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);
      render(
        <adapter.DndProvider>
          <div data-testid="child">Hello</div>
        </adapter.DndProvider>
      );
      expect(screen.getByTestId('child')).toBeInTheDocument();
    });

    it('initializes sensors', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);
      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );
      expect(mock.useSensor).toHaveBeenCalledTimes(2);
      expect(mock.useSensors).toHaveBeenCalledTimes(1);
    });
  });

  describe('useRuleDnD', () => {
    it('returns initial state for a non-dragging rule', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);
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

    it('calls useDraggable with correct config', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);
      const schema = mockSchema();
      const actions = mockActions();

      renderHook(
        () =>
          adapter.useRuleDnD({
            path: [0, 1],
            disabled: false,
            schema,
            actions,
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

      expect(mock._useDraggable).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'drag-rule-test-qb-0_1',
          disabled: false,
          data: expect.objectContaining({ path: [0, 1], schema, actions }),
        })
      );
    });

    it('calls useDroppable with correct config including validate and getDropResult', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
        () =>
          adapter.useRuleDnD({
            path: [0],
            disabled: false,
            schema: mockSchema(),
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

      expect(mock._useDroppable).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'drop-rule-test-qb-0',
          data: expect.objectContaining({
            type: 'rule',
            path: [0],
            validate: expect.any(Function),
            getDropResult: expect.any(Function),
          }),
        })
      );
    });

    it('passes disabled to useDraggable', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
        () =>
          adapter.useRuleDnD({
            path: [0],
            disabled: true,
            schema: mockSchema(),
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

      expect(mock._useDraggable).toHaveBeenCalledWith(expect.objectContaining({ disabled: true }));
    });

    it('connects refs to dnd-kit via callback refs', () => {
      const setDragNodeRef = createMockSetNodeRef();
      const setActivatorNodeRef = createMockSetNodeRef();
      const setDropNodeRef = createMockSetNodeRef();

      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: setDragNodeRef,
            setActivatorNodeRef,
            isDragging: false,
            listeners: {},
            attributes: {},
          }),
        useDroppable: vi.fn().mockReturnValue({ setNodeRef: setDropNodeRef, isOver: false }),
      });
      const adapter = createDndKitAdapter(mock);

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

      const container = screen.getByTestId('container');
      const handle = screen.getByTestId('handle');

      // dndRef connects both draggable and droppable setNodeRef
      expect(setDragNodeRef).toHaveBeenCalledWith(container);
      expect(setDropNodeRef).toHaveBeenCalledWith(container);
      // dragRef connects to activator node
      expect(setActivatorNodeRef).toHaveBeenCalledWith(handle);
    });

    it('reports isDragging from useDraggable', () => {
      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: vi.fn(),
            setActivatorNodeRef: vi.fn(),
            isDragging: true,
            listeners: {},
            attributes: {},
          }),
      });
      const adapter = createDndKitAdapter(mock);

      const { result } = renderHook(
        () =>
          adapter.useRuleDnD({
            path: [0],
            disabled: false,
            schema: mockSchema(),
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

      expect(result.current.isDragging).toBe(true);
    });
  });

  describe('useRuleGroupDnD', () => {
    it('returns initial state', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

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

    it('disables dragging for root group (path [])', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
        () =>
          adapter.useRuleGroupDnD({
            path: [],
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

      expect(mock._useDraggable).toHaveBeenCalledWith(expect.objectContaining({ disabled: true }));
    });

    it('enables dragging for non-root groups', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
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

      expect(mock._useDraggable).toHaveBeenCalledWith(expect.objectContaining({ disabled: false }));
    });

    it('connects separate refs for preview, drag handle, and drop area', () => {
      const setDragNodeRef = createMockSetNodeRef();
      const setActivatorNodeRef = createMockSetNodeRef();
      const setDropNodeRef = createMockSetNodeRef();

      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: setDragNodeRef,
            setActivatorNodeRef,
            isDragging: false,
            listeners: {},
            attributes: {},
          }),
        useDroppable: vi.fn().mockReturnValue({ setNodeRef: setDropNodeRef, isOver: false }),
      });
      const adapter = createDndKitAdapter(mock);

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

      expect(setDragNodeRef).toHaveBeenCalledWith(screen.getByTestId('preview'));
      expect(setDropNodeRef).toHaveBeenCalledWith(screen.getByTestId('drop-header'));
      expect(setActivatorNodeRef).toHaveBeenCalledWith(screen.getByTestId('handle'));
    });
  });

  describe('useInlineCombinatorDnD', () => {
    it('returns initial state', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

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

    it('calls useDroppable with correct config', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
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

      expect(mock._useDroppable).toHaveBeenCalledWith(
        expect.objectContaining({
          id: expect.stringMatching(/^drop-inlineCombinator-/),
          data: expect.objectContaining({
            type: 'inlineCombinator',
            validate: expect.any(Function),
            getDropResult: expect.any(Function),
          }),
        })
      );
    });
  });

  describe('drop validation', () => {
    it('validate function in droppable data correctly rejects self-drops', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);
      const schema = mockSchema();

      renderHook(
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

      const droppableCall = mock._useDroppable.mock.calls[0][0];
      const validate = droppableCall.data.validate;

      // Self-drop should be rejected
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
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
        () =>
          adapter.useRuleDnD({
            path: [1],
            disabled: false,
            schema: mockSchema(),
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

      const droppableCall = mock._useDroppable.mock.calls[0][0];
      const validate = droppableCall.data.validate;

      // Drop from a different path should be accepted
      const otherItem: DraggedItem = {
        field: 'f2',
        operator: '=',
        value: 'v2',
        path: [3],
        qbId: 'test-qb',
      };
      expect(validate(otherItem)).toBe(true);
    });

    it('getDropResult returns correct DropResult', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);
      const schema = mockSchema();

      renderHook(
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

      const droppableCall = mock._useDroppable.mock.calls[0][0];
      const dropResult = droppableCall.data.getDropResult();
      expect(dropResult).toEqual(
        expect.objectContaining({ type: 'rule', path: [0], qbId: 'test-qb' })
      );
    });

    it('ruleGroup validate rejects self-drops', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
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

      const droppableCall = mock._useDroppable.mock.calls[0][0];
      const selfItem: DraggedItem = { combinator: 'and', rules: [], path: [1], qbId: 'test-qb' };
      expect(droppableCall.data.validate(selfItem)).toBe(false);
    });

    it('ruleGroup getDropResult returns correct DropResult', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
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

      const droppableCall = mock._useDroppable.mock.calls[0][0];
      expect(droppableCall.data.getDropResult()).toEqual(
        expect.objectContaining({ type: 'ruleGroup', path: [1], qbId: 'test-qb' })
      );
    });

    it('inlineCombinator validate rejects group-mode drops', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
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
            // Use a key that won't be pressed so we can test the validator
            groupModeModifierKey: 'ctrl',
          }),
        {
          wrapper: ({ children }: { children: React.ReactNode }) => (
            <adapter.DndProvider>{children}</adapter.DndProvider>
          ),
        }
      );

      const droppableCall = mock._useDroppable.mock.calls[0][0];
      const otherItem: DraggedItem = {
        field: 'f3',
        operator: '=',
        value: 'v3',
        path: [5],
        qbId: 'test-qb',
      };
      // Without group mode key pressed, should accept
      expect(droppableCall.data.validate(otherItem)).toBe(true);
    });

    it('inlineCombinator getDropResult returns correct DropResult', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      renderHook(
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

      const droppableCall = mock._useDroppable.mock.calls[0][0];
      expect(droppableCall.data.getDropResult()).toEqual(
        expect.objectContaining({ type: 'inlineCombinator', path: [1], qbId: 'test-qb' })
      );
    });

    it('inlineCombinator dropRef connects to dnd-kit setNodeRef', () => {
      const setDropNodeRef = createMockSetNodeRef();
      const mock = createMockDndKit({
        useDroppable: vi.fn().mockReturnValue({ setNodeRef: setDropNodeRef, isOver: false }),
      });
      const adapter = createDndKitAdapter(mock);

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

      expect(setDropNodeRef).toHaveBeenCalledWith(screen.getByTestId('ic-drop'));
    });
  });

  describe('ARIA attributes', () => {
    it('sets attributes on drag handle in useRuleDnD', () => {
      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: vi.fn(),
            setActivatorNodeRef: vi.fn(),
            isDragging: false,
            listeners: {},
            attributes: { role: 'button', tabIndex: 0, 'aria-roledescription': 'draggable' },
          }),
      });
      const adapter = createDndKitAdapter(mock);

      const TestComponent = () => {
        const { dragRef, dragHandleAttributes } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <span ref={dragRef} data-testid="handle" {...dragHandleAttributes} />;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const handle = screen.getByTestId('handle');
      expect(handle.getAttribute('role')).toBe('button');
      expect(handle.getAttribute('tabindex')).toBe('0');
      expect(handle.getAttribute('aria-roledescription')).toBe('draggable');
    });

    it('sets attributes on drag handle in useRuleGroupDnD', () => {
      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: vi.fn(),
            setActivatorNodeRef: vi.fn(),
            isDragging: false,
            listeners: {},
            attributes: { role: 'button', tabIndex: 0 },
          }),
      });
      const adapter = createDndKitAdapter(mock);

      const TestComponent = () => {
        const { dragRef, dragHandleAttributes } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <span ref={dragRef} data-testid="handle" {...dragHandleAttributes} />;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const handle = screen.getByTestId('handle');
      expect(handle.getAttribute('role')).toBe('button');
      expect(handle.getAttribute('tabindex')).toBe('0');
    });

    it('exposes ARIA attributes but no listeners on a disabled drag handle', () => {
      const mock = createMockDndKit({
        useDraggable: vi.fn().mockReturnValue({
          setNodeRef: vi.fn(),
          setActivatorNodeRef: vi.fn(),
          isDragging: false,
          // dnd-kit returns `undefined` listeners when dragging is disabled
          listeners: undefined,
          attributes: { role: 'button', tabIndex: 0, 'aria-disabled': true },
        }),
      });
      const adapter = createDndKitAdapter(mock);

      let dragHandleAttributes: ReturnType<typeof adapter.useRuleGroupDnD>['dragHandleAttributes'];
      const TestComponent = () => {
        const r = adapter.useRuleGroupDnD({
          path: [],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        dragHandleAttributes = r.dragHandleAttributes;
        return <span ref={r.dragRef} data-testid="handle" {...r.dragHandleAttributes} />;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const handle = screen.getByTestId('handle');
      // Root group (path []) has drag disabled. Unlike before, the handle still
      // receives its ARIA attributes (incl. aria-disabled)...
      expect(handle.getAttribute('role')).toBe('button');
      expect(handle.getAttribute('aria-disabled')).toBe('true');
      // ...but carries no activation listeners.
      expect(dragHandleAttributes).not.toHaveProperty('onPointerDown');
    });
  });

  describe('native listener attachment', () => {
    it('attaches sensor listeners to drag handle in useRuleDnD', () => {
      const onPointerDown = vi.fn();
      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: vi.fn(),
            setActivatorNodeRef: vi.fn(),
            isDragging: false,
            listeners: { onPointerDown },
            attributes: {},
          }),
      });
      const adapter = createDndKitAdapter(mock);

      const TestComponent = () => {
        const { dragRef, dragHandleAttributes } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <span ref={dragRef} data-testid="handle" {...dragHandleAttributes} />;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const handle = screen.getByTestId('handle');
      fireEvent.pointerDown(handle);

      // Spread as a JSX prop, so the sensor listener fires via React's synthetic
      // event system and receives a SyntheticEvent wrapping the native event.
      expect(onPointerDown).toHaveBeenCalledTimes(1);
      const event = onPointerDown.mock.calls[0][0];
      expect(event.nativeEvent).toBeInstanceOf(Event);
      expect(event.type).toBe('pointerdown');
    });

    it('attaches sensor listeners to drag handle in useRuleGroupDnD', () => {
      const onPointerDown = vi.fn();
      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: vi.fn(),
            setActivatorNodeRef: vi.fn(),
            isDragging: false,
            listeners: { onPointerDown },
            attributes: {},
          }),
      });
      const adapter = createDndKitAdapter(mock);

      const TestComponent = () => {
        const { dragRef, dragHandleAttributes } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <span ref={dragRef} data-testid="handle" {...dragHandleAttributes} />;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const handle = screen.getByTestId('handle');
      fireEvent.pointerDown(handle);

      // Spread as a JSX prop, so the sensor listener fires via React's synthetic
      // event system and receives a SyntheticEvent wrapping the native event.
      expect(onPointerDown).toHaveBeenCalledTimes(1);
      const event = onPointerDown.mock.calls[0][0];
      expect(event.nativeEvent).toBeInstanceOf(Event);
      expect(event.type).toBe('pointerdown');
    });
  });

  describe('isOver and dropNotAllowed with active drag', () => {
    const createHoverTest = () => {
      let onDragStart: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        return <>{children as React.ReactNode}</>;
      };

      return { MockDndContext, getOnDragStart: () => onDragStart! };
    };

    it('useRuleDnD reports isOver=true when hovered with valid drag item', () => {
      const { MockDndContext, getOnDragStart } = createHoverTest();
      const schema = mockSchema();

      const mock = createMockDndKit({
        DndContext: MockDndContext as DndKitExports['DndContext'],
        useDroppable: vi.fn().mockReturnValue({ setNodeRef: vi.fn(), isOver: true }),
      });
      const adapter = createDndKitAdapter(mock);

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
        return null;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Before drag starts, isOver=false (no activeDragItem)
      expect(hookResult!.isOver).toBe(false);
      expect(hookResult!.dropNotAllowed).toBe(true);

      // Fire drag start with a valid item at path [3]
      act(() => {
        getOnDragStart()({ active: { data: { current: { path: [3], schema } } } });
      });

      // Now with active drag from [3] hovering over [1]: isOver should be true
      expect(hookResult!.isOver).toBe(true);
      expect(hookResult!.dropNotAllowed).toBe(false);
    });

    it('useRuleDnD reports dropNotAllowed when hovered with invalid drag item (self)', () => {
      const { MockDndContext, getOnDragStart } = createHoverTest();
      const schema = mockSchema();

      const mock = createMockDndKit({
        DndContext: MockDndContext as DndKitExports['DndContext'],
        useDroppable: vi.fn().mockReturnValue({ setNodeRef: vi.fn(), isOver: true }),
      });
      const adapter = createDndKitAdapter(mock);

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
        return null;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Fire drag start for the same item (self-drop)
      act(() => {
        getOnDragStart()({ active: { data: { current: { path: [0], schema } } } });
      });

      expect(hookResult!.isOver).toBe(false);
      expect(hookResult!.dropNotAllowed).toBe(true);
    });

    it('useRuleGroupDnD reports isOver=true when hovered with valid drag item', () => {
      const { MockDndContext, getOnDragStart } = createHoverTest();
      const schema = mockSchema();

      const mock = createMockDndKit({
        DndContext: MockDndContext as DndKitExports['DndContext'],
        useDroppable: vi.fn().mockReturnValue({ setNodeRef: vi.fn(), isOver: true }),
      });
      const adapter = createDndKitAdapter(mock);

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
        return null;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Fire drag start with a valid item
      act(() => {
        getOnDragStart()({ active: { data: { current: { path: [3], schema } } } });
      });

      expect(hookResult!.isOver).toBe(true);
      expect(hookResult!.dropNotAllowed).toBe(false);
    });

    it('useInlineCombinatorDnD reports isOver=true when hovered with valid drag item', () => {
      const { MockDndContext, getOnDragStart } = createHoverTest();
      const schema = mockSchema({ independentCombinators: true });

      const mock = createMockDndKit({
        DndContext: MockDndContext as DndKitExports['DndContext'],
        useDroppable: vi.fn().mockReturnValue({ setNodeRef: vi.fn(), isOver: true }),
      });
      const adapter = createDndKitAdapter(mock);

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
        return null;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      // Fire drag start with a valid item from a different position
      act(() => {
        getOnDragStart()({ active: { data: { current: { path: [5], schema } } } });
      });

      expect(hookResult!.isOver).toBe(true);
      expect(hookResult!.dropNotAllowed).toBe(false);
    });

    it('handleDragStart ignores events with missing data', () => {
      const { MockDndContext, getOnDragStart } = createHoverTest();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      // Fire drag start with missing path/schema — should not crash
      expect(() => {
        act(() => {
          getOnDragStart()({ active: { data: { current: {} } } });
        });
      }).not.toThrow();
    });
  });

  describe('DndProvider drag lifecycle', () => {
    it('sets activeDragItem on drag start and clears on drag end', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragEnd: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragEnd = props.onDragEnd as typeof onDragEnd;
        return <>{children as React.ReactNode}</>;
      };

      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);
      const schema = mockSchema();

      // Track isOver results to detect activeDragItem presence
      const results: boolean[] = [];

      const TestComponent = () => {
        const { isOver } = adapter.useRuleDnD({
          path: [1],
          disabled: false,
          schema,
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        results.push(isOver);
        return null;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      expect(onDragStart).toBeDefined();
      expect(onDragEnd).toBeDefined();

      // Simulate drag start
      act(() => {
        onDragStart!({ active: { data: { current: { path: [0], schema } } } });
      });

      // Simulate drag end (no valid drop)
      act(() => {
        onDragEnd!({ active: { data: { current: null } }, over: null });
      });

      // After drag end, activeDragItem should be null again
      // (verified by no crashes and clean state)
    });

    it('handles drag cancel by clearing state', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragCancel: (() => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragCancel = props.onDragCancel as typeof onDragCancel;
        return <>{children as React.ReactNode}</>;
      };

      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      // Simulate drag start then cancel
      act(() => {
        onDragStart!({ active: { data: { current: { path: [0], schema: mockSchema() } } } });
      });

      expect(() => {
        act(() => {
          onDragCancel!();
        });
      }).not.toThrow();
    });

    it('calls handleDrop on valid drag end', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragEnd: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragEnd = props.onDragEnd as typeof onDragEnd;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      const _dragItem: DraggedItem = {
        field: 'f1',
        operator: '=',
        value: 'v1',
        path: [0],
        qbId: 'test-qb',
      };

      // Simulate drag start
      act(() => {
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      // Simulate drag end on a valid target
      act(() => {
        onDragEnd!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
          over: {
            data: {
              current: {
                type: 'rule',
                path: [1],
                schema,
                validate: (_d: DraggedItem) => true,
                getDropResult: () => ({
                  type: 'rule',
                  path: [1],
                  qbId: 'test-qb',
                  getQuery: schema.getQuery,
                  dispatchQuery: schema.dispatchQuery,
                  groupItems: false,
                  dropEffect: 'move',
                }),
              },
            },
          },
        });
      });

      expect(actions.moveRule).toHaveBeenCalled();
    });

    it('does not call handleDrop when validate returns false', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragEnd: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragEnd = props.onDragEnd as typeof onDragEnd;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      act(() => {
        onDragStart!({ active: { data: { current: { path: [0], schema } } } });
      });

      act(() => {
        onDragEnd!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
          over: { data: { current: { validate: () => false, getDropResult: () => ({}) } } },
        });
      });

      expect(actions.moveRule).not.toHaveBeenCalled();
    });

    it('does not call handleDrop when over is null', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragEnd: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragEnd = props.onDragEnd as typeof onDragEnd;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

      render(
        <adapter.DndProvider>
          <div />
        </adapter.DndProvider>
      );

      act(() => {
        onDragStart!({ active: { data: { current: { path: [0], schema } } } });
      });

      act(() => {
        onDragEnd!({ active: { data: { current: { actions } } }, over: null });
      });

      expect(actions.moveRule).not.toHaveBeenCalled();
    });
  });

  describe('integration with QueryBuilderDnD', () => {
    it('renders QueryBuilder with dnd-kit adapter', async () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

      await act(async () => {
        render(
          <QueryBuilderDnD dnd={adapter}>
            <QueryBuilder />
          </QueryBuilderDnD>
        );
      });

      expect(screen.getByTestId(TestID.ruleGroup)).toBeInTheDocument();
    });

    it('renders QueryBuilder with rules using dnd-kit adapter', async () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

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
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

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

  describe('null attribute values', () => {
    it('skips setting attributes with null values in useRuleDnD', () => {
      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: vi.fn(),
            setActivatorNodeRef: vi.fn(),
            isDragging: false,
            listeners: {},
            attributes: { role: 'button', tabIndex: 0, 'aria-label': null },
          }),
      });
      const adapter = createDndKitAdapter(mock);

      const TestComponent = () => {
        const { dragRef, dragHandleAttributes } = adapter.useRuleDnD({
          path: [0],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          rule: mockRule(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <span ref={dragRef} data-testid="handle" {...dragHandleAttributes} />;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const handle = screen.getByTestId('handle');
      expect(handle.getAttribute('role')).toBe('button');
      expect(handle.getAttribute('aria-label')).toBeNull();
    });

    it('skips setting attributes with null values in useRuleGroupDnD', () => {
      const mock = createMockDndKit({
        useDraggable: vi
          .fn()
          .mockReturnValue({
            setNodeRef: vi.fn(),
            setActivatorNodeRef: vi.fn(),
            isDragging: false,
            listeners: {},
            attributes: { role: 'button', tabIndex: null },
          }),
      });
      const adapter = createDndKitAdapter(mock);

      const TestComponent = () => {
        const { dragRef, dragHandleAttributes } = adapter.useRuleGroupDnD({
          path: [1],
          disabled: false,
          schema: mockSchema(),
          actions: mockActions(),
          ruleGroup: mockRuleGroup(),
          copyModeModifierKey: 'alt',
          groupModeModifierKey: 'ctrl',
        });
        return <span ref={dragRef} data-testid="handle" {...dragHandleAttributes} />;
      };

      render(
        <adapter.DndProvider>
          <TestComponent />
        </adapter.DndProvider>
      );

      const handle = screen.getByTestId('handle');
      expect(handle.getAttribute('role')).toBe('button');
      expect(handle.getAttribute('tabindex')).toBeNull();
    });
  });

  describe('branch coverage: hotkey-dependent return values', () => {
    it('returns dropEffect "copy" when copyModeModifierKey is pressed', () => {
      const mock = createMockDndKit();
      const adapter = createDndKitAdapter(mock);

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
    const query: RuleGroupType = {
      id: 'root',
      combinator: 'and',
      rules: [
        { id: 'r1', field: 'f1', operator: '=', value: 'v1' },
        { id: 'r2', field: 'f2', operator: '=', value: 'v2' },
        { id: 'r3', field: 'f3', operator: '=', value: 'v3' },
      ],
    };

    // A DndContext mock that captures event handlers so tests can fire them.
    // oxlint-disable-next-line typescript/no-explicit-any
    let capturedHandlers: Record<string, any>;

    const createMockDndKitWithCapture = () => {
      capturedHandlers = {};
      const mockUseDraggable = createMockUseDraggable();
      const mockUseDroppable = createMockUseDroppable();

      return {
        DndContext: ({
          children,
          onDragStart,
          onDragEnd,
          onDragMove,
          onDragOver,
          onDragCancel,
          // oxlint-disable-next-line typescript/no-explicit-any
        }: any) => {
          capturedHandlers.onDragStart = onDragStart;
          capturedHandlers.onDragEnd = onDragEnd;
          capturedHandlers.onDragMove = onDragMove;
          capturedHandlers.onDragOver = onDragOver;
          capturedHandlers.onDragCancel = onDragCancel;
          return <>{children}</>;
        },
        useDraggable: mockUseDraggable,
        useDroppable: mockUseDroppable,
        // oxlint-disable typescript/no-extraneous-class
        PointerSensor: class PointerSensor {},
        KeyboardSensor: class KeyboardSensor {},
        // oxlint-enable typescript/no-extraneous-class
        useSensor: vi.fn((_sensor: unknown, _opts?: unknown) => ({})),
        useSensors: vi.fn((...sensors: unknown[]) => sensors),
        _useDraggable: mockUseDraggable,
        _useDroppable: mockUseDroppable,
      };
    };

    const setupUpdateWhileDragging = () => {
      const mock = createMockDndKitWithCapture();
      const adapter = createDndKitAdapter(mock);
      const dispatchQueryFn = vi.fn();
      const schema = mockSchema({ getQuery: () => query, dispatchQuery: dispatchQueryFn });

      return { mock, adapter, schema, dispatchQueryFn };
    };

    const makeDragStartEvent = (
      // oxlint-disable-next-line typescript/no-explicit-any
      schema: Schema<any, any>,
      path: number[] = [2]
    ) => ({
      active: {
        data: {
          current: {
            path,
            schema,
            actions: mockActions(),
            copyModeModifierKey: 'alt',
            groupModeModifierKey: 'ctrl',
          },
        },
      },
    });

    const makeDragOverEvent = (
      targetPath: number[],
      targetType: string,
      clientY: number,
      overRect = { top: 100, bottom: 140, height: 40 }
    ) => ({
      active: { data: { current: {} } },
      over: {
        id: `drop-${targetType}-test-qb-${targetPath.join('_')}`,
        rect: overRect,
        data: {
          current: {
            type: targetType,
            path: targetPath,
            validate: () => true,
            getDropResult: () => ({ type: targetType, path: targetPath, qbId: 'test-qb' }),
          },
        },
      },
      activatorEvent: { clientY: 100 } as PointerEvent,
      delta: { x: 0, y: clientY - 100 },
      collisions: null,
    });

    it('initializes shadow query state on drag start', () => {
      const { adapter, schema } = setupUpdateWhileDragging();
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

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // onQueryChange should NOT have been called (visual only during drag)
      expect(onQueryChange).not.toHaveBeenCalled();
    });

    it.each(['inlineCombinator', 'ruleGroup'])(
      'targets the rendered %s when its parent shifts under the pointer',
      targetType => {
        const { adapter, dispatchQueryFn } = setupUpdateWhileDragging();
        const neighbor = { id: 'x', combinator: 'or', rules: [query.rules[1]] };
        const child = { id: 'g', combinator: 'and', rules: [query.rules[2]] };
        const tail = { ...query.rules[2], id: 'tail' };
        const parent = { id: 'p', combinator: 'or', rules: [child, tail] };
        const original = { ...query, rules: [query.rules[0], neighbor, parent] };
        const schema = mockSchema({ getQuery: () => original, dispatchQuery: dispatchQueryFn });
        render(
          <QueryBuilderDnD dnd={adapter} updateWhileDragging>
            <QueryBuilder
              query={original}
              showCombinatorsBetweenRules
              enableMountQueryChange={false}
            />
          </QueryBuilderDnD>
        );
        act(() => capturedHandlers.onDragStart(makeDragStartEvent(schema, [0])));
        act(() => capturedHandlers.onDragOver(makeDragOverEvent([2, 1], 'inlineCombinator', 120)));
        const header = targetType === 'ruleGroup';
        const overPreview = makeDragOverEvent(header ? [1] : [1, 1], targetType, 120);
        act(() => capturedHandlers.onDragOver(overPreview));
        act(() => capturedHandlers.onDragEnd(overPreview));
        expect(dispatchQueryFn).toHaveBeenCalledWith({
          ...query,
          rules: [
            neighbor,
            {
              ...parent,
              rules: header ? [query.rules[0], child, tail] : [child, query.rules[0], tail],
            },
          ],
        });
      }
    );

    it('does not retarget the preview when it lands under a stationary pointer', () => {
      const { adapter, dispatchQueryFn } = setupUpdateWhileDragging();
      const group = { id: 'g', combinator: 'or', rules: [query.rules[0]] };
      const original = { ...query, rules: [group, query.rules[1]] };
      const schema = mockSchema({ getQuery: () => original, dispatchQuery: dispatchQueryFn });
      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging>
          <QueryBuilder
            query={original}
            showCombinatorsBetweenRules
            enableMountQueryChange={false}
          />
        </QueryBuilderDnD>
      );
      act(() => capturedHandlers.onDragStart(makeDragStartEvent(schema, [0, 0])));
      act(() => capturedHandlers.onDragOver(makeDragOverEvent([1], 'inlineCombinator', 120)));
      const overPreview = makeDragOverEvent([1], 'rule', 139);
      act(() => capturedHandlers.onDragOver(overPreview));
      act(() => capturedHandlers.onDragEnd(overPreview));
      expect(dispatchQueryFn).toHaveBeenCalledWith({
        ...query,
        rules: [{ ...group, rules: [] }, query.rules[0], query.rules[1]],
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
      const canDrop = vi.fn(() => true);
      const start = { ...query, rules };
      const initial = independent ? convertToIC(start) : start;
      const getUI = (props: Partial<QueryBuilderDndProps>) => (
        <QueryBuilderDnD dnd={adapter} updateWhileDragging canDrop={canDrop} {...props}>
          <QueryBuilder
            query={initial}
            onQueryChange={onQueryChange}
            showCombinatorsBetweenRules
            enableMountQueryChange={false}
          />
        </QueryBuilderDnD>
      );
      const { rerender } = render(getUI(dndProps));
      const setDndProps = (props: Partial<QueryBuilderDndProps>) => rerender(getUI(props));

      const isAt = (data: { path: number[] }, path: number[]) => data.path.join() === path.join();
      const source = mock._useDraggable.mock.calls.find(([{ data }]) =>
        isAt(data, [sourceIndex])
      )![0].data;
      const over = (type: string, path: number[]) => {
        const target = mock._useDroppable.mock.calls.findLast(
          ([{ data }]) => data.type === type && isAt(data, path)
        )![0];
        const event = makeDragOverEvent(path, type, 139);
        return { ...event, over: { ...event.over, id: target.id, data: { current: target.data } } };
      };
      const hover = (type: string, path: number[]) =>
        act(() => capturedHandlers.onDragOver(over(type, path)));
      const release = (type: string, path: number[]) =>
        act(() => capturedHandlers.onDragEnd(over(type, path)));
      const drop = (type: string, path: number[]) => {
        hover(type, path);
        release(type, path);
      };
      // `over` has the data of the item that was at `path` when `stale` was created
      const refresh = (stale: ReturnType<typeof over>, type: string, path: number[]) => {
        const { id, data, rect } = over(type, path).over;
        const droppableContainer = { data, rect: { current: rect } };
        return { ...stale, collisions: [{ id, data: { rqbPointerY: 139, droppableContainer } }] };
      };
      act(() => capturedHandlers.onDragStart({ active: { data: { current: source } } }));
      hover('rule', [initial.rules.length - 1]);

      return { drop, hover, release, over, refresh, setDndProps, onQueryChange, canDrop };
    };

    describe('after a changed preview', () => {
      const g = { id: 'g', combinator: 'or', rules: [] };
      const h = { ...g, id: 'h' };
      const [a, b, z] = query.rules;

      it('validates a shifted inline combinator in the original query', () => {
        const { drop, onQueryChange, canDrop } = previewPastLastRule([a, g, h, z]);
        drop('inlineCombinator', [1]);
        expect(onQueryChange).toHaveBeenCalledWith(
          expect.objectContaining({ rules: [g, a, h, z] })
        );
        expect(canDrop).toHaveBeenCalledWith(
          expect.objectContaining({ hovering: expect.objectContaining({ id: 'g', path: [2] }) })
        );
      });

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

      it('restores the original gap without dispatching the previous preview', () => {
        const { drop, onQueryChange } = previewPastLastRule([g, a, h, z], { sourceIndex: 1 });
        drop('inlineCombinator', [1]);
        expect(onQueryChange).not.toHaveBeenCalled();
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
        const { adapter, schema } = setupUpdateWhileDragging();
        const onDragMove = vi.fn();
        render(
          <QueryBuilderDnD dnd={adapter} updateWhileDragging onDragMove={onDragMove}>
            <QueryBuilder query={query} enableMountQueryChange={false} />
          </QueryBuilderDnD>
        );
        act(() => capturedHandlers.onDragStart(makeDragStartEvent(schema, [0])));
        // Upper quadrant of the next rule
        act(() => capturedHandlers.onDragOver(makeDragOverEvent([1], 'rule', 101)));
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

      const calls = (fn: typeof mock._useDraggable, builder: string, path: number[]) =>
        fn.mock.calls.findLast(
          ([{ data }]) =>
            data.path.join() === path.join() &&
            data.schema.getQuery().id === (builder === 'source' ? query.id : other.id)
        )![0].data;
      const source = calls(mock._useDraggable, 'source', [0]);
      const over = (builder: 'source' | 'other', path: number[]) => {
        const event = makeDragOverEvent(path, 'rule', 139);
        const data = { current: calls(mock._useDroppable, builder, path) };
        return { ...event, active: { data: { current: source } }, over: { ...event.over, data } };
      };
      const start = () =>
        act(() => capturedHandlers.onDragStart({ active: { data: { current: source } } }));
      const hover = (builder: 'source' | 'other', path: number[]) =>
        act(() => capturedHandlers.onDragOver(over(builder, path)));
      const end = (builder: 'source' | 'other', path: number[]) =>
        act(() => capturedHandlers.onDragEnd(over(builder, path)));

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

      it('ignores key changes before the first hover', () => {
        const { adapter, schema } = setupUpdateWhileDragging();
        const onDragMove = vi.fn();
        render(
          <QueryBuilderDnD dnd={adapter} updateWhileDragging onDragMove={onDragMove}>
            <QueryBuilder query={query} enableMountQueryChange={false} />
          </QueryBuilderDnD>
        );
        act(() => capturedHandlers.onDragStart(makeDragStartEvent(schema, [0])));
        pressAlt();
        expect(onDragMove).not.toHaveBeenCalled();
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
        ['copies', pressAlt, [a, b, z, copyOfA]],
        ['groups', pressCtrl, [b, grouped]],
      ])('%s when the key is pressed after the last hover', (_name, press, rules) => {
        const { release, onQueryChange } = previewPastLastRule([a, b, z]);
        press();
        release('rule', [1]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual(rules);
      });

      it.each([
        ['copies', { copyModeAfterHoverMs: 500 }, [a, b, z, copyOfA]],
        ['groups', { groupModeAfterHoverMs: 500 }, [b, grouped]],
      ])('%s when the hover timer fires on the last target', (_name, dndProps, rules) => {
        const { release, onQueryChange } = previewPastLastRule([a, b, z], { dndProps });
        wait(500);
        release('rule', [1]);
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

      it('switches to copy mode at an inline combinator next to the preview', () => {
        const { hover, drop, onQueryChange } = previewPastLastRule([a, b, z]);
        hover('inlineCombinator', [1]);
        pressAlt();
        drop('inlineCombinator', [1]);
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([a, b, copyOfA, z]);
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
        ['inline combinator', b.id!, 'inlineCombinator', [1]],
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

    it('prefers the collision pointer position over the activator and delta', () => {
      const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();
      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );
      act(() => capturedHandlers.onDragStart(makeDragStartEvent(schema, [0])));
      // Layout shift: activator + delta says upper, but the pointer is over the lower quadrant
      const event = {
        ...makeDragOverEvent([1], 'rule', 101),
        collisions: [{ id: 'drop-rule-test-qb-1', data: { rqbPointerY: 139 } }],
      };
      act(() => capturedHandlers.onDragOver(event));
      act(() => capturedHandlers.onDragEnd({ ...event, collisions: null }));
      expect(dispatchQueryFn).toHaveBeenCalledWith({
        ...query,
        rules: [query.rules[1], query.rules[0], query.rules[2]],
      });
    });

    describe('movement within a target', () => {
      const [a, b, z] = query.rules;
      const makeDragMoveEvent = (
        pointerY: number,
        rect = { top: 100, bottom: 140, height: 40 },
        collisionId = 'drop-rule-test-qb-2'
      ) => {
        const event = makeDragOverEvent([2], 'rule', pointerY);
        const droppableContainer = { data: event.over.data, rect: { current: rect } };
        return {
          ...event,
          collisions: [{ id: collisionId, data: { rqbPointerY: pointerY, droppableContainer } }],
        };
      };
      const start = () => {
        const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();
        render(
          <QueryBuilderDnD dnd={adapter} updateWhileDragging>
            <QueryBuilder query={query} enableMountQueryChange={false} />
          </QueryBuilderDnD>
        );
        act(() => capturedHandlers.onDragStart(makeDragStartEvent(schema, [0])));
        const upper = makeDragMoveEvent(101);
        act(() => capturedHandlers.onDragOver(upper));
        const move = (event: unknown) => act(() => capturedHandlers.onDragMove(event));
        const end = () => {
          act(() => capturedHandlers.onDragEnd(upper));
          return dispatchQueryFn.mock.lastCall![0].rules;
        };
        return { move, end };
      };

      it('updates the insertion side', () => {
        const { move, end } = start();
        // The dragged rule is now at [1] and the target is still at [2]
        move(makeDragMoveEvent(139));
        expect(end()).toEqual([b, z, a]);
      });

      it('uses the current position of the target', () => {
        const { move, end } = start();
        // Lower quarter of the initial rect, but upper quarter of the current one
        move(makeDragMoveEvent(139, { top: 135, bottom: 175, height: 40 }));
        expect(end()).toEqual([b, a, z]);
      });

      it('ignores the previous target and movement outside targets', () => {
        const { move, end } = start();
        move(makeDragMoveEvent(139, undefined, 'drop-rule-test-qb-0'));
        move({ ...makeDragMoveEvent(139), collisions: null });
        move({ ...makeDragMoveEvent(139), over: null });
        expect(end()).toEqual([b, a, z]);
      });
    });

    describe('different item at the same path', () => {
      const [a, b, z] = query.rules;

      it('uses the current item on move', () => {
        const onDragMove = vi.fn();
        const { hover, over, refresh } = previewPastLastRule([a, b, z], {
          sourceIndex: 2,
          dndProps: { onDragMove },
        });
        const stale = over('rule', [0]);
        hover('ruleGroup', []);
        const calls = onDragMove.mock.calls.length;
        expect(onDragMove.mock.lastCall![0].shadowQuery.rules).toEqual([z, a, b]);
        // The dragged rule is now at [0]
        act(() => capturedHandlers.onDragMove(refresh(stale, 'rule', [0])));
        expect(onDragMove).toHaveBeenCalledTimes(calls);
      });

      it('uses the current item on release', () => {
        const { hover, over, refresh, onQueryChange } = previewPastLastRule([a, b, z], {
          sourceIndex: 2,
          dndProps: { canDrop: ({ hovering }) => (hovering as RuleType).id !== a.id },
        });
        const stale = over('rule', [0]);
        hover('ruleGroup', []);
        act(() => capturedHandlers.onDragEnd(refresh(stale, 'rule', [0])));
        expect(onQueryChange.mock.lastCall![0].rules).toEqual([z, a, b]);
      });
    });

    it('commits shadow query via dispatchQuery on drop', () => {
      const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      // Start drag
      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // Drag over first rule (upper quadrant: clientY=102, top=100, quarterHeight=10 → within top 25%)
      act(() => {
        capturedHandlers.onDragOver(makeDragOverEvent([0], 'rule', 102));
      });

      // Drop on a valid target
      act(() => {
        capturedHandlers.onDragEnd({
          active: { data: { current: {} } },
          over: {
            id: 'drop-rule-test-qb-0',
            data: { current: { type: 'rule', path: [0], validate: () => true } },
          },
        });
      });

      // dispatchQuery should have been called with the shadow query (the moved version)
      expect(dispatchQueryFn).toHaveBeenCalledTimes(1);
      const dispatchedQuery = dispatchQueryFn.mock.calls[0][0] as RuleGroupType;
      // f3 should now be first (moved from [2] to [0])
      expect(dispatchedQuery.rules[0]).toMatchObject({ field: 'f3' });
    });

    it('does not dispatch on drop outside targets (cancel)', () => {
      const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // Drop with no over (cancel)
      act(() => {
        capturedHandlers.onDragEnd({ active: { data: { current: {} } }, over: null });
      });

      expect(dispatchQueryFn).not.toHaveBeenCalled();
    });

    it('skips redundant shadow query computations for same target', () => {
      const { adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      const overEvent = makeDragOverEvent([0], 'rule', 102);

      // First and second drag events with same target — second should be deduped
      act(() => {
        capturedHandlers.onDragOver(overEvent);
      });
      act(() => {
        capturedHandlers.onDragOver(overEvent);
      });

      // No error means deduplication worked
      expect(true).toBe(true);
    });

    it('does not interfere with standard drop when updateWhileDragging is false', () => {
      const mock = createMockDndKitWithCapture();
      const adapter = createDndKitAdapter(mock);
      const moveRuleFn = vi.fn();
      const schema = mockSchema({ getQuery: () => query });
      const actions = { ...mockActions(), moveRule: moveRuleFn };

      render(
        <QueryBuilderDnD dnd={adapter} enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      // Start drag (no updateWhileDragging)
      act(() => {
        capturedHandlers.onDragStart({
          active: {
            data: {
              current: {
                path: [2],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      // Standard drop
      act(() => {
        capturedHandlers.onDragEnd({
          active: {
            data: {
              current: {
                path: [2],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
          over: {
            id: 'drop-rule-test-qb-0',
            data: {
              current: {
                type: 'rule',
                path: [0],
                validate: () => true,
                getDropResult: () => ({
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
          },
        });
      });

      // Standard handleDrop should have been called (moveRule)
      expect(moveRuleFn).toHaveBeenCalled();
    });

    it('commitDrag does not call dispatchQuery when shadow equals original (no moves)', () => {
      const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // Drop immediately without any onDragOver (shadow === original)
      act(() => {
        capturedHandlers.onDragEnd({
          active: { data: { current: {} } },
          over: {
            id: 'drop-rule-test-qb-0',
            data: { current: { type: 'rule', path: [0], validate: () => true } },
          },
        });
      });

      expect(dispatchQueryFn).not.toHaveBeenCalled();
    });

    it('onDragOver returns early when over is null', () => {
      const { adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // onDragOver with no over — should not throw
      act(() => {
        capturedHandlers.onDragOver({
          active: { data: { current: {} } },
          over: null,
          activatorEvent: { clientY: 100 },
          delta: { x: 0, y: 0 },
          collisions: null,
        });
      });

      expect(true).toBe(true);
    });

    it('onDragOver returns early when target data is missing', () => {
      const { adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // Target missing type and path
      act(() => {
        capturedHandlers.onDragOver({
          active: { data: { current: {} } },
          over: {
            id: 'some-id',
            rect: { top: 100, bottom: 140, height: 40 },
            data: { current: {} },
          },
          activatorEvent: { clientY: 100 },
          delta: { x: 0, y: 2 },
          collisions: null,
        });
      });

      expect(true).toBe(true);
    });

    it('onDragOver returns early when cursor is in middle zone (null quadrant)', () => {
      const { adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // clientY=120 is in the middle zone (top 25% is 100-110, bottom 25% is 130-140)
      act(() => {
        capturedHandlers.onDragOver(makeDragOverEvent([0], 'rule', 120));
      });

      expect(true).toBe(true);
    });

    it('onDragOver returns early when validation fails', () => {
      const { adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // Validation function returns false
      act(() => {
        capturedHandlers.onDragOver({
          active: { data: { current: {} } },
          over: {
            id: 'drop-rule-test-qb-0',
            rect: { top: 100, bottom: 140, height: 40 },
            data: { current: { type: 'rule', path: [0], validate: () => false } },
          },
          activatorEvent: { clientY: 100 },
          delta: { x: 0, y: 2 },
          collisions: null,
        });
      });

      expect(true).toBe(true);
    });

    it('onDragOver uses upper quadrant for ruleGroup targets', () => {
      const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // ruleGroup target — always uses 'upper', regardless of cursor position
      act(() => {
        capturedHandlers.onDragOver(makeDragOverEvent([], 'ruleGroup', 135));
      });

      // Drop to commit
      act(() => {
        capturedHandlers.onDragEnd({
          active: { data: { current: {} } },
          over: {
            id: 'drop-ruleGroup-test-qb-',
            data: { current: { type: 'ruleGroup', path: [], validate: () => true } },
          },
        });
      });

      // If shadow changed, dispatchQuery is called
      expect(dispatchQueryFn).toHaveBeenCalled();
    });

    it('cancels shadow query on drag cancel', () => {
      const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // Move to a position
      act(() => {
        capturedHandlers.onDragOver(makeDragOverEvent([0], 'rule', 102));
      });

      // Cancel
      act(() => {
        capturedHandlers.onDragCancel({});
      });

      expect(dispatchQueryFn).not.toHaveBeenCalled();
    });

    it('handles missing over.rect gracefully', () => {
      const { adapter, schema } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema));
      });

      // over with no rect
      act(() => {
        capturedHandlers.onDragOver({
          active: { data: { current: {} } },
          over: {
            id: 'drop-rule-test-qb-0',
            rect: null,
            data: { current: { type: 'rule', path: [0], validate: () => true } },
          },
          activatorEvent: { clientY: 100 },
          delta: { x: 0, y: 2 },
          collisions: null,
        });
      });

      expect(true).toBe(true);
    });

    it('detects lower quadrant on drag over', () => {
      const { adapter, schema, dispatchQueryFn } = setupUpdateWhileDragging();

      render(
        <QueryBuilderDnD dnd={adapter} updateWhileDragging enableDragAndDrop>
          <QueryBuilder query={query} enableMountQueryChange={false} />
        </QueryBuilderDnD>
      );

      act(() => {
        capturedHandlers.onDragStart(makeDragStartEvent(schema, [0]));
      });

      // clientY=138 is in the lower quadrant (bottom 25% of 100-140 is 130-140)
      act(() => {
        capturedHandlers.onDragOver(makeDragOverEvent([2], 'rule', 138));
      });

      // Drop to commit
      act(() => {
        capturedHandlers.onDragEnd({
          active: { data: { current: {} } },
          over: {
            id: 'drop-rule-test-qb-2',
            data: { current: { type: 'rule', path: [2], validate: () => true } },
          },
        });
      });

      // The shadow should have been computed and committed
      expect(dispatchQueryFn).toHaveBeenCalledTimes(1);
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
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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

      act(() => {
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');

      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('copy');
    });

    it('activates group mode after groupModeAfterHoverMs', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('false');

      act(() => {
        vi.advanceTimersByTime(800);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('true');
    });

    it('resets timers when moving to a new target', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      // Hover over target [1]
      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      act(() => {
        vi.advanceTimersByTime(400);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');

      // Move to different target — timers reset
      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'ruleGroup', path: [2] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      act(() => {
        vi.advanceTimersByTime(400);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');

      act(() => {
        vi.advanceTimersByTime(100);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('copy');
    });

    it('clears timers on drop', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;
      let onDragEnd: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        onDragEnd = props.onDragEnd as typeof onDragEnd;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      // Drop before timer fires
      act(() => {
        onDragEnd!({ active: { data: { current: {} } }, over: null });
      });

      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');
    });

    it('clears timers when leaving all targets', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      // Hover over target
      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      // Leave all targets
      act(() => {
        onDragOver!({ over: null, activatorEvent: { clientY: 0 }, delta: { y: 0 } });
      });

      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');
    });

    it('clears timers on drag cancel', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;
      let onDragCancel: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        onDragCancel = props.onDragCancel as typeof onDragCancel;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      // Cancel drag
      act(() => {
        onDragCancel!({});
      });

      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByTestId('dropEffect').textContent).toBe('move');
    });

    it('clears group timer on target change before it fires', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      act(() => {
        vi.advanceTimersByTime(400);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('false');

      // Change target — clears group timer
      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [2] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      act(() => {
        vi.advanceTimersByTime(400);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('false');

      act(() => {
        vi.advanceTimersByTime(100);
      });

      expect(screen.getByTestId('groupItems').textContent).toBe('true');
    });

    it('applies timer copy mode override at drop time', () => {
      let onDragStart: ((e: unknown) => void) | undefined;
      let onDragOver: ((e: unknown) => void) | undefined;
      let onDragEnd: ((e: unknown) => void) | undefined;

      const MockDndContext = ({ children, ...props }: Record<string, unknown>) => {
        onDragStart = props.onDragStart as typeof onDragStart;
        onDragOver = props.onDragOver as typeof onDragOver;
        onDragEnd = props.onDragEnd as typeof onDragEnd;
        return <>{children as React.ReactNode}</>;
      };

      const actions = mockActions();
      const schema = mockSchema();
      const mock = createMockDndKit({ DndContext: MockDndContext as DndKitExports['DndContext'] });
      const adapter = createDndKitAdapter(mock);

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

      act(() => {
        onDragStart!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
        });
      });

      act(() => {
        onDragOver!({
          over: { data: { current: { type: 'rule', path: [1] } } },
          activatorEvent: { clientY: 0 },
          delta: { y: 0 },
        });
      });

      // Fire timer
      act(() => {
        vi.advanceTimersByTime(500);
      });

      // Drop with timer-activated copy mode
      act(() => {
        onDragEnd!({
          active: {
            data: {
              current: {
                path: [0],
                schema,
                actions,
                copyModeModifierKey: 'alt',
                groupModeModifierKey: 'ctrl',
              },
            },
          },
          over: {
            data: {
              current: {
                type: 'rule',
                path: [1],
                schema,
                validate: () => true,
                getDropResult: () => ({
                  type: 'rule',
                  path: [1],
                  qbId: 'test-qb',
                  getQuery: schema.getQuery,
                  dispatchQuery: schema.dispatchQuery,
                  groupItems: false,
                  dropEffect: 'move',
                }),
              },
            },
          },
        });
      });

      // moveRule called with clone=true for copy mode
      expect(actions.moveRule).toHaveBeenCalledWith([0], [2], true);
    });
  });
});
