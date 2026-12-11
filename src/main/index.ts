import { app, BrowserWindow, dialog, Menu, type MenuItemConstructorOptions } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerIpc, type AppWindow } from './ipc'

let current: AppWindow | undefined

/** Set under `npm run dev` only. */
const devServerUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']

/**
 * Replaces Electron's default menu, whose Reload items would throw unsaved work away
 * without asking (a reload does not close the window). No developer tools either.
 */
const APP_MENU: MenuItemConstructorOptions[] = [
  ...(process.platform === 'darwin' ? [{ role: 'appMenu' } as const] : []),
  { role: 'fileMenu' },
  { role: 'editMenu' },
  {
    label: 'View',
    submenu: [
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' }
    ]
  },
  { role: 'windowMenu' }
]

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    // Fits a 1366x768 laptop at 150% scaling, which is about 910x470 usable.
    minWidth: 880,
    minHeight: 460,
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
  // Reloading itself is let through, for "Start again" on the error screen.
  window.webContents.on('will-navigate', (event) => {
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })

  const pagePath = join(__dirname, '../renderer/index.html')
  // File addresses are compared as paths: their percent-encoding is not unique.
  const isAppPage = devServerUrl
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

  if (devServerUrl) void window.loadURL(devServerUrl)
  else void window.loadFile(pagePath)
}

void app.whenReady().then(() => {
  // The development server keeps the default menu, for reload and the developer tools.
  if (!devServerUrl) Menu.setApplicationMenu(Menu.buildFromTemplate(APP_MENU))
  registerIpc(() => current)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
