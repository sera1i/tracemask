import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join, parse, resolve, sep } from 'node:path'
import { sanitize, type Finding, type SanitizeOptions, type Skip } from '../core/index.js'

export class CliError extends Error {}

export function decode(bytes: Buffer) {
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

export function optionsFor(file: string, format: string): SanitizeOptions {
  switch (format) {
    case 'raw': case 'env': case 'json': case 'har': return { format }
    case 'auto': {
      const name = basename(file).toLowerCase()
      if (/\.env(?:\.|$)/.test(name)) return { format: 'env' }
      if (name.endsWith('.json')) return { format: 'json' }
      if (name.endsWith('.har')) return { format: 'har' }
      return {}
    }
    default: throw new Error()
  }
}

const ignored = new Set(['.git', 'node_modules', 'dist', 'dist-cli'])

// Inspect each operand component before the OS can follow a link via a
// trailing separator, child name or "..". Recursive children use walk's lstat.
function throughLink(path: string) {
  let current = parse(path).root
  for (const part of path.slice(current.length).split(sep === '/' ? /\// : /[\\/]/)) {
    if (!part || part === '.') continue
    current = join(current, part)
    if (lstatSync(current).isSymbolicLink()) return true
  }
  return false
}

function* walk(path: string, excluded: Set<string>): Generator<string> {
  if (excluded.has(resolve(path)) || ignored.has(basename(resolve(path)))) return
  const stat = lstatSync(path)
  if (stat.isDirectory()) {
    for (const child of readdirSync(path).sort()) yield* walk(join(path, child), excluded)
  } else if (stat.isFile()) yield path
  else if (!stat.isSymbolicLink()) throw new Error()
}

export function scan(paths: string[], format: string, excludes: string[]) {
  optionsFor('-', format)
  const excluded = new Set(excludes.map(path => resolve(path)))
  const findings: (Pick<Finding, 'start' | 'end' | 'detector'> & { file: number })[] = []
  const skipped: (Skip & { file: number })[] = []
  let files = 0
  let usedStdin = false
  for (const path of paths.length ? paths : ['-']) {
    const fromStdin = path === '-'
    if (!fromStdin && (excluded.has(resolve(path)) || throughLink(path))) continue
    if (fromStdin && usedStdin) throw new Error()
    if (fromStdin) usedStdin = true
    for (const name of fromStdin ? [path] : walk(path, excluded)) {
      const file = ++files
      const bytes = readFileSync(fromStdin ? 0 : name)
      if (bytes.includes(0)) {
        skipped.push({ file, reason: 'binary', start: 0, end: bytes.toString('utf8').length })
        continue
      }
      const result = sanitize(decode(bytes), optionsFor(name, format))
      if (!result.ok) throw new CliError(result.code)
      for (const { start, end, detector } of result.findings) findings.push({ file, start, end, detector })
      for (const skip of result.skipped) skipped.push({ file, ...skip })
    }
  }
  return { files, count: findings.length, findings, skipped }
}
