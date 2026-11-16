// The app clock: a replaceable time source and a hook that re-reads it at
// every minute boundary and when the page becomes visible again.

import { useCallback, useEffect, useState } from 'react'
import { MINUTE_MS } from '../domain/index.ts'
import { toLocalInstant } from './local-instant.ts'

/** A source of the current time. now() returns integer epoch milliseconds. */
export interface ClockSource {
  now(): number
}

export const systemClock: ClockSource = { now: () => Date.now() }

// Fire a little after the boundary so an early timer never reads the old minute (D13).
const BOUNDARY_MARGIN_MS = 20

/** [clockMs, refresh]; refresh() reads the source, stores and returns the new ms. */
export function useClockMs(source: ClockSource): readonly [number, () => number] {
  const [clockMs, setClockMs] = useState(() => source.now())

  const refresh = useCallback((): number => {
    const ms = source.now()
    setClockMs(ms)
    return ms
  }, [source])

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined

    const schedule = (): void => {
      const delay = MINUTE_MS - (source.now() % MINUTE_MS) + BOUNDARY_MARGIN_MS
      timeout = setTimeout(() => {
        refresh()
        schedule()
      }, delay)
    }

    // Background tabs throttle timers, so catch up when the page is shown (D5).
    const onVisibilityChange = (): void => {
      if (document.visibilityState !== 'visible') return
      refresh()
      clearTimeout(timeout)
      schedule()
    }

    schedule()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [source, refresh])

  return [clockMs, refresh] as const
}

/** The current Local_Instant of `source`, updated once a minute (Requirement 2). */
export function useClock(source: ClockSource): string {
  return toLocalInstant(useClockMs(source)[0])
}
