#!/usr/bin/env node
import { basename, dirname, resolve } from 'node:path'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { restore, sanitize } from '../core/index.js'
import { CliError, decode, optionsFor, scan } from './scan.js'

const help = `Usage: tracemask <command>
  sanitize [file|-] [--format FORMAT] [--mask-keys] [--out FILE] [--vault-out FILE]
  restore [file|-] --vault FILE [--out FILE]
  scan [path|- ...] [--format FORMAT] [--exclude PATH]... [--json] [--fail-on-findings]
  --help | --version

FORMAT is auto (default), raw, env, json or har. Input defaults to stdin.
Output files must be new. Vaults contain plaintext originals.
Scan locations use 1-based file numbers in sorted traversal order and UTF-16 offsets.
Exit 0 on success, 1 on flagged findings, 2 on errors.`

const string = { type: 'string' } as const
const boolean = { type: 'boolean' } as const

const allowed = {
  sanitize: ['format', 'mask-keys', 'out', 'vault-out'],
  restore: ['vault', 'out'],
  scan: ['format', 'json', 'exclude', 'fail-on-findings'],
}

function destination(path: string) {
  return resolve(realpathSync.native(dirname(path)), basename(path))
}

function main([command, ...args]: string[]) {
  if (!command || (command === '--help' && !args.length)) return writeFileSync(1, help + '\n')
  if (command === '--version' && !args.length) {
    const manifest = new URL('../../package.json', import.meta.url)
    return writeFileSync(1, JSON.parse(readFileSync(manifest, 'utf8')).version + '\n')
  }
  if (command !== 'sanitize' && command !== 'restore' && command !== 'scan') throw new CliError('USAGE')
  const { values, positionals, tokens } = parseArgs({
    args, allowPositionals: true, tokens: true,
    options: {
      vault: string, format: string, out: string, 'vault-out': string, 'mask-keys': boolean,
      json: boolean, 'fail-on-findings': boolean, exclude: { ...string, multiple: true },
    },
  })
  const seen = new Set<string>()
  for (const token of tokens) {
    if (token.kind !== 'option') continue
    const duplicate = token.name !== 'exclude' && seen.has(token.name)
    if (!allowed[command].includes(token.name) || token.value === '' || duplicate) {
      throw new CliError('USAGE')
    }
    seen.add(token.name)
  }
  const format = values.format ?? 'auto'
  if (command === 'scan') {
    const summary = scan(positionals, format, values.exclude ?? [])
    const lines = summary.findings.map(f => `file ${f.file} [${f.start},${f.end}) ${f.detector}`)
    lines.push(`${summary.files} files, ${summary.count} findings, ${summary.skipped.length} skips`)
    writeFileSync(1, (values.json ? JSON.stringify(summary) : lines.join('\n')) + '\n')
    process.exitCode = values['fail-on-findings'] && summary.count ? 1 : 0
    return
  }

  if (positionals.length > 1 || (command === 'restore' && !values.vault)) throw new CliError('USAGE')
  const vaultOut = values['vault-out']
  if (values.out && vaultOut && (resolve(values.out) === resolve(vaultOut) ||
      destination(values.out) === destination(vaultOut))) throw new CliError('USAGE')
  const file = positionals[0] ?? '-'
  const options = optionsFor(file, format)
  const input = decode(readFileSync(file === '-' ? 0 : file))
  const result = values.vault
    ? restore(input, JSON.parse(decode(readFileSync(values.vault))))
    : sanitize(input, { ...options, maskKeys: values['mask-keys'] ?? false })
  if (!result.ok) throw new CliError(result.code)
  // Claim the public destination first, even on filesystems with additional aliases.
  if (values.out) writeFileSync(values.out, result.text, { flag: 'wx', mode: 0o600 })
  if (vaultOut && 'vault' in result) {
    writeFileSync(2, 'Warning: plaintext vault contains original secrets. Keep local. Never share or commit.\n')
    writeFileSync(vaultOut, JSON.stringify(result.vault), { flag: 'wx', mode: 0o600 })
  }
  if (!values.out) writeFileSync(1, result.text)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  process.exitCode = 2
  const code = error instanceof CliError ? error.message : 'INVALID_INPUT_OR_IO'
  writeFileSync(2, `tracemask: ${code}\n`)
}
