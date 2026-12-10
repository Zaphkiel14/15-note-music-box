import type { BoxProfile, FitResult, GapReport, Hole } from '../../../core/types'
import { beatLabel, keyChange, mm, noteName, plural } from '../words'

interface Props {
  fit: FitResult
  gaps: GapReport
  profile: BoxProfile
  hasTempoChanges: boolean
  onSpacing: (mmPerBeat: number) => void
  onShow: (id: string) => void
}

export default function FitSummary({ fit, gaps, profile, hasTempoChanges, onSpacing, onShow }: Props) {
  const { kept, shifted, dropped, merged } = fit.counts
  const byId = new Map<string, Hole>(fit.holes.map((hole) => [hole.id, hole]))
  // Rounded up, so the shown and applied value still clears every warning.
  const suggestion =
    gaps.suggestedMmPerBeat === null ? null : Math.ceil(gaps.suggestedMmPerBeat * 10 - 1e-6) / 10

  return (
    <>
      <section aria-labelledby="fit-title">
        <h2 id="fit-title">How the song fits</h2>
        <p>{keyChange(fit.transposition)}</p>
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
          ) : (
            <p>Wider spacing can’t fix this. One hole of each pair has to go.</p>
          )}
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
