import type { BoxProfile, Hole, ScheduledNote } from './types'

/** Notes to sound when playing the holes from fromBeat onwards, sorted by time. */
export function scheduleNotes(
  _holes: readonly Hole[],
  _profile: BoxProfile,
  _tempoBpm: number,
  _fromBeat = 0
): ScheduledNote[] {
  throw new Error('not implemented')
}
