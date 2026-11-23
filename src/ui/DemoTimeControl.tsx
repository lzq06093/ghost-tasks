// Hidden demo time control (Requirement 7). Opens with ?debug=1 or
// Alt+Shift+T and moves the app clock forward for demos. While demo time is
// on, the DemoPill badge shows, also when the panel is closed; App places it
// in the header row beside the heading, so it never covers a control
// (GT-09 D9). The panel stays a fixed overlay at the top right.

import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import { DEMO_STEPS, useAppState } from '../state/index.ts'
import { PRESS } from './classes.ts'

const BUTTON_CLASS =
  'rounded-full bg-[#FF8A2B] px-3 py-1 text-sm font-semibold text-[#3A2028] ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9B6FF] ' +
  PRESS

/** "YYYY-MM-DD HH:MM +HH:MM" from a Local_Instant. */
function formatAppTime(now: string): string {
  return `${now.slice(0, 16).replace('T', ' ')} ${now.slice(-6)}`
}

/** DEMO-ONLY (GT-06 D1): the "Demo time" badge while demo time is on (GT-09 D9). */
export function DemoPill(): JSX.Element | null {
  const { demoOffsetMs } = useAppState()
  if (demoOffsetMs <= 0) return null
  return (
    <span className="rounded-full bg-[#C9B6FF] px-3 py-1 text-sm font-bold text-[#171230]">
      Demo time
    </span>
  )
}

/**
 * The demo panel. Returns null while closed; it stays mounted, so the
 * Alt+Shift+T listener keeps working from the keyboard.
 */
export function DemoTimeControl(): JSX.Element | null {
  const { now, advanceDemoTime, backToRealTime, enableDemoMode, resetFogHint } = useAppState()
  const [open, setOpen] = useState(
    () => new URLSearchParams(window.location.search).get('debug') === '1',
  )
  const openRef = useRef(open)
  const focusFirst = useRef(false)
  const firstButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    openRef.current = open
    // DEMO-ONLY (GT-06 D1): any panel open turns Demo_Mode on until reload (D3).
    if (open) enableDemoMode()
    // Opening by shortcut moves focus into the panel.
    if (open && focusFirst.current) {
      focusFirst.current = false
      firstButton.current?.focus()
    }
  }, [open, enableDemoMode])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      // event.code, because Alt changes event.key on macOS (D17).
      if (event.altKey && event.shiftKey && event.code === 'KeyT') {
        event.preventDefault()
        const next = !openRef.current
        focusFirst.current = next
        setOpen(next)
      } else if (event.key === 'Escape' && openRef.current) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (!open) return null

  return (
    <div className="fixed top-2 right-2 z-50 max-w-[calc(100vw-1rem)]">
      <section
        aria-label="Demo time control"
        className="rounded-2xl border border-[#43377F] bg-[#2B2257] p-3 text-[#EDE7FF] shadow-lg"
      >
        <p className="mb-2 text-sm">App time: {formatAppTime(now)}</p>
        <div className="flex flex-wrap gap-2">
          {DEMO_STEPS.map((step, index) => (
            <button
              key={step.label}
              ref={index === 0 ? firstButton : undefined}
              type="button"
              className={BUTTON_CLASS}
              onClick={() => advanceDemoTime(step.ms)}
            >
              {step.label}
            </button>
          ))}
          <button type="button" className={BUTTON_CLASS} onClick={backToRealTime}>
            Back to real time
          </button>
          <button type="button" className={BUTTON_CLASS} onClick={resetFogHint}>
            Replay fog hint
          </button>
          <button type="button" className={BUTTON_CLASS} onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      </section>
    </div>
  )
}
