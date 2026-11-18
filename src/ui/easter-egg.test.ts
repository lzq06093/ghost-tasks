// Unit tests for the easter-egg machine: one example per row of the design's
// transition table, plus the timings.

import { describe, expect, it } from 'vitest'
import { EGG_IDLE, EGG_TIMES, eggIsLocked, eggReducer } from './easter-egg.ts'
import type { EggEvent, EggState } from './easter-egg.ts'

function run(events: readonly EggEvent[], start: EggState = EGG_IDLE): EggState {
  return events.reduce(eggReducer, start)
}

describe('EGG_TIMES', () => {
  it('matches the design timings', () => {
    expect(EGG_TIMES).toStrictEqual({
      react: 850,
      burst: 500,
      merge: 450,
      angry: 2000,
      idleReset: 3000,
    })
  })
})

describe('eggReducer', () => {
  it('idle, count 0: a tap starts react1 with count 1; the other events change nothing', () => {
    expect(eggReducer(EGG_IDLE, 'tap')).toStrictEqual({ phase: 'react1', count: 1 })
    expect(eggReducer(EGG_IDLE, 'phaseDone')).toBe(EGG_IDLE)
    expect(eggReducer(EGG_IDLE, 'idleTimeout')).toBe(EGG_IDLE)
  })

  it('react1: a tap counts at once and starts react2 (D25)', () => {
    expect(run(['tap', 'tap'])).toStrictEqual({ phase: 'react2', count: 2 })
  })

  it('react1: phaseDone returns to idle and keeps the count', () => {
    expect(run(['tap', 'phaseDone'])).toStrictEqual({ phase: 'idle', count: 1 })
  })

  it('react1: idleTimeout resets to idle with count 0', () => {
    expect(run(['tap', 'idleTimeout'])).toStrictEqual(EGG_IDLE)
  })

  it('idle, count 1: a tap starts react2; idleTimeout resets the count', () => {
    const idle1 = run(['tap', 'phaseDone'])
    expect(eggReducer(idle1, 'tap')).toStrictEqual({ phase: 'react2', count: 2 })
    expect(eggReducer(idle1, 'phaseDone')).toBe(idle1)
    expect(eggReducer(idle1, 'idleTimeout')).toStrictEqual(EGG_IDLE)
  })

  it('react2: a tap starts the burst with count 3', () => {
    expect(run(['tap', 'tap', 'tap'])).toStrictEqual({ phase: 'burst', count: 3 })
  })

  it('react2: phaseDone returns to idle with count 2; idleTimeout resets', () => {
    expect(run(['tap', 'tap', 'phaseDone'])).toStrictEqual({ phase: 'idle', count: 2 })
    expect(run(['tap', 'tap', 'idleTimeout'])).toStrictEqual(EGG_IDLE)
  })

  it('idle, count 2: a tap starts the burst; idleTimeout resets the count', () => {
    const idle2 = run(['tap', 'phaseDone', 'tap', 'phaseDone'])
    expect(idle2).toStrictEqual({ phase: 'idle', count: 2 })
    expect(eggReducer(idle2, 'tap')).toStrictEqual({ phase: 'burst', count: 3 })
    expect(eggReducer(idle2, 'idleTimeout')).toStrictEqual(EGG_IDLE)
  })

  it('burst: taps and idleTimeout are ignored; phaseDone moves to merge', () => {
    const burst = run(['tap', 'tap', 'tap'])
    expect(eggReducer(burst, 'tap')).toBe(burst)
    expect(eggReducer(burst, 'idleTimeout')).toBe(burst)
    expect(eggReducer(burst, 'phaseDone')).toStrictEqual({ phase: 'merge', count: 3 })
  })

  it('merge: taps and idleTimeout are ignored; phaseDone moves to angry', () => {
    const merge = run(['tap', 'tap', 'tap', 'phaseDone'])
    expect(eggReducer(merge, 'tap')).toBe(merge)
    expect(eggReducer(merge, 'idleTimeout')).toBe(merge)
    expect(eggReducer(merge, 'phaseDone')).toStrictEqual({ phase: 'angry', count: 3 })
  })

  it('angry: taps and idleTimeout are ignored; phaseDone returns to idle with count 0', () => {
    const angry = run(['tap', 'tap', 'tap', 'phaseDone', 'phaseDone'])
    expect(eggReducer(angry, 'tap')).toBe(angry)
    expect(eggReducer(angry, 'idleTimeout')).toBe(angry)
    expect(eggReducer(angry, 'phaseDone')).toStrictEqual(EGG_IDLE)
  })

  it('a new round starts with tap 1 after the angry period', () => {
    const done = run(['tap', 'tap', 'tap', 'phaseDone', 'phaseDone', 'phaseDone'])
    expect(eggReducer(done, 'tap')).toStrictEqual({ phase: 'react1', count: 1 })
  })
})

describe('eggIsLocked', () => {
  it('is true only for burst, merge and angry', () => {
    expect(eggIsLocked({ phase: 'idle', count: 2 })).toBe(false)
    expect(eggIsLocked({ phase: 'react1', count: 1 })).toBe(false)
    expect(eggIsLocked({ phase: 'react2', count: 2 })).toBe(false)
    expect(eggIsLocked({ phase: 'burst', count: 3 })).toBe(true)
    expect(eggIsLocked({ phase: 'merge', count: 3 })).toBe(true)
    expect(eggIsLocked({ phase: 'angry', count: 3 })).toBe(true)
  })
})
