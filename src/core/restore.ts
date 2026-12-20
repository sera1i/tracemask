import { inspect, limit, sanitize } from './sanitize.js'
import { fail } from './source.js'
import type { Range16, RestoreResult, SanitizeVault } from './types.js'

interface Edit extends Range16 { raw: string }

function splice(text: string, edits: Edit[]) {
  const parts: string[] = []
  let cursor = 0
  let size = 0
  for (const { start, end, raw } of edits.sort((a, b) => a.start - b.start)) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < cursor ||
      end <= start || end > text.length || typeof raw !== 'string') fail('INVALID_VAULT')
    size += start - cursor + raw.length
    if (size > limit) fail('LIMIT')
    parts.push(text.slice(cursor, start), raw)
    cursor = end
  }
  if (size + text.length - cursor > limit) fail('LIMIT')
  parts.push(text.slice(cursor))
  return { ok: true, text: parts.join(''), restored: edits.length } as const
}

// Walk the known canonical shape, independent of serialized property order.
function same(expected: unknown, actual: unknown): boolean {
  if (expected === actual) return true
  if (!expected || !actual || typeof expected !== 'object' || typeof actual !== 'object') return false
  if (Array.isArray(expected) !== Array.isArray(actual)) return false
  if (Array.isArray(expected) && Array.isArray(actual) && expected.length !== actual.length) return false
  const keys = Object.keys(expected)
  return keys.length === Object.keys(actual).length && keys.every(key =>
    Object.hasOwn(actual, key) && same(Reflect.get(expected, key), Reflect.get(actual, key)))
}

function validate(value: unknown) {
  const v = value as SanitizeVault
  if (!v || v.version !== 1 || typeof v.sanitized !== 'string' || v.sanitized.length > limit ||
      typeof v.maskKeys !== 'boolean' || !Array.isArray(v.entries)) fail('INVALID_VAULT')
  const edits: Edit[] = []
  for (const entry of v.entries) {
    if (!Array.isArray(entry.occurrences)) fail('INVALID_VAULT')
    for (const { output, token, raw } of entry.occurrences) {
      if (v.sanitized.slice(output.start, output.end) !== token) fail('INVALID_VAULT')
      edits.push({ start: output.start, end: output.end, raw })
    }
  }
  const original = splice(v.sanitized, edits)
  const canonical = sanitize(original.text, { format: v.format, maskKeys: v.maskKeys })
  if (!canonical.ok || !same(canonical.vault, value)) fail('INVALID_VAULT')
  return { original, vault: canonical.vault }
}

export function restore(input: string, value: unknown): RestoreResult {
  let validated: ReturnType<typeof validate>
  try {
    validated = validate(value)
  } catch {
    return { ok: false, code: 'INVALID_VAULT' }
  }
  const { original, vault } = validated
  if (input === vault.sanitized) return original
  if (input.length > limit) return { ok: false, code: 'LIMIT' }
  try {
    const options = { format: vault.format, maskKeys: vault.maskKeys }
    const { scan } = inspect(input, options, false)
    const entries = new Map<string, Map<string, Set<string>>>()
    for (const entry of vault.entries) {
      const contexts = new Map<string, Set<string>>()
      for (const o of entry.occurrences) {
        const key = o.token + ':' + o.context.join()
        const spellings = contexts.get(key) ?? new Set<string>()
        spellings.add(o.raw)
        contexts.set(key, spellings)
      }
      entries.set(entry.id, contexts)
    }
    const edits: Edit[] = []
    for (const marker of scan.markers.values()) {
      const entry = entries.get(marker.id)
      if (!entry) continue
      // A raw spelling already includes every layer of escaping. Reuse it
      // only when that complete layer stack and wrapper are unchanged.
      const spellings = entry.get(marker.token + ':' + marker.context.join())
      if (!spellings) return { ok: false, code: 'INCOMPATIBLE_CONTEXT' }
      if (spellings.size > 1) return { ok: false, code: 'AMBIGUOUS_RESTORE' }
      edits.push({ ...marker, raw: [...spellings][0]! })
    }
    const result = splice(input, edits)
    inspect(result.text, options, false)
    return result
  } catch {
    return { ok: false, code: 'INCOMPATIBLE_CONTEXT' }
  }
}
