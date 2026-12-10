// Rule 5: computeLayout. All lengths are millimetres.
import { describe, expect, it } from 'vitest'
import { computeLayout } from '../../src/core/layout'
import type { BoxProfile, Hole, PageLayout, StripSection } from '../../src/core/types'
import { hole, profile, rng } from './helpers'

const EPS = 1e-6
const BOX = profile()

const sections = (layout: PageLayout): StripSection[] => layout.pages.flatMap((p) => p.sections)
const clearanceOf = (box: BoxProfile) => box.holeDiameterMm / 2 + 1
const positionOf = (layout: PageLayout, box: BoxProfile, h: Hole) => layout.leadInMm + h.beat * box.mmPerBeat

/** A hole placed at a given distance along the strip. */
function holeAt(id: string, mm: number, box: BoxProfile, line = 0): Hole {
  const { leadInMm } = computeLayout([], box)
  return hole(id, line, (mm - leadInMm) / box.mmPerBeat)
}

/** Length of a section when no hole is anywhere near its seam. */
function fullLength(box: BoxProfile): number {
  const first = sections(computeLayout([hole('far', 0, 2000 / box.mmPerBeat)], box))[0]!
  return first.endMm - first.startMm
}

/** Is there a seam in [lo, hi] at least `clearance` from every hole? */
function clearSpot(positions: number[], lo: number, hi: number, clearance: number): boolean {
  const candidates = [lo, hi, ...positions.flatMap((p) => [p - clearance, p + clearance])]
  return candidates.some(
    (c) => c >= lo && c <= hi && positions.every((p) => Math.abs(c - p) >= clearance - 1e-9)
  )
}

function expectValid(layout: PageLayout, holes: Hole[], box: BoxProfile): void {
  expect(layout.pageWidthMm).toBe(297)
  expect(layout.pageHeightMm).toBe(210)
  expect(layout.pageMarginMm).toBe(10)

  const all = sections(layout)
  layout.pages.forEach((page, i) => expect(page.number).toBe(i + 1))
  all.forEach((s, i) => {
    expect(s.number).toBe(i + 1)
    expect(s.startMm).toBeCloseTo(i === 0 ? 0 : all[i - 1]!.endMm, 6)
    expect(s.endMm).toBeGreaterThan(s.startMm)
    expect(s.joinsPrevious).toBe(i > 0)
    expect(s.joinsNext).toBe(i < all.length - 1)
  })
  expect(all[all.length - 1]!.endMm).toBeCloseTo(layout.totalLengthMm, 6)

  // Everything, glue tab included, stays inside the margins once printer-scaled.
  for (const page of layout.pages) {
    const boxes = page.sections.map((s) => ({
      left: s.xMm * box.printScaleX,
      right: (s.xMm + s.endMm - s.startMm + (s.joinsNext ? layout.glueTabMm : 0)) * box.printScaleX,
      top: s.yMm * box.printScaleY,
      bottom: (s.yMm + box.paperWidthMm) * box.printScaleY,
      bodyRight: (s.xMm + s.endMm - s.startMm) * box.printScaleX
    }))
    boxes.forEach((b, i) => {
      expect(b.left).toBeGreaterThanOrEqual(10 - EPS)
      expect(b.right).toBeLessThanOrEqual(287 + EPS)
      expect(b.top).toBeGreaterThanOrEqual(10 - EPS)
      expect(b.bottom).toBeLessThanOrEqual(200 + EPS)
      for (const other of boxes.slice(i + 1)) {
        const overlap =
          b.left < other.bodyRight - EPS &&
          other.left < b.bodyRight - EPS &&
          b.top < other.bottom - EPS &&
          other.top < b.bottom - EPS
        expect(overlap, 'sections overlap on a page').toBe(false)
      }
    })
  }

  // Note lines: true spacing and margins, in the right order.
  const spacing = box.lineSpanMm / (box.pitches.length - 1)
  for (const s of all) {
    expect(s.lineYsMm).toHaveLength(box.pitches.length)
    s.lineYsMm.forEach((y, line) => {
      const fromTop = box.lowNoteEdge === 'top' ? line : box.pitches.length - 1 - line
      expect(y).toBeCloseTo(s.yMm + box.edgeMarginMm + fromTop * spacing, 6)
    })
  }

  // Each hole is in exactly one section, at its whole-song position.
  const drawn = all.flatMap((s) => s.holes.map((h) => ({ s, h })))
  expect(drawn.map((d) => d.h.holeId).sort()).toEqual(holes.map((h) => h.id).sort())
  const source = new Map(holes.map((h) => [h.id, h]))
  for (const { s, h } of drawn) {
    const original = source.get(h.holeId)!
    const position = positionOf(layout, box, original)
    expect(h.line).toBe(original.line)
    expect(Math.abs(s.startMm + (h.xMm - s.xMm) - position)).toBeLessThanOrEqual(EPS)
    expect(position).toBeGreaterThanOrEqual(s.startMm - EPS)
    expect(position).toBeLessThan(s.endMm)
    expect(h.yMm).toBeCloseTo(s.lineYsMm[original.line]!, 6)
  }
}

/** Seams are clear of holes where that is possible, otherwise at full length. */
function expectGoodSeams(layout: PageLayout, holes: Hole[], box: BoxProfile): void {
  const full = fullLength(box)
  const clearance = clearanceOf(box)
  const positions = holes.map((h) => positionOf(layout, box, h))
  for (const s of sections(layout).filter((x) => x.joinsNext)) {
    const length = s.endMm - s.startMm
    expect(length).toBeLessThanOrEqual(full + EPS)
    expect(length).toBeGreaterThanOrEqual(full - 60 - EPS)
    const lo = s.startMm + full - 60
    const hi = s.startMm + full
    const nearest = Math.min(...positions.map((p) => Math.abs(p - s.endMm)))
    if (clearSpot(positions, lo, hi, clearance + 1e-3)) {
      expect(nearest, `seam at ${s.endMm} mm`).toBeGreaterThanOrEqual(clearance - EPS)
    } else if (!clearSpot(positions, lo, hi, clearance - 1e-3)) {
      expect(length, `no clear spot, section ${s.number} should be full length`).toBeCloseTo(full, 6)
    }
  }
}

/** Holes every `stepMm` from `fromMm` to `toMm`, cycling through the lines. */
function run(fromMm: number, toMm: number, stepMm: number, box: BoxProfile): Hole[] {
  const out: Hole[] = []
  for (let i = 0; fromMm + i * stepMm <= toMm; i++) {
    out.push(holeAt(`r${i}`, fromMm + i * stepMm, box, i % 15))
  }
  return out
}

describe('computeLayout: basics', () => {
  it('lays out a short song on one section at true millimetres', () => {
    const holes = [hole('a', 0, 0), hole('b', 14, 4), hole('c', 7, 10)]
    const layout = computeLayout(holes, BOX)
    expectValid(layout, holes, BOX)
    expect(sections(layout)).toHaveLength(1)
    const xs = Object.fromEntries(sections(layout)[0]!.holes.map((h) => [h.holeId, h.xMm]))
    expect(xs.b! - xs.a!).toBeCloseTo(32, 6)
    expect(xs.c! - xs.a!).toBeCloseTo(80, 6)
  })

  it('gives one page with one short blank section when there are no holes', () => {
    const layout = computeLayout([], BOX)
    expectValid(layout, [], BOX)
    expect(layout.pages).toHaveLength(1)
    expect(sections(layout)).toHaveLength(1)
    expect(sections(layout)[0]!.holes).toEqual([])
    expect(layout.totalLengthMm).toBeLessThan(fullLength(BOX))
  })

  it.each(['top', 'bottom'] as const)('puts line 0 at the %s edge', (edge) => {
    const box = profile({ lowNoteEdge: edge })
    const holes = [hole('low', 0, 0), hole('high', 14, 0)]
    const layout = computeLayout(holes, box)
    expectValid(layout, holes, box)
    const y = Object.fromEntries(sections(layout)[0]!.holes.map((h) => [h.holeId, h.yMm]))
    expect(y.low! - y.high!).toBeCloseTo(edge === 'bottom' ? 28 : -28, 6)
  })

  it('does not depend on the order of the holes, and does not modify them', () => {
    const holes = [hole('c', 1, 90), hole('a', 2, 0), hole('b', 3, 45)]
    const before = structuredClone(holes)
    const layout = computeLayout(holes, BOX)
    expect(holes).toEqual(before)
    expectValid(layout, holes, BOX)
  })

  it('keeps chords and two holes on the same spot', () => {
    const holes = [hole('a', 0, 40), hole('b', 0, 40), hole('c', 14, 40)]
    expectValid(computeLayout(holes, BOX), holes, BOX)
  })

  it('throws for a strip too wide for the page', () => {
    const wide = profile({ paperWidthMm: 200, lineSpanMm: 180, edgeMarginMm: 10 })
    let message: string | undefined
    try {
      computeLayout([hole('a', 0, 0)], wide)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toBeDefined()
    expect(message).not.toBe('not implemented')
  })
})

describe('computeLayout: long songs over several pages', () => {
  const holes = Array.from({ length: 900 }, (_, i) => hole(`h${i}`, (i * 7) % 15, i * 0.9))

  it('places every hole once, four sections to a page', () => {
    const layout = computeLayout(holes, BOX)
    expect(layout.pages.length).toBeGreaterThan(3)
    layout.pages.slice(0, -1).forEach((page) => expect(page.sections).toHaveLength(4))
    expect(layout.pages[layout.pages.length - 1]!.sections.length).toBeLessThanOrEqual(4)
    expectValid(layout, holes, BOX)
    expectGoodSeams(layout, holes, BOX)
  })

  it.each([0.5, 3.7, 8, 24])('holds at %f mm per beat', (mmPerBeat) => {
    const box = profile({ mmPerBeat })
    const layout = computeLayout(holes, box)
    expectValid(layout, holes, box)
    expectGoodSeams(layout, holes, box)
  })

  it('does not drift over several metres', () => {
    const many = Array.from({ length: 3000 }, (_, i) => hole(`h${i}`, i % 15, i / 3))
    expectValid(computeLayout(many, BOX), many, BOX)
  })
})

describe('computeLayout: holes near a seam', () => {
  const full = () => fullLength(BOX)

  it.each([-2.001, -1.9, -1, -1e-7, 0, 1e-7, 1, 1.9, 2.001])(
    'moves or keeps the seam for a hole %f mm from the full-length cut',
    (offset) => {
      const holes = [holeAt('near', full() + offset, BOX), holeAt('far', full() * 2.5, BOX)]
      const layout = computeLayout(holes, BOX)
      expectValid(layout, holes, BOX)
      expectGoodSeams(layout, holes, BOX)
    }
  )

  it('shortens a section to get in front of a dense run', () => {
    const holes = [...run(full() - 50, full() + 10, 1, BOX), holeAt('far', full() * 2.5, BOX)]
    const layout = computeLayout(holes, BOX)
    expectValid(layout, holes, BOX)
    const seam = sections(layout)[0]!.endMm
    expect(seam).toBeLessThanOrEqual(full() - 52 + EPS)
    expect(seam).toBeGreaterThanOrEqual(full() - 60 - EPS)
  })

  it('cuts at full length when no seam within 60 mm is clear', () => {
    const holes = [...run(full() - 80, full() + 20, 1, BOX), holeAt('far', full() * 2.5, BOX)]
    const layout = computeLayout(holes, BOX)
    expectValid(layout, holes, BOX)
    expect(sections(layout)[0]!.endMm).toBeCloseTo(full(), 6)
  })

  it.each([4.05, 4.2, 4.7, 5.3])('finds the narrow clear spots between holes %f mm apart', (step) => {
    const holes = run(10.37, 1500, step, BOX)
    const layout = computeLayout(holes, BOX)
    expectValid(layout, holes, BOX)
    expectGoodSeams(layout, holes, BOX)
  })

  it('uses a clearance based on the hole diameter', () => {
    const box = profile({ holeDiameterMm: 3 })
    const holes = [holeAt('near', fullLength(box) + 2.2, box), holeAt('far', fullLength(box) * 2.5, box)]
    const layout = computeLayout(holes, box)
    expectValid(layout, holes, box)
    expectGoodSeams(layout, holes, box)
  })

  it.each(Array.from({ length: 60 }, (_, i) => i + 1))('random clusters, seed %i', (seed) => {
    const random = rng(seed)
    const box = profile({ mmPerBeat: 2 + random() * 14 })
    const holes: Hole[] = []
    let mm = computeLayout([], box).leadInMm
    while (mm < 1600) {
      mm += random() < 0.7 ? 0.5 + random() * 5 : 5 + random() * 60
      holes.push(hole(`h${holes.length}`, Math.floor(random() * 15), (mm - computeLayout([], box).leadInMm) / box.mmPerBeat))
    }
    const layout = computeLayout(holes, box)
    expectValid(layout, holes, box)
    expectGoodSeams(layout, holes, box)
  })
})

describe('computeLayout: printer correction', () => {
  const holes = Array.from({ length: 300 }, (_, i) => hole(`h${i}`, i % 15, i * 0.75))

  it.each([
    [1.05, 1],
    [0.95, 1],
    [1, 1.05],
    [1, 0.95],
    [1.08, 1.08],
    [0.9, 0.9]
  ])('fits inside the margins at scale %f x %f', (printScaleX, printScaleY) => {
    const box = profile({ printScaleX, printScaleY })
    const layout = computeLayout(holes, box)
    expectValid(layout, holes, box)
    expectGoodSeams(layout, holes, box)
  })

  it('leaves hole spacing in true millimetres (the drawing code applies the scale)', () => {
    const box = profile({ printScaleX: 1.05, printScaleY: 0.95 })
    const two = [hole('a', 0, 0), hole('b', 14, 10)]
    const drawn = sections(computeLayout(two, box))[0]!.holes
    const [a, b] = [drawn.find((h) => h.holeId === 'a')!, drawn.find((h) => h.holeId === 'b')!]
    expect(b.xMm - a.xMm).toBeCloseTo(80, 6)
    expect(a.yMm - b.yMm).toBeCloseTo(28, 6)
  })
})
