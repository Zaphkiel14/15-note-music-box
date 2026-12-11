import { useEffect, useRef, useState } from 'react'
import { DEFAULT_BOX_PROFILE } from '../../../core/boxProfile'
import type { BoxProfile } from '../../../core/types'
import { mm, noteName } from '../words'

type LengthKey =
  | 'paperWidthMm'
  | 'lineSpanMm'
  | 'edgeMarginMm'
  | 'holeDiameterMm'
  | 'minRepeatGapMm'
  | 'mmPerBeat'

interface Field {
  key: LengthKey
  label: string
  min: number
  max: number
  how: string
}

const BOX_FIELDS: Field[] = [
  { key: 'paperWidthMm', label: 'Paper width', min: 30, max: 80, how: 'Lay a ruler across a blank strip and measure from edge to edge.' },
  { key: 'lineSpanMm', label: 'First note line to last', min: 14, max: 60, how: 'Measure across all 15 lines, from the middle of the first to the middle of the last. This is more accurate than measuring one gap.' },
  { key: 'edgeMarginMm', label: 'Paper edge to nearest line', min: 1, max: 20, how: 'Measure from one edge of the paper to the middle of the closest note line.' },
  { key: 'holeDiameterMm', label: 'Hole width', min: 1, max: 3.5, how: 'Punch a test hole and measure straight across it.' }
]

// The two spacing settings, shown together.
const GAP_FIELD: Field = {
  key: 'minRepeatGapMm',
  label: 'Smallest gap between two holes',
  min: 2,
  max: 30,
  how: 'On one note line, middle to middle: any closer and the second hole doesn’t sound. This only decides which repeats are flagged; it moves no holes. To find it, punch pairs closer and closer and crank them through.'
}

export const SPACING_FIELD: Field = {
  key: 'mmPerBeat',
  label: 'Distance between beats',
  min: 3,
  max: 40,
  how: 'Wider puts the holes further apart along the strip, so quick notes get more room and the strip gets longer. This is your choice, not a measurement.'
}

const parse = (text: string): number => (text.trim() === '' ? NaN : Number(text.replace(',', '.')))

interface LengthProps {
  field: Field
  value: number
  onChange: (value: number) => void
  /** The value is in range but conflicts with another one. */
  conflicts?: boolean
}

function LengthInput({ field, value, onChange, conflicts }: LengthProps) {
  const [text, setText] = useState(String(value))
  // Follow outside changes (reset, suggested spacing) without fighting typing.
  useEffect(() => {
    setText((old) => (parse(old) === value ? old : String(value)))
  }, [value])

  const number = parse(text)
  const valid = number >= field.min && number <= field.max
  const id = `field-${field.key}`
  return (
    <div className="field">
      <label htmlFor={id}>{field.label}</label>
      <div className="entry">
        <input
          id={id}
          inputMode="decimal"
          value={text}
          aria-invalid={!valid || conflicts}
          aria-describedby={`${id}-help`}
          onChange={(event) => {
            setText(event.target.value)
            const next = parse(event.target.value)
            if (next >= field.min && next <= field.max) onChange(next)
          }}
        />
        <span>mm</span>
      </div>
      <p id={`${id}-help`} className="hint">
        {!valid && (
          <strong className="invalid">
            Enter a number from {field.min} to {field.max}. {mm(value)} is still in use.{' '}
          </strong>
        )}
        {field.how}
      </p>
    </div>
  )
}

interface PrinterProps {
  profile: BoxProfile
  onChange: (profile: BoxProfile) => void
}

const MIN_SCALE = 0.8
const MAX_SCALE = 1.25

function PrinterCorrection({ profile, onChange }: PrinterProps) {
  const [across, setAcross] = useState('')
  const [down, setDown] = useState('')
  const [done, setDone] = useState(false)
  // The corrected scale must stay within what core/limits.ts accepts.
  const allowed = (scale: number) => ({
    from: Math.ceil((scale * 100) / MAX_SCALE - 1e-9),
    to: Math.floor((scale * 100) / MIN_SCALE + 1e-9)
  })
  const ok = (text: string, scale: number) => {
    const { from, to } = allowed(scale)
    return text.trim() === '' || (parse(text) >= from && parse(text) <= to)
  }
  const filled = across.trim() !== '' || down.trim() !== ''

  const apply = () => {
    const scaled = (scale: number, text: string) => (text.trim() === '' ? scale : (scale * 100) / parse(text))
    onChange({
      ...profile,
      printScaleX: scaled(profile.printScaleX, across),
      printScaleY: scaled(profile.printScaleY, down)
    })
    setAcross('')
    setDown('')
    setDone(true)
  }

  const input = (id: string, label: string, value: string, scale: number, set: (text: string) => void) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="entry">
        <input
          id={id}
          inputMode="decimal"
          value={value}
          aria-invalid={!ok(value, scale)}
          onChange={(event) => {
            set(event.target.value)
            setDone(false)
          }}
        />
        <span>mm</span>
      </div>
      {!ok(value, scale) && (
        <p className="hint invalid" role="alert">
          Enter what you measured, from {allowed(scale).from} to {allowed(scale).to}. A ruler further
          off than that means the print settings are wrong: set the print dialog to 100% (“Actual
          size”), turn “Fit to page” off, and print again.
        </p>
      )}
    </div>
  )

  return (
    <fieldset>
      <legend>Printer correction</legend>
      <p className="hint">
        Print the calibration page at 100% and measure its two 100 mm rulers. If one is off, type
        what it really measures, then print the page again to check.
      </p>
      {input('ruler-across', 'Left-to-right ruler measured', across, profile.printScaleX, setAcross)}
      {input('ruler-down', 'Top-to-bottom ruler measured', down, profile.printScaleY, setDown)}
      <button
        type="button"
        disabled={!filled || !ok(across, profile.printScaleX) || !ok(down, profile.printScaleY)}
        onClick={apply}
      >
        Apply correction
      </button>
      <p className="hint" role="status">
        {done && 'Applied. '}
        Now printing at {(profile.printScaleX * 100).toFixed(2)}% across and{' '}
        {(profile.printScaleY * 100).toFixed(2)}% down.
      </p>
      {(profile.printScaleX !== 1 || profile.printScaleY !== 1) && (
        <button type="button" className="link" onClick={() => onChange({ ...profile, printScaleX: 1, printScaleY: 1 })}>
          Remove correction
        </button>
      )}
    </fieldset>
  )
}

interface Props extends PrinterProps {
  onClose: () => void
  /** Given when these settings came from a project: keeps them for new songs too. */
  onRemember?: () => void
  remembered: boolean
  /** Opens at the hole spacing settings instead of the top. */
  startAtSpacing?: boolean
}

export default function SettingsPanel({ profile, onChange, onClose, onRemember, remembered, startAtSpacing }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [resets, setResets] = useState(0)
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal()
    // Focusing the first field also scrolls it into view.
    if (startAtSpacing) dialog.current!.querySelector<HTMLInputElement>(`#field-${GAP_FIELD.key}`)!.focus()
  }, [])

  const set = (key: LengthKey) => (value: number) => onChange({ ...profile, [key]: value })
  const widthSum = profile.lineSpanMm + 2 * profile.edgeMarginMm
  const mismatch = Math.abs(widthSum - profile.paperWidthMm) > 0.2
  // core/layout places lines from one edge, so this much can't be drawn at all.
  const overflow = profile.edgeMarginMm + profile.lineSpanMm > profile.paperWidthMm + 1e-9
  const CONFLICTING: LengthKey[] = ['paperWidthMm', 'lineSpanMm', 'edgeMarginMm']
  const spacing = profile.lineSpanMm / (profile.pitches.length - 1)

  return (
    <dialog ref={dialog} className="settings" aria-labelledby="settings-title" onClose={onClose}>
      <header>
        <h2 id="settings-title">Your music box</h2>
        <button type="button" className="primary" onClick={() => dialog.current!.close()}>
          Done
        </button>
      </header>
      <div className="settings-body" key={resets}>
        <p className="hint">Measure with a ruler on your own box and paper. Changes apply as you type.</p>
        {onRemember && (
          <p className="note">
            These settings belong to the open project. Your own saved box settings are unchanged.{' '}
            <button type="button" className="link" onClick={onRemember} disabled={remembered}>
              {remembered ? 'Now used for new songs too.' : 'Use these for new songs too'}
            </button>
          </p>
        )}
        <fieldset>
          <legend>Hole spacing</legend>
          <LengthInput field={GAP_FIELD} value={profile.minRepeatGapMm} onChange={set('minRepeatGapMm')} />
          <LengthInput field={SPACING_FIELD} value={profile.mmPerBeat} onChange={set('mmPerBeat')} />
        </fieldset>

        <fieldset>
          <legend>Paper and holes</legend>
          {BOX_FIELDS.map((field) => (
            <LengthInput
              key={field.key}
              field={field}
              value={profile[field.key]}
              onChange={set(field.key)}
              conflicts={overflow && CONFLICTING.includes(field.key)}
            />
          ))}
          {overflow && (
            <p className="alert" role="alert">
              <strong>These measurements can’t be right.</strong> The edge distance plus the line
              distance is {mm(profile.edgeMarginMm + profile.lineSpanMm)}, more than the paper width
              of {mm(profile.paperWidthMm)}. The strip can’t be drawn until this is fixed.
            </p>
          )}
          {mismatch && !overflow && (
            <p className="alert" role="status">
              These don’t add up: line to line plus both edges is {mm(widthSum)}, but the paper is{' '}
              {mm(profile.paperWidthMm)}. Check all three.
            </p>
          )}
          <p className="hint">The note lines are {mm(spacing)} apart.</p>
        </fieldset>

        <fieldset>
          <legend>Which way round</legend>
          <p className="hint">
            Hold the strip flat with the end that goes in first on your left. Where is the lowest
            note, {noteName(profile.pitches[0]!)}?
          </p>
          {(['bottom', 'top'] as const).map((edge) => (
            <label key={edge} className="choice">
              <input
                type="radio"
                name="edge"
                checked={profile.lowNoteEdge === edge}
                onChange={() => onChange({ ...profile, lowNoteEdge: edge })}
              />
              {edge === 'bottom' ? 'Along the bottom edge' : 'Along the top edge'}
            </label>
          ))}
          <p className="hint">Notes, lowest first: {profile.pitches.map(noteName).join(' ')}</p>
        </fieldset>

        <PrinterCorrection profile={profile} onChange={onChange} />

        <fieldset>
          <legend>Finished measuring?</legend>
          <label className="choice">
            <input
              type="checkbox"
              checked={profile.confirmed}
              onChange={(event) => onChange({ ...profile, confirmed: event.target.checked })}
            />
            I measured these on my own box and paper
          </label>
          <button
            type="button"
            onClick={() => {
              onChange({ ...DEFAULT_BOX_PROFILE })
              setResets((n) => n + 1)
            }}
          >
            Reset to starting values
          </button>
        </fieldset>
      </div>
    </dialog>
  )
}
