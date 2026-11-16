// Property test for the app reducer (state-clock design, Property 1).

import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { createInitialState, formatInstant, parseInstant } from '../domain/index.ts'
import type { AppState } from '../domain/index.ts'
import { validateStoredState } from '../storage/index.ts'
import {
  SEQUENCE_NUM_RUNS,
  arbScenario,
  runScenario,
} from '../domain/test-arbitraries.ts'
import type { DomainCall, Scenario } from '../domain/test-arbitraries.ts'
import { appReducer } from './reducer.ts'
import type { AppAction } from './reducer.ts'

/** The reducer action that repeats one domain call (D18). */
function toAction(call: DomainCall): AppAction {
  switch (call.fn) {
    case 'settleEnergy':
      return { type: 'tick', now: call.now }
    case 'addTask':
      return { type: 'addTask', input: call.input, now: call.now }
    case 'updateTask':
      return { type: 'updateTask', id: call.id, patch: call.patch, now: call.now }
    case 'deleteTask':
      return { type: 'deleteTask', id: call.id, now: call.now }
    case 'completeTask':
      return { type: 'completeTask', id: call.id, now: call.now }
  }
}

/**
 * The action sequence for a scenario: `loaded` at the scenario start, then
 * one action per domain call, dropping calls whose `now` is invalid or
 * earlier than the last kept `now`.
 */
function actionsFor(scenario: Scenario): AppAction[] {
  const start = formatInstant(scenario.startMs, scenario.offsetMinutes)
  const actions: AppAction[] = [
    {
      type: 'loaded',
      result: { kind: 'empty', state: createInitialState(start), safeToSave: true },
      now: start,
    },
  ]
  let lastMs = scenario.startMs
  for (const step of runScenario(scenario)) {
    if (step.call === null) {
      continue
    }
    const ms = parseInstant(step.call.now)
    if (ms === null || ms < lastMs) {
      continue
    }
    lastMs = ms
    actions.push(toAction(step.call))
  }
  return actions
}

describe('appReducer properties', () => {
  // Feature: state-clock, Property 1: Reducer keeps every state storable
  it('Property 1: every reducer state is accepted by validateStoredState', () => {
    // **Validates: Requirements 8.4, 3.2, 3.3, 3.4**
    fc.assert(
      fc.property(arbScenario, (scenario) => {
        const start = formatInstant(scenario.startMs, scenario.offsetMinutes)
        let state: AppState = createInitialState(start)
        for (const action of actionsFor(scenario)) {
          state = appReducer(state, action)
          const check = validateStoredState(state)
          expect(check.ok ? [] : check.problems, `after ${action.type}`).toEqual([])
        }
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
  })
})
