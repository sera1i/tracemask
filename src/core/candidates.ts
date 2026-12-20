import type { DetectorId, Failure, SpanMatch } from './types.js'

const rank: Record<DetectorId, number> = {
  pem: 1,
  jwt: 2,
  aws: 3,
  github: 3,
  stripe: 3,
  openai: 3,
  bearer: 4,
  cookie: 5,
  field: 5,
  query: 5,
  userinfo: 5,
  email: 6,
  ipv6: 7,
  ipv4: 8,
  entropy: 9,
}
const lexical = (a: string, b: string) => (a < b ? -1 : Number(a > b))
export const compareTypes = (a: DetectorId, b: DetectorId) => rank[a] - rank[b] || lexical(a, b)

export function compareMatches(a: SpanMatch, b: SpanMatch) {
  return (
    rank[a.detector] - rank[b.detector] ||
    b.end - b.start - (a.end - a.start) ||
    a.start - b.start ||
    lexical(a.detector, b.detector)
  )
}

export function resolveMatches(
  input: readonly SpanMatch[],
): Failure | { ok: true; matches: SpanMatch[] } {
  const matches: SpanMatch[] = []
  const conflict = { ok: false, code: 'OVERLAP' } as const
  let previous: SpanMatch | undefined
  for (const m of [...input].sort(compareMatches)) {
    if (
      previous &&
      !compareMatches(previous, m) &&
      (previous.decoded !== m.decoded || previous.context.join() !== m.context.join())
    )
      return conflict
    previous = m
    let lo = 0,
      hi = matches.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (matches[mid]!.end <= m.start) lo = mid + 1
      else hi = mid
    }
    if ((matches[lo]?.start ?? Infinity) >= m.end) matches.splice(lo, 0, m)
  }
  // Compare the unions, including coverage by touching winners.
  let i = 0,
    end = -1
  for (const m of [...input].sort((a, b) => a.start - b.start)) {
    let cursor = Math.max(end, m.start)
    while (cursor < m.end) {
      const next = matches[i++]
      if (!next || next.start > cursor) return conflict
      end = cursor = next.end
    }
  }
  return { ok: true, matches }
}

export const sensitive = (name: string) =>
  /(?:password|passwd|pwd|secret|token|apiKey|accessKey|privateKey|sessionId|signature|auth)$/i.test(
    name.replace(/[-_.]/g, ''),
  )

export function qualifiesForEntropy(value: string, fieldName = '') {
  if (
    !/(secret|password|token|api[-_]?key|credential)/i.test(fieldName) ||
    /asset|image|base64|public/i.test(fieldName) ||
    !/^[\w+./=~-]{24,256}$/.test(value) ||
    /^(?:[\da-f]{40}|[\da-f]{64}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i.test(value) ||
    /^(?:[.~]?\/)|\/.*\//.test(value)
  )
    return false
  if ([/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(value)).length < 3) return false
  const counts = new Map<string, number>()
  for (const c of value) counts.set(c, (counts.get(c) ?? 0) + 1)
  let bits = 0
  for (const count of counts.values()) {
    const p = count / value.length
    bits -= p * Math.log2(p)
  }
  return bits >= 4
}
