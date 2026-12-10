import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { computeLayout } from '../../../core/layout'
import type { BoxProfile, FitResult, GapReport } from '../../../core/types'
import { beatLabel, noteName } from '../words'
import HoleMark, { MarkShape, type MarkKind } from './HoleMark'

const TOP_PX = 30
const BOTTOM_PX = 22
const GUTTER_PX = 44

interface Mark {
  id: string
  kind: MarkKind
  beat: number
  x: number
  y: number
  moved?: 'up' | 'down'
  label: string
}

interface Props {
  fit: FitResult
  gaps: GapReport
  profile: BoxProfile
  selectedId: string | null
  onSelect: (id: string) => void
  /** Changes when something outside asks to bring the selected mark into view. */
  reveal: number
}

const LEGEND: [MarkKind, string, ('up' | 'down')?][] = [
  ['kept', 'As written'],
  ['octave-shifted', 'Moved an octave (arrow shows which way)', 'up'],
  ['user', 'Added by you'],
  ['ghost', 'Left out, not punched']
]

export default function StripPreview({ fit, gaps, profile, selectedId, onSelect, reveal }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(400)
  const [zoom, setZoom] = useState(1)

  useLayoutEffect(() => {
    const element = scroller.current!
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Fit the paper to the space, keeping holes large enough to read.
  const fitted = Math.min(11, Math.max(5, (height - TOP_PX - BOTTOM_PX - 24) / profile.paperWidthMm))
  const scale = fitted * zoom
  const px = (value: number) => value / scale

  const spacing = profile.lineSpanMm / (profile.pitches.length - 1)
  const radius = profile.holeDiameterMm / 2
  const layout = useMemo(() => computeLayout(fit.holes, profile), [fit.holes, profile])
  const { leadInMm } = layout
  const lineYs = useMemo(() => {
    const first = layout.pages[0]!.sections[0]!
    return first.lineYsMm.map((y) => y - first.yMm)
  }, [layout])
  const xOf = useCallback(
    (beat: number) => leadInMm + beat * profile.mmPerBeat,
    [leadInMm, profile.mmPerBeat]
  )

  // A left-out note can come after the last hole, past the end of the printed strip.
  const lastGhost = Math.max(0, ...fit.ghosts.map((ghost) => ghost.beat))
  const lengthMm = Math.max(layout.totalLengthMm, xOf(lastGhost) + leadInMm)
  const beats = Math.floor((lengthMm - leadInMm) / profile.mmPerBeat)

  const marks = useMemo<Mark[]>(() => {
    const tooClose = new Set(gaps.warnings.map((warning) => warning.holeIds[1]))
    const holes: Mark[] = fit.holes.map((hole) => {
      const pitch = profile.pitches[hole.line]!
      let moved: 'up' | 'down' | undefined
      let how = 'as written'
      if (hole.origin === 'user') how = 'added by you'
      if (hole.origin === 'octave-shifted' && hole.originalPitch !== null) {
        moved = pitch > hole.originalPitch + fit.transposition ? 'up' : 'down'
        how = `moved ${moved} an octave`
      }
      const warned = tooClose.has(hole.id) ? ', too close to the one before' : ''
      return {
        id: hole.id,
        kind: hole.origin,
        beat: hole.beat,
        x: xOf(hole.beat),
        y: lineYs[hole.line]!,
        moved,
        label: `${noteName(pitch)}, ${beatLabel(hole.beat)}, ${how}${warned}`
      }
    })
    const ghosts: Mark[] = fit.ghosts.map((ghost) => {
      // Drawn between two lines when the pitch falls between them.
      const near = profile.pitches[ghost.nearestLine]!
      const other = ghost.nearestLine + (ghost.transposedPitch > near ? 1 : -1)
      const between = ghost.transposedPitch !== near && other >= 0 && other < profile.pitches.length
      const nearY = lineYs[ghost.nearestLine]!
      return {
        id: ghost.id,
        kind: 'ghost',
        beat: ghost.beat,
        x: xOf(ghost.beat),
        y: between ? (nearY + lineYs[other]!) / 2 : nearY,
        label: `${noteName(ghost.transposedPitch)}, ${beatLabel(ghost.beat)}, left out: your box has no line for it`
      }
    })
    return [...holes, ...ghosts].sort((a, b) => a.beat - b.beat || b.y - a.y)
  }, [fit, gaps, profile, xOf, lineYs])

  const marksRef = useRef(marks)
  marksRef.current = marks
  const current = marks.find((mark) => mark.id === selectedId)
  const tabId = current?.id ?? marks[0]?.id

  const scaleRef = useRef(scale)
  scaleRef.current = scale

  /** Scrolls a mark into view, clear of the note names, then focuses it. */
  const goTo = useCallback((mark: Mark) => {
    const element = scroller.current!
    const x = mark.x * scaleRef.current + GUTTER_PX
    const left = element.scrollLeft
    if (x < left + GUTTER_PX + 24 || x > left + element.clientWidth - 24) {
      element.scrollLeft = x - element.clientWidth / 2
    }
    element
      .querySelector<SVGGElement>(`[data-id="${CSS.escape(mark.id)}"]`)
      ?.focus({ preventScroll: true })
  }, [])

  // Only an outside request moves focus here, so this watches `reveal` alone.
  useEffect(() => {
    const mark = marksRef.current.find((m) => m.id === selectedId)
    if (mark && reveal > 0) goTo(mark)
  }, [reveal])

  // Arrow keys: left and right step through time, up and down jump between lines.
  const onKeyDown = useCallback(
    (event: KeyboardEvent<SVGGElement>, id: string) => {
      const all = marksRef.current
      const index = all.findIndex((mark) => mark.id === id)
      const from = all[index]
      if (!from) return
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
      } else if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      if (next) goTo(next)
    },
    [goTo]
  )

  const byId = new Map(marks.map((mark) => [mark.id, mark]))
  const viewTop = -px(TOP_PX)
  const viewHeight = profile.paperWidthMm + px(TOP_PX + BOTTOM_PX)

  return (
    <section className="preview" aria-label="Strip preview">
      <div className="preview-bar">
        <ul className="legend" aria-label="What the marks mean">
          {LEGEND.map(([kind, text, moved]) => (
            <li key={kind}>
              <svg viewBox="-9 -9 18 18" width="16" height="16" aria-hidden="true">
                <MarkShape kind={kind} r={8} moved={moved} />
              </svg>
              {text}
            </li>
          ))}
          <li>
            <svg viewBox="-14 -9 28 18" width="24" height="16" aria-hidden="true">
              <rect className="gap-outline" x="-12" y="-7" width="24" height="14" rx="7" />
            </svg>
            Too close
          </li>
        </ul>
        <div className="zoom">
          <button type="button" aria-label="Zoom out" disabled={zoom <= 0.6} onClick={() => setZoom(zoom / 1.25)}>
            −
          </button>
          <button type="button" aria-label="Zoom in" disabled={zoom >= 1.9} onClick={() => setZoom(zoom * 1.25)}>
            +
          </button>
        </div>
      </div>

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
            className="strip"
            width={lengthMm * scale}
            height={viewHeight * scale}
            viewBox={`0 ${viewTop} ${lengthMm} ${viewHeight}`}
            role="group"
            aria-label="Holes. Arrow keys move between them."
          >
            <text className="mat-text" x={px(2)} y={-px(13)} fontSize={px(12)}>
              ◀ This end goes in first
            </text>
            <rect className="paper" x="0" y="0" width={lengthMm} height={profile.paperWidthMm} />

            {Array.from({ length: beats + 1 }, (_, beat) => {
              const major = beat % 4 === 0
              return (
                <g key={beat}>
                  <line
                    className={major ? 'beat major' : 'beat'}
                    x1={xOf(beat)}
                    x2={xOf(beat)}
                    y1="0"
                    y2={profile.paperWidthMm}
                  />
                  {major && (
                    <text
                      className="mat-text"
                      x={xOf(beat)}
                      y={profile.paperWidthMm + px(15)}
                      fontSize={px(11)}
                      textAnchor="middle"
                    >
                      {beat + 1}
                    </text>
                  )}
                </g>
              )
            })}
            {profile.pitches.map((_, line) => (
              <line
                key={line}
                className="note-line"
                x1="0"
                x2={lengthMm}
                y1={lineYs[line]!}
                y2={lineYs[line]!}
              />
            ))}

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
                  <text
                    className="gap-flag"
                    x={(first.x + second.x) / 2}
                    y={-px(2)}
                    fontSize={px(12)}
                    textAnchor="middle"
                  >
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
                onKeyDown={onKeyDown}
              />
            ))}
          </svg>
        </div>
      </div>

      <p className="readout">
        <span role="status">
          {current ? current.label : 'Click a hole to see what it is, or press Tab and use the arrow keys.'}
        </span>
        <span>Strip length {Math.ceil(layout.totalLengthMm / 10)} cm</span>
      </p>
    </section>
  )
}
