import { randomUUID } from 'node:crypto'
import { open, rename, rm } from 'node:fs/promises'
import { basename } from 'node:path'

export const MAX_FILE_BYTES = 20 * 1024 * 1024

/** A failure whose message is fit to show to the user. */
export class FileError extends Error {
  override name = 'FileError'
}

function describe(error: unknown, verb: 'open' | 'save', path: string): FileError {
  if (error instanceof FileError) return error
  const code = (error as NodeJS.ErrnoException).code ?? 'unknown error'
  const name = basename(path)
  const reasons: Record<string, string> = {
    EPERM: 'It may be open in another program, or you do not have permission.',
    EACCES: 'It may be open in another program, or you do not have permission.',
    EBUSY: 'It is open in another program. Close it there and try again.',
    ENOENT: 'The file or folder no longer exists.',
    ENOSPC: 'The disk is full.',
    EROFS: 'This location is read-only.'
  }
  return new FileError(`Could not ${verb} "${name}". ${reasons[code] ?? `(${code})`}`)
}

export function tooLarge(verb: 'open' | 'save', path: string): FileError {
  return new FileError(`Could not ${verb} "${basename(path)}". It is larger than 20 MB.`)
}

export async function readLimited(path: string): Promise<Buffer> {
  try {
    const file = await open(path, 'r')
    try {
      if ((await file.stat()).size > MAX_FILE_BYTES) throw tooLarge('open', path)
      return await file.readFile()
    } finally {
      await file.close()
    }
  } catch (error) {
    throw describe(error, 'open', path)
  }
}

/** Write beside the target, then rename over it, so a failure leaves any old file intact. */
export async function writeSafely(path: string, data: string | Uint8Array): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    const file = await open(temporary, 'wx')
    try {
      await file.writeFile(data)
      await file.sync()
    } finally {
      await file.close()
    }
    await rename(temporary, path)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw describe(error, 'save', path)
  }
}
