import { app, dialog, ipcMain, type BrowserWindow, type FileFilter } from 'electron'
import { basename, join } from 'node:path'
import {
  IPC,
  type IpcReply,
  type OpenedMidiFile,
  type OpenedProject,
  type SavedFile
} from '../core/api'
import { FileError, MAX_FILE_BYTES, readLimited, tooLarge, writeSafely } from './files'
import { safeFileName } from './fileName'

const MIDI_FILTER: FileFilter = { name: 'MIDI files', extensions: ['mid', 'midi'] }
const PROJECT_FILTER: FileFilter = { name: 'Music box projects', extensions: ['musicbox.json'] }
const PDF_FILTER: FileFilter = { name: 'PDF documents', extensions: ['pdf'] }

/** What the IPC handlers need to know about the app window. */
export interface AppWindow {
  window: BrowserWindow
  /** True for the address of the app page; calls from anything else are refused. */
  isAppPage: (url: string) => boolean
  unsaved: boolean
}

const badRequest = (): FileError => new FileError('The app sent a request that is not valid.')

function text(value: unknown): string {
  if (typeof value !== 'string') throw badRequest()
  return value
}

async function chooseFile(window: BrowserWindow, filter: FileFilter): Promise<string | undefined> {
  const result = await dialog.showOpenDialog(window, {
    properties: ['openFile'],
    filters: [filter]
  })
  return result.canceled ? undefined : result.filePaths[0]
}

async function save(
  window: BrowserWindow,
  filter: FileFilter,
  data: string | Uint8Array,
  suggestedName: string
): Promise<SavedFile | null> {
  const name = safeFileName(suggestedName, `.${filter.extensions[0]}`)
  const result = await dialog.showSaveDialog(window, {
    defaultPath: join(app.getPath('documents'), name),
    filters: [filter]
  })
  if (result.canceled || !result.filePath) return null
  await writeSafely(result.filePath, data)
  return { filePath: result.filePath }
}

/** Register the handlers behind window.musicBox. */
export function registerIpc(current: () => AppWindow | undefined): void {
  function handle<T>(
    channel: string,
    action: (target: AppWindow, args: unknown[]) => T | Promise<T>
  ): void {
    ipcMain.handle(channel, async (event, ...args): Promise<IpcReply<T>> => {
      const target = current()
      const trusted =
        target !== undefined &&
        event.sender === target.window.webContents &&
        event.senderFrame === target.window.webContents.mainFrame &&
        target.isAppPage(event.senderFrame.url)
      if (!trusted) return { ok: false, message: 'This request was refused.' }
      try {
        return { ok: true, value: await action(target, args) }
      } catch (error) {
        if (error instanceof FileError) return { ok: false, message: error.message }
        console.error(error)
        return { ok: false, message: 'Something went wrong while working with the file.' }
      }
    })
  }

  handle<OpenedMidiFile | null>(IPC.openMidi, async ({ window }) => {
    const path = await chooseFile(window, MIDI_FILTER)
    if (!path) return null
    return { fileName: basename(path), data: new Uint8Array(await readLimited(path)) }
  })

  handle<OpenedProject | null>(IPC.openProject, async ({ window }) => {
    const path = await chooseFile(window, PROJECT_FILTER)
    if (!path) return null
    return { fileName: basename(path), contents: (await readLimited(path)).toString('utf8') }
  })

  handle<SavedFile | null>(IPC.saveProject, ({ window }, [contents, suggestedName]) => {
    const json = text(contents)
    const name = text(suggestedName)
    // A project over the limit could never be opened again.
    if (Buffer.byteLength(json) > MAX_FILE_BYTES) throw tooLarge('save', name)
    return save(window, PROJECT_FILTER, json, name)
  })

  handle<SavedFile | null>(IPC.savePdf, ({ window }, [data, suggestedName]) => {
    if (!(data instanceof Uint8Array)) throw badRequest()
    return save(window, PDF_FILTER, data, text(suggestedName))
  })

  handle<void>(IPC.setUnsavedChanges, (target, [unsaved]) => {
    if (typeof unsaved !== 'boolean') throw badRequest()
    target.unsaved = unsaved
  })
}
