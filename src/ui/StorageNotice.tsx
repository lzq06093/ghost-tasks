// Storage_Notice (GT-09, Requirement 1, D1, D3, D4, D15, D16): the one line
// below the heading that reports a storage problem. Reads the State_Context,
// maps Load_Result and Save_Result to plain values and lets the pure helper
// pick the text. No dismiss control and no timer: each notice ends by itself
// at the next successful save or the next load (D4).

import type { JSX } from 'react'
import { useAppState } from '../state/index.ts'
import { storageNoticeText } from './storage-notice.ts'

/**
 * Body text #EDE7FF on card #2B2257 (about 11.9:1) with a lavender border,
 * not blush, which means "overdue" (D16). `overflow-wrap:anywhere` keeps the
 * full backup key inside 360 px (1.7).
 */
const NOTICE =
  'mt-3 rounded-2xl border border-[#C9B6FF] bg-[#2B2257] px-4 py-3 text-sm text-[#EDE7FF] ' +
  '[overflow-wrap:anywhere]'

export function StorageNotice(): JSX.Element {
  const { loadResult, saveResult, savingPausedForDemo } = useAppState()
  const text = storageNoticeText(
    loadResult.kind,
    loadResult.kind === 'recovered' ? loadResult.backupKey : null,
    saveResult !== null && !saveResult.ok,
    savingPausedForDemo,
  )

  // The polite region is always present, so a later save failure is
  // announced; it has no padding or margin, so with no text it takes no
  // space (1.7, 1.8).
  return (
    <div role="status" data-slot="storage-notice">
      {text !== '' && <p className={NOTICE}>{text}</p>}
    </div>
  )
}
