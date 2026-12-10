import { blankEnds, isValidBeat, lengthProblem, profileProblem } from './limits'
import type { BoxProfile, Hole, PageLayout, StripPage, StripSection } from './types'

const PAGE_WIDTH_MM = 297
const PAGE_HEIGHT_MM = 210
const PAGE_MARGIN_MM = 10
const GLUE_TAB_MM = 8
/** Cutting room between the sections on a page. */
const SECTION_SPACING_MM = 4
/** How far a section may be shortened to keep its seam clear of holes. */
const MAX_SHORTENING_MM = 60
/** Shortest final piece of a strip that has more than one: anything less cannot be glued. */
const MIN_LAST_SECTION_MM = 40
const EPSILON = 1e-9

/**
 * The part of one page axis that stays inside the margins both as laid out and
 * after the drawing code multiplies by the printer correction.
 */
function usableRange(pageMm: number, scale: number): { start: number; length: number } {
  const start = PAGE_MARGIN_MM / Math.min(scale, 1)
  const end = (pageMm - PAGE_MARGIN_MM) / Math.max(scale, 1)
  return { start, length: end - start }
}

/** Positions along the strip where each section ends; the last is the strip's length. */
function sectionEnds(
  positions: readonly number[],
  totalMm: number,
  maxLengthMm: number,
  clearanceMm: number
): number[] {
  const ends: number[] = []
  let start = 0
  while (totalMm - start > maxLengthMm + EPSILON) {
    const fullCut = start + maxLengthMm
    const earliest = Math.max(fullCut - MAX_SHORTENING_MM, start + EPSILON)
    // The latest cut that still leaves a usable final piece. It beats the clearance rule.
    const latest = Math.min(fullCut, totalMm - MIN_LAST_SECTION_MM - EPSILON)
    let cut = latest
    while (cut >= earliest) {
      const blocking = positions.find((p) => Math.abs(cut - p) < clearanceMm - EPSILON)
      if (blocking === undefined) break
      // positions are ascending, so this is the leftmost hole in the way.
      cut = blocking - clearanceMm
    }
    start = cut >= earliest ? cut : latest
    ends.push(start)
  }
  ends.push(totalMm)
  return ends
}

export function computeLayout(holes: readonly Hole[], profile: BoxProfile): PageLayout {
  const problem = profileProblem(profile)
  if (problem) throw new Error(problem)
  if (!holes.every((hole) => Number.isFinite(hole.beat) && hole.beat >= 0)) {
    throw new Error('A hole has no valid position in the song.')
  }
  const tooLong = lengthProblem(holes, profile)
  if (tooLong) throw new Error(tooLong)
  // Only reachable with a spacing so small that an absurd beat count still fits.
  if (!holes.every((hole) => isValidBeat(hole.beat))) {
    throw new Error('The song is too long to lay out.')
  }

  const { paperWidthMm, mmPerBeat, holeDiameterMm } = profile
  const across = usableRange(PAGE_HEIGHT_MM, profile.printScaleY)
  const along = usableRange(PAGE_WIDTH_MM, profile.printScaleX)

  if (paperWidthMm > across.length + EPSILON) {
    throw new Error(
      `A strip ${paperWidthMm} mm wide does not fit across an A4 page; ` +
        `the most that fits is ${Math.floor(across.length)} mm.`
    )
  }
  const sectionsPerPage = Math.max(
    1,
    Math.floor((across.length + SECTION_SPACING_MM) / (paperWidthMm + SECTION_SPACING_MM) + EPSILON)
  )

  const clearance = holeDiameterMm / 2 + 1
  const { leadInMm, leadOutMm } = blankEnds(holeDiameterMm)
  const placed = holes
    .map((hole) => ({ hole, position: leadInMm + hole.beat * mmPerBeat }))
    .sort((a, b) => a.position - b.position || a.hole.line - b.hole.line)
  const lastPosition = placed.at(-1)?.position ?? leadInMm
  const totalLengthMm = lastPosition + leadOutMm

  const ends = sectionEnds(
    placed.map((p) => p.position),
    totalLengthMm,
    along.length - GLUE_TAB_MM,
    clearance
  )

  const spacing =
    profile.pitches.length > 1 ? profile.lineSpanMm / (profile.pitches.length - 1) : 0
  /** Line positions measured down from the top edge of the strip. */
  const lineOffsets = profile.pitches.map((_, line) =>
    profile.lowNoteEdge === 'top'
      ? profile.edgeMarginMm + line * spacing
      : paperWidthMm - profile.edgeMarginMm - line * spacing
  )

  const pages: StripPage[] = []
  let next = 0
  ends.forEach((endMm, i) => {
    const startMm = ends[i - 1] ?? 0
    const slot = i % sectionsPerPage
    if (slot === 0) pages.push({ number: pages.length + 1, sections: [] })

    const section: StripSection = {
      number: i + 1,
      xMm: along.start,
      yMm: across.start + slot * (paperWidthMm + SECTION_SPACING_MM),
      startMm,
      endMm,
      lineYsMm: [],
      joinsPrevious: i > 0,
      joinsNext: i < ends.length - 1,
      holes: []
    }
    section.lineYsMm = lineOffsets.map((offset) => section.yMm + offset)

    for (let p = placed[next]; p && p.position < endMm; p = placed[++next]) {
      const offset = lineOffsets[p.hole.line]
      if (offset === undefined) {
        throw new Error(`Hole ${p.hole.id} is on a line this music box does not have.`)
      }
      section.holes.push({
        holeId: p.hole.id,
        line: p.hole.line,
        xMm: section.xMm + (p.position - startMm),
        yMm: section.yMm + offset
      })
    }
    pages.at(-1)!.sections.push(section)
  })

  return {
    pageWidthMm: PAGE_WIDTH_MM,
    pageHeightMm: PAGE_HEIGHT_MM,
    pageMarginMm: PAGE_MARGIN_MM,
    glueTabMm: GLUE_TAB_MM,
    leadInMm,
    totalLengthMm,
    pages
  }
}
