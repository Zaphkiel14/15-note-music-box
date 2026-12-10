// The only bridge between the renderer and the file system (window.musicBox).
// Paths are always chosen in a native dialog, never passed in by the renderer.
// Every call resolves to null when the user cancels the dialog.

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
}
