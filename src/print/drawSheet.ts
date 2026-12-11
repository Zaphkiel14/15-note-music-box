// Draws the punch sheet as a PDF. Plain module: no React, no window access.
//
// Everything here is worked out in "paper millimetres", the sizes wanted on the
// printed sheet, which are also the units of PageLayout. Only X() and Y() apply
// the printer correction, at the moment something is put on the page.

import { jsPDF } from 'jspdf'
import type { BoxProfile, LayoutHole, PageLayout, StripSection } from '../core/types'

const MM_PER_PT = 25.4 / 72
/** Helvetica capitals are about this tall, as a share of the font size. */
const CAP = 0.72
const TEST_PIECE_MM = 150
const UNMEASURED = 'NOT MEASURED: DON’T PUNCH'

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

interface Circle {
  x: number
  y: number
  r: number
}

/** Things a label must stay clear of. */
interface Taken {
  circles: Circle[]
  boxes: Box[]
}

interface Pen {
  doc: jsPDF
  sx: number
  sy: number
  X: (mm: number) => number
  Y: (mm: number) => number
}

const SUBSTITUTES: Record<string, string> = {
  '♯': '#',
  '♭': 'b',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...'
}

/** The built-in PDF fonts only draw Western European characters. */
function printable(text: string): string {
  let result = ''
  for (const char of text.normalize('NFC')) {
    const plain = SUBSTITUTES[char] ?? char
    if (/^[\x20-\x7e\xa0-\xff]+$/.test(plain)) result += plain
    else if (/\s/.test(plain)) result += ' '
    // Keep the base letter of an accented one; drop what can't be drawn at all.
    else result += plain.normalize('NFKD').replace(/[^\x20-\x7e]/g, '')
  }
  return result.replace(/\s+/g, ' ').trim()
}

function printableTitle(title: string): string {
  const result = printable(title)
  // A handful of leftover letters or punctuation would only look like a fault.
  const letters = (text: string) => (text.match(/[\p{L}\p{N}]/gu) ?? []).length
  return letters(result) >= Math.max(1, letters(title) / 2) ? result : 'Untitled song'
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (pitch: number): string => `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`

// ------------------------------------------------------------------ Primitives

function stroke(pen: Pen, grey: number, widthMm: number): void {
  pen.doc.setDrawColor(grey)
  pen.doc.setLineWidth(widthMm)
}

function line(pen: Pen, x0: number, y0: number, x1: number, y1: number): void {
  pen.doc.line(pen.X(x0), pen.Y(y0), pen.X(x1), pen.Y(y1))
}

function setFont(pen: Pen, sizePt: number, bold = false): void {
  pen.doc.setFont('helvetica', bold ? 'bold' : 'normal')
  pen.doc.setFontSize(sizePt)
  pen.doc.setTextColor(0)
}

/** Width a string takes on the printed sheet, in the current font. */
const textWidth = (pen: Pen, text: string): number => pen.doc.getTextWidth(text) / pen.sx

function write(pen: Pen, text: string, x: number, baseline: number): void {
  pen.doc.text(text, pen.X(x), pen.Y(baseline))
}

// ------------------------------------------------------------- Label placement

function isFree(box: Box, taken: Taken): boolean {
  const overlaps = (other: Box) =>
    box.x0 < other.x1 && box.x1 > other.x0 && box.y0 < other.y1 && box.y1 > other.y0
  const touches = ({ x, y, r }: Circle) =>
    Math.hypot(x - Math.max(box.x0, Math.min(x, box.x1)), y - Math.max(box.y0, Math.min(y, box.y1))) < r
  return !taken.boxes.some(overlaps) && !taken.circles.some(touches)
}

/** First free spot for a box, trying each height in turn from left to right. */
function findSpot(
  width: number,
  height: number,
  centresY: readonly number[],
  fromX: number,
  toX: number,
  taken: Taken
): Box | undefined {
  for (const y of centresY) {
    for (let x = fromX; x + width <= toX; x += 0.5) {
      const box = { x0: x, x1: x + width, y0: y - height / 2, y1: y + height / 2 }
      if (isFree(box, taken)) return box
    }
  }
  return undefined
}

// ---------------------------------------------------------------------- Strip

interface Piece {
  left: number
  top: number
  length: number
  /** Page y of each note line, index = line index. */
  lineYs: number[]
}

/** Note names, sitting on their lines near the left end, clear of every hole. */
function drawNoteNames(pen: Pen, piece: Piece, profile: BoxProfile, taken: Taken): void {
  const spacing = profile.lineSpanMm / (profile.pitches.length - 1)
  let size = Math.min(6, Math.max(4, (spacing * 0.9) / MM_PER_PT))
  const capHalf = () => (size * MM_PER_PT * CAP) / pen.sy / 2
  // With next to no edge margin an outer name has to sit below (or above) its line.
  // Small type keeps that shift slight enough to stay with the line.
  const bottom = piece.top + profile.paperWidthMm
  if (piece.lineYs.some((y) => y - piece.top < capHalf() || bottom - y < capHalf())) {
    size = Math.min(size, (1.1 * pen.sy) / (MM_PER_PT * CAP))
  }
  setFont(pen, size, true)
  const names = profile.pitches.map(noteName)
  const width = Math.max(...names.map((name) => textWidth(pen, name))) + 0.6
  const height = Math.min(spacing, (size * MM_PER_PT) / pen.sy)

  const boxAt = (x: number, y: number): Box => ({ x0: x, x1: x + width, y0: y - height / 2, y1: y + height / 2 })
  const last = piece.left + piece.length - width - 1
  const columns: number[] = []
  for (let x = piece.left + 1.5; x <= last; x += 0.5) columns.push(x)
  // One tidy column near the left end if there is room for it, otherwise each
  // name where it first fits.
  const column = columns.find(
    (x) => x <= piece.left + 25 && piece.lineYs.every((y) => isFree(boxAt(x, y), taken))
  )

  const placed: Box[] = []
  piece.lineYs.forEach((y, i) => {
    const x = column ?? columns.find((candidate) => isFree(boxAt(candidate, y), taken))
    if (x === undefined) return
    const box = boxAt(x, y)
    pen.doc.setFillColor('#ffffff')
    // The white background stops at the paper's edge.
    const from = Math.max(box.y0, piece.top + 0.15)
    const to = Math.min(box.y1, piece.top + profile.paperWidthMm - 0.15)
    pen.doc.rect(pen.X(box.x0), pen.Y(from), width * pen.sx, (to - from) * pen.sy, 'F')
    const centre = Math.min(bottom - capHalf(), Math.max(piece.top + capHalf(), y))
    write(pen, names[i]!, x + 0.3, centre + capHalf())
    placed.push(box)
  })
  taken.boxes.push(...placed)
}

/** Paper, note lines and, when given, beat lines. */
function drawPaper(
  pen: Pen,
  piece: Piece,
  profile: BoxProfile,
  beats: { x: number; strong: boolean }[],
  joinsNext: boolean
): void {
  const right = piece.left + piece.length
  const bottom = piece.top + profile.paperWidthMm

  for (const { x, strong } of beats) {
    stroke(pen, strong ? 140 : 190, strong ? 0.18 : 0.1)
    line(pen, x, piece.top, x, bottom)
  }
  piece.lineYs.forEach((y, i) => {
    const isC = profile.pitches[i]! % 12 === 0
    stroke(pen, isC ? 40 : 110, isC ? 0.18 : 0.12)
    line(pen, piece.left, y, right, y)
  })

  // Solid lines are cut lines.
  stroke(pen, 0, 0.2)
  line(pen, piece.left, piece.top, right, piece.top)
  line(pen, piece.left, bottom, right, bottom)
  line(pen, piece.left, piece.top, piece.left, bottom)
  if (joinsNext) {
    // The join itself is not cut: the glue tab stays attached.
    stroke(pen, 0, 0.15)
    pen.doc.setLineDashPattern([0.5, 0.8], 0)
  }
  line(pen, right, piece.top, right, bottom)
  pen.doc.setLineDashPattern([], 0)
}

/** A hole outline with a cross at its centre, kept inside the paper. */
function drawHole(pen: Pen, hole: Circle, piece: Piece, profile: BoxProfile, rightLimit: number): void {
  const { doc } = pen
  const clipped =
    hole.x - hole.r < piece.left ||
    hole.y - hole.r < piece.top ||
    hole.y + hole.r > piece.top + profile.paperWidthMm
  if (clipped) {
    doc.saveGraphicsState()
    doc.rect(
      pen.X(piece.left),
      pen.Y(piece.top),
      (rightLimit - piece.left) * pen.sx,
      profile.paperWidthMm * pen.sy,
      null
    )
    doc.clip()
    doc.discardPath()
  }
  stroke(pen, 0, 0.18)
  doc.ellipse(pen.X(hole.x), pen.Y(hole.y), hole.r * pen.sx, hole.r * pen.sy, 'S')
  const arm = Math.min(0.6, hole.r * 0.6)
  stroke(pen, 0, 0.12)
  // A centre outside the paper belongs to the neighbouring section.
  if (hole.x >= piece.left) {
    line(pen, hole.x - arm, hole.y, hole.x + arm, hole.y)
    line(pen, hole.x, hole.y - arm, hole.x, hole.y + arm)
  }
  if (clipped) doc.restoreGraphicsState()
}

/**
 * Holes to draw on a section, in its page coordinates: its own, plus any from a
 * neighbour that straddle the join, so the two halves make one circle when glued.
 */
function holesFor(sections: StripSection[], index: number, r: number): Circle[] {
  const section = sections[index]!
  const moved = (from: StripSection, hole: LayoutHole): Circle => ({
    x: section.xMm + (from.startMm + (hole.xMm - from.xMm)) - section.startMm,
    y: section.yMm + (hole.yMm - from.yMm),
    r
  })
  const circles = section.holes.map((hole) => ({ x: hole.xMm, y: hole.yMm, r }))
  const previous = sections[index - 1]
  const next = sections[index + 1]
  if (previous) {
    const near = previous.holes.map((hole) => moved(previous, hole))
    circles.push(...near.filter((circle) => circle.x + r > section.xMm))
  }
  if (next) {
    const end = section.xMm + (section.endMm - section.startMm)
    const near = next.holes.map((hole) => moved(next, hole))
    circles.push(...near.filter((circle) => circle.x - r < end))
  }
  return circles
}

/** Half of a diamond: the other half is on the neighbouring section. */
function drawAlignmentMark(pen: Pen, edge: number, y: number, half: number, direction: 1 | -1, taken: Taken): void {
  const tip = edge + 3 * direction
  pen.doc.setFillColor('#000000')
  pen.doc.triangle(pen.X(edge), pen.Y(y - half), pen.X(edge), pen.Y(y + half), pen.X(tip), pen.Y(y), 'F')
  // The extra room keeps a label's arrow from reading as part of the mark.
  taken.boxes.push({ x0: Math.min(edge, tip) - 1, x1: Math.max(edge, tip) + 1, y0: y - half, y1: y + half })
}

interface Mark {
  /** Distance from the paper's top edge. */
  fromTop: number
  half: number
}

/**
 * One mark towards each edge, at the same heights on every section. They sit in
 * the edge bands, or, when a band is too narrow, between two note lines where no
 * hole comes near any join.
 */
function alignmentMarks(sections: StripSection[], profile: BoxProfile): Mark[] {
  const r = profile.holeDiameterMm / 2
  const first = sections[0]!
  const lines = first.lineYsMm.map((y) => y - first.yMm).sort((a, b) => a - b)
  const spacing = lines[1]! - lines[0]!
  const gaps = lines.slice(1).map((y, i) => (y + lines[i]!) / 2)
  const half = Math.min(1.4, Math.max(0.4, spacing / 2 - r - 0.1))

  // Holes close to a join, by height.
  const nearJoins = sections.flatMap((section, index) => {
    const end = section.xMm + (section.endMm - section.startMm)
    return holesFor(sections, index, r)
      .filter(
        ({ x }) =>
          (section.joinsPrevious && x - r < section.xMm + 3) || (section.joinsNext && x + r > end - 3)
      )
      .map(({ y }) => y - section.yMm)
  })
  const clear = (fromTop: number) => nearJoins.every((y) => Math.abs(y - fromTop) >= r + half)

  const mark = (band: number, bandCentre: number, fromEdge: number[]): Mark => {
    const inBand = Math.min(1.4, band / 2 - 0.3)
    if (inBand >= 0.5) return { fromTop: bandCentre, half: inBand }
    return { fromTop: fromEdge.find(clear) ?? fromEdge[0]!, half }
  }
  const topBand = Math.max(0, lines[0]! - r)
  const bottomBand = Math.max(0, profile.paperWidthMm - lines[lines.length - 1]! - r)
  const middle = Math.ceil(gaps.length / 2)
  return [
    mark(topBand, topBand / 2, gaps.slice(0, middle)),
    mark(bottomBand, profile.paperWidthMm - bottomBand / 2, gaps.slice(middle).reverse())
  ]
}

/** Left-pointing arrow: the way the strip travels into the box. */
function drawArrow(pen: Pen, x: number, y: number): void {
  stroke(pen, 0, 0.25)
  line(pen, x, y, x + 5, y)
  pen.doc.setFillColor('#000000')
  pen.doc.triangle(pen.X(x), pen.Y(y), pen.X(x + 1.8), pen.Y(y - 0.9), pen.X(x + 1.8), pen.Y(y + 0.9), 'F')
}

function drawSection(
  pen: Pen,
  layout: PageLayout,
  sections: StripSection[],
  index: number,
  profile: BoxProfile,
  title: string,
  marks: Mark[]
): void {
  const section = sections[index]!
  const piece: Piece = {
    left: section.xMm,
    top: section.yMm,
    length: section.endMm - section.startMm,
    lineYs: section.lineYsMm
  }
  const right = piece.left + piece.length
  const bottom = piece.top + profile.paperWidthMm
  const tabEnd = section.joinsNext ? right + layout.glueTabMm : right
  const r = profile.holeDiameterMm / 2

  const beats: { x: number; strong: boolean }[] = []
  const firstBeat = Math.max(0, Math.ceil((section.startMm - layout.leadInMm) / profile.mmPerBeat))
  for (let beat = firstBeat; ; beat++) {
    const position = layout.leadInMm + beat * profile.mmPerBeat
    if (position >= section.endMm) break
    beats.push({ x: piece.left + position - section.startMm, strong: beat % 4 === 0 })
  }
  drawPaper(pen, piece, profile, beats, section.joinsNext)

  const circles = holesFor(sections, index, r)
  // A little air between a label and a hole.
  const taken: Taken = { circles: circles.map((c) => ({ ...c, r: c.r + 0.3 })), boxes: [] }

  // The bands above the first line and below the last never hold a hole.
  const firstY = Math.min(...piece.lineYs)
  const lastY = Math.max(...piece.lineYs)
  const topBand = Math.max(0, firstY - r - piece.top)
  const bottomBand = Math.max(0, bottom - lastY - r)
  const topY = piece.top + topBand / 2
  const bottomY = bottom - bottomBand / 2
  const between = piece.lineYs.slice(1).map((y, i) => (y + piece.lineYs[i]!) / 2)

  for (const { fromTop, half } of marks) {
    if (section.joinsPrevious) drawAlignmentMark(pen, piece.left, piece.top + fromTop, half, 1, taken)
    if (section.joinsNext) drawAlignmentMark(pen, right, piece.top + fromTop, half, -1, taken)
  }

  for (const circle of circles) drawHole(pen, circle, piece, profile, tabEnd)
  drawNoteNames(pen, piece, profile, taken)

  const height = (size: number) => (size * MM_PER_PT) / pen.sy
  const baseline = (box: Box, size: number) => (box.y0 + box.y1) / 2 + (height(size) * CAP) / 2
  const place = (width: number, size: number, heights: number[]) => {
    // With a narrow edge band the label must still stay on the paper.
    const half = height(size) / 2 + 0.2
    const onPaper = heights.map((y) => Math.min(bottom - half, Math.max(piece.top + half, y)))
    const box = findSpot(width, height(size), onPaper, piece.left + 1, right - 1, taken)
    if (!box) return undefined
    taken.boxes.push({ ...box, x1: box.x1 + 1.5 })
    // Keeps beat lines from running through the lettering. The spot is free of holes.
    pen.doc.setFillColor('#ffffff')
    pen.doc.rect(pen.X(box.x0), pen.Y(box.y0), (box.x1 - box.x0 + 0.4) * pen.sx, (box.y1 - box.y0) * pen.sy, 'F')
    return box
  }

  // Number and direction come first: the pieces cannot be assembled without them.
  // On a very short piece the wording shrinks rather than disappearing.
  const heights = [topY, bottomY, ...between]
  setFont(pen, 7, true)
  const number = `${section.number} of ${sections.length}`
  const numberWidth = textWidth(pen, number)
  for (const hint of [section.number === 1 ? 'this end goes in first' : 'toward start', '']) {
    setFont(pen, 6)
    const label = place(6 + numberWidth + (hint ? 2 + textWidth(pen, hint) : 0), 7, heights)
    if (!label) continue
    drawArrow(pen, label.x0, (label.y0 + label.y1) / 2)
    setFont(pen, 7, true)
    write(pen, number, label.x0 + 6, baseline(label, 7))
    setFont(pen, 6)
    if (hint) write(pen, hint, label.x0 + 6 + numberWidth + 2, baseline(label, 7))
    break
  }

  if (!profile.confirmed) {
    setFont(pen, 6.5, true)
    for (const wording of [UNMEASURED, 'DON’T PUNCH']) {
      const warning = printable(wording)
      const box = place(textWidth(pen, warning), 6.5, heights)
      if (!box) continue
      write(pen, warning, box.x0, baseline(box, 6.5))
      break
    }
  }

  setFont(pen, 6)
  let name = title
  // Shorten a long title until it finds room, and leave it off if it never does.
  while (name.length >= 6) {
    const shown = name === title ? name : `${name.trimEnd()}...`
    const box = place(textWidth(pen, shown), 6, [bottomY, topY])
    if (box) {
      write(pen, shown, box.x0, baseline(box, 6))
      break
    }
    name = name.slice(0, -4)
  }

  if (section.joinsNext) {
    stroke(pen, 0, 0.2)
    pen.doc.setLineDashPattern([1.5, 1], 0)
    line(pen, right, piece.top, tabEnd, piece.top)
    line(pen, tabEnd, piece.top, tabEnd, bottom)
    line(pen, tabEnd, bottom, right, bottom)
    pen.doc.setLineDashPattern([], 0)

    setFont(pen, 6)
    const text = `glue: ${section.number + 1} goes on top`
    // Rotated, reading upwards; the string's length now runs down the page.
    const length = pen.doc.getTextWidth(text) / pen.sy
    const x = right + layout.glueTabMm * 0.7
    pen.doc.text(text, pen.X(x), pen.Y((piece.top + bottom + length) / 2), { angle: 90 })
  }
}

// ---------------------------------------------------------------- Calibration

/** A 100 mm ruler with a tick every 10 mm, along one axis. */
function drawRuler(pen: Pen, x: number, y: number, along: 'x' | 'y'): void {
  const point = (distance: number, across: number): [number, number] =>
    along === 'x' ? [x + distance, y + across] : [x + across, y + distance]
  stroke(pen, 0, 0.2)
  line(pen, ...point(0, 0), ...point(100, 0))
  setFont(pen, 7)
  for (let d = 0; d <= 100; d += 5) {
    const major = d % 10 === 0
    line(pen, ...point(d, 0), ...point(d, d === 0 || d === 100 ? 6 : major ? 3.5 : 2))
    if (!major) continue
    const [tx, ty] = point(d, 9)
    const text = String(d)
    // The 0 sits at the margin, so it starts there instead of being centred.
    if (along === 'x') write(pen, text, d === 0 ? tx : tx - textWidth(pen, text) / 2, ty)
    else write(pen, text, tx - 2, ty + 0.9)
  }
}

interface Area {
  left: number
  top: number
  right: number
  bottom: number
}

function drawTestPiece(pen: Pen, area: Area, top: number, profile: BoxProfile): void {
  const spacing = profile.lineSpanMm / (profile.pitches.length - 1)
  const piece: Piece = {
    left: area.left,
    top,
    length: Math.min(TEST_PIECE_MM, area.right - area.left),
    lineYs: profile.pitches.map((_, i) =>
      profile.lowNoteEdge === 'top'
        ? top + profile.edgeMarginMm + i * spacing
        : top + profile.paperWidthMm - profile.edgeMarginMm - i * spacing
    )
  }
  // Very wide paper leaves no room for a caption.
  if (top - area.top >= 4) {
    setFont(pen, 8, true)
    write(pen, 'Test piece: lay a blank strip from your box on top. Width and all lines should match.', area.left, top - 2)
  }
  drawPaper(pen, piece, profile, [], false)
  drawNoteNames(pen, piece, profile, { circles: [], boxes: [] })
}

function drawCalibrationPage(
  pen: Pen,
  area: Area,
  profile: BoxProfile,
  title: string,
  testPieceWhere: 'below' | 'on the next page'
): void {
  const { left, top, right } = area

  setFont(pen, 14, true)
  write(pen, 'Check the print before you cut', left, top + 5)
  setFont(pen, 9)
  write(pen, 'Left-to-right ruler: must measure 100 mm', left, top + 13)
  drawRuler(pen, left, top + 16, 'x')
  drawRuler(pen, left + 2, top + 32, 'y')
  setFont(pen, 9)
  write(pen, 'Top-to-bottom ruler:', left + 16, top + 80)
  write(pen, 'must measure 100 mm', left + 16, top + 84.5)

  const column = left + 118
  const width = right - column
  let y = top + 5
  const paragraph = (text: string, bold = false) => {
    setFont(pen, 10, bold)
    const lines = pen.doc.splitTextToSize(printable(text), width * pen.sx) as string[]
    for (const part of lines) {
      write(pen, part, column, y)
      y += 4.6
    }
    y += 2.4
  }

  if (!profile.confirmed) paragraph(`${UNMEASURED}. The box sizes are still guesses.`, true)
  paragraph(`Song: ${title}`, true)
  paragraph('1. Print at 100% (“Actual size”). Turn “Fit to page” and “Shrink to fit” off.')
  paragraph('2. Measure both rulers with a real ruler. Each must be 100 mm.')
  paragraph(
    '3. If one is off, don’t use these pages. Type what it measured into the app, under Box settings, Printer correction. Export again and reprint.'
  )
  paragraph(
    `4. Hold a blank strip against the test piece ${testPieceWhere}. If they don’t match, measure your box and paper, enter the sizes in the app under Box settings, and export again.`
  )
  paragraph('5. Cut along the solid lines and around the dashed glue tabs. Never cut along a dotted line.')
  paragraph(
    '6. Glue in number order. Each section goes on top of the tab before it, edge on the dotted line, so the half diamonds meet.'
  )
  paragraph(
    '7. Printed on card? That is your strip. Using a blank strip instead? Draw an arrow on it, lay the printout on that side, arrows matching and edges lined up, and tape it so it can’t slip.'
  )
  paragraph('8. THEN punch every circle, centred on its cross, through all layers.', true)
  paragraph(
    '9. Feed the punched strip in printed side up, arrow end first (blank strip: your arrow side up). Upside down, it plays the wrong notes.',
    true
  )

  setFont(pen, 8)
  const spacing = profile.lineSpanMm / (profile.pitches.length - 1)
  const mm = (value: number) => `${Number(value.toFixed(2))} mm`
  paragraph(
    `Drawn for: paper ${mm(profile.paperWidthMm)}, lines ${mm(spacing)} apart, holes ${mm(profile.holeDiameterMm)}, ${mm(profile.mmPerBeat)} per beat.`
  )
}

// --------------------------------------------------------------------- Sheet

/** The whole PDF: a calibration page, then the strip pages of the layout. */
export function drawSheet(layout: PageLayout, profile: BoxProfile, title: string): Uint8Array {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  // Ask the viewer not to rescale. Not every viewer listens, hence the rulers.
  doc.viewerPreferences({ PrintScaling: 'None' })

  const { printScaleX: sx, printScaleY: sy } = profile
  const pen: Pen = { doc, sx, sy, X: (mm) => mm * sx, Y: (mm) => mm * sy }
  const margin = layout.pageMarginMm
  // The paper area that is inside the margins once the correction is applied.
  const area: Area = {
    left: margin / Math.min(sx, 1),
    top: margin / Math.min(sy, 1),
    right: (layout.pageWidthMm - margin) / Math.max(sx, 1),
    bottom: (layout.pageHeightMm - margin) / Math.max(sy, 1)
  }
  const name = printableTitle(title)
  doc.setProperties({ title: name })
  doc.setLineCap('butt')

  // Below the rulers if the paper is narrow enough, otherwise on a page of its own.
  const below = area.top + 142
  const fits = below + profile.paperWidthMm <= area.bottom
  const shortName = name.length > 120 ? `${name.slice(0, 117)}...` : name
  drawCalibrationPage(pen, area, profile, shortName, fits ? 'below' : 'on the next page')
  if (fits) {
    drawTestPiece(pen, area, below, profile)
  } else {
    doc.addPage()
    const top = Math.max(area.top, Math.min(area.top + 12, area.bottom - profile.paperWidthMm))
    drawTestPiece(pen, area, top, profile)
    if (!profile.confirmed && top - area.top >= 10) {
      setFont(pen, 10, true)
      write(pen, printable(UNMEASURED), area.left, area.top + 3)
    }
  }

  const sections = layout.pages.flatMap((page) => page.sections)
  const marks = alignmentMarks(sections, profile)
  let index = 0
  for (const page of layout.pages) {
    doc.addPage()
    for (let i = 0; i < page.sections.length; i++, index++) {
      drawSection(pen, layout, sections, index, profile, name, marks)
    }
  }
  return new Uint8Array(doc.output('arraybuffer'))
}
