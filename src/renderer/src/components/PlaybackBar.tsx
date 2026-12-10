// Placeholder for step 6.
export default function PlaybackBar({ tempoBpm }: { tempoBpm: number }) {
  return (
    <div className="playback" role="group" aria-label="Listen">
      <button type="button" disabled>
        ▶ Play
      </button>
      <button type="button" disabled>
        ■ Stop
      </button>
      <label>
        Speed
        <input type="range" min="40" max="220" value={Math.round(tempoBpm)} disabled readOnly />
        <span>{Math.round(tempoBpm)} beats a minute</span>
      </label>
      <span className="hint">Listening isn’t ready yet.</span>
    </div>
  )
}
