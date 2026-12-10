import { BEAT_TOLERANCE } from './fit'
import type { BoxProfile, GapReport, GapWarning, Hole } from './types'

const GAP_TOLERANCE_MM = 1e-6

export function checkGaps(holes: readonly Hole[], profile: BoxProfile): GapReport {
  const { mmPerBeat, minRepeatGapMm } = profile
  const sorted = [...holes].sort((a, b) => a.line - b.line || a.beat - b.beat)

  const warnings: GapWarning[] = []
  let closestBeats = Infinity
  sorted.forEach((hole, i) => {
    const previous = sorted[i - 1]
    if (!previous || previous.line !== hole.line) return
    const beats = hole.beat - previous.beat
    closestBeats = Math.min(closestBeats, beats)
    const gapMm = beats * mmPerBeat
    if (gapMm < minRepeatGapMm - GAP_TOLERANCE_MM) {
      warnings.push({ line: hole.line, holeIds: [previous.id, hole.id], gapMm })
    }
  })

  if (warnings.length === 0 || closestBeats <= BEAT_TOLERANCE) {
    return { warnings, suggestedMmPerBeat: null }
  }
  // Rounded up to a millionth of a millimetre; the small offset keeps float noise
  // such as 24.000000000000004 from rounding up a step.
  const suggested = Math.ceil((minRepeatGapMm / closestBeats) * 1e6 - 1e-3) / 1e6
  return { warnings, suggestedMmPerBeat: suggested }
}
