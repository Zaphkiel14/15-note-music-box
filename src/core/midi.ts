import { parseMidi as readMidiEvents, type MidiData, type MidiEvent } from 'midi-file'
import type { ParsedSong, SongNote, SongTrack } from './types'

const DRUM_CHANNEL = 9
const DEFAULT_TEMPO_BPM = 120
const MICROSECONDS_PER_MINUTE = 60_000_000

/** Thrown by parseMidi; the message is fit to show to the user. */
export class MidiParseError extends Error {
  override name = 'MidiParseError'
}

const damaged = (): MidiParseError =>
  new MidiParseError('This MIDI file is damaged or incomplete and cannot be read.')

function chunkId(data: Uint8Array, offset: number): string {
  return String.fromCharCode(...data.subarray(offset, offset + 4))
}

/**
 * Returns the header and track chunks only. midi-file reads past the end of
 * truncated data without complaint (missing bytes come back as undefined and
 * short chunks are silently clipped), so chunk lengths are checked here. It also
 * rejects unknown chunk types, which the MIDI standard says to skip.
 */
function completeChunks(data: Uint8Array): Uint8Array {
  if (data.length === 0) throw new MidiParseError('This file is empty.')
  if (data.length < 14 || chunkId(data, 0) !== 'MThd') {
    throw new MidiParseError('This is not a MIDI file.')
  }

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const headerLength = view.getUint32(4)
  if (headerLength < 6 || 8 + headerLength > data.length) throw damaged()
  const trackCount = view.getUint16(10)

  const chunks = [data.subarray(0, 8 + headerLength)]
  let offset = 8 + headerLength
  while (chunks.length <= trackCount) {
    if (offset + 8 > data.length) throw damaged()
    const end = offset + 8 + view.getUint32(offset + 4)
    if (end > data.length) throw damaged()
    if (chunkId(data, offset) === 'MTrk') chunks.push(data.subarray(offset, end))
    offset = end
  }

  const result = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
  let written = 0
  for (const chunk of chunks) {
    result.set(chunk, written)
    written += chunk.length
  }
  return result
}

function readEvents(data: Uint8Array): MidiData {
  const chunks = completeChunks(data)
  let midi: MidiData
  try {
    midi = readMidiEvents(chunks)
  } catch {
    throw damaged()
  }
  if (midi.tracks.some((track) => track.at(-1)?.type !== 'endOfTrack')) throw damaged()
  return midi
}

/** The library maps each byte to one character; names are usually UTF-8. */
function decodeText(text: string): string {
  const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0))
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()
  } catch {
    return text.trim()
  }
}

interface TrackContent {
  name: string
  /** Notes per channel, in order of each channel's first note. */
  notes: Map<number, SongNote[]>
  firstChannel: number | undefined
}

interface TempoEvent {
  tick: number
  bpm: number
}

function readTrack(events: MidiEvent[], ticksPerBeat: number, tempos: TempoEvent[]): TrackContent {
  const content: TrackContent = { name: '', notes: new Map(), firstChannel: undefined }
  let tick = 0

  for (const event of events) {
    tick += event.deltaTime
    if ('channel' in event && !('meta' in event)) content.firstChannel ??= event.channel

    if (event.type === 'trackName') {
      content.name ||= decodeText(event.text)
    } else if (event.type === 'setTempo' && event.microsecondsPerBeat > 0) {
      tempos.push({ tick, bpm: MICROSECONDS_PER_MINUTE / event.microsecondsPerBeat })
    } else if (event.type === 'noteOn') {
      // Bytes above 127 (or missing ones) mean the event stream is corrupt.
      if (!(event.noteNumber < 128 && event.velocity < 128)) throw damaged()
      const notes = content.notes.get(event.channel) ?? []
      notes.push({ pitch: event.noteNumber, beat: tick / ticksPerBeat })
      content.notes.set(event.channel, notes)
    }
  }
  return content
}

export function parseMidi(data: Uint8Array): ParsedSong {
  const midi = readEvents(data)
  const ticksPerBeat = midi.header.ticksPerBeat
  if (!ticksPerBeat) {
    throw new MidiParseError(
      'This MIDI file measures time in video frames instead of beats, which is not supported.'
    )
  }

  const tempos: TempoEvent[] = []
  const contents = midi.tracks.map((events) => readTrack(events, ticksPerBeat, tempos))
  // Stable sort: at the same tick, the earlier track comes first.
  tempos.sort((a, b) => a.tick - b.tick)

  const tracks: SongTrack[] = []
  const addTrack = (name: string, channel: number, notes: SongNote[]): void => {
    tracks.push({
      index: tracks.length,
      name,
      channel,
      isDrums: channel === DRUM_CHANNEL,
      selectable: notes.length > 0,
      notes: notes.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch)
    })
  }
  for (const content of contents) {
    if (content.notes.size === 0) addTrack(content.name, content.firstChannel ?? 0, [])
    for (const [channel, notes] of content.notes) addTrack(content.name, channel, notes)
  }

  const tempoBpm = tempos[0]?.bpm ?? DEFAULT_TEMPO_BPM
  return {
    // The first track's name is the sequence name by convention.
    name: contents[0]?.name ?? '',
    tracks,
    tempoBpm,
    hasTempoChanges: tempos.some((tempo) => tempo.bpm !== tempoBpm)
  }
}

/** Track indexes selected when a song is first opened: every selectable track except drums. */
export function defaultTrackSelection(song: ParsedSong): number[] {
  return song.tracks.filter((track) => track.selectable && !track.isDrums).map((track) => track.index)
}
