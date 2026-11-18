/**
 * Ghost figure geometry (GT-07, design "Ghost geometry" and "Chains").
 *
 * Pure module: every value is in figure units of the viewBox `0 0 120 160`
 * (the Wraith dissolve overlay extends it to `0 0 120 190`). It imports
 * nothing, reads no browser API and has no randomness.
 */

export interface Point {
  readonly x: number
  readonly y: number
}

/** Axis-aligned box in figure units. */
export interface Box {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

/** One cubic segment of the outline, starting at the previous segment's end. */
export interface Cubic {
  readonly c1: Point
  readonly c2: Point
  readonly to: Point
}

export interface Outline {
  readonly start: Point
  readonly segments: readonly Cubic[]
}

/** Face expressions (requirements 4.2, 4.3). */
export type Expression = 'shy' | 'pout' | 'angry' | 'oh' | 'huff' | 'happy' | 'calm' | 'panic'

export const EXPRESSIONS: readonly Expression[] = [
  'shy',
  'pout',
  'angry',
  'oh',
  'huff',
  'happy',
  'calm',
  'panic',
]

function p(x: number, y: number): Point {
  return { x, y }
}

/** The round head: the outline's head arc follows this circle. */
export const HEAD = { cx: 60, cy: 96, r: 30 } as const

/** y of the outline's top point (the head top, where the flame starts). */
export const HEAD_TOP_Y = 64

/** Point the three Body_Layers and the pulse scale about (design P0). */
export const BODY_PIVOT: Point = p(58, 118)

/** Index of the outline segment that ends at the tail tip (the only corner). */
export const TAIL_SEGMENT = 2

/**
 * The body outline, clockwise from the head top. `sway` moves the tail tip
 * by `sway` units in x and its two neighbouring control points by 2·sway/3,
 * so every joint except the tip stays smooth.
 */
export function bodyOutline(sway: number): Outline {
  const m = (2 * sway) / 3
  // A round bun: long vertical handles keep the sides full from above the
  // eyes down to the hands, and long flat handles at the top round the
  // shoulders, so the head still narrows smoothly into the flame base and
  // the tail tip stays the only corner. The widest point (x 30 to 90) sits
  // at eye level; it cannot grow, because Property 3 needs the neighbour's
  // eyes clear at the 328 px column pitch (47.3 units: 30 + 17.1 eye half
  // span leaves 0.2 units).
  return {
    start: p(60, HEAD_TOP_Y),
    segments: [
      { c1: p(72, HEAD_TOP_Y), c2: p(90, 79), to: p(90, 101) },
      { c1: p(90, 117), c2: p(82.5, 125), to: p(65, 132) },
      { c1: p(57.5, 135), c2: p(50 + m, 139), to: p(42 + sway, 146) },
      { c1: p(44 + m, 139), c2: p(40, 133), to: p(36.5, 128) },
      { c1: p(31.95, 121.5), c2: p(30, 117), to: p(30, 101) },
      { c1: p(30, 79), c2: p(48, HEAD_TOP_Y), to: p(60, HEAD_TOP_Y) },
    ],
  }
}

function num(n: number): string {
  return String(Math.round(n * 100) / 100)
}

function pt(q: Point): string {
  return `${num(q.x)} ${num(q.y)}`
}

/** SVG path data of the body outline for a given tail sway. */
export function bodyPath(sway: number): string {
  const o = bodyOutline(sway)
  const parts = [`M${pt(o.start)}`]
  for (const s of o.segments) {
    parts.push(`C${pt(s.c1)} ${pt(s.c2)} ${pt(s.to)}`)
  }
  return `${parts.join(' ')} Z`
}

function cubicAt(a: Point, s: Cubic, t: number): Point {
  const u = 1 - t
  const w0 = u * u * u
  const w1 = 3 * u * u * t
  const w2 = 3 * u * t * t
  const w3 = t * t * t
  return p(
    w0 * a.x + w1 * s.c1.x + w2 * s.c2.x + w3 * s.to.x,
    w0 * a.y + w1 * s.c1.y + w2 * s.c2.y + w3 * s.to.y,
  )
}

/** The rest-pose outline flattened into a closed polygon. */
const BODY_POLYGON: readonly Point[] = (() => {
  const o = bodyOutline(0)
  const out: Point[] = []
  let from = o.start
  for (const s of o.segments) {
    for (let i = 0; i < 48; i += 1) {
      out.push(cubicAt(from, s, i / 48))
    }
    from = s.to
  }
  return out
})()

/** True when (x, y) lies inside the rest-pose body outline (ray casting). */
export function insideBody(x: number, y: number): boolean {
  let inside = false
  const n = BODY_POLYGON.length
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const a = BODY_POLYGON[i]
    const b = BODY_POLYGON[j]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

// ---------------------------------------------------------------------------
// Face
// ---------------------------------------------------------------------------

/** Padding added around face shapes for the line width. */
const FACE_PAD = 1

function eyeBoxes(rx: number, ry: number): readonly [Box, Box] {
  const box = (cx: number): Box => ({
    x0: cx - rx - FACE_PAD,
    y0: 100 - ry - FACE_PAD,
    x1: cx + rx + FACE_PAD,
    y1: 100 + ry + FACE_PAD,
  })
  return [box(48.5), box(71.5)]
}

/** Closed-eye arcs from x 44 to 53 (mirrored on the right) between yTop and yBottom. */
function arcEyeBoxes(yTop: number, yBottom: number): readonly [Box, Box] {
  return [
    { x0: 44 - FACE_PAD, y0: yTop - FACE_PAD, x1: 53 + FACE_PAD, y1: yBottom + FACE_PAD },
    { x0: 67 - FACE_PAD, y0: yTop - FACE_PAD, x1: 76 + FACE_PAD, y1: yBottom + FACE_PAD },
  ]
}

function mouthBox(x0: number, y0: number, x1: number, y1: number): Box {
  return { x0: x0 - FACE_PAD, y0: y0 - FACE_PAD, x1: x1 + FACE_PAD, y1: y1 + FACE_PAD }
}

/** Open eye radii (design face table); rx 4.6, ry 6.2 unless listed. */
export const EYE_RADII = {
  normal: { rx: 4.6, ry: 6.2 },
  oh: { rx: 5.4, ry: 7.2 },
  panic: { rx: 5.6, ry: 7.4 },
} as const

const NORMAL_EYES = eyeBoxes(EYE_RADII.normal.rx, EYE_RADII.normal.ry)

/**
 * Face anchors and the boxes every Expression's eyes and mouth stay inside
 * (stroke included). GhostFace draws inside these boxes; chains and
 * neighbouring ghosts must not touch them.
 */
export const FACE = {
  eyes: [p(48.5, 100), p(71.5, 100)] as const,
  mouth: p(60, 110),
  blush: [p(41, 108), p(79, 108)] as const,
  eyeBoxes: {
    shy: NORMAL_EYES,
    pout: NORMAL_EYES,
    angry: NORMAL_EYES,
    huff: NORMAL_EYES,
    oh: eyeBoxes(EYE_RADII.oh.rx, EYE_RADII.oh.ry),
    panic: eyeBoxes(EYE_RADII.panic.rx, EYE_RADII.panic.ry),
    happy: arcEyeBoxes(96, 101),
    calm: arcEyeBoxes(99, 103),
  } satisfies Record<Expression, readonly [Box, Box]>,
  mouthBoxes: {
    // Quadratic mouths reach halfway from their ends to the control point.
    shy: mouthBox(55, 108, 65, 111),
    pout: mouthBox(55, 110, 65, 112),
    angry: mouthBox(53, 108, 67, 112),
    oh: mouthBox(57.4, 108.4, 62.6, 113.6),
    huff: mouthBox(55, 109, 65, 112),
    happy: mouthBox(53, 107, 67, 112),
    calm: mouthBox(56, 109, 64, 110.5),
    panic: mouthBox(54, 107, 66, 114),
  } satisfies Record<Expression, Box>,
} as const

/**
 * Hands: small ovals at the lower sides, tilted outwards. Each centre sits
 * just inside the body edge at y 116 (left edge x 31.1, right edge x 86.6),
 * so the oval overlaps the outline and its inner end tucks under the middle
 * layer. The right side of the body is narrower there than the left one,
 * so the hands are not mirror images in x.
 */
export const HANDS = [
  { cx: 32.5, cy: 116, rx: 4, ry: 5.5, rotate: -35 },
  { cx: 85.5, cy: 116, rx: 4, ry: 5.5, rotate: 35 },
] as const

// ---------------------------------------------------------------------------
// Chains (Wraith dissolve, D26)
// ---------------------------------------------------------------------------

/** A front band: a quadratic curve whose middle bows `bow` units downwards. */
export interface ChainBand {
  readonly from: Point
  readonly to: Point
  readonly bow: number
}

export interface Chain {
  /** Which half of the crack the chain is born in. */
  readonly side: 'left' | 'right'
  /** Birth point on the crack line (CRACK_Y). */
  readonly birth: Point
  /** End of the straight approach segment, drawn behind the body. */
  readonly approachEnd: Point
  /** The band drawn in front of the body. */
  readonly band: ChainBand
}

/**
 * Overlay y of the crack line (the middle of the crack). The design's y 170
 * lies below the scene bottom for a front-row Wraith (its head centre sits
 * about 62 units above the bottom, so the bottom is near y 158), and the
 * crack would never be seen. y 151 keeps the crack 5 units below the tail tip
 * (y 146) and inside the scene for every front-row slot (task 9.3).
 */
export const CRACK_Y = 151

/** Chain link sizes: ring ellipse, edge-on bar, spacing and stroke width. */
export const LINK = {
  step: 3.6,
  ringRx: 2.6,
  ringRy: 1.7,
  barW: 4,
  barH: 1.2,
  stroke: 1,
} as const

/**
 * The four chains in launch order (staggered by 0.1 s). L1 and R1 form the
 * chin X, L2 and R2 the forehead X.
 */
export const CHAINS: readonly Chain[] = [
  {
    side: 'left',
    birth: p(40, CRACK_Y),
    approachEnd: p(72, 128),
    band: { from: p(40, 125), to: p(84, 112), bow: 2 },
  },
  {
    side: 'right',
    birth: p(76, CRACK_Y),
    approachEnd: p(36, 113),
    band: { from: p(70, 127), to: p(34, 110), bow: 2 },
  },
  {
    side: 'left',
    birth: p(50, CRACK_Y),
    approachEnd: p(80, 116),
    band: { from: p(37, 86), to: p(73, 74), bow: 2 },
  },
  {
    side: 'right',
    birth: p(66, CRACK_Y),
    approachEnd: p(44, 127),
    band: { from: p(83, 86), to: p(47, 74), bow: 2 },
  },
]

export const CHAIN_BANDS: readonly ChainBand[] = CHAINS.map((c) => c.band)

/** A chain's straight approach from its birth to its end behind the body, as a band with no bow. */
export function approachBand(chain: Chain): ChainBand {
  return { from: chain.birth, to: chain.approachEnd, bow: 0 }
}

/** Control point of a band's quadratic curve. */
export function bandControl(band: ChainBand): Point {
  return p((band.from.x + band.to.x) / 2, (band.from.y + band.to.y) / 2 + 2 * band.bow)
}

/** Point on a band at curve parameter t in [0, 1]. */
export function bandAt(band: ChainBand, t: number): Point {
  const c = bandControl(band)
  const u = 1 - t
  return p(
    u * u * band.from.x + 2 * u * t * c.x + t * t * band.to.x,
    u * u * band.from.y + 2 * u * t * c.y + t * t * band.to.y,
  )
}

/** SVG path data of a band (for debugging and the overlay outline). */
export function bandPath(band: ChainBand): string {
  return `M${pt(band.from)} Q${pt(bandControl(band))} ${pt(band.to)}`
}

export interface ChainLink {
  readonly x: number
  readonly y: number
  /** Rotation in degrees, along the band's tangent. */
  readonly angle: number
  readonly kind: 'ring' | 'bar'
}

const BAND_SAMPLES = 240

/**
 * Links along a band every LINK.step units of arc length, starting half a
 * step in from each end, rotated to the tangent and alternating ring and bar.
 */
export function chainLinks(band: ChainBand): readonly ChainLink[] {
  const pts: Point[] = []
  const lengths: number[] = [0]
  for (let i = 0; i <= BAND_SAMPLES; i += 1) {
    pts.push(bandAt(band, i / BAND_SAMPLES))
    if (i > 0) {
      const a = pts[i - 1]
      const b = pts[i]
      lengths.push(lengths[i - 1] + Math.hypot(b.x - a.x, b.y - a.y))
    }
  }
  const total = lengths[BAND_SAMPLES]
  const links: ChainLink[] = []
  let seg = 1
  for (let s = LINK.step / 2; s <= total - LINK.step / 2 + 1e-9; s += LINK.step) {
    while (seg < BAND_SAMPLES && lengths[seg] < s) {
      seg += 1
    }
    const a = pts[seg - 1]
    const b = pts[seg]
    const span = lengths[seg] - lengths[seg - 1]
    const f = span > 0 ? (s - lengths[seg - 1]) / span : 0
    links.push({
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      kind: links.length % 2 === 0 ? 'ring' : 'bar',
    })
  }
  return links
}
