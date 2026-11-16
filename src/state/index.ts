// Public entry point of the state layer. UI components import state only
// through this module. test-support.ts is not exported (D10).

export {
  toLocalInstant,
  localInputToInstant,
  instantToLocalInput,
  nextFullHourInput,
} from './local-instant.ts'
export type { ClockSource } from './clock.ts'
export { systemClock, useClockMs, useClock } from './clock.ts'
export type { AppAction } from './reducer.ts'
export { appReducer } from './reducer.ts'
export type { StateContextValue } from './context.ts'
export { DEMO_STEPS, StateContext, useAppState } from './context.ts'
export type { StateProviderProps } from './provider.tsx'
export { StateProvider } from './provider.tsx'
