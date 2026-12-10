import type { ProjectFile } from './types'

/** Thrown by parseProject; the message is fit to show to the user. */
export class ProjectParseError extends Error {
  override name = 'ProjectParseError'
}

export function serializeProject(_project: ProjectFile): string {
  throw new Error('not implemented')
}

export function parseProject(_contents: string): ProjectFile {
  throw new Error('not implemented')
}
