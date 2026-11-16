// Test-only DOM helpers (D20). jsdom has an empty HTMLDialogElement: it
// reflects `open` but has no showModal, close or returnValue. Only test files
// import this module; the scan test checks that no production file does.

import { act } from 'react'

const returnValues = new WeakMap<HTMLDialogElement, string>()

/**
 * Adds showModal, close and returnValue to HTMLDialogElement.prototype when
 * showModal is missing. Does nothing in an environment that has them.
 */
export function installDialogPolyfill(): void {
  const proto = HTMLDialogElement.prototype
  if (typeof proto.showModal === 'function') return

  Object.defineProperty(proto, 'returnValue', {
    configurable: true,
    get(this: HTMLDialogElement): string {
      return returnValues.get(this) ?? ''
    },
    set(this: HTMLDialogElement, value: string): void {
      returnValues.set(this, String(value))
    },
  })

  proto.showModal = function showModal(this: HTMLDialogElement): void {
    if (!this.isConnected) {
      throw new DOMException('showModal: dialog is not connected', 'InvalidStateError')
    }
    // Stricter than browsers, which ignore a second call on an open modal
    // dialog: throwing here makes a missing `open` guard visible in tests.
    if (this.open) {
      throw new DOMException('showModal: dialog is already open', 'InvalidStateError')
    }
    this.setAttribute('open', '')
  }

  proto.close = function close(this: HTMLDialogElement, returnValue?: string): void {
    if (!this.open) return
    if (returnValue !== undefined) this.returnValue = returnValue
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

/** Escape as the browser does it: a cancelable `cancel`, then close() unless prevented. */
export function pressEscape(dialog: HTMLDialogElement): void {
  act(() => {
    const notPrevented = dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    if (notPrevented) dialog.close()
  })
}

/** Sets the value through the native setter, so React sees it, then fires a bubbling `input`. */
export function typeInto(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  if (setter === undefined) throw new Error('typeInto: no native value setter')
  act(() => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Accessible name of a button: aria-label if present, else its trimmed text. */
function buttonName(button: HTMLButtonElement): string {
  const label = button.getAttribute('aria-label')
  if (label !== null) return label.trim()
  return (button.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/** The one button under `root` whose accessible name is `name`; throws otherwise. */
export function buttonNamed(root: ParentNode, name: string): HTMLButtonElement {
  const buttons = Array.from(root.querySelectorAll('button'))
  const matches = buttons.filter((button) => buttonName(button) === name)
  if (matches.length !== 1) {
    const names = buttons.map(buttonName).join(', ')
    throw new Error(`buttonNamed: ${matches.length} buttons named "${name}" (found: ${names})`)
  }
  return matches[0]
}
