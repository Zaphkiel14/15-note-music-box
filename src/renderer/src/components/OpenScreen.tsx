export type OpenState =
  | { status: 'idle' }
  | { status: 'choosing' }
  | { status: 'reading' }
  | { status: 'error'; message: string; detail?: string }

interface Props {
  state: OpenState
  onOpen: () => void
  onOpenProject: () => void
  /** Undefined hides the sample buttons (released app). */
  onSample?: (which: 'short' | 'long') => void
}

const HOLES = [[20, 40], [44, 40], [68, 8], [92, 8], [116, 16], [140, 16], [164, 8], [200, 24], [220, 32]]

export default function OpenScreen({ state, onOpen, onOpenProject, onSample }: Props) {
  const busy = state.status === 'choosing' || state.status === 'reading'
  return (
    <main className="open">
      <svg className="open-strip" viewBox="-10 -10 260 68" aria-hidden="true">
        <rect x="-10" y="-10" width="260" height="68" rx="6" fill="var(--mat)" />
        <rect x="0" y="0" width="240" height="48" fill="#fff" />
        {[8, 16, 24, 32, 40].map((y) => (
          <line key={y} x1="0" x2="240" y1={y} y2={y} stroke="#8a949c" strokeWidth="0.6" />
        ))}
        {HOLES.map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="4" fill="#172026" />
        ))}
      </svg>
      <h1>Make a punch strip from a song</h1>
      <p className="lead">Open a MIDI file to see where to punch the holes for your 15-note music box.</p>

      {state.status === 'error' && (
        <div className="alert" role="alert">
          <strong>The file didn’t open.</strong>
          <p>{state.message}</p>
          {state.detail && (
            <details>
              <summary>Technical details</summary>
              <p>{state.detail}</p>
            </details>
          )}
        </div>
      )}

      <button type="button" className="primary large" onClick={onOpen} disabled={busy} autoFocus>
        {state.status === 'error' ? 'Choose another file' : 'Open a MIDI file'}
      </button>

      <p className="reopen">
        <button type="button" className="link" onClick={onOpenProject} disabled={busy}>
          Open a saved project
        </button>
      </p>

      <p className="status" role="status">
        {state.status === 'choosing' && 'Waiting for you to choose a file…'}
        {state.status === 'reading' && (
          <>
            <span className="spinner" aria-hidden="true" /> Reading the song…
          </>
        )}
      </p>

      {onSample && (
        <p className="samples">
          No file to hand?{' '}
          <button type="button" className="link" onClick={() => onSample('short')}>
            Try the sample song
          </button>{' '}
          or{' '}
          <button type="button" className="link" onClick={() => onSample('long')}>
            a long one
          </button>
        </p>
      )}
    </main>
  )
}
