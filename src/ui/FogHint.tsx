// The one-time Fog_Hint (GT-10b): a button that condenses, stays 8 s of real
// time (paused while hovered or focused), then disperses. Disperse starts on a
// tap, on its timer or when `hold` turns false, and reports it once through
// `onDisperse`. Timers use setTimeout, not App_Now, so demo time cannot dismiss it.
import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import { FOCUS_RING } from './classes.ts'
import { FOG_HINT_TEXT } from './fog-level.ts'

const CONDENSE_MS = 1200
const STAY_MS = 8000
const DISPERSE_MS = 1600
const CALM_MS = 200
const TICK_MS = 100

const BASE_CLASS =
  'absolute inset-x-3 top-1/2 -translate-y-1/2 min-h-11 cursor-pointer bg-transparent px-6 py-3 text-center text-sm font-normal text-[#EDE7FF] [overflow-wrap:anywhere] ' +
  '[background:radial-gradient(ellipse_at_center,rgba(43,34,87,0.9)_0%,rgba(43,34,87,0.9)_45%,transparent_100%)] ' +
  '[text-shadow:0_0_6px_rgba(237,231,255,0.6),0_0_16px_rgba(196,181,253,0.35)] ' +
  FOCUS_RING

type Phase = 'in' | 'stay' | 'out'

export interface FogHintProps {
  /** The hint's conditions hold and it was not seen yet; false starts the disperse. */
  readonly hold: boolean
  /** Reduced_Motion or Busy_Mode: opacity only, 200 ms. */
  readonly calm: boolean
  /** Frozen scene: fully visible and still, no timers. */
  readonly frozen: boolean
  /** Called once when the disperse starts, for any reason. */
  readonly onDisperse: () => void
  /** Called when the disperse has ended and the element can go. */
  readonly onGone: () => void
}

export function FogHint({ hold, calm, frozen, onDisperse, onGone }: FogHintProps): JSX.Element {
  const [phase, setPhase] = useState<Phase>('in')
  const [paused, setPaused] = useState(false)
  const remaining = useRef(STAY_MS)
  const reported = useRef(false)
  const callbacks = useRef({ onDisperse, onGone })
  useEffect(() => {
    callbacks.current = { onDisperse, onGone }
  })
  // Dispersing: a tap or the timer set phase 'out'; a false `hold` has the same effect.
  const dispersing = !frozen && (phase === 'out' || !hold)
  // Report the start of the disperse once, for any reason.
  useEffect(() => {
    if (dispersing && !reported.current) {
      reported.current = true
      callbacks.current.onDisperse()
    }
  }, [dispersing])
  // Condense, then stay.
  useEffect(() => {
    if (frozen || dispersing || phase !== 'in') return undefined
    const id = setTimeout(() => setPhase('stay'), calm ? CALM_MS : CONDENSE_MS)
    return () => clearTimeout(id)
  }, [phase, calm, frozen, dispersing])
  // Stay timer, paused while hovered or focused; keeps the time left.
  useEffect(() => {
    if (frozen || dispersing || phase !== 'stay' || paused) return undefined
    // A 100 ms tick counts the time left, so a pause keeps it and no clock is read.
    const id = setInterval(() => {
      remaining.current -= TICK_MS
      if (remaining.current <= 0) setPhase('out')
    }, TICK_MS)
    return () => clearInterval(id)
  }, [phase, paused, frozen, dispersing])
  // Disperse end.
  useEffect(() => {
    if (!dispersing) return undefined
    const id = setTimeout(() => callbacks.current.onGone(), calm ? CALM_MS : DISPERSE_MS)
    return () => clearTimeout(id)
  }, [dispersing, calm])
  let motion = 'gt-fog-hint-still'
  if (!frozen) {
    if (dispersing) motion = calm ? 'gt-fog-hint-calm-out' : 'gt-fog-hint-out'
    else if (phase === 'in') motion = calm ? 'gt-fog-hint-calm-in' : 'gt-fog-hint-in'
  }
  let shown: string = phase
  if (frozen) shown = 'still'
  else if (dispersing) shown = 'out'
  return (
    <button
      type="button"
      data-part="fog-hint"
      data-phase={shown}
      className={`${BASE_CLASS} ${motion}`}
      onClick={() => {
        if (!frozen) setPhase('out')
      }}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {FOG_HINT_TEXT}
      <span className="sr-only"> Dismiss</span>
    </button>
  )
}