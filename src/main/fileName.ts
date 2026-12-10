const MAX_LENGTH = 100
/** Names Windows reserves for devices, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i

/**
 * Reduce a suggested name from the renderer to a bare, safe Windows file name
 * ending in the extension (given with its dot).
 */
export function safeFileName(suggested: string, extension: string): string {
  // Only what follows the last separator: no folders, no "..".
  let name = suggested.split(/[\\/]/).at(-1) ?? ''
  if (name.toLowerCase().endsWith(extension)) name = name.slice(0, -extension.length)
  name = name
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .slice(0, MAX_LENGTH)
    .replace(/^[. ]+|[. ]+$/g, '')
  if (name === '') name = 'untitled'
  else if (RESERVED.test(name.split('.')[0]!.trim())) name = `_${name}`
  return name + extension
}
