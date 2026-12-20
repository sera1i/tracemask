import { compareTypes, resolveMatches } from './candidates.js'
import { readHar } from './har.js'
import { looksLikeHar, parseJson, readJson } from './json.js'
import { fail, Scan, wrap } from './source.js'
import type { Source } from './source.js'
import { readEnv, readText } from './text.js'
import type {
  DetectorId, Failure, Finding, Occurrence, SanitizeOptions, SanitizeResult, SpanMatch,
} from './types.js'

export const limit = 16 * 1024 * 1024

export function inspect(text: string, options: SanitizeOptions, detecting: boolean) {
  if (text.length > limit) fail('LIMIT')
  const scan = new Scan(options.maskKeys ?? false, detecting)
  const root: Source = { text, context: [], at: i => i }
  scan.reserve(text)
  let format = options.format
  if (!format) {
    if (/^\s*[[{]/.test(text)) format = 'json'
    else {
      format = 'raw'
      for (const [line] of text.matchAll(/[^\r\n]+/g)) {
        if (/^\s*(?:#|$)/.test(line)) continue
        if (/^\s*(?:export\s+)?[a-z_]\w*\s*=/i.test(line)) format = 'env'
        break
      }
    }
  }
  if (format === 'raw') readText(scan, { ...root, context: ['raw'] })
  else if (format === 'env') readEnv(scan, root)
  else {
    const json = parseJson(root)
    if (!options.format && looksLikeHar(json)) format = 'har'
    if (format === 'har') readHar(scan, json)
    else if (format === 'json') readJson(scan, json)
    else fail('INVALID_OUTPUT')
  }
  scan.skipped.sort((a, b) => a.start - b.start)
  return { format, scan }
}

function render(input: string, matches: readonly SpanMatch[], reserved: Set<string>) {
  const types = new Map<string, DetectorId>()
  for (const { decoded, detector } of matches) {
    const current = types.get(decoded)
    if (!current || compareTypes(detector, current) < 0) types.set(decoded, detector)
  }
  const counters = new Map<DetectorId, number>()
  const groups = new Map<string, { id: string; type: DetectorId; decoded: string; occurrences: Occurrence[] }>()
  for (const [decoded, type] of types) {
    let n = counters.get(type) ?? 0
    let id: string
    do {
      id = 'TM_' + type.toUpperCase() + '_' + String(++n).padStart(2, '0')
    } while (reserved.has(id))
    counters.set(type, n)
    groups.set(decoded, { id, type, decoded, occurrences: [] })
  }

  // Build disjoint slices from the right without repeatedly copying the document.
  const pieces: string[] = []
  const findings: Finding[] = []
  let cursor = input.length
  let size = input.length
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i]!
    const token = wrap(groups.get(m.decoded)!.id, m.context)
    pieces.push(input.slice(m.end, cursor), token)
    size += token.length - (m.end - m.start)
    cursor = m.start
  }
  if (size > limit) fail('LIMIT')
  pieces.push(input.slice(0, cursor))
  const text = pieces.reverse().join('')
  let delta = 0
  for (const { start, end, context, decoded, detector } of matches) {
    const entry = groups.get(decoded)!
    const token = wrap(entry.id, context)
    const output = { start: start + delta, end: start + delta + token.length }
    delta = output.end - end
    findings.push({ start, end, output, detector, id: entry.id })
    entry.occurrences.push({ output, token, context, raw: input.slice(start, end) })
  }
  return { text, findings, entries: [...groups.values()] }
}

function collisions(before: Scan, after: Scan, findings: Finding[], matches: readonly SpanMatch[]) {
  const unexpected = new Set<string>()
  const remaining = new Map(after.markers)
  for (const [i, f] of findings.entries()) {
    const marker = remaining.get(f.output.start)
    const context = matches[i]!.context
    if (!marker || marker.id !== f.id || marker.end !== f.output.end ||
        marker.context.join() !== context.join() || marker.token !== wrap(f.id, context)) unexpected.add(f.id)
    remaining.delete(f.output.start)
  }
  let i = 0
  let delta = 0
  for (const old of [...before.markers.values()].sort((a, b) => a.start - b.start)) {
    while (i < findings.length && findings[i]!.end <= old.start) {
      const f = findings[i++]!
      delta = f.output.end - f.end
    }
    if (i < findings.length && findings[i]!.start < old.end) continue
    const current = remaining.get(old.start + delta)
    if (!current || current.token !== old.token || current.end !== old.end + delta) fail('COLLISION')
    remaining.delete(current.start)
  }
  for (const marker of remaining.values()) unexpected.add(marker.id)
  return unexpected
}

function sanitizeDocument(input: string, options: SanitizeOptions): SanitizeResult {
  const { scan, format } = inspect(input, options, true)
  const resolved = resolveMatches(scan.candidates)
  if (!resolved.ok) return resolved
  for (let attempt = 0; attempt <= 32; attempt++) {
    const { text, entries, findings } = render(input, resolved.matches, scan.reserved)
    if (findings.length) {
      const after = inspect(text, { format, maskKeys: scan.maskKeys }, false).scan
      const conflicts = collisions(scan, after, findings, resolved.matches)
      if (conflicts.size) {
        for (const id of conflicts) scan.reserved.add(id)
        continue
      }
    }
    return {
      ok: true, text, findings, skipped: scan.skipped,
      vault: { version: 1, format, maskKeys: scan.maskKeys, sanitized: text, entries },
    }
  }
  fail('COLLISION')
}

export function sanitize(input: string, options: SanitizeOptions = {}): SanitizeResult {
  try {
    return sanitizeDocument(input, options)
  } catch (error) {
    if (error && typeof error === 'object' && 'ok' in error && error.ok === false) return error as Failure
    return { ok: false, code: 'INVALID_OUTPUT' }
  }
}
