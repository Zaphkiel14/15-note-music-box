import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { checkGaps } from '../../core/checks'
import { addHole, deleteHole, moveHole, placeGhost, redo, undo, type EditResult } from '../../core/edit'
import { computeLayout } from '../../core/layout'
import { lengthProblem } from '../../core/limits'
import { defaultTrackSelection, MidiParseError, parseMidi } from '../../core/midi'
import { parseProject, ProjectParseError, serializeProject } from '../../core/project'
import { PROJECT_FILE_VERSION, type BoxProfile, type GapReport, type PageLayout, type ParsedSong } from '../../core/types'
import { drawSheet } from '../../print/drawSheet'
import ConfirmDialog, { type Question } from './components/ConfirmDialog'
import FitSummary from './components/FitSummary'
import OpenScreen, { type OpenState } from './components/OpenScreen'
import PlaybackBar from './components/PlaybackBar'
import SettingsPanel from './components/SettingsPanel'
import StripPreview, { type Editing } from './components/StripPreview'
import TrackList from './components/TrackList'
import { baselineOf, fitDoc, isHandEdited, isUnsaved, projectDoc, type Baseline, type Doc } from './document'
import { loadProfile, saveProfile } from './profileStore'
import { longSampleSong, sampleSong } from './sampleData'
import { usePlayer } from './usePlayer'

// Samples are for development. Set VITE_SAMPLE=1 to include them in a build.
const SHOW_SAMPLES = import.meta.env.DEV || import.meta.env['VITE_SAMPLE'] === '1'

type Analysis = { gaps: GapReport; layout: PageLayout } | { error: string }

/** The outcome of saving or exporting, shown above the work. */
type Banner = { kind: 'success' | 'error'; title: string; text: string } | null

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
/** Lets a "working" label paint before something slow blocks the page. */
const paint = () => new Promise((resolve) => setTimeout(resolve, 30))

function analyse(doc: Doc, profile: BoxProfile): Analysis {
  const { holes, ghosts } = doc.history.present
  try {
    // The preview also reaches left-out notes, which the layout never sees.
    const tooLong = lengthProblem([...holes, ...ghosts], profile)
    if (tooLong) return { error: tooLong }
    return { gaps: checkGaps(holes, profile), layout: computeLayout(holes, profile) }
  } catch (error) {
    // core words its errors for the user.
    return { error: message(error) }
  }
}

export default function App() {
  const [doc, setDoc] = useState<Doc | null>(null)
  const [baseline, setBaseline] = useState<Baseline | null>(null)
  const [ownProfile, setOwnProfile] = useState<BoxProfile>(loadProfile)
  /** Box settings from an opened project. They never replace the remembered ones. */
  const [projectProfile, setProjectProfile] = useState<BoxProfile | null>(null)
  const profile = projectProfile ?? ownProfile
  const setProfile = projectProfile ? setProjectProfile : setOwnProfile

  const [open, setOpen] = useState<OpenState>({ status: 'idle' })
  const [settings, setSettings] = useState<'top' | 'spacing' | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [reveal, setReveal] = useState(0)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [banner, setBanner] = useState<Banner>(null)
  const [working, setWorking] = useState<'pdf' | 'save' | null>(null)

  const analysis = useMemo(() => (doc ? analyse(doc, profile) : null), [doc, profile])
  const unsaved = !!doc && !!baseline && isUnsaved(doc, baseline, profile)
  const edited = useMemo(() => !!doc && isHandEdited(doc), [doc])
  const playback = usePlayer(doc?.history.present.holes, profile, doc?.tempoBpm ?? 120)

  useEffect(() => saveProfile(ownProfile), [ownProfile])
  useEffect(() => void window.musicBox?.setUnsavedChanges(unsaved), [unsaved])
  // A "saved" message is stale once the work has changed.
  useEffect(() => setBanner(null), [doc, profile])

  // ---- Opening

  /** A file is on its way: whatever is done to the old song now would be thrown away. */
  const busy = open.status === 'choosing' || open.status === 'reading'

  const show = (next: Doc, fromProject: BoxProfile | null) => {
    playback.stop()
    setDoc(next)
    setProjectProfile(fromProject)
    setBaseline(baselineOf(next, fromProject))
    setSelectedId(null)
    setRefusal(null)
    setReveal(0)
    setOpen({ status: 'idle' })
  }

  /** Asks first when opening something would lose work. */
  const guarded = (action: () => void) => {
    if (!unsaved) return action()
    setQuestion({
      title: 'Discard unsaved changes?',
      body: 'Your changes to this song haven’t been saved. Opening something else will lose them.',
      confirm: 'Discard and open',
      onConfirm: action
    })
  }

  const fail = (error: unknown) => {
    const readable = error instanceof MidiParseError || error instanceof ProjectParseError
    setOpen(
      readable
        ? { status: 'error', message: error.message }
        : {
            status: 'error',
            message: 'Something went wrong while opening it. Try again, or choose a different file.',
            detail: String(error)
          }
    )
  }

  const openFile = async (kind: 'midi' | 'project') => {
    setOpen({ status: 'choosing' })
    let chosen
    try {
      chosen = await (kind === 'midi' ? window.musicBox.openMidi() : window.musicBox.openProject())
    } catch (error) {
      // The bridge rejects with a message written for the user.
      return setOpen({ status: 'error', message: message(error) })
    }
    if (!chosen) return setOpen({ status: 'idle' })
    try {
      setOpen({ status: 'reading' })
      await paint()
      if ('contents' in chosen) {
        const project = parseProject(chosen.contents)
        show(projectDoc(project), project.profile)
      } else {
        const song = parseMidi(chosen.data)
        // Many files carry no title.
        const name = song.name || chosen.fileName.replace(/\.midi?$/i, '')
        show(fitDoc({ ...song, name }, ownProfile, defaultTrackSelection(song), song.tempoBpm), null)
      }
    } catch (error) {
      fail(error)
    }
  }

  const openMidi = () => guarded(() => void openFile('midi'))
  const openProject = () => guarded(() => void openFile('project'))
  const openSample = (which: 'short' | 'long') =>
    guarded(() => {
      const song: ParsedSong = which === 'long' ? longSampleSong : sampleSong
      show(fitDoc(song, ownProfile, defaultTrackSelection(song), song.tempoBpm), null)
    })

  const chooseTracks = (trackIndexes: number[]) => {
    if (!doc) return
    const refit = () => {
      playback.stop()
      setDoc(fitDoc(doc.song, profile, trackIndexes, doc.tempoBpm))
      setSelectedId(null)
      setRefusal(null)
      setReveal(0)
    }
    if (!edited) return refit()
    setQuestion({
      title: 'Discard your hand edits?',
      body: 'Choosing different parts fits the song again from scratch, so the holes you added, moved or removed will be lost.',
      confirm: 'Discard and refit',
      onConfirm: refit
    })
  }

  // ---- Editing

  const docRef = useRef(doc)
  docRef.current = doc
  const profileRef = useRef(profile)
  profileRef.current = profile

  const apply = (edit: (history: Doc['history']) => EditResult): string | null => {
    const current = docRef.current
    if (!current) return null
    const result = edit(current.history)
    if (!result.ok) {
      setRefusal(result.message)
      return null
    }
    setRefusal(null)
    docRef.current = { ...current, history: result.history }
    setDoc(docRef.current)
    return result.holeId
  }

  const step = (move: typeof undo) => {
    const current = docRef.current
    if (!current) return
    const history = move(current.history)
    if (history === current.history) return
    setRefusal(null)
    docRef.current = { ...current, history }
    setDoc(docRef.current)
  }

  const editing: Editing = {
    canUndo: !!doc?.history.past.length,
    canRedo: !!doc?.history.future.length,
    onUndo: () => step(undo),
    onRedo: () => step(redo),
    onAdd: (spot) => apply((history) => addHole(history, profileRef.current, spot)),
    onMove: (id, spot) => apply((history) => moveHole(history, profileRef.current, id, spot)),
    onPlaceGhost: (id, spot) => apply((history) => placeGhost(history, profileRef.current, id, spot)),
    onDelete: (id) => void apply((history) => deleteHole(history, id))
  }

  const select = useCallback((id: string | null) => {
    setSelectedId(id)
    setRefusal(null)
  }, [])

  // ---- Saving and exporting

  const save = async () => {
    if (!doc || working) return
    setWorking('save')
    try {
      const { holes, ghosts } = doc.history.present
      const contents = serializeProject({
        version: PROJECT_FILE_VERSION,
        song: doc.song,
        trackIndexes: doc.trackIndexes,
        profile,
        tempoBpm: doc.tempoBpm,
        fit: { transposition: doc.transposition, counts: doc.counts, holes, ghosts }
      })
      const saved = await window.musicBox.saveProject(contents, `${doc.song.name}.musicbox.json`)
      if (saved) {
        setBaseline(baselineOf(doc, profile))
        setBanner({ kind: 'success', title: 'Project saved', text: `to ${saved.filePath}.` })
      }
    } catch (error) {
      setBanner({ kind: 'error', title: 'The project wasn’t saved.', text: message(error) })
    } finally {
      setWorking(null)
    }
  }

  const exportPdf = async (layout: PageLayout) => {
    if (!doc) return
    setWorking('pdf')
    await paint()
    try {
      const saved = await window.musicBox.savePdf(drawSheet(layout, profile, doc.song.name), `${doc.song.name}.pdf`)
      if (saved) {
        setBanner({
          kind: 'success',
          title: 'PDF saved',
          text: `to ${saved.filePath}. Print it at 100% and check the rulers on page 1 before cutting.`
        })
      }
    } catch (error) {
      setBanner({ kind: 'error', title: 'The PDF wasn’t saved.', text: message(error) })
    } finally {
      setWorking(null)
    }
  }

  // ---- Keyboard shortcuts

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (busy || document.querySelector('dialog[open]')) return
      const target = event.target as Element
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key === 's') void save()
        else if (key === 'o') openProject()
        else if (target.closest('input:not([type=range]), textarea')) return
        else if (key === 'z') step(event.shiftKey ? redo : undo)
        else if (key === 'y') step(redo)
        else return
        event.preventDefault()
      } else if (event.key === ' ' && doc) {
        // Not on a control, so Space still presses buttons. Holes don't need it.
        if (target !== document.body && !target.matches('.scroller, g.mark')) return
        event.preventDefault()
        if (!event.repeat) playback.toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---- Screen

  const dialog = question && <ConfirmDialog question={question} onClose={() => setQuestion(null)} />

  if (!doc || !analysis) {
    return (
      <>
        <OpenScreen
          state={open}
          onOpen={openMidi}
          onOpenProject={openProject}
          onSample={SHOW_SAMPLES ? openSample : undefined}
        />
        {dialog}
      </>
    )
  }

  const { holes, ghosts } = doc.history.present
  const selected = holes.find((h) => h.id === selectedId) ?? ghosts.find((g) => g.id === selectedId)

  return (
    <div className="app">
      <header className="toolbar">
        <div className="title">
          <h1 title={doc.song.name}>{doc.song.name}</h1>
          <span className="unsaved" role="status">
            {busy ? 'Opening a file…' : unsaved && '● Not saved'}
          </span>
        </div>
        <button type="button" onClick={openMidi} disabled={busy}>
          Open MIDI
        </button>
        <button type="button" onClick={openProject} disabled={busy} title="Ctrl+O">
          Open project
        </button>
        <button type="button" onClick={() => setSettings('top')} disabled={busy}>
          Box settings
        </button>
        <button type="button" onClick={() => void save()} disabled={busy || working !== null} title="Ctrl+S">
          {working === 'save' ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || 'error' in analysis || holes.length === 0 || working !== null}
          onClick={() => 'layout' in analysis && void exportPdf(analysis.layout)}
        >
          {working === 'pdf' ? 'Making PDF…' : 'Export PDF'}
        </button>
      </header>

      {!profile.confirmed && (
        <p className="notice">
          <span>
            <strong>Your box isn’t measured yet.</strong> These sizes are guesses, so don’t punch a strip from them.
          </span>
          <button type="button" className="link" onClick={() => setSettings('top')} disabled={busy}>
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
      {banner && (
        <p
          className={banner.kind === 'error' ? 'alert banner' : 'success banner'}
          role={banner.kind === 'error' ? 'alert' : 'status'}
        >
          <span>
            <strong>{banner.title}</strong> {banner.text}
          </span>
          <button type="button" className="link" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </p>
      )}

      <div className="workspace" inert={busy}>
        <aside aria-label="Song">
          <TrackList tracks={doc.song.tracks} selected={doc.trackIndexes} onChange={chooseTracks} />
          {'gaps' in analysis && doc.trackIndexes.length > 0 && (
            <FitSummary
              fit={{ transposition: doc.transposition, counts: doc.counts, holes, ghosts }}
              gaps={analysis.gaps}
              profile={profile}
              edited={edited}
              hasTempoChanges={doc.song.hasTempoChanges}
              onSpacing={(mmPerBeat) => setProfile({ ...profile, mmPerBeat })}
              onShow={(id) => {
                select(id)
                setReveal((n) => n + 1)
              }}
              onSpacingSettings={() => setSettings('spacing')}
            />
          )}
        </aside>

        <main>
          {'error' in analysis ? (
            <div className="blank">
              <div className="alert" role="alert">
                <strong>The strip can’t be drawn.</strong>
                <p>{analysis.error}</p>
                <p>
                  <button type="button" onClick={() => setSettings('top')}>
                    Check box settings
                  </button>
                </p>
              </div>
            </div>
          ) : holes.length === 0 && doc.song.tracks.every((track) => !track.selectable) ? (
            <div className="blank">
              <p>This file has no notes in it, so there’s nothing to punch. Open a different MIDI file.</p>
            </div>
          ) : doc.trackIndexes.length === 0 && holes.length === 0 ? (
            <div className="blank">
              <p>Tick at least one part to see its holes.</p>
            </div>
          ) : (
            <StripPreview
              holes={holes}
              ghosts={ghosts}
              auto={doc.auto}
              transposition={doc.transposition}
              gaps={analysis.gaps}
              layout={analysis.layout}
              profile={profile}
              selectedId={selectedId}
              onSelect={select}
              reveal={reveal}
              editing={editing}
              playback={playback}
              refusal={refusal}
            />
          )}
          <PlaybackBar
            playback={playback}
            tempoBpm={doc.tempoBpm}
            songTempoBpm={doc.song.tempoBpm}
            onTempo={(tempoBpm) => setDoc({ ...doc, tempoBpm })}
            selectedBeat={selected?.beat}
          />
        </main>
      </div>

      {settings && (
        <SettingsPanel
          profile={profile}
          onChange={setProfile}
          onClose={() => setSettings(null)}
          startAtSpacing={settings === 'spacing'}
          onRemember={projectProfile ? () => setOwnProfile(projectProfile) : undefined}
          remembered={projectProfile === ownProfile}
        />
      )}
      {dialog}
    </div>
  )
}
