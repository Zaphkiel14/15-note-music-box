// serializeProject / parseProject.
import { describe, expect, it } from 'vitest'
import { DEFAULT_BOX_PROFILE } from '../../src/core/boxProfile'
import { fitSong } from '../../src/core/fit'
import { computeLayout } from '../../src/core/layout'
import { parseMidi } from '../../src/core/midi'
import { scheduleNotes } from '../../src/core/playback'
import { parseProject, ProjectParseError, serializeProject } from '../../src/core/project'
import type { ProjectFile } from '../../src/core/types'
import { note, rng, smf, tempo } from './helpers'

function sample(): ProjectFile {
  return {
    version: 1,
    song: {
      name: 'Für Élise "♪"',
      tracks: [
        { index: 0, name: '', channel: 0, isDrums: false, selectable: false, notes: [] },
        {
          index: 1,
          name: 'melody',
          channel: 2,
          isDrums: false,
          selectable: true,
          notes: [
            { pitch: 48, beat: 0 },
            { pitch: 61, beat: 1 / 3 }
          ]
        },
        { index: 2, name: 'kit', channel: 9, isDrums: true, selectable: true, notes: [{ pitch: 36, beat: 0 }] }
      ],
      tempoBpm: 93.7,
      hasTempoChanges: true
    },
    trackIndexes: [1],
    profile: {
      ...DEFAULT_BOX_PROFILE,
      pitches: [...DEFAULT_BOX_PROFILE.pitches],
      mmPerBeat: 9.25,
      printScaleX: 1.013,
      printScaleY: 0.987,
      confirmed: true
    },
    tempoBpm: 72.5,
    fit: {
      transposition: -2,
      holes: [
        { id: 'h1', line: 0, beat: 0, origin: 'octave-shifted', originalPitch: 50 },
        { id: 'h2', line: 14, beat: 1 / 3, origin: 'kept', originalPitch: 86 },
        { id: 'mine', line: 7, beat: 100.125, origin: 'user', originalPitch: null }
      ],
      ghosts: [
        { id: 'g1', beat: 2, originalPitch: 63, transposedPitch: 61, nearestLine: 0, reason: 'no-line' }
      ],
      counts: { kept: 1, shifted: 1, dropped: 1, merged: 0 }
    }
  }
}

/** The error parseProject throws for this text, or null if it accepts it. */
function rejection(contents: string): unknown {
  try {
    parseProject(contents)
    return null
  } catch (error) {
    return error
  }
}

function expectRejected(contents: string): void {
  const error = rejection(contents)
  expect(error, contents.slice(0, 200)).toBeInstanceOf(ProjectParseError)
  expect((error as Error).message.length).toBeGreaterThan(0)
}

type Path = (string | number)[]

/** A copy of the sample, as parsed JSON, with the value at `path` changed. */
function altered(path: Path, change: (parent: any, key: string | number) => void): string {
  const root = JSON.parse(serializeProject(sample()))
  let parent = root
  for (const key of path.slice(0, -1)) parent = parent[key]
  change(parent, path[path.length - 1]!)
  return JSON.stringify(root)
}
const set = (path: Path, value: unknown) => altered(path, (p, k) => (p[k] = value))

function allPaths(value: unknown, prefix: Path = []): Path[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([k, v]) => {
    const path = [...prefix, Array.isArray(value) ? Number(k) : k]
    return [path, ...allPaths(v, path)]
  })
}

describe('project round trip', () => {
  it('gives back exactly what was saved', () => {
    const project = sample()
    expect(parseProject(serializeProject(project))).toStrictEqual(project)
  })

  it('does not modify the project', () => {
    const project = sample()
    serializeProject(project)
    expect(project).toStrictEqual(sample())
  })

  it('keeps a project with no tracks, notes or holes', () => {
    const project = sample()
    project.song = { name: '', tracks: [], tempoBpm: 120, hasTempoChanges: false }
    project.trackIndexes = []
    project.fit = { transposition: 0, holes: [], ghosts: [], counts: { kept: 0, shifted: 0, dropped: 0, merged: 0 } }
    expect(parseProject(serializeProject(project))).toStrictEqual(project)
  })

  it('keeps an edge margin of 0 and print scales at the limits', () => {
    const project = sample()
    Object.assign(project.profile, { edgeMarginMm: 0, paperWidthMm: 28, printScaleX: 0.8, printScaleY: 1.25 })
    expect(parseProject(serializeProject(project))).toStrictEqual(project)
  })

  it('works on a project built from a MIDI file', () => {
    const song = parseMidi(
      smf([[tempo(0, 100)], Array.from({ length: 300 }, (_, i) => note(i * 160, 55 + (i % 31), i % 2)).flat()])
    )
    const profile = { ...DEFAULT_BOX_PROFILE, pitches: [...DEFAULT_BOX_PROFILE.pitches] }
    const trackIndexes = song.tracks.filter((t) => t.selectable).map((t) => t.index)
    const project: ProjectFile = {
      version: 1,
      song,
      trackIndexes,
      profile,
      tempoBpm: song.tempoBpm,
      fit: fitSong(song, profile, { trackIndexes })
    }
    expect(parseProject(serializeProject(project))).toStrictEqual(project)
  })
})

describe('parseProject: rejects', () => {
  it.each([
    '',
    ' ',
    '{',
    'not json',
    'null',
    'true',
    '42',
    '"text"',
    '[]',
    '{}',
    '\u0000\u0001',
    '{"version":1}'
  ])('%j', expectRejected)

  it('truncated files', () => {
    const text = serializeProject(sample()).trimEnd()
    for (let length = 0; length < text.length; length += 7) expectRejected(text.slice(0, length))
    expectRejected(text.slice(0, -1))
  })

  it.each([0, 2, '1', null])('version %j', (version) => expectRejected(set(['version'], version)))

  const fields = allPaths(sample()).filter((p) => typeof p[p.length - 1] === 'string')
  it.each(fields.map((p) => [p.join('.'), p] as const))('a missing %s', (_name, path) => {
    expectRejected(altered(path, (parent, key) => delete parent[key]))
  })

  it.each([-1, 15, 1.5, '0', null])('hole line %j', (line) =>
    expectRejected(set(['fit', 'holes', 0, 'line'], line))
  )
  it.each([-1, 15, 1.5, null])('ghost nearest line %j', (line) =>
    expectRejected(set(['fit', 'ghosts', 0, 'nearestLine'], line))
  )

  const beats: Path[] = [
    ['fit', 'holes', 0, 'beat'],
    ['fit', 'ghosts', 0, 'beat'],
    ['song', 'tracks', 1, 'notes', 0, 'beat']
  ]
  it.each(beats.map((p) => [p.join('.'), p] as const))('bad beat at %s', (_name, path) => {
    for (const value of [-1, -0.001, null, '1']) expectRejected(set(path, value))
    // JSON can still carry an infinite number.
    for (const huge of ['1e999', '-1e999']) expectRejected(set(path, 'HUGE').replace('"HUGE"', huge))
  })

  it('duplicate hole ids', () => expectRejected(set(['fit', 'holes', 1, 'id'], 'h1')))
  it('duplicate ghost ids', () => {
    expectRejected(altered(['fit', 'ghosts'], (fit, key) => fit[key].push({ ...fit[key][0] })))
  })

  const positive = [
    'paperWidthMm',
    'lineSpanMm',
    'holeDiameterMm',
    'minRepeatGapMm',
    'mmPerBeat',
    'printScaleX',
    'printScaleY'
  ]
  it.each(positive)('profile %s that is not a positive number', (key) => {
    for (const value of [0, -1, null, '8']) expectRejected(set(['profile', key], value))
    expectRejected(set(['profile', key], 'HUGE').replace('"HUGE"', '1e999'))
  })

  it.each([
    ['edgeMarginMm', -1],
    ['edgeMarginMm', null],
    ['printScaleX', 0.79],
    ['printScaleX', 1.26],
    ['printScaleY', 0.79],
    ['printScaleY', 1.26],
    ['lowNoteEdge', 'left'],
    ['confirmed', 'yes'],
    ['pitches', []],
    ['pitches', 'C major'],
    ['pitches', [60, 62, 'E']],
    ['pitches', [...DEFAULT_BOX_PROFILE.pitches].reverse()],
    ['pitches', DEFAULT_BOX_PROFILE.pitches.map((p) => p + 0.5)],
    ['pitches', DEFAULT_BOX_PROFILE.pitches.map((p) => p + 100)]
  ])('profile %s = %j', (key, value) => expectRejected(set(['profile', key], value)))

  it.each([0, -1, null])('a saved tempo of %j', (bpm) => expectRejected(set(['tempoBpm'], bpm)))
})

describe('parseProject: damaged files never cause anything but ProjectParseError', () => {
  const junk = [null, true, -1, 0, 1.5, 1e308, '', 'x', [], {}, [null]]
  const paths = allPaths(sample())

  it.each(junk.map((j) => [JSON.stringify(j), j] as const))(
    'every value replaced by %s',
    (_name, value) => {
      for (const path of paths) {
        const text = set(path, value)
        const error = rejection(text)
        if (error !== null) {
          expect(error, path.join('.')).toBeInstanceOf(ProjectParseError)
          continue
        }
        // Whatever is accepted must be usable.
        const project = parseProject(text)
        expect(() => scheduleNotes(project.fit.holes, project.profile, project.tempoBpm), path.join('.')).not.toThrow()
        if (path[0] === 'fit') {
          expect(() => computeLayout(project.fit.holes, project.profile), path.join('.')).not.toThrow()
        }
      }
    }
  )

  it('random byte damage', () => {
    const text = serializeProject(sample())
    const random = rng(11)
    const alphabet = '{}[]",:-.0123456789eEnultrfas \\'
    for (let i = 0; i < 5000; i++) {
      const chars = [...text]
      for (let k = 0; k <= Math.floor(random() * 3); k++) {
        chars[Math.floor(random() * chars.length)] = alphabet[Math.floor(random() * alphabet.length)]!
      }
      const error = rejection(chars.join(''))
      if (error !== null) expect(error, chars.join('')).toBeInstanceOf(ProjectParseError)
    }
  })

  it('very deep nesting', () => expectRejected('['.repeat(200000) + ']'.repeat(200000)))
})

describe('parseProject: maximum strip length of 100 m', () => {
  /** The sample with one hole at `beat`, as file text. */
  const withHole = (beat: number, mmPerBeat: number): string => {
    const project = sample()
    project.profile.mmPerBeat = mmPerBeat
    project.fit.holes = [{ id: 'h', line: 0, beat, origin: 'user', originalPitch: null }]
    return JSON.stringify(project)
  }

  it.each([
    ['just over 100 m', 12_501, 8],
    ['huge beat', 1e9, 8],
    ['largest beat', 1e308, 8],
    ['huge spacing', 1, 1e9],
    ['largest spacing', 1, 1e308],
    ['product overflowing to infinity', 1e200, 1e200]
  ])('rejects: %s', (_name, beat, mmPerBeat) => expectRejected(withHole(beat, mmPerBeat)))

  it('accepts a strip just under 100 m, which can then be laid out', () => {
    const project = parseProject(withHole(12_400, 8))
    expect(computeLayout(project.fit.holes, project.profile).totalLengthMm).toBeLessThanOrEqual(100_000)
  })
})

describe('parseProject: lines must fit on the paper', () => {
  it.each<[string, number]>([
    ['lineSpanMm', 100],
    ['paperWidthMm', 30],
    ['edgeMarginMm', 13.01],
    ['edgeMarginMm', 50]
  ])('rejects %s = %f', (key, value) => expectRejected(set(['profile', key], value)))

  it.each([0, 3, 13])('accepts an uneven margin of %f mm', (value) => {
    expect(parseProject(set(['profile', 'edgeMarginMm'], value)).profile.edgeMarginMm).toBe(value)
  })
})
