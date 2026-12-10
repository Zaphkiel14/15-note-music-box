// How notes, positions and numbers are written for the person using the app.

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

export const noteName = (pitch: number): string =>
  `${NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`

/** Beats are counted from 1 on screen. */
export const beatLabel = (beat: number): string => `beat ${Number((beat + 1).toFixed(2))}`

export const mm = (value: number): string => `${Number(value.toFixed(2))} mm`

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`

export function keyChange(semitones: number): string {
  if (semitones === 0) return 'The song stays in its own key.'
  const direction = semitones > 0 ? 'up' : 'down'
  return `The whole song moved ${direction} ${plural(Math.abs(semitones), 'half step')} to suit your box.`
}
