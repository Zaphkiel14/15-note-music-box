// One mark on the strip: a hole, or a ghost note that could not be punched.
// Takes click, drag (pointer events) and keyboard input, for editing in step 6.

import { memo, type KeyboardEvent, type PointerEvent } from 'react'
import type { HoleOrigin } from '../../../core/types'

export type MarkKind = HoleOrigin | 'ghost'

export interface MarkHandlers {
  onSelect?: (id: string) => void
  onKeyDown?: (event: KeyboardEvent<SVGGElement>, id: string) => void
  onPointerDown?: (event: PointerEvent<SVGGElement>, id: string) => void
}

interface Props extends MarkHandlers {
  id: string
  kind: MarkKind
  x: number
  y: number
  r: number
  label: string
  /** For shifted holes: which way the note moved. */
  moved?: 'up' | 'down'
  selected?: boolean
  tabbable?: boolean
}

/** The drawing alone, shared with the legend. Each kind differs in shape, not only colour. */
export function MarkShape({ kind, r, moved }: { kind: MarkKind; r: number; moved?: 'up' | 'down' }) {
  const stroke = r * 0.26
  switch (kind) {
    case 'kept':
      return <circle className="mark-kept" r={r} />
    case 'octave-shifted': {
      const tip = moved === 'down' ? 1 : -1
      return (
        <>
          <circle className="mark-shifted" r={r - stroke / 2} strokeWidth={stroke} />
          <path
            className="mark-shifted-arrow"
            d={`M0 ${tip * r * 0.58}L${r * 0.58} ${-tip * r * 0.4}H${-r * 0.58}Z`}
          />
        </>
      )
    }
    case 'user':
      return (
        <>
          <rect className="mark-user" x={-r * 0.92} y={-r * 0.92} width={r * 1.84} height={r * 1.84} />
          <path
            className="mark-user-plus"
            d={`M${-r * 0.55} 0H${r * 0.55}M0 ${-r * 0.55}V${r * 0.55}`}
            strokeWidth={stroke}
          />
        </>
      )
    case 'ghost':
      return (
        <>
          <circle
            className="mark-ghost"
            r={r - stroke * 0.4}
            strokeWidth={stroke * 0.8}
            strokeDasharray={`${r * 0.55} ${r * 0.32}`}
          />
          <path
            className="mark-ghost-cross"
            d={`M${-r * 0.4} ${-r * 0.4}L${r * 0.4} ${r * 0.4}M${r * 0.4} ${-r * 0.4}L${-r * 0.4} ${r * 0.4}`}
            strokeWidth={stroke * 0.8}
          />
        </>
      )
  }
}

function HoleMark(props: Props) {
  const { id, kind, x, y, r, label, moved, selected, tabbable } = props
  const { onSelect, onKeyDown, onPointerDown } = props
  return (
    <g
      className={selected ? 'mark selected' : 'mark'}
      data-id={id}
      transform={`translate(${x} ${y})`}
      role="button"
      aria-label={label}
      aria-pressed={selected}
      tabIndex={tabbable ? 0 : -1}
      onClick={() => onSelect?.(id)}
      onFocus={() => onSelect?.(id)}
      onKeyDown={(event) => onKeyDown?.(event, id)}
      onPointerDown={(event) => onPointerDown?.(event, id)}
    >
      <title>{label}</title>
      <circle className="mark-ring" r={r * 1.55} />
      <MarkShape kind={kind} r={r} moved={moved} />
    </g>
  )
}

export default memo(HoleMark)
