// What happens off the main path. Native dialogs are answered by stubs.
import { expect, test } from '@playwright/test'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { note, smf } from '../unit/helpers'
import { answerSaveDialog, launchApp, type RunningApp } from './launch'
import {
  drag,
  expectPdfHoles,
  exportPdf,
  file,
  folder,
  mark,
  markLabels,
  marks,
  openMidi,
  previewHoles,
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

const button = (name: string) => running.page.getByRole('button', { name, exact: true })
const spacingButton = () => running.page.getByRole('button', { name: /^Space beats/ })
const warnings = () => running.page.locator('section.warning h2')

async function setSetting(label: string, value: string): Promise<void> {
  await button('Box settings').click()
  await running.page.getByLabel(label).fill(value)
  await button('Done').click()
}

/** One part playing C4 and others at these ticks, 480 to the beat. */
const ticks = (...items: [tick: number, pitch: number][]): string =>
  file('ticks.mid', smf([items.flatMap(([tick, pitch]) => note(tick, pitch, 0, 10))], 480))

test('a spacing of exactly 40 mm is offered, and clears the warning', async () => {
  // 96 ticks are 0.2 beats, which needs 40 mm for an 8 mm gap. Far into the song,
  // so that the beats do not subtract exactly.
  await openMidi(running, ticks([48_000, 60], [48_096, 60]))
  await expect(spacingButton()).toHaveText('Space beats 40 mm apart')
  await spacingButton().click()
  await expect(warnings()).toHaveCount(0)
  await button('Box settings').click()
  await expect(running.page.getByLabel('Distance between beats')).toHaveValue('40')
  await expect(running.page.getByText('Enter a number from')).toHaveCount(0)
})

test('more than 40 mm is never offered', async () => {
  await openMidi(running, ticks([0, 60], [95, 60]))
  await expect(warnings()).toHaveText(/1 repeat too close/)
  await expect(spacingButton()).toHaveCount(0)
  await expect(running.page.locator('section.warning')).toContainText('Wider spacing can’t fix these repeats')
})

test('says how many repeats would remain at 40 mm, following hand edits', async () => {
  // C4 twice 0.1 beats apart, D4 twice 0.15 apart, E4 twice half a beat apart.
  await openMidi(running, ticks([0, 60], [48, 60], [960, 62], [1032, 62], [1920, 64], [2160, 64]))
  const section = running.page.locator('section.warning')
  await expect(warnings()).toHaveText(/3 repeats too close/)
  await expect(spacingButton()).toHaveCount(0)
  await expect(section).toContainText('2 repeats would still be too close even at 40 mm per beat')

  // The number is right: at 40 mm, two are left.
  await setSetting('Distance between beats', '40')
  await expect(warnings()).toHaveText(/2 repeats too close/)
  await setSetting('Distance between beats', '8')

  await mark(running.page, 'C4, beat 1.1').focus()
  await running.page.keyboard.press('Delete')
  await expect(section).toContainText('1 repeat would still be too close even at 40 mm per beat')
  await mark(running.page, 'D4, beat 3.15').focus()
  await running.page.keyboard.press('Delete')
  // Only the half-beat pair is left, which 16 mm clears.
  await expect(spacingButton()).toHaveText('Space beats 16 mm apart')
  await button('Undo').click()
  await expect(section).toContainText('1 repeat would still be too close')
})

test('notes struck a few ticks apart become one hole', async () => {
  await openMidi(running, ticks([0, 60], [30, 60], [960, 62], [991, 62]))
  await expect(marks(running.page)).toHaveCount(3)
  expect(await running.page.locator('dl.counts dt').allInnerTexts()).toEqual(['3', '0', '0', '1'])
})

test('a strip over 100 m is refused with a reason, and the work comes back', async () => {
  const { page } = running
  await openMidi(running, ticks([0, 60], [3000 * 480, 62]))
  await mark(page, 'D4, beat 3001').focus()
  await page.keyboard.press('Delete')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  const holes = await markLabels(page)

  await setSetting('Distance between beats', '40')
  await expect(page.getByRole('alert')).toContainText('The song is too long')
  await expect(button('Export PDF')).toBeDisabled()
  await answerSaveDialog(running.app, join(folder(), 'x.musicbox.json'))
  await button('Save').click()
  await expect(page.locator('p.banner')).toContainText('The project wasn’t saved.')

  await button('Check box settings').click()
  await page.getByLabel('Distance between beats').fill('8')
  await button('Done').click()
  expect(await markLabels(page)).toEqual(holes)
  await expect(button('Export PDF')).toBeEnabled()
})

test('measurements that cannot be right stop the strip, not the work', async () => {
  const { page } = running
  await openMidi(running, songFile())
  await mark(page, 'C4, beat 1').focus()
  await page.keyboard.press('Delete')
  const holes = await markLabels(page)
  await button('▶ Play').click()

  await setSetting('Paper edge to nearest line', '20')
  await expect(page.getByRole('alert')).toContainText('The note lines do not fit on the paper')
  await expect(button('Export PDF')).toBeDisabled()
  await button('■ Stop').click()

  await setSetting('Paper edge to nearest line', '6.5')
  expect(await markLabels(page)).toEqual(holes)
  await expect(unsaved(page)).toBeVisible()
})

test('a left-out note can be dragged or punched from the toolbar; holes can be added by keyboard', async () => {
  const { page } = running
  await openMidi(running, songFile())

  const ghost = mark(page, 'C♯4, beat 6')
  const from = (await ghost.boundingBox())!
  await drag(page, { x: from.x + from.width / 2, y: from.y + from.height / 2 }, await spot(page, 2, 5))
  await expect(mark(page, 'E4, beat 6')).toHaveCount(1)
  await expect(ghost).toHaveCount(0)
  await button('Undo').click()

  await ghost.click()
  await page.getByRole('button', { name: /^Punch it on/ }).click()
  await expect(mark(page, 'C4, beat 6')).toHaveCount(1)

  await button('+ Add holes').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowUp')
  const before = await marks(page).count()
  await page.keyboard.press('Enter')
  await expect(marks(page)).toHaveCount(before + 1)
  await page.keyboard.press('Escape')
  await expect(button('+ Add holes')).toHaveAttribute('aria-pressed', 'false')

  expectPdfHoles(await exportPdf(running), await previewHoles(page))
})

test('box settings are remembered across launches; damaged ones give the starting values', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'music-box-e2e-shared-'))
  await running.close()
  const spacing = async () => {
    await openMidi(running, songFile())
    await button('Box settings').click()
    const value = await running.page.getByLabel('Distance between beats').inputValue()
    await button('Done').click()
    return value
  }

  running = await launchApp({ userData })
  await openMidi(running, songFile())
  await setSetting('Distance between beats', '11')
  await running.close()

  running = await launchApp({ userData })
  expect(await spacing()).toBe('11')
  await running.page.evaluate(() => localStorage.setItem('music-box-profile', '{"mmPerBeat":'))
  await running.page.reload()
  expect(await spacing()).toBe('8')
})

/** Break drawing, so that the app falls back to its error screen. */
async function breakDrawing(): Promise<void> {
  // The strip length under the preview is rounded with this on every draw.
  await running.page.evaluate(() => {
    Math.ceil = () => {
      throw new Error('injected fault')
    }
  })
  await button('Zoom in').click()
}

/** React reports the injected fault on the console; nothing else may be reported. */
function forgetInjectedFault(): void {
  const others = running.errors.filter((e) => !/injected fault|ErrorBoundary/.test(e))
  running.errors.splice(0, running.errors.length, ...others)
}

test('a fault in drawing shows the error screen, with the details', async () => {
  await openMidi(running, songFile())
  await breakDrawing()
  const alert = running.page.getByRole('alert')
  await expect(alert).toContainText('Something went wrong, and this screen can’t be shown.')
  await running.page.getByText('Technical details').click()
  await expect(alert).toContainText('injected fault')
  forgetInjectedFault()
})

test('Start again on the error screen works after one fault and after two', async () => {
  for (const attempt of [1, 2]) {
    await openMidi(running, songFile())
    await breakDrawing()
    await button('Start again').click({ timeout: 5000 })
    await expect(button('Open a MIDI file'), `fault ${attempt}`).toBeVisible()
    forgetInjectedFault()
  }
})

test('the menu offers no reload and no developer tools, and the page cannot be left', async () => {
  const { page, app } = running
  await openMidi(running, songFile())
  await mark(page, 'C4, beat 1').focus()
  await page.keyboard.press('Delete')
  const holes = await markLabels(page)

  const roles = await app.evaluate(({ Menu }) => {
    const all = (items: Electron.MenuItem[]): string[] =>
      items.flatMap((item) => [(item.role ?? '').toLowerCase(), ...all(item.submenu?.items ?? [])])
    return all(Menu.getApplicationMenu()!.items)
  })
  expect(roles).toContain('zoomin') // the roles are readable
  expect(roles.filter((role) => /reload|devtools|viewmenu/.test(role))).toEqual([])

  await page.keyboard.press('Control+r')
  await page.keyboard.press('Control+Shift+r')
  await page.waitForTimeout(500)
  expect(await markLabels(page)).toEqual(holes)
  await expect(unsaved(page)).toBeVisible()

  // Last, because Playwright waits for ever on a navigation that is refused: ask
  // the main process what became of the page.
  const after = await app.evaluate(async ({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]!.webContents
    await contents.executeJavaScript("void (location.href = 'https://example.com/')")
    await new Promise((resolve) => setTimeout(resolve, 500))
    return {
      url: contents.getURL(),
      marks: (await contents.executeJavaScript("document.querySelectorAll('g.mark').length")) as number
    }
  })
  expect(after.url).toMatch(/^file:.*index\.html$/)
  expect(after.marks).toBe(holes.length)
})

test('a refused save gives a plain reason and writes nothing', async () => {
  const { page } = running
  const path = join(folder(), 'x.musicbox.json')
  const save = async () => {
    await answerSaveDialog(running.app, path)
    await button('Save').click()
    return page.locator('p.banner')
  }

  await openMidi(running, songFile())
  await setSetting('Paper edge to nearest line', '20')
  await expect(await save()).toContainText('The project wasn’t saved. The note lines do not fit on the paper')
  await expect(page.locator('p.banner')).not.toContainText('damaged')
  expect(existsSync(path)).toBe(false)
  await setSetting('Paper edge to nearest line', '6.5')

  // One tick per beat, so a short file can put a note at beat 200000.
  await openMidi(running, file('far.mid', smf([[...note(0, 60, 0, 1), ...note(200_000, 62, 0, 1)]], 1)))
  await expect(await save()).toContainText('The song is too long to save: it has notes too far from its start.')
  await expect(page.locator('p.banner')).not.toContainText('tracks[')
  expect(existsSync(path)).toBe(false)
})

test('a spacing that would make the strip too long is not offered', async () => {
  // C4 twice 0.2 beats apart needs 40 mm; 3000 beats allow only 33.3 mm.
  await openMidi(running, ticks([0, 60], [96, 60], [3000 * 480, 62]))
  const section = running.page.locator('section.warning')
  await expect(warnings()).toHaveText(/1 repeat too close/)
  await expect(spacingButton()).toHaveCount(0)
  await expect(section).toContainText('would make the strip longer than 100 m')
})

test('says what the widest spacing that still draws would leave', async () => {
  // As above, and D4 twice half a beat apart, which 16 mm clears.
  await openMidi(running, ticks([0, 60], [96, 60], [960, 62], [1200, 62], [3000 * 480, 64]))
  const section = running.page.locator('section.warning')
  await expect(spacingButton()).toHaveCount(0)
  await expect(section).toContainText(
    '1 repeat would still be too close even at 33.3 mm per beat, the widest that keeps the strip under 100 m'
  )
  await setSetting('Distance between beats', '33.3')
  await expect(warnings()).toHaveText(/1 repeat too close/)
  await expect(button('Export PDF')).toBeEnabled()
})

test('the warning links to the hole spacing settings', async () => {
  await openMidi(running, ticks([0, 60], [48, 60]))
  await button('Change hole spacing settings').click()
  await expect(running.page.getByLabel('Smallest gap between two holes')).toBeFocused()
  await expect(running.page.getByRole('group', { name: 'Hole spacing' }).getByRole('textbox')).toHaveCount(2)
})

test('Space plays and pauses with a hole focused, and holding it does so once', async () => {
  const { page } = running
  await openMidi(running, songFile())
  const play = page.locator('button.play')
  await mark(page, 'C4, beat 1').click()
  await page.keyboard.press('Space')
  await expect(play).toHaveText(/Pause/)
  await page.keyboard.press('Space')
  await expect(play).toHaveText(/Play/)

  for (let i = 0; i < 6; i++) await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect(play).toHaveText(/Pause/)
})

test('a file without notes says so', async () => {
  await openMidi(running, file('none.mid', smf([[]])))
  await expect(running.page.getByText('This file has no notes in it')).toBeVisible()
  await expect(running.page.getByText('Tick at least one part')).toHaveCount(0)
  await expect(button('Export PDF')).toBeDisabled()
})

test('every control can be reached at the smallest window', async () => {
  const { page, app } = running
  await openMidi(running, ticks([0, 60], [240, 60], [960, 62]))
  const size = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]!
    window.setSize(300, 200)
    return window.getSize()
  })
  // Display scaling can round a pixel or two.
  expect(size[0]).toBeGreaterThanOrEqual(880)
  expect(size[0]).toBeLessThan(890)
  expect(size[1]).toBeGreaterThanOrEqual(460)
  expect(size[1]).toBeLessThan(470)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(890)

  const reachAll = async (scope: string) => {
    const controls = page.locator(`${scope} :is(button, input, select, summary):enabled`).filter({ visible: true })
    const count = await controls.count()
    expect(count).toBeGreaterThan(0)
    for (let i = 0; i < count; i++) await controls.nth(i).click({ trial: true, timeout: 3000 })
  }
  // Selecting a hole and making an edit enables the rest of the toolbar.
  await mark(page, 'C4, beat 1').click()
  await page.keyboard.press('Delete')
  await button('Undo').click()
  await mark(page, 'C4, beat 1.5').click()
  await button('▶ Play').click()
  await button('❚❚ Pause').click()
  await reachAll('.app')
  // And what the collapsed lists hold.
  for (const summary of await page.locator('summary').all()) await summary.click()
  await reachAll('.app')
  // The top and bottom note lines, by scrolling.
  await mark(page, 'C4, beat 1').click({ trial: true, timeout: 3000 })
  const wholePage = await page.evaluate(() => [
    document.documentElement.scrollWidth <= window.innerWidth,
    document.documentElement.scrollHeight <= window.innerHeight
  ])
  expect(wholePage).toEqual([true, true])

  await button('Box settings').click()
  await reachAll('dialog')
  await button('Done').click()
  // The question about hand edits.
  await mark(page, 'C4, beat 1').click()
  await page.keyboard.press('Delete')
  await page.getByRole('checkbox').first().click()
  await reachAll('dialog')
})
