import type { SongTrack } from '../../../core/types'
import { plural } from '../words'

interface Props {
  tracks: readonly SongTrack[]
  selected: readonly number[]
  onChange: (selected: number[]) => void
}

export default function TrackList({ tracks, selected, onChange }: Props) {
  return (
    <fieldset className="tracks">
      <legend>Parts to include</legend>
      {tracks.map((track) => (
        <label key={track.index} className={track.selectable ? 'choice' : 'choice unavailable'}>
          <input
            type="checkbox"
            checked={selected.includes(track.index)}
            disabled={!track.selectable}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...selected, track.index].sort((a, b) => a - b)
                  : selected.filter((index) => index !== track.index)
              )
            }
          />
          <span className="track">
            <span className="track-name">{track.name || `Part ${track.index + 1}`}</span>
            <span className="hint">{track.selectable ? plural(track.notes.length, 'note') : 'No notes'}</span>
            {track.isDrums && <span className="hint drums">Drums: a music box can’t play these</span>}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
