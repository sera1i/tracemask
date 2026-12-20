import { qualifiesForEntropy, sensitive } from './candidates.js'
import type { DetectorId } from './types.js'
import type { Scan, Source } from './source.js'

const providers: readonly [DetectorId, RegExp][] = [
  ['aws', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['github', /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{40,255})\b/g],
  ['openai', /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,256}(?![\w-])/g],
  ['stripe', /\b[rs]k_(?:live|test)_[A-Za-z0-9]{24,128}\b/g],
]

function jwtObject(segment: string): Record<string, unknown> | undefined {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  if (segment.length % 4 === 1) return
  let bits = 0
  let buffer = 0
  let encoded = ''
  for (const c of segment) {
    buffer = (buffer << 6) | alphabet.indexOf(c)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      encoded += '%' + ((buffer >> bits) & 255).toString(16).padStart(2, '0')
    }
  }
  try {
    const obj: unknown = JSON.parse(decodeURIComponent(encoded))
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj as Record<string, unknown>
  } catch {
    return
  }
}

function ipv4(value: string) {
  const parts = value.split('.')
  return parts.length === 4 && parts.every(p => /^(?:0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255)
}

function ipv6(value: string) {
  if (value.includes('.')) {
    const offset = value.lastIndexOf(':') + 1
    if (!offset || !ipv4(value.slice(offset))) return false
    value = value.slice(0, offset) + '0:0'
  }
  const halves = value.split('::')
  if (halves.length > 2) return false
  const groups = halves.flatMap(h => h ? h.split(':') : [])
  return (halves.length === 2 ? groups.length < 8 : groups.length === 8) &&
    groups.every(part => /^[a-f\d]{1,4}$/i.test(part))
}

function addresses(scan: Scan, s: Source) {
  for (const m of s.text.matchAll(/(?<![\w.+%-])[\w.+%-]{1,64}@[a-z\d.-]{1,253}/gi)) {
    const email = m[0].replace(/\.+$/, '')
    const [local, domain] = email.split('@')
    if (!local || !domain || local.startsWith('.') || local.endsWith('.') || email.includes('..')) continue
    if (!/\.[a-z]{2,63}$/i.test(domain) ||
      domain.split('.').some(label => label.length > 63 || label.startsWith('-') || label.endsWith('-'))) continue
    scan.add(s, 'email', m.index, m.index + email.length)
  }
  for (const m of s.text.matchAll(/[a-f\d:.]+/gi)) {
    const literal = m[0].endsWith('.') ? m[0].slice(0, -1) : m[0]
    if (literal.length < 2 || literal.length > 45 || !literal.includes(':')) continue
    if (/\w/.test(s.text[m.index - 1] ?? '') || /\w/.test(s.text[m.index + literal.length] ?? '')) continue
    if (ipv6(literal)) scan.add(s, 'ipv6', m.index, m.index + literal.length)
  }
  for (const m of s.text.matchAll(/(?<![\w.])\d{1,3}(?:\.\d{1,3}){3}(?!\w|\.\d)/g)) {
    if (ipv4(m[0])) scan.add(s, 'ipv4', m.index, m.index + m[0].length)
  }
}

export function detect(scan: Scan, s: Source) {
  scan.observe(s)
  if (!scan.detecting) return
  const pending = new Map<string, number>()
  for (const m of s.text.matchAll(/-----(BEGIN|END) ((?:[A-Z0-9-]{1,24} )?PRIVATE KEY)-----/g)) {
    const label = m[2]!
    if (m[1] === 'BEGIN') pending.set(label, m.index)
    else {
      const start = pending.get(label)
      if (start !== undefined) scan.add(s, 'pem', start, m.index + m[0].length)
      pending.delete(label)
    }
  }
  for (const m of s.text.matchAll(/(?<![\w-])(?=(([\w-]{2,4096})\.([\w-]{2,65536})\.[\w-]{1,8192})(?![\w-]))/g)) {
    if (typeof jwtObject(m[2]!)?.alg === 'string' && jwtObject(m[3]!)) {
      scan.add(s, 'jwt', m.index, m.index + m[1]!.length)
    }
  }
  for (const [id, pattern] of providers) {
    for (const m of s.text.matchAll(pattern)) scan.add(s, id, m.index, m.index + m[0].length)
  }
  for (const m of s.text.matchAll(/\bBearer[ \t]+([a-z\d._~+/-]+=*)/gi)) {
    const end = m.index + m[0].length
    scan.add(s, 'bearer', end - m[1]!.length, end)
  }
  addresses(scan, s)
}

export function assignment(scan: Scan, s: Source, name: string, detector: DetectorId = 'field') {
  if (!scan.detecting || !sensitive(name)) return
  // For a structured Authorization field the scheme is public syntax.
  const scheme = /(?:^|[-_])authorization$/i.test(name)
    ? /^\s*(?:Bearer|Basic|Digest|Token)[ \t]+/i.exec(s.text)?.[0] : undefined
  if (scheme) {
    scan.add(s, detector, scheme.length, s.text.trimEnd().length)
    return
  }
  scan.add(s, detector)
  if (qualifiesForEntropy(s.text, name)) scan.add(s, 'entropy')
}
