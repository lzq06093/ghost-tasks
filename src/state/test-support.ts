// Test support for state and UI tests (D10). Not exported from the state
// barrel, so it is never bundled. Contains no JSX.

import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { StorageLike } from '../storage/index.ts'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

// Tells React 19 that updates are wrapped in act, so it does not warn.
globalThis.IS_REACT_ACT_ENVIRONMENT = true

export interface Mounted {
  readonly container: HTMLElement
  rerender(element: ReactNode): void
  unmount(): void
}

/** Renders `element` into a new container appended to document.body, inside act. */
export function mount(element: ReactNode): Mounted {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  return {
    container,
    rerender(next: ReactNode): void {
      act(() => {
        root.render(next)
      })
    },
    unmount(): void {
      act(() => {
        root.unmount()
      })
      container.remove()
    },
  }
}

export interface MemoryStorage extends StorageLike {
  /** Number of getItem calls so far, including failed ones. */
  readonly getItemCalls: number
  /** Number of setItem calls so far. */
  readonly setItemCalls: number
  /** Reads the stored text for `key` without counting a call. */
  peek(key: string): string | null
}

export interface MemoryStorageOptions {
  /** When true, every getItem call throws. */
  readonly failGet?: boolean
}

/** A StorageLike over a Map, with call counters. */
export function memoryStorage(
  entries: Iterable<readonly [string, string]> = [],
  options: MemoryStorageOptions = {},
): MemoryStorage {
  const store = new Map<string, string>(entries)
  let getItemCalls = 0
  let setItemCalls = 0

  return {
    get getItemCalls(): number {
      return getItemCalls
    },
    get setItemCalls(): number {
      return setItemCalls
    },
    getItem(key: string): string | null {
      getItemCalls++
      if (options.failGet === true) throw new Error('memoryStorage: getItem failed')
      return store.get(key) ?? null
    },
    setItem(key: string, value: string): void {
      setItemCalls++
      store.set(key, value)
    },
    removeItem(key: string): void {
      store.delete(key)
    },
    peek(key: string): string | null {
      return store.get(key) ?? null
    },
  }
}
