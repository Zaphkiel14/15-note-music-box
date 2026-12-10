import type { BoxProfile } from './types'

/**
 * PLACEHOLDER DIMENSIONS, NOT CONFIRMED against any real music box.
 * Do not punch a strip before measuring the box and replacing these.
 */
export const DEFAULT_BOX_PROFILE: BoxProfile = Object.freeze({
  paperWidthMm: 41,
  lineSpanMm: 28,
  edgeMarginMm: 6.5,
  holeDiameterMm: 2,
  minRepeatGapMm: 8,
  // C4 to C6, white keys only.
  pitches: Object.freeze([60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84]),
  lowNoteEdge: 'bottom',
  mmPerBeat: 8,
  printScaleX: 1,
  printScaleY: 1,
  confirmed: false
})
