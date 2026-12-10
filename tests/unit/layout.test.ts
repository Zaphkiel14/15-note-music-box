// Rule 5: computeLayout. All lengths are millimetres.
import { describe, expect, it } from 'vitest'
import { computeLayout } from '../../src/core/layout'
import type { BoxProfile, Hole, PageLayout, StripSection } from '../../src/core/types'
import { hole, profile, rng } from './helpers'

const EPS = 1e-6
const MIN_LAST = 40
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
  if (all.length > 1) {
    const last = all[all.length - 1]!
    expect(last.endMm - last.startMm, 'last piece of a joined strip').toBeGreaterThanOrEqual(MIN_LAST - EPS)
  }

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

/**
 * Seams are clear of holes where that is possible, otherwise at full length. The
 * last seam must also leave 40 mm after it, which wins over clearance.
 */
function expectGoodSeams(layout: PageLayout, holes: Hole[], box: BoxProfile): void {
  const full = fullLength(box)
  const clearance = clearanceOf(box)
  const positions = holes.map((h) => positionOf(layout, box, h))
  for (const s of sections(layout).filter((x) => x.joinsNext)) {
    const length = s.endMm - s.startMm
    expect(length).toBeLessThanOrEqual(full + EPS)
    expect(length).toBeGreaterThanOrEqual(full - 60 - EPS)
    const lo = s.startMm + full - 60
    const latest = layout.totalLengthMm - MIN_LAST
    const capped = latest < s.startMm + full
    const hi = Math.min(s.startMm + full, latest)
    const nearest = Math.min(...positions.map((p) => Math.abs(p - s.endMm)))
    if (clearSpot(positions, lo, hi, clearance + 1e-3)) {
      expect(nearest, `seam at ${s.endMm} mm`).toBeGreaterThanOrEqual(clearance - EPS)
    } else if (!capped && !clearSpot(positions, lo, hi, clearance - 1e-3)) {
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
    const holes = run(20.37, 1500, step, BOX)
    const layout = computeLayout(holes, BOX)
    expectValid(layout, holes, BOX)
    expectGoodSeams(layout, holes, BOX)
    // Guard: these gaps must really force a seam to move, or the case proves nothing.
    const full = fullLength(BOX)
    const moved = sections(layout).filter((x) => x.joinsNext && x.endMm - x.startMm < full - EPS)
    expect(moved.length).toBeGreaterThanOrEqual(3)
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

describe('computeLayout: no sliver at the end', () => {
  const full = () => fullLength(BOX)
  /** Paper left after the last hole. */
  const tail = () => {
    const probe = hole('a', 0, 100)
    const layout = computeLayout([probe], BOX)
    return layout.totalLengthMm - positionOf(layout, BOX, probe)
  }
  /** A song whose strip is `over` mm longer than one full section. */
  const overBy = (over: number, extra: Hole[] = []) => [
    hole('first', 0, 0),
    ...extra,
    holeAt('end', full() + over - tail(), BOX)
  ]

  it.each([0.125, 1, 8, 19.9, 20, 25, 39, 39.999, 40, 41, 100])(
    'keeps the last piece at least 40 mm when the song runs %f mm over',
    (over) => {
      const holes = overBy(over)
      const layout = computeLayout(holes, BOX)
      expectValid(layout, holes, BOX)
      expectGoodSeams(layout, holes, BOX)
      expect(sections(layout)).toHaveLength(2)
      expect(layout.totalLengthMm).toBeCloseTo(full() + over, 6)
    }
  )

  it('handles the reported case: holes at beats 0 and 28.640625', () => {
    const holes = [hole('a', 0, 0), hole('b', 0, 28.640625)]
    expectValid(computeLayout(holes, BOX), holes, BOX)
  })

  it('keeps clear of a hole where the earlier seam would fall', () => {
    const over = 5
    const wanted = full() + over - MIN_LAST
    const holes = overBy(over, [holeAt('blocker', wanted, BOX)])
    const layout = computeLayout(holes, BOX)
    expectValid(layout, holes, BOX)
    expectGoodSeams(layout, holes, BOX)
    expect(Math.abs(sections(layout)[0]!.endMm - wanted)).toBeGreaterThanOrEqual(2 - EPS)
  })

  it('lets the 40 mm minimum win when no earlier seam is clear', () => {
    const holes = overBy(5, run(full() - 80, full() - 25, 1, BOX))
    const layout = computeLayout(holes, BOX)
    expectValid(layout, holes, BOX)
    expect(sections(layout)[0]!.endMm).toBeGreaterThanOrEqual(full() - 60 - EPS)
  })

  it('applies to later joins too', () => {
    for (let mm = 500; mm < 900; mm += 3.3) {
      const holes = [hole('first', 0, 0), holeAt('end', mm, BOX)]
      const layout = computeLayout(holes, BOX)
      expectValid(layout, holes, BOX)
      expectGoodSeams(layout, holes, BOX)
    }
  })

  it('leaves a single short section alone', () => {
    const layout = computeLayout([hole('a', 0, 0)], BOX)
    expect(sections(layout)).toHaveLength(1)
  })
})

describe('computeLayout: bad input throws at once', () => {
  function expectRejected(holes: Hole[], box: BoxProfile): void {
    const start = performance.now()
    let message: string | null = null
    try {
      computeLayout(holes, box)
    } catch (error) {
      message = (error as Error).message
    }
    expect(performance.now() - start, 'must fail immediately').toBeLessThan(1000)
    expect(message).not.toBeNull()
    // A deliberate message, not a crash from deeper in the code.
    expect(message).not.toMatch(/Invalid array length|call stack|Cannot read/i)
  }
  const one = [hole('a', 0, 1)]

  const positive = [
    'paperWidthMm',
    'lineSpanMm',
    'holeDiameterMm',
    'minRepeatGapMm',
    'mmPerBeat',
    'printScaleX',
    'printScaleY'
  ] as const

  it.each(positive.flatMap((key) => [0, -1, NaN, Infinity].map((value) => [key, value] as const)))(
    '%s = %f',
    (key, value) => expectRejected(one, profile({ [key]: value }))
  )

  it.each([-1, NaN, Infinity])('edgeMarginMm = %f', (value) =>
    expectRejected(one, profile({ edgeMarginMm: value }))
  )

  it.each(
    (['printScaleX', 'printScaleY'] as const).flatMap((key) =>
      [0.001, 0.5, 0.799, 1.251, 2, 20].map((value) => [key, value] as const)
    )
  )('%s = %f is outside 0.8 to 1.25', (key, value) => expectRejected(one, profile({ [key]: value })))

  it.each([-3, -1, -0.001, NaN, Infinity, -Infinity])('beat %f', (beat) => {
    expectRejected([hole('ok', 0, 0), hole('bad', 0, beat)], BOX)
  })

  it('accepts an edge margin of 0', () => {
    const box = profile({ edgeMarginMm: 0, paperWidthMm: 28 })
    const holes = [hole('a', 0, 0), hole('b', 14, 1)]
    expectValid(computeLayout(holes, box), holes, box)
  })

  it.each([
    [0.8, 0.8],
    [1.25, 1.25],
    [0.8, 1.25],
    [1.25, 0.8]
  ])('accepts print scales %f x %f at the limits', (printScaleX, printScaleY) => {
    const box = profile({ printScaleX, printScaleY })
    const holes = Array.from({ length: 200 }, (_, i) => hole(`h${i}`, i % 15, i * 0.75))
    const layout = computeLayout(holes, box)
    expectValid(layout, holes, box)
    expectGoodSeams(layout, holes, box)
  })
})

/** Asserts a prompt, readable refusal rather than a crash or a freeze. */
function expectRefused(holes: Hole[], box: BoxProfile): void {
  const start = performance.now()
  let message: string | null = null
  try {
    computeLayout(holes, box)
  } catch (error) {
    message = (error as Error).message
  }
  expect(performance.now() - start, 'must fail immediately').toBeLessThan(1000)
  expect(message).not.toBeNull()
  expect(message).not.toMatch(/Invalid array length|call stack|Cannot read|heap/i)
}

describe('computeLayout: maximum strip length of 100 m', () => {
  const MAX = 100_000
  /** A hole that makes the whole strip this long. */
  const endingAt = (totalMm: number, box: BoxProfile): Hole => {
    const probe = hole('p', 0, 1000 / box.mmPerBeat)
    const tail = computeLayout([probe], box).totalLengthMm - positionOf(computeLayout([probe], box), box, probe)
    return holeAt('end', totalMm - tail, box)
  }

  it.each([2, 8, 30])('accepts a strip just under the limit at %f mm per beat', (mmPerBeat) => {
    const box = profile({ mmPerBeat })
    const holes = [endingAt(MAX - 1, box)]
    const layout = computeLayout(holes, box)
    expect(layout.totalLengthMm).toBeCloseTo(MAX - 1, 4)
    expectValid(layout, holes, box)
  })

  it.each([2, 8, 30])('refuses a strip just over the limit at %f mm per beat', (mmPerBeat) => {
    const box = profile({ mmPerBeat })
    expectRefused([endingAt(MAX + 1, box)], box)
  })

  it.each([
    ['huge beat', 1e9, 8],
    ['largest beat', 1e308, 8],
    ['huge spacing', 1, 1e9],
    ['largest spacing', 1, 1e308],
    ['product overflowing to infinity', 1e200, 1e200],
    ['moderate beat and spacing', 1000, 1000]
  ])('refuses: %s', (_name, beat, mmPerBeat) => {
    expectRefused([hole('a', 0, 0), hole('b', 0, beat)], profile({ mmPerBeat }))
  })
})

describe('computeLayout: lines must fit on the paper', () => {
  it.each<[string, Partial<BoxProfile>]>([
    ['line span far wider than the paper', { lineSpanMm: 100 }],
    ['paper narrower than margin plus span', { paperWidthMm: 30 }],
    ['margin too large by 0.01 mm', { edgeMarginMm: 13.01 }],
    ['margin alone wider than the paper', { edgeMarginMm: 50 }]
  ])('refuses %s', (_name, overrides) => {
    expectRefused([hole('a', 0, 0), hole('b', 14, 1)], profile(overrides))
  })

  it.each([0, 3, 10, 13])('accepts an uneven margin of %f mm and keeps every line on the paper', (edgeMarginMm) => {
    const box = profile({ edgeMarginMm })
    const holes = [hole('low', 0, 0), hole('high', 14, 1)]
    for (const section of sections(computeLayout(holes, box))) {
      for (const y of section.lineYsMm) {
        expect(y).toBeGreaterThanOrEqual(section.yMm - EPS)
        expect(y).toBeLessThanOrEqual(section.yMm + box.paperWidthMm + EPS)
      }
      expect(Math.abs(section.lineYsMm[0]! - section.lineYsMm[14]!)).toBeCloseTo(28, 6)
    }
  })
})
