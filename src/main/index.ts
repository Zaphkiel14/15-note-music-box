import { app, BrowserWindow, dialog } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerIpc, type AppWindow } from './ipc'

let current: AppWindow | undefined

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    title: '15-Note Music Box',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.once('ready-to-show', () => window.show())

  // The app is a single local page: nothing may open or navigate elsewhere.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  const pagePath = join(__dirname, '../renderer/index.html')
  const useDevServer = !app.isPackaged && devServerUrl
  // File addresses are compared as paths: their percent-encoding is not unique.
  const isAppPage = useDevServer
    ? (url: string) => new URL(url).origin === new URL(devServerUrl).origin
    : (url: string) => url.startsWith('file:') && fileURLToPath(url) === pagePath
  const target: AppWindow = { window, isAppPage, unsaved: false }
  current = target

  // A freshly loaded page has nothing unsaved.
  window.webContents.on('did-finish-load', () => {
    target.unsaved = false
  })

  window.on('close', (event) => {
    if (!target.unsaved) return
    const choice = dialog.showMessageBoxSync(window, {
      type: 'warning',
      message: 'Discard unsaved changes?',
      detail: 'Your changes since the last save will be lost.',
      buttons: ['Cancel', 'Discard changes'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    })
    if (choice !== 1) event.preventDefault()
  })
  window.on('closed', () => {
    if (current === target) current = undefined
  })

  if (useDevServer) void window.loadURL(devServerUrl)
  else void window.loadFile(pagePath)
}

void app.whenReady().then(() => {
  registerIpc(() => current)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
