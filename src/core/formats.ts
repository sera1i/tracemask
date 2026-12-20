import { Scan, part, decode, fail, type View } from './source.js'
import { raw, inspect, params, header } from './detect.js'
import { sensitive } from './candidates.js'
import type { Format } from './types.js'

function env(scan: Scan, v: View) {
  for (const m of v.text.matchAll(/[^\r\n]+/g)) {
    const s = m[0],
      base = m.index
    const line = part(v, base, base + s.length)
    if (!s.trim()) continue
    let i = s.length - s.trimStart().length
    if (s[i] !== '#') {
      const prefix = s.match(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=[ \t]*/)
      if (!prefix) fail('INVALID_ENV')
      i = prefix[0].length
      const quote = s[i] === '"' || s[i] === "'" ? s[i++] : ''
      const start = i
      while (i < s.length) {
        if (quote ? s[i] === quote : /\s/.test(s[i]!) || (i === start && s[i] === '#')) break
        if (!quote && /['"]/.test(s[i]!)) fail('INVALID_ENV')
        if (s[i] === '\\' && quote !== "'") i++
        i++
      }
      if (i > s.length || (quote && s[i] !== quote)) fail('INVALID_ENV')
      const value = part(
        line,
        start,
        i,
        quote === "'" ? 'env-single' : quote ? 'env-double' : 'env-bare',
      )
      inspect(scan, quote === "'" ? value : decode(value, quote ? 'env' : 'bare'), prefix[1])
      if (quote) i++
      while (i < s.length && /\s/.test(s[i]!)) i++
      if (i < s.length && s[i] !== '#') fail('INVALID_ENV')
    }
    if (i < s.length) raw(scan, part(line, i + 1, s.length, 'comment'))
  }
}

interface Node {
  value?: View
  fields?: Map<string, Node>
  items?: Node[]
}

// JSON.parse checks grammar only. Walk tokens separately to retain duplicates and offsets.
function json(scan: Scan, v: View, keys: boolean, har = false, body = false) {
  scan.observe(v)
  try {
    JSON.parse(v.text)
  } catch {
    fail(body ? 'INVALID_BODY' : har ? 'INVALID_HAR' : 'INVALID_JSON')
  }
  const tokens = v.text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]]|[^\s,:"{}[\]]+/g)
  const next = () => tokens.next().value!
  function string(m: RegExpMatchArray, key = false) {
    const val = decode(
      part(v, m.index! + 1, m.index! + m[0].length - 1, key ? 'json-key' : 'json-value'),
      'json',
    )
    scan.observe(val)
    return val
  }
  function read(m: RegExpMatchArray, depth: number, name = ''): Node {
    if (depth + v.context.length > 128) fail('LIMIT')
    if (m[0] === '{') {
      const fields = new Map<string, Node>()
      for (let k = next(); k[0] !== '}'; k = next()) {
        const key = string(k, true)
        if ((keys || har) && fields.has(key.text)) fail(har ? 'INVALID_HAR' : 'DUPLICATE_KEY')
        if (keys && !har) inspect(scan, key)
        fields.set(key.text, read(next(), depth + 1, key.text))
      }
      return { fields }
    }
    if (m[0] === '[') {
      const items: Node[] = []
      for (let item = next(); item[0] !== ']'; item = next()) items.push(read(item, depth + 1))
      return { items }
    }
    if (m[0][0] === '"') {
      const value = string(m)
      if (!har) inspect(scan, value, name)
      return { value }
    }
    return {}
  }
  const root = read(next(), 0)
  if (har) archive(scan, root, keys)
}

const invalid = () => fail('INVALID_HAR')
const fields = (node?: Node) => node?.fields ?? invalid()
const items = (node?: Node) => node?.items ?? invalid()
const value = (node?: Node) => node?.value ?? invalid()

function archive(scan: Scan, root: Node, keys: boolean) {
  const handled = new Set<View>()
  function take(node?: Node) {
    const v = value(node)
    handled.add(v)
    return v
  }
  function pairs(node: Node | undefined, kind: string) {
    if (!node) return
    for (const pair of items(node)) {
      const f = fields(pair),
        name = take(f.get('name')).text
      if (kind === 'params' && !f.has('value') && f.has('fileName')) continue
      const src = take(f.get('value'))
      const val = part(
        src,
        0,
        src.text.length,
        kind === 'headers'
          ? 'header'
          : kind === 'cookies'
            ? 'cookie'
            : kind === 'params'
              ? 'form'
              : 'url',
      )
      if (kind === 'headers') header(scan, val, name)
      else {
        if (kind === 'cookies') scan.add(val, 'cookie')
        else if (sensitive(name) || /^key$/i.test(name)) scan.add(val, 'query')
        inspect(scan, val)
      }
    }
  }
  function body(node?: Node) {
    if (!node) return
    const f = fields(node)
    pairs(f.get('params'), 'params')
    const mime = f.has('mimeType')
      ? take(f.get('mimeType')).text.toLowerCase().split(';')[0]!.trim()
      : ''
    const encoding = f.has('encoding') ? take(f.get('encoding')).text.toLowerCase() : ''
    if (!f.has('text')) return
    const v = take(f.get('text'))
    if (
      encoding === 'base64' ||
      /^(?:image|audio|video|font)\/|^application\/(?:octet-stream|zip|pdf)/.test(mime)
    ) {
      scan.skipped.push({
        start: v.at(0),
        end: v.at(v.text.length),
        reason: encoding === 'base64' ? 'base64' : 'binary',
      })
    } else if (mime === 'application/x-www-form-urlencoded')
      params(scan, part(v, 0, v.text.length, 'form'), 'form')
    else if (/[/+]json$/.test(mime) || /^\s*[[{]/.test(v.text)) json(scan, v, keys, false, true)
    else raw(scan, part(v, 0, v.text.length, 'raw'))
  }
  for (const entry of items(fields(fields(root).get('log')).get('entries'))) {
    const f = fields(entry)
    const req = fields(f.get('request')),
      res = fields(f.get('response'))
    inspect(scan, take(req.get('url')))
    for (const side of [req, res]) {
      pairs(side.get('headers'), 'headers')
      pairs(side.get('cookies'), 'cookies')
    }
    pairs(req.get('queryString'), 'queryString')
    body(req.get('postData'))
    body(res.get('content'))
  }
  function rest(node: Node, name = '') {
    if (node.value && !handled.has(node.value)) inspect(scan, node.value, name)
    node.fields?.forEach((child, key) => rest(child, key))
    node.items?.forEach((child) => rest(child))
  }
  rest(root)
}

export function auto(input: string): Format {
  if (/^\s*[[{]/.test(input)) {
    try {
      const log = JSON.parse(input)?.log
      if (log && Object.hasOwn(log, 'entries')) return 'har'
    } catch {
      return 'json'
    }
    return 'json'
  }
  return /^(?:\s*#[^\r\n]*[\r\n]+)*\s*(?:export[ \t]+)?[A-Za-z_]\w*[ \t]*=/.test(input) ? 'env' : 'raw'
}

export function collect(input: string, format: Format, keys: boolean) {
  if (input.length > 16 * 1024 * 1024) fail('LIMIT')
  const scan = new Scan()
  const v: View = { text: input, at: (i) => i, context: format === 'raw' ? ['raw'] : [] }
  scan.observe(v)
  if (format === 'raw') raw(scan, v)
  else if (format === 'env') env(scan, v)
  else json(scan, v, keys, format === 'har')
  return scan
}
