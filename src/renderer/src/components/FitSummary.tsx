import { checkGaps } from '../../../core/checks'
import { blankEnds, lengthProblem, MAX_STRIP_MM } from '../../../core/limits'
import type { BoxProfile, FitResult, GapReport, Hole } from '../../../core/types'
import { beatLabel, keyChange, mm, noteName, plural } from '../words'
import { SPACING_FIELD } from './SettingsPanel'

interface Props {
  fit: FitResult
  gaps: GapReport
  profile: BoxProfile
  hasTempoChanges: boolean
  /** The holes differ from the automatic fit. */
  edited: boolean
  onSpacing: (mmPerBeat: number) => void
  onShow: (id: string) => void
  onSpacingSettings: () => void
}

export default function FitSummary({ fit, gaps, profile, edited, hasTempoChanges, onSpacing, onShow, onSpacingSettings }: Props) {
  const { kept, shifted, dropped, merged } = fit.counts
  const byId = new Map<string, Hole>(fit.holes.map((hole) => [hole.id, hole]))
  // Rounded up, so the shown and applied value still clears every warning.
  const needed =
    gaps.suggestedMmPerBeat === null ? null : Math.ceil(gaps.suggestedMmPerBeat * 10 - 1e-6) / 10
  // Never offer a spacing that Box settings would refuse, or that makes the strip too long to draw.
  const entries = [...fit.holes, ...fit.ghosts]
  const wanted = needed === null ? null : Math.max(needed, SPACING_FIELD.min)
  const suggestion =
    wanted === null || wanted > SPACING_FIELD.max || lengthProblem(entries, { ...profile, mmPerBeat: wanted })
      ? null
      : wanted
  // With nothing to offer, count what even the widest usable spacing would leave.
  const { leadInMm, leadOutMm } = blankEnds(profile.holeDiameterMm)
  const lastBeat = entries.reduce((max, entry) => Math.max(max, entry.beat), 0)
  const longest = Math.floor(((MAX_STRIP_MM - leadInMm - leadOutMm) / lastBeat) * 10) / 10
  const widest = Math.min(SPACING_FIELD.max, longest)
  const lengthLimited = widest < SPACING_FIELD.max
  const left =
    suggestion === null
      ? checkGaps(fit.holes, { ...profile, mmPerBeat: Math.max(widest, profile.mmPerBeat) }).warnings.length
      : 0

  return (
    <>
      <section aria-labelledby="fit-title">
        <h2 id="fit-title">How the song fits</h2>
        <p>{keyChange(fit.transposition)}</p>
        {edited && (
          <p className="note">
            You’ve changed holes by hand. These counts describe the automatic fit, not your changes.
          </p>
        )}
        <dl className="counts" aria-live="polite">
          <div>
            <dt>{kept}</dt>
            <dd>play as written</dd>
          </div>
          <div>
            <dt>{shifted}</dt>
            <dd>moved up or down an octave</dd>
          </div>
          <div className={dropped ? 'lost' : ''}>
            <dt>{dropped}</dt>
            <dd>left out, because your box has no line for them</dd>
          </div>
          <div>
            <dt>{merged}</dt>
            <dd>doubled notes combined into one hole</dd>
          </div>
        </dl>
        {fit.ghosts.length > 0 && (
          <details>
            <summary>Show the left-out notes</summary>
            <ul className="places">
              {fit.ghosts.map((ghost) => (
                <li key={ghost.id}>
                  <button type="button" className="link" onClick={() => onShow(ghost.id)}>
                    {noteName(ghost.transposedPitch)} at {beatLabel(ghost.beat)}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {hasTempoChanges && (
          <p className="note">
            This song changes speed partway. The strip can’t: you set the speed with the crank.
          </p>
        )}
      </section>

      {gaps.warnings.length > 0 && (
        <section className="warning" aria-labelledby="gap-title">
          <h2 id="gap-title">
            <span aria-hidden="true">▲ </span>
            {plural(gaps.warnings.length, 'repeat')} too close to play
          </h2>
          <p>Your box needs at least {mm(profile.minRepeatGapMm)} between two holes on the same line.</p>
          {suggestion !== null ? (
            <button type="button" onClick={() => onSpacing(suggestion)}>
              Space beats {mm(suggestion)} apart
            </button>
          ) : left < gaps.warnings.length ? (
            <p>
              Wider spacing helps, but {plural(left, 'repeat')} would still be too close even at{' '}
              {mm(widest)} per beat,{' '}
              {lengthLimited
                ? `the widest that keeps the strip under ${MAX_STRIP_MM / 1000} m`
                : 'the widest allowed'}
              . To widen it, change “{SPACING_FIELD.label}” in Box settings. Then remove one hole from{' '}
              {left === 1 ? 'the pair' : 'each pair'} still listed.
            </p>
          ) : (
            <p>
              {wanted !== null && wanted <= SPACING_FIELD.max
                ? `Spacing wide enough for these would make the strip longer than ${MAX_STRIP_MM / 1000} m, the most the app can draw.`
                : 'Wider spacing can’t fix these repeats.'}{' '}
              One hole of each close pair has to go.
            </p>
          )}
          <p>
            <button type="button" className="link" onClick={onSpacingSettings}>
              Change hole spacing settings
            </button>
          </p>
          <details>
            <summary>Show where</summary>
            <ul className="places">
              {gaps.warnings.map((warning) => {
                const later = byId.get(warning.holeIds[1])
                return (
                  <li key={warning.holeIds.join()}>
                    <button type="button" className="link" onClick={() => onShow(warning.holeIds[1])}>
                      {noteName(profile.pitches[warning.line]!)}
                      {later && ` at ${beatLabel(later.beat)}`}
                    </button>{' '}
                    <span className="aside-value">{mm(warning.gapMm)} apart</span>
                  </li>
                )
              })}
            </ul>
          </details>
        </section>
      )}
    </>
  )
}
