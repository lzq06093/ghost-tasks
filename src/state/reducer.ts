// The app reducer. Pure: every action maps to one domain call, and the
// reducer reads no clock, storage, window or document and makes no ids.

import {
  addTask,
  completeTask,
  deleteTask,
  settleEnergy,
  updateTask,
} from '../domain/index.ts'
import type { AppState, NewTaskInput, TaskId, TaskPatch } from '../domain/index.ts'
import type { LoadResult } from '../storage/index.ts'

export type AppAction =
  | { readonly type: 'loaded'; readonly result: LoadResult; readonly now: string }
  | { readonly type: 'tick'; readonly now: string }
  | { readonly type: 'addTask'; readonly input: NewTaskInput; readonly now: string }
  | {
      readonly type: 'updateTask'
      readonly id: TaskId
      readonly patch: TaskPatch
      readonly now: string
    }
  | { readonly type: 'deleteTask'; readonly id: TaskId; readonly now: string }
  | { readonly type: 'completeTask'; readonly id: TaskId; readonly now: string }

/** Rejected actions return `state` itself, because the domain does (3.5). */
export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'loaded':
      return settleEnergy(action.result.state, action.now)
    case 'tick':
      return settleEnergy(state, action.now)
    case 'addTask':
      return addTask(state, action.input, action.now)
    case 'updateTask':
      return updateTask(state, action.id, action.patch, action.now)
    case 'deleteTask':
      return deleteTask(state, action.id, action.now)
    case 'completeTask':
      return completeTask(state, action.id, action.now)
    default: {
      const unknownAction: never = action
      return unknownAction
    }
  }
}
