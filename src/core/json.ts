import { assignment } from './detectors.js'
import { decode, fail, slice } from './source.js'
import type { Scan, Source } from './source.js'
import { readText } from './text.js'

export interface JsonNode {
  kind: 'object' | 'array' | 'string' | 'scalar'
  source: Source
  children: JsonNode[]
  key?: Source
  depth: number
}

// The native parser checks the grammar only. Read the validated tokens again
// in source order to retain duplicate members, raw spelling and offsets.
export function parseJson(source: Source, bodyDepth = 0): JsonNode {
  try {
    JSON.parse(source.text)
  } catch {
    fail(bodyDepth ? 'INVALID_BODY' : 'INVALID_JSON', source.at(0))
  }
  const stack: JsonNode[] = []
  const tokens = /[{}[\]"]|[^{}\s[\]",:]+/g
  let root: JsonNode | undefined
  let key: Source | undefined
  for (let m = tokens.exec(source.text); m; m = tokens.exec(source.text)) {
    const token = m[0]
    if (token === ']' || token === '}') {
      stack.pop()
      continue
    }
    const parent = stack.at(-1)
    const depth = bodyDepth + stack.length
    const kind = token === '{' ? 'object' : token === '[' ? 'array' : token === '"' ? 'string' : 'scalar'
    let value = source
    if (kind === 'string') {
      let end = m.index + 1
      while (source.text[end] !== '"') end += source.text[end] === '\\' ? 2 : 1
      tokens.lastIndex = end + 1
      const isKey = parent?.kind === 'object' && !key
      value = decode(slice(source, m.index + 1, end, isKey ? 'json-key' : 'json-value'), 'json')
      if (isKey) {
        key = value
        continue
      }
    }
    const node: JsonNode = { kind, source: value, children: [], depth }
    if (key) node.key = key
    key = undefined
    if (parent) parent.children.push(node)
    else root = node
    if (kind === 'object' || kind === 'array') {
      if (depth >= 128) fail('LIMIT', source.at(m.index))
      stack.push(node)
    }
  }
  return root!
}

export function readJson(scan: Scan, root: JsonNode, handled = new Set<JsonNode>()) {
  const stack = [root]
  while (stack.length) {
    const node = stack.pop()!
    if (node.kind === 'string' && !handled.has(node)) {
      readText(scan, node.source)
      if (node.key) assignment(scan, node.source, node.key.text)
    }
    const names = new Set<string>()
    for (const child of node.children) {
      if (child.key) {
        const key = child.key
        scan.observe(key)
        if (scan.maskKeys) {
          if (names.has(key.text)) fail('DUPLICATE_KEY', key.at(0))
          names.add(key.text)
          readText(scan, key)
        }
      }
      stack.push(child)
    }
  }
}

export function looksLikeHar(root: JsonNode) {
  return root.children.some(n => n.key?.text === 'log' && n.children.some(c => c.key?.text === 'entries'))
}
