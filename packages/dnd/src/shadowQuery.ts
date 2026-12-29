import type {
  DndDropTargetType,
  DraggedItem,
  DropEffect,
  Path,
  RuleGroupTypeAny,
} from 'react-querybuilder';
import {
  getCommonAncestorPath,
  getParentPath,
  group,
  isRuleGroupTypeIC,
  move,
} from 'react-querybuilder';
import { resolveTargetPath } from './dndLogic';

/**
 * Computes the destination path for a quadrant-based drag target.
 *
 * - **Rule, upper quadrant**: Insert before the target rule.
 * - **Rule, lower quadrant**: Insert after the target rule.
 * - **RuleGroup header**: Insert as first child of the group (position 0).
 * - **Inline combinator**: Already an insertion path.
 */
export const computeDestinationFromQuadrant = (
  targetPath: Path,
  targetType: DndDropTargetType,
  quadrant: 'upper' | 'lower'
): Path => {
  if (targetType === 'ruleGroup') {
    // Group header → insert as first child
    return [...targetPath, 0];
  }

  // Rule target
  const parentPath = getParentPath(targetPath);
  const targetIndex = targetPath.at(-1)!;

  if (targetType === 'inlineCombinator' || quadrant === 'upper') {
    // Insert before the target
    return [...parentPath, targetIndex];
  }
  // Insert after the target
  return [...parentPath, targetIndex + 1];
};

/**
 * Checks whether the dragged item is already at the computed destination,
 * meaning no visual change would occur.
 */
const isNoOp = (draggedPath: Path, destinationPath: Path, independent: boolean): boolean => {
  if (draggedPath.length !== destinationPath.length) return false;

  const parentDragged = getParentPath(draggedPath);
  const parentDest = getParentPath(destinationPath);

  // Different parents → not a no-op
  // v8 ignore next -- unreachable: paths of equal length always have equal-length parents
  if (parentDragged.length !== parentDest.length) return false;
  for (let i = 0; i < parentDragged.length; i++) {
    if (parentDragged[i] !== parentDest[i]) return false;
  }

  const dragIdx = draggedPath.at(-1)!;
  const destIdx = destinationPath.at(-1)!;

  // The next rule slot also resolves to the source position after removal.
  return destIdx === dragIdx || destIdx === dragIdx + (independent ? 2 : 1);
};

/**
 * Adjusts `path` for the removal of the item at `draggedPath`, which can shift the
 * last index or any ancestor's.
 */
const shiftForRemoval = (path: Path, draggedPath: Path, independent: boolean): Path => {
  const depth = getCommonAncestorPath(draggedPath, path).length;
  if (draggedPath.length !== depth + 1 || draggedPath[depth] >= path[depth]) return path;
  return path.with(depth, path[depth] - (independent ? 2 : 1));
};

/**
 * Computes a shadow query given the current drag state and target position.
 *
 * Uses the existing `move()` and `group()` utilities from `@react-querybuilder/core`
 * to produce an immutable preview of the query with the dragged item at its
 * prospective position.
 *
 * @returns The shadow query and the path where the dragged item now lives,
 *          or `null` if the preview would not change.
 */
export const computeShadowQuery = ({
  originalQuery,
  renderedQuery = originalQuery,
  // draggedItem,
  draggedPath,
  targetPath: renderedPath,
  targetType,
  quadrant,
  dropEffect,
  groupItems,
}: {
  originalQuery: RuleGroupTypeAny;
  /** The query that supplied the current hover target. */
  renderedQuery?: RuleGroupTypeAny;
  draggedItem: DraggedItem;
  draggedPath: Path;
  targetPath: Path;
  targetType: DndDropTargetType;
  quadrant: 'upper' | 'lower';
  dropEffect: DropEffect;
  groupItems: boolean;
}): { shadowQuery: RuleGroupTypeAny; previewPath: Path } | null => {
  const targetPath = resolveTargetPath(originalQuery, renderedQuery, renderedPath, targetType);
  if (!targetPath) return null;
  const destinationPath = computeDestinationFromQuadrant(targetPath, targetType, quadrant);
  const isClone = dropEffect === 'copy';
  const independent = isRuleGroupTypeIC(originalQuery);

  if (groupItems && targetType !== 'inlineCombinator') {
    // Group mode: create a new group containing both items
    try {
      const shadowQuery = group(originalQuery, draggedPath, targetPath, { clone: isClone });
      // The new group replaces the target, with the dragged item as its last child.
      const groupPath = isClone
        ? targetPath
        : shiftForRemoval(targetPath, draggedPath, independent);
      return { shadowQuery, previewPath: [...groupPath, independent ? 2 : 1] };
    } catch {
      // v8 ignore next
      return null;
    }
  }

  // Normalize independent combinator slots before checking for a return to
  // the original gap. Moving there again can change the adjacent combinator.
  const previewPath = [...destinationPath];
  if (independent && previewPath.at(-1)! % 2 === 1) {
    previewPath[previewPath.length - 1] += 1;
  }
  if (!isClone && isNoOp(draggedPath, previewPath, independent)) {
    return renderedQuery === originalQuery
      ? null
      : { shadowQuery: originalQuery, previewPath: draggedPath };
  }

  try {
    const shadowQuery = move(originalQuery, draggedPath, destinationPath, { clone: isClone });
    return {
      shadowQuery,
      previewPath: isClone ? previewPath : shiftForRemoval(previewPath, draggedPath, independent),
    };
  } catch {
    // v8 ignore next
    return null;
  }
};
