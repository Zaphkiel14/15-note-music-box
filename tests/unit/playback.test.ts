// scheduleNotes: what the user hears must be exactly the edited holes.
import { describe, expect, it } from 'vitest'
import { scheduleNotes } from '../../src/core/playback'
import { hole, profile } from './helpers'

const BOX = profile()

describe('scheduleNotes', () => {
  const holes = [hole('c', 14, 2), hole('a', 4, 0), hole('b', 0, 0), hole('d', 7, 3.5)]

  it('times and pitches every hole, sorted by time then line', () => {
    expect(scheduleNotes(holes, BOX, 120)).toEqual([
      { timeSec: 0, pitch: 60, holeId: 'b', line: 0 },
      { timeSec: 0, pitch: 67, holeId: 'a', line: 4 },
      { timeSec: 1, pitch: 84, holeId: 'c', line: 14 },
      { timeSec: 1.75, pitch: 72, holeId: 'd', line: 7 }
    ])
  })

  it.each([30, 60, 90, 200, 1000, 0.5])('follows a tempo of %f BPM', (bpm) => {
    const times = scheduleNotes(holes, BOX, bpm).map((n) => n.timeSec)
    ;[0, 0, 2, 3.5].forEach((beat, i) => expect(times[i]).toBeCloseTo((beat * 60) / bpm, 9))
  })

  it('does not depend on the strip spacing or printer correction', () => {
    const other = profile({ mmPerBeat: 20, printScaleX: 1.1 })
    expect(scheduleNotes(holes, other, 120)).toEqual(scheduleNotes(holes, BOX, 120))
  })

  it('takes pitches from the profile', () => {
    const pitches = BOX.pitches.map((p) => p - 12)
    expect(scheduleNotes(holes, profile({ pitches }), 120).map((n) => n.pitch)).toEqual([48, 55, 72, 60])
  })

  it('resumes from a beat, as after pause', () => {
    const notes = scheduleNotes(holes, BOX, 60, 2)
    expect(notes.map((n) => [n.holeId, n.timeSec])).toEqual([
      ['c', 0],
      ['d', 1.5]
    ])
  })

  it.each([5e-7, 1e-6])('includes a hole %f beats before fromBeat', (delta) => {
    const notes = scheduleNotes([hole('x', 0, 0)], BOX, 60, delta)
    expect(notes).toHaveLength(1)
    expect(notes[0]!.timeSec).toBeCloseTo(0, 5)
  })

  it('excludes a hole 2e-6 beats before fromBeat', () => {
    expect(scheduleNotes([hole('x', 0, 0)], BOX, 60, 2e-6)).toEqual([])
  })

  it('is empty past the end and for no holes', () => {
    expect(scheduleNotes(holes, BOX, 120, 100)).toEqual([])
    expect(scheduleNotes([], BOX, 120)).toEqual([])
  })

  it('plays only what is in the holes: edits are heard', () => {
    const edited = holes.filter((h) => h.id !== 'a').concat(hole('new', 1, 1))
    expect(scheduleNotes(edited, BOX, 60).map((n) => n.holeId)).toEqual(['b', 'new', 'c', 'd'])
  })

  it('keeps every note of a rapid repeat and of two holes on one spot', () => {
    const repeat = Array.from({ length: 500 }, (_, i) => hole(`r${i}`, 3, i / 64))
    expect(scheduleNotes(repeat, BOX, 120)).toHaveLength(500)
    expect(scheduleNotes([hole('a', 0, 1), hole('b', 0, 1)], BOX, 120)).toHaveLength(2)
  })

  it('does not modify its input', () => {
    const input = structuredClone(holes)
    scheduleNotes(input, BOX, 120)
    expect(input).toEqual(holes)
  })

  it.each([0, -60, NaN, Infinity, -Infinity])('throws for a tempo of %f', (bpm) => {
    expect(() => scheduleNotes(holes, BOX, bpm)).toThrow()
    expect(() => scheduleNotes(holes, BOX, bpm)).not.toThrow('not implemented')
  })
})
