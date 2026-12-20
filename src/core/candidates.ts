import type { DetectorId, Failure, SpanMatch } from './types.js'

const priority: Record<DetectorId, number> = {
  pem: 1, jwt: 2, openai: 3, aws: 3, github: 3, stripe: 3, bearer: 3,
  userinfo: 5, query: 5, cookie: 5, field: 5, email: 6, ipv6: 7, ipv4: 8, entropy: 9,
}

function lexical(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function compareTypes(a: DetectorId, b: DetectorId) {
  return priority[a] - priority[b] || lexical(a, b)
}

export function compareMatches(a: SpanMatch, b: SpanMatch) {
  return priority[a.detector] - priority[b.detector] ||
    (b.end - b.start) - (a.end - a.start) || a.start - b.start || lexical(a.detector, b.detector)
}

export function resolveMatches(matches: readonly SpanMatch[]):
  Failure | { readonly ok: true; readonly matches: readonly SpanMatch[] } {
  const ordered = [...matches].sort(compareMatches)
  // Compress endpoints into elementary intervals. Each accepted interval fills
  // its cells once. A prefix sum tree tests intersections in logarithmic time.
  const coords = [...new Set(matches.flatMap(m => [m.start, m.end]))].sort((a, b) => a - b)
  const index = new Map(coords.map((x, i) => [x, i]))
  const tree = new Uint32Array(coords.length + 1)
  function covered(i: number) {
    let sum = 0
    for (; i > 0; i -= i & -i) sum += tree[i]!
    return sum
  }

  const winners: SpanMatch[] = []
  let previous: SpanMatch | undefined
  for (const m of ordered) {
    if (m.end <= m.start || (previous && !compareMatches(previous, m) &&
      (previous.decoded !== m.decoded || previous.context.join() !== m.context.join()))) {
      return { ok: false, code: 'OVERLAP', offset: m.start }
    }
    previous = m
    const lo = index.get(m.start)!
    const hi = index.get(m.end)!
    if (covered(hi) !== covered(Math.max(0, lo - 1))) continue
    winners.push(m)
    for (let cell = lo; cell < hi; cell++) {
      for (let i = cell + 1; i < tree.length; i += i & -i) tree[i] = tree[i]! + 1
    }
  }
  for (const m of ordered) {
    const lo = index.get(m.start)!
    const hi = index.get(m.end)!
    if (covered(hi) - covered(lo) !== hi - lo) return { ok: false, code: 'OVERLAP', offset: m.start }
  }
  return { ok: true, matches: winners.sort((a, b) => a.start - b.start) }
}

export function sensitive(name: string) {
  const normalized = name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()
  return /(?:^|[_.-])(?:password|passwd|pwd|pass|secret|token|api[_-]?key|access[_-]?key(?:_id)?|secret[_-]?key|private[_-]?key|auth|authorization|session(?:[_-]?id)?|signature|credential|apikey)$/.test(normalized)
}

export function qualifiesForEntropy(value: string, fieldName = ''): boolean {
  if (!sensitive(fieldName) || value.length < 24 || value.length > 256 ||
    !/^[A-Za-z0-9._~+/=-]+$/.test(value) || /^(?:[./]|[\w.-]+\/.*\/)/.test(value) ||
    /^(?:[a-f\d]{40}|[a-f\d]{64}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(value)) return false
  if ([/[A-Z]/, /[a-z]/, /\d/, /[^a-zA-Z0-9]/].filter(re => re.test(value)).length < 3) return false
  const counts = new Map<string, number>()
  for (const c of value) counts.set(c, (counts.get(c) ?? 0) + 1)
  let entropy = 0
  for (const count of counts.values()) {
    const p = count / value.length
    entropy -= p * Math.log2(p)
  }
  return entropy >= 4
}
