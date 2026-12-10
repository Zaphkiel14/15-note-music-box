// Player timing, with a fake audio device and a fake clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPlayer, type MusicBoxPlayer } from '../../src/audio/player'
import { RING_SECONDS, type Synth } from '../../src/audio/synth'
import type { Hole } from '../../src/core/types'
import { hole, profile } from './helpers'

const BOX = profile()
/** Allowance for the player starting a little ahead of the audio clock. */
const LEAD = 0.15
const STEP = 0.01

class FakeSynth implements Synth {
  time = 100
  notes: { pitch: number; at: number }[] = []
  silenced = 0
  resumed = 0
  closed = false
  now = () => this.time
  resume = () => void this.resumed++
  playNote = (pitch: number, atSec: number) => {
    expect(this.closed, 'note sent to a closed device').toBe(false)
    // Web Audio starts a note scheduled in the past straight away.
    this.notes.push({ pitch, at: Math.max(atSec, this.time) })
  }
  cancelPending = () => {
    this.notes = this.notes.filter((n) => n.at <= this.time)
  }
  silence = () => {
    this.cancelPending()
    this.silenced++
  }
  close = () => void (this.closed = true)
}

let synth: FakeSynth
let player: MusicBoxPlayer
let finished: number[]

beforeEach(() => {
  vi.useFakeTimers()
  synth = new FakeSynth()
  player = createPlayer(synth)
  finished = []
  player.onFinished(() => finished.push(synth.time))
})
afterEach(() => {
  vi.useRealTimers()
})

/** Let time pass on both clocks. */
function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    synth.time += STEP
    vi.advanceTimersByTime(STEP * 1000)
  }
}

/** Fifteen notes, one per line so each has its own pitch, one every half beat. */
const SCALE: Hole[] = Array.from({ length: 15 }, (_, i) => hole(`h${i}`, i, i / 2))
const PITCHES = SCALE.map((h) => BOX.pitches[h.line]!)
const heard = () => synth.notes.filter((n) => n.at <= synth.time).sort((a, b) => a.at - b.at)
const heardPitches = () => heard().map((n) => n.pitch)
const timeOf = (line: number) => heard().find((n) => n.pitch === BOX.pitches[line])!.at

function load(holes: readonly Hole[] = SCALE, bpm = 60): number {
  player.setHoles(holes, BOX)
  player.setTempo(bpm)
  return synth.time
}

describe('playing', () => {
  it('sounds each note once at the right time and pitch', () => {
    const t0 = load()
    player.play()
    expect(player.status).toBe('playing')
    expect(synth.resumed).toBeGreaterThan(0)
    run(12)
    expect(heardPitches()).toEqual(PITCHES)
    const first = heard()[0]!.at
    expect(first).toBeGreaterThanOrEqual(t0)
    expect(first).toBeLessThanOrEqual(t0 + LEAD)
    heard().forEach((n, i) => expect(n.at - first).toBeCloseTo(i / 2, 6))
  })

  it('sounds chords together and every note of a fast repeat', () => {
    load([hole('a', 0, 0), hole('b', 4, 0), hole('c', 7, 0), ...Array.from({ length: 40 }, (_, i) => hole(`r${i}`, 14, 1 + i / 20))], 120)
    player.play()
    run(6)
    const all = heard()
    expect(all).toHaveLength(43)
    expect(new Set(all.slice(0, 3).map((n) => n.at)).size).toBe(1)
    all.slice(4).forEach((n, i) => expect(n.at - all[3 + i]!.at).toBeCloseTo(0.025, 6))
  })

  it('reports a position that follows the clock', () => {
    load()
    player.play()
    let previous = player.currentBeat()
    for (let i = 1; i <= 50; i++) {
      run(0.1)
      const beat = player.currentBeat()
      expect(beat).toBeGreaterThanOrEqual(previous)
      expect(Math.abs(beat - i * 0.1)).toBeLessThanOrEqual(LEAD)
      previous = beat
    }
  })

  it('does not restart or double when play is pressed again', () => {
    load()
    player.play()
    for (let i = 0; i < 60; i++) {
      run(0.13)
      player.play()
    }
    run(5)
    expect(heardPitches()).toEqual(PITCHES)
  })

  it('does not double notes when the same holes are set over and over', () => {
    load()
    player.play()
    for (let i = 0; i < 900; i++) {
      player.setHoles([...SCALE], BOX)
      player.setTempo(60)
      run(0.01)
    }
    run(2)
    expect(heardPitches()).toEqual(PITCHES)
  })
})

describe('pause and resume', () => {
  // Sweep the pause across the schedule, including just before and after notes.
  const moments = Array.from({ length: 40 }, (_, i) => +(0.01 + i * 0.03).toFixed(2))

  it.each(moments)('pausing after %f s loses and repeats nothing', (moment) => {
    load()
    player.play()
    run(moment)
    player.pause()
    expect(player.status).toBe('paused')
    expect(synth.silenced, 'pause stops ringing notes too').toBeGreaterThan(0)
    const position = player.currentBeat()
    const count = heard().length
    run(3)
    expect(heard().length, 'a note started while paused').toBe(count)
    expect(player.currentBeat()).toBe(position)
    const resumedAt = synth.time
    player.play()
    run(10)
    expect(heardPitches()).toEqual(PITCHES)
    for (const n of heard().slice(count)) {
      const beat = SCALE[PITCHES.indexOf(n.pitch)]!.beat
      expect(Math.abs(n.at - resumedAt - (beat - position))).toBeLessThanOrEqual(LEAD)
    }
  })

  it('survives many rapid pause and resume presses', () => {
    load()
    player.play()
    for (let i = 0; i < 300; i++) {
      run(0.04)
      player.pause()
      player.play()
    }
    run(10)
    expect(heardPitches()).toEqual(PITCHES)
  })

  it('does nothing when paused while stopped', () => {
    load()
    player.pause()
    run(1)
    expect(player.status).toBe('stopped')
    expect(heard()).toEqual([])
  })
})

describe('stop and dispose', () => {
  it.each([0, 0.01, 0.45, 0.49, 0.5, 2.03])('stopping after %f s silences and rewinds', (moment) => {
    load()
    player.play()
    run(moment)
    const before = heard().length
    player.stop()
    expect(player.status).toBe('stopped')
    expect(player.currentBeat()).toBe(0)
    expect(synth.silenced).toBeGreaterThan(0)
    run(12)
    expect(heard().length).toBe(before)
    expect(synth.notes.length, 'notes left scheduled').toBe(before)
    expect(finished).toEqual([])
  })

  it('plays from the beginning after stop', () => {
    load()
    player.play()
    run(2.2)
    player.stop()
    synth.notes = []
    player.play()
    run(12)
    expect(heardPitches()).toEqual(PITCHES)
  })

  it.each([0.01, 0.48, 3])('dispose after %f s leaves nothing sounding', (moment) => {
    load()
    player.play()
    run(moment)
    const before = heard().length
    player.dispose()
    run(12)
    expect(heard().length).toBe(before)
    expect(synth.silenced).toBeGreaterThan(0)
    expect(synth.closed).toBe(true)
    expect(finished).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('tempo changes', () => {
  it.each(Array.from({ length: 25 }, (_, i) => +(0.02 + i * 0.07).toFixed(2)))(
    'speeding up after %f s keeps the position and every note',
    (moment) => {
      load()
      player.play()
      run(moment)
      const position = player.currentBeat()
      const count = heard().length
      const changedAt = synth.time
      player.setTempo(150)
      expect(player.currentBeat()).toBeCloseTo(position, 6)
      run(10)
      expect(heardPitches()).toEqual(PITCHES)
      for (const n of heard().slice(count)) {
        const beat = SCALE[PITCHES.indexOf(n.pitch)]!.beat
        expect(Math.abs(n.at - changedAt - ((beat - position) * 60) / 150)).toBeLessThanOrEqual(LEAD)
      }
    }
  )

  it.each([0.04, 0.47, 0.98, 2.51])('slowing down after %f s keeps every note', (moment) => {
    load()
    player.play()
    run(moment)
    const position = player.currentBeat()
    player.setTempo(20)
    expect(player.currentBeat()).toBeCloseTo(position, 6)
    run(25)
    expect(heardPitches()).toEqual(PITCHES)
  })

  it('survives a tempo slider being dragged', () => {
    load()
    player.play()
    for (let i = 0; i < 200; i++) {
      run(0.02)
      player.setTempo(40 + ((i * 17) % 200))
    }
    player.setTempo(120)
    run(10)
    expect(heardPitches()).toEqual(PITCHES)
  })

  it('applies a tempo set while paused', () => {
    load()
    player.play()
    run(1.2)
    player.pause()
    const position = player.currentBeat()
    player.setTempo(120)
    expect(player.currentBeat()).toBeCloseTo(position, 6)
    const count = heard().length
    player.play()
    run(8)
    expect(heardPitches()).toEqual(PITCHES)
    const rest = heard().slice(count)
    rest.slice(1).forEach((n, i) => expect(n.at - rest[i]!.at).toBeCloseTo(0.25, 6))
  })

  it.each([0, -1, NaN, Infinity, -Infinity])('throws RangeError for %f and changes nothing', (bpm) => {
    load()
    player.play()
    run(1.2)
    const position = player.currentBeat()
    expect(() => player.setTempo(bpm)).toThrow(RangeError)
    expect(player.currentBeat()).toBe(position)
    expect(player.status).toBe('playing')
    run(10)
    expect(heardPitches()).toEqual(PITCHES)
    heard().forEach((n, i) => expect(n.at - heard()[0]!.at).toBeCloseTo(i / 2, 6))
  })
})

describe('seek', () => {
  it('jumps forward while playing without sounding what was skipped', () => {
    load()
    player.play()
    run(0.7)
    const count = heard().length
    const at = synth.time
    player.seek(5)
    run(10)
    expect(heardPitches().slice(count)).toEqual(PITCHES.slice(10))
    expect(Math.abs(timeOf(10) - at)).toBeLessThanOrEqual(LEAD)
  })

  it('jumps back while playing and plays that part again', () => {
    load()
    player.play()
    run(4.2)
    const count = heard().length
    player.seek(1)
    run(10)
    expect(heardPitches().slice(count)).toEqual(PITCHES.slice(2))
  })

  it.each(['stopped', 'paused'] as const)('works while %s, silently until play', (state) => {
    load()
    if (state === 'paused') {
      player.play()
      run(0.3)
      player.pause()
    }
    const count = heard().length
    player.seek(3)
    expect(player.currentBeat()).toBe(3)
    expect(player.status).toBe(state)
    run(2)
    expect(heard().length).toBe(count)
    player.play()
    run(10)
    expect(heardPitches().slice(count)).toEqual(PITCHES.slice(6))
  })
})

describe('editing holes while playing', () => {
  const extra = hole('new', 14, 2.25) // line 14 is also h14, at beat 7

  it.each([0.1, 1.5, 2.1, 2.2])('a hole added ahead after %f s sounds once, on time', (moment) => {
    load()
    const origin = synth.time
    player.play()
    run(moment)
    player.setHoles([...SCALE.slice(0, 14), extra], BOX)
    run(10)
    const high = heard().filter((n) => n.pitch === BOX.pitches[14])
    expect(high).toHaveLength(1)
    expect(Math.abs(high[0]!.at - origin - 2.25)).toBeLessThanOrEqual(LEAD)
    expect(heard()).toHaveLength(15)
  })

  it('a hole added behind the playhead stays silent', () => {
    load()
    player.play()
    run(3)
    player.setHoles([...SCALE, hole('late', 14, 0.25)], BOX)
    run(10)
    expect(heardPitches()).toEqual(PITCHES)
  })

  // Beat 4 sounds near 4 s: remove it well before, and after it may be scheduled.
  it.each([1, 3.9, 3.95, 3.98])('a hole deleted after %f s is not heard', (moment) => {
    load()
    player.play()
    run(moment)
    player.setHoles(
      SCALE.filter((h) => h.id !== 'h8'),
      BOX
    )
    run(10)
    expect(heardPitches()).toEqual(PITCHES.filter((p) => p !== BOX.pitches[8]))
  })

  it.each([1, 3.97])('a hole moved to another line after %f s sounds at its new pitch', (moment) => {
    const six = SCALE.filter((h) => h.line !== 14)
    load(six)
    player.play()
    run(moment)
    player.setHoles(
      six.map((h) => (h.id === 'h8' ? { ...h, line: 14 } : h)),
      BOX
    )
    run(10)
    expect(heardPitches()).toEqual(six.map((h) => BOX.pitches[h.id === 'h8' ? 14 : h.line]))
  })

  it('follows edits made while paused', () => {
    load()
    player.play()
    run(1.2)
    player.pause()
    player.setHoles(SCALE.slice(0, 6), BOX)
    player.play()
    run(10)
    expect(heardPitches()).toEqual(PITCHES.slice(0, 6))
  })

  it('does not keep a reference that later changes alter', () => {
    const list = [...SCALE]
    load(list)
    player.play()
    run(1)
    list.length = 0
    run(10)
    expect(heardPitches()).toEqual(PITCHES)
  })
})

describe('finishing', () => {
  it('fires once after the last note has rung out, then is stopped at 0', () => {
    load()
    player.play()
    run(30)
    const last = timeOf(14)
    expect(finished).toHaveLength(1)
    expect(finished[0]!).toBeGreaterThanOrEqual(last + RING_SECONDS - 2 * STEP)
    expect(finished[0]!).toBeLessThanOrEqual(last + RING_SECONDS + 0.5)
    expect(player.status).toBe('stopped')
    expect(player.currentBeat()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('can play again, firing once more', () => {
    load()
    player.play()
    run(15)
    synth.notes = []
    player.play()
    run(15)
    expect(heardPitches()).toEqual(PITCHES)
    expect(finished).toHaveLength(2)
  })

  it('finishes once after a pause during the ring-out, repeating no note', () => {
    load()
    player.play()
    run(7.8)
    player.pause()
    run(10)
    expect(finished).toEqual([])
    player.play()
    run(10)
    expect(heardPitches()).toEqual(PITCHES)
    expect(finished).toHaveLength(1)
  })

  it('stops calling a listener that unsubscribed', () => {
    let calls = 0
    const off = player.onFinished(() => calls++)
    off()
    load()
    player.play()
    run(30)
    expect(calls).toBe(0)
    expect(finished).toHaveLength(1)
  })

  it.each(['never set', 'set empty'])('ends cleanly with an empty song (%s)', (state) => {
    if (state === 'set empty') player.setHoles([], BOX)
    player.play()
    run(10)
    expect(player.status).toBe('stopped')
    expect(player.currentBeat()).toBe(0)
    expect(synth.notes).toEqual([])
    expect(finished.length).toBeLessThanOrEqual(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ends cleanly after seeking past the end', () => {
    load()
    player.seek(1000)
    player.play()
    run(10)
    expect(player.status).toBe('stopped')
    expect(synth.notes).toEqual([])
  })
})

describe('the clock jumping, as after the computer slept', () => {
  const long = Array.from({ length: 600 }, (_, i) => hole(`h${i}`, i % 15, i / 4))

  it.each([5, 60])('does not burst late notes after a %i s jump', (jump) => {
    load(long)
    player.play()
    run(2)
    const before = synth.notes.length
    synth.time += jump
    run(1)
    // Only notes that have sounded: the player also queues some ahead of the clock.
    const after = synth.notes.slice(before).filter((n) => n.at <= synth.time)
    // A quarter-second spacing allows about five notes in one second.
    expect(after.length).toBeGreaterThanOrEqual(3)
    expect(after.length).toBeLessThanOrEqual(6)
    const times = after.map((n) => n.at).sort((a, b) => a - b)
    for (let i = 2; i < times.length; i++) expect(times[i]! - times[i - 2]!).toBeGreaterThan(0.1)
  })

  it('finishes quietly when the jump passes the end of the song', () => {
    load(long) // 150 seconds
    player.play()
    run(2)
    const before = synth.notes.length
    synth.time += 3600
    run(5)
    expect(synth.notes.length).toBe(before)
    expect(player.status).toBe('stopped')
    expect(finished).toHaveLength(1)
  })
})
