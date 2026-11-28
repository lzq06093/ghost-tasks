// GT-10d: primary buttons keep the pumpkin pill, secondary buttons use the
// outline pill, and the Complete ring is mint. Checks the background class
// only, so the rest of the class strings can change freely.
import { act, createElement } from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { DAY_MS, addTask, createInitialState } from '../domain/index.ts'
import { StateProvider, toLocalInstant } from '../state/index.ts'
import type { ClockSource } from '../state/index.ts'
import { memoryStorage, mount } from '../state/test-support.ts'
import type { Mounted } from '../state/test-support.ts'
import App from '../App.tsx'
import { buttonNamed, installDialogPolyfill } from './test-dom.ts'

const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const fakeClock: ClockSource = { now: () => FAKE_MS }
const TITLE = 'Read chapter 4'
const PUMPKIN_BG = 'bg-[#FF8A2B]'
const OUTLINE_BG = 'bg-transparent'

let mounted: Mounted | null = null

function renderApp(): HTMLElement {
  const before = toLocalInstant(FAKE_MS - DAY_MS)
  const state = addTask(
    createInitialState(before),
    { id: 't1', title: TITLE, subject: '', dueAt: toLocalInstant(FAKE_MS + DAY_MS) },
    before,
  )
  const storage = memoryStorage([['ghost-tasks:v1', JSON.stringify(state)]])
  mounted = mount(createElement(StateProvider, { clock: fakeClock, storage }, createElement(App)))
  return mounted.container
}

function click(element: HTMLElement): void {
  act(() => {
    element.click()
  })
}

function openDialog(): HTMLDialogElement {
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
  if (dialog === null) throw new Error('no open dialog')
  return dialog
}

function expectPrimary(button: HTMLButtonElement): void {
  expect(button.classList.contains(PUMPKIN_BG)).toBe(true)
  expect(button.classList.contains(OUTLINE_BG)).toBe(false)
}

function expectSecondary(button: HTMLButtonElement): void {
  expect(button.classList.contains(OUTLINE_BG)).toBe(true)
  expect(button.classList.contains(PUMPKIN_BG)).toBe(false)
}

beforeAll(() => {
  installDialogPolyfill()
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
})

describe('button roles (GT-10d)', () => {
  it('Task_Card: Edit and Delete are secondary; the Add_Button stays pumpkin', () => {
    const root = renderApp()
    expectSecondary(buttonNamed(root, `Edit ${TITLE}`))
    expectSecondary(buttonNamed(root, `Delete ${TITLE}`))
    expect(buttonNamed(root, 'Add task').classList.contains(PUMPKIN_BG)).toBe(true)
  })

  it('Task_Form: Cancel is secondary and Save is primary', () => {
    const root = renderApp()
    click(buttonNamed(root, `Edit ${TITLE}`))
    const dialog = openDialog()
    expectSecondary(buttonNamed(dialog, 'Cancel'))
    expectPrimary(buttonNamed(dialog, 'Save'))
  })

  it('Delete_Dialog: Cancel is secondary and Delete is primary', () => {
    const root = renderApp()
    click(buttonNamed(root, `Delete ${TITLE}`))
    const dialog = openDialog()
    expectSecondary(buttonNamed(dialog, 'Cancel'))
    expectPrimary(buttonNamed(dialog, 'Delete'))
  })

  it('the Complete ring and its check mark are drawn in mint #9FF0D0', () => {
    const root = renderApp()
    const svg = buttonNamed(root, `Complete ${TITLE}`).querySelector('svg')
    if (svg === null) throw new Error('no check ring')
    const strokes = Array.from(svg.querySelectorAll('circle, path')).map((el) => el.getAttribute('stroke'))
    expect(strokes).toStrictEqual(['#9FF0D0', '#9FF0D0'])
  })
})
