// Hand edits to the fitted holes, with undo and redo. Nothing here mutates its
// input, so a state can be kept in React and compared by reference.
// FitResult.counts describes the automatic fit and is deliberately not part of this.

import { BEAT_TOLERANCE } from './fit'
import { isValidBeat, lengthProblem } from './limits'
import type { BoxProfile, GhostNote, Hole } from './types'

export interface EditState {
  /** Sorted by beat, then line. */
  holes: Hole[]
  ghosts: GhostNote[]
}

export interface EditHistory {
  present: EditState
  /** Oldest first; undo takes the last. */
  past: EditState[]
  /** Next redo first. */
  future: EditState[]
}

export interface Spot {
  line: number
  beat: number
}

export type EditError = 'occupied' | 'bad-beat' | 'no-such-line' | 'no-such-hole' | 'no-such-ghost'

export type EditResult =
  | { ok: true; history: EditHistory; holeId: string }
  /** history is the one passed in, unchanged. message is fit to show to the user. */
  | { ok: false; history: EditHistory; error: EditError; message: string }

const MESSAGES: Record<EditError, string> = {
  occupied: 'There is already a hole there.',
  'bad-beat': 'A hole cannot be placed there: it is outside the song.',
  'no-such-line': 'This music box has no such note line.',
  'no-such-hole': 'That hole no longer exists.',
  'no-such-ghost': 'That dropped note no longer exists.'
}

/** Start editing a fit (or a reopened project's fit). */
export function createHistory(state: EditState): EditHistory {
  return { present: { holes: state.holes, ghosts: state.ghosts }, past: [], future: [] }
}

function fail(history: EditHistory, error: EditError): EditResult {
  return { ok: false, history, error, message: MESSAGES[error] }
}

function commit(history: EditHistory, state: EditState, holeId: string): EditResult {
  const present = {
    holes: [...state.holes].sort((a, b) => a.beat - b.beat || a.line - b.line),
    ghosts: state.ghosts
  }
  return {
    ok: true,
    history: { present, past: [...history.past, history.present], future: [] },
    holeId
  }
}

/** Why a hole cannot go to this spot, if it cannot. */
function spotError(
  holes: readonly Hole[],
  profile: BoxProfile,
  { line, beat }: Spot,
  movingId?: string
): EditError | undefined {
  if (!Number.isInteger(line) || line < 0 || line >= profile.pitches.length) return 'no-such-line'
  if (!isValidBeat(beat) || lengthProblem([{ beat }], profile)) return 'bad-beat'
  const taken = holes.some(
    (hole) =>
      hole.id !== movingId && hole.line === line && Math.abs(hole.beat - beat) <= BEAT_TOLERANCE
  )
  return taken ? 'occupied' : undefined
}

/** Random, so it cannot repeat an id from this session or from a saved project. */
const newHole = ({ line, beat }: Spot): Hole => ({
  id: `u-${crypto.randomUUID()}`,
  line,
  beat,
  origin: 'user',
  originalPitch: null
})

export function addHole(history: EditHistory, profile: BoxProfile, spot: Spot): EditResult {
  const { holes, ghosts } = history.present
  const error = spotError(holes, profile, spot)
  if (error) return fail(history, error)
  const hole = newHole(spot)
  return commit(history, { holes: [...holes, hole], ghosts }, hole.id)
}

/** The hole keeps its id, origin and original pitch. */
export function moveHole(
  history: EditHistory,
  profile: BoxProfile,
  holeId: string,
  spot: Spot
): EditResult {
  const { holes, ghosts } = history.present
  const hole = holes.find((candidate) => candidate.id === holeId)
  if (!hole) return fail(history, 'no-such-hole')
  const error = spotError(holes, profile, spot, holeId)
  if (error) return fail(history, error)
  // Not moving is not an edit: no undo step, and the redo history stays.
  if (hole.line === spot.line && hole.beat === spot.beat) return { ok: true, history, holeId }
  const moved = { ...hole, line: spot.line, beat: spot.beat }
  return commit(
    history,
    { holes: holes.map((candidate) => (candidate === hole ? moved : candidate)), ghosts },
    holeId
  )
}

export function deleteHole(history: EditHistory, holeId: string): EditResult {
  const { holes, ghosts } = history.present
  const remaining = holes.filter((hole) => hole.id !== holeId)
  if (remaining.length === holes.length) return fail(history, 'no-such-hole')
  return commit(history, { holes: remaining, ghosts }, holeId)
}

/** Replace a ghost note with a hole, by default on its nearest line at its own beat. */
export function placeGhost(
  history: EditHistory,
  profile: BoxProfile,
  ghostId: string,
  spot: Partial<Spot> = {}
): EditResult {
  const { holes, ghosts } = history.present
  const ghost = ghosts.find((candidate) => candidate.id === ghostId)
  if (!ghost) return fail(history, 'no-such-ghost')
  const target = { line: spot.line ?? ghost.nearestLine, beat: spot.beat ?? ghost.beat }
  const error = spotError(holes, profile, target)
  if (error) return fail(history, error)
  const hole = newHole(target)
  return commit(
    history,
    { holes: [...holes, hole], ghosts: ghosts.filter((candidate) => candidate !== ghost) },
    hole.id
  )
}

/** Returns the same history when there is nothing to undo. */
export function undo(history: EditHistory): EditHistory {
  const previous = history.past.at(-1)
  if (!previous) return history
  return {
    present: previous,
    past: history.past.slice(0, -1),
    future: [history.present, ...history.future]
  }
}

/** Returns the same history when there is nothing to redo. */
export function redo(history: EditHistory): EditHistory {
  const [next, ...future] = history.future
  if (!next) return history
  return { present: next, past: [...history.past, history.present], future }
}
