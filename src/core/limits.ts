// The values the app accepts, shared by the layout, project files and editing.

import type { BoxProfile } from './types'

const MIN_PRINT_SCALE = 0.8
const MAX_PRINT_SCALE = 1.25

/** Far beyond any real song or box, and small enough that the page layout stays computable. */
const MAX_BEAT = 100_000
const MAX_DIMENSION_MM = 1000
/** Longest strip that can be laid out or previewed. */
export const MAX_STRIP_MM = 100_000
/** Blank paper before beat 0 and after the last hole. */
const LEAD_IN_MM = 20
const LEAD_OUT_MM = 20

const isDimension = (value: number): boolean => value > 0 && value <= MAX_DIMENSION_MM

export const isValidBeat = (beat: number): boolean => beat >= 0 && beat <= MAX_BEAT

const DIMENSIONS = {
  paperWidthMm: 'paper width',
  lineSpanMm: 'distance from the first line to the last',
  holeDiameterMm: 'hole diameter',
  minRepeatGapMm: 'minimum repeat gap',
  mmPerBeat: 'length per beat'
} as const

/** What is wrong with a box profile's numbers, in words for the user; undefined if nothing. */
export function profileProblem(profile: BoxProfile): string | undefined {
  for (const [key, name] of Object.entries(DIMENSIONS)) {
    if (!isDimension(profile[key as keyof typeof DIMENSIONS])) {
      return `The ${name} must be a number greater than 0 and at most ${MAX_DIMENSION_MM}.`
    }
  }
  if (!(profile.edgeMarginMm >= 0 && profile.edgeMarginMm <= MAX_DIMENSION_MM)) {
    return `The edge margin must be a number from 0 to ${MAX_DIMENSION_MM}.`
  }
  // Unequal margins are allowed; lines beyond the paper's edge are not.
  if (profile.edgeMarginMm + profile.lineSpanMm > profile.paperWidthMm + 1e-9) {
    return 'The note lines do not fit on the paper: the edge margin plus the line distance is more than the paper width.'
  }
  for (const scale of [profile.printScaleX, profile.printScaleY]) {
    if (!(scale >= MIN_PRINT_SCALE && scale <= MAX_PRINT_SCALE)) {
      return `The print scale correction must be between ${MIN_PRINT_SCALE} and ${MAX_PRINT_SCALE}. Check that the page was printed at 100% (actual size), not fitted to the page.`
    }
  }
  return undefined
}

/** Where beat 0 falls, and the blank left after the last hole. */
export function blankEnds(holeDiameterMm: number): { leadInMm: number; leadOutMm: number } {
  const clearance = holeDiameterMm / 2 + 1
  return {
    leadInMm: Math.max(LEAD_IN_MM, clearance),
    leadOutMm: Math.max(LEAD_OUT_MM, clearance)
  }
}

/**
 * Why a strip reaching to the last of these cannot be built, if it cannot. Pass holes,
 * and ghosts too where they are drawn. Cheap: call it before building anything whose
 * size grows with the song.
 */
export function lengthProblem(
  entries: readonly { beat: number }[],
  profile: BoxProfile
): string | undefined {
  const { leadInMm, leadOutMm } = blankEnds(profile.holeDiameterMm)
  const lastBeat = entries.reduce((max, entry) => Math.max(max, entry.beat), 0)
  if (leadInMm + lastBeat * profile.mmPerBeat + leadOutMm <= MAX_STRIP_MM) return undefined
  return (
    `The song is too long: the strip would be more than ${MAX_STRIP_MM / 1000} m. ` +
    'Use fewer millimetres per beat or a shorter song.'
  )
}
