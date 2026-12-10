// A small reader for the PDFs this app writes: every painted path and text run,
// in millimetres from the top-left of the page. It throws on anything it does
// not understand, so nothing drawn can slip past the checks.
import { jsPDF } from 'jspdf'
import { inflateSync } from 'node:zlib'

export interface Point {
  x: number
  y: number
}
export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}
export interface Subpath {
  points: Point[]
  curves: number
  closed: boolean
}
export interface Path {
  order: number
  subpaths: Subpath[]
  stroke: boolean
  fill: boolean
  /** Grey level 0 (black) to 1 (white). */
  strokeGray: number
  fillGray: number
  lineWidthMm: number
  dash: number[]
  /** Nothing outside this prints. */
  clip?: Box
}
export interface Text {
  order: number
  text: string
  /** Baseline start. */
  x: number
  y: number
  sizePt: number
  font: string
  /** Ink area of the run, approximately. */
  box: Box
  invisible: boolean
  clip?: Box
}
export interface Page {
  widthMm: number
  heightMm: number
  paths: Path[]
  texts: Text[]
}
export interface Pdf {
  source: string
  pages: Page[]
}

const MM = 25.4 / 72
const measure = new jsPDF({ unit: 'pt' })

const HIGH: Record<number, string> = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰',
  0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•',
  0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ'
}

export function bounds(points: Point[]): Box {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

/** The part of `box` that survives clipping, or null when none does. */
export function clipped(box: Box, clip?: Box): Box | null {
  if (!clip) return box
  const out = {
    left: Math.max(box.left, clip.left),
    right: Math.min(box.right, clip.right),
    top: Math.max(box.top, clip.top),
    bottom: Math.min(box.bottom, clip.bottom)
  }
  return out.left > out.right || out.top > out.bottom ? null : out
}

export function readPdf(data: Uint8Array): Pdf {
  const source = Buffer.from(data).toString('latin1')
  if (!source.startsWith('%PDF-')) throw new Error('not a PDF')
  const objects = new Map<number, string>()
  for (const match of source.matchAll(/(?:^|\n)(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) {
    objects.set(Number(match[1]), match[2]!)
  }
  const get = (id: number) => {
    const body = objects.get(id)
    if (body === undefined) throw new Error(`missing object ${id}`)
    return body
  }
  const stream = (body: string): string => {
    const match = /stream\r?\n([\s\S]*?)\r?\n?endstream/.exec(body)
    if (!match) throw new Error('no stream')
    if (!/\/Filter/.test(body)) return match[1]!
    if (!/\/FlateDecode/.test(body)) throw new Error('unknown filter')
    return inflateSync(Buffer.from(match[1]!, 'latin1')).toString('latin1')
  }

  const fonts = new Map<string, string>()
  for (const body of objects.values()) {
    for (const entry of body.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
      const name = /\/BaseFont \/([\w-]+)/.exec(get(Number(entry[2])))
      if (name) fonts.set(entry[1]!, name[1]!)
    }
  }

  const tree = [...objects.values()].find((b) => /\/Type \/Pages\b/.test(b))!
  const kids = [...(/\/Kids \[([^\]]*)\]/.exec(tree)![1]!.matchAll(/(\d+) 0 R/g))].map((m) => Number(m[1]))
  const pages = kids.map((id) => {
    const body = get(id)
    const box = (/\/MediaBox \[([^\]]*)\]/.exec(body) ?? /\/MediaBox \[([^\]]*)\]/.exec(tree))![1]!
      .trim()
      .split(/\s+/)
      .map(Number)
    const content = stream(get(Number(/\/Contents (\d+) 0 R/.exec(body)![1])))
    return readPage(content, box[2]! - box[0]!, box[3]! - box[1]!, fonts)
  })
  return { source, pages }
}

function readPage(content: string, width: number, height: number, fonts: Map<string, string>): Page {
  const page: Page = { widthMm: width * MM, heightMm: height * MM, paths: [], texts: [] }
  const tokens = content.match(/\((?:\\[\s\S]|[^\\)])*\)|<[0-9A-Fa-f\s]*>|\[|\]|\/[^\s/[\]()<>]+|[^\s/[\]()<>]+/g) ?? []

  let state = { ctm: [1, 0, 0, 1, 0, 0], lineWidth: 1, dash: [] as number[], strokeGray: 0, fillGray: 0, render: 0, clip: undefined as Box | undefined }
  let clipNext = false
  const stack: (typeof state)[] = []
  let operands: (number | string | number[])[] = []
  let array: number[] | null = null
  let subpaths: Subpath[] = []
  let order = 0
  let font = 'Helvetica'
  let size = 12
  let leading = 0
  // Text matrix: [a, b] runs along the baseline, [c, d] points up the letters.
  let basis = [1, 0, 0, 1]
  let line = { x: 0, y: 0 }
  let cursor = { x: 0, y: 0 }
  /** A point `along` the baseline and `up` from the text position. */
  const inText = (along: number, up: number) =>
    point(cursor.x + along * basis[0]! + up * basis[2]!, cursor.y + along * basis[1]! + up * basis[3]!)

  const apply = (x: number, y: number) => {
    const [a, b, c, d, e, f] = state.ctm as [number, number, number, number, number, number]
    return { x: a * x + c * y + e, y: b * x + d * y + f }
  }
  const point = (x: number, y: number): Point => {
    const p = apply(x, y)
    return { x: p.x * MM, y: (height - p.y) * MM }
  }
  const current = () => subpaths[subpaths.length - 1]!
  const paint = (stroke: boolean, fill: boolean) => {
    if ((stroke || fill) && subpaths.length) {
      page.paths.push({
        order: order++,
        subpaths,
        stroke,
        fill,
        strokeGray: state.strokeGray,
        fillGray: state.fillGray,
        lineWidthMm: state.lineWidth * Math.abs(state.ctm[0]!) * MM,
        dash: state.dash.map((d) => d * MM),
        clip: state.clip
      })
    }
    if (clipNext) {
      const area = bounds(subpaths.flatMap((sub) => sub.points))
      state.clip = clipped(area, state.clip) ?? { left: 0, right: 0, top: 0, bottom: 0 }
      clipNext = false
    }
    subpaths = []
  }
  const gray = (values: number[]) =>
    values.length === 4
      ? Math.max(0, 1 - values[3]! - (values[0]! + values[1]! + values[2]!) / 3)
      : values.reduce((a, b) => a + b, 0) / values.length

  const show = (literal: string) => {
    const bytes = literal.startsWith('<')
      ? literal.slice(1, -1).replace(/\s/g, '').match(/../g)?.map((h) => String.fromCharCode(parseInt(h, 16))).join('') ?? ''
      : literal
          .slice(1, -1)
          .replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_, e: string) =>
            /^[0-7]/.test(e)
              ? String.fromCharCode(parseInt(e, 8))
              : (({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }) as Record<string, string>)[e] ?? e.trim()
          )
    const text = [...bytes].map((c) => HIGH[c.charCodeAt(0)] ?? c).join('')
    measure.setFont('helvetica', font.includes('Bold') ? 'bold' : 'normal')
    measure.setFontSize(size)
    const w = measure.getTextWidth(text)
    const [ascent, descent] = [0.72 * size, /[gjpqy,;()[\]{}|_]/.test(text) ? 0.21 * size : 0]
    const corners = [inText(0, -descent), inText(w, -descent), inText(0, ascent), inText(w, ascent)]
    const at = point(cursor.x, cursor.y)
    page.texts.push({
      order: order++,
      text,
      x: at.x,
      y: at.y,
      sizePt: size,
      font,
      box: bounds(corners),
      invisible: state.render === 3,
      clip: state.clip
    })
    cursor = { x: cursor.x + w * basis[0]!, y: cursor.y + w * basis[1]! }
  }
  const moveLine = (x: number, y: number) => {
    line = { x: line.x + x * basis[0]! + y * basis[2]!, y: line.y + x * basis[1]! + y * basis[3]! }
    cursor = { ...line }
  }

  for (const token of tokens) {
    if (token === '[') {
      array = []
    } else if (token === ']') {
      operands.push(array!)
      array = null
    } else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(token)) {
      if (array) array.push(Number(token))
      else operands.push(Number(token))
    } else if (/^[(</]/.test(token)) {
      operands.push(token)
    } else {
      const n = operands.filter((o): o is number => typeof o === 'number')
      switch (token) {
        case 'q': stack.push(structuredClone(state)); break
        case 'Q': state = stack.pop()!; break
        case 'cm': {
          const [a, b, c, d, e, f] = n as [number, number, number, number, number, number]
          const [A, B, C, D, E, F] = state.ctm as [number, number, number, number, number, number]
          state.ctm = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F]
          break
        }
        case 'w': state.lineWidth = n[0]!; break
        case 'd': state.dash = operands[0] as number[]; break
        case 'G': case 'RG': case 'K': state.strokeGray = gray(n); break
        case 'g': case 'rg': case 'k': state.fillGray = gray(n); break
        case 'J': case 'j': case 'M': case 'i': break
        case 'm': subpaths.push({ points: [point(n[0]!, n[1]!)], curves: 0, closed: false }); break
        case 'l': current().points.push(point(n[0]!, n[1]!)); break
        case 'c': case 'v': case 'y':
          for (let i = 0; i < n.length; i += 2) current().points.push(point(n[i]!, n[i + 1]!))
          current().curves++
          break
        case 'h': current().closed = true; break
        case 're': {
          const [x, y, w, h] = n as [number, number, number, number]
          subpaths.push({ points: [point(x, y), point(x + w, y), point(x + w, y + h), point(x, y + h)], curves: 0, closed: true })
          break
        }
        case 'S': paint(true, false); break
        case 's': if (subpaths.length) current().closed = true; paint(true, false); break
        case 'f': case 'F': case 'f*': paint(false, true); break
        case 'B': case 'B*': paint(true, true); break
        case 'b': case 'b*': if (subpaths.length) current().closed = true; paint(true, true); break
        case 'n': paint(false, false); break
        case 'W': case 'W*': clipNext = true; break
        case 'BT': basis = [1, 0, 0, 1]; line = { x: 0, y: 0 }; cursor = { x: 0, y: 0 }; break
        case 'ET': break
        case 'Tf': font = fonts.get((operands[0] as string).slice(1))!; size = n[0]!; break
        case 'TL': leading = n[0]!; break
        case 'Td': moveLine(n[0]!, n[1]!); break
        case 'TD': leading = -n[1]!; moveLine(n[0]!, n[1]!); break
        case 'Tm':
          basis = n.slice(0, 4)
          line = { x: n[4]!, y: n[5]! }
          cursor = { ...line }
          break
        case 'T*': moveLine(0, -leading); break
        case 'Tj': show(operands[0] as string); break
        case "'": moveLine(0, -leading); show(operands[0] as string); break
        case 'Tr': state.render = n[0]!; break
        case 'Tc': case 'Tw': if (n[0] !== 0) throw new Error(`text spacing ${token}`); break
        default: throw new Error(`unhandled operator ${token}`)
      }
      operands = []
    }
  }
  return page
}
