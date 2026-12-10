// Demo songs, offered during development.

import type { ParsedSong, SongNote, SongTrack } from '../../core/types'

const track = (index: number, name: string, channel: number, notes: SongNote[]): SongTrack => ({
  index,
  name,
  channel,
  isDrums: channel === 9,
  selectable: notes.length > 0,
  notes: [...notes].sort((a, b) => a.beat - b.beat)
})

const line = (steps: [pitch: number, beats: number][]): SongNote[] => {
  let beat = 0
  return steps.map(([pitch, beats]) => {
    const note = { pitch, beat }
    beat += beats
    return note
  })
}

// "Twinkle, Twinkle" in D major (public domain), with a few deliberate problems:
// G sharps that no line can play and quick repeats that are too close.
const melody = line([
  [74, 1], [74, 1], [81, 1], [81, 1], [83, 1], [83, 1], [81, 2],
  [79, 1], [79, 1], [78, 1], [78, 1], [76, 1], [76, 1], [74, 2],
  [81, 1], [80, 0.5], [81, 0.5], [79, 1], [79, 1], [78, 1], [78, 1], [76, 0.5], [76, 0.5], [76, 1],
  [81, 1], [81, 1], [79, 1], [80, 1], [78, 1], [78, 1], [76, 2],
  [74, 1], [74, 1], [81, 1], [81, 1], [83, 0.5], [83, 0.5], [83, 1], [81, 2],
  [79, 1], [79, 1], [78, 1], [78, 1], [76, 1], [76, 1], [74, 2]
])

const bass = line(
  Array.from({ length: 24 }, (_, i): [number, number] => [[50, 54, 55, 54, 55, 54, 57, 50][i % 8]!, 2])
)

export const sampleSong: ParsedSong = {
  name: 'Sample: Twinkle, Twinkle',
  tempoBpm: 100,
  hasTempoChanges: true,
  tracks: [
    track(0, 'Melody', 0, melody),
    track(1, 'Bass', 1, bass),
    track(2, 'Drums', 9, line(Array.from({ length: 48 }, (): [number, number] => [38, 1]))),
    track(3, 'Lyrics', 3, [])
  ]
}

/** About 500 notes over 200 beats, to check that a long strip scrolls well. */
export const longSampleSong: ParsedSong = {
  name: 'Sample: long song',
  tempoBpm: 120,
  hasTempoChanges: false,
  tracks: [
    track(0, 'Tune', 0, Array.from({ length: 400 }, (_, i) => ({
      pitch: [74, 76, 78, 79, 81, 83, 85, 86, 88, 80][(i * 3) % 10]!,
      beat: i / 2
    }))),
    track(1, 'Low part', 1, Array.from({ length: 100 }, (_, i) => ({
      pitch: [50, 55, 57, 54][i % 4]!,
      beat: i * 2
    })))
  ]
}
