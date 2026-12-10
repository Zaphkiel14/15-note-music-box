// Rules 1 and 2: parseMidi and defaultTrackSelection.
import { describe, expect, it } from 'vitest'
import { defaultTrackSelection, MidiParseError, parseMidi } from '../../src/core/midi'
import type { ParsedSong } from '../../src/core/types'
import { note, noteOff, noteOn, smf, song, tempo, track, notes } from './helpers'

// A complete file written out byte by byte: format 0, 96 ticks per quarter,
// no tempo event, running status, and note-offs written as note-on velocity 0.
const HAND_WRITTEN = new Uint8Array([
  0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x00, 0x60,
  0x4d, 0x54, 0x72, 0x6b, 0x00, 0x00, 0x00, 0x18,
  0x00, 0x90, 0x3c, 0x64, // tick 0: C4 on
  0x00, 0x40, 0x64, //        tick 0: E4 on (running status, a chord)
  0x30, 0x3c, 0x00, //        tick 48: C4 off
  0x00, 0x40, 0x00, //        tick 48: E4 off
  0x81, 0x10, 0x43, 0x64, //  tick 192: G4 on (two-byte delta, 144)
  0x30, 0x43, 0x00, //        tick 240: G4 off
  0x00, 0xff, 0x2f, 0x00
])

const withNotes = (parsed: ParsedSong) => parsed.tracks.filter((t) => t.notes.length > 0)
const pairs = (list: { pitch: number; beat: number }[]) =>
  [...list].sort((a, b) => a.beat - b.beat || a.pitch - b.pitch).map((n) => [n.pitch, n.beat])

function expectNumbered(parsed: ParsedSong): void {
  parsed.tracks.forEach((t, i) => {
    expect(t.index).toBe(i)
    expect(t.selectable).toBe(t.notes.length > 0)
    expect(t.isDrums).toBe(t.channel === 9)
    const beats = t.notes.map((n) => n.beat)
    expect(beats).toEqual([...beats].sort((a, b) => a - b))
  })
}

describe('parseMidi: notes and timing', () => {
  it('reads the hand-written file', () => {
    const parsed = parseMidi(HAND_WRITTEN)
    expectNumbered(parsed)
    expect(withNotes(parsed)).toHaveLength(1)
    expect(pairs(withNotes(parsed)[0]!.notes)).toEqual([
      [60, 0],
      [64, 0],
      [67, 2]
    ])
    expect(withNotes(parsed)[0]!.channel).toBe(0)
  })

  it('defaults to 120 BPM with no tempo changes when the file has no tempo', () => {
    const parsed = parseMidi(HAND_WRITTEN)
    expect(parsed.tempoBpm).toBe(120)
    expect(parsed.hasTempoChanges).toBe(false)
  })

  it('reads a view that does not start at the beginning of its buffer', () => {
    const padded = new Uint8Array(HAND_WRITTEN.length + 20)
    padded.set(HAND_WRITTEN, 11)
    const view = padded.subarray(11, 11 + HAND_WRITTEN.length)
    expect(withNotes(parseMidi(view))[0]!.notes).toHaveLength(3)
  })

  it.each([24, 96, 480, 960])('beat is ticks / PPQ at PPQ %i', (ppq) => {
    const data = smf([[...note(0, 60, 0, 1), ...note(ppq / 2, 62, 0, 1), ...note(ppq * 7, 64, 0, 1)]], ppq)
    expect(pairs(withNotes(parseMidi(data))[0]!.notes)).toEqual([
      [60, 0],
      [62, 0.5],
      [64, 7]
    ])
  })

  it('keeps only start time and pitch: long and short notes give the same result', () => {
    const short = smf([[noteOn(0, 60, 0, 1), noteOff(1, 60)]])
    const long = smf([[noteOn(0, 60, 0, 127), noteOff(4800, 60)]])
    expect(withNotes(parseMidi(short))[0]!.notes).toEqual([{ pitch: 60, beat: 0 }])
    expect(withNotes(parseMidi(long))[0]!.notes).toEqual([{ pitch: 60, beat: 0 }])
  })

  it('keeps every one of a rapid repeat', () => {
    const events = Array.from({ length: 50 }, (_, i) => note(i * 10, 60, 0, 5)).flat()
    const found = withNotes(parseMidi(smf([events], 480)))[0]!.notes
    expect(found).toHaveLength(50)
    found.forEach((n, i) => expect(n.beat).toBeCloseTo((i * 10) / 480, 9))
  })

  it('keeps the extreme pitches 0 and 127', () => {
    const parsed = parseMidi(smf([[...note(0, 0), ...note(480, 127)]]))
    expect(pairs(withNotes(parsed)[0]!.notes)).toEqual([
      [0, 0],
      [127, 1]
    ])
  })
})

describe('parseMidi: tempo', () => {
  it('reports the first tempo', () => {
    const parsed = parseMidi(smf([[tempo(0, 90)], note(0, 60)]))
    expect(parsed.tempoBpm).toBeCloseTo(90, 3)
    expect(parsed.hasTempoChanges).toBe(false)
  })

  it('flags a later change and keeps beats unaffected by it', () => {
    const parsed = parseMidi(
      smf([
        [tempo(0, 100), tempo(960, 200)],
        [...note(0, 60), ...note(1920, 62)]
      ])
    )
    expect(parsed.tempoBpm).toBeCloseTo(100, 3)
    expect(parsed.hasTempoChanges).toBe(true)
    expect(pairs(withNotes(parsed)[0]!.notes)).toEqual([
      [60, 0],
      [62, 4]
    ])
  })
})

describe('parseMidi: tracks and channels', () => {
  it('splits a multi-channel track into one SongTrack per channel', () => {
    const data = smf(
      [[...note(0, 60, 0), ...note(0, 36, 9), ...note(480, 62, 3), ...note(960, 64, 0)]],
      480,
      0
    )
    const parsed = parseMidi(data)
    expectNumbered(parsed)
    const found = withNotes(parsed)
    expect(found.map((t) => t.channel).sort((a, b) => a - b)).toEqual([0, 3, 9])
    const byChannel = (c: number) => pairs(found.find((t) => t.channel === c)!.notes)
    expect(byChannel(0)).toEqual([
      [60, 0],
      [64, 2]
    ])
    expect(byChannel(3)).toEqual([[62, 1]])
    expect(byChannel(9)).toEqual([[36, 0]])
  })

  it('numbers tracks consecutively from 0 across split and empty tracks', () => {
    const data = smf([
      [tempo(0, 120)],
      [...note(0, 60, 0), ...note(0, 61, 1)],
      note(0, 36, 9),
      note(0, 72, 2)
    ])
    const parsed = parseMidi(data)
    expectNumbered(parsed)
    expect(withNotes(parsed).map((t) => t.channel)).toHaveLength(4)
  })

  it('parses a valid file without notes', () => {
    for (const data of [smf([[tempo(0, 80)]]), smf([[]]), smf([[], [], []])]) {
      const parsed = parseMidi(data)
      expectNumbered(parsed)
      expect(withNotes(parsed)).toEqual([])
      expect(defaultTrackSelection(parsed)).toEqual([])
    }
  })
})

describe('parseMidi: bad data throws MidiParseError', () => {
  const text = new TextEncoder().encode('This is not a MIDI file, just some text.')

  it.each<[string, Uint8Array]>([
    ['empty', new Uint8Array(0)],
    ['plain text', text],
    ['zeros', new Uint8Array(64)],
    ['all 0xff', new Uint8Array(64).fill(0xff)],
    ['header magic only', HAND_WRITTEN.slice(0, 4)],
    ['half a header', HAND_WRITTEN.slice(0, 10)],
    ['header without its track', HAND_WRITTEN.slice(0, 14)],
    ['cut inside the track', HAND_WRITTEN.slice(0, 30)],
    ['last byte missing', HAND_WRITTEN.slice(0, -1)],
    ['second of two tracks missing', smf([note(0, 60), note(0, 62)]).slice(0, smf([note(0, 60)]).length)],
    ['zero ticks per quarter note', smf([note(0, 60)], 0)]
  ])('%s', (_name, data) => {
    expect(() => parseMidi(data)).toThrow(MidiParseError)
  })

  it('every truncation of a valid file', () => {
    const accepted: number[] = []
    for (let length = 0; length < HAND_WRITTEN.length; length++) {
      try {
        parseMidi(HAND_WRITTEN.slice(0, length))
        accepted.push(length)
      } catch (error) {
        expect(error, `length ${length}`).toBeInstanceOf(MidiParseError)
      }
    }
    expect(accepted, 'truncated lengths that parsed without error').toEqual([])
  })

  it('gives a message that can be shown to the user', () => {
    let message = ''
    try {
      parseMidi(text)
    } catch (error) {
      expect(error).toBeInstanceOf(MidiParseError)
      message = (error as Error).message
    }
    expect(message.length).toBeGreaterThan(0)
  })
})

describe('defaultTrackSelection', () => {
  it('picks every selectable track that is not drums', () => {
    const parsed = song(
      track(0, []),
      track(1, notes(60), 0),
      track(2, notes(36), 9),
      track(3, [], 1),
      track(4, notes(62), 15),
      track(5, [], 9)
    )
    expect(defaultTrackSelection(parsed)).toEqual([1, 4])
  })

  it('is empty for a drums-only song or no tracks', () => {
    expect(defaultTrackSelection(song(track(0, notes(36, 38), 9)))).toEqual([])
    expect(defaultTrackSelection(song())).toEqual([])
  })

  it('excludes drums read from a real file', () => {
    const parsed = parseMidi(smf([note(0, 60, 0), note(0, 36, 9)]))
    const chosen = defaultTrackSelection(parsed)
    expect(chosen.map((i) => parsed.tracks[i]!.channel)).toEqual([0])
  })
})
