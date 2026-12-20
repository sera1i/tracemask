import { qualifiesForEntropy } from './candidates.js'
import { assignment, detect } from './detectors.js'
import { decode, fail, slice } from './source.js'
import type { Scan, Source } from './source.js'

export function parameters(scan: Scan, source: Source, mode: 'url' | 'form') {
  const s = mode === 'form' ? slice(source, 0, undefined, 'form') : source
  for (const m of s.text.matchAll(/[^&]+/g)) {
    const pair = slice(s, m.index, m.index + m[0].length)
    const eq = pair.text.indexOf('=')
    const key = decode(slice(pair, 0, eq < 0 ? undefined : eq, mode === 'url' ? 'url-query-key' : undefined), mode)
    scan.observe(key)
    if (eq < 0) continue
    const value = decode(slice(pair, eq + 1, undefined, mode === 'url' ? 'url-query' : undefined), mode)
    detect(scan, value)
    assignment(scan, value, key.text, 'query')
  }
}

export function readUrl(scan: Scan, source: Source) {
  const schemeLength = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.exec(source.text)?.[0].length ?? 0
  const s = slice(source, schemeLength, undefined, 'url')
  scan.reserve(s.text)
  const authority = schemeLength ? s.text.split(/[/?#]/, 1)[0]! : ''
  const at = authority.lastIndexOf('@')
  if (at >= 0) {
    const colon = authority.indexOf(':')
    const parts: [number, number][] = colon < 0 || colon > at ? [[0, at]] : [[0, colon], [colon + 1, at]]
    for (const [start, end] of parts) {
      const credential = decode(slice(s, start, end, start === 0 ? 'url-username' : 'url-password'), 'url')
      detect(scan, credential)
      scan.add(credential, 'userinfo')
    }
  }
  detect(scan, decode(slice(s, at + 1, authority.length, 'url-host'), 'url'))
  const hash = s.text.indexOf('#')
  const end = hash < 0 ? s.text.length : hash
  const query = s.text.indexOf('?')
  const pathEnd = query >= 0 && query < end ? query : end
  detect(scan, decode(slice(s, authority.length, pathEnd, 'url-path'), 'url'))
  if (pathEnd < end) parameters(scan, slice(s, query + 1, end), 'url')
  if (hash >= 0) detect(scan, decode(slice(s, hash + 1, undefined, 'url-fragment'), 'url'))
}

function cookies(scan: Scan, s: Source, single: boolean) {
  scan.observe(s)
  for (const pair of s.text.matchAll(/[^;]+/g)) {
    const eq = pair[0].indexOf('=')
    if (eq < 0) {
      if (single) break
      continue
    }
    const part = pair[0].slice(eq + 1)
    const trimmed = part.trim()
    const quoted = trimmed.startsWith('"') && trimmed.endsWith('"')
    const start = pair.index + eq + 1 + part.length - part.trimStart().length
    const value = slice(s, start + Number(quoted), start + trimmed.length - Number(quoted), 'cookie')
    detect(scan, value)
    scan.add(value, 'cookie')
    if (single) break
  }
}

export function header(scan: Scan, source: Source, name: string) {
  const s = slice(source, 0, undefined, 'header')
  const key = name.toLowerCase()
  if (key === 'cookie' || key === 'set-cookie') return cookies(scan, s, key === 'set-cookie')
  if (key === 'authorization' || key === 'proxy-authorization') {
    const prefix = /^\s*[\w-]+[ \t]+/.exec(s.text)?.[0] ?? ''
    const value = slice(s, prefix.length, s.text.trimEnd().length)
    scan.add(value, /^Bearer\s/i.test(prefix.trimStart()) ? 'bearer' : 'field')
    detect(scan, value)
    return
  }
  if (key === 'x-api-key' || key === 'api-key') {
    const value = slice(s, s.text.length - s.text.trimStart().length, s.text.trimEnd().length)
    detect(scan, value)
    scan.add(value, 'field')
  } else {
    readText(scan, s)
    assignment(scan, s, name)
  }
}

function plain(scan: Scan, s: Source) {
  detect(scan, s)
  if (!scan.detecting) return
  // Consume only the label so a following assignment gets its own match.
  const payload = /[^\s"',;]{1,256}(?=[\s"',;]|$)/y
  for (const m of s.text.matchAll(/\b([\w.-]{1,128})[ \t]*[:=][ \t]*["']?/g)) {
    const start = m.index + m[0].length
    payload.lastIndex = start
    const value = payload.exec(s.text)?.[0]
    if (value && qualifiesForEntropy(value, m[1])) scan.add(s, 'entropy', start, start + value.length)
  }
}

function urlEnd(text: string, start: number, quoted: boolean) {
  const adjacentUrl = /[\]}),;.([{]+'[a-z][a-z0-9+.-]{0,31}:\/\/(?=[^\s<>"])/iy
  // A comma alone is ambiguous. Require a complete quoted sibling after any identifiers.
  const adjacentArgument = /,(?:[a-zA-Z_$][\w$]*,)*'(?:[^'\\\r\n]|\\.)*'(?=[,\])])/y
  let closing: number | undefined
  let backslashes = 0
  let i = start
  for (; i < text.length && !/[\s<>"]/.test(text[i]!); i++) {
    const char = text[i]!
    if (quoted && char === "'" && backslashes % 2 === 0) {
      // Keep the last plausible delimiter unless the following syntax confirms a boundary.
      const next = text[i + 1]
      if (!next || /[\s<>"\]}),;.]/.test(next)) {
        closing = i
        adjacentUrl.lastIndex = i + 1
        adjacentArgument.lastIndex = i + 1
        if (adjacentUrl.test(text) || adjacentArgument.test(text)) break
      }
    }
    backslashes = char === '\\' ? backslashes + 1 : 0
  }
  return closing ?? i
}

// Never run an email matcher across the userinfo/host separator.
export function readText(scan: Scan, s: Source) {
  scan.reserve(s.text)
  let cursor = 0
  const contexts = /\b([a-z][a-z0-9+.-]{0,31}:\/\/)(?=[^\s<>"])|^(?:[ \t]*)(set-cookie|cookie|(?:x-)?api-key|authorization|proxy-authorization):[ \t]*([^\r\n]*)/gim
  for (let m; (m = contexts.exec(s.text));) {
    if (cursor < m.index) plain(scan, slice(s, cursor, m.index))
    cursor = m.index + m[0].length
    if (m[1]) {
      cursor = urlEnd(s.text, cursor, s.text[m.index - 1] === "'")
      contexts.lastIndex = cursor
      readUrl(scan, slice(s, m.index, cursor))
    } else {
      header(scan, slice(s, cursor - m[3]!.length, cursor), m[2]!)
    }
  }
  if (cursor < s.text.length) plain(scan, slice(s, cursor))
}

export function readEnv(scan: Scan, root: Source) {
  for (const m of root.text.matchAll(/[^\r\n]+/g)) {
    const line = slice(root, m.index, m.index + m[0].length)
    const text = line.text
    let i = /^[ \t]*/.exec(text)![0].length
    if (i === text.length) continue
    if (text[i] !== '#') {
      const prefix = /^(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=[ \t]*/.exec(text.slice(i))
      if (!prefix) fail('INVALID_ENV', line.at(i))
      i += prefix[0].length
      const quote = text[i] === '"' || text[i] === "'" ? text[i++] : undefined
      const start = i
      while (i < text.length) {
        const c = text[i]!
        if (quote ? c === quote : /[ \t]/.test(c) || (c === '#' && i === start)) break
        if (!quote && /['"]/.test(c)) fail('INVALID_ENV', line.at(i))
        if (c === '\\' && quote !== "'") i++
        i++
      }
      if (i > text.length || (quote && text[i] !== quote)) fail('INVALID_ENV', line.at(start))
      const field = slice(line, start, i, quote === "'" ? 'env-single' : quote ? 'env-double' : 'env-bare')
      const value = quote === "'" ? field : decode(field, quote ? 'env' : 'bare')
      readText(scan, value)
      assignment(scan, value, prefix[1]!)
      if (quote) {
        i++
        if (i < text.length && !/[ \t]/.test(text[i]!)) fail('INVALID_ENV', line.at(i))
      }
      while (i < text.length && /[ \t]/.test(text[i]!)) i++
      if (i < text.length && text[i] !== '#') fail('INVALID_ENV', line.at(i))
    }
    if (i < text.length) readText(scan, slice(line, i + 1, undefined, 'comment'))
  }
}
