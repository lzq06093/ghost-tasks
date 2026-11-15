// Soul Energy arithmetic: clamping and single energy changes.

import { MAX_SOUL_ENERGY, MIN_SOUL_ENERGY } from './constants.ts'

/** Clamps to MIN_SOUL_ENERGY..MAX_SOUL_ENERGY. */
export function clampEnergy(value: number): number {
  if (value < MIN_SOUL_ENERGY) return MIN_SOUL_ENERGY
  if (value > MAX_SOUL_ENERGY) return MAX_SOUL_ENERGY
  return value
}

/** One energy change (Requirement 11.2): clampEnergy(energy + delta). */
export function applyEnergyChange(energy: number, delta: number): number {
  return clampEnergy(energy + delta)
}
