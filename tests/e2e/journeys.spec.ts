// The main journeys through the built app. Native dialogs are answered by stubs.
import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_BOX_PROFILE } from '../../src/core/boxProfile'
import { answerOpenDialog, answerSaveDialog, launchApp, type RunningApp } from './launch'
import {
  discardAndOpen,
  drag,
  expectPdfHoles,
  exportPdf,
  file,
  folder,
  longFile,
  mark,
  markLabels,
  marks,
  openMidi,
  openProject,
  previewHoles,
  saveAs,
  songFile,
  spot,
  unsaved
} from './support'

let running: RunningApp

test.beforeEach(async () => {
  running = await launchApp()
})
test.afterEach(async () => {
  expect(running.errors).toEqual([])
  await running.close()
})

const counts = () => running.page.locator('dl.counts dt').allInnerTexts()
const button = (name: string) => running.page.getByRole('button', { name, exact: true })
const storedProfile = () =>
  running.page.evaluate(() => JSON.parse(localStorage.getItem('music-box-profile') ?? 'null'))

async function setSetting(label: string, value: string): Promise<void> {
  await button('Box settings').click()
  await running.page.getByLabel(label).fill(value)
  await button('Done').click()
}

test('1. open a MIDI file, check the fit, export a PDF', async () => {
  const { page } = running
  await openMidi(running, songFile())

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test Tune')
  expect(await counts()).toEqual(['8', '1', '1', '1'])
  await expect(page.getByLabel(/Drums/)).not.toBeChecked()
  await expect(page.getByLabel(/Melody/)).toBeChecked()
  await expect(marks(page)).toHaveCount(10) // 9 holes and 1 left-out note
  expect((await markLabels(page)).filter((l) => l.includes('left out'))).toEqual([
    expect.stringContaining('C♯4, beat 6')
  ])
  expect((await previewHoles(page)).map((h) => `${h.line}@${h.beat}`)).toEqual(
    ['0@0', '7@0', '1@1', '2@2', '3@3', '4@4', '5@6', '4@7', '13@8']
  )
  await expect(unsaved(page)).toBeHidden()

  expectPdfHoles(await exportPdf(running), await previewHoles(page))
})

test('1b. a long song exports every hole across several pages', async () => {
  await openMidi(running, longFile())
  await expect(marks(running.page)).toHaveCount(400)
  expectPdfHoles(await exportPdf(running), await previewHoles(running.page))
})

test('2. add, drag, delete, undo and redo by mouse and keyboard; place a left-out note', async () => {
  const { page } = running
  await openMidi(running, songFile())
  await expect(marks(page)).toHaveCount(10)
  const original = await markLabels(page)

  // Add by mouse.
  await button('+ Add holes').click()
  const added = await spot(page, 10, 2)
  await page.mouse.click(added.x, added.y)
  await expect(mark(page, 'F5, beat 3')).toHaveCount(1)
  await button('+ Add holes').click()

  // Drag it two beats later and one line down.
  await drag(page, await spot(page, 10, 2), await spot(page, 9, 4))
  await expect(mark(page, 'E5, beat 5')).toHaveCount(1)
  await expect(mark(page, 'F5, beat 3')).toHaveCount(0)

  // Dragging off the strip changes nothing.
  const before = await markLabels(page)
  const home = await spot(page, 9, 4)
  await drag(page, home, { x: home.x, y: 5 })
  expect(await markLabels(page)).toEqual(before)

  // Move and delete by keyboard.
  await mark(page, 'E5, beat 5').focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(mark(page, 'E5, beat 5.25')).toHaveCount(1)
  await page.keyboard.press('Delete')
  await expect(mark(page, 'E5, beat 5.25')).toHaveCount(0)

  await page.keyboard.press('Control+z')
  await expect(mark(page, 'E5, beat 5.25')).toHaveCount(1)
  await page.keyboard.press('Control+y')
  await expect(mark(page, 'E5, beat 5.25')).toHaveCount(0)
  await button('Undo').click()
  await expect(mark(page, 'E5, beat 5.25')).toHaveCount(1)

  // Place the left-out note from the keyboard.
  await mark(page, 'C♯4, beat 6').focus()
  await page.keyboard.press('Enter')
  await expect(mark(page, 'C4, beat 6')).toHaveCount(1)
  expect((await markLabels(page)).some((l) => l.includes('left out'))).toBe(false)

  expectPdfHoles(await exportPdf(running), await previewHoles(page))

  // Undo everything: exactly the first fit again, and nothing left unsaved.
  while (await button('Undo').isEnabled()) await button('Undo').click()
  expect(await markLabels(page)).toEqual(original)
  await expect(unsaved(page)).toBeHidden()
})

test('3. save and reopen; project settings stay with the project', async () => {
  const { page } = running
  await setSettingBeforeSong()
  await openMidi(running, songFile())
  await page.getByLabel(/Harmony/).uncheck()
  await page.locator('input[type=range]').fill('133')
  await mark(page, 'C4, beat 1').focus()
  await page.keyboard.press('Delete')
  const holes = await markLabels(page)
  const path = await saveAs(running)
  await expect(unsaved(page)).toBeHidden()
  expect(JSON.parse(readFileSync(path, 'utf8')).profile.mmPerBeat).toBe(12)

  // The user's own settings move on; the project keeps its own.
  await setSetting('Distance between beats', '9')
  await expect(unsaved(page)).toBeVisible()
  await openMidi(running, songFile())
  await discardAndOpen(page)
  await expect(marks(page)).toHaveCount(10)
  await openProject(running, path)

  await expect(page.getByLabel(/Harmony/)).not.toBeChecked()
  await expect(page.locator('input[type=range]')).toHaveValue('133')
  expect(await markLabels(page)).toEqual(holes)
  await button('Box settings').click()
  await expect(page.getByLabel('Distance between beats')).toHaveValue('12')
  await expect(page.getByText('These settings belong to the open project')).toBeVisible()
  await button('Done').click()
  expect((await storedProfile()).mmPerBeat).toBe(9)

  // A new song uses the user's own settings again.
  await openMidi(running, songFile())
  await button('Box settings').click()
  await expect(page.getByLabel('Distance between beats')).toHaveValue('9')
  await button('Done').click()

  // "Use these for new songs too" is the one way to copy them over.
  await openProject(running, path)
  await button('Box settings').click()
  await button('Use these for new songs too').click()
  await expect(button('Now used for new songs too.')).toBeDisabled()
  await button('Done').click()
  expect((await storedProfile()).mmPerBeat).toBe(12)

  async function setSettingBeforeSong(): Promise<void> {
    await openMidi(running, songFile())
    await setSetting('Distance between beats', '12')
  }
})

test('4. settings keep hand edits; changing parts asks, and cancel changes nothing', async () => {
  const { page } = running
  await openMidi(running, songFile())
  await mark(page, 'C4, beat 1').focus()
  await page.keyboard.press('Delete')
  const edited = await markLabels(page)

  await setSetting('Distance between beats', '20')
  await setSetting('Smallest gap between two holes', '4')
  expect(await markLabels(page)).toEqual(edited)

  await page.getByLabel(/Harmony/).click()
  await expect(page.getByRole('dialog')).toContainText('Discard your hand edits?')
  await button('Keep my work').click()
  await expect(page.getByLabel(/Harmony/)).toBeChecked()
  expect(await markLabels(page)).toEqual(edited)
  await expect(button('Undo')).toBeEnabled()

  await page.getByLabel(/Harmony/).click()
  await button('Discard and refit').click()
  await expect(page.getByLabel(/Harmony/)).not.toBeChecked()
  await expect(button('Undo')).toBeDisabled()
  await expect(mark(page, 'C4, beat 1')).toHaveCount(1)
})

test('5. unsaved work is marked and asked about', async () => {
  const { page, app } = running
  await openMidi(running, songFile())
  const remove = async () => {
    await mark(page, 'C4, beat 1').focus()
    await page.keyboard.press('Delete')
  }
  await remove()
  await expect(unsaved(page)).toBeVisible()
  await button('Undo').click()
  await expect(unsaved(page)).toBeHidden()

  // After saving, undo back to the saved state also clears the marker.
  await remove()
  await saveAs(running)
  await mark(page, 'D4, beat 2').focus()
  await page.keyboard.press('Delete')
  await expect(unsaved(page)).toBeVisible()
  await button('Undo').click()
  await expect(unsaved(page)).toBeHidden()

  // Opening something else asks first.
  await mark(page, 'D4, beat 2').focus()
  await page.keyboard.press('Delete')
  await openMidi(running, longFile(20))
  await expect(page.getByRole('dialog')).toContainText('Discard unsaved changes?')
  await button('Keep my work').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test Tune')

  // So does closing the window; Cancel keeps it open.
  await app.evaluate(({ dialog }) => {
    const calls = globalThis as unknown as { asked: number }
    calls.asked = 0
    dialog.showMessageBoxSync = () => {
      calls.asked++
      return 0
    }
  })
  const close = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())
  await close()
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { asked: number }).asked)).toBe(1)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test Tune')

  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 1
  })
  const closed = page.waitForEvent('close')
  await close()
  await closed
})

test('6. bad files and a failed save leave the current song alone', async () => {
  const { page, app } = running

  // On the start screen.
  await openMidi(running, file('bad.mid', 'this is not a MIDI file'))
  await expect(page.getByRole('alert')).toContainText('The file didn’t open.')

  await openMidi(running, songFile())
  await mark(page, 'C4, beat 1').focus()
  await page.keyboard.press('Delete')
  const holes = await markLabels(page)
  const survives = async () => {
    expect(await markLabels(page)).toEqual(holes)
    await expect(unsaved(page)).toBeVisible()
  }

  for (const [open, path] of [
    [openMidi, file('bad.mid', 'this is not a MIDI file')],
    [openMidi, file('empty.mid', '')],
    [openMidi, readFileSync(songFile()).subarray(0, 40)],
    [openProject, file('bad.musicbox.json', '{"version":1,')],
    [openProject, join(folder(), 'gone.musicbox.json')]
  ] as const) {
    await open(running, typeof path === 'string' ? path : file('cut.mid', path))
    await discardAndOpen(page)
    await expect(page.getByRole('alert')).toContainText('That file didn’t open.')
    await survives()
    await button('Dismiss').click()
  }

  // A save into a folder that does not exist.
  await answerSaveDialog(app, join(folder(), 'missing', 'x.musicbox.json'))
  await button('Save').click()
  await expect(page.getByRole('alert')).toContainText('The project wasn’t saved.')
  await survives()
  await button('Dismiss').click()

  // Export into a path that is a folder.
  const taken = join(folder(), 'taken.pdf')
  mkdirSync(taken)
  await answerSaveDialog(app, taken)
  await button('Export PDF').click()
  await expect(page.getByRole('alert')).toContainText('The PDF wasn’t saved.')
  await survives()

  // Cancelled dialogs say nothing.
  await button('Dismiss').click()
  await answerSaveDialog(app, null)
  await button('Save').click()
  await answerOpenDialog(app, null)
  await button('Open MIDI').click()
  await discardAndOpen(page)
  await expect(button('Open MIDI')).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await survives()
})

test('7. play, pause, stop, play from a beat, speed, edit while playing, play to the end', async () => {
  const { page } = running
  await openMidi(running, songFile()) // 9 beats at 90 BPM: 6 seconds
  const playhead = () =>
    page.locator('.playhead').evaluate((line) => Number(/translate\(([\d.]+)/.exec(line.getAttribute('transform') ?? '')?.[1] ?? 0))
  const play = page.locator('button.play')

  await play.click()
  await expect(play).toHaveText(/Pause/)
  const first = await playhead()
  await expect.poll(playhead).toBeGreaterThan(first + 5)

  await play.click()
  await expect(play).toHaveText(/Play/)
  const paused = await playhead()
  await page.waitForTimeout(400)
  expect(await playhead()).toBe(paused)

  await page.locator('input[type=range]').fill('150')
  await expect(page.getByText('150 beats/min')).toBeVisible()
  expect(await playhead()).toBeCloseTo(paused, 0)

  await button('■ Stop').click()
  await expect(page.locator('.playhead')).toBeHidden()

  // From a selected hole.
  await mark(page, 'A4, beat 7').focus()
  await button('Play from here').click()
  await expect(play).toHaveText(/Pause/)
  expect(await playhead()).toBeGreaterThanOrEqual((await playhead()) && 20 + 6 * 8)

  // Edit while playing, then let it finish.
  await page.keyboard.press('Delete')
  await expect(mark(page, 'A4, beat 7')).toHaveCount(0)
  await expect(play).toHaveText(/Play/, { timeout: 15_000 })
  await expect(button('■ Stop')).toBeDisabled()

  // The space bar, with nothing focused.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Space')
  await expect(play).toHaveText(/Pause/)
  await page.keyboard.press('Space')
  await expect(play).toHaveText(/Play/)
})
