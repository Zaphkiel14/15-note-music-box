// Rule 4: checkGaps. The default profile is 8 mm per beat with an 8 mm minimum.
import { describe, expect, it } from 'vitest'
import { checkGaps } from '../../src/core/checks'
import type { BoxProfile, Hole } from '../../src/core/types'
import { hole, profile, rng } from './helpers'

const BOX = profile()
const pair = (gapMm: number, line = 0): Hole[] => [hole('a', line, 0), hole('b', line, gapMm / 8)]

/** Applying the suggestion clears everything, and a slightly smaller spacing would not. */
function expectGoodSuggestion(holes: Hole[], box: BoxProfile): void {
  const suggested = checkGaps(holes, box).suggestedMmPerBeat
  expect(suggested).not.toBeNull()
  expect(checkGaps(holes, { ...box, mmPerBeat: suggested! }).warnings).toEqual([])
  expect(checkGaps(holes, { ...box, mmPerBeat: suggested! * 0.999 }).warnings.length).toBeGreaterThan(0)
}

describe('checkGaps: the threshold', () => {
  it.each([7.99, 8 - 2e-6, 4, 0.5])('warns at %f mm', (gap) => {
    const report = checkGaps(pair(gap), BOX)
    expect(report.warnings).toHaveLength(1)
    expect(report.warnings[0]).toMatchObject({ line: 0, holeIds: ['a', 'b'] })
    expect(report.warnings[0]!.gapMm).toBeCloseTo(gap, 6)
  })

  it.each([8, 8 - 5e-7, 8.01, 80])('does not warn at %f mm', (gap) => {
    expect(checkGaps(pair(gap), BOX)).toEqual({ warnings: [], suggestedMmPerBeat: null })
  })

  it('follows the profile spacing and minimum', () => {
    const holes = [hole('a', 3, 0), hole('b', 3, 1)]
    expect(checkGaps(holes, profile({ mmPerBeat: 4 })).warnings[0]!.gapMm).toBeCloseTo(4, 9)
    expect(checkGaps(holes, profile({ minRepeatGapMm: 9 })).warnings).toHaveLength(1)
    expect(checkGaps(holes, profile({ mmPerBeat: 4, minRepeatGapMm: 4 })).warnings).toEqual([])
  })

  it('is not affected by the printer correction', () => {
    expect(checkGaps(pair(8), profile({ printScaleX: 0.9 })).warnings).toEqual([])
  })
})

describe('checkGaps: which holes are compared', () => {
  it('ignores holes on different lines, including chords', () => {
    const holes = [hole('a', 0, 0), hole('b', 1, 0), hole('c', 2, 0.1)]
    expect(checkGaps(holes, BOX).warnings).toEqual([])
  })

  it('compares neighbours only, with the earlier hole first, whatever the input order', () => {
    const holes = [hole('c', 5, 0.5), hole('x', 6, 0.3), hole('a', 5, 0), hole('b', 5, 0.25)]
    const report = checkGaps(holes, BOX)
    expect(report.warnings.map((w) => w.holeIds).sort()).toEqual([
      ['a', 'b'],
      ['b', 'c']
    ])
    expect(report.warnings.every((w) => w.line === 5)).toBe(true)
  })

  it('warns on every neighbouring pair of a rapid repeat', () => {
    const holes = Array.from({ length: 100 }, (_, i) => hole(`h${i}`, 14, i / 4))
    expect(checkGaps(holes, BOX).warnings).toHaveLength(99)
  })

  it('does not modify its input', () => {
    const holes = [hole('b', 0, 1), hole('a', 0, 0)]
    const before = structuredClone(holes)
    checkGaps(holes, BOX)
    expect(holes).toEqual(before)
  })

  it.each([[[] as Hole[]], [[hole('a', 0, 0)]]])('reports nothing for %j', (holes) => {
    expect(checkGaps(holes, BOX)).toEqual({ warnings: [], suggestedMmPerBeat: null })
  })
})

describe('checkGaps: suggested spacing', () => {
  it('clears the closest pair', () => {
    const holes = [hole('a', 0, 0), hole('b', 0, 0.5), hole('c', 1, 3), hole('d', 1, 3.25)]
    expect(checkGaps(holes, BOX).suggestedMmPerBeat).toBeCloseTo(32, 4)
    expectGoodSuggestion(holes, BOX)
  })

  it('is null when two holes share a spot, even if other pairs could be fixed', () => {
    const holes = [hole('a', 0, 1), hole('b', 0, 1), hole('c', 1, 0), hole('d', 1, 0.5)]
    const report = checkGaps(holes, BOX)
    expect(report.warnings).toHaveLength(2)
    expect(report.suggestedMmPerBeat).toBeNull()
  })

  it.each(Array.from({ length: 100 }, (_, i) => i + 1))('clears all warnings for random holes, seed %i', (seed) => {
    const random = rng(seed)
    const box = profile({ mmPerBeat: 1 + random() * 15, minRepeatGapMm: 3 + random() * 9 })
    // Distinct beats on a line, with awkward fractions.
    const holes: Hole[] = []
    for (let line = 0; line < 4; line++) {
      let beat = random() * 50
      for (let i = 0; i < 8; i++) {
        beat += (1 + Math.floor(random() * 6)) / (3 + Math.floor(random() * 11))
        holes.push(hole(`${line}-${i}`, line, beat))
      }
    }
    if (checkGaps(holes, box).warnings.length > 0) expectGoodSuggestion(holes, box)
    else expect(checkGaps(holes, box).suggestedMmPerBeat).toBeNull()
  })
})
