// Animation clock and the shared frame loop for Ghost_Figures (GT-07 D15, D16).
//
// One requestAnimationFrame loop serves every live figure. Subscribers get
// the frame time in ms and write SVG attributes through refs, so React never
// re-renders per frame. The loop:
// - runs at most about 30 frames per second;
// - runs only while the page is visible and at least one subscriber is on
//   screen (IntersectionObserver; a subscriber counts as on screen when the
//   API is missing);
// - shows the first-render still frame when requestAnimationFrame is missing;
// - calls each subscriber inside try/catch and drops one that throws, so one
//   broken figure cannot stop the others.
// While AnimationClockContext is frozen, no subscriber is registered: each one
// is called once with `frozenAt` instead.

import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'

export interface AnimationClock {
  /**
   * Animation time in ms at which every figure is frozen, for screenshots and
   * tests. null means live time.
   */
  readonly frozenAt: number | null
}

export const AnimationClockContext = createContext<AnimationClock>({ frozenAt: null })

/** Called with the animation time in ms. */
export type FrameCallback = (t: number) => void

interface Subscriber {
  readonly callback: RefObject<FrameCallback>
  readonly element: Element | null
  /** False while the element is reported off screen. */
  onScreen: boolean
}

/** Frame interval for about 30 fps, less a little slack for display timing jitter. */
const FRAME_MS = 1000 / 30 - 2

/** Start animating figures a little before they scroll into view. */
const OBSERVER_MARGIN = '64px'

const subscribers = new Set<Subscriber>()
const byElement = new Map<Element, Set<Subscriber>>()
let observer: IntersectionObserver | null = null
let frameId: number | null = null
let lastFrameAt = Number.NEGATIVE_INFINITY
let listening = false

function canAnimate(): boolean {
  return typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function'
}

function pageVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible'
}

function anyOnScreen(): boolean {
  for (const s of subscribers) {
    if (s.onScreen) {
      return true
    }
  }
  return false
}

function shouldRun(): boolean {
  return pageVisible() && anyOnScreen()
}

function stopLoop(): void {
  if (frameId !== null) {
    cancelAnimationFrame(frameId)
    frameId = null
  }
}

function startLoop(): void {
  if (frameId === null && canAnimate() && shouldRun()) {
    frameId = requestAnimationFrame(tick)
  }
}

function tick(now: number): void {
  frameId = null
  if (!shouldRun()) {
    return
  }
  frameId = requestAnimationFrame(tick)
  if (now - lastFrameAt < FRAME_MS) {
    return
  }
  lastFrameAt = now
  for (const s of [...subscribers]) {
    if (s.onScreen && subscribers.has(s)) {
      try {
        s.callback.current(now)
      } catch {
        removeSubscriber(s)
      }
    }
  }
}

function onVisibilityChange(): void {
  if (pageVisible()) {
    startLoop()
  } else {
    stopLoop()
  }
}

function onIntersection(entries: readonly IntersectionObserverEntry[]): void {
  for (const entry of entries) {
    for (const s of byElement.get(entry.target) ?? []) {
      s.onScreen = entry.isIntersecting
    }
  }
  if (shouldRun()) {
    startLoop()
  } else {
    stopLoop()
  }
}

function observe(s: Subscriber): void {
  if (s.element === null || typeof IntersectionObserver !== 'function') {
    return
  }
  observer ??= new IntersectionObserver(onIntersection, { rootMargin: OBSERVER_MARGIN })
  let set = byElement.get(s.element)
  if (set === undefined) {
    set = new Set()
    byElement.set(s.element, set)
    observer.observe(s.element)
  }
  set.add(s)
}

function unobserve(s: Subscriber): void {
  if (s.element === null) {
    return
  }
  const set = byElement.get(s.element)
  if (set === undefined) {
    return
  }
  set.delete(s)
  if (set.size === 0) {
    byElement.delete(s.element)
    observer?.unobserve(s.element)
  }
}

function addSubscriber(s: Subscriber): void {
  subscribers.add(s)
  observe(s)
  if (!listening && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange)
    listening = true
  }
  startLoop()
}

function removeSubscriber(s: Subscriber): void {
  if (!subscribers.delete(s)) {
    return
  }
  unobserve(s)
  if (subscribers.size === 0) {
    stopLoop()
    if (listening) {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      listening = false
    }
    observer?.disconnect()
    observer = null
  } else if (!shouldRun()) {
    stopLoop()
  }
}

/** Number of registered live subscribers (for tests of the still modes). */
export function animationSubscriberCount(): number {
  return subscribers.size
}

/**
 * Calls `callback` with the animation time once per loop frame while
 * `enabled`. `target` is the element whose visibility pauses the work; when
 * absent the subscriber always counts as on screen. With a frozen clock the
 * callback runs once with `frozenAt`. The latest callback is always used, so
 * it may close over fresh props.
 */
export function useAnimationFrame(
  callback: FrameCallback,
  enabled: boolean,
  target?: RefObject<Element | null>,
): void {
  const { frozenAt } = useContext(AnimationClockContext)
  const latest = useRef<FrameCallback>(callback)
  useLayoutEffect(() => {
    latest.current = callback
  })

  useEffect(() => {
    if (!enabled) {
      return undefined
    }
    if (frozenAt !== null) {
      try {
        latest.current(frozenAt)
      } catch {
        // A broken frame leaves the first-render frame in place.
      }
      return undefined
    }
    if (!canAnimate()) {
      return undefined
    }
    const s: Subscriber = { callback: latest, element: target?.current ?? null, onScreen: true }
    addSubscriber(s)
    return () => removeSubscriber(s)
  }, [enabled, frozenAt, target])
}
