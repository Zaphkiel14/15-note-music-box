/** What the player needs from the sound system. Fake it to test the timing. */
export interface Synth {
  /** Seconds on the audio clock. */
  now(): number
  /** Wake the audio device if it is suspended. */
  resume(): void
  /** Sound a MIDI pitch at a time on the audio clock. */
  playNote(pitch: number, atSec: number): void
  /** Drop notes that have not started; ringing notes carry on. */
  cancelPending(): void
  /** Stop everything, ringing notes included. */
  silence(): void
  close(): void
}

/** Longest time a note rings after it starts. */
export const RING_SECONDS = 2.5
