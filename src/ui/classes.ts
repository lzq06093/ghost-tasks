// Shared Tailwind class strings of the Task_Screen (design "Visual
// Specification", D19, D22). Kept as whole literals so Tailwind finds them.

/** Lavender focus ring for every focusable element (Requirement 10.1). */
export const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9B6FF]'

/**
 * 100 ms shrink to 0.95 while pressed, unless the browser asks for less
 * motion (GT-10 Requirement 3, D24). Shared by PRESS and SECONDARY_PILL.
 */
const PRESS_SHRINK =
  'motion-safe:transition-[scale] motion-safe:duration-100 motion-safe:ease-out motion-safe:active:scale-95'

/**
 * Hover and press feedback of every Pumpkin_Button (GT-10 Requirement 3, D6,
 * D24): #FF9C4B while hovered or pressed, plus PRESS_SHRINK.
 */
export const PRESS = 'hover:bg-[#FF9C4B] active:bg-[#FF9C4B] ' + PRESS_SHRINK

/**
 * Pumpkin pill of the primary buttons: the Task_Form's Save and the
 * Delete_Dialog's Delete (D19, changed 2026-11-28 in GT-10d).
 */
export const PILL =
  'rounded-full bg-[#FF8A2B] px-4 min-h-11 text-sm font-semibold text-[#3A2028] ' +
  FOCUS_RING +
  ' ' +
  PRESS

/**
 * Outline pill of the secondary buttons (GT-10d, ui-style "Buttons"): the
 * Task_Card's Edit and Delete, the Task_Form's Cancel and the
 * Delete_Dialog's Cancel. Same shape, padding, font and 44 px height as PILL,
 * a 2 px lavender border (about 7.9:1 on the card) and body text; #43377F
 * while hovered or pressed (about 8.3:1 with the text), plus PRESS_SHRINK.
 */
export const SECONDARY_PILL =
  'rounded-full border-2 border-[#C9B6FF] bg-transparent px-4 min-h-11 text-sm font-semibold text-[#EDE7FF] ' +
  FOCUS_RING +
  ' hover:bg-[#43377F] active:bg-[#43377F] ' +
  PRESS_SHRINK

/** Card box without its shadow; the shadow is the only part the highlight changes. */
const CARD_SHELL =
  'rounded-2xl bg-[#2B2257] p-4 [overflow-wrap:anywhere] transition-shadow motion-reduce:transition-none'

/** Rounded task card; long words wrap instead of widening the page. */
export const CARD = CARD_SHELL + ' shadow-md'

/**
 * The same card while its Scene_Ghost was tapped: a lavender glow in place of
 * the drop shadow (GT-07 Requirement 8.7). A separate string, so the two
 * shadows never compete in one class list.
 */
export const CARD_HIGHLIGHTED = CARD_SHELL + ' shadow-[0_0_0_3px_#C9B6FF,0_0_18px_#C9B6FF]'

/**
 * Round check circle that completes an Open_Task (GT-07 D31): a 44 x 44 px
 * hit area with the focus ring around a 26 px ring. `group` lets CHECK_MARK
 * brighten on hover and keyboard focus.
 */
export const CHECK_CIRCLE =
  'group grid size-11 shrink-0 cursor-pointer place-items-center rounded-full ' + FOCUS_RING

/** Check mark inside CHECK_CIRCLE: a hint at 35% opacity, full on hover and focus. */
export const CHECK_MARK =
  'opacity-35 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ' +
  'motion-reduce:transition-none'

/** Text and date inputs with a lavender border, 3:1 against the dialog (D22). */
export const INPUT =
  'w-full rounded-xl border border-[#C9B6FF] bg-[#171230] px-3 min-h-11 text-[#EDE7FF] ' +
  '[color-scheme:dark] disabled:opacity-60 ' +
  FOCUS_RING

/** Round "+" button fixed at the bottom centre, above the safe area. */
export const ADD_BUTTON =
  'fixed left-1/2 -translate-x-1/2 bottom-[calc(1rem+env(safe-area-inset-bottom))] ' +
  'size-16 rounded-full bg-[#FF8A2B] text-4xl font-bold text-[#3A2028] shadow-lg ' +
  FOCUS_RING +
  ' ' +
  PRESS

/**
 * Modal dialog box. `gt-dialog` fades it and its backdrop in on open
 * (GT-10 D25, src/index.css). `m-auto` restores the browser's centring,
 * which the Tailwind preflight removes with `margin: 0` on every element.
 */
export const DIALOG =
  'gt-dialog m-auto w-[min(100%_-_2rem,28rem)] rounded-2xl bg-[#2B2257] p-5 text-[#EDE7FF] ' +
  'backdrop:bg-[#171230]/80'
