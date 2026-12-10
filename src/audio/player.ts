import { BEAT_TOLERANCE } from '../core/fit'
import { scheduleNotes } from '../core/playback'
import type { BoxProfile, Hole, ScheduledNote } from '../core/types'
import { RING_SECONDS, type Synth } from './synth'

export type PlayerStatus = 'stopped' | 'playing' | 'paused'

export interface MusicBoxPlayer {
  /** The holes to play. May be called while playing; edits are then heard. */
  setHoles(holes: readonly Hole[], profile: BoxProfile): void
  /** May be called while playing without moving the position. Default 120. */
  setTempo(bpm: number): void
  /** Start at the current position, which also resumes after pause. */
  play(): void
  pause(): void
  /** Silence and return to beat 0. */
  stop(): void
  /** Move to a beat, in any state. */
  seek(beat: number): void
  readonly status: PlayerStatus
  /** For the playhead: poll it every animation frame while playing. */
  currentBeat(): number
  /** Called when the song has played out and the last note has rung. Returns unsubscribe. */
  onFinished(listener: () => void): () => void
  /** Stop and release the audio device. The player cannot be used afterwards. */
  dispose(): void
}

// Notes are handed to the audio clock this far ahead, enough to survive timers
// slowed to once a second in a minimised window. Changes cancel and redo them.
const LOOKAHEAD_SEC = 1.2
const TICK_MS = 25
const START_DELAY_SEC = 0.05
/** A note this late (the computer slept) is skipped, not played in a burst. */
const MAX_LATE_SEC = 0.1

export function createPlayer(synth: Synth): MusicBoxPlayer {
  let holes: readonly Hole[] = []
  let profile: BoxProfile | undefined
  let tempoBpm = 120
  let status: PlayerStatus = 'stopped'

  // While playing, beat anchorBeat falls at audio time anchorSec.
  let anchorBeat = 0
  let anchorSec = 0
  let queue: ScheduledNote[] = []
  let next = 0
  let ringUntilSec = 0
  let timer: ReturnType<typeof setInterval> | undefined

  // While not playing.
  let position = 0
  /** False after a pause: a note on the current beat has already sounded. */
  let includeCurrent = true

  const listeners = new Set<() => void>()

  const transportBeat = (): number =>
    anchorBeat + (Math.max(0, synth.now() - anchorSec) * tempoBpm) / 60

  /** Playback reaches past the last hole while it rings; the playhead does not. */
  function currentBeat(): number {
    if (status !== 'playing') return position
    const last = holes.reduce((max, hole) => Math.max(max, hole.beat), anchorBeat)
    return Math.min(transportBeat(), last)
  }

  function fillQueue(fromBeat: number, include: boolean): void {
    queue = profile ? scheduleNotes(holes, profile, tempoBpm, fromBeat) : []
    next = 0
    if (!include) {
      const sounded = (BEAT_TOLERANCE * 60) / tempoBpm
      while (next < queue.length && queue[next]!.timeSec <= sounded) next++
    }
  }

  function tick(): void {
    const now = synth.now()
    for (let note = queue[next]; note; note = queue[++next]) {
      const at = anchorSec + note.timeSec
      if (at > now + LOOKAHEAD_SEC) return
      if (at < now - MAX_LATE_SEC) continue
      synth.playNote(note.pitch, Math.max(at, now))
      ringUntilSec = Math.max(ringUntilSec, at + RING_SECONDS)
    }
    if (now >= ringUntilSec) {
      halt()
      status = 'stopped'
      position = 0
      includeCurrent = true
      for (const listener of listeners) listener()
    }
  }

  function halt(): void {
    clearInterval(timer)
    timer = undefined
  }

  function start(fromBeat: number, include: boolean): void {
    anchorBeat = fromBeat
    anchorSec = synth.now() + START_DELAY_SEC
    ringUntilSec = anchorSec
    fillQueue(fromBeat, include)
    status = 'playing'
    timer ??= setInterval(tick, TICK_MS)
    tick()
  }

  /** Apply a new tempo or new holes without moving the playhead. */
  function change(apply: () => void): void {
    if (status !== 'playing') {
      apply()
      return
    }
    const now = synth.now()
    // Still in the start delay: nothing has sounded yet.
    const waiting = now < anchorSec
    const beat = transportBeat()
    synth.cancelPending()
    apply()
    anchorBeat = beat
    if (!waiting) anchorSec = now
    ringUntilSec = Math.min(ringUntilSec, now + RING_SECONDS)
    fillQueue(beat, waiting)
    tick()
  }

  return {
    setHoles(newHoles, newProfile) {
      change(() => {
        holes = newHoles
        profile = newProfile
      })
    },

    setTempo(bpm) {
      // Validates the value before anything changes.
      if (profile) scheduleNotes([], profile, bpm)
      else if (!Number.isFinite(bpm) || bpm <= 0) throw new RangeError('The tempo must be positive.')
      change(() => {
        tempoBpm = bpm
      })
    },

    play() {
      if (status === 'playing') return
      synth.resume()
      start(position, includeCurrent)
    },

    pause() {
      if (status !== 'playing') return
      includeCurrent = synth.now() < anchorSec
      position = currentBeat()
      halt()
      synth.silence()
      status = 'paused'
    },

    stop() {
      halt()
      synth.silence()
      status = 'stopped'
      position = 0
      includeCurrent = true
    },

    seek(beat) {
      const target = Number.isFinite(beat) ? Math.max(0, beat) : 0
      if (status === 'playing') {
        synth.silence()
        start(target, true)
      } else {
        position = target
        includeCurrent = true
      }
    },

    get status() {
      return status
    },
    currentBeat,

    onFinished(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    dispose() {
      halt()
      status = 'stopped'
      synth.silence()
      synth.close()
      listeners.clear()
    }
  }
}
