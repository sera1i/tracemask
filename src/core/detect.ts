import { sensitive, qualifiesForEntropy } from './candidates.js'
import { Scan, part, decode, type View } from './source.js'
import type { DetectorId } from './types.js'

function jwtObject(value: string) {
  if (value.length % 4 === 1) return false
  let bits = 0,
    n = 0,
    bytes = ''
  for (const c of value) {
    bits = (bits << 6) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(c)
    n += 6
    if (n >= 8) {
      n -= 8
      bytes += '%' + ((bits >> n) & 255).toString(16).padStart(2, '0')
    }
  }
  try {
    const parsed = JSON.parse(decodeURIComponent(bytes))
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
  } catch {
    return false
  }
}

const ipv4 = (s: string) =>
  s.split('.').length === 4 &&
  s.split('.').every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255)
function ipv6(s: string) {
  if (s.includes('.')) {
    const last = s.lastIndexOf(':') + 1
    if (!ipv4(s.slice(last))) return false
    s = s.slice(0, last) + '0:0'
  }
  const halves = s.split('::')
  const groups = halves.flatMap((h) => (h ? h.split(':') : []))
  return (
    groups.every((g) => /^[\da-f]{1,4}$/i.test(g)) &&
    (halves.length === 1 ? groups.length === 8 : halves.length === 2 && groups.length < 8)
  )
}

const patterns: [DetectorId, RegExp][] = [
  ['pem', /-----BEGIN ((?:[A-Z0-9]+ ){0,3}PRIVATE KEY)-----[\s\S]{1,1048576}?-----END \1-----/g],
  ['aws', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['github', /\b(?:gh[pousr]_\w{36}|github_pat_\w{82})\b/g],
  ['openai', /\bsk-(?:proj-|svcacct-)?[\w-]{32,256}(?![\w-])/g],
  ['stripe', /\b[rs]k_(?:live|test)_[a-zA-Z0-9]{24,128}\b/g],
  ['jwt', /(?<![\w-])([\w-]{2,4096})\.([\w-]{2,16384})\.[\w-]{2,4096}(?![\w-])/g],
  ['bearer', /\bBearer[ \t]+([\w.~+/-]+=*)/gi],
  ['email', /(?<![\w.%+-])[\w%+-][\w.%+-]{0,63}@[a-z0-9.-]{1,251}\.[a-z]{2,63}\b/gi],
  ['ipv6', /(?<!\w)[a-f\d:]{0,39}:[a-f\d:.]{1,44}(?!\w)/gi],
  ['ipv4', /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?!\w|\.\d)/g],
]

function shapes(scan: Scan, v: View) {
  scan.observe(v)
  for (const [id, re] of patterns) {
    for (const m of v.text.matchAll(re)) {
      let payload = m[0]
      if (id === 'jwt' && (!jwtObject(m[1]!) || !jwtObject(m[2]!))) continue
      if (id === 'ipv4' && !ipv4(payload)) continue
      if (id === 'ipv6') {
        payload = payload.replace(/\.$/, '')
        if (!ipv6(payload)) continue
      }
      const start = m.index + (id === 'bearer' ? payload.length - m[1]!.length : 0)
      scan.add(part(v, start, m.index + payload.length), id)
    }
  }
}

export function params(scan: Scan, v: View, mode: 'url' | 'form') {
  for (const m of v.text.matchAll(/[^&]+/g)) {
    const pair = m[0],
      eq = pair.indexOf('=')
    const key = decode(part(v, m.index, m.index + (eq < 0 ? pair.length : eq)), mode)
    scan.observe(key)
    if (eq < 0) continue
    const val = decode(part(v, m.index + eq + 1, m.index + pair.length), mode)
    if (sensitive(key.text) || /^key$/i.test(key.text)) scan.add(val, 'query')
    shapes(scan, val)
  }
}

function url(scan: Scan, v: View) {
  scan.observe(v)
  const s = v.text,
    start = s.indexOf('://') + 3
  const authority = s.slice(start).split(/[/?#]/, 1)[0]!
  const at = authority.lastIndexOf('@')
  if (at >= 0) {
    const colon = authority.slice(0, at).indexOf(':')
    for (const [a, b] of (colon < 0
      ? [[0, at]]
      : [
          [0, colon],
          [colon + 1, at],
        ]) as [number, number][]) {
      const val = decode(part(v, start + a, start + b), 'url')
      scan.add(val, 'userinfo')
      shapes(scan, val)
    }
  }
  const hash = s.indexOf('#') < 0 ? s.length : s.indexOf('#')
  const q = s.slice(0, hash).indexOf('?')
  shapes(scan, decode(part(v, start + at + 1, q < 0 ? hash : q), 'url'))
  if (q >= 0) params(scan, part(v, q + 1, hash), 'url')
  if (hash < s.length) shapes(scan, part(v, hash + 1))
}

export function header(scan: Scan, v: View, name: string) {
  scan.observe(v)
  if (/^(set-)?cookie$/i.test(name)) {
    for (const m of v.text.matchAll(/[^;]+/g)) {
      const eq = m[0].indexOf('=')
      if (eq >= 0) {
        let a = m.index + eq + 1,
          b = m.index + m[0].trimEnd().length
        while (a < b && /\s/.test(v.text[a]!)) a++
        if (v.text[a] === '"' && v.text[b - 1] === '"') {
          a++
          b--
        }
        const val = part(v, a, b, 'cookie')
        scan.add(val, 'cookie')
        shapes(scan, val)
      }
      if (/^set/i.test(name)) break
    }
  } else if (/^(proxy-)?authorization$/i.test(name)) {
    const prefix = v.text.match(/^\s*\S+[ \t]+/)?.[0] ?? ''
    const val = part(v, prefix.length, v.text.trimEnd().length)
    scan.add(val, /^\s*bearer/i.test(prefix) ? 'bearer' : 'field')
    shapes(scan, val)
  } else inspect(scan, v, name)
}

export function inspect(scan: Scan, v: View, name = '', log = false) {
  scan.observe(v)
  if (sensitive(name)) scan.add(v, 'field')
  if (qualifiesForEntropy(v.text, name)) scan.add(v, 'entropy')
  let cursor = 0
  for (const m of v.text.matchAll(/\b[a-z][\w+.-]{0,31}:\/\/[^\s<>"']+/gi)) {
    if (log) assignments(scan, part(v, cursor, m.index))
    shapes(scan, part(v, cursor, m.index))
    cursor = m.index + m[0].length
    url(scan, part(v, m.index, cursor, 'url'))
  }
  if (log) assignments(scan, part(v, cursor))
  shapes(scan, part(v, cursor))
}

export function raw(scan: Scan, v: View) {
  let cursor = 0
  for (const m of v.text.matchAll(
    /^[ \t]*((?:set-)?cookie|x-api-key|(?:proxy-)?authorization):[ \t]*([^\r\n]*)/gim,
  )) {
    const end = m.index + m[0].length
    if (/^authorization$/i.test(m[1]!) && /^bearer\s/i.test(m[2]!)) continue
    inspect(scan, part(v, cursor, m.index), '', true)
    header(scan, part(v, end - m[2]!.length, end, 'header'), m[1]!)
    cursor = end
  }
  inspect(scan, part(v, cursor), '', true)
}

function assignments(scan: Scan, v: View) {
  for (const m of v.text.matchAll(/\b([\w.-]{1,128})[ \t]*[=:][ \t]*["']?([^\s"',;]+)/g)) {
    const end = m.index + m[0].length
    const val = part(v, end - m[2]!.length, end)
    if (sensitive(m[1]!)) scan.add(val, 'field')
    else if (qualifiesForEntropy(val.text, m[1])) scan.add(val, 'entropy')
  }
}
