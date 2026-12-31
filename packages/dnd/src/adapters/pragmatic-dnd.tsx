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
import { getQuadrant } from '../quadrantDetection';
import { computeShadowQuery } from '../shadowQuery';
import type { DragPreviewState, OnRuleDropCallback } from '../types';
import type { PragmaticDndExports } from '../vendored';

// Inline `import(...)` types instead of top-level `import type`s: the latter leave side-effect
// imports of `@atlaskit/pragmatic-drag-and-drop/*` in the emitted declarations even when every
// binding is elided, which breaks consumers who don't install this optional peer dependency.
/* oxlint-disable typescript/consistent-type-imports -- see comment above */
/** Internal: the real pragmatic-drag-and-drop exports, for body-level type checking only. */
type PragmaticRealExports = Pick<
  typeof import('@atlaskit/pragmatic-drag-and-drop/element/adapter'),
  'draggable' | 'dropTargetForElements' | 'monitorForElements'
> &
  Pick<typeof import('@atlaskit/pragmatic-drag-and-drop/combine'), 'combine'>;
/* oxlint-enable typescript/consistent-type-imports */

// #region Internal context

interface PragmaticDragState {
  /** Owning provider's identity token; tags drag data so global monitors ignore others' drags */
  providerId: object | null;
  activeDragItem: DraggedItem | null;
  timerCopyMode: boolean;
  timerGroupMode: boolean;
}

const defaultDragState: PragmaticDragState = {
  providerId: null,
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

// #endregion

/**
 * Creates a {@link DndAdapter} backed by `@atlaskit/pragmatic-drag-and-drop`.
 *
 * @example
 * ```tsx
 * import { QueryBuilderDnD } from '@react-querybuilder/dnd';
 * import { createPragmaticDndAdapter } from '@react-querybuilder/dnd/pragmatic-dnd';
 * import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
 * import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
 *
 * const adapter = createPragmaticDndAdapter({ draggable, dropTargetForElements, monitorForElements, combine });
 *
 * <QueryBuilderDnD dnd={adapter}>
 *   <QueryBuilder />
 * </QueryBuilderDnD>
 * ```
 *
 * @group DnD
 */
export const createPragmaticDndAdapter = (pdndExports: PragmaticDndExports): DndAdapter => {
  const { draggable, dropTargetForElements, monitorForElements, combine } =
    pdndExports as unknown as PragmaticRealExports;

  // #region DndProvider

  const DndProvider = ({
    children,
    updateWhileDragging,
    onDragMove,
    copyModeAfterHoverMs,
    groupModeAfterHoverMs,
  }: DndAdapterProviderProps): React.JSX.Element => {
    const [providerId] = useState(() => ({}));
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
        // If the target hasn't changed, don't restart timers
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
    // Track last target to avoid redundant recomputations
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

        // Skip if same target, quadrant, and mode
        const last = lastTargetRef.current;
        if (
          last &&
          last.id === id &&
          last.quadrant === quadrant &&
          last.dropEffect === dropEffect &&
          last.groupItems === groupItems
        ) {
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

    // The target may be the dragged item itself by now, which `onDrag` ignores, so watch for
    // mode changes separately.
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

      // Commit the shadow query as the real query via schema.dispatchQuery.
      // This fires onQueryChange once with the final result.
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

    useEffect(() => {
      const cleanup = monitorForElements({
        // Monitors are global, so only handle drags from this provider's builders
        canMonitor: ({ source }: { source: { data: Record<string, unknown> } }) =>
          source.data.__rqbProviderId === providerId,
        onDragStart({ source }: { source: { data: Record<string, unknown> } }) {
          const data = source.data;
          if (data.__rqbPath && data.__rqbSchema) {
            // oxlint-disable-next-line typescript/no-explicit-any
            const item = getDragItem(data.__rqbPath as number[], data.__rqbSchema as any);
            activeDragItemRef.current = item;
            setActiveDragItem(item);

            // Initialize shadow query state if updateWhileDragging is enabled
            if (updateWhileDragging) {
              // oxlint-disable-next-line typescript/no-explicit-any
              const schema = data.__rqbSchema as Schema<any, any>;
              dragSchemaRef.current = schema;
              modifierKeysRef.current = {
                copy: data.__rqbCopyModeModifierKey as string,
                group: data.__rqbGroupModeModifierKey as string,
              };
              const originalQuery = schema.getQuery();
              const initialState: DragPreviewState = {
                shadowQuery: originalQuery,
                originalQuery,
                draggedPath: data.__rqbPath as Path,
                previewPath: data.__rqbPath as Path,
                dropEffect: 'move',
                groupItems: false,
                qbId: schema.qbId,
              };
              dragPreviewStateRef.current = initialState;
              setDragPreviewState(initialState);
            }
          }
        },
        onDrag({
          location,
        }: {
          source: { data: Record<string, unknown> };
          location: {
            current: {
              dropTargets: { data: Record<string, unknown>; element: Element }[];
              input: { clientX: number; clientY: number };
            };
          };
        }) {
          const dropTargets = location.current.dropTargets;

          // Manage hover timers for copy/group mode
          if (dropTargets.length > 0) {
            const target = dropTargets[0];
            const targetType = target.data.__rqbType as DndDropTargetType | undefined;
            const targetPath = target.data.__rqbPath as Path | undefined;
            if (targetType && targetPath) {
              const targetId = getHoverTargetId(
                dragPreviewStateRef.current,
                target.data.__rqbQbId as string,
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
            dropTargets.length === 0 ||
            !isPreviewTarget(dragPreviewStateRef.current, dropTargets[0].data.__rqbQbId)
          )
            return;

          const target = dropTargets[0];
          const targetType = target.data.__rqbType as DndDropTargetType | undefined;
          const targetPath = target.data.__rqbPath as Path | undefined;

          if (!targetType || !targetPath) return;

          // Only rules have distinct insertion points above and below the target.
          const quadrant =
            targetType === 'rule'
              ? getQuadrant(target.element as HTMLElement, location.current.input.clientY)
              : ('upper' as const);

          // Cursor is in the middle zone — no update
          if (!quadrant) return;

          // Validate the drop is allowed
          const dragItem = activeDragItemRef.current;
          // v8 ignore next
          if (!dragItem) return;

          const validate = target.data.__rqbValidate as
            | ((item: DraggedItem) => boolean)
            | undefined;
          if (validate && !validate(dragItem)) return;

          updatePreviewPosition(
            targetPath,
            targetType,
            quadrant,
            target.data.__rqbDisabled as boolean | undefined
          );
        },
        onDrop({
          source,
          location,
        }: {
          source: { data: Record<string, unknown> };
          location: { current: { dropTargets: { data: Record<string, unknown> }[] } };
        }) {
          const dragItem = activeDragItemRef.current;
          const sourceData = source.data;
          const dropTargets = location.current.dropTargets;

          if (updateWhileDragging && dragPreviewStateRef.current) {
            const isVetoed = dropTargets[0]?.data.__rqbIsVetoed as
              | ((item: DraggedItem) => boolean)
              | undefined;
            if (
              dropTargets.length > 0 &&
              isPreviewTarget(dragPreviewStateRef.current, dropTargets[0].data.__rqbQbId) &&
              !isVetoed?.(dragItem!)
            ) {
              // Dropped on a valid target — commit the shadow query
              commitDrag();
            } else {
              // Released outside any valid target — cancel (revert to original)
              cancelDrag();
            }
          } else if (dragItem && dropTargets.length > 0) {
            // Standard drop behavior
            const targetData = dropTargets[0].data;
            const validate = targetData.__rqbValidate as
              | ((item: DraggedItem) => boolean)
              | undefined;

            if (validate?.(dragItem)) {
              const getDropResultFn = targetData.__rqbGetDropResult as (() => unknown) | undefined;
              const dropResult = getDropResultFn?.();
              handleDrop({
                item: dragItem,
                dropResult: dropResult as ReturnType<typeof buildDropResult> | null,
                // oxlint-disable-next-line typescript/no-explicit-any
                schema: sourceData.__rqbSchema as any,
                // oxlint-disable-next-line typescript/no-explicit-any
                actions: sourceData.__rqbActions as any,
                copyModeModifierKey: sourceData.__rqbCopyModeModifierKey as string,
                groupModeModifierKey: sourceData.__rqbGroupModeModifierKey as string,
                copyModeOverride: timerCopyModeRef.current,
                groupModeOverride: timerGroupModeRef.current,
                onRuleDrop: sourceData.__rqbOnRuleDrop as OnRuleDropCallback | undefined,
              });
            }
          }

          clearHoverTimers();
          activeDragItemRef.current = null;
          setActiveDragItem(null);
        },
      });

      return () => {
        cleanup();
        clearHoverTimers();
      };
    }, [
      updateWhileDragging,
      commitDrag,
      cancelDrag,
      updatePreviewPosition,
      startHoverTimers,
      clearHoverTimers,
      providerId,
    ]);

    const dragStateValue = useMemo<PragmaticDragState>(
      () => ({ providerId, activeDragItem, timerCopyMode, timerGroupMode }),
      [providerId, activeDragItem, timerCopyMode, timerGroupMode]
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
      <DragStateContext.Provider value={dragStateValue}>
        <DragPreviewContext.Provider value={dragPreviewContextValue}>
          {children}
        </DragPreviewContext.Provider>
      </DragStateContext.Provider>
    );
  };

  // #endregion

  // #region useRuleDnD

  const useRuleDnD = (params: DndAdapterRuleDnDParams): AdapterUseRuleDnDResult => {
    const { dragPreviewState } = useContext(DragPreviewContext);
    const { providerId, activeDragItem, timerCopyMode, timerGroupMode } =
      useContext(DragStateContext);
    const containerNodeRef = useRef<HTMLDivElement>(null);
    const handleNodeRef = useRef<HTMLSpanElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isOver, setIsOver] = useState(false);

    const dragId = getDragId('rule', params.path, params.schema.qbId);
    const dropId = getDropId('rule', params.path, params.schema.qbId);

    const paramsRef = useRef({ ...params, dragPreviewState });
    useEffect(() => {
      paramsRef.current = { ...params, dragPreviewState };
    });

    useEffect(() => {
      const container = containerNodeRef.current;
      const handle = handleNodeRef.current;
      if (!container || !handle) return undefined;

      return combine(
        draggable({
          element: container,
          dragHandle: handle,
          canDrag: () => !paramsRef.current.disabled,
          getInitialData: () => ({
            __rqbProviderId: providerId,
            __rqbPath: paramsRef.current.path,
            __rqbSchema: paramsRef.current.schema,
            __rqbActions: paramsRef.current.actions,
            __rqbCopyModeModifierKey: paramsRef.current.copyModeModifierKey,
            __rqbGroupModeModifierKey: paramsRef.current.groupModeModifierKey,
            __rqbOnRuleDrop: paramsRef.current.onRuleDrop,
          }),
          onDragStart: () => setIsDragging(true),
          onDrop: () => setIsDragging(false),
        }),
        dropTargetForElements({
          element: container,
          getData: () => ({
            __rqbType: 'rule',
            __rqbQbId: paramsRef.current.schema.qbId,
            __rqbPath: paramsRef.current.path,
            __rqbDisabled: paramsRef.current.disabled,
            __rqbValidate: (dragging: DraggedItem) => {
              const cp = paramsRef.current;
              return canDropOnRule({
                dragging,
                dragPreviewState: cp.dragPreviewState,
                path: cp.path,
                schema: cp.schema,
                canDrop: cp.canDrop,
                groupModeModifierKey: cp.groupModeModifierKey,
                disabled: cp.disabled,
                rule: cp.rule,
              });
            },
            __rqbIsVetoed: (dragging: DraggedItem) =>
              isDropVetoed({
                dragging,
                type: 'rule',
                path: paramsRef.current.path,
                dragPreviewState: paramsRef.current.dragPreviewState,
                schema: paramsRef.current.schema,
                canDrop: paramsRef.current.canDrop,
                hoveringItem: paramsRef.current.rule,
              }),
            __rqbGetDropResult: () => {
              const cp = paramsRef.current;
              return buildDropResult({
                type: 'rule',
                path: cp.path,
                schema: cp.schema,
                copyModeModifierKey: cp.copyModeModifierKey,
                groupModeModifierKey: cp.groupModeModifierKey,
              });
            },
          }),
          onDragEnter: () => setIsOver(true),
          onDragLeave: () => setIsOver(false),
          onDrop: () => setIsOver(false),
        })
      );
    }, [providerId]);

    const canDropHere =
      isOver &&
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
    const validatedIsOver = isOver && canDropHere;
    const dropNotAllowed = isOver && !canDropHere;

    const dndRef: React.RefCallback<HTMLDivElement> = useCallback((node: HTMLDivElement | null) => {
      containerNodeRef.current = node;
    }, []);

    const dragRef: React.RefCallback<HTMLSpanElement> = useCallback(
      (node: HTMLSpanElement | null) => {
        handleNodeRef.current = node;
      },
      []
    );

    return {
      isDragging,
      dragMonitorId: dragId,
      isOver: validatedIsOver,
      dropMonitorId: dropId,
      dndRef,
      dragRef,
      dropEffect: timerCopyMode || isHotkeyPressed(params.copyModeModifierKey) ? 'copy' : 'move',
      groupItems: timerGroupMode || isHotkeyPressed(params.groupModeModifierKey),
      dropNotAllowed,
    };
  };

  // #endregion

  // #region useRuleGroupDnD

  const useRuleGroupDnD = (params: DndAdapterRuleGroupDnDParams): AdapterUseRuleGroupDnDResult => {
    const { dragPreviewState } = useContext(DragPreviewContext);
    const { providerId, activeDragItem, timerCopyMode, timerGroupMode } =
      useContext(DragStateContext);
    const previewNodeRef = useRef<HTMLDivElement>(null);
    const handleNodeRef = useRef<HTMLSpanElement>(null);
    const dropNodeRef = useRef<HTMLDivElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isOver, setIsOver] = useState(false);

    const isDragDisabled = params.disabled || params.path.length === 0;

    const dragId = getDragId('ruleGroup', params.path, params.schema.qbId);
    const dropId = getDropId('ruleGroup', params.path, params.schema.qbId);

    const paramsRef = useRef({ ...params, dragPreviewState });
    useEffect(() => {
      paramsRef.current = { ...params, dragPreviewState };
    });

    // Register draggable on the preview element with handle
    useEffect(() => {
      const previewEl = previewNodeRef.current;
      const handleEl = handleNodeRef.current;
      if (!previewEl || !handleEl || isDragDisabled) return undefined;

      return draggable({
        element: previewEl,
        dragHandle: handleEl,
        canDrag: () => !paramsRef.current.disabled && paramsRef.current.path.length > 0,
        getInitialData: () => ({
          __rqbProviderId: providerId,
          __rqbPath: paramsRef.current.path,
          __rqbSchema: paramsRef.current.schema,
          __rqbActions: paramsRef.current.actions,
          __rqbCopyModeModifierKey: paramsRef.current.copyModeModifierKey,
          __rqbGroupModeModifierKey: paramsRef.current.groupModeModifierKey,
          __rqbOnRuleDrop: paramsRef.current.onRuleDrop,
        }),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      });
    }, [isDragDisabled, providerId]);

    // Register drop target on the drop element (header)
    useEffect(() => {
      const dropEl = dropNodeRef.current;
      if (!dropEl) return undefined;

      return dropTargetForElements({
        element: dropEl,
        getData: () => ({
          __rqbType: 'ruleGroup',
          __rqbQbId: paramsRef.current.schema.qbId,
          __rqbPath: paramsRef.current.path,
          __rqbValidate: (dragging: DraggedItem) => {
            const cp = paramsRef.current;
            return canDropOnRuleGroup({
              dragging,
              dragPreviewState: cp.dragPreviewState,
              path: cp.path,
              schema: cp.schema,
              canDrop: cp.canDrop,
              disabled: cp.disabled,
              ruleGroup: cp.ruleGroup,
            });
          },
          __rqbIsVetoed: (dragging: DraggedItem) =>
            isDropVetoed({
              dragging,
              type: 'ruleGroup',
              path: paramsRef.current.path,
              dragPreviewState: paramsRef.current.dragPreviewState,
              schema: paramsRef.current.schema,
              canDrop: paramsRef.current.canDrop,
              hoveringItem: paramsRef.current.ruleGroup,
            }),
          __rqbGetDropResult: () => {
            const cp = paramsRef.current;
            return buildDropResult({
              type: 'ruleGroup',
              path: cp.path,
              schema: cp.schema,
              copyModeModifierKey: cp.copyModeModifierKey,
              groupModeModifierKey: cp.groupModeModifierKey,
            });
          },
        }),
        onDragEnter: () => setIsOver(true),
        onDragLeave: () => setIsOver(false),
        onDrop: () => setIsOver(false),
      });
    }, []);

    const canDropHere =
      isOver &&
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
    const validatedIsOver = isOver && canDropHere;
    const dropNotAllowed = isOver && !canDropHere;

    const previewRef: React.RefCallback<HTMLDivElement> = useCallback(
      (node: HTMLDivElement | null) => {
        previewNodeRef.current = node;
      },
      []
    );

    const dropRef: React.RefCallback<HTMLDivElement> = useCallback(
      (node: HTMLDivElement | null) => {
        dropNodeRef.current = node;
      },
      []
    );

    const dragRef: React.RefCallback<HTMLSpanElement> = useCallback(
      (node: HTMLSpanElement | null) => {
        handleNodeRef.current = node;
      },
      []
    );

    return {
      isDragging,
      dragMonitorId: dragId,
      isOver: validatedIsOver,
      dropMonitorId: dropId,
      previewRef,
      dragRef,
      dropRef,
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
    const dropNodeRef = useRef<HTMLDivElement>(null);
    const [isOver, setIsOver] = useState(false);

    const dropId = getDropId('inlineCombinator', params.path, params.schema.qbId);

    // A group edge must stay registered during previews, unlike a combinator.
    const disableCombinator = dragPreviewState !== null && !params.afterGroup;

    const hoveringItem = getInsertionAnchor(params);

    const paramsRef = useRef({ ...params, dragPreviewState });
    useEffect(() => {
      paramsRef.current = { ...params, dragPreviewState };
    });

    useEffect(() => {
      const dropEl = dropNodeRef.current;
      if (!dropEl || disableCombinator) return undefined;

      return dropTargetForElements({
        element: dropEl,
        getData: () => ({
          __rqbType: 'inlineCombinator',
          __rqbQbId: paramsRef.current.schema.qbId,
          __rqbPath: paramsRef.current.path,
          __rqbValidate: (dragging: DraggedItem) => {
            const cp = paramsRef.current;
            return canDropOnInlineCombinator({
              dragging,
              dragPreviewState: cp.dragPreviewState,
              path: cp.path,
              schema: cp.schema,
              canDrop: cp.canDrop,
              groupModeModifierKey: cp.groupModeModifierKey,
              hoveringItem: getInsertionAnchor(cp),
            });
          },
          __rqbIsVetoed: (dragging: DraggedItem) =>
            isDropVetoed({
              dragging,
              type: 'inlineCombinator',
              path: paramsRef.current.path,
              dragPreviewState: paramsRef.current.dragPreviewState,
              schema: paramsRef.current.schema,
              canDrop: paramsRef.current.canDrop,
              hoveringItem: getInsertionAnchor(paramsRef.current),
            }),
          __rqbGetDropResult: () => {
            const cp = paramsRef.current;
            return buildDropResult({
              type: 'inlineCombinator',
              path: cp.path,
              schema: cp.schema,
              copyModeModifierKey: cp.copyModeModifierKey,
              groupModeModifierKey: cp.groupModeModifierKey,
            });
          },
        }),
        onDragEnter: () => setIsOver(true),
        onDragLeave: () => setIsOver(false),
        onDrop: () => setIsOver(false),
      });
    }, [disableCombinator]);

    const canDropHere =
      !disableCombinator &&
      isOver &&
      !!activeDragItem &&
      canDropOnInlineCombinator({
        dragging: activeDragItem,
        dragPreviewState,
        path: params.path,
        schema: params.schema,
        canDrop: params.canDrop,
        groupModeModifierKey: params.groupModeModifierKey,
        hoveringItem,
      });
    const validatedIsOver = isOver && canDropHere;
    const dropNotAllowed = !disableCombinator && isOver && !canDropHere;

    const dropRef: React.RefCallback<HTMLDivElement> = useCallback(
      (node: HTMLDivElement | null) => {
        dropNodeRef.current = node;
      },
      []
    );

    return {
      dropRef,
      dropMonitorId: dropId,
      isOver: validatedIsOver,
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
