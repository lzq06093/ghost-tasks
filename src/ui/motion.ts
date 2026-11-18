// Reduced_Motion (GT-07 Requirement 9.4 to 9.7): whether the browser asks
// for less motion, read from `prefers-reduced-motion: reduce` and kept
// current by the query's change event, so the Graveyard_Scene switches mode
// without a page reload (9.7). Without `matchMedia` (old browsers, jsdom)
// motion is not reduced.

import { useSyncExternalStore } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function reducedMotionQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null
  }
  return window.matchMedia(REDUCED_MOTION_QUERY)
}

function subscribe(onChange: () => void): () => void {
  const query = reducedMotionQuery()
  if (query === null || typeof query.addEventListener !== 'function') {
    return () => undefined
  }
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function readReducedMotion(): boolean {
  return reducedMotionQuery()?.matches === true
}

function noReducedMotion(): boolean {
  return false
}

/** True while the browser reports `prefers-reduced-motion: reduce`. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, readReducedMotion, noReducedMotion)
}
