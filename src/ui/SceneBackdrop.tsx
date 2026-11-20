// Backdrop of the Graveyard_Scene (GT-07 design "Scene", Requirements 1.3 to
// 1.6): night sky, stars, moon, two hills and three tombstones in one
// aria-hidden SVG. It carries no information of its own; the ghosts in
// front of it do.
//
// D33: the root SVG has no viewBox and fills the scene box. The sky is a
// rectangle with a vertical gradient over the whole box. The moon and stars
// sit in a nested 400 x 300 viewport anchored to the top
// (`xMidYMin slice`), and the hills and tombstones in a nested 400 x 300
// viewport anchored to the bottom (`xMidYMax slice`). One bottom-anchored
// viewBox for everything would crop the moon away in the wide one-row scene
// (544 x 300 px scales the viewBox by 1.36 and cuts 79 units off the top).
//
// D35: the tombstones stand at x 50, 167 and 290 instead of the design's
// 70, 214 and 330. In the one-row scene those land near the slot columns 0,
// 2 and 4 (41, 137 and 238 px at 328 px wide; 68, 227 and 394 px at 544 px),
// which the first three ghosts (columns 3, 1 and 5) leave free. At the
// design's positions the second and third tombstones sat behind the first
// and third ghosts, so the three-ghost main screen showed only one of them
// (checkpoint 8 screenshots).
//
// Stars twinkle by CSS (gt-sky-star in src/index.css); every value here is a
// fixed constant, so the backdrop needs no randomness.

import { useId } from 'react'
import type { CSSProperties, JSX } from 'react'

interface SkyStar {
  readonly cx: number
  readonly cy: number
  readonly r: number
  /** Twinkle period, 2 to 4 s. */
  readonly durationMs: number
  /** Negative delay, so the stars twinkle out of step. */
  readonly delayMs: number
}

/** 11 small stars in the upper sky, clear of the moon and inside x 40..360. */
const STARS: readonly SkyStar[] = [
  { cx: 48, cy: 44, r: 1.2, durationMs: 2600, delayMs: -400 },
  { cx: 92, cy: 90, r: 0.9, durationMs: 3400, delayMs: -1900 },
  { cx: 128, cy: 36, r: 1.5, durationMs: 2200, delayMs: -1200 },
  { cx: 168, cy: 72, r: 1, durationMs: 3800, delayMs: -2600 },
  { cx: 206, cy: 34, r: 1.3, durationMs: 2900, delayMs: -700 },
  { cx: 242, cy: 92, r: 0.8, durationMs: 3200, delayMs: -2100 },
  { cx: 278, cy: 44, r: 1.1, durationMs: 2400, delayMs: -1500 },
  { cx: 62, cy: 134, r: 0.8, durationMs: 3600, delayMs: -300 },
  { cx: 150, cy: 124, r: 1.2, durationMs: 2700, delayMs: -2400 },
  { cx: 300, cy: 130, r: 1, durationMs: 3000, delayMs: -1000 },
  { cx: 352, cy: 124, r: 1.4, durationMs: 2100, delayMs: -1700 },
]

const MOON = { cx: 338, cy: 58, r: 24, glowR: 46 } as const

/** Two faint lavender craters (docs/visual-design.md section 10). */
const CRATERS: readonly { readonly cx: number; readonly cy: number; readonly r: number }[] = [
  { cx: 330, cy: 51, r: 5 },
  { cx: 347, cy: 66, r: 3.5 },
]

/** Back hill, lighter (#241C4A), and front hill, darker (#171230 at 0.7). */
const BACK_HILL =
  'M0 214 C40 196 96 192 150 206 C196 218 236 222 280 208 C320 195 364 190 400 198 L400 300 L0 300 Z'
const FRONT_HILL =
  'M0 258 C56 242 118 240 176 252 C232 264 292 266 342 252 C364 246 384 244 400 246 L400 300 L0 300 Z'

/**
 * Tombstones: x centre, width, height and base. Each stands in front of the
 * back hill with its top below the back hill line, so it shows against the
 * hill, and the front hill covers its base. The x values sit between the
 * columns of the first three ghosts (D35).
 */
const TOMBSTONES: readonly { readonly x: number; readonly w: number; readonly h: number; readonly base: number }[] = [
  { x: 50, w: 20, h: 28, base: 256 },
  { x: 167, w: 24, h: 32, base: 260 },
  { x: 290, w: 18, h: 26, base: 268 },
]

/** A tombstone with a round top: straight sides, a half-circle cap. */
function tombstonePath(x: number, w: number, h: number, base: number): string {
  const r = w / 2
  const top = base - h
  return `M${x - r} ${base} L${x - r} ${top + r} A${r} ${r} 0 0 1 ${x + r} ${top + r} L${x + r} ${base} Z`
}

function starStyle(star: SkyStar): CSSProperties {
  return { '--gt-delay': `${star.delayMs}ms`, '--gt-dur': `${star.durationMs}ms` } as CSSProperties
}

export interface SceneBackdropProps {
  /**
   * Scene_Brightness, 0.5 to 1 (GT-08 Requirement 4.1). A black rect with
   * opacity 1 - brightness dims the backdrop only (D12); the ghosts are drawn
   * after this SVG, so they are never dimmed (4.2).
   */
  readonly brightness?: number
}

export function SceneBackdrop({ brightness = 1 }: SceneBackdropProps): JSX.Element {
  const base = `gt-sky-${useId().replace(/[^A-Za-z0-9]/g, '-')}`
  const skyId = `${base}-sky`
  const moonGlowId = `${base}-moon-glow`

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="absolute inset-0 block size-full"
      width="100%"
      height="100%"
    >
      <defs>
        {/* Top to the horizon: the hill line sits at about 62 to 70% of the box. */}
        <linearGradient id={skyId} x1={0} y1={0} x2={0} y2={1}>
          <stop offset={0} stopColor="#171230" />
          <stop offset={0.4} stopColor="#241C4A" />
          <stop offset={0.7} stopColor="#3A2E73" />
        </linearGradient>
        <radialGradient id={moonGlowId}>
          <stop offset={0} stopColor="#FFF6E6" stopOpacity={0.45} />
          <stop offset={0.5} stopColor="#FFF6E6" stopOpacity={0.12} />
          <stop offset={1} stopColor="#FFF6E6" stopOpacity={0} />
        </radialGradient>
      </defs>

      <rect width="100%" height="100%" fill={`url(#${skyId})`} />

      <svg width="100%" height="100%" viewBox="0 0 400 300" preserveAspectRatio="xMidYMin slice">
        {STARS.map((star) => (
          <circle
            key={`${star.cx}-${star.cy}`}
            cx={star.cx}
            cy={star.cy}
            r={star.r}
            fill="#FFFFFF"
            opacity={0.7}
            className="gt-anim gt-sky-star"
            style={starStyle(star)}
          />
        ))}
        <circle cx={MOON.cx} cy={MOON.cy} r={MOON.glowR} fill={`url(#${moonGlowId})`} />
        <circle cx={MOON.cx} cy={MOON.cy} r={MOON.r} fill="#FFF6E6" />
        {CRATERS.map((c) => (
          <circle key={c.cx} cx={c.cx} cy={c.cy} r={c.r} fill="#C9B6FF" opacity={0.25} />
        ))}
      </svg>

      <svg width="100%" height="100%" viewBox="0 0 400 300" preserveAspectRatio="xMidYMax slice">
        <path d={BACK_HILL} fill="#241C4A" />
        {TOMBSTONES.map((t) => (
          <path key={t.x} d={tombstonePath(t.x, t.w, t.h, t.base)} fill="#3A2E73" />
        ))}
        <path d={FRONT_HILL} fill="#171230" opacity={0.7} />
      </svg>

      {/* Last child, so it dims everything above; the 600 ms fade runs in every mode (4.3, D12). */}
      <rect
        data-part="backdrop-dim"
        width="100%"
        height="100%"
        fill="#000000"
        pointerEvents="none"
        style={{ opacity: 1 - brightness, transition: 'opacity 600ms ease-out' }}
      />
    </svg>
  )
}
