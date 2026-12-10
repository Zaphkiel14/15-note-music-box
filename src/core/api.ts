// The only bridge between the renderer and the file system (window.musicBox).
// Paths are always chosen in a native dialog, never passed in by the renderer.
// The file calls resolve to null when the user cancels the dialog, and reject
// with a message fit for the user when the file cannot be read or written.

export interface OpenedMidiFile {
  fileName: string
  data: Uint8Array
}

export interface OpenedProject {
  fileName: string
  /** JSON text, to be read with parseProject. */
  contents: string
}

export interface SavedFile {
  filePath: string
}

export interface MusicBoxApi {
  openMidi(): Promise<OpenedMidiFile | null>
  openProject(): Promise<OpenedProject | null>
  saveProject(contents: string, suggestedName: string): Promise<SavedFile | null>
  savePdf(data: Uint8Array, suggestedName: string): Promise<SavedFile | null>
  /** While true, closing the window asks before discarding. */
  setUnsavedChanges(unsaved: boolean): Promise<void>
}

/** Channel names shared by the preload script and the main process. */
export const IPC = {
  openMidi: 'musicbox:open-midi',
  openProject: 'musicbox:open-project',
  saveProject: 'musicbox:save-project',
  savePdf: 'musicbox:save-pdf',
  setUnsavedChanges: 'musicbox:set-unsaved-changes'
} as const

/** How the main process answers, so that error messages arrive unaltered. */
export type IpcReply<T> = { ok: true; value: T } | { ok: false; message: string }
