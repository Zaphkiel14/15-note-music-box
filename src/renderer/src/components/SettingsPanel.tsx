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
  { key: 'holeDiameterMm', label: 'Hole width', min: 1, max: 3.5, how: 'Punch a test hole and measure straight across it.' },
  { key: 'minRepeatGapMm', label: 'Closest repeat that still plays', min: 2, max: 30, how: 'Punch pairs of holes on one line, closer and closer, and crank them through. Enter the smallest distance, middle to middle, where both still sound.' }
]

const SPACING_FIELD: Field = {
  key: 'mmPerBeat',
  label: 'Paper per beat',
  min: 3,
  max: 40,
  how: 'More paper per beat gives quick notes more room and makes a longer strip. This is your choice, not a measurement.'
}

const parse = (text: string): number => (text.trim() === '' ? NaN : Number(text.replace(',', '.')))

function LengthInput({ field, value, onChange }: { field: Field; value: number; onChange: (value: number) => void }) {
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
          aria-invalid={!valid}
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

function PrinterCorrection({ profile, onChange }: PrinterProps) {
  const [across, setAcross] = useState('')
  const [down, setDown] = useState('')
  const [done, setDone] = useState(false)
  const ok = (text: string) => text.trim() === '' || (parse(text) >= 90 && parse(text) <= 110)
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

  const input = (id: string, label: string, value: string, set: (text: string) => void) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="entry">
        <input
          id={id}
          inputMode="decimal"
          value={value}
          aria-invalid={!ok(value)}
          onChange={(event) => {
            set(event.target.value)
            setDone(false)
          }}
        />
        <span>mm</span>
      </div>
      {!ok(value) && (
        <p className="hint invalid">
          Enter what you measured, from 90 to 110. If it is further off than that, check that the
          print dialog is set to 100%.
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
      {input('ruler-across', 'Left-to-right ruler measured', across, setAcross)}
      {input('ruler-down', 'Top-to-bottom ruler measured', down, setDown)}
      <button type="button" disabled={!filled || !ok(across) || !ok(down)} onClick={apply}>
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
}

export default function SettingsPanel({ profile, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [resets, setResets] = useState(0)
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal()
  }, [])

  const set = (key: LengthKey) => (value: number) => onChange({ ...profile, [key]: value })
  const widthSum = profile.lineSpanMm + 2 * profile.edgeMarginMm
  const mismatch = Math.abs(widthSum - profile.paperWidthMm) > 0.2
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
        <fieldset>
          <legend>Paper and holes</legend>
          {BOX_FIELDS.map((field) => (
            <LengthInput key={field.key} field={field} value={profile[field.key]} onChange={set(field.key)} />
          ))}
          {mismatch && (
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

        <fieldset>
          <legend>Spacing</legend>
          <LengthInput field={SPACING_FIELD} value={profile.mmPerBeat} onChange={set('mmPerBeat')} />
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
