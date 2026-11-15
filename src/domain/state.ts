// Initial application state.

import type { AppState } from './types.ts'
import { INITIAL_SOUL_ENERGY, SCHEMA_VERSION } from './constants.ts'
import { isValidInstant } from './instant.ts'

/** Throws RangeError when now is not a Valid_Instant (D12). */
export function createInitialState(now: string): AppState {
  if (!isValidInstant(now)) {
    throw new RangeError('createInitialState: now is not a valid instant')
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    tasks: [],
    history: [],
    soulEnergy: INITIAL_SOUL_ENERGY,
    energyUpdatedAt: now,
  }
}
