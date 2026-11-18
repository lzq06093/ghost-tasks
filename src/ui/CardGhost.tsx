// Card_Ghost (GT-07 Requirement 6, D8, D22): a small still Ghost_Figure of
// the task's Tier at the right of an overdue Task_Card.
//
// The box is 32, 36 or 40 px tall by Tier and spans the figure from its
// highest flame tip to its tail tip, the same span as a Scene_Ghost's button
// box (FLAME_TOP_UNITS + TAIL_UNITS). Every Tier sits in a box as wide as the
// Wraith figure, so the text columns of all overdue cards end at the same x.
// The figure is still (no loop subscriber, no animation class) and the whole
// box is hidden from assistive technology, because the Status_Text already
// says how long the task is overdue (6.2, 10.6). It holds no user text.
//
// The figure takes a fixed seed per Tier, so every card of one Tier shows the
// same small icon; its ids still come from useId() inside GhostFigure (3.8).

import type { CSSProperties, JSX } from 'react'
import type { GhostKind } from '../domain/index.ts'
import { HEAD } from './figure-geometry.ts'
import { GhostFigure } from './GhostFigure.tsx'
import { FLAME_TOP_UNITS, TAIL_UNITS, TIERS, seedOf } from './ghost-model.ts'

export interface CardGhostProps {
  readonly kind: GhostKind
}

/** Box height in px per Tier (D22). */
const CARD_GHOST_HEIGHT: Readonly<Record<GhostKind, number>> = {
  wisp: 32,
  phantom: 36,
  wraith: 40,
}

/** Figure units from the highest flame tip to the tail tip. */
const SPAN_UNITS = FLAME_TOP_UNITS + TAIL_UNITS

/** Figure viewBox width in units (0 0 120 160). */
const VIEW_UNITS = 120

/** Box width: the widest (Wraith) figure, rounded up to whole px. */
const BOX_WIDTH_PX = Math.ceil((VIEW_UNITS * CARD_GHOST_HEIGHT.wraith) / SPAN_UNITS)

/** One fixed seed per Tier: the card shows a Tier icon, not a task's live frame. */
const SEEDS: Readonly<Record<GhostKind, number>> = {
  wisp: seedOf('card-wisp'),
  phantom: seedOf('card-phantom'),
  wraith: seedOf('card-wraith'),
}

export function CardGhost({ kind }: CardGhostProps): JSX.Element {
  const height = CARD_GHOST_HEIGHT[kind]
  const unit = height / SPAN_UNITS
  const figureWidth = VIEW_UNITS * unit

  // The figure's top-left corner: centred across the box, with the highest
  // flame tip (FLAME_TOP_UNITS above the head centre) on the box top.
  const figureStyle: CSSProperties = {
    left: (BOX_WIDTH_PX - figureWidth) / 2,
    top: -(HEAD.cy - FLAME_TOP_UNITS) * unit,
    width: figureWidth,
  }

  return (
    <div
      aria-hidden="true"
      data-card-ghost={kind}
      className="pointer-events-none relative shrink-0"
      style={{ width: BOX_WIDTH_PX, height }}
    >
      <span className="absolute block" style={figureStyle}>
        <GhostFigure
          tier={kind}
          seed={SEEDS[kind]}
          expression={TIERS[kind].face}
          motion="still"
          idPrefix="card"
          width={figureWidth}
        />
      </span>
    </div>
  )
}
