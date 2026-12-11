// "Not saved" must never be missing when there is work to lose, and a song that is
// being replaced must not take any input.
import { expect, test } from '@playwright/test'
import { launchApp, type RunningApp } from './launch'
import {
  discardAndOpen,
  drag,
  file,
  loaded,
  mark,
  markLabels,
  openMidi,
  openProject,
  saveAs,
  songFile,
  spot,
  unsaved
} from './support'

let running: RunningApp

test.beforeEach(async () => {
  running = await launchApp()
  await openMidi(running, songFile())
})
test.afterEach(async () => {
  expect(running.errors).toEqual([])
  await running.close()
})

const button = (name: string) => running.page.getByRole('button', { name, exact: true })

async function remove(start: string): Promise<void> {
  await mark(running.page, start).focus()
  await running.page.keyboard.press('Delete')
}

async function setSetting(label: string, value: string): Promise<void> {
  await button('Box settings').click()
  await running.page.getByLabel(label).fill(value)
  await button('Done').click()
}

/** How many times closing the window asks first. The answer is always "keep". */
async function closeAsks(): Promise<number> {
  return running.app.evaluate(({ BrowserWindow, dialog }) => {
    let asked = 0
    dialog.showMessageBoxSync = () => {
      asked++
      return 0
    }
    BrowserWindow.getAllWindows()[0]!.close()
    return asked
  })
}

/** The marker on screen and the question on closing must agree. */
async function expectUnsaved(expected: boolean): Promise<void> {
  await expect(unsaved(running.page)).toBeVisible({ visible: expected })
  // Closing a saved song would really close it, so only ask when there is work.
  if (expected) expect(await closeAsks()).toBe(1)
}

test('edit, save, edit, undo, redo; and undo past the save', async () => {
  await remove('C4, beat 1')
  await expectUnsaved(true)
  await saveAs(running)
  await expectUnsaved(false)
  await remove('D4, beat 2')
  await expectUnsaved(true)
  await button('Undo').click()
  await expectUnsaved(false)
  await button('Redo').click()
  await expectUnsaved(true)
  await button('Undo').click()
  await button('Undo').click()
  await expectUnsaved(true) // back to before the save: the file has one hole fewer
  await button('Redo').click()
  await expectUnsaved(false)
})

test('a hole moved and moved back is saved; moved elsewhere it is not', async () => {
  await saveAs(running)
  await mark(running.page, 'D4, beat 2').focus()
  await running.page.keyboard.press('Shift+ArrowRight')
  await expectUnsaved(true)
  await running.page.keyboard.press('Shift+ArrowLeft')
  await expectUnsaved(false)
  await running.page.keyboard.press('Shift+ArrowUp')
  await expectUnsaved(true)
})

test('a hole deleted and added again at the same spot counts as a change', async () => {
  await saveAs(running)
  await remove('D4, beat 2')
  await button('+ Add holes').click()
  const at = await spot(running.page, 1, 1)
  await running.page.mouse.click(at.x, at.y)
  await expect(mark(running.page, 'D4, beat 2')).toHaveCount(1)
  await expectUnsaved(true)
})

test('refitting after saved edits is unsaved; refitting to the saved fit is not', async () => {
  const harmony = running.page.getByLabel(/Harmony/)
  await remove('C4, beat 1')
  await saveAs(running)
  await harmony.click()
  await button('Discard and refit').click()
  await expectUnsaved(true)
  await harmony.click()
  await expectUnsaved(true) // the removed hole is back, the file lacks it

  await saveAs(running)
  await harmony.click()
  await expectUnsaved(true)
  await harmony.click()
  await expectUnsaved(false)
})

test('speed and every project setting are part of the project', async () => {
  await saveAs(running)
  await running.page.locator('input[type=range]').fill('133')
  await expectUnsaved(true)
  await button('Song’s speed').click()
  await expectUnsaved(false)

  for (const [label, value] of [
    ['Distance between beats', '9'],
    ['Smallest gap between two holes', '7'],
    ['Paper width', '42'],
    ['Hole width', '2.5']
  ] as const) {
    await saveAs(running)
    await setSetting(label, value)
    await expectUnsaved(true)
  }
  for (const change of ['Along the top edge', 'I measured these on my own box and paper']) {
    await saveAs(running)
    await button('Box settings').click()
    await running.page.getByLabel(change).check()
    await button('Done').click()
    await expectUnsaved(true)
  }
})

test('an opened project starts saved, and each kind of change shows', async () => {
  await remove('C4, beat 1')
  const path = await saveAs(running)
  await openProject(running, path)
  await expectUnsaved(false)
  await setSetting('Distance between beats', '9')
  await expectUnsaved(true)
  await openProject(running, path)
  await discardAndOpen(running.page)
  await expectUnsaved(false)
  await running.page.getByLabel(/Harmony/).click()
  if (await button('Discard and refit').isVisible()) await button('Discard and refit').click()
  await expectUnsaved(true)
})

test('while a file is on its way the old song ignores input, and comes back as it was', async () => {
  const { page, app } = running
  await remove('D4, beat 2')
  const holes = await markLabels(page)
  const centre = async (start: string) => {
    const box = (await mark(page, start).boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const harmonyBox = (await page.getByLabel(/Harmony/).boundingBox())!
  const from = await centre('E4, beat 3')
  const to = await spot(page, 8, 5)
  await mark(page, 'C4, beat 1').click()

  const bad = file('bad.mid', 'not a MIDI file')
  for (const outcome of [null, bad]) {
    // A dialog that stays open until the test answers it.
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = () =>
        new Promise((resolve) => {
          const g = globalThis as unknown as { answer: (path: string | null) => void }
          g.answer = (path) => resolve({ canceled: path === null, filePaths: path === null ? [] : [path] })
        })
    })
    await button('Open MIDI').click()
    await discardAndOpenWithoutWaiting()
    await expect(page.getByText('Opening a file…')).toBeVisible()
    for (const name of ['Open MIDI', 'Open project', 'Box settings', 'Save', 'Export PDF']) {
      await expect(button(name)).toBeDisabled()
    }
    // The work is still guarded while it loads.
    expect(await closeAsks()).toBe(1)

    await page.mouse.click(harmonyBox.x + 6, harmonyBox.y + 6)
    await drag(page, from, to)
    for (const key of ['Delete', 'Backspace', 'Control+z', 'Shift+ArrowRight', 'Space', 'Control+s', 'Control+o']) {
      await page.keyboard.press(key)
    }

    await app.evaluate((_, path) => (globalThis as unknown as { answer: (p: string | null) => void }).answer(path), outcome)
    await loaded(page)
    expect(await markLabels(page)).toEqual(holes)
    await expect(page.getByLabel(/Harmony/)).toBeChecked()
    await expect(page.locator('button.play')).toHaveText(/Play/)
    await expect(button('Undo')).toBeEnabled()
    await expectUnsaved(true)
  }

  async function discardAndOpenWithoutWaiting(): Promise<void> {
    await button('Discard and open').click()
  }
})
