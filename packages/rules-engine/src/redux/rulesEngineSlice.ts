import type { PayloadAction, Slice } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';
import type { RulesEngineAny } from '../types';
import type { RulesEngineSliceState } from './types';

export interface SetRulesEngineStateParams {
  reId: string;
  rulesEngine: RulesEngineAny;
}

export interface UnsetRulesEngineStateParams {
  reId: string;
}

const initialState: RulesEngineSliceState = {};

const name = 'rulesEngines';

export const rulesEngineSlice: Slice<
  RulesEngineSliceState,
  {
    setRulesEngineState: (
      state: RulesEngineSliceState,
      action: PayloadAction<SetRulesEngineStateParams>
    ) => void;
    unsetRulesEngineState: (
      state: RulesEngineSliceState,
      action: PayloadAction<UnsetRulesEngineStateParams>
    ) => void;
  },
  typeof name,
  typeof name,
  {
    getRulesEngineSelectorById: (state: RulesEngineSliceState, reId: string) => RulesEngineAny;
  }
> = createSlice({
  name,
  initialState,
  reducers: {
    setRulesEngineState: (state, { payload: { reId, rulesEngine } }) => {
      state[reId] = rulesEngine;
    },
    unsetRulesEngineState: (state, { payload: { reId } }) => {
      delete state[reId];
    },
  },
  selectors: {
    getRulesEngineSelectorById: (state, reId) => state[reId],
  },
});
