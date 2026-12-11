// Starts the built app for end-to-end tests (`npm run test:e2e` builds it first).
import { _electron, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '../..')

export interface RunningApp {
  app: ElectronApplication
  page: Page
  /** Uncaught errors and console errors from the window, oldest first. */
  errors: string[]
  close(): Promise<void>
}

/**
 * Each launch gets its own empty profile, so saved settings never leak between
 * tests, unless `userData` names a folder to share between launches. Sound is muted.
 */
export async function launchApp(options: { userData?: string } = {}): Promise<RunningApp> {
  if (!existsSync(join(ROOT, 'out/main/index.js'))) {
    throw new Error('No build found: run `npm run build` before the end-to-end tests.')
  }
  const userData = options.userData ?? (await mkdtemp(join(tmpdir(), 'music-box-e2e-')))
  const env = { ...process.env } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE // set by some editors; Electron would start as plain Node
  delete env.ELECTRON_RENDERER_URL // would load the dev server in place of the build

  const app = await _electron.launch({ args: [ROOT, `--user-data-dir=${userData}`], env })
  const errors: string[] = []
  const page = await app.firstWindow()
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.setAudioMuted(true))

  return {
    app,
    page,
    errors,
    async close() {
      // An unanswered "discard changes?" box would keep the app open for ever.
      await app
        .evaluate(({ dialog }) => {
          dialog.showMessageBoxSync = () => 1
        })
        .catch(() => {})
      await app.close().catch(() => {})
      if (!options.userData) await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }
}

/** Make the next native Open dialog return this file, or cancel when null. */
export async function answerOpenDialog(app: ElectronApplication, path: string | null): Promise<void> {
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: file === null, filePaths: file === null ? [] : [file] })
  }, path)
}

/** Make the next native Save dialog return this path, or cancel when null. */
export async function answerSaveDialog(app: ElectronApplication, path: string | null): Promise<void> {
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: file === null, filePath: file ?? '' })
  }, path)
}
