import { contextBridge } from 'electron'
import type { MusicBoxApi } from '../core/api'

// The file dialogs behind these arrive in a later step.
const notImplemented = (name: string): Promise<never> =>
  Promise.reject(new Error(`${name} is not implemented yet`))

const api: MusicBoxApi = {
  openMidi: () => notImplemented('openMidi'),
  openProject: () => notImplemented('openProject'),
  saveProject: () => notImplemented('saveProject'),
  savePdf: () => notImplemented('savePdf')
}

contextBridge.exposeInMainWorld('musicBox', api)
