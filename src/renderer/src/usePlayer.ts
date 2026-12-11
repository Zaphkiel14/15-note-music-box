import { useCallback, useEffect, useState } from 'react'
import { createMusicBoxPlayer, type MusicBoxPlayer, type PlayerStatus } from '../../audio'
import type { BoxProfile, Hole } from '../../core/types'

export interface Playback {
  /** Null when the computer has no usable sound output. */
  player: MusicBoxPlayer | null
  status: PlayerStatus
  /** Changes whenever the position is moved, so the playhead can be redrawn. */
  moved: number
  toggle: () => void
  stop: () => void
  playFrom: (beat: number) => void
}

export function usePlayer(holes: readonly Hole[] | undefined, profile: BoxProfile, tempoBpm: number): Playback {
  const [player, setPlayer] = useState<MusicBoxPlayer | null>(null)
  const [status, setStatus] = useState<PlayerStatus>('stopped')
  const [moved, setMoved] = useState(0)

  // Made on mount, not on the first Play: a new audio device is slow to wake.
  useEffect(() => {
    let created: MusicBoxPlayer
    try {
      created = createMusicBoxPlayer()
    } catch {
      return
    }
    created.onFinished(() => setStatus('stopped'))
    setPlayer(created)
    return () => created.dispose()
  }, [])

  useEffect(() => player?.setHoles(holes ?? [], profile), [player, holes, profile])
  useEffect(() => player?.setTempo(tempoBpm), [player, tempoBpm])

  const sync = useCallback(() => {
    if (!player) return
    setStatus(player.status)
    setMoved((n) => n + 1)
  }, [player])

  const toggle = useCallback(() => {
    if (!player) return
    if (player.status === 'playing') player.pause()
    else player.play()
    sync()
  }, [player, sync])

  const stop = useCallback(() => {
    player?.stop()
    sync()
  }, [player, sync])

  const playFrom = useCallback(
    (beat: number) => {
      if (!player) return
      player.seek(beat)
      player.play()
      sync()
    },
    [player, sync]
  )

  return { player, status, moved, toggle, stop, playFrom }
}
