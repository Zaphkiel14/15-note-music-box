import type {
  BoxProfile,
  FitOptions,
  FitResult,
  GhostNote,
  Hole,
  ParsedSong,
  SongNote
} from './types'

const MAX_TRANSPOSITION = 127
/** Beats closer than this are the same position. */
export const BEAT_TOLERANCE = 1e-6
/**
 * The automatic fit makes one hole of notes on one line this many beats apart or
 * less (inclusive), such as octaves played almost together and folded onto one line.
 */
export const MERGE_TOLERANCE = 1 / 16

const pitchClass = (pitch: number): number => ((pitch % 12) + 12) % 12

/** Line closest in pitch; ties go to the lower pitch. Pitches are ascending. */
function closestLine(
  pitches: readonly number[],
  pitch: number,
  accepts: (candidate: number) => boolean
): number | undefined {
  let best: number | undefined
  let bestDistance = Infinity
  pitches.forEach((candidate, line) => {
    const distance = Math.abs(candidate - pitch)
    if (accepts(candidate) && distance < bestDistance) {
      best = line
      bestDistance = distance
    }
  })
  return best
}

function chooseTransposition(notes: readonly SongNote[], pitches: readonly number[]): number {
  if (notes.length === 0) return 0

  const counts = new Map<number, number>()
  for (const { pitch } of notes) counts.set(pitch, (counts.get(pitch) ?? 0) + 1)
  const onLine = new Set(pitches)
  const classes = new Set(pitches.map(pitchClass))

  let best = { transposition: 0, dropped: Infinity, shifted: Infinity }
  // Visited as 0, 1, -1, 2, -2...: only a strictly better score replaces the best,
  // so ties keep the smallest move, upward before downward.
  for (let size = 0; size <= MAX_TRANSPOSITION; size++) {
    for (const transposition of size === 0 ? [0] : [size, -size]) {
      let dropped = 0
      let shifted = 0
      for (const [pitch, count] of counts) {
        const moved = pitch + transposition
        if (onLine.has(moved)) continue
        if (classes.has(pitchClass(moved))) shifted += count
        else dropped += count
      }
      if (dropped < best.dropped || (dropped === best.dropped && shifted < best.shifted)) {
        best = { transposition, dropped, shifted }
      }
    }
  }
  return best.transposition
}

type Placed = Omit<Hole, 'id'> & { originalPitch: number }

/**
 * One hole per line within MERGE_TOLERANCE, at the group's first beat. A kept note
 * wins over a shifted one but takes that beat. Distance is always measured from the
 * first note, so a run of close notes cannot chain into one hole.
 */
function mergeSameSpot(placed: Placed[]): Placed[] {
  placed.sort((a, b) => a.line - b.line || a.beat - b.beat || a.originalPitch - b.originalPitch)
  const survivors: Placed[] = []
  let groupStart: Placed | undefined
  for (const note of placed) {
    const samePlace =
      groupStart !== undefined &&
      groupStart.line === note.line &&
      note.beat - groupStart.beat <= MERGE_TOLERANCE + BEAT_TOLERANCE
    if (!samePlace) {
      groupStart = note
      survivors.push(note)
    } else if (note.origin === 'kept' && survivors.at(-1)?.origin !== 'kept') {
      survivors[survivors.length - 1] = { ...note, beat: groupStart!.beat }
    }
  }
  return survivors
}

export function fitSong(song: ParsedSong, profile: BoxProfile, options: FitOptions): FitResult {
  const selected = new Set(options.trackIndexes)
  const notes = song.tracks
    .filter((track) => selected.has(track.index))
    .flatMap((track) => track.notes)
  const { pitches } = profile
  const transposition = chooseTransposition(notes, pitches)

  const placed: Placed[] = []
  const unplayable: Omit<GhostNote, 'id'>[] = []
  for (const { pitch, beat } of notes) {
    const moved = pitch + transposition
    const exact = pitches.indexOf(moved)
    const line =
      exact >= 0
        ? exact
        : closestLine(pitches, moved, (candidate) => pitchClass(candidate - moved) === 0)

    if (line === undefined) {
      unplayable.push({
        beat,
        originalPitch: pitch,
        transposedPitch: moved,
        nearestLine: closestLine(pitches, moved, () => true) ?? 0,
        reason: 'no-line'
      })
    } else {
      const origin = exact >= 0 ? 'kept' : 'octave-shifted'
      placed.push({ line, beat, origin, originalPitch: pitch })
    }
  }

  const holes: Hole[] = mergeSameSpot(placed)
    .sort((a, b) => a.beat - b.beat || a.line - b.line)
    .map((hole, i) => ({ id: `h${i + 1}`, ...hole }))
  const ghosts: GhostNote[] = unplayable
    .sort((a, b) => a.beat - b.beat || a.transposedPitch - b.transposedPitch)
    .map((ghost, i) => ({ id: `g${i + 1}`, ...ghost }))
  const kept = holes.filter((hole) => hole.origin === 'kept').length

  return {
    transposition,
    holes,
    ghosts,
    counts: {
      kept,
      shifted: holes.length - kept,
      dropped: ghosts.length,
      merged: placed.length - holes.length
    }
  }
}
