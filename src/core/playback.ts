import { BEAT_TOLERANCE } from './fit'
import type { BoxProfile, Hole, ScheduledNote } from './types'

/** Notes to sound when playing the holes from fromBeat onwards, sorted by time. */
export function scheduleNotes(
  holes: readonly Hole[],
  profile: BoxProfile,
  tempoBpm: number,
  fromBeat = 0
): ScheduledNote[] {
  if (!Number.isFinite(tempoBpm) || tempoBpm <= 0) {
    throw new RangeError(`The tempo must be a positive number, not ${tempoBpm}.`)
  }
  return holes
    .filter((hole) => hole.beat >= fromBeat - BEAT_TOLERANCE)
    .map((hole) => {
      const pitch = profile.pitches[hole.line]
      if (pitch === undefined) {
        throw new RangeError(`Hole ${hole.id} is on a line this music box does not have.`)
      }
      return {
        timeSec: ((hole.beat - fromBeat) * 60) / tempoBpm,
        pitch,
        holeId: hole.id,
        line: hole.line
      }
    })
    .sort((a, b) => a.timeSec - b.timeSec || a.line - b.line)
}
