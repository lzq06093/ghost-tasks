// First_Run and the empty-scene constants (GT-10 visual-polish Requirement 6,
// D13, D17, D30). Pure and with no imports: no browser globals, no clock and
// no random source. Nothing here is stored; the scene derives First_Run on
// every render from the task and history counts (6.1).

/** Scene height while state.tasks is empty, px, at every width (D11, D30). */
export const EMPTY_SCENE_PX = 320

/** The First_Run_Hint (6.4). */
export const FIRST_RUN_HINT =
  'If a task passes its due time, it rises here as a ghost. Complete the task to set its ghost free.'

/** First_Run: no task and no history record (D13). */
export function isFirstRun(taskCount: number, historyCount: number): boolean {
  return taskCount === 0 && historyCount === 0
}
