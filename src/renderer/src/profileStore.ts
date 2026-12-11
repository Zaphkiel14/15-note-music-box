// Box settings, kept on this computer so the box is only measured once.

import { DEFAULT_BOX_PROFILE } from '../../core/boxProfile'
import { profileProblem } from '../../core/limits'
import type { BoxProfile } from '../../core/types'

const KEY = 'music-box-profile'

const NUMBERS = [
  'paperWidthMm',
  'lineSpanMm',
  'edgeMarginMm',
  'holeDiameterMm',
  'minRepeatGapMm',
  'mmPerBeat',
  'printScaleX',
  'printScaleY'
] as const

/** The saved settings, or the starting values if there are none or they are damaged. */
export function loadProfile(): BoxProfile {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<BoxProfile> | null
    if (
      !saved ||
      !NUMBERS.every((key) => typeof saved[key] === 'number') ||
      (saved.lowNoteEdge !== 'top' && saved.lowNoteEdge !== 'bottom') ||
      typeof saved.confirmed !== 'boolean'
    ) {
      return { ...DEFAULT_BOX_PROFILE }
    }
    const profile: BoxProfile = {
      ...DEFAULT_BOX_PROFILE,
      ...Object.fromEntries(NUMBERS.map((key) => [key, saved[key]])),
      lowNoteEdge: saved.lowNoteEdge,
      confirmed: saved.confirmed
    }
    return profileProblem(profile) ? { ...DEFAULT_BOX_PROFILE } : profile
  } catch {
    return { ...DEFAULT_BOX_PROFILE }
  }
}

/** A combination that can't be used is not saved, so the last good one survives. */
export function saveProfile(profile: BoxProfile): void {
  if (profileProblem(profile)) return
  const { pitches: _fixed, ...saved } = profile
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {
    // Storage full or unavailable: the settings still apply until the app closes.
  }
}
