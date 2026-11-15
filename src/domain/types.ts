// Domain types for Ghost Tasks. Pure type declarations, no runtime code.

export type TaskId = string

export interface Task {
  readonly id: TaskId
  /** Trimmed, 1..80 code points. */
  readonly title: string
  /** Trimmed, 0..40 code points; '' means no subject. */
  readonly subject: string
  /** Valid_Instant. */
  readonly dueAt: string
  /** Valid_Instant (the `now` of addTask). */
  readonly createdAt: string
  /** Valid_Instant, or null while the task is not completed. */
  readonly completedAt: string | null
}

export interface DayRecord {
  /** YYYY-MM-DD (Local_Date). */
  readonly date: string
  /** Non-negative integer. */
  readonly onTime: number
  /** Non-negative integer. */
  readonly late: number
  /** Non-negative integer. */
  readonly newGhosts: number
}

export type DayCountField = 'onTime' | 'late' | 'newGhosts'

export interface AppState {
  readonly schemaVersion: 1
  readonly tasks: readonly Task[]
  /** Sorted by date ascending, unique dates, at most 365 records. */
  readonly history: readonly DayRecord[]
  /** Integer 0..100. */
  readonly soulEnergy: number
  /** Valid_Instant. */
  readonly energyUpdatedAt: string
}

export type TaskStatus = 'active' | 'haunted' | 'done' | 'exorcised'

export type GhostKind = 'wisp' | 'phantom' | 'wraith'

/** Derived only; never stored. */
export interface Ghost {
  /** Id of the haunted task; look the Task up by id. */
  readonly taskId: TaskId
  readonly kind: GhostKind
  /** now - dueAt, greater than 0. */
  readonly overdueMs: number
}

export interface NewTaskInput {
  readonly id: TaskId
  readonly title: string
  /** Defaults to ''. */
  readonly subject?: string
  readonly dueAt: string
}

export interface TaskPatch {
  readonly title?: string
  readonly subject?: string
  readonly dueAt?: string
}

export type TaskInputError =
  | 'title-empty'
  | 'title-too-long'
  | 'subject-too-long'
  | 'due-invalid'
  | 'due-in-past'
