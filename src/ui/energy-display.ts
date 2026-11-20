// Pure display helpers for the Status_Row (GT-08): scene brightness, meter and
// streak texts, and the Energy_Feedback state machine. No browser globals, no
// clock and no randomness, so every rule here is testable with plain values.
import { MIN_SOUL_ENERGY, MAX_SOUL_ENERGY } from '../domain/index.ts'

/** Energy_Feedback lifetime in ms (5.1). */
export const FEEDBACK_MS = 1600
/** Energy_Meter fill transition in ms (5.6). */
export const FILL_MS = 600
/** Backdrop brightness transition in ms (4.3). */
export const BRIGHTNESS_MS = 600

function clamp(soulEnergy: number): number {
  return Math.min(MAX_SOUL_ENERGY, Math.max(MIN_SOUL_ENERGY, soulEnergy))
}

/** 0.5 + 0.5 * e / 100: 0.5 at 0, 0.75 at 50, 1 at 100 (4.1). */
export function sceneBrightness(soulEnergy: number): number {
  return 0.5 + (0.5 * clamp(soulEnergy)) / MAX_SOUL_ENERGY
}

/** "N / 100" (2.2). */
export function energyValueText(soulEnergy: number): string {
  return `${String(clamp(soulEnergy))} / ${String(MAX_SOUL_ENERGY)}`
}

/** "N-day streak" for 1 or more, "No streak yet" for 0 (3.1, 3.2). */
export function streakText(streak: number): string {
  return streak >= 1 ? `${String(streak)}-day streak` : 'No streak yet'
}

/** "+N" or "-N"; "" for 0 (5.1). */
export function feedbackText(delta: number): string {
  if (delta > 0) return `+${String(delta)}`
  if (delta < 0) return `-${String(-delta)}`
  return ''
}

/** "Soul Energy up N, now M" or "Soul Energy down N, now M" (5.5). */
export function announcementText(delta: number, soulEnergy: number): string {
  const direction = delta >= 0 ? 'up' : 'down'
  return `Soul Energy ${direction} ${String(Math.abs(delta))}, now ${String(soulEnergy)}`
}

/**
 * `energy` is the last Soul_Energy seen, `baseline` the value held just before
 * the open feedback appeared. `token` grows on every show or update and never
 * resets; it keys the expiry timer and the CSS animation (D13).
 * `loadKey` is opaque here and only compared with Object.is.
 */
export type EnergyFeedback =
  | {
      readonly kind: 'hidden'
      readonly energy: number
      readonly loadKey: unknown
      readonly token: number
    }
  | {
      readonly kind: 'shown'
      readonly energy: number
      readonly loadKey: unknown
      readonly token: number
      readonly baseline: number
    }

/** Rule 1: the first render shows nothing (5.4). */
export function initialFeedback(soulEnergy: number, loadKey: unknown): EnergyFeedback {
  return { kind: 'hidden', energy: clamp(soulEnergy), loadKey, token: 0 }
}

/** Rules 2 to 6. */
export function stepFeedback(
  prev: EnergyFeedback,
  soulEnergy: number,
  loadKey: unknown,
): EnergyFeedback {
  const energy = clamp(soulEnergy)
  // Rule 2: a new load result hides any feedback and shows nothing (5.4).
  if (!Object.is(loadKey, prev.loadKey)) {
    return { kind: 'hidden', energy, loadKey, token: prev.token }
  }
  // Rule 3: no change keeps the same object, so nothing restarts.
  if (energy === prev.energy) return prev
  // Rule 4: open a feedback at the value held before the change (5.1).
  if (prev.kind === 'hidden') {
    return { kind: 'shown', energy, loadKey, token: prev.token + 1, baseline: prev.energy }
  }
  // Rule 5: a net change of 0 hides the feedback (5.3).
  if (energy - prev.baseline === 0) {
    return { kind: 'hidden', energy, loadKey, token: prev.token }
  }
  // Rule 6: show the net change and restart the timer (5.2).
  return { kind: 'shown', energy, loadKey, token: prev.token + 1, baseline: prev.baseline }
}

/** Rule 7: only the timer of the current token hides the feedback. */
export function expireFeedback(prev: EnergyFeedback, token: number): EnergyFeedback {
  if (prev.kind === 'shown' && prev.token === token) {
    return { kind: 'hidden', energy: prev.energy, loadKey: prev.loadKey, token: prev.token }
  }
  return prev
}

/** The shown number, or null while hidden. */
export function feedbackDelta(fb: EnergyFeedback): number | null {
  return fb.kind === 'shown' ? fb.energy - fb.baseline : null
}
