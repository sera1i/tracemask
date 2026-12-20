import type { Context, ErrorCode, Layer, SpanMatch, Skip, DetectorId } from './types.js'

export function fail(code: ErrorCode): never {
  throw { ok: false, code }
}

export interface View {
  text: string
  at: (index: number) => number
  context: Context
}

export function part(v: View, start: number, end = v.text.length, layer?: Layer): View {
  return {
    text: v.text.slice(start, end),
    at: (i) => v.at(start + i),
    context: layer ? [...v.context, layer] : v.context,
  }
}

// Boundary maps compose through JSON strings, env escapes and URL components.
export function decode(v: View, mode: 'json' | 'env' | 'bare' | 'url' | 'form'): View {
  const url = mode === 'url' || mode === 'form'
  const s = v.text
  if (!s.includes(url ? '%' : '\\')) return mode === 'form' ? { ...v, text: s.replaceAll('+', ' ') } : v
  const offsets: number[] = []
  let text = ''
  for (let i = 0; i < s.length; ) {
    const start = i
    let c = s[i++]!
    if (url && c === '%') {
      const byte = parseInt(s.slice(i, i + 2), 16)
      i = start + 3 * (byte < 128 ? 1 : byte < 224 ? 2 : byte < 240 ? 3 : 4)
      try {
        c = decodeURIComponent(s.slice(start, i))
      } catch {
        fail('INVALID_ESCAPE')
      }
    } else if (url && mode === 'form' && c === '+') c = ' '
    else if (!url && c === '\\') {
      if (i === s.length) fail('INVALID_ENV')
      if (mode === 'json' && s[i] === 'u') {
        c = String.fromCharCode(parseInt(s.slice(i + 1, i + 5), 16))
        i += 5
      } else {
        c = s[i++]!
        if (mode !== 'bare')
          c = ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' } as Record<string, string>)[c] ?? c
      }
    }
    for (let j = 0; j < c.length; j++) offsets.push(start)
    text += c
  }
  offsets.push(s.length)
  return { text, context: v.context, at: (i) => v.at(offsets[i]!) }
}

export class Scan {
  matches: SpanMatch[] = []
  skipped: Skip[] = []
  reserved = new Set<string>()
  markers = new Map<number, { end: number; token: string; context: Context; id: string }>()
  observe(v: View) {
    for (const m of v.text.matchAll(/TM_[A-Z0-9]+_\d{2,}/g)) this.reserved.add(m[0])
    for (const m of v.text.matchAll(/<<(TM_[A-Z0-9]+_\d{2,})>>|\b(TM_[A-Z0-9]+_\d{2,})\b/g)) {
      const start = v.at(m.index)
      if ((this.markers.get(start)?.context.length ?? 0) <= v.context.length)
        this.markers.set(start, {
          end: v.at(m.index + m[0].length),
          token: m[0],
          context: v.context,
          id: (m[1] ?? m[2])!,
        })
    }
  }
  add(v: View, detector: DetectorId) {
    if (v.text)
      this.matches.push({
        start: v.at(0),
        end: v.at(v.text.length),
        context: v.context,
        decoded: v.text,
        detector,
      })
  }
}
