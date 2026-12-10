import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type IpcReply, type MusicBoxApi } from '../core/api'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const reply = (await ipcRenderer.invoke(channel, ...args)) as IpcReply<T>
  if (!reply.ok) throw new Error(reply.message)
  return reply.value
}

const api: MusicBoxApi = {
  openMidi: () => invoke(IPC.openMidi),
  openProject: () => invoke(IPC.openProject),
  saveProject: (contents, suggestedName) => invoke(IPC.saveProject, contents, suggestedName),
  savePdf: (data, suggestedName) => invoke(IPC.savePdf, data, suggestedName),
  setUnsavedChanges: (unsaved) => invoke(IPC.setUnsavedChanges, unsaved)
}

contextBridge.exposeInMainWorld('musicBox', api)
