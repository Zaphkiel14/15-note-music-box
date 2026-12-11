// Fixtures and page helpers for the end-to-end tests. Songs are real MIDI files.
import { expect, type Locator, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_BOX_PROFILE } from '../../src/core/boxProfile'
import { computeLayout } from '../../src/core/layout'
import type { BoxProfile, Hole } from '../../src/core/types'
import { note, smf, tempo, type MidiEvent } from '../unit/helpers'
import { bounds, readPdf } from '../unit/pdfRead'
import { answerOpenDialog, answerSaveDialog, type RunningApp } from './launch'

export const folder = (): string => mkdtempSync(join(tmpdir(), 'music-box-files-'))

export function file(name: string, data: Uint8Array | string): string {
  const path = join(folder(), name)
  writeFileSync(path, data)
  return path
}

const PPQ = 480
export const title = (text: string): MidiEvent => {
  const bytes = [...new TextEncoder().encode(text)]
  return { tick: 0, bytes: [0xff, 0x03, bytes.length, ...bytes] }
}
export const at = (beat: number, pitch: number, channel = 0): MidiEvent[] => note(beat * PPQ, pitch, channel, 120)

/**
 * 11 notes in the pitched parts: 9 holes, of which 1 moved an octave (G3), with
 * 1 note left out (C sharp) and 1 doubled note combined (G4 at the fifth beat).
 */
export const songFile = (name = 'tune.mid'): string =>
  file(
    name,
    smf(
      [
        [title('Test Tune'), tempo(0, 90)],
        [title('Melody'), ...[60, 62, 64, 65, 67, 61, 69, 55, 83].flatMap((p, i) => at(i, p))],
        [title('Harmony'), ...at(0, 72, 1), ...at(4, 67, 1)],
        [title('Drums'), ...at(0, 36, 9)]
      ],
      PPQ
    )
  )

export const longFile = (notes = 400): string =>
  file(
    'long.mid',
    smf([[title('Long one'), ...Array.from({ length: notes }, (_, i) => at(i, [60, 64, 67, 72][i % 4]!)).flat()]], PPQ)
  )

const NAMES = DEFAULT_BOX_PROFILE.pitches.map(
  (p) => `${['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][p % 12]}${Math.floor(p / 12) - 1}`
)

export const marks = (page: Page): Locator => page.locator('g.mark')
export const markLabels = (page: Page): Promise<string[]> =>
  marks(page).evaluateAll((all) => all.map((m) => m.getAttribute('aria-label')!))
export const mark = (page: Page, start: string): Locator => page.locator(`g.mark[aria-label^="${start},"]`)

/** The holes the preview shows (left-out notes excluded), as "line@beat". */
export async function previewHoles(page: Page): Promise<{ line: number; beat: number }[]> {
  return (await markLabels(page))
    .filter((label) => !label.includes('left out'))
    .map((label) => {
      const [, name, beat] = /^([^,]+), beat ([\d.]+),/.exec(label)!
      return { line: NAMES.indexOf(name!), beat: Number(beat) - 1 }
    })
    .sort((a, b) => a.beat - b.beat || a.line - b.line)
}

/** The exported file has exactly these holes, each where the layout puts it. */
export function expectPdfHoles(
  path: string,
  holes: { line: number; beat: number }[],
  profile: BoxProfile = DEFAULT_BOX_PROFILE
): void {
  const layout = computeLayout(
    holes.map((h, i): Hole => ({ id: `e${i}`, ...h, origin: 'user', originalPitch: null })),
    profile
  )
  const data = readFileSync(path)
  expect(data.subarray(0, 5).toString()).toBe('%PDF-')
  const strip = readPdf(data).pages.slice(-layout.pages.length)
  layout.pages.forEach((page, i) => {
    const drawn = strip[i]!.paths.flatMap((p) => p.subpaths.filter((s) => s.curves > 0)).map((s) => bounds(s.points))
    const left = drawn.map((b) => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }))
    for (const section of page.sections) {
      for (const h of section.holes) {
        const found = left.findIndex((c) => Math.abs(c.x - h.xMm) < 0.1 && Math.abs(c.y - h.yMm) < 0.1)
        expect(found, `hole on line ${h.line} at ${h.xMm.toFixed(1)} mm in the PDF`).toBeGreaterThanOrEqual(0)
        left.splice(found, 1)
      }
    }
    // A hole on a join is also drawn at the neighbouring section's cut edge.
    const edges = page.sections.flatMap((s) => [s.xMm, s.xMm + s.endMm - s.startMm].map((x) => ({ x, lines: s.lineYsMm })))
    const strays = left.filter(
      (c) =>
        !edges.some(
          (e) => Math.abs(c.x - e.x) < profile.holeDiameterMm / 2 && e.lines.some((y) => Math.abs(c.y - y) < 0.1)
        )
    )
    expect(strays, 'circles in the PDF with no hole on screen').toEqual([])
  })
}

const OPEN_MIDI = /^(Open a MIDI file|Open MIDI|Choose another file)$/

/**
 * Wait until a chosen file is on screen or refused. The old song stays on screen
 * while the new one loads, and whatever is done to it then is thrown away. The
 * open buttons are disabled for that time. With a question showing, nothing is
 * loading yet, so this returns at once.
 */
export async function loaded(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: OPEN_MIDI })).toBeEnabled()
  // A new strip is drawn once at a default size and then fitted to the window.
  // Positions read before that are stale.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))))
  )
}

export async function openMidi(running: RunningApp, path: string): Promise<void> {
  await answerOpenDialog(running.app, path)
  await running.page.getByRole('button', { name: OPEN_MIDI }).click()
  await loaded(running.page)
}

export async function openProject(running: RunningApp, path: string): Promise<void> {
  await answerOpenDialog(running.app, path)
  await running.page.getByRole('button', { name: /^(Open a saved project|Open project)$/ }).click()
  await loaded(running.page)
}

export async function discardAndOpen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Discard and open' }).click()
  await loaded(page)
}

export async function saveAs(running: RunningApp, path = join(folder(), 'work.musicbox.json')): Promise<string> {
  await answerSaveDialog(running.app, path)
  await running.page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(running.page.getByText('Project saved')).toBeVisible()
  return path
}

export async function exportPdf(running: RunningApp): Promise<string> {
  const path = join(folder(), 'strip.pdf')
  await answerSaveDialog(running.app, path)
  await running.page.getByRole('button', { name: 'Export PDF' }).click()
  await expect(running.page.getByText('PDF saved')).toBeVisible()
  return path
}

export const unsaved = (page: Page): Locator => page.getByText('● Not saved')

/** Screen position of a spot on the strip, found from the preview's own scale. */
export async function spot(page: Page, line: number, beat: number): Promise<{ x: number; y: number }> {
  const profile = DEFAULT_BOX_PROFILE
  const { leadInMm } = computeLayout([], profile)
  return page.locator('svg.strip').evaluate(
    (svg, [xMm, yMm]) => {
      const matrix = (svg as SVGSVGElement).getScreenCTM()!
      return { x: matrix.a * xMm! + matrix.e, y: matrix.d * yMm! + matrix.f }
    },
    [
      leadInMm + beat * profile.mmPerBeat,
      // lowNoteEdge is "bottom": line 0 is the lowest on screen.
      profile.edgeMarginMm + (14 - line) * (profile.lineSpanMm / 14)
    ]
  )
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}
