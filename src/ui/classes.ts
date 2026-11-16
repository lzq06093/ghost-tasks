// Shared Tailwind class strings of the Task_Screen (design "Visual
// Specification", D19, D22). Kept as whole literals so Tailwind finds them.

/** Lavender focus ring for every focusable element (Requirement 10.1). */
export const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9B6FF]'

/** The one pumpkin pill button style, Cancel included (D19). */
export const PILL =
  'rounded-full bg-[#FF8A2B] px-4 min-h-11 text-sm font-semibold text-[#3A2028] ' + FOCUS_RING

/** Rounded task card; long words wrap instead of widening the page. */
export const CARD = 'rounded-2xl bg-[#2B2257] p-4 shadow-md [overflow-wrap:anywhere]'

/** Text and date inputs with a lavender border, 3:1 against the dialog (D22). */
export const INPUT =
  'w-full rounded-xl border border-[#C9B6FF] bg-[#171230] px-3 min-h-11 text-[#EDE7FF] ' +
  '[color-scheme:dark] disabled:opacity-60 ' +
  FOCUS_RING

/** Round "+" button fixed at the bottom centre, above the safe area. */
export const ADD_BUTTON =
  'fixed left-1/2 -translate-x-1/2 bottom-[calc(1rem+env(safe-area-inset-bottom))] ' +
  'size-16 rounded-full bg-[#FF8A2B] text-4xl font-bold text-[#3A2028] shadow-lg ' +
  FOCUS_RING

/**
 * Modal dialog box. `m-auto` restores the browser's centring, which the
 * Tailwind preflight removes with `margin: 0` on every element.
 */
export const DIALOG =
  'm-auto w-[min(100%_-_2rem,28rem)] rounded-2xl bg-[#2B2257] p-5 text-[#EDE7FF] ' +
  'backdrop:bg-[#171230]/80'
