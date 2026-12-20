import type {
  RestoreResult,
  SanitizeOptions,
  SanitizeResult,
  SanitizeVault,
  SpanMatch,
  Occurrence,
  Finding,
  Failure,
  Context,
} from './types.js'
import { compareTypes, resolveMatches } from './candidates.js'
import { auto, collect } from './formats.js'
import { fail } from './source.js'
export type * from './types.js'

function wrap(id: string, context: Context) {
  return context.some(
    (layer) => layer.startsWith('env-') || ['url', 'form', 'header', 'cookie'].includes(layer),
  )
    ? id
    : '<<' + id + '>>'
}

function allocate(input: string, matches: readonly SpanMatch[], reserved: Set<string>) {
  const types = new Map<string, SpanMatch['detector']>()
  for (const { decoded, detector } of matches) {
    const prev = types.get(decoded)
    if (!prev || compareTypes(detector, prev) < 0) types.set(decoded, detector)
  }
  const counters = new Map<string, number>()
  const groups = new Map<
    string,
    { id: string; type: SpanMatch['detector']; decoded: string; occurrences: Occurrence[] }
  >()
  const findings: Finding[] = []
  let text = '',
    cursor = 0
  for (const { start, end, context, decoded, detector } of matches) {
    let entry = groups.get(decoded)
    if (!entry) {
      const type = types.get(decoded)!
      let n = counters.get(type) ?? 0,
        id: string
      do {
        id = 'TM_' + type.toUpperCase() + '_' + String(++n).padStart(2, '0')
      } while (reserved.has(id))
      counters.set(type, n)
      entry = { id, type, decoded, occurrences: [] }
      groups.set(decoded, entry)
    }
    const id = entry.id,
      token = wrap(id, context)
    text += input.slice(cursor, start)
    const output = { start: text.length, end: text.length + token.length }
    text += token
    entry.occurrences.push({ output, context, token, raw: input.slice(start, end) })
    findings.push({ start, end, detector, id, output })
    cursor = end
  }
  return { text: text + input.slice(cursor), entries: [...groups.values()], findings }
}

export function sanitize(input: string, options: SanitizeOptions = {}): SanitizeResult {
  try {
    const format = options.format ?? auto(input),
      maskKeys = options.maskKeys ?? false
    const scan = collect(input, format, maskKeys)
    const resolved = resolveMatches(scan.matches)
    if (!resolved.ok) return resolved
    for (let attempt = 0; attempt <= 32; attempt++) {
      const { text, entries, findings } = allocate(input, resolved.matches, scan.reserved)
      const check = collect(text, format, maskKeys)
      const issued = new Set(entries.map((e) => e.id))
      const expected = new Map(findings.map((f) => [f.output.start, f]))
      const conflicts = new Set<string>()
      for (const [start, m] of check.markers) {
        if (!issued.has(m.id)) continue
        const f = expected.get(start)
        if (f?.id !== m.id || f.output.end !== m.end) conflicts.add(m.id)
        else expected.delete(start)
      }
      for (const f of expected.values()) conflicts.add(f.id)
      if (!conflicts.size)
        return {
          ok: true,
          text,
          findings,
          skipped: scan.skipped,
          vault: { version: 1, format, maskKeys, sanitized: text, entries },
        }
      for (const id of conflicts) scan.reserved.add(id)
    }
    return { ok: false, code: 'COLLISION' }
  } catch (e) {
    return (e as Failure)?.ok === false ? (e as Failure) : { ok: false, code: 'INVALID_OUTPUT' }
  }
}

function splice(input: string, edits: Occurrence[]) {
  let text = '',
    cursor = 0
  for (const { output, raw, token } of edits.sort((a, b) => a.output.start - b.output.start)) {
    if (output.start < cursor || input.slice(output.start, output.end) !== token) fail('INVALID_VAULT')
    text += input.slice(cursor, output.start) + raw
    cursor = output.end
  }
  return text + input.slice(cursor)
}

function validate(v: SanitizeVault) {
  if (
    v.version !== 1 ||
    !['raw', 'env', 'json', 'har'].includes(v.format) ||
    typeof v.maskKeys !== 'boolean' ||
    typeof v.sanitized !== 'string' ||
    !Array.isArray(v.entries)
  )
    fail('INVALID_VAULT')
  const edits = v.entries.flatMap((entry) => entry.occurrences)
  const text = splice(v.sanitized, edits)
  const canonical = sanitize(text, v)
  if (
    !canonical.ok ||
    canonical.text !== v.sanitized ||
    JSON.stringify(canonical.vault.entries) !== JSON.stringify(v.entries)
  )
    fail('INVALID_VAULT')
  return { ok: true, text, restored: edits.length } as const
}

export function restore(input: string, vault: unknown): RestoreResult {
  const v = vault as SanitizeVault
  try {
    const original = validate(v)
    if (input === v.sanitized) return original
  } catch {
    return { ok: false, code: 'INVALID_VAULT' }
  }
  try {
    const scan = collect(input, v.format, v.maskKeys)
    const entries = new Map(v.entries.map((e) => [e.id, e]))
    const edits: Occurrence[] = []
    for (const [start, { id, end, context, token }] of scan.markers) {
      const entry = entries.get(id)
      if (!entry) continue
      const compatible = entry.occurrences.filter(
        (o) => o.token === token && o.context.join() === context.join(),
      )
      if (!compatible.length) fail('INCOMPATIBLE_CONTEXT')
      const raw = compatible[0]!.raw
      if (compatible.some((o) => o.raw !== raw)) fail('AMBIGUOUS_RESTORE')
      edits.push({ output: { start, end }, token: input.slice(start, end), context, raw })
    }
    const text = splice(input, edits)
    collect(text, v.format, v.maskKeys)
    return { ok: true, text, restored: edits.length }
  } catch (e) {
    return (e as Failure)?.ok === false ? (e as Failure) : { ok: false, code: 'INCOMPATIBLE_CONTEXT' }
  }
}
