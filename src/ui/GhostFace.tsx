// Face of the Ghost_Figure (GT-07 design, "Faces"). Figure units of the
// viewBox 0 0 120 160; the face sits in the lower middle of the round head.
//
// Every Expression's eyes and mouth stay inside its boxes in FACE.eyeBoxes
// and FACE.mouthBoxes of figure-geometry.ts, stroke included, so the chains
// and neighbouring ghosts that are checked against those boxes never cover
// them. Brows, blush and the extras (anger mark, steam, halo, sweat drops)
// lie outside the boxes.
//
// Open eyes sit in one group that GhostFigure squashes to blink: the shared
// loop writes its transform in live mode, and `eyesTransform` sets it for the
// first-render frame. The closed-eye Expressions (happy, calm) draw their
// arcs outside that group, so a blink never squashes them further.

import type { JSX, Ref } from 'react'
import { EYE_RADII, FACE } from './figure-geometry.ts'
import type { Expression } from './figure-geometry.ts'

export interface GhostFaceProps {
  readonly expression: Expression
  /** Id of the figure's eye gradient. */
  readonly eyeGradientId: string
  /** The open-eye group, whose transform the loop writes to blink. */
  readonly eyesRef?: Ref<SVGGElement>
  /** Transform of the open-eye group in the first-render frame (blink closed). */
  readonly eyesTransform?: string
}

const LINE = '#16205C'
const BLUSH = '#FF8FA8'
const MOUTH_FILL = '#C93C63'
const TONGUE = '#FF9DB5'
const ANGER = '#FF5C8A'
const SWEAT = '#9FE3FF'
const HALO = '#FFE38A'
const HALO_GLOW = '#FFF3B8'
/** Cream token of ui-style.md, for the huff steam puffs. */
const STEAM = '#FFF6E6'

interface Radii {
  readonly rx: number
  readonly ry: number
}

/** Open-eye radii per Expression; null for the closed-eye arcs. */
function openEyeRadii(expression: Expression): Radii | null {
  switch (expression) {
    case 'oh':
      return EYE_RADII.oh
    case 'panic':
      return EYE_RADII.panic
    case 'happy':
    case 'calm':
      return null
    default:
      return EYE_RADII.normal
  }
}

/** Blush oval per Expression: larger for angry, puffed cheeks for huff. */
function blushRadii(expression: Expression): Radii {
  switch (expression) {
    case 'angry':
      return { rx: 6, ry: 2.8 }
    case 'huff':
      return { rx: 7, ry: 4 }
    default:
      return { rx: 5, ry: 2.8 }
  }
}

/** Tall oval eye; the highlights grow with the eye, so bigger eyes keep the same look. */
function Eye({ cx, cy, radii, gradientId }: { cx: number; cy: number; radii: Radii; gradientId: string }): JSX.Element {
  const sx = radii.rx / EYE_RADII.normal.rx
  const sy = radii.ry / EYE_RADII.normal.ry
  return (
    <g>
      <ellipse
        cx={cx}
        cy={cy}
        rx={radii.rx}
        ry={radii.ry}
        fill={`url(#${gradientId})`}
        stroke={LINE}
        strokeWidth={0.8}
      />
      <circle cx={cx - 1.5 * sx} cy={cy - 2.4 * sy} r={1.8 * sx} fill="#FFFFFF" />
      <circle cx={cx + 1.6 * sx} cy={cy + 2.2 * sy} r={0.9 * sx} fill="#FFFFFF" opacity={0.85} />
    </g>
  )
}

/**
 * Closed eyes as two arcs from x 44 to 53 and x 67 to 76 at height y, bending
 * by `bend` at the middle (negative bends up: laughing; positive down: calm).
 */
function ArcEyes({ y, bend }: { y: number; bend: number }): JSX.Element {
  return (
    <g data-part="eyes" fill="none" stroke={LINE} strokeWidth={1.8}>
      <path d={`M44 ${y} Q48.5 ${y + bend} 53 ${y}`} />
      <path d={`M67 ${y} Q71.5 ${y + bend} 76 ${y}`} />
    </g>
  )
}

/** Four curved strokes beside the head, the comic "anger" mark. */
function AngerMark({ cx, cy }: { cx: number; cy: number }): JSX.Element {
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const
  return (
    <g fill="none" stroke={ANGER} strokeWidth={1.8} strokeLinecap="round">
      {corners.map(([sx, sy]) => (
        <path
          key={`${sx}${sy}`}
          d={`M${cx + 5 * sx} ${cy + 1.5 * sy} Q${cx + 1.5 * sx} ${cy + 1.5 * sy} ${cx + 1.5 * sx} ${cy + 5 * sy}`}
        />
      ))}
    </g>
  )
}

/** A small round cloud of steam: three overlapping cream circles, size factor s. */
function SteamPuff({ cx, cy, s }: { cx: number; cy: number; s: number }): JSX.Element {
  return (
    <g fill={STEAM} opacity={0.9}>
      <circle cx={cx} cy={cy - 0.6 * s} r={2.3 * s} />
      <circle cx={cx - 2.1 * s} cy={cy + 0.8 * s} r={1.6 * s} />
      <circle cx={cx + 2.1 * s} cy={cy + 0.8 * s} r={1.6 * s} />
    </g>
  )
}

/** Round teardrop with its tip up, tilted by `tilt` degrees, centred on its round end. */
function SweatDrop({ cx, cy, tilt }: { cx: number; cy: number; tilt: number }): JSX.Element {
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${tilt}) scale(1.3)`}>
      <path
        d="M0 -4.4 C0.9 -2.9 2.3 -1.5 2.3 0 A2.3 2.3 0 0 1 -2.3 0 C-2.3 -1.5 -0.9 -2.9 0 -4.4 Z"
        fill={SWEAT}
        stroke={LINE}
        strokeWidth={0.6}
      />
      <ellipse cx={-0.9} cy={-0.3} rx={0.55} ry={0.95} fill="#FFFFFF" opacity={0.85} />
    </g>
  )
}

/**
 * Gold ring with a soft wider glow ring behind it, above the head (calm).
 * `data-part="halo"` lets the Phantom Dissolve fade it in after the face
 * turns calm (src/index.css).
 */
function Halo(): JSX.Element {
  return (
    <g data-part="halo" fill="none">
      <ellipse cx={60} cy={56} rx={14} ry={3.5} stroke={HALO_GLOW} strokeWidth={4.5} opacity={0.4} />
      <ellipse cx={60} cy={56} rx={14} ry={3.5} stroke={HALO} strokeWidth={1.8} />
    </g>
  )
}

/** Brows, anger mark, steam, halo and sweat: everything outside the eye and mouth boxes. */
function Extras({ expression }: { expression: Expression }): JSX.Element | null {
  switch (expression) {
    case 'pout':
      // Short brows, inner ends lower.
      return (
        <g fill="none" stroke={LINE} strokeWidth={1.6}>
          <path d="M43 89.5 L52 91.5" />
          <path d="M77 89.5 L68 91.5" />
        </g>
      )
    case 'angry':
      return (
        <g>
          <g fill="none" stroke={LINE} strokeWidth={3}>
            <path d="M41 89 L53 93" />
            <path d="M79 89 L67 93" />
          </g>
          <AngerMark cx={88} cy={70} />
        </g>
      )
    case 'huff':
      // Steam puffing off both sides of the head (body edge x 37 and 83 at
      // y 78), one smaller puff drifting higher.
      return (
        <g>
          <SteamPuff cx={31} cy={76} s={1.5} />
          <SteamPuff cx={89} cy={76} s={1.5} />
          <SteamPuff cx={95} cy={66} s={0.9} />
        </g>
      )
    case 'calm':
      return <Halo />
    case 'panic':
      // Raised worried brows (inner ends higher) and two sweat drops beside the head.
      return (
        <g>
          <g fill="none" stroke={LINE} strokeWidth={1.6}>
            <path d="M43 90 Q47.5 88.4 52 86.6" />
            <path d="M77 90 Q72.5 88.4 68 86.6" />
          </g>
          <SweatDrop cx={87} cy={84} tilt={15} />
          <SweatDrop cx={34} cy={88} tilt={-15} />
        </g>
      )
    default:
      return null
  }
}

/** Mouth per Expression, inside FACE.mouthBoxes[expression] with its stroke. */
function Mouth({ expression }: { expression: Expression }): JSX.Element {
  switch (expression) {
    case 'shy':
      // Small open smile with a tongue.
      return (
        <g data-part="mouth">
          <path d="M55 108 Q60 114 65 108 Z" fill={MOUTH_FILL} stroke={LINE} strokeWidth={1} />
          <ellipse cx={60} cy={110} rx={2} ry={0.9} fill={TONGUE} />
        </g>
      )
    case 'pout':
      // Small arc turned down.
      return (
        <g data-part="mouth" fill="none" stroke={LINE} strokeWidth={1.6}>
          <path d="M55 112 Q60 108 65 112" />
        </g>
      )
    case 'angry':
      // Wavy line of three bumps.
      return (
        <g data-part="mouth" fill="none" stroke={LINE} strokeWidth={1.6}>
          <path d="M53 110 q2.33 -2.4 4.67 0 q2.33 2.4 4.67 0 q2.33 -2.4 4.66 0" />
        </g>
      )
    case 'oh':
      // Small round open mouth.
      return (
        <g data-part="mouth">
          <circle cx={60} cy={111} r={2.6} fill={MOUTH_FILL} stroke={LINE} strokeWidth={1} />
        </g>
      )
    case 'huff':
      // Short pressed wavy line: the cheeks are puffed, the mouth stays shut.
      return (
        <g data-part="mouth" fill="none" stroke={LINE} strokeWidth={1.6}>
          <path d="M55.5 110.5 q2.25 -1.4 4.5 0 q2.25 1.4 4.5 0" />
        </g>
      )
    case 'happy':
      // Wide open laugh with a tongue.
      return (
        <g data-part="mouth">
          <path d="M53 107 Q60 117 67 107 Z" fill={MOUTH_FILL} stroke={LINE} strokeWidth={1} />
          <ellipse cx={60} cy={110.4} rx={3} ry={1.2} fill={TONGUE} />
        </g>
      )
    case 'calm':
      // Small gentle smile.
      return (
        <g data-part="mouth" fill="none" stroke={LINE} strokeWidth={1.4}>
          <path d="M56 109 Q60 112 64 109" />
        </g>
      )
    case 'panic':
      // Open mouth with a trembling wavy upper lip.
      return (
        <g data-part="mouth">
          <path
            d="M54.5 109.6 q1.375 -1.5 2.75 0 q1.375 1.5 2.75 0 q1.375 -1.5 2.75 0 q1.375 1.5 2.75 0 C65.5 114.8 54.5 114.8 54.5 109.6 Z"
            fill={MOUTH_FILL}
            stroke={LINE}
            strokeWidth={1}
          />
        </g>
      )
  }
}

export function GhostFace({ expression, eyeGradientId, eyesRef, eyesTransform }: GhostFaceProps): JSX.Element {
  const [left, right] = FACE.eyes
  const blush = blushRadii(expression)
  const eyes = openEyeRadii(expression)

  return (
    <g data-expression={expression} strokeLinecap="round" strokeLinejoin="round">
      {FACE.blush.map((b) => (
        <ellipse key={b.x} cx={b.x} cy={b.y} rx={blush.rx} ry={blush.ry} fill={BLUSH} opacity={0.6} />
      ))}
      {eyes === null ? (
        <ArcEyes y={expression === 'happy' ? 101 : 99} bend={expression === 'happy' ? -5 : 4} />
      ) : (
        <g ref={eyesRef} data-part="eyes" transform={eyesTransform}>
          <Eye cx={left.x} cy={left.y} radii={eyes} gradientId={eyeGradientId} />
          <Eye cx={right.x} cy={right.y} radii={eyes} gradientId={eyeGradientId} />
        </g>
      )}
      <Mouth expression={expression} />
      <Extras expression={expression} />
    </g>
  )
}
