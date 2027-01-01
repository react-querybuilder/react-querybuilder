import * as React from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { DndDropTargetType, DraggedItem, DropEffect, Path, Schema } from 'react-querybuilder';
import { pathsAreEqual } from 'react-querybuilder';
import type {
  AdapterUseInlineCombinatorDnDResult,
  AdapterUseRuleDnDResult,
  AdapterUseRuleGroupDnDResult,
  DndAdapter,
  DndAdapterInlineCombinatorDnDParams,
  DndAdapterProviderProps,
  DndAdapterRuleDnDParams,
  DndAdapterRuleGroupDnDParams,
} from '../adapter';
import {
  buildDropResult,
  canDropOnInlineCombinator,
  canDropOnRule,
  canDropOnRuleGroup,
  getInsertionAnchor,
  getDragItem,
  getHoverTargetId,
  getTargetId,
  handleDrop,
  isDropVetoed,
  isPreviewTarget,
  resolveTargetPath,
} from '../dndLogic';
import type { DragPreviewContextValue } from '../DragPreviewContext';
import { DragPreviewContext } from '../DragPreviewContext';
import { isHotkeyPressed } from '../isHotkeyPressed';
import { computeShadowQuery } from '../shadowQuery';
import type { DragPreviewState } from '../types';
import type { DndKitExports } from '../vendored';

// Inline `import(...)` type instead of a top-level `import type`: the latter leaves a side-effect
// `import "@dnd-kit/core"` in the emitted declarations even when every binding is elided, which
// breaks consumers who don't install this optional peer dependency.
/** Internal: the real `@dnd-kit/core` exports, for body-level type checking only. */
// oxlint-disable-next-line typescript/consistent-type-imports -- see comment above
type DndKitRealExports = Pick<typeof import('@dnd-kit/core'), keyof DndKitExports>;

// #region Internal context

interface DndKitDragState {
  activeDragItem: DraggedItem | null;
  timerCopyMode: boolean;
  timerGroupMode: boolean;
}

const defaultDragState: DndKitDragState = {
  activeDragItem: null,
  timerCopyMode: false,
  timerGroupMode: false,
};
const DragStateContext = createContext(defaultDragState);

// #endregion

// #region Helpers

const getDragId = (type: DndDropTargetType, path: number[], qbId: string): string =>
  `drag-${type}-${qbId}-${path.join('_')}`;

const getDropId = (
  type: DndDropTargetType | 'inlineCombinator',
  path: number[],
  qbId: string
): string => `drop-${type}-${qbId}-${path.join('_')}`;

// The event delta includes layout shifts when the dragged item is reordered. Keep the
// pointer in the same viewport space as `over.rect`.
const createCollisionDetection = (
  kit: DndKitExports
): DndKitRealExports['rectIntersection'] | undefined => {
  if (!kit.rectIntersection) return undefined;
  const { pointerWithin, rectIntersection } = kit as unknown as DndKitRealExports;
  return args => {
    if (!args.pointerCoordinates) return rectIntersection(args);
    // A dragged rectangle can cover a group's thin bottom edge even while
    // the pointer is over its last rule. Only select the edge on a direct hit.
    let { droppableContainers } = args;
    if (pointerWithin) {
      const edges = pointerWithin({
        ...args,
        droppableContainers: droppableContainers.filter(c => c.data.current?.afterGroup),
      });
      if (edges.length) return edges;
      droppableContainers = droppableContainers.filter(c => !c.data.current?.afterGroup);
    }
    const collisions = rectIntersection({ ...args, droppableContainers });
    const rqbPointerY = args.pointerCoordinates.y;
    return collisions.map(({ id, data }) => ({ id, data: { ...data, rqbPointerY } }));
  };
};

// `event.over` is captured when the target ID changes, but the preview can move the target or
// render a different item with the same ID. Returns `null` if `over` is not the current target.
// oxlint-disable-next-line typescript/no-explicit-any
const refreshOver = (event: any) => {
  const { over, collisions } = event;
  const collision = collisions?.[0];
  if (!collision || collision.id !== over?.id) return null;
  const { rect, data } = collision.data.droppableContainer;
  return { ...event, over: { ...over, rect: rect.current, data } };
};

// #endregion

/**
 * Creates a {@link DndAdapter} backed by `@dnd-kit/core`.
 *
 * The adapter uses `setActivatorNodeRef` for drag handles, so sensor listeners
 * are automatically attached to the correct element without imperative DOM
 * manipulation.
 *
 * @example
 * ```tsx
 * import { QueryBuilderDnD } from '@react-querybuilder/dnd';
 * import { createDndKitAdapter } from '@react-querybuilder/dnd/dnd-kit';
 * import * as DndKit from '@dnd-kit/core';
 *
 * const adapter = createDndKitAdapter(DndKit);
 *
 * <QueryBuilderDnD dnd={adapter}>
 *   <QueryBuilder />
 * </QueryBuilderDnD>
 * ```
 *
 * @group DnD
 */
export const createDndKitAdapter = (dndKitExports: DndKitExports): DndAdapter => {
  const {
    DndContext,
    useDraggable,
    useDroppable,
    PointerSensor,
    KeyboardSensor,
    useSensor,
    useSensors,
  } = dndKitExports as unknown as DndKitRealExports;
  const collisionDetection = createCollisionDetection(dndKitExports);

  // #region DndProvider

  const DndProvider = ({
    children,
    updateWhileDragging,
    onDragMove,
    copyModeAfterHoverMs,
    groupModeAfterHoverMs,
  }: DndAdapterProviderProps): React.JSX.Element => {
    const [activeDragItem, setActiveDragItem] = useState<DraggedItem | null>(null);
    const activeDragItemRef = useRef<DraggedItem | null>(null);
    // oxlint-disable-next-line typescript/no-explicit-any
    const dragSchemaRef = useRef<Schema<any, any> | null>(null);
    const modifierKeysRef = useRef<{ copy: string; group: string } | null>(null);

    // --- Hover timer state ---
    const [timerCopyMode, setTimerCopyMode] = useState(false);
    const [timerGroupMode, setTimerGroupMode] = useState(false);
    const timerCopyModeRef = useRef(false);
    const timerGroupModeRef = useRef(false);
    const copyTimerIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const groupTimerIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastHoverTargetIdRef = useRef<string | null>(null);

    const clearHoverTimers = useCallback(() => {
      if (copyTimerIdRef.current !== null) {
        clearTimeout(copyTimerIdRef.current);
        copyTimerIdRef.current = null;
      }
      if (groupTimerIdRef.current !== null) {
        clearTimeout(groupTimerIdRef.current);
        groupTimerIdRef.current = null;
      }
      timerCopyModeRef.current = false;
      timerGroupModeRef.current = false;
      setTimerCopyMode(false);
      setTimerGroupMode(false);
      lastHoverTargetIdRef.current = null;
    }, []);

    const startHoverTimers = useCallback(
      (targetId: string) => {
        if (lastHoverTargetIdRef.current === targetId) return;

        clearHoverTimers();
        lastHoverTargetIdRef.current = targetId;

        if (copyModeAfterHoverMs && copyModeAfterHoverMs > 0) {
          copyTimerIdRef.current = setTimeout(() => {
            timerCopyModeRef.current = true;
            setTimerCopyMode(true);
            copyTimerIdRef.current = null;
          }, copyModeAfterHoverMs);
        }
        if (groupModeAfterHoverMs && groupModeAfterHoverMs > 0) {
          groupTimerIdRef.current = setTimeout(() => {
            timerGroupModeRef.current = true;
            setTimerGroupMode(true);
            groupTimerIdRef.current = null;
          }, groupModeAfterHoverMs);
        }
      },
      [clearHoverTimers, copyModeAfterHoverMs, groupModeAfterHoverMs]
    );

    // --- Update-while-dragging state ---
    const [dragPreviewState, setDragPreviewState] = useState<DragPreviewState | null>(null);
    const dragPreviewStateRef = useRef<DragPreviewState | null>(null);
    const onDragMoveRef = useRef(onDragMove);
    useEffect(() => {
      onDragMoveRef.current = onDragMove;
    });
    const lastTargetRef = useRef<{
      id: string;
      /** Path in the original query */
      targetPath: Path;
      targetType: DndDropTargetType;
      quadrant: 'upper' | 'lower';
      dropEffect: DropEffect;
      groupItems: boolean;
      timerCopy: boolean;
      timerGroup: boolean;
      /** Disabled rules can't be grouped, but items can be inserted next to them */
      canGroup: boolean;
    } | null>(null);

    const updatePreviewPosition = useCallback(
      (
        renderedPath: Path,
        targetType: DndDropTargetType,
        quadrant: 'upper' | 'lower',
        disabled?: boolean
      ) => {
        const currentPreview = dragPreviewStateRef.current;
        // v8 ignore next
        if (!currentPreview || !updateWhileDragging) return;

        const { originalQuery, shadowQuery } = currentPreview;
        const targetPath = resolveTargetPath(originalQuery, shadowQuery, renderedPath, targetType);
        // v8 ignore next -- validators reject preview-only targets first
        if (!targetPath) return;

        const modifierKeys = modifierKeysRef.current!;
        const timerCopy = timerCopyModeRef.current;
        const timerGroup = timerGroupModeRef.current;
        const dropEffect = timerCopy || isHotkeyPressed(modifierKeys.copy) ? 'copy' : 'move';
        const canGroup = !disabled;
        const groupItems = canGroup && (timerGroup || isHotkeyPressed(modifierKeys.group));
        const id = getTargetId(currentPreview.qbId, targetType, targetPath);

        const last = lastTargetRef.current;
        const sameMode = last?.dropEffect === dropEffect && last.groupItems === groupItems;
        // The preview can end up under a stationary pointer. Don't drop onto it.
        if (
          sameMode &&
          last.targetType === 'inlineCombinator' &&
          pathsAreEqual(currentPreview.previewPath, renderedPath)
        )
          return;
        if (sameMode && last.id === id && last.quadrant === quadrant) {
          return;
        }
        lastTargetRef.current = {
          id,
          targetPath,
          targetType,
          quadrant,
          dropEffect,
          groupItems,
          timerCopy,
          timerGroup,
          canGroup,
        };

        const result = computeShadowQuery({
          originalQuery,
          renderedQuery: shadowQuery,
          draggedItem: activeDragItemRef.current!,
          draggedPath: currentPreview.draggedPath,
          targetPath: renderedPath,
          targetType,
          quadrant,
          dropEffect,
          groupItems,
        });

        if (result) {
          const newState: DragPreviewState = {
            ...currentPreview,
            shadowQuery: result.shadowQuery,
            previewPath: result.previewPath,
            dropEffect,
            groupItems,
          };
          dragPreviewStateRef.current = newState;
          setDragPreviewState(newState);

          onDragMoveRef.current?.({
            draggedItem: activeDragItemRef.current!,
            shadowQuery: result.shadowQuery,
            originalQuery,
            previewPath: result.previewPath,
          });
        }
      },
      [updateWhileDragging]
    );

    // The mode can change after the last hover. A hover timer only counts for the target
    // that started it.
    const reconcileMode = useCallback((): boolean => {
      const preview = dragPreviewStateRef.current;
      const last = lastTargetRef.current;
      if (!preview || !last) return false;

      const modifierKeys = modifierKeysRef.current!;
      const onLast = lastHoverTargetIdRef.current === last.id;
      const timerCopy = last.timerCopy || (onLast && timerCopyModeRef.current);
      const timerGroup = last.timerGroup || (onLast && timerGroupModeRef.current);
      const dropEffect = timerCopy || isHotkeyPressed(modifierKeys.copy) ? 'copy' : 'move';
      const groupItems = last.canGroup && (timerGroup || isHotkeyPressed(modifierKeys.group));
      if (dropEffect === last.dropEffect && groupItems === last.groupItems) return false;

      const { originalQuery, draggedPath } = preview;
      const { targetPath, targetType, quadrant } = last;
      const result = computeShadowQuery({
        originalQuery,
        draggedItem: activeDragItemRef.current!,
        draggedPath,
        targetPath,
        targetType,
        quadrant,
        dropEffect,
        groupItems,
      }) ?? { shadowQuery: originalQuery, previewPath: draggedPath };

      lastTargetRef.current = { ...last, dropEffect, groupItems, timerCopy, timerGroup };
      dragPreviewStateRef.current = { ...preview, ...result, dropEffect, groupItems };
      return true;
    }, []);

    const updatePreviewMode = useCallback(() => {
      if (!reconcileMode()) return;
      const { shadowQuery, originalQuery, previewPath } = dragPreviewStateRef.current!;
      setDragPreviewState(dragPreviewStateRef.current);
      onDragMoveRef.current?.({
        draggedItem: activeDragItemRef.current!,
        shadowQuery,
        originalQuery,
        previewPath,
      });
    }, [reconcileMode]);

    // dnd-kit events only fire on movement, so watch for mode changes under a
    // stationary pointer.
    useEffect(() => {
      if (!updateWhileDragging || !activeDragItem) return undefined;

      document.addEventListener('keydown', updatePreviewMode);
      document.addEventListener('keyup', updatePreviewMode);
      window.addEventListener('blur', updatePreviewMode);
      return () => {
        document.removeEventListener('keydown', updatePreviewMode);
        document.removeEventListener('keyup', updatePreviewMode);
        window.removeEventListener('blur', updatePreviewMode);
      };
    }, [updateWhileDragging, activeDragItem, updatePreviewMode]);

    useEffect(() => {
      if (timerCopyMode || timerGroupMode) updatePreviewMode();
    }, [timerCopyMode, timerGroupMode, updatePreviewMode]);

    const commitDrag = useCallback(() => {
      reconcileMode();
      const preview = dragPreviewStateRef.current;
      // v8 ignore next
      if (!preview) return;

      const { originalQuery, shadowQuery } = preview;
      const schema = dragSchemaRef.current;
      if (schema && shadowQuery !== originalQuery) {
        schema.dispatchQuery(shadowQuery);
      }

      dragSchemaRef.current = null;
      modifierKeysRef.current = null;
      dragPreviewStateRef.current = null;
      lastTargetRef.current = null;
      setDragPreviewState(null);
    }, [reconcileMode]);

    const cancelDrag = useCallback(() => {
      dragSchemaRef.current = null;
      modifierKeysRef.current = null;
      dragPreviewStateRef.current = null;
      lastTargetRef.current = null;
      setDragPreviewState(null);
    }, []);

    const sensors = useSensors(
      useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
      useSensor(KeyboardSensor)
    );

    const handleDragStart = useCallback(
      // oxlint-disable-next-line typescript/no-explicit-any
      (event: any) => {
        const data = event.active?.data?.current;
        if (data?.path && data?.schema) {
          const item = getDragItem(data.path, data.schema);
          activeDragItemRef.current = item;
          setActiveDragItem(item);

          if (updateWhileDragging) {
            dragSchemaRef.current = data.schema;
            modifierKeysRef.current = {
              copy: data.copyModeModifierKey,
              group: data.groupModeModifierKey,
            };
            const originalQuery = data.schema.getQuery();
            const initialState: DragPreviewState = {
              shadowQuery: originalQuery,
              originalQuery,
              draggedPath: data.path as Path,
              previewPath: data.path as Path,
              dropEffect: 'move',
              groupItems: false,
              qbId: data.schema.qbId,
            };
            dragPreviewStateRef.current = initialState;
            setDragPreviewState(initialState);
          }
        }
      },
      [updateWhileDragging]
    );

    // Handle continuous drag movement for updateWhileDragging
    const handleDragOver = useCallback(
      // oxlint-disable-next-line typescript/no-explicit-any
      (event: any) => {
        const { over } = event;

        // Manage hover timers for copy/group mode
        if (over) {
          const targetData = over.data?.current;
          const targetType = targetData?.type as DndDropTargetType | undefined;
          const targetPath = targetData?.path as Path | undefined;
          if (targetType && targetPath) {
            const targetId = getHoverTargetId(
              dragPreviewStateRef.current,
              targetData.schema?.qbId,
              targetType,
              targetPath
            );
            if (targetId) startHoverTimers(targetId);
          }
        } else {
          clearHoverTimers();
        }

        // v8 ignore next
        if (!updateWhileDragging || !dragPreviewStateRef.current) return;

        if (
          !over ||
          !isPreviewTarget(dragPreviewStateRef.current, over.data?.current?.schema?.qbId)
        )
          return;

        const { activatorEvent, delta } = event;
        const targetData = over.data?.current;
        const targetType = targetData?.type as DndDropTargetType | undefined;
        const targetPath = targetData?.path as Path | undefined;

        if (!targetType || !targetPath) return;

        // Only rules have distinct insertion points above and below the target.
        let quadrant: 'upper' | 'lower' | null;
        if (targetType !== 'rule') {
          quadrant = 'upper';
        } else {
          // over.rect is the droppable container's bounding rect from dnd-kit
          const rect = over.rect;
          if (rect) {
            // Keyboard sensors and adapters without pointer collision data
            // still use the activator and delta.
            // v8 ignore next -- activatorEvent and delta always provided by dnd-kit
            const initialY = (activatorEvent as PointerEvent | undefined)?.clientY ?? 0;
            const pointerY: number | undefined = event.collisions?.[0]?.data?.rqbPointerY;
            // v8 ignore next -- delta is present on dnd-kit events
            const offsetY = delta?.y ?? 0;
            const clientY = pointerY ?? initialY + offsetY;
            // v8 ignore next -- rect always has height from dnd-kit
            const height = rect.height ?? rect.bottom - rect.top;
            const quarterHeight = height / 4;
            // v8 ignore next -- rect always has top from dnd-kit
            const top = rect.top ?? rect.offsetTop ?? 0;
            const bottom = top + height;
            if (clientY < top + quarterHeight) {
              quadrant = 'upper';
            } else if (clientY > bottom - quarterHeight) {
              quadrant = 'lower';
            } else {
              quadrant = null;
            }
          } else {
            quadrant = null;
          }
        }

        if (!quadrant) return;

        const dragItem = activeDragItemRef.current;
        // v8 ignore next
        if (!dragItem) return;

        const validate = targetData?.validate as ((item: DraggedItem) => boolean) | undefined;
        if (validate && !validate(dragItem)) return;

        updatePreviewPosition(targetPath, targetType, quadrant, targetData?.disabled);
      },
      [updateWhileDragging, updatePreviewPosition, startHoverTimers, clearHoverTimers]
    );

    // `onDragOver` only fires when the target ID changes, not when the pointer moves within
    // the target or when the preview renders a different item at the same path.
    const handleDragMove = useCallback(
      // oxlint-disable-next-line typescript/no-explicit-any
      (event: any) => {
        const currentEvent = refreshOver(event);
        if (currentEvent) handleDragOver(currentEvent);
      },
      [handleDragOver]
    );

    const handleDragEnd = useCallback(
      // oxlint-disable-next-line typescript/no-explicit-any
      (event: any) => {
        const dragItem = activeDragItemRef.current;
        const { over, active } = refreshOver(event) ?? event;

        if (updateWhileDragging && dragPreviewStateRef.current) {
          if (
            over &&
            isPreviewTarget(dragPreviewStateRef.current, over.data?.current?.schema?.qbId) &&
            !over.data?.current?.isVetoed?.(dragItem)
          ) {
            commitDrag();
          } else {
            cancelDrag();
          }
        } else if (over && dragItem) {
          const sourceData = active?.data?.current;
          const targetData = over?.data?.current;

          if (sourceData && targetData?.validate?.(dragItem)) {
            const dropResult = targetData.getDropResult();
            handleDrop({
              item: dragItem,
              dropResult,
              schema: sourceData.schema,
              actions: sourceData.actions,
              copyModeModifierKey: sourceData.copyModeModifierKey,
              groupModeModifierKey: sourceData.groupModeModifierKey,
              copyModeOverride: timerCopyModeRef.current,
              groupModeOverride: timerGroupModeRef.current,
              onRuleDrop: sourceData.onRuleDrop,
            });
          }
        }

        clearHoverTimers();
        activeDragItemRef.current = null;
        setActiveDragItem(null);
      },
      [updateWhileDragging, commitDrag, cancelDrag, clearHoverTimers]
    );

    const handleDragCancel = useCallback(() => {
      clearHoverTimers();
      if (updateWhileDragging && dragPreviewStateRef.current) {
        cancelDrag();
      }
      activeDragItemRef.current = null;
      setActiveDragItem(null);
    }, [updateWhileDragging, cancelDrag, clearHoverTimers]);

    const dragStateValue = useMemo<DndKitDragState>(
      () => ({ activeDragItem, timerCopyMode, timerGroupMode }),
      [activeDragItem, timerCopyMode, timerGroupMode]
    );

    const dragPreviewContextValue = useMemo<DragPreviewContextValue>(
      () => ({
        dragPreviewState,
        updatePreviewPosition,
        commitDrag,
        cancelDrag,
      }),
      [dragPreviewState, updatePreviewPosition, commitDrag, cancelDrag]
    );

    return (
      <DndContext
        collisionDetection={collisionDetection}
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
        onDragCancel={handleDragCancel}>
        <DragStateContext.Provider value={dragStateValue}>
          <DragPreviewContext.Provider value={dragPreviewContextValue}>
            {children}
          </DragPreviewContext.Provider>
        </DragStateContext.Provider>
      </DndContext>
    );
  };

  // #endregion

  // #region useRuleDnD

  const useRuleDnD = (params: DndAdapterRuleDnDParams): AdapterUseRuleDnDResult => {
    const { dragPreviewState } = useContext(DragPreviewContext);
    const { activeDragItem, timerCopyMode, timerGroupMode } = useContext(DragStateContext);
    const containerNodeRef = useRef<HTMLDivElement>(null);

    const dragId = getDragId('rule', params.path, params.schema.qbId);
    const dropId = getDropId('rule', params.path, params.schema.qbId);

    const {
      setNodeRef: setDragNodeRef,
      setActivatorNodeRef,
      isDragging,
      listeners,
      attributes,
    } = useDraggable({
      id: dragId,
      disabled: params.disabled,
      data: {
        path: params.path,
        schema: params.schema,
        actions: params.actions,
        copyModeModifierKey: params.copyModeModifierKey,
        groupModeModifierKey: params.groupModeModifierKey,
        onRuleDrop: params.onRuleDrop,
      },
    });

    const { setNodeRef: setDropNodeRef, isOver: rawIsOver } = useDroppable({
      id: dropId,
      data: {
        type: 'rule' as DndDropTargetType,
        path: params.path,
        schema: params.schema,
        disabled: params.disabled,
        validate: (dragging: DraggedItem) =>
          canDropOnRule({
            dragging,
            dragPreviewState,
            path: params.path,
            schema: params.schema,
            canDrop: params.canDrop,
            groupModeModifierKey: params.groupModeModifierKey,
            disabled: params.disabled,
            rule: params.rule,
          }),
        isVetoed: (dragging: DraggedItem) =>
          isDropVetoed({
            dragging,
            type: 'rule',
            path: params.path,
            dragPreviewState,
            schema: params.schema,
            canDrop: params.canDrop,
            hoveringItem: params.rule,
          }),
        getDropResult: () =>
          buildDropResult({
            type: 'rule',
            path: params.path,
            schema: params.schema,
            copyModeModifierKey: params.copyModeModifierKey,
            groupModeModifierKey: params.groupModeModifierKey,
          }),
      },
    });

    // Compute validated isOver + dropNotAllowed
    const canDropHere =
      rawIsOver &&
      !!activeDragItem &&
      canDropOnRule({
        dragging: activeDragItem,
        dragPreviewState,
        path: params.path,
        schema: params.schema,
        canDrop: params.canDrop,
        groupModeModifierKey: params.groupModeModifierKey,
        disabled: params.disabled,
        rule: params.rule,
      });
    const isOver = rawIsOver && canDropHere;
    const dropNotAllowed = rawIsOver && !canDropHere;

    // Combined container ref: both draggable and droppable
    const dndRef: React.RefCallback<HTMLDivElement> = useCallback(
      (node: HTMLDivElement | null) => {
        containerNodeRef.current = node;
        setDragNodeRef(node);
        setDropNodeRef(node);
      },
      [setDragNodeRef, setDropNodeRef]
    );

    // Drag handle ref: activator node
    const dragRef: React.RefCallback<HTMLSpanElement> = useCallback(
      (node: HTMLSpanElement | null) => {
        setActivatorNodeRef(node);
      },
      [setActivatorNodeRef]
    );

    // ARIA attributes and sensor listeners (e.g. onPointerDown) for the drag
    // handle, spread as JSX props by the consuming component. `listeners` is
    // `undefined` when dragging is disabled, so a disabled handle still gets
    // its ARIA attributes (incl. `aria-disabled`) but no activation listeners.
    const dragHandleAttributes = useMemo(
      () => ({ ...attributes, ...listeners }),
      [attributes, listeners]
    );

    return {
      isDragging,
      dragMonitorId: dragId,
      isOver,
      dropMonitorId: dropId,
      dndRef,
      dragRef,
      dragHandleAttributes,
      dropEffect: timerCopyMode || isHotkeyPressed(params.copyModeModifierKey) ? 'copy' : 'move',
      groupItems: timerGroupMode || isHotkeyPressed(params.groupModeModifierKey),
      dropNotAllowed,
    };
  };

  // #endregion

  // #region useRuleGroupDnD

  const useRuleGroupDnD = (params: DndAdapterRuleGroupDnDParams): AdapterUseRuleGroupDnDResult => {
    const { dragPreviewState } = useContext(DragPreviewContext);
    const { activeDragItem, timerCopyMode, timerGroupMode } = useContext(DragStateContext);

    const dragId = getDragId('ruleGroup', params.path, params.schema.qbId);
    const dropId = getDropId('ruleGroup', params.path, params.schema.qbId);

    const isDragDisabled = params.disabled || params.path.length === 0;

    const {
      setNodeRef: setDragNodeRef,
      setActivatorNodeRef,
      isDragging,
      listeners,
      attributes,
    } = useDraggable({
      id: dragId,
      disabled: isDragDisabled,
      data: {
        path: params.path,
        schema: params.schema,
        actions: params.actions,
        copyModeModifierKey: params.copyModeModifierKey,
        groupModeModifierKey: params.groupModeModifierKey,
        onRuleDrop: params.onRuleDrop,
      },
    });

    const { setNodeRef: setDropNodeRef, isOver: rawIsOver } = useDroppable({
      id: dropId,
      data: {
        type: 'ruleGroup' as DndDropTargetType,
        path: params.path,
        schema: params.schema,
        validate: (dragging: DraggedItem) =>
          canDropOnRuleGroup({
            dragging,
            dragPreviewState,
            path: params.path,
            schema: params.schema,
            canDrop: params.canDrop,
            disabled: params.disabled,
            ruleGroup: params.ruleGroup,
          }),
        isVetoed: (dragging: DraggedItem) =>
          isDropVetoed({
            dragging,
            type: 'ruleGroup',
            path: params.path,
            dragPreviewState,
            schema: params.schema,
            canDrop: params.canDrop,
            hoveringItem: params.ruleGroup,
          }),
        getDropResult: () =>
          buildDropResult({
            type: 'ruleGroup',
            path: params.path,
            schema: params.schema,
            copyModeModifierKey: params.copyModeModifierKey,
            groupModeModifierKey: params.groupModeModifierKey,
          }),
      },
    });

    // Compute validated isOver + dropNotAllowed
    const canDropHere =
      rawIsOver &&
      !!activeDragItem &&
      canDropOnRuleGroup({
        dragging: activeDragItem,
        dragPreviewState,
        path: params.path,
        schema: params.schema,
        canDrop: params.canDrop,
        disabled: params.disabled,
        ruleGroup: params.ruleGroup,
      });
    const isOver = rawIsOver && canDropHere;
    const dropNotAllowed = rawIsOver && !canDropHere;

    // Preview ref: draggable container (for visual measurement)
    const previewRef: React.RefCallback<HTMLDivElement> = useCallback(
      (node: HTMLDivElement | null) => {
        setDragNodeRef(node);
      },
      [setDragNodeRef]
    );

    // Drop ref: header element
    const dropRef: React.RefCallback<HTMLDivElement> = useCallback(
      (node: HTMLDivElement | null) => {
        setDropNodeRef(node);
      },
      [setDropNodeRef]
    );

    // Drag handle ref: activator node
    const dragRef: React.RefCallback<HTMLSpanElement> = useCallback(
      (node: HTMLSpanElement | null) => {
        setActivatorNodeRef(node);
      },
      [setActivatorNodeRef]
    );

    // ARIA attributes and sensor listeners for the drag handle, spread as JSX
    // props by the consuming component. Treated identically to rules: dnd-kit
    // returns `listeners: undefined` when `isDragDisabled`, so a disabled group
    // handle still gets its ARIA attributes (incl. `aria-disabled`) but no
    // activation listeners.
    const dragHandleAttributes = useMemo(
      () => ({ ...attributes, ...listeners }),
      [attributes, listeners]
    );

    return {
      isDragging,
      dragMonitorId: dragId,
      isOver,
      dropMonitorId: dropId,
      previewRef,
      dragRef,
      dropRef,
      dragHandleAttributes,
      dropEffect: timerCopyMode || isHotkeyPressed(params.copyModeModifierKey) ? 'copy' : 'move',
      groupItems: timerGroupMode || isHotkeyPressed(params.groupModeModifierKey),
      dropNotAllowed,
    };
  };

  // #endregion

  // #region useInlineCombinatorDnD

  const useInlineCombinatorDnD = (
    params: DndAdapterInlineCombinatorDnDParams
  ): AdapterUseInlineCombinatorDnDResult => {
    const { activeDragItem, timerCopyMode } = useContext(DragStateContext);
    const { dragPreviewState } = useContext(DragPreviewContext);

    const dropId = getDropId('inlineCombinator', params.path, params.schema.qbId);

    // The "hovering" item is the rule/group preceding this inline combinator.
    const hoveringItem = getInsertionAnchor(params);

    const validate = (dragging: DraggedItem) =>
      canDropOnInlineCombinator({
        dragging,
        dragPreviewState,
        path: params.path,
        schema: params.schema,
        canDrop: params.canDrop,
        groupModeModifierKey: params.groupModeModifierKey,
        hoveringItem,
      });

    const { setNodeRef: setDropNodeRef, isOver: rawIsOver } = useDroppable({
      id: dropId,
      data: {
        type: 'inlineCombinator' as DndDropTargetType,
        afterGroup: !!params.afterGroup,
        path: params.path,
        schema: params.schema,
        validate,
        isVetoed: (dragging: DraggedItem) =>
          isDropVetoed({
            dragging,
            type: 'inlineCombinator',
            path: params.path,
            dragPreviewState,
            schema: params.schema,
            canDrop: params.canDrop,
            hoveringItem,
          }),
        getDropResult: () =>
          buildDropResult({
            type: 'inlineCombinator',
            path: params.path,
            schema: params.schema,
            copyModeModifierKey: params.copyModeModifierKey,
            groupModeModifierKey: params.groupModeModifierKey,
          }),
      },
    });

    // Compute validated isOver + dropNotAllowed
    const canDropHere = rawIsOver && !!activeDragItem && validate(activeDragItem);
    const isOver = rawIsOver && canDropHere;
    const dropNotAllowed = rawIsOver && !canDropHere;

    const dropRef: React.RefCallback<HTMLDivElement> = useCallback(
      (node: HTMLDivElement | null) => {
        setDropNodeRef(node);
      },
      [setDropNodeRef]
    );

    return {
      dropRef,
      dropMonitorId: dropId,
      isOver,
      dropEffect: timerCopyMode || isHotkeyPressed(params.copyModeModifierKey) ? 'copy' : 'move',
      dropNotAllowed,
    };
  };

  // #endregion

  return {
    DndProvider,
    useRuleDnD,
    useRuleGroupDnD,
    useInlineCombinatorDnD,
  };
};
