import { describe, expect, it } from 'vitest'
import type { AppState } from '../domain/index.ts'
import {
  HISTORY_LIMIT,
  SUBJECT_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  codePointLength,
  createInitialState,
  previousLocalDate,
} from '../domain/index.ts'
import { appStateViolations, deepFreeze } from '../domain/test-arbitraries.ts'
import { isPlainObject, validateStoredState } from './validate.ts'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** The stored text example from the design's Data Models section. */
const EXAMPLE_TEXT =
  '{"schemaVersion":1,"tasks":[{"id":"t0","title":"Essay draft","subject":"History",' +
  '"dueAt":"2026-11-16T18:00:00.000+09:00","createdAt":"2026-11-16T09:12:30.000+09:00",' +
  '"completedAt":null}],"history":[{"date":"2026-11-15","onTime":1,"late":0,"newGhosts":0}],' +
  '"soulEnergy":80,"energyUpdatedAt":"2026-11-16T09:12:30.000+09:00"}'

/** A loosely typed state that tests can break one field at a time. */
interface LooseState {
  [key: string]: unknown
  tasks: Record<string, unknown>[]
  history: Record<string, unknown>[]
}

/** A fresh valid state with one task and two history records. */
function fresh(): LooseState {
  return {
    schemaVersion: 1,
    tasks: [
      {
        id: 't0',
        title: 'Essay draft',
        subject: 'History',
        dueAt: '2026-11-16T18:00:00.000+09:00',
        createdAt: '2026-11-16T09:12:30.000+09:00',
        completedAt: null,
      },
    ],
    history: [
      { date: '2026-11-14', onTime: 0, late: 1, newGhosts: 2 },
      { date: '2026-11-15', onTime: 1, late: 0, newGhosts: 0 },
    ],
    soulEnergy: 80,
    energyUpdatedAt: '2026-11-16T09:12:30.000+09:00',
  }
}

function task0(state: LooseState): Record<string, unknown> {
  const task = state.tasks[0]
  if (task === undefined) throw new Error('fixture has no task')
  return task
}

function record(state: LooseState, j: number): Record<string, unknown> {
  const day = state.history[j]
  if (day === undefined) throw new Error('fixture has no such record')
  return day
}

/** The problems of a rejected value, or [] when the Validator accepts it. */
function problemsOf(value: unknown): string[] {
  const check = validateStoredState(value)
  return check.ok ? [] : check.problems
}

/** `count` valid history records with strictly ascending dates ending 2030-12-31. */
function ascendingHistory(count: number): Record<string, unknown>[] {
  const dates: string[] = []
  let date: string | null = '2030-12-31'
  while (dates.length < count && date !== null) {
    dates.push(date)
    date = previousLocalDate(date)
  }
  return dates.reverse().map((d) => ({ date: d, onTime: 0, late: 0, newGhosts: 0 }))
}

/** A Proxy handler whose every trap throws; `fired` counts trap lookups. */
function throwingHandler(): { handler: ProxyHandler<object>; fired: () => number } {
  let count = 0
  const handler = new Proxy<ProxyHandler<object>>(
    {},
    {
      get: () => () => {
        count += 1
        throw new Error('trap')
      },
    },
  )
  return { handler, fired: () => count }
}

// ---------------------------------------------------------------------------
// isPlainObject
// ---------------------------------------------------------------------------

describe('isPlainObject', () => {
  it('accepts objects whose prototype is Object.prototype', () => {
    expect(isPlainObject({})).toBe(true)
    expect(isPlainObject(JSON.parse('{}'))).toBe(true)
  })

  it('rejects arrays, null, null-prototype objects and class instances', () => {
    class Box {}
    expect(isPlainObject([])).toBe(false)
    expect(isPlainObject(null)).toBe(false)
    expect(isPlainObject(Object.create(null))).toBe(false)
    expect(isPlainObject(new Box())).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Acceptance (4.1)
// ---------------------------------------------------------------------------

describe('validateStoredState: acceptance (4.1)', () => {
  it('accepts createInitialState(now) and returns the same reference', () => {
    const state = createInitialState('2026-11-16T09:00:00.000+09:00')
    const check = validateStoredState(state)
    expect(check.ok).toBe(true)
    if (check.ok) expect(check.state).toBe(state)
  })

  it('accepts the Data Models example and returns the same reference', () => {
    const value: unknown = JSON.parse(EXAMPLE_TEXT)
    const check = validateStoredState(value)
    expect(check.ok).toBe(true)
    if (check.ok) expect(check.state).toBe(value)
  })

  it('accepts the multi-record fixture', () => {
    expect(problemsOf(fresh())).toEqual([])
  })

  it('accepts schemaVersion written as 1.0 in JSON (D3)', () => {
    const text = JSON.stringify(fresh()).replace('"schemaVersion":1', '"schemaVersion":1.0')
    expect(text).toContain('"schemaVersion":1.0')
    expect(problemsOf(JSON.parse(text))).toEqual([])
  })

  it('accepts a deep-frozen state and returns the same reference (4.14)', () => {
    const state = deepFreeze(fresh())
    const check = validateStoredState(state)
    expect(check.ok).toBe(true)
    if (check.ok) expect(check.state).toBe(state)
  })

  it('leaves a rejected input unmodified (4.14)', () => {
    const state = fresh()
    state.soulEnergy = 101
    task0(state).title = ''
    const before = structuredClone(state)
    validateStoredState(state)
    expect(state).toStrictEqual(before)
  })
})

// ---------------------------------------------------------------------------
// One rejection per rule (4.3 to 4.10)
// ---------------------------------------------------------------------------

describe('validateStoredState: root shape (4.3)', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['0', 0],
    ["'x'", 'x'],
    ['[]', []],
    ['true', true],
  ])('rejects the non-object root %s', (_label, value) => {
    expect(problemsOf(value)).toEqual(['state is not a plain object'])
  })

  it('rejects a null-prototype root', () => {
    const value: unknown = Object.assign(Object.create(null), fresh())
    expect(problemsOf(value)).toEqual(['state is not a plain object'])
  })

  it('rejects a class-instance root', () => {
    class Box {}
    const value = Object.assign(new Box(), fresh())
    expect(problemsOf(value)).toEqual(['state is not a plain object'])
  })

  it('names a missing root key', () => {
    const state = fresh()
    Reflect.deleteProperty(state, 'tasks')
    expect(problemsOf(state)).toEqual(['state is missing key "tasks"'])
  })

  it('counts an unknown root key without naming it', () => {
    const state = fresh()
    state.extra = 1
    expect(problemsOf(state)).toEqual(['state has 1 unknown keys'])
  })

  it('counts an own "__proto__" key from JSON.parse as unknown (D11)', () => {
    const text = '{"__proto__":{},' + JSON.stringify(fresh()).slice(1)
    const value: unknown = JSON.parse(text)
    expect(Object.keys(value as object)).toContain('__proto__')
    expect(problemsOf(value)).toEqual(['state has 1 unknown keys'])
  })
})

describe('validateStoredState: schemaVersion (4.4)', () => {
  it.each([2, 0, '1', null])('rejects schemaVersion %j', (version) => {
    const state = fresh()
    state.schemaVersion = version
    expect(problemsOf(state)).toEqual(['schemaVersion is not 1'])
  })
})

describe('validateStoredState: tasks (4.5)', () => {
  it('rejects tasks that is not an array', () => {
    const state: Record<string, unknown> = fresh()
    state.tasks = {}
    expect(problemsOf(state)).toEqual(['tasks is not an array'])
  })

  it('rejects a task that is not a plain object', () => {
    const state: Record<string, unknown> = fresh()
    state.tasks = [null]
    expect(problemsOf(state)).toEqual(['tasks[0] is not a plain object'])
  })

  it('names a missing task key', () => {
    const state = fresh()
    Reflect.deleteProperty(task0(state), 'subject')
    expect(problemsOf(state)).toEqual(['tasks[0] is missing key "subject"'])
  })

  it('counts an unknown task key', () => {
    const state = fresh()
    task0(state).color = 'green'
    expect(problemsOf(state)).toEqual(['tasks[0] has 1 unknown keys'])
  })

  it.each(['', 0, null])('rejects the id %j', (id) => {
    const state = fresh()
    task0(state).id = id
    expect(problemsOf(state)).toEqual(['tasks[0].id is not a non-empty string'])
  })

  it('rejects a repeated id and names both indexes (D21)', () => {
    const state = fresh()
    state.tasks.push({ ...task0(state), title: 'Second' })
    expect(problemsOf(state)).toEqual(['tasks[1].id repeats tasks[0].id'])
  })
})

describe('validateStoredState: title and subject (4.6)', () => {
  const titleRange = `1 to ${TITLE_MAX_LENGTH} code points long`
  const subjectRange = `0 to ${SUBJECT_MAX_LENGTH} code points long`

  it('rejects an empty title', () => {
    const state = fresh()
    task0(state).title = ''
    expect(problemsOf(state)).toEqual([`tasks[0].title is not ${titleRange}`])
  })

  it.each([' Essay', 'Essay '])('rejects the untrimmed title %j', (title) => {
    const state = fresh()
    task0(state).title = title
    expect(problemsOf(state)).toEqual(['tasks[0].title is not trimmed'])
  })

  it('rejects a title one code point too long', () => {
    const state = fresh()
    task0(state).title = 'a'.repeat(TITLE_MAX_LENGTH + 1)
    expect(problemsOf(state)).toEqual([`tasks[0].title is not ${titleRange}`])
  })

  it('counts code points, not UTF-16 units, for the title', () => {
    const state = fresh()
    task0(state).title = '\u{1F47B}'.repeat(TITLE_MAX_LENGTH)
    expect(problemsOf(state)).toEqual([])
    task0(state).title = '\u{1F47B}'.repeat(TITLE_MAX_LENGTH + 1)
    expect(problemsOf(state)).toEqual([`tasks[0].title is not ${titleRange}`])
  })

  it('rejects a title that is not a string', () => {
    const state = fresh()
    task0(state).title = 5
    expect(problemsOf(state)).toEqual(['tasks[0].title is not a string'])
  })

  it('accepts an empty subject', () => {
    const state = fresh()
    task0(state).subject = ''
    expect(problemsOf(state)).toEqual([])
  })

  it('rejects an untrimmed subject', () => {
    const state = fresh()
    task0(state).subject = ' x'
    expect(problemsOf(state)).toEqual(['tasks[0].subject is not trimmed'])
  })

  it('rejects a subject one code point too long', () => {
    const state = fresh()
    task0(state).subject = 'a'.repeat(SUBJECT_MAX_LENGTH + 1)
    expect(problemsOf(state)).toEqual([`tasks[0].subject is not ${subjectRange}`])
  })

  it('rejects an undefined subject whose key is present', () => {
    const state = fresh()
    task0(state).subject = undefined
    expect(problemsOf(state)).toEqual(['tasks[0].subject is not a string'])
  })
})

describe('validateStoredState: task instants (4.7)', () => {
  it('rejects an invalid dueAt', () => {
    const state = fresh()
    task0(state).dueAt = '2026-02-30T00:00Z'
    expect(problemsOf(state)).toEqual(['tasks[0].dueAt is not a valid instant'])
  })

  it('rejects an invalid createdAt', () => {
    const state = fresh()
    task0(state).createdAt = 0
    expect(problemsOf(state)).toEqual(['tasks[0].createdAt is not a valid instant'])
  })

  it('accepts a valid completedAt', () => {
    const state = fresh()
    task0(state).completedAt = '2026-11-16T19:00:00.000+09:00'
    expect(problemsOf(state)).toEqual([])
  })

  it.each([0, false, 'yesterday'])('rejects the completedAt %j', (completedAt) => {
    const state = fresh()
    task0(state).completedAt = completedAt
    expect(problemsOf(state)).toEqual([
      'tasks[0].completedAt is neither null nor a valid instant',
    ])
  })
})

describe('validateStoredState: history (4.8)', () => {
  it('rejects history that is not an array', () => {
    const state: Record<string, unknown> = fresh()
    state.history = 'x'
    expect(problemsOf(state)).toEqual(['history is not an array'])
  })

  it(`accepts ${HISTORY_LIMIT} records and rejects ${HISTORY_LIMIT + 1}`, () => {
    const state = fresh()
    state.history = ascendingHistory(HISTORY_LIMIT)
    expect(problemsOf(state)).toEqual([])
    state.history = ascendingHistory(HISTORY_LIMIT + 1)
    expect(state.history).toHaveLength(HISTORY_LIMIT + 1)
    expect(problemsOf(state)).toEqual([
      `history has ${HISTORY_LIMIT + 1} records, more than ${HISTORY_LIMIT}`,
    ])
  })

  it('rejects a record that is not a plain object', () => {
    const state: Record<string, unknown> = fresh()
    state.history = [[]]
    expect(problemsOf(state)).toEqual(['history[0] is not a plain object'])
  })

  it('names a missing record key and counts an unknown one', () => {
    const state = fresh()
    Reflect.deleteProperty(record(state, 0), 'late')
    record(state, 1).mood = 'calm'
    expect(problemsOf(state)).toEqual([
      'history[0] is missing key "late"',
      'history[1] has 1 unknown keys',
    ])
  })

  it.each(['2025-02-30', '20250101', '', 20250101])(
    'rejects the date %j without an extra order message (D20)',
    (date) => {
      const state = fresh()
      record(state, 1).date = date
      expect(problemsOf(state)).toEqual(['history[1].date is not a valid YYYY-MM-DD date'])
    },
  )

  it('rejects equal dates', () => {
    const state = fresh()
    record(state, 1).date = record(state, 0).date
    expect(problemsOf(state)).toEqual(['history[1].date is not after history[0].date'])
  })

  it('rejects descending dates', () => {
    const state = fresh()
    state.history.reverse()
    expect(problemsOf(state)).toEqual(['history[1].date is not after history[0].date'])
  })

  it.each([-1, 0.5, '1', null, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    'rejects the count %s',
    (count) => {
      const state = fresh()
      record(state, 0).late = count
      expect(problemsOf(state)).toEqual(['history[0].late is not a non-negative safe integer'])
    },
  )
})

describe('validateStoredState: soulEnergy (4.9)', () => {
  it.each([0, 100])('accepts %j', (energy) => {
    const state = fresh()
    state.soulEnergy = energy
    expect(problemsOf(state)).toEqual([])
  })

  it.each([-1, 101, 50.5, Number.NaN, '70', null])('rejects %s', (energy) => {
    const state = fresh()
    state.soulEnergy = energy
    expect(problemsOf(state)).toEqual(['soulEnergy is not an integer from 0 to 100'])
  })
})

describe('validateStoredState: energyUpdatedAt (4.10)', () => {
  it.each(['2026-11-16T09:12:30', '', 0, null])('rejects %j', (instant) => {
    const state = fresh()
    state.energyUpdatedAt = instant
    expect(problemsOf(state)).toEqual(['energyUpdatedAt is not a valid instant'])
  })
})

// ---------------------------------------------------------------------------
// Totality and fixed paths (4.11, 4.12)
// ---------------------------------------------------------------------------

describe('validateStoredState: totality and fixed paths (4.11, 4.12)', () => {
  it('handles a root Proxy whose traps throw', () => {
    const { handler } = throwingHandler()
    const value = new Proxy({}, handler)
    expect(problemsOf(value)).toEqual(['state could not be read'])
  })

  it('handles a revoked Proxy', () => {
    const { proxy, revoke } = Proxy.revocable({}, {})
    revoke()
    expect(problemsOf(proxy)).toEqual(['state could not be read'])
  })

  it('handles a throwing tasks getter', () => {
    const state = fresh()
    Object.defineProperty(state, 'tasks', {
      enumerable: true,
      get: () => {
        throw new Error('getter')
      },
    })
    expect(problemsOf(state)).toEqual(['state could not be read'])
  })

  it('handles a throwing task element read and keeps walking', () => {
    const state = fresh()
    const tasks: unknown[] = [undefined]
    Object.defineProperty(tasks, 0, {
      enumerable: true,
      get: () => {
        throw new Error('element')
      },
    })
    state.tasks = tasks as Record<string, unknown>[]
    state.soulEnergy = 101
    expect(problemsOf(state)).toEqual([
      'tasks[0] could not be read',
      'soulEnergy is not an integer from 0 to 100',
    ])
  })

  it('does not read below a title: a throwing Proxy title fires no trap', () => {
    const { handler, fired } = throwingHandler()
    const state = fresh()
    task0(state).title = new Proxy({}, handler)
    expect(problemsOf(state)).toEqual(['tasks[0].title is not a string'])
    expect(fired()).toBe(0)
  })

  it('rejects a title nested 100 000 arrays deep without throwing', () => {
    let nested: unknown = 'x'
    for (let i = 0; i < 100_000; i += 1) nested = [nested]
    const state = fresh()
    task0(state).title = nested
    expect(problemsOf(state)).toEqual(['tasks[0].title is not a string'])
  })
})

// ---------------------------------------------------------------------------
// Messages (D6)
// ---------------------------------------------------------------------------

describe('validateStoredState: messages (4.2, D6)', () => {
  it('never puts stored title or subject text into a message', () => {
    const state = fresh()
    task0(state).title = ' qxSecretzq'
    task0(state).subject = 'qxSecretzq '
    const problems = problemsOf(state)
    expect(problems).toEqual(['tasks[0].title is not trimmed', 'tasks[0].subject is not trimmed'])
    for (const message of problems) expect(message).not.toContain('qxSecretzq')
  })
})

// ---------------------------------------------------------------------------
// D9 difference and domain barrel (11.12, 10.1)
// ---------------------------------------------------------------------------

describe('D9 difference with appStateViolations (11.12)', () => {
  it('rejects an unsafe history count that appStateViolations accepts', () => {
    const text = JSON.stringify(fresh()).replace('"onTime":0', '"onTime":9007199254740993')
    expect(text).toContain('"onTime":9007199254740993')
    const value: unknown = JSON.parse(text)
    expect(problemsOf(value)).toEqual(['history[0].onTime is not a non-negative safe integer'])
    // appStateViolations is typed AppState but checks unknown input.
    expect(appStateViolations(value as AppState)).toEqual([])
  })
})

describe('domain barrel (10.1)', () => {
  it('exports codePointLength, which counts an astral character as 1', () => {
    expect(codePointLength('\u{1F47B}')).toBe(1)
    expect('\u{1F47B}'.length).toBe(2)
  })
})
