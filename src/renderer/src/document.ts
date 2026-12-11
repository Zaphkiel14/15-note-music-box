// The song being worked on, and what counts as changed or unsaved.

import { createHistory, type EditHistory, type EditState } from '../../core/edit'
import { fitSong } from '../../core/fit'
import type { BoxProfile, FitCounts, ParsedSong, ProjectFile } from '../../core/types'

export interface Doc {
  song: ParsedSong
  trackIndexes: number[]
  transposition: number
  /** Describes the automatic fit only. */
  counts: FitCounts
  /** The automatic fit, kept to tell hand edits apart. */
  auto: EditState
  history: EditHistory
  tempoBpm: number
}

/** What was last opened or saved. */
export interface Baseline {
  holes: EditState
  trackIndexes: number[]
  tempoBpm: number
  /** Null while no project file holds the box settings. */
  profile: BoxProfile | null
}

export function fitDoc(song: ParsedSong, profile: BoxProfile, trackIndexes: number[], tempoBpm: number): Doc {
  const { transposition, counts, holes, ghosts } = fitSong(song, profile, { trackIndexes })
  const auto = { holes, ghosts }
  return { song, trackIndexes, transposition, counts, auto, history: createHistory(auto), tempoBpm }
}

export function projectDoc(project: ProjectFile): Doc {
  const { song, trackIndexes, tempoBpm, profile, fit } = project
  // The fit is repeatable, so refitting recovers what the app first proposed.
  const auto = fitSong(song, profile, { trackIndexes })
  return {
    song,
    trackIndexes,
    tempoBpm,
    transposition: fit.transposition,
    counts: fit.counts,
    auto: { holes: auto.holes, ghosts: auto.ghosts },
    history: createHistory(fit)
  }
}

export function isHandEdited({ auto, history }: Doc): boolean {
  const { holes, ghosts } = history.present
  if (holes.length !== auto.holes.length || ghosts.length !== auto.ghosts.length) return true
  const fitted = new Map(auto.holes.map((hole) => [hole.id, hole]))
  return holes.some((hole) => {
    const before = fitted.get(hole.id)
    return !before || before.line !== hole.line || before.beat !== hole.beat
  })
}

export const baselineOf = (doc: Doc, profile: BoxProfile | null): Baseline => ({
  holes: doc.history.present,
  trackIndexes: doc.trackIndexes,
  tempoBpm: doc.tempoBpm,
  profile
})

/** Compared by value: choosing parts again builds new objects, often with the same contents. */
const sameList = <T>(a: readonly T[], b: readonly T[], key: (item: T) => unknown = (item) => item): boolean =>
  a === b || (a.length === b.length && a.every((item, i) => key(item) === key(b[i]!)))

export const isUnsaved = (doc: Doc, baseline: Baseline, profile: BoxProfile): boolean =>
  !sameList<object>(doc.history.present.holes, baseline.holes.holes, (hole) => JSON.stringify(hole)) ||
  !sameList<object>(doc.history.present.ghosts, baseline.holes.ghosts, (ghost) => JSON.stringify(ghost)) ||
  !sameList(doc.trackIndexes, baseline.trackIndexes) ||
  doc.tempoBpm !== baseline.tempoBpm ||
  (baseline.profile !== null && baseline.profile !== profile)
