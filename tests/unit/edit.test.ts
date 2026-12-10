// Hole editing: src/core/edit.ts.
import { describe, expect, it } from 'vitest'
import {
  addHole,
  createHistory,
  deleteHole,
  moveHole,
  placeGhost,
  redo,
  undo,
  type EditHistory,
  type EditResult,
  type EditState
} from '../../src/core/edit'
import { DEFAULT_BOX_PROFILE } from '../../src/core/boxProfile'
import { computeLayout } from '../../src/core/layout'
import { parseProject, serializeProject } from '../../src/core/project'
import type { GhostNote, Hole, ProjectFile } from '../../src/core/types'
import { profile, rng } from './helpers'

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

// Frozen, so any mutation of an input throws.
const BOX = freeze(profile({ pitches: [...DEFAULT_BOX_PROFILE.pitches] }))

const kept = (id: string, line: number, beat: number): Hole => ({
  id,
  line,
  beat,
  origin: 'kept',
  originalPitch: DEFAULT_BOX_PROFILE.pitches[line]!
})
const ghost = (id: string, beat: number, nearestLine: number): GhostNote => ({
  id,
  beat,
  originalPitch: 61,
  transposedPitch: 61,
  nearestLine,
  reason: 'no-line'
})

const start = (): EditHistory =>
  createHistory(
    freeze({
      holes: [kept('a', 0, 0), kept('b', 4, 0), kept('c', 2, 3)],
      ghosts: [ghost('g1', 1, 0), ghost('g2', 3, 2)]
    })
  )

/** Unwrap a successful edit, freezing it so later edits cannot mutate it. */
function ok(result: EditResult): EditHistory {
  if (!result.ok) throw new Error(`edit refused: ${result.error} ${result.message}`)
  return freeze(result.history)
}
const added = (result: EditResult): string => (result.ok ? result.holeId : '')

function expectRefused(result: EditResult, history: EditHistory, error: string): void {
  expect(result.ok).toBe(false)
  if (result.ok) return
  expect(result.error).toBe(error)
  expect(result.history).toBe(history)
  expect(result.message.length).toBeGreaterThan(0)
}

function expectSound(state: EditState): void {
  for (let i = 1; i < state.holes.length; i++) {
    const a = state.holes[i - 1]!
    const b = state.holes[i]!
    expect(a.beat < b.beat || (a.beat === b.beat && a.line < b.line), 'sorted').toBe(true)
  }
  expect(new Set(state.holes.map((h) => h.id)).size, 'unique ids').toBe(state.holes.length)
  state.holes.forEach((h, i) =>
    state.holes.slice(i + 1).forEach((other) => {
      expect(h.line === other.line && Math.abs(h.beat - other.beat) <= 1e-6, 'two holes on a spot').toBe(false)
    })
  )
}

const ids = (history: EditHistory) => history.present.holes.map((h) => h.id)
const find = (history: EditHistory, id: string) => history.present.holes.find((h) => h.id === id)

describe('createHistory, undo and redo', () => {
  it('starts with nothing to undo or redo, and returns the same object', () => {
    const history = start()
    expect(history.past).toEqual([])
    expect(history.future).toEqual([])
    expect(undo(history)).toBe(history)
    expect(redo(history)).toBe(history)
  })

  it('undoes and redoes one edit', () => {
    const before = start()
    const after = ok(addHole(before, BOX, { line: 7, beat: 2 }))
    expect(undo(after).present).toEqual(before.present)
    expect(redo(freeze(undo(after))).present).toEqual(after.present)
  })

  it('discards redo when editing after undo', () => {
    const undone = freeze(undo(ok(addHole(start(), BOX, { line: 7, beat: 2 }))))
    expect(undone.future.length).toBe(1)
    const edited = ok(addHole(undone, BOX, { line: 8, beat: 2 }))
    expect(edited.future).toEqual([])
    expect(redo(edited)).toBe(edited)
  })

  it('keeps redo and history when an edit is refused', () => {
    const undone = freeze(undo(ok(addHole(start(), BOX, { line: 7, beat: 2 }))))
    expectRefused(addHole(undone, BOX, { line: 0, beat: 0 }), undone, 'occupied')
  })
})

describe('addHole', () => {
  it('adds a user hole in beat then line order', () => {
    const result = addHole(start(), BOX, { line: 2, beat: 0 })
    const history = ok(result)
    expect(find(history, added(result))).toEqual({
      id: added(result),
      line: 2,
      beat: 0,
      origin: 'user',
      originalPitch: null
    })
    expect(history.present.holes.map((h) => [h.beat, h.line])).toEqual([
      [0, 0],
      [0, 2],
      [0, 4],
      [3, 2]
    ])
    expectSound(history.present)
  })

  it.each([0, 5e-7, -0, 1e-6])('refuses a spot occupied within tolerance (beat %f)', (beat) => {
    const history = start()
    expectRefused(addHole(history, BOX, { line: 0, beat }), history, 'occupied')
  })

  it('allows 2e-6 beats away', () => {
    expect(addHole(start(), BOX, { line: 0, beat: 2e-6 }).ok).toBe(true)
  })

  it.each([-1, -0.001, NaN, Infinity, -Infinity, 12_501, 1e9, 1e308])('refuses beat %f', (beat) => {
    const history = start()
    expectRefused(addHole(history, BOX, { line: 7, beat }), history, 'bad-beat')
  })

  it.each([-1, 15, 1.5, NaN])('refuses line %f', (line) => {
    const history = start()
    expectRefused(addHole(history, BOX, { line, beat: 5 }), history, 'no-such-line')
  })

  it.each([2, 8, 30])('limits the beat exactly where the layout does, at %f mm per beat', (mmPerBeat) => {
    const box = profile({ mmPerBeat })
    const empty = createHistory({ holes: [], ghosts: [] })
    let [low, high] = [0, 200_000 / mmPerBeat]
    for (let i = 0; i < 60; i++) {
      const middle = (low + high) / 2
      if (addHole(empty, box, { line: 0, beat: middle }).ok) low = middle
      else high = middle
    }
    const layout = computeLayout(ok(addHole(empty, box, { line: 0, beat: low })).present.holes, box)
    expect(layout.totalLengthMm).toBeLessThanOrEqual(100_000 + 1e-6)
    expect(layout.totalLengthMm).toBeGreaterThan(99_999)
    expect(() => computeLayout([kept('x', 0, high + 0.001)], box)).toThrow()
  })
})

describe('moveHole', () => {
  it('keeps id, origin and original pitch', () => {
    const history = ok(moveHole(start(), BOX, 'a', { line: 9, beat: 10 }))
    expect(find(history, 'a')).toEqual({ ...kept('a', 0, 0), line: 9, beat: 10 })
    expect(history.present.holes).toHaveLength(3)
    expectSound(history.present)
  })

  it('adds no undo step for a move to the same spot', () => {
    const history = ok(addHole(start(), BOX, { line: 7, beat: 2 }))
    const result = moveHole(history, BOX, 'a', { line: 0, beat: 0 })
    expect(result.ok).toBe(true)
    expect(result.history.past).toHaveLength(history.past.length)
    expect(result.history.present).toEqual(history.present)
  })

  it.each([5e-7, 1e-6])('allows a move within its own tolerance (%f)', (beat) => {
    expect(moveHole(start(), BOX, 'a', { line: 0, beat }).ok).toBe(true)
  })

  it('refuses a move onto another hole', () => {
    const history = start()
    expectRefused(moveHole(history, BOX, 'a', { line: 4, beat: 5e-7 }), history, 'occupied')
  })

  it.each([-1, NaN, Infinity, 1e9])('refuses beat %f', (beat) => {
    const history = start()
    expectRefused(moveHole(history, BOX, 'a', { line: 0, beat }), history, 'bad-beat')
  })

  it.each([-1, 15, 0.5])('refuses line %f', (line) => {
    const history = start()
    expectRefused(moveHole(history, BOX, 'a', { line, beat: 1 }), history, 'no-such-line')
  })

  it.each(['nope', '', 'g1'])('refuses unknown hole %j', (id) => {
    const history = start()
    expectRefused(moveHole(history, BOX, id, { line: 1, beat: 1 }), history, 'no-such-hole')
  })
})

describe('deleteHole', () => {
  it('removes the hole and undo brings it back unchanged', () => {
    const before = start()
    const after = ok(deleteHole(before, 'b'))
    expect(ids(after)).toEqual(['a', 'c'])
    expect(undo(after).present).toEqual(before.present)
  })

  it('refuses an unknown id, including a second delete', () => {
    const history = ok(deleteHole(start(), 'b'))
    expectRefused(deleteHole(history, 'b'), history, 'no-such-hole')
  })
})

describe('placeGhost', () => {
  it('puts a user hole on the nearest line at the ghost beat and removes the ghost', () => {
    const before = start()
    const result = placeGhost(before, BOX, 'g1')
    const after = ok(result)
    expect(find(after, added(result))).toEqual({
      id: added(result),
      line: 0,
      beat: 1,
      origin: 'user',
      originalPitch: null
    })
    expect(after.present.ghosts.map((g) => g.id)).toEqual(['g2'])
    expect(undo(after).present).toEqual(before.present)
    expectSound(after.present)
  })

  it.each([
    [{ line: 1 }, 1, 1],
    [{ beat: 7 }, 0, 7],
    [{ line: 14, beat: 0 }, 14, 0]
  ])('honours %j', (spot, line, beat) => {
    const result = placeGhost(start(), BOX, 'g1', spot)
    expect(find(ok(result), added(result))).toMatchObject({ line, beat })
  })

  it('keeps the ghost when the spot is occupied', () => {
    const history = start()
    expectRefused(placeGhost(history, BOX, 'g2', { line: 2 }), history, 'occupied')
  })

  it.each([
    [{ beat: -1 }, 'bad-beat'],
    [{ beat: 1e9 }, 'bad-beat'],
    [{ line: 15 }, 'no-such-line']
  ])('refuses %j', (spot, error) => {
    const history = start()
    expectRefused(placeGhost(history, BOX, 'g1', spot), history, error)
  })

  it('refuses an unknown ghost, including one already placed', () => {
    const history = ok(placeGhost(start(), BOX, 'g1'))
    expectRefused(placeGhost(history, BOX, 'g1'), history, 'no-such-ghost')
  })
})

describe('new hole ids', () => {
  const empty = () => createHistory({ holes: [], ghosts: [] })

  it('never collide with ids already present, whatever they are', () => {
    // Learn which ids the editor hands out, then load a song that already uses some.
    let history = empty()
    const issued: string[] = []
    for (let i = 0; i < 6; i++) {
      const result = addHole(history, BOX, { line: 0, beat: i })
      issued.push(added(result))
      history = ok(result)
    }
    for (const taken of [[0], [1], [0, 2], [1, 3, 5], [5]]) {
      let loaded = createHistory({ holes: taken.map((i) => kept(issued[i]!, 1, i)), ghosts: [] })
      for (let i = 0; i < 8; i++) loaded = ok(addHole(loaded, BOX, { line: 2, beat: i }))
      expectSound(loaded.present)
    }
  })

  it('stay unique through delete, undo and ghost placement', () => {
    let history = start()
    for (let i = 0; i < 5; i++) history = ok(addHole(history, BOX, { line: 6, beat: i }))
    history = ok(deleteHole(history, ids(history)[2]!))
    history = ok(placeGhost(history, BOX, 'g1'))
    history = freeze(undo(freeze(undo(history))))
    history = ok(addHole(history, BOX, { line: 8, beat: 1 }))
    history = ok(placeGhost(history, BOX, 'g1'))
    history = ok(addHole(history, BOX, { line: 9, beat: 1 }))
    expectSound(history.present)
  })
})

describe('random edit sessions', () => {
  it.each(Array.from({ length: 60 }, (_, i) => i + 1))('seed %i', (seed) => {
    const random = rng(seed)
    const pick = <T>(list: T[]): T | undefined => list[Math.floor(random() * list.length)]
    const spot = () => ({ line: Math.floor(random() * 17) - 1, beat: Math.floor(random() * 12) / 2 - 0.5 })
    const initial = start()
    let history = initial
    for (let i = 0; i < 60; i++) {
      const roll = random()
      const holeId = pick(ids(history)) ?? 'none'
      const ghostId = pick(history.present.ghosts.map((g) => g.id)) ?? 'none'
      if (roll < 0.1) history = freeze(undo(history))
      else if (roll < 0.15) history = freeze(redo(history))
      else {
        const result =
          roll < 0.45
            ? addHole(history, BOX, spot())
            : roll < 0.7
              ? moveHole(history, BOX, holeId, spot())
              : roll < 0.85
                ? deleteHole(history, holeId)
                : placeGhost(history, BOX, ghostId, spot())
        if (result.ok) history = freeze(result.history)
        else expect(result.history).toBe(history)
      }
      expectSound(history.present)
    }
    const final = history.present
    let steps = 0
    while (history.past.length > 0) {
      history = freeze(undo(history))
      steps++
    }
    expect(history.present).toEqual(initial.present)
    for (let i = 0; i < steps; i++) history = freeze(redo(history))
    expect(history.present).toEqual(final)
  })
})

describe('edited holes survive saving and reopening', () => {
  it('round-trips exactly, and new ids after reopening are still unique', () => {
    let history = start()
    history = ok(addHole(history, BOX, { line: 7, beat: 1 / 3 }))
    history = ok(addHole(history, BOX, { line: 8, beat: 100.125 }))
    history = ok(moveHole(history, BOX, 'a', { line: 12, beat: 2 }))
    history = ok(placeGhost(history, BOX, 'g2', { line: 3 }))
    history = ok(deleteHole(history, 'b'))
    const project: ProjectFile = {
      version: 1,
      song: { name: 'edited', tracks: [], tempoBpm: 120, hasTempoChanges: false },
      trackIndexes: [],
      profile: { ...DEFAULT_BOX_PROFILE, pitches: [...DEFAULT_BOX_PROFILE.pitches] },
      tempoBpm: 120,
      fit: {
        transposition: 0,
        ...history.present,
        counts: { kept: 3, shifted: 0, dropped: 2, merged: 0 }
      }
    }
    const reopened = parseProject(serializeProject(project))
    expect(reopened.fit.holes).toStrictEqual(history.present.holes)
    expect(reopened.fit.ghosts).toStrictEqual(history.present.ghosts)

    let again = createHistory(reopened.fit)
    for (let i = 0; i < 6; i++) again = ok(addHole(again, BOX, { line: 3, beat: 20 + i }))
    expectSound(again.present)
  })
})
