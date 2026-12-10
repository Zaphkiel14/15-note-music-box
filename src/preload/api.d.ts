import type { MusicBoxApi } from '../core/api'

declare global {
  interface Window {
    musicBox: MusicBoxApi
  }
}
