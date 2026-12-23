import { defaultCoalesceMs, defaultMaxHistory } from '../defaults';
import type { QueryHistoryOptions, QueryHistoryState, RuleGroupTypeAny } from '../types';
import { shouldCoalesce } from './coalesce';
import { signatureOf, unchangedSignature } from './signature';

/** Discards the oldest entries beyond `maxHistory`. */
const trimPast = <RG extends RuleGroupTypeAny>(past: RG[], maxHistory: number): RG[] =>
  past.length > maxHistory ? past.slice(past.length - maxHistory) : past;

/**
 * Records a change from `history.present` to `query`, either as a new history entry or by
 * absorbing it into the current one (see {@link shouldCoalesce}).
 *
 * Coalescing (rather than debouncing) is what makes typing produce a single undo step: the
 * pre-edit query is pushed onto `past` when the burst _starts_ and left untouched by the rest
 * of the burst, so the boundary snapshot is preserved by construction.
 *
 * Pure: `history` is not modified, and is returned as-is if `query` is already `present`. Queries
 * must be plain objects, not drafts or proxies, because signatures rely on reference equality.
 *
 * @param timestamp Time of the change in milliseconds.
 */
export const recordHistory = <RG extends RuleGroupTypeAny>(
  history: QueryHistoryState<RG>,
  query: RG,
  timestamp: number,
  { maxHistory = defaultMaxHistory, coalesceMs = defaultCoalesceMs }: QueryHistoryOptions = {}
): QueryHistoryState<RG> => {
  const { present, lastSig, lastAt } = history;
  if (present === query) return history;

  const sig = signatureOf(present, query);

  // The query object changed but nothing observable did. Track the new reference without
  // creating a history entry that would appear to do nothing when undone.
  if (sig === unchangedSignature) return { ...history, present: query };

  const recorded = { ...history, present: query, lastSig: sig, lastAt: timestamp };
  if (shouldCoalesce(lastSig, sig, lastAt, timestamp, coalesceMs)) {
    return { ...recorded, past: trimPast(history.past, maxHistory) };
  }

  return { ...recorded, past: trimPast([...history.past, present], maxHistory), future: [] };
};

/**
 * Restores the most recent query in `past`. Returns `history` as-is if there isn't one.
 */
export const undoHistory = <RG extends RuleGroupTypeAny>(
  history: QueryHistoryState<RG>
): QueryHistoryState<RG> => {
  const { past, present, future } = history;
  if (past.length === 0) return history;
  return {
    ...history,
    past: past.slice(0, -1),
    present: past.at(-1)!,
    future: [present, ...future],
    // Prevent the next change from coalescing into the restored entry
    lastSig: undefined,
  };
};

/**
 * Restores the most recently undone query. Returns `history` as-is if there isn't one.
 */
export const redoHistory = <RG extends RuleGroupTypeAny>(
  history: QueryHistoryState<RG>
): QueryHistoryState<RG> => {
  const { past, present, future } = history;
  if (future.length === 0) return history;
  return {
    ...history,
    past: [...past, present],
    present: future[0],
    future: future.slice(1),
    lastSig: undefined,
  };
};

/**
 * Discards all undo/redo history without changing the current query.
 */
export const clearHistory = <RG extends RuleGroupTypeAny>(
  history: QueryHistoryState<RG>
): QueryHistoryState<RG> => ({ ...history, past: [], future: [], lastSig: undefined });
