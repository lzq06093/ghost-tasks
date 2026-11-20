// Status_Row (GT-08): the Energy_Meter on the left and the Streak_Badge on
// the right, between the Graveyard_Scene and the Task_List. StatusRowView
// draws from props only, so the Preview_Page can show it without a provider
// (D9, D16). StatusRow reads the State_Context and keeps the Energy_Feedback.
// Nothing here is aria-hidden, so screen readers reach the meter and the
// live region (Requirement 1.1).

import { useEffect, useId, useState } from 'react'
import type { JSX } from 'react'
import { useAppState } from '../state/index.ts'
import {
  FEEDBACK_MS,
  announcementText,
  energyValueText,
  expireFeedback,
  feedbackDelta,
  feedbackText,
  initialFeedback,
  stepFeedback,
  streakText,
} from './energy-display.ts'
import type { EnergyFeedback } from './energy-display.ts'
import { NORMAL_SLOTS } from './ghost-model.ts'
import { useReducedMotion } from './motion.ts'

/**
 * 'full': the feedback rises and fades, the fill moves over 600 ms (5.6).
 * 'calm': Reduced_Motion or Busy_Mode; opacity only, the fill jumps (5.7, 5.8).
 * 'still': no animation at all; set only by the Preview_Page (D16).
 */
export type StatusMotion = 'full' | 'calm' | 'still'

/** The Energy_Feedback on screen: its signed number and its show token (D13). */
export interface ShownFeedback {
  readonly delta: number
  readonly token: number
}

export interface StatusRowViewProps {
  readonly soulEnergy: number
  readonly streak: number
  readonly feedback: ShownFeedback | null
  readonly motion: StatusMotion
}

const FEEDBACK_ANIMATION: Readonly<Record<StatusMotion, string>> = {
  full: ' gt-energy-rise',
  calm: ' gt-energy-fade',
  still: '',
}

/** The Status_Row markup (design "StatusRow.tsx", D14, D15, D18, D19). */
export function StatusRowView({
  soulEnergy,
  streak,
  feedback,
  motion,
}: StatusRowViewProps): JSX.Element {
  const labelId = useId()

  // The slot always reserves 4ch, so the value never shifts (D14). A new
  // token remounts the slot and restarts its animation (D13).
  let feedbackClass = 'ml-auto inline-block min-w-[4ch] text-right text-xs font-bold tabular-nums'
  if (feedback !== null) {
    feedbackClass += feedback.delta < 0 ? ' text-[#FF9EB5]' : ' text-[#9FF0D0]'
    feedbackClass += FEEDBACK_ANIMATION[motion]
  }

  const fillClass =
    'h-full rounded-full bg-linear-to-r from-[#9FF0D0] to-[#C9B6FF]' +
    (motion === 'full' ? ' transition-[width] duration-600 ease-out' : '')

  return (
    <div
      data-slot="status-row"
      className="flex flex-nowrap items-center gap-3 rounded-2xl bg-[#2B2257] px-3 py-2.5"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 whitespace-nowrap">
          <span id={labelId} className="text-sm font-semibold text-[#EDE7FF]">
            Soul Energy
          </span>
          <span key={feedback === null ? 'idle' : feedback.token} className={feedbackClass}>
            {feedback === null ? '' : feedbackText(feedback.delta)}
          </span>
          <span className="text-xs tabular-nums text-[#A99FCB]">{energyValueText(soulEnergy)}</span>
        </div>
        {/* role="meter" sits on the track only, so the texts above stay readable (D18). */}
        <div
          role="meter"
          aria-labelledby={labelId}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={soulEnergy}
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#43377F]"
        >
          <div className={fillClass} style={{ width: `${String(soulEnergy)}%` }} />
        </div>
      </div>
      <span className="shrink-0 whitespace-nowrap rounded-full border border-[#C9B6FF] bg-[#3A2E73] px-2 py-0.5 text-xs font-semibold text-[#EDE7FF]">
        {streakText(streak)}
      </span>
      {/* Holds the message only while a feedback shows, so a reset or expiry says nothing (D15). */}
      <p role="status" className="sr-only">
        {feedback === null ? '' : announcementText(feedback.delta, soulEnergy)}
      </p>
    </div>
  )
}

/**
 * Keeps the Energy_Feedback: stepped during render from the previous state
 * and the new props, as GraveyardScene does for its entries, and hidden by
 * one FEEDBACK_MS timeout per token (5.1, 5.2, 5.3, 5.4).
 */
function useEnergyFeedback(soulEnergy: number, loadKey: unknown): ShownFeedback | null {
  const [stored, setStored] = useState<EnergyFeedback>(() => initialFeedback(soulEnergy, loadKey))

  let current = stored
  const next = stepFeedback(stored, soulEnergy, loadKey)
  if (next !== stored) {
    current = next
    setStored(next)
  }

  const shownToken = current.kind === 'shown' ? current.token : null
  useEffect(() => {
    if (shownToken === null) {
      return undefined
    }
    const id = setTimeout(() => {
      setStored((prev) => expireFeedback(prev, shownToken))
    }, FEEDBACK_MS)
    return () => clearTimeout(id)
  }, [shownToken])

  const delta = feedbackDelta(current)
  return delta === null ? null : { delta, token: current.token }
}

/** The connected Status_Row; reads everything from the State_Context. */
export function StatusRow(): JSX.Element {
  const { state, streak, ghosts, loadResult } = useAppState()
  const reducedMotion = useReducedMotion()
  const feedback = useEnergyFeedback(state.soulEnergy, loadResult)
  const motion: StatusMotion = reducedMotion || ghosts.length > NORMAL_SLOTS ? 'calm' : 'full'
  return (
    <StatusRowView
      soulEnergy={state.soulEnergy}
      streak={streak}
      feedback={feedback}
      motion={motion}
    />
  )
}
