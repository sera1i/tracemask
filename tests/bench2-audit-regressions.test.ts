import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { restore, sanitize } from '../src/core/index.js'
import { archive, bearer, jwt } from './fixtures/synthetic.js'

function cli() {
  const cwd = mkdtempSync(join(tmpdir(), 'tm-audit-'))
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }))
  const run = (args: string[], input: string | Buffer = '') => spawnSync(process.execPath,
    [resolve('dist-cli/cli/index.js'), ...args], { cwd, input, encoding: 'utf8' })
  return { cwd, run }
}

test('normalized output aliases fail before either export', () => {
  const { cwd, run } = cli()
  mkdirSync(join(cwd, 'dir'))
  for (const alias of ['safe', './safe', 'dir/../safe', join(cwd, 'safe')]) {
    const result = run(['sanitize', '--out', 'safe', '--vault-out', alias], 'synthetic')
    expect(result.status).toBe(2)
    expect(result.stdout).toBe('')
    expect(existsSync(join(cwd, 'safe'))).toBe(false)
  }
})

test('explicit scan operands skip directory links even before a slash', () => {
  const { cwd, run } = cli()
  const dir = join(cwd, 'dir')
  mkdirSync(dir)
  writeFileSync(join(dir, 'sample'), 'safe')
  symlinkSync(dir, join(cwd, 'linked'), 'junction')
  const result = run(['scan', '--json', 'linked/', 'linked/sample', 'dir/sample'])
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout).files).toBe(1)
  expect(run(['sanitize', '--out', 'dir/safe', '--vault-out', 'linked/safe']).status).toBe(2)
  expect(existsSync(join(dir, 'safe'))).toBe(false)
})

test('binary skip ranges count UTF-16 units and tolerate invalid bytes', () => {
  const { run } = cli()
  for (const input of [Buffer.from('é😀\0'), Buffer.from([255, 0])]) {
    const result = run(['scan', '--json'], input)
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout).skipped).toEqual([
      { file: 1, reason: 'binary', start: 0, end: input.toString().length },
    ])
  }
})

function roundTrip(input: string, format: 'raw' | 'har' | 'json' | 'env' = 'raw') {
  const result = sanitize(input, { format })
  if (!result.ok) throw new Error(result.code)
  const restored = restore(result.text, result.vault)
  expect(restored.ok && restored.text === input).toBe(true)
  return result
}

test('raw API headers accept either spelling and preserve unrelated headers', () => {
  const input = ['aPi-KeY: ' + bearer, 'X-Api-Key: ' + bearer, 'Public: safe'].join('\r\n')
  expect(roundTrip(input).text === input.replaceAll(bearer, 'TM_FIELD_01')).toBe(true)
})

test('log labels preserve sensitivity of following assignments', () => {
  const sample = 'ABCDEFGHIJKLMNOPQRST' + 'uv12'
  const input = 'INFO: token=' + sample + '\nINFO: label=' + sample
  expect(roundTrip(input).text === input.replace(sample, '<<TM_ENTROPY_01>>')).toBe(true)
})

test.each([
  ["['", "']"],
  ["fetch('", "').then(done)"],
  ["{url:'", "'}"],
])('single-quoted URL preserves %s and %s', (prefix, suffix) => {
  const url = 'https://example.test/' + '?token='
  const input = prefix + url + 'synthetic' + suffix
  expect(roundTrip(input).text).toBe(prefix + url + 'TM_QUERY_01' + suffix)
})

test.each([
  ["fetch('", "alpha\\',beta", "').then(done)"],
  ["['", "alpha\\'beta", "']"],
  ["['", "alpha',beta", "']"],
  ["['", "alpha\\\\", "']"],
  ["['", "alpha\\',beta", ""],
])('single-quoted URL masks the full credential in case %#', (prefix, value, suffix) => {
  const start = prefix + 'https://example.test/' + '?token='
  const masked = roundTrip(start + value + suffix).text
  expect(masked.includes('beta')).toBe(false)
  expect(masked === start + 'TM_QUERY_01' + suffix).toBe(true)
})

test.each([
  ["['", "','other']"],
  ["fn('", "',beta,'gamma')"],
])('single-quoted URL preserves adjacent arguments in case %#', (prefix, suffix) => {
  const start = prefix + 'https://example.test/' + '?token='
  const masked = roundTrip(start + 'synthetic' + suffix).text
  expect(masked).toBe(start + 'TM_QUERY_01' + suffix)
})

test('adjacent single-quoted URLs are masked independently', () => {
  const url = 'https://example.test/' + '?token='
  const input = `['${url}first','${url}second']`
  expect(roundTrip(input).text).toBe(`['${url}TM_QUERY_01','${url}TM_QUERY_02']`)
})

test('raw and structured URLs mask the entire apostrophe-bearing value', () => {
  const value = "alpha'beta"
  const url = 'https://example.test/' + '?token=' + value
  for (const [format, input] of [
    ['raw', url],
    ['json', JSON.stringify({ url })],
    ['env', `URL="${url}"`],
  ] as const) {
    expect(roundTrip(input, format).text === input.replace(value, 'TM_QUERY_01')).toBe(true)
  }
})

test('raw query apostrophes stay inside the credential', () => {
  const value = "alpha'beta"
  const input = 'GET https://example.test/' + '?token=' + value + '&page=2'
  for (const line of [input, "GET 'https://example.test/" + "?token=" + value + "',"]) {
    expect(roundTrip(line).text === line.replace(value, 'TM_QUERY_01')).toBe(true)
  }
})

test('a rejected dotted prefix leaves the next JWT visible to detection', () => {
  expect(roundTrip('prefix.' + jwt).text === 'prefix.<<TM_JWT_01>>').toBe(true)
})

test('HAR parameter spellings cannot move into encoded form text', () => {
  const mimeType = 'application/x-www-form-urlencoded'
  const params = [{ name: 'token', value: [bearer, 'extra=1'].join('&') }]
  const original = archive('{}', { postData: { mimeType, params, text: 'a=1' } })
  const result = roundTrip(original, 'har')
  const moved = archive('{}', { postData: { mimeType, text: 'token=TM_QUERY_01' } })
  expect(restore(moved, result.vault)).toEqual({ ok: false, code: 'INCOMPATIBLE_CONTEXT' })
  const edited = restore(result.text + ' ', result.vault)
  expect(edited.ok && edited.text === original + ' ').toBe(true)
})

test('raw authorization markers require a header on edited restore', () => {
  const prefix = 'Authorization: ' + 'Bearer '
  const result = roundTrip(prefix + bearer)
  const marker = result.text.slice(prefix.length)
  expect(restore(marker, result.vault)).toEqual({ ok: false, code: 'INCOMPATIBLE_CONTEXT' })
  expect(marker).toBe('TM_BEARER_01')
  const edited = restore('note\n' + result.text, result.vault)
  expect(edited.ok && edited.text === 'note\n' + prefix + bearer).toBe(true)
})
