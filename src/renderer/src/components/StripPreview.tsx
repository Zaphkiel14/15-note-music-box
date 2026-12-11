import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent
} from 'react'
import type { EditState, Spot } from '../../../core/edit'
import type { BoxProfile, GapReport, PageLayout } from '../../../core/types'
import type { Playback } from '../usePlayer'
import { beatLabel, noteName } from '../words'
import HoleMark, { MarkShape, type MarkKind } from './HoleMark'

const TOP_PX = 30
const BOTTOM_PX = 24
const GUTTER_PX = 44
/** Empty paper shown past the end, to add holes on. */
const ROOM_BEATS = 8
/** Pointer travel before a press becomes a drag. */
const DRAG_PX = 4

const SNAPS: [number, string][] = [
  [1, '1 beat'],
  [0.5, '½ beat'],
  [1 / 3, '⅓ beat'],
  [0.25, '¼ beat'],
  [0.125, '⅛ beat']
]

const rounded = (beat: number): number => Math.round(beat * 1e6) / 1e6
const snapTo = (beat: number, step: number): number => rounded(Math.round(beat / step) * step)

interface Mark {
  id: string
  kind: MarkKind
  line: number
  beat: number
  x: number
  y: number
  moved?: 'up' | 'down'
  label: string
}

export interface Editing {
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  /** Each returns the id of the hole, or null when the edit was refused. */
  onAdd: (spot: Spot) => string | null
  onMove: (id: string, spot: Spot) => string | null
  onPlaceGhost: (id: string, spot?: Spot) => string | null
  onDelete: (id: string) => void
}

interface Props {
  holes: EditState['holes']
  ghosts: EditState['ghosts']
  /** The automatic fit, to mark what has been moved by hand. */
  auto: EditState
  transposition: number
  gaps: GapReport
  layout: PageLayout
  profile: BoxProfile
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Changes when something outside asks to bring the selected mark into view. */
  reveal: number
  editing: Editing
  playback: Playback
  /** Why the last edit was refused. */
  refusal: string | null
}

const LEGEND: [MarkKind, string, ('up' | 'down')?][] = [
  ['kept', 'As written'],
  ['octave-shifted', 'Moved an octave', 'up'],
  ['user', 'Added or moved by you'],
  ['ghost', 'Left out']
]

/** Paper, beat lines and note lines: unchanged by selecting, dragging or playing. */
const Paper = memo(function Paper(props: {
  lineYs: number[]
  leadInMm: number
  mmPerBeat: number
  widthMm: number
  lengthMm: number
  printedMm: number
  scale: number
}) {
  const { lineYs, leadInMm, mmPerBeat, widthMm, lengthMm, printedMm, scale } = props
  const px = (value: number) => value / scale
  const beats = Math.floor((lengthMm - leadInMm) / mmPerBeat)
  return (
    <>
      <text className="mat-text" x={px(2)} y={-px(13)} fontSize={px(12)}>
        ◀ This end goes in first
      </text>
      <rect className="paper" x="0" y="0" width={lengthMm} height={widthMm} />
      <rect className="spare" x={printedMm} y="0" width={Math.max(0, lengthMm - printedMm)} height={widthMm} />
      {Array.from({ length: beats + 1 }, (_, beat) => {
        const x = leadInMm + beat * mmPerBeat
        const major = beat % 4 === 0
        return (
          <g key={beat}>
            <line className={major ? 'beat major' : 'beat'} x1={x} x2={x} y1="0" y2={widthMm} />
            {major && (
              <text className="mat-text" x={x} y={widthMm + px(16)} fontSize={px(11)} textAnchor="middle">
                {beat + 1}
              </text>
            )}
          </g>
        )
      })}
      {lineYs.map((y, line) => (
        <line key={line} className="note-line" x1="0" x2={lengthMm} y1={y} y2={y} />
      ))}
    </>
  )
})

export default function StripPreview(props: Props) {
  const { holes, ghosts, auto, transposition, gaps, layout, profile } = props
  const { selectedId, onSelect, reveal, editing, playback, refusal } = props

  const scroller = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const playhead = useRef<SVGLineElement>(null)
  const cursorRef = useRef<SVGGElement>(null)
  const [height, setHeight] = useState(400)
  const [zoom, setZoom] = useState(1)
  const [adding, setAdding] = useState(false)
  const [snap, setSnap] = useState(0.25)
  /** Where the next added hole will land, in add mode. */
  const [cursor, setCursor] = useState<Spot | null>(null)
  const [drag, setDrag] = useState<{ id: string; spot: Spot } | null>(null)
  const press = useRef<{ id: string | null; x: number; y: number; dragging: boolean } | null>(null)
  /** A mark to bring into view and focus, once it has been drawn. */
  const [wanted, setWanted] = useState<{ id: string } | null>(null)
  const [focusCursor, setFocusCursor] = useState(0)

  useLayoutEffect(() => {
    const element = scroller.current!
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Fit the paper to the space, keeping holes large enough to read.
  const fitted = Math.min(11, Math.max(5, (height - TOP_PX - BOTTOM_PX - 18) / profile.paperWidthMm))
  const scale = fitted * zoom
  const px = (value: number) => value / scale

  const count = profile.pitches.length
  const spacing = profile.lineSpanMm / (count - 1)
  const radius = profile.holeDiameterMm / 2
  const { leadInMm } = layout
  const { mmPerBeat, paperWidthMm } = profile
  const lineYs = useMemo(() => {
    const first = layout.pages[0]!.sections[0]!
    return first.lineYsMm.map((y) => y - first.yMm)
  }, [layout])
  const xOf = useCallback((beat: number) => leadInMm + beat * mmPerBeat, [leadInMm, mmPerBeat])

  // A left-out note can come after the last hole, past the end of the printed strip.
  const lastGhost = ghosts.reduce((max, ghost) => Math.max(max, ghost.beat), 0)
  const lengthMm = Math.max(layout.totalLengthMm, xOf(lastGhost) + leadInMm) + ROOM_BEATS * mmPerBeat

  const marks = useMemo<Mark[]>(() => {
    const tooClose = new Set(gaps.warnings.map((warning) => warning.holeIds[1]))
    const fittedHoles = new Map(auto.holes.map((hole) => [hole.id, hole]))
    const holeMarks: Mark[] = holes.map((hole) => {
      const pitch = profile.pitches[hole.line]!
      const before = fittedHoles.get(hole.id)
      const byHand = !before || before.line !== hole.line || before.beat !== hole.beat
      let kind: MarkKind = hole.origin
      let moved: 'up' | 'down' | undefined
      let how = 'as written'
      if (byHand) {
        kind = 'user'
        how = hole.origin === 'user' ? 'added by you' : 'moved by you'
      } else if (hole.origin === 'octave-shifted' && hole.originalPitch !== null) {
        moved = pitch > hole.originalPitch + transposition ? 'up' : 'down'
        how = `moved ${moved} an octave`
      }
      const warned = tooClose.has(hole.id) ? ', too close to the one before' : ''
      return {
        id: hole.id,
        kind,
        line: hole.line,
        beat: hole.beat,
        x: xOf(hole.beat),
        y: lineYs[hole.line]!,
        moved,
        label: `${noteName(pitch)}, ${beatLabel(hole.beat)}, ${how}${warned}`
      }
    })
    const ghostMarks: Mark[] = ghosts.map((ghost) => {
      // Drawn between two lines when the pitch falls between them.
      const near = profile.pitches[ghost.nearestLine]!
      const other = ghost.nearestLine + (ghost.transposedPitch > near ? 1 : -1)
      const between = ghost.transposedPitch !== near && other >= 0 && other < count
      const nearY = lineYs[ghost.nearestLine]!
      return {
        id: ghost.id,
        kind: 'ghost',
        line: ghost.nearestLine,
        beat: ghost.beat,
        x: xOf(ghost.beat),
        y: between ? (nearY + lineYs[other]!) / 2 : nearY,
        label: `${noteName(ghost.transposedPitch)}, ${beatLabel(ghost.beat)}, left out: your box has no line for it`
      }
    })
    return [...holeMarks, ...ghostMarks].sort((a, b) => a.beat - b.beat || b.y - a.y)
  }, [holes, ghosts, auto, transposition, gaps, profile, count, xOf, lineYs])

  const current = marks.find((mark) => mark.id === selectedId)
  const tabId = current?.id ?? marks[0]?.id

  // Event handlers stay the same objects, so that 500 marks don't all redraw.
  const latest = useRef({ marks, scale, editing, snap, profile, xOf })
  latest.current = { marks, scale, editing, snap, profile, xOf }

  /** Scrolls so that a position along the strip is on screen. */
  const showX = useCallback((x: number) => {
    const element = scroller.current!
    const at = x * latest.current.scale + GUTTER_PX
    const left = element.scrollLeft
    if (at < left + GUTTER_PX + 24 || at > left + element.clientWidth - 24) {
      element.scrollLeft = at - element.clientWidth / 2
    }
  }, [])

  const focusMark = useCallback((id: string) => {
    scroller.current
      ?.querySelector<SVGGElement>(`[data-id="${CSS.escape(id)}"]`)
      ?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const mark = wanted && latest.current.marks.find((m) => m.id === wanted.id)
    if (!mark) return
    showX(mark.x)
    focusMark(mark.id)
  }, [wanted, showX, focusMark])

  // Only an outside request moves focus here, so this watches `reveal` alone.
  useEffect(() => {
    if (reveal > 0 && selectedId) setWanted({ id: selectedId })
  }, [reveal])

  useEffect(() => {
    if (focusCursor) cursorRef.current?.focus({ preventScroll: true })
  }, [focusCursor])

  const follow = (id: string | null) => {
    if (!id) return
    onSelect(id)
    setWanted({ id })
  }

  const remove = (id: string) => {
    const index = marks.findIndex((mark) => mark.id === id)
    const neighbour = marks[index + 1] ?? marks[index - 1]
    editing.onDelete(id)
    follow(neighbour?.id ?? null)
  }

  // Delete works however the hole was selected, with the mouse or the keyboard.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      if (document.querySelector('dialog[open]') || (event.target as Element).closest('input, select, textarea')) return
      // Inert while another file is loading, but this listener is on the window.
      if (svg.current!.closest('[inert]')) return
      if (!current || current.kind === 'ghost') return
      event.preventDefault()
      remove(current.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onMarkKey = useCallback(
    (event: KeyboardEvent<SVGGElement>, id: string) => {
      const { marks: all, editing: edit, snap: step, profile: box } = latest.current
      const index = all.findIndex((mark) => mark.id === id)
      const from = all[index]
      if (!from || event.ctrlKey || event.altKey) return
      const visualUp = box.lowNoteEdge === 'bottom' ? 1 : -1

      if (event.shiftKey && event.key.startsWith('Arrow') && from.kind !== 'ghost') {
        event.preventDefault()
        const lines = event.key === 'ArrowUp' ? visualUp : event.key === 'ArrowDown' ? -visualUp : 0
        const beats = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0
        const moved = edit.onMove(id, { line: from.line + lines, beat: rounded(from.beat + beats) })
        if (moved) setWanted({ id: moved })
        return
      }

      let next: Mark | undefined
      if (event.key === 'ArrowRight') next = all[index + 1]
      else if (event.key === 'ArrowLeft') next = all[index - 1]
      else if (event.key === 'Home') next = all[0]
      else if (event.key === 'End') next = all[all.length - 1]
      else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const direction = event.key === 'ArrowUp' ? -1 : 1
        next = all
          .filter((mark) => (mark.y - from.y) * direction > 0.01)
          .sort(
            (a, b) =>
              Math.abs(a.beat - from.beat) - Math.abs(b.beat - from.beat) ||
              Math.abs(a.y - from.y) - Math.abs(b.y - from.y)
          )[0]
      } else if (event.key === 'Enter' && from.kind === 'ghost') {
        event.preventDefault()
        const placed = edit.onPlaceGhost(id)
        if (placed) {
          onSelect(placed)
          setWanted({ id: placed })
        }
        return
      } else if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      if (!next) return
      showX(next.x)
      focusMark(next.id)
    },
    [showX, focusMark, onSelect]
  )

  /** Pointer position in paper millimetres. */
  const paperPoint = (event: PointerEvent) => {
    const box = svg.current!.getBoundingClientRect()
    return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top - TOP_PX) / scale }
  }

  /** The line and snapped beat under the pointer, or null away from the note lines. */
  const spotAt = (event: PointerEvent): Spot | null => {
    const { x, y } = paperPoint(event)
    let line = 0
    lineYs.forEach((lineY, i) => {
      if (Math.abs(lineY - y) < Math.abs(lineYs[line]! - y)) line = i
    })
    if (Math.abs(lineYs[line]! - y) > spacing) return null
    return { line, beat: snapTo((x - leadInMm) / mmPerBeat, snap) }
  }

  const onMarkPointerDown = useCallback(
    (event: PointerEvent<SVGGElement>, id: string) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      press.current = { id, x: event.clientX, y: event.clientY, dragging: false }
      svg.current!.setPointerCapture(event.pointerId)
      onSelect(id)
      focusMark(id)
    },
    [onSelect, focusMark]
  )

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return
    press.current = { id: null, x: event.clientX, y: event.clientY, dragging: false }
  }

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const down = press.current
    if (down?.id) {
      if (!down.dragging && Math.hypot(event.clientX - down.x, event.clientY - down.y) < DRAG_PX) return
      down.dragging = true
      const element = scroller.current!
      const edge = element.getBoundingClientRect()
      if (event.clientX > edge.right - 30) element.scrollLeft += 14
      if (event.clientX < edge.left + GUTTER_PX + 30) element.scrollLeft -= 14
      const spot = spotAt(event)
      setDrag(spot && { id: down.id, spot })
    } else if (adding) {
      const spot = spotAt(event)
      if (spot?.line !== cursor?.line || spot?.beat !== cursor?.beat) setCursor(spot)
    }
  }

  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const down = press.current
    press.current = null
    setDrag(null)
    if (!down) return
    const travelled = Math.hypot(event.clientX - down.x, event.clientY - down.y)

    if (down.id) {
      const spot = down.dragging ? spotAt(event) : null
      if (!spot) return
      const ghost = ghosts.some((candidate) => candidate.id === down.id)
      follow(ghost ? editing.onPlaceGhost(down.id, spot) : editing.onMove(down.id, spot))
      return
    }
    // A press that travelled was a scroll or a slip, not a click.
    if (travelled >= DRAG_PX) return
    const point = paperPoint(event)
    if (point.y > paperWidthMm) {
      // The beat numbers below the paper start playback from there.
      playback.playFrom(Math.max(0, snapTo((point.x - leadInMm) / mmPerBeat, 1)))
      return
    }
    const spot = spotAt(event)
    if (adding && spot) {
      const added = editing.onAdd(spot)
      if (added) onSelect(added)
    } else if (!adding) {
      onSelect(null)
    }
  }

  const cancelPress = () => {
    press.current = null
    setDrag(null)
  }

  // ---- Add mode.

  const toggleAdding = (byKeyboard: boolean) => {
    if (adding) {
      setAdding(false)
      setCursor(null)
      return
    }
    setAdding(true)
    const element = scroller.current!
    const leftBeat = snapTo(Math.max(0, (element.scrollLeft / scale - leadInMm) / mmPerBeat + 1), snap)
    setCursor(current ? { line: current.line, beat: current.beat } : { line: Math.floor(count / 2), beat: leftBeat })
    if (byKeyboard) setFocusCursor((n) => n + 1)
  }

  const onCursorKey = (event: KeyboardEvent<SVGGElement>) => {
    if (!cursor || event.ctrlKey || event.altKey) return
    const visualUp = profile.lowNoteEdge === 'bottom' ? 1 : -1
    let { line, beat } = cursor
    if (event.key === 'ArrowRight') beat += snap
    else if (event.key === 'ArrowLeft') beat = Math.max(0, beat - snap)
    else if (event.key === 'ArrowUp') line += visualUp
    else if (event.key === 'ArrowDown') line -= visualUp
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const added = editing.onAdd(cursor)
      if (added) onSelect(added)
      return
    } else if (event.key === 'Escape') {
      toggleAdding(false)
      return
    } else return
    event.preventDefault()
    const next = { line: Math.min(count - 1, Math.max(0, line)), beat: rounded(beat) }
    setCursor(next)
    showX(xOf(next.beat))
  }

  // ---- Playhead, moved directly so that playing doesn't redraw the strip.
  const { player, status, moved } = playback
  useEffect(() => {
    const element = playhead.current!
    if (!player) return
    let frame = 0
    const draw = () => {
      const { xOf: at, scale: pxPerMm } = latest.current
      const beat = player.currentBeat()
      const x = at(beat)
      element.setAttribute('transform', `translate(${x} 0)`)
      element.style.display = player.status === 'stopped' && beat === 0 ? 'none' : ''
      if (player.status !== 'playing') return
      const view = scroller.current!
      const onScreen = x * pxPerMm + GUTTER_PX - view.scrollLeft
      if (onScreen > view.clientWidth * 0.7 || onScreen < GUTTER_PX) {
        view.scrollLeft = x * pxPerMm + GUTTER_PX - view.clientWidth * 0.25
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [player, status, moved, xOf, scale])

  const byId = new Map(marks.map((mark) => [mark.id, mark]))
  const viewTop = -px(TOP_PX)
  const viewHeight = paperWidthMm + px(TOP_PX + BOTTOM_PX)
  const preview = drag?.spot ?? (adding ? cursor : null)
  const previewText = preview && `${noteName(profile.pitches[preview.line]!)}, ${beatLabel(preview.beat)}`

  const occupied =
    !!preview && holes.some((h) => h.id !== drag?.id && h.line === preview.line && Math.abs(h.beat - preview.beat) < 1e-6)

  let message = current?.label ?? 'Click a hole to select it, drag to move it. Click a beat number to play from there.'
  if (adding) {
    message = !previewText
      ? 'Click on a note line to add a hole.'
      : occupied
        ? `There is already a hole at ${previewText}`
        : `Add a hole at ${previewText}`
  }
  if (drag) message = `Move to ${previewText}`

  return (
    <section className="preview" aria-label="Strip preview">
      <div className="preview-bar">
        <div className="tools" role="toolbar" aria-label="Editing">
          <button type="button" aria-pressed={adding} onClick={(event) => toggleAdding(event.detail === 0)}>
            + Add holes
          </button>
          <label>
            Snap
            <select value={snap} onChange={(event) => setSnap(Number(event.target.value))}>
              {SNAPS.map(([value, text]) => (
                <option key={text} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={!editing.canUndo} onClick={editing.onUndo} title="Ctrl+Z">
            Undo
          </button>
          <button type="button" disabled={!editing.canRedo} onClick={editing.onRedo} title="Ctrl+Y">
            Redo
          </button>
          {current?.kind === 'ghost' ? (
            <button type="button" onClick={() => follow(editing.onPlaceGhost(current.id))}>
              Punch it on {noteName(profile.pitches[current.line]!)}
            </button>
          ) : (
            <button type="button" disabled={!current} onClick={() => current && remove(current.id)} title="Delete key">
              Delete hole
            </button>
          )}
        </div>
        <div className="zoom">
          <button type="button" aria-label="Zoom out" disabled={zoom <= 0.6} onClick={() => setZoom(zoom / 1.25)}>
            −
          </button>
          <button type="button" aria-label="Zoom in" disabled={zoom >= 1.9} onClick={() => setZoom(zoom * 1.25)}>
            +
          </button>
        </div>
      </div>
      <ul className="legend" aria-label="What the marks mean">
        {LEGEND.map(([kind, text, direction]) => (
          <li key={kind}>
            <svg viewBox="-9 -9 18 18" width="14" height="14" aria-hidden="true">
              <MarkShape kind={kind} r={8} moved={direction} />
            </svg>
            {text}
          </li>
        ))}
        <li>
          <svg viewBox="-14 -9 28 18" width="22" height="14" aria-hidden="true">
            <rect className="gap-outline" x="-12" y="-7" width="24" height="14" rx="7" />
          </svg>
          Too close
        </li>
      </ul>

      <div className="scroller" ref={scroller} tabIndex={0} role="region" aria-label="Paper strip, scrolls sideways">
        <div className="strip-row">
          <svg
            className="gutter"
            width={GUTTER_PX}
            height={viewHeight * scale}
            viewBox={`0 ${viewTop} ${px(GUTTER_PX)} ${viewHeight}`}
            aria-hidden="true"
          >
            {profile.pitches.map((pitch, line) => (
              <text
                key={line}
                x={px(GUTTER_PX - 8)}
                y={lineYs[line]!}
                fontSize={Math.min(px(12), spacing * 0.98)}
                textAnchor="end"
                dominantBaseline="central"
              >
                {noteName(pitch)}
              </text>
            ))}
          </svg>

          <svg
            ref={svg}
            className={adding ? 'strip adding' : 'strip'}
            width={lengthMm * scale}
            height={viewHeight * scale}
            viewBox={`0 ${viewTop} ${lengthMm} ${viewHeight}`}
            role="group"
            aria-label="Holes. Arrow keys move between them. Shift and arrow keys move the selected hole."
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={cancelPress}
            onPointerLeave={() => adding && document.activeElement !== cursorRef.current && setCursor(null)}
          >
            <Paper
              lineYs={lineYs}
              leadInMm={leadInMm}
              mmPerBeat={mmPerBeat}
              widthMm={paperWidthMm}
              lengthMm={lengthMm}
              printedMm={layout.totalLengthMm}
              scale={scale}
            />
            <rect className="seek" x="0" y={paperWidthMm} width={lengthMm} height={px(BOTTOM_PX)}>
              <title>Play from this beat</title>
            </rect>

            {gaps.warnings.map((warning) => {
              const first = byId.get(warning.holeIds[0])
              const second = byId.get(warning.holeIds[1])
              if (!first || !second) return null
              const pad = radius + px(3)
              return (
                <g key={warning.holeIds.join()}>
                  <rect
                    className="gap-outline"
                    x={first.x - pad}
                    y={first.y - pad}
                    width={second.x - first.x + pad * 2}
                    height={pad * 2}
                    rx={pad}
                  />
                  <text className="gap-flag" x={(first.x + second.x) / 2} y={-px(2)} fontSize={px(12)} textAnchor="middle">
                    ▼
                  </text>
                </g>
              )
            })}

            {marks.map((mark) => (
              <HoleMark
                key={mark.id}
                id={mark.id}
                kind={mark.kind}
                x={mark.x}
                y={mark.y}
                r={mark.kind === 'ghost' ? radius * 1.2 : radius}
                moved={mark.moved}
                label={mark.label}
                selected={mark.id === selectedId}
                tabbable={mark.id === tabId}
                onSelect={onSelect}
                onKeyDown={onMarkKey}
                onPointerDown={onMarkPointerDown}
              />
            ))}

            {preview && (
              <g
                ref={cursorRef}
                className={occupied ? 'cursor occupied' : 'cursor'}
                transform={`translate(${xOf(preview.beat)} ${lineYs[preview.line]!})`}
                role="button"
                tabIndex={adding ? 0 : -1}
                aria-label={`New hole at ${previewText}. Arrow keys move it, Enter adds it, Escape stops adding.`}
                onKeyDown={onCursorKey}
              >
                <circle r={radius} />
                <path d={`M${-radius * 2} 0H${radius * 2}M0 ${-radius * 2}V${radius * 2}`} />
              </g>
            )}
            <line ref={playhead} className="playhead" x1="0" x2="0" y1={-px(6)} y2={paperWidthMm + px(4)} />
          </svg>
        </div>
      </div>

      <p className="readout">
        <span role="status">
          {refusal && <strong className="refusal">{refusal} </strong>}
          {/* A refusal already says the spot is taken. */}
          {!(refusal && adding && occupied) && message}
        </span>
        <span>Strip length {Math.ceil(layout.totalLengthMm / 10)} cm</span>
      </p>
    </section>
  )
}
