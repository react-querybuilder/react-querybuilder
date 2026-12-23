import type { Path } from '@react-querybuilder/core';
import { getParentPath, pathsAreEqual } from '@react-querybuilder/core';
import { produce } from 'immer';
import type { REConditionAny, RulesEngineAny } from '../types';
import { findConditionPath, isRulesEngineAny } from '../utils';

/**
 * Tree with the same structure as a rules engine, tracking where each condition was in the last
 * render. Doesn't rely on `id`s since they can be updated, removed, or reused between renders.
 */
export interface ConditionOrigin {
  /** `null` if the condition was added since the last render. */
  renderedPath: Path | null;
  conditions: ConditionOrigin[];
}

export const createOrigins = (
  re: RulesEngineAny | REConditionAny,
  renderedPath: Path | null
): ConditionOrigin => ({
  renderedPath,
  conditions: isRulesEngineAny(re)
    ? re.conditions.map((c, i) => createOrigins(c, renderedPath && [...renderedPath, i]))
    : [],
});

const editSiblings = (
  origins: ConditionOrigin,
  parentPath: Path,
  edit: (siblings: ConditionOrigin[]) => void
): ConditionOrigin =>
  produce(origins, draft => {
    let parent = draft;
    for (const i of parentPath) parent = parent.conditions[i];
    edit(parent.conditions);
  });

export const addOrigin = (
  origins: ConditionOrigin,
  parentPath: Path,
  condition: REConditionAny
): ConditionOrigin =>
  editSiblings(origins, parentPath, siblings => {
    siblings.push(createOrigins(condition, null));
  });

export const removeOrigin = (origins: ConditionOrigin, path: Path): ConditionOrigin =>
  editSiblings(origins, getParentPath(path), siblings => {
    siblings.splice(path.at(-1)!, 1);
  });

export const moveOrigin = (
  origins: ConditionOrigin,
  path: Path,
  direction: 'up' | 'down'
): ConditionOrigin =>
  editSiblings(origins, getParentPath(path), siblings => {
    const index = path.at(-1)!;
    const [origin] = siblings.splice(index, 1);
    siblings.splice(direction === 'up' ? index - 1 : index + 1, 0, origin);
  });

interface OriginEntry {
  condition: REConditionAny;
  origin: ConditionOrigin;
  parent: ConditionOrigin;
  index: number;
}

// Parents precede their descendants
const listEntries = (re: RulesEngineAny | REConditionAny, parent: ConditionOrigin): OriginEntry[] =>
  parent.conditions.flatMap((origin, index) => {
    const condition = (re as RulesEngineAny).conditions[index] as REConditionAny;
    return [{ condition, origin, parent, index }, ...listEntries(condition, origin)];
  });

/**
 * Generates origins for a rules engine that replaced `prev` in its entirety. Conditions are matched
 * by reference, then `id`, then position.
 */
export const reconcileOrigins = (
  origins: ConditionOrigin,
  prev: RulesEngineAny,
  next: RulesEngineAny
): ConditionOrigin => {
  const nextOrigins = createOrigins(next, null);
  nextOrigins.renderedPath = origins.renderedPath;
  const matches = new Map([[nextOrigins, origins]]);
  const unmatched = new Set(listEntries(prev, origins));
  const nextEntries = listEntries(next, nextOrigins);

  const matchBy = (isMatch: (p: OriginEntry, n: OriginEntry) => boolean) => {
    for (const n of nextEntries) {
      if (matches.has(n.origin)) continue;
      const match = [...unmatched].find(p => isMatch(p, n));
      if (!match) continue;
      unmatched.delete(match);
      matches.set(n.origin, match.origin);
      n.origin.renderedPath = match.origin.renderedPath;
    }
  };

  matchBy((p, n) => p.condition === n.condition);
  matchBy((p, n) => !!n.condition.id && p.condition.id === n.condition.id);
  matchBy((p, n) => p.index === n.index && p.parent === matches.get(n.parent));

  return nextOrigins;
};

const findRendered = (
  renderedPath: Path,
  origin: ConditionOrigin,
  currentPath: Path = []
): Path | null => {
  if (origin.renderedPath && pathsAreEqual(origin.renderedPath, renderedPath)) return currentPath;
  for (const [i, c] of origin.conditions.entries()) {
    const path = findRendered(renderedPath, c, [...currentPath, i]);
    if (path) return path;
  }
  return null;
};

/**
 * Resolves a path from the `rendered` rules engine to the same condition's current path. Returns
 * `null` if the condition has been removed, unless a new condition is now at that path.
 */
export const resolveConditionPath = (
  path: Path,
  rendered: RulesEngineAny,
  origins: ConditionOrigin
): Path | null => {
  const currentPath = findRendered(path, origins);
  if (currentPath) return currentPath;
  // Nothing was rendered at `path`, so it must refer to a new condition
  if (!findConditionPath(path, rendered)) return path;
  let occupant: ConditionOrigin | undefined = origins;
  for (const i of path) occupant = occupant?.conditions[i];
  return occupant?.renderedPath === null ? path : null;
};
