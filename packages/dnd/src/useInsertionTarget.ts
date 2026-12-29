import { useContext } from 'react';
import type {
  AdapterUseInlineCombinatorDnDResult,
  DndAdapterInlineCombinatorDnDParams,
} from './adapter';
import { QueryBuilderDndContext } from './QueryBuilderDndContext';

// Inline combinators and group edges share the same sibling insertion semantics.
export const useInsertionTarget = (
  target: Pick<DndAdapterInlineCombinatorDnDParams, 'path' | 'schema' | 'rules' | 'afterGroup'>
): AdapterUseInlineCombinatorDnDResult => {
  const {
    adapter,
    canDrop,
    copyModeModifierKey,
    copyModeAfterHoverMs,
    groupModeModifierKey,
    groupModeAfterHoverMs,
  } = useContext(QueryBuilderDndContext);

  // Hook provided by the context adapter; stable for a given adapter (pluggable-backend pattern).
  // oxlint-disable-next-line hooks
  return adapter!.useInlineCombinatorDnD({
    ...target,
    canDrop,
    copyModeModifierKey: copyModeModifierKey ?? 'alt',
    copyModeAfterHoverMs,
    groupModeModifierKey: groupModeModifierKey ?? 'ctrl',
    groupModeAfterHoverMs,
  });
};
