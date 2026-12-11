// Rule 3: fitSong.
import { describe, expect, it } from 'vitest'
import { DEFAULT_BOX_PROFILE } from '../../src/core/boxProfile'
import { fitSong } from '../../src/core/fit'
import type { BoxProfile, FitResult, ParsedSong, SongNote } from '../../src/core/types'
import { notes, profile, rng, song, track } from './helpers'

const BOX = DEFAULT_BOX_PROFILE
const WHITE = [...BOX.pitches]

const fit = (list: SongNote[], box: BoxProfile = BOX): FitResult =>
  fitSong(song(track(0, list)), box, { trackIndexes: [0] })

const holes = (result: FitResult) => result.holes.map((h) => [h.beat, h.line, h.origin, h.originalPitch])

/**
 * Every line twice at its own pitch (beats 100 and up). Any transposition but 0
 * then costs many drops or shifts, so extra notes can be judged at 0.
 */
const anchors = (pitches: readonly number[] = WHITE): SongNote[] =>
  [...pitches, ...pitches].map((pitch, i) => ({ pitch, beat: 100 + i }))
const ANCHOR_COUNT = WHITE.length * 2
const early = (result: FitResult) => holes(result).filter((h) => (h[0] as number) < 100)

function expectConsistent(result: FitResult, selected: number): void {
  const { kept, shifted, dropped, merged } = result.counts
  expect(kept + shifted + dropped + merged).toBe(selected)
  expect(kept).toBe(result.holes.filter((h) => h.origin === 'kept').length)
  expect(shifted).toBe(result.holes.filter((h) => h.origin === 'octave-shifted').length)
  expect(dropped).toBe(result.ghosts.length)
  expect(new Set(result.holes.map((h) => h.id)).size).toBe(result.holes.length)
  expect(new Set(result.ghosts.map((g) => g.id)).size).toBe(result.ghosts.length)
  for (let i = 1; i < result.holes.length; i++) {
    const a = result.holes[i - 1]!
    const b = result.holes[i]!
    expect(a.beat < b.beat || (a.beat === b.beat && a.line < b.line)).toBe(true)
  }
}

describe('fitSong: choosing the transposition', () => {
  it('leaves a C major scale unchanged', () => {
    const result = fit(notes(60, 62, 64, 65, 67, 69, 71, 72))
    expect(result.transposition).toBe(0)
    expect(result.counts).toEqual({ kept: 8, shifted: 0, dropped: 0, merged: 0 })
    expect(holes(result)).toEqual(
      [60, 62, 64, 65, 67, 69, 71, 72].map((pitch, i) => [i, i, 'kept', pitch])
    )
    expectConsistent(result, 8)
  })

  it('transposes a D major scale down 2 and drops nothing', () => {
    const scale = [62, 64, 66, 67, 69, 71, 73, 74]
    const result = fit(notes(...scale))
    expect(result.transposition).toBe(-2)
    expect(result.counts).toEqual({ kept: 8, shifted: 0, dropped: 0, merged: 0 })
    expect(holes(result)).toEqual(scale.map((pitch, i) => [i, i, 'kept', pitch]))
    expect(result.ghosts).toEqual([])
  })

  it('goes up when up and down are equally good', () => {
    expect(fit(notes(61)).transposition).toBe(1)
    expect(fit(notes(66)).transposition).toBe(1)
  })

  it('prefers fewer octave shifts over a smaller transposition', () => {
    const result = fit(notes(48))
    expect(result.transposition).toBe(12)
    expect(result.counts).toEqual({ kept: 1, shifted: 0, dropped: 0, merged: 0 })
  })

  it('prefers fewer drops over fewer shifts', () => {
    // C D E two octaves below the box, plus nothing that needs dropping at +24.
    const result = fit(notes(36, 38, 40, 84))
    expect(result.counts.dropped).toBe(0)
    expect(result.counts.shifted).toBe(1)
  })

  it.each([
    [0, 60],
    [127, -43],
    [24, 36],
    [108, -24]
  ])('reaches a far transposition: single note %i gives %i', (pitch, expected) => {
    const result = fit(notes(pitch))
    expect(result.transposition).toBe(expected)
    expect(result.counts).toEqual({ kept: 1, shifted: 0, dropped: 0, merged: 0 })
  })

  it('counts duplicate notes before merging when choosing', () => {
    // A chromatic octave plus twenty more C#4 on the C#4's beat. Merged first, all
    // twelve notes look equal and 0 would win, dropping every C#4. Counted before
    // merging, the C#4 must land on a line.
    const chromatic = Array.from({ length: 12 }, (_, i): [number, number] => [60 + i, i])
    const extra = Array.from({ length: 20 }, (): [number, number] => [61, 1])
    const result = fit(notes(...chromatic, ...extra))
    expect(result.transposition).not.toBe(0)
    expect(result.ghosts.map((g) => g.originalPitch)).not.toContain(61)
  })
})

describe('fitSong: dropped notes', () => {
  it('reports exactly the black keys of a chromatic scale', () => {
    const result = fit(notes(...Array.from({ length: 13 }, (_, i) => 60 + i)))
    expect(result.transposition).toBe(0)
    expect(result.counts).toEqual({ kept: 8, shifted: 0, dropped: 5, merged: 0 })
    expect(
      result.ghosts.map((g) => [g.beat, g.originalPitch, g.transposedPitch, g.nearestLine, g.reason])
    ).toEqual([
      [1, 61, 61, 0, 'no-line'],
      [3, 63, 63, 1, 'no-line'],
      [6, 66, 66, 3, 'no-line'],
      [8, 68, 68, 4, 'no-line'],
      [10, 70, 70, 5, 'no-line']
    ])
    expectConsistent(result, 13)
  })

  it('drops ten notes from two chromatic octaves', () => {
    const result = fit(notes(...Array.from({ length: 25 }, (_, i) => 60 + i)))
    expect(result.transposition).toBe(0)
    expect(result.ghosts.map((g) => g.originalPitch)).toEqual([61, 63, 66, 68, 70, 73, 75, 78, 80, 82])
    expect(result.counts).toEqual({ kept: 15, shifted: 0, dropped: 10, merged: 0 })
  })

  it('records the transposed pitch of a ghost when the song is transposed', () => {
    const scale = [62, 64, 66, 67, 69, 71, 73, 74]
    const result = fit(notes(...scale, ...scale, ...scale, 63))
    expect(result.transposition).toBe(-2)
    expect(result.ghosts).toHaveLength(1)
    expect(result.ghosts[0]).toMatchObject({
      beat: 24,
      originalPitch: 63,
      transposedPitch: 61,
      nearestLine: 0,
      reason: 'no-line'
    })
  })

  it('gives sharps far outside the range the nearest end line', () => {
    const result = fit([...notes(37, 97), ...anchors()])
    expect(result.transposition).toBe(0)
    expect(result.ghosts.map((g) => [g.originalPitch, g.nearestLine])).toEqual([
      [37, 0],
      [97, 14]
    ])
  })

  it('does not merge ghosts', () => {
    const result = fit([...notes([61, 0], [61, 0]), ...anchors()])
    expect(result.ghosts).toHaveLength(2)
    expect(result.counts.dropped).toBe(2)
    expectConsistent(result, 2 + ANCHOR_COUNT)
  })
})

describe('fitSong: octave folding', () => {
  it.each([
    ['one octave below', 48, 0],
    ['two octaves below', 36, 0],
    ['just below', 59, 6],
    ['lowest note, C', 0, 0],
    ['one octave above', 86, 8],
    ['two octaves above', 98, 8],
    ['C above the top', 96, 14],
    ['top of MIDI, G', 127, 11]
  ])('folds %s (%i) onto line %i', (_name, pitch, line) => {
    const result = fit([...notes([pitch, 0]), ...anchors()])
    expect(result.transposition).toBe(0)
    expect(early(result)).toEqual([[0, line, 'octave-shifted', pitch]])
    expect(result.counts.shifted).toBe(1)
  })

  it('moves down when two octaves are equally near', () => {
    const pitches = [60, 62, 64, 65, 67, 69, 71, 74, 76, 77, 79, 81, 83, 84, 86]
    const result = fit([...notes([72, 0]), ...anchors(pitches)], profile({ pitches }))
    expect(result.transposition).toBe(0)
    expect(early(result)).toEqual([[0, 0, 'octave-shifted', 72]])
  })

  it('uses the pitches of the profile, not a built-in C major box', () => {
    const pitches = BOX.pitches.map((p) => p + 1)
    const result = fit(notes(...pitches), profile({ pitches }))
    expect(result.transposition).toBe(0)
    expect(result.counts).toEqual({ kept: 15, shifted: 0, dropped: 0, merged: 0 })
  })
})

describe('fitSong: merging and chords', () => {
  it('keeps a chord as separate holes, sorted by line', () => {
    const result = fit(notes([67, 0], [60, 0], [64, 0]))
    expect(holes(result)).toEqual([
      [0, 0, 'kept', 60],
      [0, 2, 'kept', 64],
      [0, 4, 'kept', 67]
    ])
  })

  it('merges the same note from two tracks', () => {
    const data = song(track(0, notes([60, 0], [64, 1])), track(1, notes([60, 0])))
    const result = fitSong(data, BOX, { trackIndexes: [0, 1] })
    expect(result.holes).toHaveLength(2)
    expect(result.counts).toEqual({ kept: 2, shifted: 0, dropped: 0, merged: 1 })
    expectConsistent(result, 3)
  })

  it.each([
    ['shifted note first', [48, 60]],
    ['kept note first', [60, 48]]
  ])('lets the kept note win a merge: %s', (_name, pitches) => {
    const result = fit([...notes(...pitches.map((p): [number, number] => [p, 0])), ...anchors()])
    expect(early(result)).toEqual([[0, 0, 'kept', 60]])
    expect(result.counts).toMatchObject({ shifted: 0, merged: 1 })
    expectConsistent(result, 2 + ANCHOR_COUNT)
  })

  it('merges two shifted notes into one shifted hole', () => {
    const result = fit([...notes([48, 0], [36, 0]), ...anchors()])
    expect(early(result)).toHaveLength(1)
    expect(result.counts).toMatchObject({ shifted: 1, merged: 1 })
  })

  it.each([5e-7, 1e-6])('merges beats %f apart', (delta) => {
    const result = fit(notes([60, 0], [60, delta]))
    expect(result.holes).toHaveLength(1)
    expect(result.counts.merged).toBe(1)
  })

})

// Notes on one line within 1/16 beat of a group's first note become one hole at
// that first beat. Real files strike octave pairs a few ticks apart.
describe('fitSong: merging notes struck almost together', () => {
  const WINDOW = 1 / 16
  const beats = (list: SongNote[]) => fit(list).holes.map((h) => h.beat)

  it.each([0, 2e-6, 0.01, 1 / 32, WINDOW - 2e-6, WINDOW])('merges notes %f beats apart', (gap) => {
    const result = fit(notes([60, 0], [60, gap]))
    expect(holes(result)).toEqual([[0, 0, 'kept', 60]])
    expect(result.counts).toEqual({ kept: 1, shifted: 0, dropped: 0, merged: 1 })
    expectConsistent(result, 2)
  })

  it.each([WINDOW + 2e-6, 0.07, 0.125])('keeps notes %f beats apart as two holes', (gap) => {
    const result = fit(notes([60, 0], [60, gap]))
    expect(beats(notes([60, 0], [60, gap]))).toEqual([0, gap])
    expect(result.counts.merged).toBe(0)
  })

  // 30 ticks at 480 per beat is exactly 1/16; later in a song the division is not exact.
  it.each([0, 1000, 4801, 100_003, 1_234_567])('counts in MIDI ticks from tick %i: 30 merge, 31 do not', (tick) => {
    const at = (ticks: number): [number, number] => [60, ticks / 480]
    expect(beats(notes(at(tick), at(tick + 30)))).toEqual([tick / 480])
    expect(beats(notes(at(tick), at(tick + 31)))).toEqual([tick / 480, (tick + 31) / 480])
  })

  it.each<[string, [number, number], [number, number]]>([
    ['the kept note comes later', [48, 0], [60, 0.05]],
    ['the kept note comes first', [60, 0], [48, 0.05]]
  ])('stays at the first beat when %s', (_name, first, second) => {
    const result = fit([...notes(first, second), ...anchors()])
    expect(result.transposition).toBe(0)
    expect(early(result)).toEqual([[0, 0, 'kept', 60]])
    expect(result.counts).toMatchObject({ shifted: 0, merged: 1 })
    expectConsistent(result, 2 + ANCHOR_COUNT)
  })

  it('does not chain: each note is measured from the first of its group', () => {
    const result = fit(notes([60, 0], [60, 0.05], [60, 0.1]))
    expect(result.holes.map((h) => h.beat)).toEqual([0, 0.1])
    expect(result.counts.merged).toBe(1)
    expectConsistent(result, 3)
  })

  it('measures from the first beat, not from the kept note that won', () => {
    const result = fit([...notes([48, 0], [60, 0.05], [60, 0.1]), ...anchors()])
    expect(early(result)).toEqual([
      [0, 0, 'kept', 60],
      [0.1, 0, 'kept', 60]
    ])
  })

  it('splits a long run of close notes into groups no wider than 1/16 beat', () => {
    const list = notes(...Array.from({ length: 33 }, (_, i): [number, number] => [60, i * 0.025]))
    const result = fit(list)
    expect(result.holes.map((h) => h.beat)).toEqual(Array.from({ length: 11 }, (_, i) => i * 3 * 0.025))
    expect(result.counts).toEqual({ kept: 11, shifted: 0, dropped: 0, merged: 22 })
    expectConsistent(result, 33)
  })

  it('merges across tracks at the earliest beat, whichever track holds it', () => {
    const data = song(track(0, notes([60, 1.04])), track(1, notes([60, 1])))
    const result = fitSong(data, BOX, { trackIndexes: [0, 1] })
    expect(result.holes.map((h) => h.beat)).toEqual([1])
    expect(result.counts.merged).toBe(1)
  })

  it('leaves other lines alone, also when they fall between the two', () => {
    const result = fit(notes([60, 0], [64, 0.02], [60, 0.04], [67, 0.05]))
    expect(result.holes.map((h) => [h.beat, h.line])).toEqual([
      [0, 0],
      [0.02, 2],
      [0.05, 4]
    ])
    expect(result.counts.merged).toBe(1)
    expectConsistent(result, 4)
  })
})

describe('fitSong: track selection', () => {
  const data = song(
    track(0, []),
    track(1, notes([60, 0], [62, 1])),
    track(2, notes([61, 0], [63, 1]), 9),
    track(3, notes([64, 5]))
  )

  it('uses only the selected tracks, so unselected drums have no effect', () => {
    const result = fitSong(data, BOX, { trackIndexes: [1, 3] })
    expect(result.transposition).toBe(0)
    expect(result.counts).toEqual({ kept: 3, shifted: 0, dropped: 0, merged: 0 })
    expect(result.ghosts).toEqual([])
  })

  it('includes drums when the user selects them', () => {
    const result = fitSong(data, BOX, { trackIndexes: [1, 2, 3] })
    expectConsistent(result, 5)
  })

  it.each([
    ['nothing selected', []],
    ['only an empty track', [0]]
  ])('returns empty results: %s', (_name, trackIndexes) => {
    expect(fitSong(data, BOX, { trackIndexes })).toEqual({
      transposition: 0,
      holes: [],
      ghosts: [],
      counts: { kept: 0, shifted: 0, dropped: 0, merged: 0 }
    })
  })
})

describe('fitSong: determinism', () => {
  const list = notes(...Array.from({ length: 40 }, (_, i): [number, number] => [40 + ((i * 7) % 55), i % 9]))

  it('gives the same output for the same input, ids included', () => {
    expect(fit(list)).toEqual(fit(list))
  })

  it('does not modify the song or profile', () => {
    const data: ParsedSong = song(track(0, list))
    const before = structuredClone(data)
    const box = profile()
    const boxBefore = structuredClone(box)
    fitSong(data, box, { trackIndexes: [0] })
    expect(data).toEqual(before)
    expect(box).toEqual(boxBefore)
  })
})

// A direct, unoptimised statement of rule 3, compared on random songs.
function reference(list: SongNote[]) {
  const lines = new Map(WHITE.map((p, i) => [p, i]))
  const place = (p: number) => {
    const own = lines.get(p)
    if (own !== undefined) return { line: own, origin: 'kept' as const }
    const reachable = WHITE.filter((q) => (q - p) % 12 === 0).sort(
      (a, b) => Math.abs(a - p) - Math.abs(b - p) || a - b
    )
    return reachable.length ? { line: lines.get(reachable[0]!)!, origin: 'octave-shifted' as const } : null
  }
  let best = { t: 0, dropped: Infinity, shifted: Infinity }
  for (let t = -127; t <= 127; t++) {
    const placed = list.map((n) => place(n.pitch + t))
    const dropped = placed.filter((p) => p === null).length
    const shifted = placed.filter((p) => p?.origin === 'octave-shifted').length
    const order =
      dropped - best.dropped || shifted - best.shifted || Math.abs(t) - Math.abs(best.t) || best.t - t
    if (order < 0) best = { t, dropped, shifted }
  }
  const merged = new Map<number, { beat: number; line: number; origin: string }[]>()
  const ghosts: string[] = []
  for (const n of list) {
    const p = n.pitch + best.t
    const spot = place(p)
    if (!spot) {
      const nearest = WHITE.map((q, i) => ({ d: Math.abs(q - p), i })).sort((a, b) => a.d - b.d || a.i - b.i)
      ghosts.push(`${n.beat}:${n.pitch}:${nearest[0]!.i}`)
      continue
    }
    // `list` is in beat order, so the entry for a line is its latest group.
    const group = merged.get(spot.line)?.at(-1)
    if (!group || n.beat - group.beat > 1 / 16 + 1e-6) {
      merged.set(spot.line, [...(merged.get(spot.line) ?? []), { beat: n.beat, ...spot }])
    } else if (spot.origin === 'kept') group.origin = 'kept'
  }
  return {
    transposition: best.t,
    holes: [...merged.values()]
      .flat()
      .sort((a, b) => a.beat - b.beat || a.line - b.line)
      .map((h) => `${h.beat}:${h.line}:${h.origin}`),
    ghosts: ghosts.sort()
  }
}

describe('fitSong: random songs against a direct reading of the rule', () => {
  it.each(Array.from({ length: 150 }, (_, i) => i + 1))('seed %i', (seed) => {
    const random = rng(seed)
    const base = 24 + Math.floor(random() * 70)
    const spread = 1 + Math.floor(random() * 40)
    const list = Array.from({ length: 1 + Math.floor(random() * 40) }, () => ({
      pitch: Math.min(127, base + Math.floor(random() * spread)),
      beat: Math.floor(random() * 24) / 4
    })).sort((a, b) => a.beat - b.beat)

    const result = fit(list)
    const expected = reference(list)
    expect(result.transposition).toBe(expected.transposition)
    expect(result.holes.map((h) => `${h.beat}:${h.line}:${h.origin}`)).toEqual(expected.holes)
    expect(result.ghosts.map((g) => `${g.beat}:${g.originalPitch}:${g.nearestLine}`).sort()).toEqual(
      expected.ghosts
    )
    expectConsistent(result, list.length)
  })
})

describe('fitSong: random songs with notes struck almost together', () => {
  it.each(Array.from({ length: 150 }, (_, i) => i + 1))('seed %i', (seed) => {
    const random = rng(seed + 1000)
    const offsets = [0, 0, 0.01, 0.03, 0.05, 0.0625, 0.07, 0.11]
    const list = Array.from({ length: 1 + Math.floor(random() * 60) }, () => ({
      pitch: 48 + Math.floor(random() * 36),
      beat: Math.floor(random() * 6) / 4 + offsets[Math.floor(random() * offsets.length)]!
    })).sort((a, b) => a.beat - b.beat)

    const result = fit(list)
    const expected = reference(list)
    expect(result.transposition).toBe(expected.transposition)
    expect(result.holes.map((h) => `${h.beat}:${h.line}:${h.origin}`)).toEqual(expected.holes)
    expectConsistent(result, list.length)
  })
})
