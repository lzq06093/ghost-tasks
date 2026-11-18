// Tap easter egg of a Scene_Ghost as a pure state machine (Requirement 8).
// The reducer holds no time: the component starts a timer of EGG_TIMES for the
// current phase and sends 'phaseDone' or 'idleTimeout' when it fires. The egg
// never touches AppState; it only decides which reaction to show.

export type EggPhase = 'idle' | 'react1' | 'react2' | 'burst' | 'merge' | 'angry'

export interface EggState {
  readonly phase: EggPhase
  /** Counted taps in the current round, 0 to 3. */
  readonly count: 0 | 1 | 2 | 3
}

export type EggEvent = 'tap' | 'phaseDone' | 'idleTimeout'

/** Phase and idle-reset durations in ms (design D11, D25). */
export const EGG_TIMES = {
  /** Tap 1 (oh, jelly squash) and tap 2 (huff, wobble). */
  react: 850,
  /** Body hidden, ring of blobs flies out. */
  burst: 500,
  /** Blobs fly back together. */
  merge: 450,
  /** Angry face at 1.15 times the size. */
  angry: 2000,
  /** Count resets after this long without a counted tap. */
  idleReset: 3000,
} as const

export const EGG_IDLE: EggState = { phase: 'idle', count: 0 }

/** True while taps are ignored: burst, merge and the angry period (D11). */
export function eggIsLocked(state: EggState): boolean {
  return state.phase === 'burst' || state.phase === 'merge' || state.phase === 'angry'
}

/**
 * Next egg state. Events that change nothing return the same object, so a
 * React reducer can skip the re-render.
 */
export function eggReducer(state: EggState, event: EggEvent): EggState {
  if (eggIsLocked(state)) {
    // Taps and the idle timeout are ignored until the sequence has finished.
    if (event !== 'phaseDone') {
      return state
    }
    if (state.phase === 'burst') {
      return { phase: 'merge', count: 3 }
    }
    if (state.phase === 'merge') {
      return { phase: 'angry', count: 3 }
    }
    return EGG_IDLE
  }

  // Idle or a running reaction (react1, react2).
  switch (event) {
    case 'tap':
      // A tap during a reaction counts at once and replaces it (D25).
      if (state.count === 0) {
        return { phase: 'react1', count: 1 }
      }
      if (state.count === 1) {
        return { phase: 'react2', count: 2 }
      }
      return { phase: 'burst', count: 3 }
    case 'phaseDone':
      // A finished reaction returns to the default face; the count is kept.
      return state.phase === 'idle' ? state : { phase: 'idle', count: state.count }
    case 'idleTimeout':
      return state.phase === 'idle' && state.count === 0 ? state : EGG_IDLE
  }
}
