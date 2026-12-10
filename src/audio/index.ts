import { createPlayer, type MusicBoxPlayer } from './player'
import { createWebAudioSynth } from './webAudioSynth'

export { createPlayer, type MusicBoxPlayer, type PlayerStatus } from './player'
export type { Synth } from './synth'
export { createWebAudioSynth } from './webAudioSynth'

/** A player wired to the computer's speakers. Create one and keep it. */
export function createMusicBoxPlayer(): MusicBoxPlayer {
  return createPlayer(createWebAudioSynth())
}
