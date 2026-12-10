// Shared builders for the unit tests. Nothing here imports app logic, so the
// tests stay an independent reading of the rules.
import { DEFAULT_BOX_PROFILE } from '../../src/core/boxProfile'
import type { BoxProfile, Hole, ParsedSong, SongNote, SongTrack } from '../../src/core/types'

export function profile(overrides: Partial<BoxProfile> = {}): BoxProfile {
  return { ...DEFAULT_BOX_PROFILE, ...overrides }
}

/** One note per beat unless beats are given as [pitch, beat] pairs. */
export function notes(...items: Array<number | [number, number]>): SongNote[] {
  return items.map((item, i) =>
    typeof item === 'number' ? { pitch: item, beat: i } : { pitch: item[0], beat: item[1] }
  )
}

export function track(index: number, trackNotes: SongNote[], channel = 0): SongTrack {
  return {
    index,
    name: `track ${index}`,
    channel,
    isDrums: channel === 9,
    selectable: trackNotes.length > 0,
    notes: [...trackNotes].sort((a, b) => a.beat - b.beat)
  }
}

export function song(...tracks: SongTrack[]): ParsedSong {
  return { name: 'test', tracks, tempoBpm: 120, hasTempoChanges: false }
}

export function hole(id: string, line: number, beat: number): Hole {
  return { id, line, beat, origin: 'user', originalPitch: null }
}

/** Small deterministic generator, so a failing random case can be reproduced. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------- SMF writer

export interface MidiEvent {
  tick: number
  /** Status byte and data, without the delta time. */
  bytes: number[]
}

function varLen(value: number): number[] {
  const out = [value & 0x7f]
  let rest = value >>> 7
  while (rest > 0) {
    out.unshift((rest & 0x7f) | 0x80)
    rest >>>= 7
  }
  return out
}

const u32 = (v: number): number[] => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]
const u16 = (v: number): number[] => [(v >>> 8) & 255, v & 255]
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0))

export function noteOn(tick: number, pitch: number, channel = 0, velocity = 100): MidiEvent {
  return { tick, bytes: [0x90 | channel, pitch, velocity] }
}

export function noteOff(tick: number, pitch: number, channel = 0): MidiEvent {
  return { tick, bytes: [0x80 | channel, pitch, 0] }
}

/** A note-on and its note-off. */
export function note(tick: number, pitch: number, channel = 0, length = 24): MidiEvent[] {
  return [noteOn(tick, pitch, channel), noteOff(tick + length, pitch, channel)]
}

export function tempo(tick: number, bpm: number): MidiEvent {
  const us = Math.round(60_000_000 / bpm)
  return { tick, bytes: [0xff, 0x51, 0x03, (us >>> 16) & 255, (us >>> 8) & 255, us & 255] }
}

export function smf(tracks: MidiEvent[][], ppq = 480, format = 1): Uint8Array {
  const chunks = tracks.map((events) => {
    const body: number[] = []
    let last = 0
    for (const event of [...events].sort((a, b) => a.tick - b.tick)) {
      body.push(...varLen(event.tick - last), ...event.bytes)
      last = event.tick
    }
    body.push(0x00, 0xff, 0x2f, 0x00)
    return [...ascii('MTrk'), ...u32(body.length), ...body]
  })
  return new Uint8Array([
    ...ascii('MThd'),
    ...u32(6),
    ...u16(format),
    ...u16(tracks.length),
    ...u16(ppq),
    ...chunks.flat()
  ])
}
