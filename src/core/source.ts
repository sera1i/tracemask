import type { Context, DetectorId, ErrorCode, Failure, Layer, Range16, Skip, SpanMatch } from './types.js'

export function fail(code: ErrorCode, offset?: number): never {
  const failure: Failure = offset === undefined ? { ok: false, code } : { ok: false, code, offset }
  throw failure
}

export interface Source {
  text: string
  context: Context
  at: (index: number) => number
}

export function slice(parent: Source, start: number, end = parent.text.length, layer?: Layer): Source {
  return {
    text: parent.text.slice(start, end),
    context: layer ? [...parent.context, layer] : parent.context,
    at: i => parent.at(start + i),
  }
}

export function range(s: Source, start = 0, end = s.text.length): Range16 {
  return { start: s.at(start), end: s.at(end) }
}

// Store only changes to the offset delta. Nested readers compose boundary
// mappings, so the final edit always addresses the original UTF-16 source.
export function decode(s: Source, mode: 'json' | 'env' | 'bare' | 'url' | 'form'): Source {
  const percent = mode === 'url' || mode === 'form'
  const pattern = percent ? (mode === 'form' ? /[%+]/g : /%/g) : /\\/g
  const changes: { pos: number; delta: number }[] = []
  let text = ''
  let last = 0
  for (let m = pattern.exec(s.text); m; m = pattern.exec(s.text)) {
    const i = m.index
    text += s.text.slice(last, i)
    if (m[0] === '+') {
      text += ' '
      last = i + 1
    } else if (percent) {
      const lead = parseInt(s.text.slice(i + 1, i + 3), 16)
      last = i + 3 * (lead >= 240 ? 4 : lead >= 224 ? 3 : lead >= 192 ? 2 : 1)
      try {
        text += decodeURIComponent(s.text.slice(i, last))
      } catch {
        fail('INVALID_ESCAPE', s.at(i))
      }
    } else {
      const c = s.text[i + 1]
      if (!c || (mode === 'env' && !'"\\nrt'.includes(c))) fail('INVALID_ENV', s.at(i))
      last = i + (mode === 'json' && c === 'u' ? 6 : 2)
      text += mode === 'bare' ? c : JSON.parse('"' + s.text.slice(i, last) + '"')
    }
    pattern.lastIndex = last
    changes.push({ pos: text.length, delta: last - text.length })
  }
  if (!changes.length) return s
  text += s.text.slice(last)
  return {
    text, context: s.context,
    at(i) {
      let lo = 0
      let hi = changes.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (changes[mid]!.pos <= i) lo = mid + 1
        else hi = mid
      }
      return s.at(i + (changes[lo - 1]?.delta ?? 0))
    },
  }
}

export interface Marker extends Range16 {
  id: string
  token: string
  context: Context
}

export class Scan {
  readonly candidates: SpanMatch[] = []
  readonly skipped: Skip[] = []
  readonly reserved = new Set<string>()
  readonly markers = new Map<number, Marker>()

  constructor(readonly maskKeys: boolean, readonly detecting: boolean) {}

  reserve(text: string) {
    for (const m of text.matchAll(/TM_[A-Z0-9]+_\d{2,}/g)) this.reserved.add(m[0])
  }

  observe(s: Source) {
    this.reserve(s.text)
    for (const m of s.text.matchAll(/<<(TM_[A-Z0-9]+_\d{2,})>>|(?<!\w)(TM_[A-Z0-9]+_\d{2,})(?!\w)/g)) {
      const r = range(s, m.index, m.index + m[0].length)
      const existing = this.markers.get(r.start)
      if (!existing || existing.context.length < s.context.length) {
        this.markers.set(r.start, { ...r, id: m[1] ?? m[2]!, token: m[0], context: s.context })
      }
    }
  }

  add(s: Source, detector: DetectorId, start = 0, end = s.text.length) {
    if (!this.detecting || start >= end) return
    this.candidates.push({
      ...range(s, start, end), detector, context: s.context, decoded: s.text.slice(start, end),
    })
  }
}

export function wrap(id: string, context: Context) {
  return context.some(layer => layer.startsWith('env-') ||
    ['url', 'form', 'har-param', 'header', 'cookie'].includes(layer)) ? id : '<<' + id + '>>'
}
