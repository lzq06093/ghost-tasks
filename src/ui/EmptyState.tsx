// The Empty_State (GT-10 visual-polish Requirement 6, D11, D12, D30, D39):
// shown inside the Graveyard_Scene while state.tasks is empty. A card-coloured
// panel at the bottom of the scene holds the Empty_State_Art beside the two
// GT-06 texts, and the First_Run_Hint below them while First_Run holds. All
// text is rendered as plain React text.

import type { JSX } from 'react'
import { FIRST_RUN_HINT } from './first-run.ts'

export interface EmptyStateProps {
  /** First_Run: also show the First_Run_Hint (6.4). */
  readonly firstRun: boolean
}

/** Stroke of the three "z" marks: lavender, round caps and joins, no fill. */
const Z_STROKE = {
  fill: 'none',
  stroke: '#C9B6FF',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/**
 * The Empty_State_Art, a "sleeping graveyard" (D12): a tombstone on a mound
 * with three rising "z" marks. Still in every motion mode, hidden from
 * assistive technology, and with no Ghost_Figure, because a ghost means one
 * overdue task (6.5).
 */
function SleepingGraveyard(): JSX.Element {
  return (
    <svg
      viewBox="0 0 96 56"
      width={96}
      height={56}
      aria-hidden="true"
      focusable="false"
      className="block shrink-0"
    >
      <path d="M4 52 C24 44 72 44 92 52 V56 H4 Z" fill="#3A2E73" />
      <path d="M30 50 V28 A10 10 0 0 1 50 28 V50 Z" fill="#43377F" stroke="#C9B6FF" strokeWidth={1.5} />
      <path d="M56 32 h6 l-6 6 h6" {...Z_STROKE} opacity={0.6} />
      <path d="M66 20 h8 l-8 8 h8" {...Z_STROKE} opacity={0.8} />
      <path d="M78 6 h10 l-10 10 h10" {...Z_STROKE} opacity={1} />
    </svg>
  )
}

export function EmptyState({ firstRun }: EmptyStateProps): JSX.Element {
  return (
    // Bottom-aligned, so the moon and the upper sky stay visible above the panel (D30).
    <div className="absolute inset-3 flex items-end justify-center">
      <div
        data-part="empty-state"
        className="w-full max-w-sm rounded-2xl bg-[#2B2257] p-3 text-left text-sm [overflow-wrap:anywhere]"
      >
        {/* The art beside the two GT-06 texts keeps the panel low (D39). */}
        <div className="flex items-center gap-3">
          <SleepingGraveyard />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[#EDE7FF]">No tasks yet. The graveyard is quiet tonight.</p>
            <p className="mt-1 text-[#A99FCB]">Press + to add your first study task.</p>
          </div>
        </div>
        {firstRun && (
          <p data-part="first-run-hint" className="mt-2 text-[#EDE7FF]">
            {FIRST_RUN_HINT}
          </p>
        )}
      </div>
    </div>
  )
}
