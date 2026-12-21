import { assignment } from './detectors.js'
import { parseJson, readJson } from './json.js'
import type { JsonNode } from './json.js'
import { fail, range, slice } from './source.js'
import type { Scan } from './source.js'
import { header, parameters, readText, readUrl } from './text.js'

function field(parent: JsonNode, name: string, kind: JsonNode['kind']) {
  if (parent.kind !== 'object') fail('INVALID_HAR')
  const list = parent.children.filter(c => c.key?.text === name)
  if (list.length > 1 || (list[0] && list[0].kind !== kind)) fail('INVALID_HAR')
  return list[0]
}

function required(parent: JsonNode, name: string, kind: JsonNode['kind']) {
  return field(parent, name, kind) ?? fail('INVALID_HAR')
}

export function readHar(scan: Scan, root: JsonNode) {
  const log = required(root, 'log', 'object')
  const entries = required(log, 'entries', 'array')
  const handled = new Set<JsonNode>()

  function pairs(parent: JsonNode, group: 'headers' | 'cookies' | 'queryString' | 'params') {
    for (const pair of field(parent, group, 'array')?.children ?? []) {
      const name = required(pair, 'name', 'string')
      const value = group === 'params' ? field(pair, 'value', 'string') : required(pair, 'value', 'string')
      scan.observe(name.source)
      handled.add(name)
      if (!value) continue
      handled.add(value)
      if (group === 'headers') {
        header(scan, value.source, name.source.text)
      } else {
        const layer = group === 'cookies' ? 'cookie' : group === 'params' ? 'har-param' : 'url'
        const s = slice(value.source, 0, undefined, layer)
        readText(scan, s)
        if (group === 'cookies') scan.add(s, 'cookie')
        else assignment(scan, s, name.source.text, 'query')
      }
    }
  }

  function body(node: JsonNode) {
    const encoding = field(node, 'encoding', 'string')?.source.text.toLowerCase()
    const mime = field(node, 'mimeType', 'string')?.source.text.split(';')[0]?.trim().toLowerCase() ?? ''
    const text = field(node, 'text', 'string')
    if (!text) return
    handled.add(text)
    const s = text.source
    scan.reserve(s.text)
    if (encoding === 'base64' || /^(?:image\/(?!svg)|audio\/|video\/|font\/|application\/(?:octet-stream|pdf|zip|gzip|wasm))/.test(mime)) {
      scan.skipped.push({ ...range(s), reason: encoding === 'base64' ? 'base64' : 'binary' })
    } else if (mime === 'application/x-www-form-urlencoded') {
      parameters(scan, s, 'form')
    } else if (/(?:\/|\+)json$/.test(mime) || /^\s*[[{]/.test(s.text)) {
      readJson(scan, parseJson(s, text.depth + 1))
    } else {
      readText(scan, s)
    }
  }

  for (const entry of entries.children) {
    const request = required(entry, 'request', 'object')
    const response = required(entry, 'response', 'object')
    const url = required(request, 'url', 'string')
    const redirect = field(response, 'redirectURL', 'string')
    for (const target of [url, redirect]) {
      if (!target) continue
      readUrl(scan, target.source)
      handled.add(target)
    }
    for (const side of [request, response]) {
      pairs(side, 'headers')
      pairs(side, 'cookies')
    }
    pairs(request, 'queryString')
    const post = field(request, 'postData', 'object')
    if (post) {
      pairs(post, 'params')
      body(post)
    }
    const content = field(response, 'content', 'object')
    if (content) body(content)
  }
  readJson(scan, root, handled)
}
