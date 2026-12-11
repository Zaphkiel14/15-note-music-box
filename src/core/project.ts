import {
  PROJECT_FILE_VERSION,
  type BoxProfile,
  type FitResult,
  type GhostNote,
  type Hole,
  type ParsedSong,
  type ProjectFile,
  type SongTrack
} from './types'
import { isValidBeat, lengthProblem, profileProblem } from './limits'

/** Thrown by parseProject; the message is fit to show to the user. */
export class ProjectParseError extends Error {
  override name = 'ProjectParseError'
}

// Each reader returns the value with its type proven, or throws naming the field.

type Reader<T> = (value: unknown, path: string) => T

function invalid(path: string): never {
  throw new ProjectParseError(`This project file is damaged: "${path}" is missing or not valid.`)
}

const number =
  (min: number, max = Infinity): Reader<number> =>
  (value, path) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
      ? value
      : invalid(path)

const integer =
  (min: number, max = Number.MAX_SAFE_INTEGER): Reader<number> =>
  (value, path) =>
    Number.isInteger(value) ? number(min, max)(value, path) : invalid(path)

const positive: Reader<number> = (value, path) => number(Number.MIN_VALUE)(value, path)
/** Any finite number; the range is checked afterwards by profileProblem. */
const measure = number(-Infinity)
const text: Reader<string> = (value, path) => (typeof value === 'string' ? value : invalid(path))
const flag: Reader<boolean> = (value, path) => (typeof value === 'boolean' ? value : invalid(path))

const oneOf =
  <T extends string>(...options: T[]): Reader<T> =>
  (value, path) =>
    options.includes(value as T) ? (value as T) : invalid(path)

const list =
  <T>(item: Reader<T>): Reader<T[]> =>
  (value, path) =>
    Array.isArray(value) ? value.map((entry, i) => item(entry, `${path}[${i}]`)) : invalid(path)

const object =
  <T>(fields: { [K in keyof T]: Reader<T[K]> }): Reader<T> =>
  (value, path) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalid(path)
    const source = value as Record<string, unknown>
    const result = {} as Record<string, unknown>
    for (const [key, read] of Object.entries(fields) as [string, Reader<unknown>][]) {
      result[key] = read(source[key], path ? `${path}.${key}` : key)
    }
    return result as T
  }

const midiPitch = integer(0, 127)
const beat: Reader<number> = (value, path) =>
  typeof value === 'number' && isValidBeat(value) ? value : invalid(path)

const song = object<ParsedSong>({
  name: text,
  tracks: list(
    object<SongTrack>({
      index: integer(0),
      name: text,
      channel: integer(0, 15),
      isDrums: flag,
      selectable: flag,
      notes: list(object({ pitch: midiPitch, beat }))
    })
  ),
  tempoBpm: positive,
  hasTempoChanges: flag
})

const profile = object<BoxProfile>({
  paperWidthMm: measure,
  lineSpanMm: measure,
  edgeMarginMm: measure,
  holeDiameterMm: measure,
  minRepeatGapMm: measure,
  pitches: list(midiPitch),
  lowNoteEdge: oneOf('top', 'bottom'),
  mmPerBeat: measure,
  printScaleX: measure,
  printScaleY: measure,
  confirmed: flag
})

const fitResult = (lineCount: number): Reader<FitResult> => {
  const line = integer(0, lineCount - 1)
  return object<FitResult>({
    transposition: integer(-127, 127),
    holes: list(
      object<Hole>({
        id: text,
        line,
        beat,
        origin: oneOf('kept', 'octave-shifted', 'user'),
        originalPitch: (value, path) => (value === null ? null : midiPitch(value, path))
      })
    ),
    ghosts: list(
      object<GhostNote>({
        id: text,
        beat,
        originalPitch: midiPitch,
        transposedPitch: integer(-127, 254),
        nearestLine: line,
        reason: oneOf('no-line')
      })
    ),
    counts: object({ kept: integer(0), shifted: integer(0), dropped: integer(0), merged: integer(0) })
  })
}

function readProject(data: unknown): ProjectFile {
  if (typeof data !== 'object' || data === null || !('version' in data)) {
    throw new ProjectParseError('This is not a music box project file.')
  }
  if (data.version !== PROJECT_FILE_VERSION) {
    throw new ProjectParseError(
      'This project was saved by a different version of the app and cannot be opened.'
    )
  }
  const source = data as Record<string, unknown>

  const readProfile = profile(source['profile'], 'profile')
  const problem = profileProblem(readProfile)
  if (problem) throw new ProjectParseError(`This project file is damaged. ${problem}`)
  const { pitches } = readProfile
  if (pitches.length === 0 || pitches.some((pitch, i) => i > 0 && pitch <= pitches[i - 1]!)) {
    invalid('profile.pitches')
  }
  const readSong = song(source['song'], 'song')
  if (readSong.tracks.some((track, i) => track.index !== i)) invalid('song.tracks')
  const fit = fitResult(pitches.length)(source['fit'], 'fit')
  // Ghosts count too: they are drawn, and can be placed.
  const tooLong = lengthProblem([...fit.holes, ...fit.ghosts], readProfile)
  if (tooLong) throw new ProjectParseError(`This project cannot be used. ${tooLong}`)
  const ids = [...fit.holes, ...fit.ghosts].map((entry) => entry.id)
  if (new Set(ids).size !== ids.length) {
    throw new ProjectParseError('This project file is damaged: two holes have the same id.')
  }

  return {
    version: PROJECT_FILE_VERSION,
    song: readSong,
    trackIndexes: list(integer(0, readSong.tracks.length - 1))(
      source['trackIndexes'],
      'trackIndexes'
    ),
    profile: readProfile,
    tempoBpm: positive(source['tempoBpm'], 'tempoBpm'),
    fit
  }
}

/** What the user can change when a project cannot be saved. */
function saveProblem({ song, profile, fit }: ProjectFile): string | undefined {
  // The whole song is saved, so leaving a part out would not help.
  if (song.tracks.some((track) => track.notes.some((note) => !isValidBeat(note.beat)))) {
    return 'The song is too long to save: it has notes too far from its start. Use a shorter MIDI file.'
  }
  return profileProblem(profile) ?? lengthProblem([...fit.holes, ...fit.ghosts], profile)
}

/**
 * Throws ProjectParseError, worded for saving, rather than produce a file that could
 * not be reopened (JSON would silently turn a NaN into null).
 */
export function serializeProject(project: ProjectFile): string {
  const problem = saveProblem(project)
  if (problem) throw new ProjectParseError(problem)
  try {
    readProject(project)
  } catch {
    // Nothing the user can set causes this, so the field names would not help.
    throw new ProjectParseError('Some of the song’s data is not valid, so it cannot be saved.')
  }
  return JSON.stringify(project)
}

export function parseProject(contents: string): ProjectFile {
  let data: unknown
  try {
    data = JSON.parse(contents)
  } catch {
    throw new ProjectParseError('This file is not a music box project, or it is damaged.')
  }
  return readProject(data)
}
