// Public barrel of the Ghost Tasks domain layer. Other layers import the
// domain only through this module.

export type {
  TaskId, Task, DayRecord, DayCountField, AppState, TaskStatus, GhostKind,
  Ghost, NewTaskInput, TaskPatch, TaskInputError,
} from './types.ts'
export type { CivilDate } from './calendar.ts'
export * from './constants.ts'
export { isValidLocalDate, previousLocalDate } from './calendar.ts'
export { parseInstant, isValidInstant, localDate, formatInstant } from './instant.ts'
export { clampEnergy } from './energy.ts'
export { isGoodDay } from './history.ts'
export { codePointLength, validateTaskInput, validateTaskPatch } from './validation.ts'
export { taskStatus, deriveGhosts, ghostKind } from './status.ts'
export { settleEnergy } from './settlement.ts'
export { computeStreak } from './streak.ts'
export { createInitialState } from './state.ts'
export { addTask, updateTask, deleteTask, completeTask } from './tasks.ts'
