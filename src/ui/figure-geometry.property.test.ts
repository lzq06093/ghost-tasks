import * as fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import { NUM_RUNS } from '../domain/test-arbitraries.ts'
import {
  CHAIN_BANDS,
  CHAINS,
  EXPRESSIONS,
  FACE,
  HEAD,
  LINK,
  bandAt,
  chainLinks,
  insideBody,
} from './figure-geometry.ts'
import type { Box, ChainBand, ChainLink, Expression, Point } from './figure-geometry.ts'

/** y of the head top; no link may reach it or the flame above it. */
const HEAD_TOP = HEAD.cy - HEAD.r

/** Half sizes of a link including its stroke, along and across the band. */
function halfSize(link: ChainLink): { along: number; across: number } {
  const s = LINK.stroke / 2
  return link.kind === 'ring'
    ? { along: LINK.ringRx + s, across: LINK.ringRy + s }
    : { along: LINK.barW / 2 + s, across: LINK.barH / 2 + s }
}

function place(link: ChainLink, along: number, across: number): Point {
  const a = (link.angle * Math.PI) / 180
  return {
    x: link.x + along * Math.cos(a) - across * Math.sin(a),
    y: link.y + along * Math.sin(a) + across * Math.cos(a),
  }
}

/** Points on the outer edge of a link: the ring ellipse at theta, or the bar's corners. */
function extentPoints(link: ChainLink, theta: number): Point[] {
  const { along, across } = halfSize(link)
  if (link.kind === 'ring') {
    return [place(link, along * Math.cos(theta), across * Math.sin(theta))]
  }
  return [
    place(link, along, across),
    place(link, along, -across),
    place(link, -along, across),
    place(link, -along, -across),
  ]
}

function boundingRadius(link: ChainLink): number {
  const { along, across } = halfSize(link)
  return Math.hypot(along, across)
}

function distanceToBox(q: Point, box: Box): number {
  const dx = Math.max(box.x0 - q.x, 0, q.x - box.x1)
  const dy = Math.max(box.y0 - q.y, 0, q.y - box.y1)
  return Math.hypot(dx, dy)
}

function faceBoxes(expression: Expression): Box[] {
  return [...FACE.eyeBoxes[expression], FACE.mouthBoxes[expression]]
}

function bandPolyline(band: ChainBand): Point[] {
  const out: Point[] = []
  for (let i = 0; i <= 64; i += 1) {
    out.push(bandAt(band, i / 64))
  }
  return out
}

function segmentHit(a: Point, b: Point, c: Point, d: Point): Point | null {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x)
  if (den === 0) {
    return null
  }
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den
  const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den
  if (t < 0 || t > 1 || u < 0 || u > 1) {
    return null
  }
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
}

function polylineHits(p: Point[], q: Point[]): Point[] {
  const hits: Point[] = []
  for (let i = 1; i < p.length; i += 1) {
    for (let j = 1; j < q.length; j += 1) {
      const hit = segmentHit(p[i - 1], p[i], q[j - 1], q[j])
      if (hit !== null) {
        hits.push(hit)
      }
    }
  }
  return hits
}

const EYE_TOP = Math.min(...EXPRESSIONS.flatMap((e) => FACE.eyeBoxes[e].map((b) => b.y0)))
const MOUTH_BOTTOM = Math.max(...EXPRESSIONS.map((e) => FACE.mouthBoxes[e].y1))

// Feature: graveyard-ghosts, Property 10: Chains wrap inside the body and keep the face visible
describe('Property 10: Chains wrap inside the body and keep the face visible', () => {
  /** **Validates: Requirements 7.8, 7.9, 7.10** */
  it('keeps every link of every front band inside the body, below the head top and off the face', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: CHAIN_BANDS.length - 1 }),
        fc.nat(),
        fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
        fc.constantFrom(...EXPRESSIONS),
        (bandIndex, pick, theta, expression) => {
          const links = chainLinks(CHAIN_BANDS[bandIndex])
          const link = links[pick % links.length]
          for (const q of extentPoints(link, theta)) {
            expect(insideBody(q.x, q.y)).toBe(true)
            expect(q.y).toBeGreaterThan(HEAD_TOP)
          }
          const r = boundingRadius(link)
          for (const box of faceBoxes(expression)) {
            expect(distanceToBox(link, box)).toBeGreaterThan(r)
          }
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })

  /** **Validates: Requirements 7.8, 7.9** */
  it('crosses the chin bands below the mouth, the forehead bands above the eyes and the approaches below the body', () => {
    const [l1, r1, l2, r2] = CHAINS
    // Left-born bands run up and to the right, right-born bands up and to the left.
    for (const c of CHAINS) {
      expect(c.band.to.y).toBeLessThan(c.band.from.y)
      if (c.side === 'left') {
        expect(c.band.to.x).toBeGreaterThan(c.band.from.x)
      } else {
        expect(c.band.to.x).toBeLessThan(c.band.from.x)
      }
    }

    const chin = polylineHits(bandPolyline(l1.band), bandPolyline(r1.band))
    expect(chin).toHaveLength(1)
    expect(chin[0].y).toBeGreaterThan(MOUTH_BOTTOM)

    const forehead = polylineHits(bandPolyline(l2.band), bandPolyline(r2.band))
    expect(forehead).toHaveLength(1)
    expect(forehead[0].y).toBeLessThan(EYE_TOP)

    const lefts = CHAINS.filter((c) => c.side === 'left')
    const rights = CHAINS.filter((c) => c.side === 'right')
    for (const a of lefts) {
      for (const b of rights) {
        const hits = polylineHits([a.birth, a.approachEnd], [b.birth, b.approachEnd])
        expect(hits).toHaveLength(1)
        const hit = hits[0]
        // Outside the body, under the head centre and within the body's span: below the body.
        expect(insideBody(hit.x, hit.y)).toBe(false)
        expect(hit.y).toBeGreaterThan(HEAD.cy)
        expect(hit.x).toBeGreaterThan(HEAD.cx - HEAD.r)
        expect(hit.x).toBeLessThan(HEAD.cx + HEAD.r)
      }
    }
  })
})
