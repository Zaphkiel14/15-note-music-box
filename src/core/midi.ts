import type { ParsedSong } from './types'

/** Thrown by parseMidi; the message is fit to show to the user. */
export class MidiParseError extends Error {
  override name = 'MidiParseError'
}

export function parseMidi(_data: Uint8Array): ParsedSong {
  throw new Error('not implemented')
}

/** Track indexes selected when a song is first opened: every selectable track except drums. */
export function defaultTrackSelection(_song: ParsedSong): number[] {
  throw new Error('not implemented')
}
