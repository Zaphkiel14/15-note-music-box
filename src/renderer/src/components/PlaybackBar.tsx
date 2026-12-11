import type { Playback } from '../usePlayer'
import { beatLabel } from '../words'

interface Props {
  playback: Playback
  tempoBpm: number
  songTempoBpm: number
  onTempo: (bpm: number) => void
  /** Beat of the selected mark, for starting there from the keyboard. */
  selectedBeat?: number
}

export default function PlaybackBar({ playback, tempoBpm, songTempoBpm, onTempo, selectedBeat }: Props) {
  const { player, status, toggle, stop, playFrom } = playback
  const tempo = Math.round(tempoBpm)
  return (
    <div className="playback" role="group" aria-label="Listen">
      <button type="button" className="play" disabled={!player} onClick={toggle} title="Space">
        {status === 'playing' ? '❚❚ Pause' : '▶ Play'}
      </button>
      <button type="button" disabled={!player || status === 'stopped'} onClick={stop}>
        ■ Stop
      </button>
      <button
        type="button"
        disabled={!player || selectedBeat === undefined}
        onClick={() => selectedBeat !== undefined && playFrom(selectedBeat)}
        title={selectedBeat === undefined ? 'Select a hole first' : `Play from ${beatLabel(selectedBeat)}`}
      >
        Play from here
      </button>
      <label>
        Speed
        <input
          type="range"
          min={Math.min(40, Math.floor(songTempoBpm))}
          max={Math.max(220, Math.ceil(songTempoBpm))}
          value={tempo}
          onChange={(event) => onTempo(Number(event.target.value))}
          aria-valuetext={`${tempo} beats a minute`}
        />
        <span className="tempo">{tempo} beats/min</span>
      </label>
      {tempo !== Math.round(songTempoBpm) && (
        <button type="button" className="link" onClick={() => onTempo(songTempoBpm)}>
          Song’s speed
        </button>
      )}
      {!player && <span className="hint">No sound output was found.</span>}
    </div>
  )
}
