import { describe, it, expect } from 'vitest'
import {
  CHAIN_BANDS,
  CHAINS,
  CRACK_Y,
  HANDS,
  HEAD,
  HEAD_TOP_Y,
  LINK,
  TAIL_SEGMENT,
  bodyOutline,
  bodyPath,
  chainLinks,
  insideBody,
} from './figure-geometry.ts'
import type { Point } from './figure-geometry.ts'
import { ROW_SLOTS, ghostBox, sceneHeight, slotPosition } from './ghost-model.ts'

function cross(a: Point, b: Point): number {
  return a.x * b.y - a.y * b.x
}

function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y }
}

/** Joint i is the end of segment i; returns its incoming and outgoing handles. */
function handles(sway: number, i: number): { into: Point; out: Point } {
  const o = bodyOutline(sway)
  const n = o.segments.length
  const joint = o.segments[i].to
  return {
    into: sub(o.segments[i].c2, joint),
    out: sub(o.segments[(i + 1) % n].c1, joint),
  }
}

describe('bodyOutline (requirement 3.1)', () => {
  for (const sway of [0, 3, -3]) {
    it(`has collinear, opposite handles at every joint but the tail tip (sway ${sway})`, () => {
      const n = bodyOutline(sway).segments.length
      for (let i = 0; i < n; i += 1) {
        if (i === TAIL_SEGMENT) {
          continue
        }
        const { into, out } = handles(sway, i)
        expect(Math.abs(cross(into, out))).toBeLessThan(1e-9)
        expect(into.x * out.x + into.y * out.y).toBeLessThan(0)
      }
    })

    it(`has the tail tip as a corner to the lower left of the head centre (sway ${sway})`, () => {
      const { into, out } = handles(sway, TAIL_SEGMENT)
      expect(Math.abs(cross(into, out))).toBeGreaterThan(1)
      const tip = bodyOutline(sway).segments[TAIL_SEGMENT].to
      expect(tip.x).toBeLessThan(HEAD.cx)
      expect(tip.y).toBeGreaterThan(HEAD.cy)
    })
  }

  it('closes at the head top', () => {
    const o = bodyOutline(0)
    expect(o.start).toEqual({ x: 60, y: HEAD_TOP_Y })
    expect(o.segments[o.segments.length - 1].to).toEqual(o.start)
  })
})

describe('bodyPath', () => {
  it('writes the teardrop outline at rest', () => {
    expect(bodyPath(0)).toBe(
      'M60 64 C72 64 90 79 90 101 C90 117 82.5 125 65 132 C57.5 135 50 139 42 146 ' +
        'C44 139 40 133 36.5 128 C31.95 121.5 30 117 30 101 C30 79 48 64 60 64 Z',
    )
  })

  it('moves the tail tip by the sway and its neighbouring handles by 2/3 of it', () => {
    expect(bodyPath(3)).toContain('C57.5 135 52 139 45 146 C46 139 40 133 36.5 128')
  })

  it('narrows above the eyes so the head top flows into the flame', () => {
    // Full width at eye level, about two thirds of it 10 units below the head top.
    expect(insideBody(30.5, 100)).toBe(true)
    expect(insideBody(89.5, 100)).toBe(true)
    expect(insideBody(41.5, HEAD_TOP_Y + 10)).toBe(true)
    expect(insideBody(40, HEAD_TOP_Y + 10)).toBe(false)
    expect(insideBody(80, HEAD_TOP_Y + 10)).toBe(false)
  })

  it('stays full from above the eyes down to the hands (round bun)', () => {
    // Within 1.5 units of the full width from 8 units above to 10 units below the eye centres.
    for (const y of [92, 100, 105, 110]) {
      expect(insideBody(31.5, y)).toBe(true)
      expect(insideBody(88.5, y)).toBe(true)
    }
  })
})

describe('insideBody', () => {
  it('accepts points inside the head and tail', () => {
    expect(insideBody(60, 96)).toBe(true)
    expect(insideBody(48, 136)).toBe(true)
  })

  it('rejects points outside the outline', () => {
    expect(insideBody(60, 60)).toBe(false)
    expect(insideBody(95, 96)).toBe(false)
    expect(insideBody(60, 140)).toBe(false)
    expect(insideBody(25, 110)).toBe(false)
  })
})

describe('hands', () => {
  it('sit at the lower sides and tilt outwards', () => {
    const [left, right] = HANDS
    expect(left.cx).toBeLessThan(HEAD.cx)
    expect(right.cx).toBeGreaterThan(HEAD.cx)
    expect(left.cy).toBeGreaterThan(HEAD.cy)
    expect(left.rotate).toBeLessThan(0)
    expect(right.rotate).toBeGreaterThan(0)
  })

  it('overlap the body edge: centre inside, outer end outside', () => {
    for (const h of HANDS) {
      const out = Math.sign(h.cx - HEAD.cx)
      expect(insideBody(h.cx, h.cy)).toBe(true)
      expect(insideBody(h.cx + out * h.rx, h.cy)).toBe(false)
    }
  })
})

describe('chainLinks', () => {
  it('alternates ring and bar links spaced one step apart', () => {
    for (const band of CHAIN_BANDS) {
      const links = chainLinks(band)
      expect(links.length).toBeGreaterThan(5)
      links.forEach((link, i) => {
        expect(link.kind).toBe(i % 2 === 0 ? 'ring' : 'bar')
        if (i > 0) {
          const prev = links[i - 1]
          const gap = Math.hypot(link.x - prev.x, link.y - prev.y)
          expect(gap).toBeGreaterThan(LINK.step * 0.95)
          expect(gap).toBeLessThanOrEqual(LINK.step + 1e-6)
        }
      })
    }
  })

  it('has two chains born in each half of the crack', () => {
    expect(CHAINS.filter((c) => c.side === 'left' && c.birth.x < 58)).toHaveLength(2)
    expect(CHAINS.filter((c) => c.side === 'right' && c.birth.x > 58)).toHaveLength(2)
    for (const c of CHAINS) expect(c.birth.y).toBe(CRACK_Y)
  })

  it('puts the crack below the tail tip and inside the scene under every front-row Wraith (7.7)', () => {
    const tailTip = bodyOutline(0).segments[TAIL_SEGMENT].to
    expect(CRACK_Y).toBeGreaterThan(tailTip.y + 3)
    for (const width of [328, 400, 544]) {
      const height = sceneHeight(width, [0], false)
      const { unit } = ghostBox('wraith', width, 'normal')
      for (let slot = 0; slot < ROW_SLOTS; slot += 1) {
        const { bottom } = slotPosition(slot, 'normal', { width, height })
        // The scene bottom in figure units, with the box 3 px down at the low point of its float.
        const sceneBottomY = HEAD.cy + (bottom - 3) / unit
        // The crack's dark centre (2.6 units each side of the line) stays above it.
        expect(CRACK_Y + 3).toBeLessThan(sceneBottomY)
      }
    }
  })
})
