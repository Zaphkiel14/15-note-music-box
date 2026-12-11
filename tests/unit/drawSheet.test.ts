// The punch-sheet PDF, checked from the file's own drawing commands.
import { describe, expect, it } from 'vitest'
import { computeLayout } from '../../src/core/layout'
import type { BoxProfile, Hole, PageLayout, StripSection } from '../../src/core/types'
import { drawSheet } from '../../src/print/drawSheet'
import { hole, profile, rng } from './helpers'
import { bounds, clipped, readPdf, type Box, type Page, type Pdf, type Point, type Text } from './pdfRead'

const TOL = 0.1
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (pitch: number) => `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`

interface Sheet {
  box: BoxProfile
  holes: Hole[]
  layout: PageLayout
  pdf: Pdf
}

function sheet(holes: Hole[], overrides: Partial<BoxProfile> = {}, title = 'Test song'): Sheet {
  const box = profile(overrides)
  const layout = computeLayout(holes, box)
  return { box, holes, layout, pdf: readPdf(drawSheet(layout, box, title)) }
}

const song = Array.from({ length: 500 }, (_, i) => hole(`h${i}`, (i * 7) % 15, i * 0.9))
const dense = (() => {
  const out: Hole[] = []
  for (let i = 0; i < 1400; i++) out.push(hole(`d${i}`, i % 15, i * 0.25))
  return out
})()
const clustered = (() => {
  const random = rng(5)
  const out: Hole[] = []
  for (let beat = 0; beat < 200; beat += 0.25 + random() * 2) {
    const line = Math.floor(random() * 15)
    out.push(hole(`c${out.length}`, line, beat))
    if (random() < 0.4) out.push(hole(`c${out.length}`, (line + 2 + Math.floor(random() * 11)) % 15, beat))
  }
  return out
})()
const few = [hole('a', 0, 0), hole('b', 7, 4), hole('c', 14, 8)]

const CASES: [string, () => Sheet][] = [
  ['empty', () => sheet([])],
  ['short', () => sheet(few)],
  ['long', () => sheet(song)],
  ['dense', () => sheet(dense)],
  ['clustered', () => sheet(clustered)],
  ['low note on top', () => sheet(song, { lowNoteEdge: 'top' })],
  ['confirmed', () => sheet(song, { confirmed: true })],
  ['scale 1.03 x 0.97', () => sheet(song, { printScaleX: 1.03, printScaleY: 0.97 })],
  ['scale 0.97 x 1.03', () => sheet(song, { printScaleX: 0.97, printScaleY: 1.03 })],
  ['scale 0.9 x 1.1', () => sheet(clustered, { printScaleX: 0.9, printScaleY: 1.1 })],
  ['tight margins', () => sheet(clustered, { paperWidthMm: 30, edgeMarginMm: 1 })],
  ['no margin', () => sheet(clustered, { paperWidthMm: 28, edgeMarginMm: 0 })],
  ['uneven margin', () => sheet(clustered, { edgeMarginMm: 3 })],
  ['wide paper 70 mm', () => sheet(clustered, { paperWidthMm: 70, lineSpanMm: 57 })],
  ['large holes', () => sheet(few, { holeDiameterMm: 3 })],
  ['other pitches', () => sheet(song, { pitches: profile().pitches.map((p) => p + 1) })]
]

const cache = new Map<string, Sheet>()
function load(name: string): Sheet {
  if (!cache.has(name)) cache.set(name, CASES.find((c) => c[0] === name)![1]())
  return cache.get(name)!
}
const names = CASES.map((c) => c[0])

const sections = (layout: PageLayout) => layout.pages.flatMap((p) => p.sections)
/**
 * The PDF page that carries each layout page. Counted from the end, so that these
 * checks still mean something when the calibration page spills over; the page
 * count itself is asserted separately.
 */
const stripPages = (s: Sheet) =>
  s.layout.pages.map((page, i) => ({ page, drawn: s.pdf.pages[s.pdf.pages.length - s.layout.pages.length + i]! }))
const calibrationPages = (s: Sheet) => s.pdf.pages.slice(0, s.pdf.pages.length - s.layout.pages.length)
const words = (page: Page) => page.texts.map((t) => t.text).join(' ')

function circles(page: Page) {
  return page.paths.flatMap((path) =>
    path.subpaths
      .filter((s) => s.curves > 0)
      .map((s) => {
        const b = bounds(s.points)
        return {
          x: (b.left + b.right) / 2,
          y: (b.top + b.bottom) / 2,
          w: b.right - b.left,
          h: b.bottom - b.top,
          curves: s.curves,
          order: path.order,
          clip: path.clip,
          visible: (path.stroke && path.strokeGray < 0.6) || (path.fill && path.fillGray < 0.6)
        }
      })
  )
}

/** Every straight edge of every painted path. */
function edges(page: Page) {
  return page.paths.flatMap((path) =>
    path.subpaths
      .filter((s) => s.curves === 0)
      .flatMap((s) => {
        const points = s.closed ? [...s.points, s.points[0]!] : s.points
        return points.slice(1).map((b, i) => ({ a: points[i]!, b, path }))
      })
  )
}
const horizontal = (page: Page) =>
  edges(page)
    .filter((e) => Math.abs(e.a.y - e.b.y) < 0.01)
    .map((e) => ({ y: e.a.y, left: Math.min(e.a.x, e.b.x), right: Math.max(e.a.x, e.b.x), path: e.path }))
const vertical = (page: Page) =>
  edges(page)
    .filter((e) => Math.abs(e.a.x - e.b.x) < 0.01)
    .map((e) => ({ x: e.a.x, top: Math.min(e.a.y, e.b.y), bottom: Math.max(e.a.y, e.b.y), path: e.path }))

const middle = (t: Text) => ({ x: (t.box.left + t.box.right) / 2, y: (t.box.top + t.box.bottom) / 2 })
const within = (p: Point, box: Box) =>
  p.x >= box.left - 0.01 && p.x <= box.right + 0.01 && p.y >= box.top - 0.01 && p.y <= box.bottom + 0.01

/** Where a section's paper is drawn, printer correction included. */
const paper = (s: StripSection, box: BoxProfile): Box => ({
  left: s.xMm * box.printScaleX,
  right: (s.xMm + s.endMm - s.startMm) * box.printScaleX,
  top: s.yMm * box.printScaleY,
  bottom: (s.yMm + box.paperWidthMm) * box.printScaleY
})

describe.each(names)('pages: %s', (name) => {
  it('are A4 landscape, one or two calibration pages then one per layout page, at actual size', () => {
    const s = load(name)
    const calibration = calibrationPages(s)
    expect(calibration.length).toBeGreaterThanOrEqual(1)
    expect(calibration.length).toBeLessThanOrEqual(2)
    expect(words(calibration[0]!)).toMatch(/ruler/i)
    // No strip section among the calibration pages, and every later page has one.
    for (const page of calibration) expect(words(page)).not.toMatch(/\b\d+ of \d+\b/)
    for (const { drawn } of stripPages(s)) expect(words(drawn)).toMatch(/\b\d+ of \d+\b/)
    for (const page of s.pdf.pages) {
      expect(page.widthMm).toBeCloseTo(297, 1)
      expect(page.heightMm).toBeCloseTo(210, 1)
    }
    expect(s.pdf.source).toMatch(/\/PrintScaling\s*\/None/)
  })
})

describe.each(names)('holes: %s', (name) => {
  it('each appears once, in place and at true size, with no others', () => {
    const { layout, box, pdf, holes } = load(name)
    const [sx, sy] = [box.printScaleX, box.printScaleY]
    const total = sections(layout).reduce((n, s) => n + s.holes.length, 0)
    expect(total).toBe(holes.length)
    expect(calibrationPages(load(name)).flatMap(circles), 'no holes on the calibration page').toEqual([])

    for (const { page, drawn } of stripPages(load(name))) {
      const left = circles(drawn)
      const take = (x: number, y: number) => {
        const i = left.findIndex((c) => Math.abs(c.x - x) <= TOL && Math.abs(c.y - y) <= TOL)
        return i < 0 ? undefined : left.splice(i, 1)[0]
      }
      for (const section of page.sections) {
        for (const h of section.holes) {
          const found = take(h.xMm * sx, h.yMm * sy)
          expect(found, `hole ${h.holeId} on section ${section.number}`).toBeDefined()
          expect(Math.abs(found!.w - box.holeDiameterMm * sx)).toBeLessThanOrEqual(TOL)
          expect(Math.abs(found!.h - box.holeDiameterMm * sy)).toBeLessThanOrEqual(TOL)
          expect(found!.visible).toBe(true)
          expect(
            clipped({ left: found!.x - 0.01, right: found!.x + 0.01, top: found!.y - 0.01, bottom: found!.y + 0.01 }, found!.clip),
            `hole ${h.holeId} is clipped away`
          ).not.toBeNull()
        }
      }
      // Anything left over must be the other half of a hole that straddles a join.
      const all = sections(layout)
      for (const extra of left) {
        const allowed = all.some((own) =>
          own.holes.some((h) => {
            const position = own.startMm + h.xMm - own.xMm
            return [all[own.number - 2], all[own.number]].some((other) => {
              if (!other || !page.sections.includes(other)) return false
              const join = other.number > own.number ? own.endMm : own.startMm
              return (
                Math.abs(position - join) < box.holeDiameterMm / 2 &&
                Math.abs(extra.x - (other.xMm + position - other.startMm) * sx) <= TOL &&
                Math.abs(extra.y - other.lineYsMm[h.line]! * sy) <= TOL
              )
            })
          })
        )
        expect(allowed, `extra circle at ${extra.x.toFixed(2)}, ${extra.y.toFixed(2)}`).toBe(true)
      }
    }
  })

  it('are not covered by text or by anything painted over them', () => {
    const { pdf, box } = load(name)
    const radius = (Math.min(box.printScaleX, box.printScaleY) * box.holeDiameterMm) / 2
    const covered: string[] = []
    for (const [number, page] of pdf.pages.entries()) {
      const found = circles(page)
      for (const c of found) {
        for (const t of page.texts.filter((t) => !t.invisible)) {
          const dx = Math.max(t.box.left - c.x, 0, c.x - t.box.right)
          const dy = Math.max(t.box.top - c.y, 0, c.y - t.box.bottom)
          if (Math.hypot(dx, dy) < radius - 0.05) covered.push(`page ${number + 1}: "${t.text}" over ${c.x.toFixed(1)},${c.y.toFixed(1)}`)
        }
        for (const path of page.paths.filter((p) => p.fill && p.order > c.order && p.fillGray > 0.5)) {
          for (const sub of path.subpaths) {
            if (within(c, bounds(sub.points))) covered.push(`page ${number + 1}: pale fill over ${c.x.toFixed(1)},${c.y.toFixed(1)}`)
          }
        }
      }
    }
    expect(covered).toEqual([])
  })
})

describe.each(names)('margins: %s', (name) => {
  it('draws nothing beyond 10 mm apart from half a line width', () => {
    const { pdf } = load(name)
    const outside: string[] = []
    const check = (page: number, what: string, b: Box, slack: number) => {
      if (b.left < 10 - slack || b.right > 287 + slack || b.top < 10 - slack || b.bottom > 200 + slack) {
        outside.push(`page ${page + 1}: ${what} [${[b.left, b.right, b.top, b.bottom].map((v) => v.toFixed(2))}]`)
      }
    }
    for (const [i, page] of pdf.pages.entries()) {
      for (const path of page.paths) {
        for (const sub of path.subpaths) {
          const ink = clipped(bounds(sub.points), path.clip)
          if (ink) check(i, 'path', ink, (path.stroke ? path.lineWidthMm / 2 : 0) + 0.01)
        }
      }
      for (const t of page.texts) {
        const ink = clipped(t.box, t.clip)
        if (ink) check(i, `text "${t.text.slice(0, 40)}"`, ink, 0.01)
      }
    }
    expect(outside.slice(0, 8)).toEqual([])
  })
})

describe.each(names)('text collisions: %s', (name) => {
  it('does not print text over other text', () => {
    const { pdf } = load(name)
    const clashes: string[] = []
    for (const [i, page] of pdf.pages.entries()) {
      page.texts.forEach((a, k) =>
        page.texts.slice(k + 1).forEach((b) => {
          const w = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
          const h = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
          if (w > 0.2 && h > 0.2) clashes.push(`page ${i + 1}: "${a.text}" / "${b.text}"`)
        })
      )
    }
    expect(clashes.slice(0, 8)).toEqual([])
  })
})

/** The horizontal ruler and the vertical one: a long line with eleven major ticks. */
function rulers(page: Page, box: BoxProfile) {
  const [sx, sy] = [box.printScaleX, box.printScaleY]
  const across = horizontal(page).filter((l) => Math.abs(l.right - l.left - 100 * sx) < 0.01)
  const down = vertical(page).filter((l) => Math.abs(l.bottom - l.top - 100 * sy) < 0.01)
  const ticksAcross = across.filter((l) =>
    Array.from({ length: 11 }, (_, k) => l.left + k * 10 * sx).every((x) =>
      vertical(page).some((v) => Math.abs(v.x - x) < 0.01 && v.top <= l.y + 0.01 && v.bottom >= l.y - 0.01)
    )
  )
  const ticksDown = down.filter((l) =>
    Array.from({ length: 11 }, (_, k) => l.top + k * 10 * sy).every((y) =>
      horizontal(page).some((h) => Math.abs(h.y - y) < 0.01 && h.left <= l.x + 0.01 && h.right >= l.x - 0.01)
    )
  )
  return { across: ticksAcross, down: ticksDown }
}

describe('calibration rulers', () => {
  const scales: [number, number][] = [[1, 1], [1.03, 0.97], [0.97, 1.03], [0.9, 1.1], [1.15, 0.85], [0.8, 0.8], [1.25, 1.25], [1.25, 0.8], [0.8, 1.25]]

  it.each(scales)('are 100 mm times the scale at %f x %f, with labels at both ends', (printScaleX, printScaleY) => {
    const { pdf, box } = sheet(few, { printScaleX, printScaleY })
    const page = pdf.pages[0]!
    const found = rulers(page, box)
    expect(found.across, 'left-to-right ruler').toHaveLength(1)
    expect(found.down, 'top-to-bottom ruler').toHaveLength(1)
    const across = found.across[0]!
    const down = found.down[0]!
    const label = (text: string, at: Point, axis: 'x' | 'y') =>
      page.texts.some((t) => t.text === text && Math.abs(middle(t)[axis] - at[axis]) < 1.5)
    expect(label('0', { x: across.left, y: across.y }, 'x')).toBe(true)
    expect(label('100', { x: across.left + 100 * printScaleX, y: across.y }, 'x')).toBe(true)
    expect(label('0', { x: down.x, y: down.top }, 'y')).toBe(true)
    expect(label('100', { x: down.x, y: down.top + 100 * printScaleY }, 'y')).toBe(true)
  })

  it.each([[0.96, 1.02], [1.04, 0.94], [0.9, 0.9]])(
    'print at 100 mm after correcting a printer that scales by %f x %f',
    (px, py) => {
      let box = profile()
      const measureOnPaper = () => {
        const found = rulers(readPdf(drawSheet(computeLayout(few, box), box, 't')).pages[0]!, box)
        const [a, d] = [found.across[0]!, found.down[0]!]
        return { x: (a.right - a.left) * px, y: (d.bottom - d.top) * py }
      }
      const first = measureOnPaper()
      box = { ...box, printScaleX: (box.printScaleX * 100) / first.x, printScaleY: (box.printScaleY * 100) / first.y }
      const second = measureOnPaper()
      expect(second.x).toBeCloseTo(100, 1)
      expect(second.y).toBeCloseTo(100, 1)
    }
  )

  // The corners of the accepted range, with the usual and a wide strip.
  const corners = [[1, 1], [1.25, 1], [1, 1.25], [1.25, 1.25], [0.8, 0.8], [0.8, 1.25], [1.25, 0.8]] as const
  it.each([41, 70, 120].flatMap((width) => corners.map(([x, y]) => [width, x, y] as const)))(
    '%i mm paper at %f x %f: one or two calibration pages, inside the margins',
    (paperWidthMm, printScaleX, printScaleY) => {
      const s = sheet(few, { paperWidthMm, lineSpanMm: paperWidthMm - 13, printScaleX, printScaleY })
      const calibration = calibrationPages(s)
      expect(calibration.length).toBeGreaterThanOrEqual(1)
      expect(calibration.length).toBeLessThanOrEqual(2)
      for (const page of calibration) {
        const all = page.paths.flatMap((p) => p.subpaths.flatMap((t) => t.points))
        for (const t of page.texts) all.push({ x: t.box.left, y: t.box.top }, { x: t.box.right, y: t.box.bottom })
        const b = bounds(all)
        expect(b.left).toBeGreaterThanOrEqual(9.5)
        expect(b.top).toBeGreaterThanOrEqual(9.5)
        expect(b.right).toBeLessThanOrEqual(287.5)
        expect(b.bottom).toBeLessThanOrEqual(200.5)
      }
    }
  )
})

describe.each(names)('test piece and note names: %s', (name) => {
  it('names every line with the pitch punched on it, on each section', () => {
    const s = load(name)
    for (const { page, drawn } of stripPages(s)) {
      for (const section of page.sections) {
        const area = paper(section, s.box)
        s.box.pitches.forEach((pitch, line) => {
          const y = section.lineYsMm[line]! * s.box.printScaleY
          const here = drawn.texts.filter(
            (t) => /^[A-G]#?-?\d$/.test(t.text) && within(middle(t), area) && Math.abs(middle(t).y - y) < 0.6
          )
          // A very short last piece may have no room for names.
          if (section.endMm - section.startMm < 12 && here.length === 0) return
          expect(here.map((t) => t.text), `section ${section.number} line ${line}`).toContain(noteName(pitch))
          expect(new Set(here.map((t) => t.text)).size).toBe(1)
        })
      }
    }
  })

  it('draws every note line across each section', () => {
    const s = load(name)
    for (const { page, drawn } of stripPages(s)) {
      const found = horizontal(drawn)
      for (const section of page.sections) {
        const area = paper(section, s.box)
        for (const y of section.lineYsMm) {
          const covering = found.filter((l) => Math.abs(l.y - y * s.box.printScaleY) < TOL && l.right >= area.right - 0.5)
          expect(covering.length, `section ${section.number}, line at ${y}`).toBeGreaterThan(0)
          expect(Math.min(...covering.map((l) => l.left))).toBeLessThanOrEqual(area.left + 12)
        }
      }
    }
  })

  it('has a calibration test piece with the same width, lines and names', () => {
    const s = load(name)
    // Wherever it is among the calibration pages.
    const page = calibrationPages(s).find((p) => /Test piece:/.test(words(p)))!
    const { printScaleY: sy, paperWidthMm, pitches } = s.box
    const reference = sections(s.layout)[0]!
    const offsets = reference.lineYsMm.map((y) => (y - reference.yMm) * sy)
    // The piece is a box of the paper's height: find a top edge with all lines below it.
    const lines = horizontal(page)
    const top = lines.find(
      (edge) =>
        lines.some((l) => Math.abs(l.y - edge.y - paperWidthMm * sy) < TOL && Math.abs(l.left - edge.left) < TOL) &&
        offsets.every((o) => lines.some((l) => Math.abs(l.y - edge.y - o) < TOL && l.left < edge.right && l.right > edge.left))
    )
    expect(top, 'test piece of true width with all lines').toBeDefined()
    pitches.forEach((pitch, line) => {
      const y = top!.y + offsets[line]!
      const names = page.texts.filter((t) => /^[A-G]#?-?\d$/.test(t.text) && Math.abs(middle(t).y - y) < 0.6)
      expect(names.map((t) => t.text), `test piece line ${line}`).toContain(noteName(pitch))
    })
    // And no extra lines inside the piece that could be mistaken for note lines.
    const inside = new Set(
      lines
        .filter((l) => l.y > top!.y + 0.01 && l.y < top!.y + paperWidthMm * sy - 0.01 && l.right - l.left > 40)
        .map((l) => (l.y - top!.y).toFixed(1))
    )
    expect(inside.size).toBeLessThanOrEqual(pitches.length)
  })
})

describe.each(names)('cutting and joining: %s', (name) => {
  it('outlines each section at its true size with solid lines', () => {
    const s = load(name)
    for (const { page, drawn } of stripPages(s)) {
      const solidH = horizontal(drawn).filter((l) => l.path.dash.length === 0)
      const solidV = vertical(drawn).filter((l) => l.path.dash.length === 0)
      for (const section of page.sections) {
        const area = paper(section, s.box)
        for (const y of [area.top, area.bottom]) {
          expect(
            solidH.some((l) => Math.abs(l.y - y) < TOL && l.left <= area.left + TOL && l.right >= area.right - TOL),
            `section ${section.number} edge at y ${y.toFixed(1)}`
          ).toBe(true)
        }
        for (const x of [area.left, area.right]) {
          expect(
            solidV.some((l) => Math.abs(l.x - x) < TOL && l.top <= area.top + TOL && l.bottom >= area.bottom - TOL) ||
              // The edge a tab hangs from is not cut: the tab stays attached.
              (x === area.right && section.joinsNext),
            `section ${section.number} edge at x ${x.toFixed(1)}`
          ).toBe(true)
        }
      }
    }
  })

  it('numbers every section "n of N" in order', () => {
    const s = load(name)
    const count = sections(s.layout).length
    for (const { page, drawn } of stripPages(s)) {
      for (const section of page.sections) {
        const area = paper(section, s.box)
        const label = drawn.texts.find((t) => t.text === `${section.number} of ${count}` && within(middle(t), area))
        // A very short last piece may need the number elsewhere on it.
        const anywhere = drawn.texts.some((t) => t.text.includes(`${section.number} of ${count}`))
        expect(label !== undefined || anywhere, `section ${section.number} of ${count}`).toBe(true)
        if (section.endMm - section.startMm >= 40) expect(label).toBeDefined()
      }
    }
  })

  it('warns "don\'t punch" on every page exactly when the box is unmeasured', () => {
    const s = load(name)
    s.pdf.pages.forEach((page, i) => {
      const warned = /don.t punch|not measured/i.test(words(page))
      expect(warned, `page ${i + 1}`).toBe(!s.box.confirmed)
      if (!s.box.confirmed) expect(words(page)).toMatch(/don.t punch/i)
    })
  })
})

describe.each(names)('join marks: %s', (name) => {
  it('mark every join with a fold line, a tab of the layout width and matching arrows', () => {
    const s = load(name)
    const [sx, sy] = [s.box.printScaleX, s.box.printScaleY]
    for (const { page, drawn } of stripPages(s)) {
      const triangles = drawn.paths
        .filter((p) => p.fill)
        .flatMap((p) => p.subpaths.filter((t) => t.curves === 0 && new Set(t.points.map((q) => `${q.x},${q.y}`)).size === 3))
        .map((t) => bounds(t.points))
      for (const section of page.sections) {
        const area = paper(section, s.box)
        const near = (x: number) =>
          triangles
            .filter((t) => Math.abs(x === area.right ? t.right - x : t.left - x) < 0.1 && t.top >= area.top - 0.1 && t.bottom <= area.bottom + 0.1)
            .map((t) => ((t.top + t.bottom) / 2 - area.top) / sy)
            .sort((a, b) => a - b)
        if (section.joinsNext) {
          const dashed = [...horizontal(drawn), ...vertical(drawn)].filter((l) => l.path.dash.length > 0)
          expect(
            vertical(drawn).some((l) => l.path.dash.length > 0 && Math.abs(l.x - area.right) < TOL && l.top <= area.top + TOL && l.bottom >= area.bottom - TOL),
            `fold line of section ${section.number}`
          ).toBe(true)
          const tabEnd = area.right + s.layout.glueTabMm * sx
          expect(dashed.some((l) => 'x' in l && Math.abs(l.x - tabEnd) < TOL), `tab end of section ${section.number}`).toBe(true)
          expect(near(area.right).length, `arrows before join ${section.number}`).toBeGreaterThanOrEqual(2)
        }
        if (section.joinsPrevious) {
          expect(near(area.left).length, `arrows after join ${section.number - 1}`).toBeGreaterThanOrEqual(2)
        }
        if (section.joinsPrevious && section.joinsNext) expect(near(area.left)).toEqual(near(area.right).map((v) => expect.closeTo(v, 2)))
      }
    }
  })
})

describe('titles', () => {
  const printable = /^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/
  const titles: [string, string][] = [
    ['emoji', 'Party 🎉🎂 song'],
    ['Chinese', '小星星 变奏曲'],
    ['accents', 'Für Élise: Ça déjà vu, señor'],
    ['300 characters', 'Long title '.repeat(28).slice(0, 300)],
    ['300 without spaces', 'W'.repeat(300)],
    ['nothing', ''],
    ['PDF syntax', 'a) (b \\ c ( %% <</X>>'],
    ['control characters', 'two\nlines\tand\u0000nul\r'],
    ['only emoji', '🎵🎵🎵'],
    ['right to left', 'שיר قصيدة']
  ]

  it.each(titles)('%s: draws without garbage, overflow or covered holes', (_kind, title) => {
    const { pdf, box } = sheet(clustered, {}, title)
    for (const page of pdf.pages) {
      for (const t of page.texts) {
        expect(t.text, `printed: ${JSON.stringify(t.text)}`).toMatch(printable)
        expect(t.box.left).toBeGreaterThanOrEqual(9.99)
        expect(t.box.right).toBeLessThanOrEqual(287.01)
        for (const c of circles(page)) {
          const dx = Math.max(t.box.left - c.x, 0, c.x - t.box.right)
          const dy = Math.max(t.box.top - c.y, 0, c.y - t.box.bottom)
          expect(Math.hypot(dx, dy), `"${t.text.slice(0, 30)}" over a hole`).toBeGreaterThan(box.holeDiameterMm / 2 - 0.05)
        }
      }
    }
  })

  it('keeps accented letters as written', () => {
    const { pdf } = sheet(few, {}, 'Für Élise: Ça déjà vu, señor')
    expect(words(pdf.pages[0]!)).toContain('Für Élise: Ça déjà vu, señor')
  })

  it('never prints other letters in place of ones it cannot show', () => {
    const { pdf } = sheet(few, {}, '小星星 🎉 abc')
    const line = pdf.pages[0]!.texts.find((t) => t.text.includes('abc'))!
    expect(line.text.replace(/^Song:\s*/, '')).toMatch(/^[\s?…\-_.·*]*abc$/)
  })
})

describe('page 1 tells a newcomer how to make the strip', () => {
  const page1 = () => words(sheet(few).pdf.pages[0]!).replace(/\s+/g, ' ')

  it.each<[string, RegExp]>([
    ['what to punch', /punch every circle, centred on its cross/i],
    ['which side up and which end first', /printed side up, arrow end first/i],
    ['what to do when the test piece does not match', /don.t match, measure/i],
    ['how to cut around the glue tab', /around the dashed glue tabs/i],
    ['not to cut dotted lines', /never cut along a dotted line/i]
  ])('says %s', (_what, wording) => expect(page1()).toMatch(wording))

  it('labels later sections "toward start" and only the first as going in first', () => {
    const { pdf } = sheet(song)
    const text = pdf.pages.slice(1).map(words).join(' ')
    const count = sections(computeLayout(song, profile())).length
    expect(text).not.toMatch(/start of song/i)
    expect(text.match(/toward start/g)).toHaveLength(count - 1)
    expect(text.match(/this end goes in first/g)).toHaveLength(1)
  })
})

describe('page 1 instructions fit at every print scale with a long title', () => {
  const scales = [0.8, 1, 1.25]
  const titles = ['A rather long song title, with many words in it. '.repeat(8), 'W'.repeat(300)]
  const cases = [41, 70, 120].flatMap((width) =>
    scales.flatMap((x) => scales.flatMap((y) => [false, true].map((confirmed) => [width, x, y, confirmed] as const)))
  )

  it.each(cases)('%i mm paper at %f x %f, measured: %s', (paperWidthMm, printScaleX, printScaleY, confirmed) => {
    for (const title of titles) {
      const s = sheet(few, { paperWidthMm, lineSpanMm: paperWidthMm - 13, printScaleX, printScaleY, confirmed }, title)
      const page = s.pdf.pages[0]!
      expect(words(page)).toMatch(/9\. Feed the punched strip/)
      const problems: string[] = []
      page.texts.forEach((a, k) => {
        const t = a.box
        if (t.left < 9.99 || t.right > 287.01 || t.top < 9.99 || t.bottom > 200.01) problems.push(`outside: "${a.text}"`)
        for (const b of page.texts.slice(k + 1)) {
          const w = Math.min(t.right, b.box.right) - Math.max(t.left, b.box.left)
          const h = Math.min(t.bottom, b.box.bottom) - Math.max(t.top, b.box.top)
          if (w > 0.2 && h > 0.2) problems.push(`"${a.text}" over "${b.text}"`)
        }
      })
      // The instruction column must stay clear of the rulers and the test piece.
      const heading = page.texts.find((t) => t.text.startsWith('Song:'))!
      for (const a of page.texts.filter((t) => Math.abs(t.x - heading.x) < 0.01)) {
        for (const { a: p, b: q } of edges(page)) {
          const w = Math.min(a.box.right, Math.max(p.x, q.x)) - Math.max(a.box.left, Math.min(p.x, q.x))
          const h = Math.min(a.box.bottom, Math.max(p.y, q.y)) - Math.max(a.box.top, Math.min(p.y, q.y))
          if (w >= 0 && h >= 0) problems.push(`line through "${a.text}"`)
        }
      }
      expect(problems.slice(0, 5)).toEqual([])
    }
  })
})

/** Distance from a point to a filled triangle; 0 when inside. */
function distanceToTriangle(p: Point, t: Point[]): number {
  const sides = [[t[0]!, t[1]!], [t[1]!, t[2]!], [t[2]!, t[0]!]] as const
  const turn = sides.map(([a, b]) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x))
  if (turn.every((v) => v >= 0) || turn.every((v) => v <= 0)) return 0
  return Math.min(
    ...sides.map(([a, b]) => {
      const [dx, dy] = [b.x - a.x, b.y - a.y]
      const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)))
      return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy)
    })
  )
}

// A mark may graze a circle's outline from underneath, but must not hide the hole:
// it stays off the cross at the centre and the circle is painted over it.
describe('join marks never hide a hole, even with holes on every line up to each join', () => {
  it.each([0, 1, 2, 2.75, 6.5])('edge margin %f mm', (edgeMarginMm) => {
    const holes = Array.from({ length: 15 }, (_, line) =>
      Array.from({ length: 600 }, (_, i) => hole(`h${line}-${i}`, line, (line % 4) * 0.06 + i * 0.25))
    ).flat()
    const s = sheet(holes, { paperWidthMm: 28 + 2 * edgeMarginMm, edgeMarginMm })
    let marks = 0
    const hits: string[] = []
    for (const { page, drawn } of stripPages(s)) {
      const triangles = drawn.paths
        .filter((p) => p.fill && p.fillGray < 0.5)
        .flatMap((p) =>
          p.subpaths
            .filter((t) => t.curves === 0)
            .map((t) => ({
              order: p.order,
              points: [...new Map(t.points.map((q) => [`${q.x.toFixed(3)},${q.y.toFixed(3)}`, q])).values()]
            }))
        )
        .filter((t) => t.points.length === 3)
        // Join marks sit against a section's left or right edge.
        .filter((t) => {
          const b = bounds(t.points)
          return page.sections.some(
            (x) => Math.abs(b.left - x.xMm) < 0.15 || Math.abs(b.right - (x.xMm + x.endMm - x.startMm)) < 0.15
          )
        })
      marks += triangles.length
      const found = circles(drawn)
      for (const t of triangles) {
        for (const c of found) {
          const near = distanceToTriangle(c, t.points)
          if (near < c.w * 0.28 || (near < c.w / 2 && t.order > c.order)) hits.push(`${c.x.toFixed(2)},${c.y.toFixed(2)}`)
        }
      }
    }
    expect(marks, 'marks found').toBeGreaterThanOrEqual(4 * (sections(s.layout).length - 1))
    expect(hits.slice(0, 8)).toEqual([])
  }, 60000)
})
