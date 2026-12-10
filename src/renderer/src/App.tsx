import { useMemo, useState } from 'react'
import { DEFAULT_BOX_PROFILE } from '../../core/boxProfile'
import { checkGaps } from '../../core/checks'
import { fitSong } from '../../core/fit'
import { defaultTrackSelection, MidiParseError, parseMidi } from '../../core/midi'
import type { BoxProfile, FitResult, GapReport, ParsedSong } from '../../core/types'
import FitSummary from './components/FitSummary'
import OpenScreen, { type OpenState } from './components/OpenScreen'
import PlaybackBar from './components/PlaybackBar'
import SettingsPanel from './components/SettingsPanel'
import StripPreview from './components/StripPreview'
import TrackList from './components/TrackList'
import { longSampleSong, sampleSong } from './sampleData'

// Samples are for development. Set VITE_SAMPLE=1 to include them in a build.
const SHOW_SAMPLES = import.meta.env.DEV || import.meta.env['VITE_SAMPLE'] === '1'

interface Loaded {
  song: ParsedSong
  trackIndexes: number[]
}

type Analysis = { fit: FitResult; gaps: GapReport } | { error: string }

function analyse({ song, trackIndexes }: Loaded, profile: BoxProfile): Analysis {
  try {
    const fit = fitSong(song, profile, { trackIndexes })
    return { fit, gaps: checkGaps(fit.holes, profile) }
  } catch (error) {
    return { error: String(error) }
  }
}

export default function App() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [open, setOpen] = useState<OpenState>({ status: 'idle' })
  const [profile, setProfile] = useState<BoxProfile>({ ...DEFAULT_BOX_PROFILE })
  const [settings, setSettings] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [reveal, setReveal] = useState(0)

  const analysis = useMemo(() => (loaded ? analyse(loaded, profile) : null), [loaded, profile])

  const load = (song: ParsedSong, trackIndexes: number[]) => {
    setLoaded({ song, trackIndexes })
    setSelectedId(null)
    setReveal(0)
    setOpen({ status: 'idle' })
  }

  const openFile = async () => {
    setOpen({ status: 'choosing' })
    let file
    try {
      file = await window.musicBox.openMidi()
    } catch (error) {
      // The bridge rejects with a message written for the user.
      return setOpen({ status: 'error', message: error instanceof Error ? error.message : String(error) })
    }
    if (!file) return setOpen({ status: 'idle' })
    try {
      setOpen({ status: 'reading' })
      // Let the message paint before parsing blocks the page.
      await new Promise((resolve) => setTimeout(resolve, 30))
      const song = parseMidi(file.data)
      // Many files carry no title.
      const name = song.name || file.fileName.replace(/\.midi?$/i, '')
      load({ ...song, name }, defaultTrackSelection(song))
    } catch (error) {
      setOpen(
        error instanceof MidiParseError
          ? { status: 'error', message: error.message }
          : {
              status: 'error',
              message: 'Something went wrong while opening it. Try again, or choose a different file.',
              detail: String(error)
            }
      )
    }
  }

  const openSample = (which: 'short' | 'long') => {
    const song = which === 'long' ? longSampleSong : sampleSong
    load(song, defaultTrackSelection(song))
  }

  if (!loaded || !analysis) {
    return <OpenScreen state={open} onOpen={openFile} onSample={SHOW_SAMPLES ? openSample : undefined} />
  }

  const busy = open.status === 'choosing' || open.status === 'reading'

  return (
    <div className="app">
      <header className="toolbar">
        <h1 title={loaded.song.name}>{loaded.song.name}</h1>
        <button type="button" onClick={openFile} disabled={busy}>
          {busy ? 'Opening…' : 'Open another'}
        </button>
        <button type="button" onClick={() => setSettings(true)}>
          Music box settings
        </button>
        <button type="button" disabled title="Not available yet">
          Save
        </button>
        <button type="button" className="primary" disabled title="Not available yet">
          Export PDF
        </button>
      </header>

      {!profile.confirmed && (
        <p className="notice">
          <span>
            <strong>Your box isn’t measured yet.</strong> These sizes are guesses, so don’t punch a
            strip from them.
          </span>
          <button type="button" className="link" onClick={() => setSettings(true)}>
            Enter measurements
          </button>
        </p>
      )}
      {open.status === 'error' && (
        <p className="alert banner" role="alert">
          <span>
            <strong>That file didn’t open.</strong> {open.message}
          </span>
          <button type="button" className="link" onClick={() => setOpen({ status: 'idle' })}>
            Dismiss
          </button>
        </p>
      )}

      <div className="workspace">
        <aside aria-label="Song">
          <TrackList
            tracks={loaded.song.tracks}
            selected={loaded.trackIndexes}
            onChange={(trackIndexes) => {
              setLoaded({ ...loaded, trackIndexes })
              setSelectedId(null)
              setReveal(0)
            }}
          />
          {'fit' in analysis && loaded.trackIndexes.length > 0 && (
            <FitSummary
              fit={analysis.fit}
              gaps={analysis.gaps}
              profile={profile}
              hasTempoChanges={loaded.song.hasTempoChanges}
              onSpacing={(mmPerBeat) => setProfile({ ...profile, mmPerBeat })}
              onShow={(id) => {
                setSelectedId(id)
                setReveal((n) => n + 1)
              }}
            />
          )}
        </aside>

        <main>
          {'error' in analysis ? (
            <div className="blank">
              <div className="alert" role="alert">
                <strong>The strip couldn’t be worked out.</strong>
                <p>Try different parts, or open another file.</p>
                <details>
                  <summary>Technical details</summary>
                  <p>{analysis.error}</p>
                </details>
              </div>
            </div>
          ) : analysis.fit.holes.length + analysis.fit.ghosts.length === 0 ? (
            <div className="blank">
              <p>
                {loaded.trackIndexes.length === 0
                  ? 'Tick at least one part to see its holes.'
                  : 'The ticked parts have no notes to punch.'}
              </p>
            </div>
          ) : (
            <StripPreview
              fit={analysis.fit}
              gaps={analysis.gaps}
              profile={profile}
              selectedId={selectedId}
              onSelect={setSelectedId}
              reveal={reveal}
            />
          )}
          <PlaybackBar tempoBpm={loaded.song.tempoBpm} />
        </main>
      </div>

      {settings && (
        <SettingsPanel profile={profile} onChange={setProfile} onClose={() => setSettings(false)} />
      )}
    </div>
  )
}
