import type { QueryHistoryState, RuleGroupTypeAny } from '@react-querybuilder/core';
import { clearHistory, recordHistory, redoHistory, undoHistory } from '@react-querybuilder/core';
import type { PayloadAction, Slice } from '@reduxjs/toolkit';
import { createSlice, original } from '@reduxjs/toolkit';
import type { SetQueryStateAction } from '../redux/queriesSlice';
// Imported relatively rather than from `react-querybuilder` on purpose: this slice is only used
// for its action matchers, which compare action `type` strings, so a duplicated copy in this
// entry point's bundle still matches actions dispatched by the main bundle. Anything whose
// _identity_ matters (the store, the React contexts, the `dispatchQuery` registry) must come
// from `react-querybuilder` so that both bundles share one instance.
import { queriesSlice } from '../redux/queriesSlice';
import type { QueryHistoryEntry, QueryHistorySliceState } from './types';

export interface RegisterHistoryParams {
  qbId: string;
  /** Current query, used to seed `present` so that the first recorded change is undoable. */
  query?: RuleGroupTypeAny;
  maxHistory: number;
  coalesceMs: number;
}

export interface QbIdParams {
  qbId: string;
}

const initialState: QueryHistorySliceState = {};

const sliceName = 'queryHistory';

/**
 * Applies a pure history function to `entry`.
 *
 * The function receives the _original_ (undrafted) entry because a draft is never reference-equal
 * to the plain object it wraps. Coalescing depends entirely on reference equality (Immer's
 * structural sharing is what makes untouched subtrees identifiable), so reading drafts would make
 * every change to a query with more than one rule look structural, silently disabling coalescing.
 */
const applyToEntry = (
  entry: QueryHistoryEntry,
  fn: (history: QueryHistoryState) => QueryHistoryState
): void => {
  // `present` is only undefined before the first change is recorded, when both stacks are empty
  const base = original(entry) as QueryHistoryState;
  const next = fn(base);
  if (next !== base) Object.assign(entry, next);
};

export const queryHistorySlice: Slice<
  QueryHistorySliceState,
  {
    register: (state: QueryHistorySliceState, action: PayloadAction<RegisterHistoryParams>) => void;
    unregister: (state: QueryHistorySliceState, action: PayloadAction<QbIdParams>) => void;
    undo: (state: QueryHistorySliceState, action: PayloadAction<QbIdParams>) => void;
    redo: (state: QueryHistorySliceState, action: PayloadAction<QbIdParams>) => void;
    clear: (state: QueryHistorySliceState, action: PayloadAction<QbIdParams>) => void;
  },
  typeof sliceName,
  typeof sliceName,
  {
    selectHistoryById: (
      state: QueryHistorySliceState,
      qbId: string
    ) => QueryHistoryEntry | undefined;
  }
> = /* @__PURE__ */ createSlice({
  name: sliceName,
  initialState,
  reducers: {
    /**
     * Opts a query builder in to history recording. Changes are only recorded for registered
     * `qbId`s, so query builders that never use history cost nothing.
     */
    register: (state, { payload: { qbId, query, maxHistory, coalesceMs } }) => {
      const existing = state[qbId];
      if (existing) {
        // Already recording; just apply any changed options.
        existing.maxHistory = maxHistory;
        existing.coalesceMs = coalesceMs;
        return;
      }
      state[qbId] = {
        past: [],
        present: query,
        future: [],
        lastSig: undefined,
        lastAt: 0,
        maxHistory,
        coalesceMs,
      };
    },
    /**
     * Stops recording history for a query builder and discards what has been recorded.
     *
     * Not dispatched when a consumer of {@link useQueryBuilderHistory} unmounts—history belongs
     * to the query builder rather than to any one consumer—but available for explicitly opting
     * a query builder back out of recording. History is otherwise discarded automatically when
     * the query builder unmounts (see the `unsetQueryState` matcher below).
     */
    unregister: (state, { payload: { qbId } }) => {
      delete state[qbId];
    },
    undo: (state, { payload: { qbId } }) => {
      const entry = state[qbId];
      if (entry) applyToEntry(entry, undoHistory);
    },
    redo: (state, { payload: { qbId } }) => {
      const entry = state[qbId];
      if (entry) applyToEntry(entry, redoHistory);
    },
    clear: (state, { payload: { qbId } }) => {
      const entry = state[qbId];
      if (entry) applyToEntry(entry, clearHistory);
    },
  },
  selectors: {
    selectHistoryById: (state, qbId) => state[qbId],
  },
  extraReducers: builder => {
    builder
      // Record every query change that did not originate from this slice's own undo/redo.
      .addMatcher(
        (action): action is SetQueryStateAction =>
          queriesSlice.actions.setQueryState.match(action) && !action.meta.fromHistory,
        (state, action: SetQueryStateAction) => {
          const entry = state[action.payload.qbId];
          if (!entry) return;
          const { query } = action.payload;
          // Seed. Also swallows the query builder's mount dispatch, so there is no spurious
          // first entry.
          if (entry.present === undefined) {
            entry.present = query;
            return;
          }
          const { maxHistory, coalesceMs } = entry;
          applyToEntry(entry, history =>
            recordHistory(history, query, action.meta.timestamp, { maxHistory, coalesceMs })
          );
        }
      )
      // Discard history when the query itself is torn down on unmount.
      .addMatcher(queriesSlice.actions.unsetQueryState.match, (state, action) => {
        delete state[action.payload.qbId];
      });
  },
});
