import { describe, expect, it } from 'vitest'
import {
  announcementText,
  energyValueText,
  expireFeedback,
  feedbackDelta,
  feedbackText,
  initialFeedback,
  sceneBrightness,
  stepFeedback,
  streakText,
} from './energy-display.ts'

// Opaque load keys: only their identity matters (D11).
const LOAD_A = { id: 'load-a' }
const LOAD_B = { id: 'load-b' }

describe('sceneBrightness', () => {
  it('is 0.5 at 0, 0.75 at 50 and 1 at 100', () => {
    expect(sceneBrightness(0)).toBe(0.5)
    expect(sceneBrightness(50)).toBe(0.75)
    expect(sceneBrightness(100)).toBe(1)
  })
})

describe('energyValueText', () => {
  it('writes "N / 100"', () => {
    expect(energyValueText(0)).toBe('0 / 100')
    expect(energyValueText(7)).toBe('7 / 100')
    expect(energyValueText(100)).toBe('100 / 100')
  })
})

describe('streakText', () => {
  it('says "No streak yet" for 0', () => {
    expect(streakText(0)).toBe('No streak yet')
  })

  it('says "N-day streak" for 1, 12 and 999', () => {
    expect(streakText(1)).toBe('1-day streak')
    expect(streakText(12)).toBe('12-day streak')
    expect(streakText(999)).toBe('999-day streak')
  })
})

describe('feedbackText', () => {
  it('writes "+5" and "-15"', () => {
    expect(feedbackText(5)).toBe('+5')
    expect(feedbackText(-15)).toBe('-15')
  })

  it('shows "+5" when a +10 gain from 95 is clamped at 100', () => {
    const shown = stepFeedback(initialFeedback(95, LOAD_A), 105, LOAD_A)
    expect(feedbackDelta(shown)).toBe(5)
    expect(feedbackText(feedbackDelta(shown) ?? 0)).toBe('+5')
  })

  it('shows "-15" for a drop from 20 to 5', () => {
    const shown = stepFeedback(initialFeedback(20, LOAD_A), 5, LOAD_A)
    expect(feedbackText(feedbackDelta(shown) ?? 0)).toBe('-15')
  })
})

describe('announcementText', () => {
  it('announces a gain and a drop', () => {
    expect(announcementText(10, 80)).toBe('Soul Energy up 10, now 80')
    expect(announcementText(-15, 5)).toBe('Soul Energy down 15, now 5')
  })
})

describe('Energy_Feedback state machine', () => {
  it('hides a shown feedback when a new load key arrives', () => {
    const shown = stepFeedback(initialFeedback(50, LOAD_A), 60, LOAD_A)
    expect(shown.kind).toBe('shown')

    const reloaded = stepFeedback(shown, 30, LOAD_B)
    expect(reloaded.kind).toBe('hidden')
    expect(reloaded.energy).toBe(30)
    expect(reloaded.token).toBe(shown.token)
    expect(feedbackDelta(reloaded)).toBeNull()
  })

  it('ignores the expiry of a stale token', () => {
    const first = stepFeedback(initialFeedback(50, LOAD_A), 60, LOAD_A)
    const updated = stepFeedback(first, 70, LOAD_A)
    expect(expireFeedback(updated, first.token)).toBe(updated)

    const expired = expireFeedback(updated, updated.token)
    expect(expired.kind).toBe('hidden')
    expect(expired.energy).toBe(70)
  })

  it('grows the token on show and on update', () => {
    const start = initialFeedback(50, LOAD_A)
    expect(start.token).toBe(0)

    const shown = stepFeedback(start, 60, LOAD_A)
    expect(shown.token).toBe(1)

    const updated = stepFeedback(shown, 65, LOAD_A)
    expect(updated.token).toBe(2)
    expect(feedbackDelta(updated)).toBe(15)
  })
})
