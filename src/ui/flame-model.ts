// Pure flame and body-motion math for the Ghost_Figure (GT-07 design,
// section "Flame algorithm"). Every value is a function of the task seed, the
// tier parameters and the animation time t in milliseconds, so frames are
// deterministic for tests and screenshots (Requirement 5.11).
//
// This module imports nothing: the tier parameters come in as an argument,
// and the seeded hash is local because the plan's purity rule lets pure UI
// modules import only the domain barrel and ./format.ts.
//
// Coordinates are figure units in the viewBox 0 0 120 160: the head circle has
// centre (60, 96) and radius 30, and y grows downward.

/** The flame and pulse fields of a tier's parameters (a subset of TierParams). */
export interface FlameTier {
  /** Tongue counts per layer: outer, middle, inner. */
  readonly tongues: readonly [number, number, number]
  /** Flame height factor h. */
  readonly height: number
  /** Rise speed factor v. */
  readonly speed: number
  /** Pulse strength p, which scales the flame surge. */
  readonly pulse: number
  /** Body pulse period P in seconds. */
  readonly periodS: number
}

/** Body layer that carries a flame: 0 outer, 1 middle, 2 inner white core. */
export type FlameLayer = 0 | 1 | 2

/** A unit ellipse placed by translate(x y) rotate(angle) scale(rx ry). */
export interface FlameEllipse {
  readonly x: number
  readonly y: number
  /** Half width (w). */
  readonly rx: number
  /** Half length along the tongue axis (ℓ). */
  readonly ry: number
  /** Lean to the right of vertical, in degrees. */
  readonly angle: number
}

export interface TongueFrame extends FlameEllipse {
  /** Life cycle number k. */
  readonly cycle: number
  /** Age a in [0, 1) within the cycle. */
  readonly age: number
  /** Cycle position value u in [-1, 1): -1 left side, 0 middle, 1 right side. */
  readonly u: number
  /** Cycle height value r in [0, 1). */
  readonly r: number
  /** Birth point on the head arc. */
  readonly baseX: number
  readonly baseY: number
  /** Peak height H of this cycle. */
  readonly peak: number
  /** Break-off tip, or null for tongues without one and for the inner core. */
  readonly tip: FlameEllipse | null
}

/** Animation time of the still frame (Reduced_Motion, Busy_Mode, Card_Ghost). */
export const STILL_T = 1700

const HEAD_X = 60
const HEAD_Y = 96
const HEAD_R = 30
/** Half the head arc span on which tongues are born. */
const BASE_SPAN = 17
// Flame shape constants (tuned at the GT-07 static-ghost checkpoint). The
// highest point any flame ellipse reaches is bounded by the scene layout
// (Property 3: back-row faces and the scene top), so the tallest tongue is
// limited and the spread of heights between tongues is kept small.

/** Peak height of a middle tongue with r = 1, before the tier height factor. */
const PEAK_UNITS = 34
/** Share of the peak height that every tongue gets; r adds the rest. */
const PEAK_FLOOR = 0.75
/** How much shorter side tongues are: H falls by this share of u². */
const SIDE_DROP = 0.7
/** Rise curve: y = baseY - H·a^RISE_EXP. */
const RISE_EXP = 0.6
/** Tongue half width at birth and its thinning exponent. */
const TONGUE_WIDTH = 4.4
const THIN_EXP = 0.5
/** Tongue length over width at birth, and its growth with age. */
const LEN_BASE = 2.6
const LEN_GROWTH = 1.8
/** The bed dome over the head top (step 8). */
const BED_Y = 79
const BED_RX = 22
const BED_RY = 20
/**
 * Bed half-width of the middle layer (D67). At its 0.8 scale about P0 the
 * middle layer's dome reaches local x 35 to 85 above the brow line (core y
 * 89, local y 81.75), which needs rx 25.2; 26 covers it with a margin. Scaled
 * about P0 it stays inside the outer bed's box, so the envelope is unchanged.
 */
const MIDDLE_BED_RX = 26
// Break-off (step 7, tuned at the GT-07 living-flame checkpoint). At the
// split the tip pinches off the tongue's upper end: the tip keeps climbing
// and shrinks on its own, while the tongue below shrinks back to a shorter
// lick. The gap between them must grow past the gooey merge distance (about
// 3.5 units at blur 2) while the tip is still big enough to pass the alpha
// threshold (half width about 1.3), or no separate flame is ever seen.

/** Age at which a break-off tip pinches off its tongue. */
const TIP_SPLIT = 0.45
/** Climb of a break-off tip away from its anchor: TIP_CLIMB·H·√f at split progress f. */
const TIP_CLIMB = 0.32
/** Split progress at which the tip has shrunk to nothing. */
const TIP_LIFE = 0.5
/** Tip half width as a share of the tongue's; after the split, of the tongue's width at the split. */
const TIP_WIDTH = 0.8
/** Tip length over its half width. */
const TIP_LEN = 2.2
/** How the tip shrinks after the split: half width ∝ (1 - f/TIP_LIFE)^TIP_SHRINK_EXP. */
const TIP_SHRINK_EXP = 0.35
/** Split progress over which a tongue that lost its tip shrinks back. */
const RETRACT_SPAN = 0.2
/** Length over width that such a tongue shrinks back to; above Property 7's 2.2. */
const RETRACT_LEN = 2.3
const BODY_PULSE = 0.08
const SWAY_UNITS = 3
const BLINK_CLOSED_MS = 150
const FLOAT_AMPLITUDE_PX = 3

// --- Seeded hash ----------------------------------------------------------------

/** murmur3 32-bit finaliser. */
function fmix32(input: number): number {
  let h = input >>> 0
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** Stateless value in [0, 1) from a seed and a list of integers. */
function hash01(seed: number, ...ints: readonly number[]): number {
  let h = fmix32(seed)
  for (const n of ints) {
    h = fmix32(h ^ Math.imul(n | 0, 0x9e3779b1))
  }
  return h / 4294967296
}

// Channels keep the hash inputs of different quantities apart.
const CH_LIFE = 0
const CH_OFFSET = 1
const CH_U = 2
const CH_R = 3

// --- Pulse, sway, blink, float ---------------------------------------------------

/** Body pulse in [-1, 1]: sin(2π(t/1000 + φ)/P), φ seeded in [0, P). */
export function pulseAt(seed: number, tier: FlameTier, t: number): number {
  const phase = hash01(seed, 7) * tier.periodS
  return Math.sin((2 * Math.PI * (t / 1000 + phase)) / tier.periodS)
}

/** Body scale about the lower body, in [0.92, 1.08] (Requirement 5.9). */
export function bodyScaleAt(seed: number, tier: FlameTier, t: number): number {
  return 1 + BODY_PULSE * pulseAt(seed, tier, t)
}

/** Tail tip sway in figure units, in step with the pulse (Requirement 5.10). */
export function swayAt(seed: number, tier: FlameTier, t: number): number {
  return SWAY_UNITS * pulseAt(seed, tier, t)
}

/** Flame surge S, highest at the pulse peak: 1 + 0.18·p·max(0, pulse). */
export function surgeFor(tier: FlameTier, pulse: number): number {
  return 1 + 0.18 * tier.pulse * Math.max(0, pulse)
}

/** Blink interval in whole ms, seeded in [3000, 6000] (Requirement 4.4). */
export function blinkInterval(seed: number): number {
  return 3000 + Math.floor(3001 * hash01(seed, 9))
}

/** True while the eyes are closed: the first 150 ms of every blink interval. */
export function blinkClosed(seed: number, t: number): boolean {
  const interval = blinkInterval(seed)
  const shift = Math.floor(hash01(seed, 10) * interval)
  const phase = (((t + shift) % interval) + interval) % interval
  return phase < BLINK_CLOSED_MS
}

export interface FloatParams {
  /** The ghost moves between -amplitudePx and +amplitudePx. */
  readonly amplitudePx: number
  /** Seeded in [3000, 5000) ms (Requirement 2.7). */
  readonly durationMs: number
  /** Negative CSS delay, so neighbours are out of step. */
  readonly delayMs: number
}

/** CSS float of a Scene_Ghost: ±3 px over 3 to 5 s with a seeded phase. */
export function floatParams(seed: number): FloatParams {
  const durationMs = 3000 + 2000 * hash01(seed, 5)
  return { amplitudePx: FLOAT_AMPLITUDE_PX, durationMs, delayMs: -hash01(seed, 6) * durationMs }
}

// --- Flame tongues -----------------------------------------------------------------

/** Life cycle length T and offset o of one tongue, in ms (step 1). */
export function tongueLife(
  seed: number,
  tier: FlameTier,
  layer: FlameLayer,
  i: number,
): { readonly periodMs: number; readonly offsetMs: number } {
  const periodMs = (1000 * (0.75 + 0.45 * hash01(seed, layer, i, CH_LIFE))) / tier.speed
  return { periodMs, offsetMs: hash01(seed, layer, i, CH_OFFSET) * periodMs }
}

/** New position u in [-1, 1) and height r in [0, 1) for every cycle k (step 2). */
export function tongueCycle(
  seed: number,
  layer: FlameLayer,
  i: number,
  k: number,
): { readonly u: number; readonly r: number } {
  return { u: 2 * hash01(seed, layer, i, CH_U, k) - 1, r: hash01(seed, layer, i, CH_R, k) }
}

/** Peak height H: tall in the middle, short at the sides (step 4, Requirement 5.5). */
export function peakHeight(tier: FlameTier, u: number, r: number, surge: number): number {
  return PEAK_UNITS * tier.height * (PEAK_FLOOR + (1 - PEAK_FLOOR) * r) * (1 - SIDE_DROP * u * u) * surge
}

/**
 * Frame of tongue i of a layer at time t in ms (steps 1 to 7 and 9).
 *
 * The surge is read once per cycle, at the cycle's middle, so a tongue keeps
 * one peak height for its whole life and still rises highest when its middle
 * meets the pulse peak. A surge read at every frame would let a tongue sink
 * while the pulse falls, against Property 7.
 */
export function tongueFrame(seed: number, tier: FlameTier, layer: FlameLayer, i: number, t: number): TongueFrame {
  const { periodMs, offsetMs } = tongueLife(seed, tier, layer, i)
  const lives = (t + offsetMs) / periodMs
  const cycle = Math.floor(lives)
  const age = lives - cycle
  const { u, r } = tongueCycle(seed, layer, i, cycle)

  const baseX = HEAD_X + BASE_SPAN * u
  const dx = baseX - HEAD_X
  const baseY = HEAD_Y - Math.sqrt(HEAD_R * HEAD_R - dx * dx) + 3

  const midT = (cycle + 0.5) * periodMs - offsetMs
  const surge = surgeFor(tier, pulseAt(seed, tier, midT))
  const peak = peakHeight(tier, u, r, surge) * (layer === 2 ? 0.6 : 1)

  // Rise, and wind pushing to the right (step 5).
  const y = baseY - peak * age ** RISE_EXP
  const x = baseX + 0.3 * peak * age * age

  // Thinner with age, always elongated, leaning along the travel (step 6).
  // Narrow, long licks rather than round bubbles; they stay visible through
  // the gooey threshold until late in life, then go out.
  const thin = 1 - 0.3 * Math.abs(u)
  const w = TONGUE_WIDTH * (1 - age) ** THIN_EXP * thin
  const fullLen = w * (LEN_BASE + LEN_GROWTH * age)
  const angle = (Math.atan2(0.6 * age, 0.85 * age ** -0.15) * 180) / Math.PI

  // Outer and middle tongues with r > 0.5 lose their upper end at the split
  // (step 7): the tip flies on and the tongue shrinks back to a short lick.
  const hasTip = layer !== 2 && r > 0.5
  const f = hasTip && age >= TIP_SPLIT ? (age - TIP_SPLIT) / (1 - TIP_SPLIT) : 0
  const len = f === 0 ? fullLen : fullLen - (fullLen - RETRACT_LEN * w) * Math.min(1, f / RETRACT_SPAN)

  const splitWidth = TONGUE_WIDTH * (1 - TIP_SPLIT) ** THIN_EXP * thin
  const tip = hasTip ? tipOf(f, x, y, w, splitWidth, fullLen, angle, peak) : null
  return { x, y, rx: w, ry: len, angle, cycle, age, u, r, baseX, baseY, peak, tip }
}

/**
 * Break-off tip at split progress f (step 7). Before the split (f = 0) it
 * sits on the tongue's upper end and merges with it, which sharpens the
 * tongue into a point. After the split it climbs away fast at first, so the
 * gap opens while the tip is still large, and shrinks until the threshold
 * puts it out. Its anchor is the tongue's full length, so the tip does not
 * follow the tongue as it shrinks back.
 */
function tipOf(
  f: number,
  x: number,
  y: number,
  w: number,
  splitWidth: number,
  fullLen: number,
  angle: number,
  peak: number,
): FlameEllipse | null {
  if (f >= TIP_LIFE) {
    return null
  }
  const rad = (angle * Math.PI) / 180
  const tw = TIP_WIDTH * (f === 0 ? w : splitWidth * (1 - f / TIP_LIFE) ** TIP_SHRINK_EXP)
  const reach = 0.85 * fullLen
  return {
    x: x + Math.sin(rad) * reach,
    y: y - Math.cos(rad) * reach - TIP_CLIMB * peak * Math.sqrt(f),
    rx: tw,
    ry: tw * TIP_LEN,
    angle,
  }
}

/** The fixed bed that roots the tongues into one base, scaled by the live surge (step 8). */
export function bedFrame(seed: number, tier: FlameTier, t: number): FlameEllipse {
  // A tall dome over the narrow head top: about head-wide where it leaves the
  // outline, so head and flame read as one teardrop. Its lower half is hidden
  // behind the body.
  return { x: HEAD_X, y: BED_Y, rx: BED_RX, ry: BED_RY * surgeFor(tier, pulseAt(seed, tier, t)), angle: 0 }
}

/**
 * The bed of one Body_Layer: the middle layer's is wider, so its flame covers
 * its whole dome above the brows and the edge between the outer and middle
 * layers there follows the flame (D67).
 */
export function layerBedFrame(seed: number, tier: FlameTier, layer: FlameLayer, t: number): FlameEllipse {
  const bed = bedFrame(seed, tier, t)
  return layer === 1 ? { ...bed, rx: MIDDLE_BED_RX } : bed
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/** SVG transform for a unit ellipse (rx = ry = 1). */
export function ellipseTransform(e: FlameEllipse): string {
  return `translate(${round2(e.x)} ${round2(e.y)}) rotate(${round2(e.angle)}) scale(${round2(e.rx)} ${round2(e.ry)})`
}
