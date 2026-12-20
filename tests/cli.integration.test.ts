import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mail } from './fixtures/synthetic.js'

vi.setConfig({ testTimeout: 20000 })
const bin = resolve('dist-cli/cli/index.js')
let cwd: string
beforeEach(() => { cwd = mkdtempSync(join(tmpdir(), 'tracemask-')) })
afterEach(() => rmSync(cwd, { recursive: true, force: true }))

function run(args: string[], input: string | Buffer = '', status = 0) {
  const result = spawnSync(process.execPath, [bin, ...args], { cwd, input, encoding: 'utf8' })
  expect(result.status).toBe(status)
  expect(result.stderr.includes(mail)).toBe(false)
  if (args[0] !== 'restore' || status !== 0) expect(result.stdout.includes(mail)).toBe(false)
  if (status === 2) expect(result.stdout).toBe('')
  return result
}

test.each([
  ['raw', `\uFEFFcontact ${mail}\r\n`],
  ['env', `CONTACT="${mail}" # example\r\n`],
  ['json', `[ "${mail}", "\\u0064${mail.slice(1)}" ]\n`],
  ['har', JSON.stringify({ log: { entries: [], comment: mail } })],
  ['auto', JSON.stringify({ contact: mail })],
])('%s file and stdin round trip', (format, input) => {
  writeFileSync(join(cwd, 'source'), input)
  const args = ['sanitize', '--format', format]
  const masked = run([...args, 'source', '--vault-out', 'vault'])
  expect(masked.stderr).toMatch(/plaintext/i)
  if (process.platform !== 'win32') expect(statSync(join(cwd, 'vault')).mode & 0o777).toBe(0o600)
  expect(masked.stdout).toContain('TM_')
  expect(run([...args, '-'], input).stdout).toBe(masked.stdout)
  expect(run(['restore', '--vault', 'vault'], masked.stdout).stdout === input).toBe(true)
})

test('writes separate files and refuses vault overwrite', () => {
  const args = ['sanitize', '--out', 'masked', '--vault-out', 'vault']
  expect(run(args, mail).stdout).toBe('')
  run(args, 'other', 2)
  expect(run(['restore', 'masked', '--vault', 'vault', '--out', 'original']).stdout).toBe('')
  expect(readFileSync(join(cwd, 'original'), 'utf8') === mail).toBe(true)
})

test('rejects missing, malformed and incompatible vaults', () => {
  const args = ['restore', '--vault', 'vault']
  run(args, mail, 2)
  for (const data of [mail, '{"version":2}', '{}']) {
    writeFileSync(join(cwd, 'vault'), data)
    run(args, '<<TM_EMAIL_01>>', 2)
  }
})

test('rejects invalid UTF-8 and malformed auto-selected files', () => {
  run(['sanitize'], Buffer.from([255]), 2)
  for (const file of ['x.json', 'x.har', '.env.local']) {
    writeFileSync(join(cwd, file), mail)
    run(['sanitize', file], '', 2)
  }
})

test('recursive scan skips build trees and binary data, respects excludes and prioritizes errors', () => {
  const args = ['scan', '.', '--fail-on-findings']
  writeFileSync(join(cwd, 'safe'), 'ordinary text')
  run(args)
  for (const dir of ['.git', 'node_modules', 'dist', 'dist-cli', 'nested']) {
    mkdirSync(join(cwd, dir))
    writeFileSync(join(cwd, dir, mail), mail)
  }
  writeFileSync(join(cwd, 'binary'), '\0' + mail)
  run([...args, '--exclude', 'nested'])
  const report = JSON.parse(run([...args, '--json'], '', 1).stdout)
  expect(report).toMatchObject({ files: 3, count: 1, findings: [{ detector: 'email' }], skipped: [{ reason: 'binary' }] })
  run(['scan', '.'])
  run([...args, 'missing'], '', 2)
})

test.skipIf(process.platform === 'win32')('self-scan suppresses Git diagnostics on failure', () => {
  const marker = 'temporary-git-diagnostic'
  writeFileSync(join(cwd, 'git'), `#!/bin/sh
echo called > invoked
echo ${marker} >&2
exit 1
`, { mode: 0o700 })
  const result = spawnSync(process.execPath, [resolve('dist-cli/cli/self.js')], {
    cwd, env: { ...process.env, PATH: cwd }, encoding: 'utf8',
  })
  expect(readFileSync(join(cwd, 'invoked'), 'utf8').trim()).toBe('called')
  expect(result.status).toBe(2)
  expect(result.stdout).toBe('')
  expect(result.stderr).toBe('Self-scan failed: check tracked files and reviewed matches.\n')
  expect(result.stdout + result.stderr).not.toContain(marker)
})

test('scan reads a discovered dash from disk and an explicit dash from stdin', () => {
  writeFileSync(join(cwd, '-'), mail)
  const report = JSON.parse(run(['scan', '.', '-', '--json'], `text ${mail}`).stdout)
  expect(report).toMatchObject({
    files: 2, count: 2,
    findings: [{ file: 1, start: 0, detector: 'email' }, { file: 2, start: 5, detector: 'email' }],
  })
  run(['scan', '-', '-'], '', 2)
})

test('usage errors and missing paths return 2', () => {
  for (const args of [['scan', 'missing'], ['scan', '--out', mail], ['scan', '--bad'], ['restore'], ['sanitize', '--format', 'bad']]) {
    run(args, '', 2)
  }
})

test('help and package version', () => {
  expect(run(['--help']).stdout).toMatch(/sanitize.*restore.*scan/s)
  expect(run(['--version']).stdout.trim()).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version)
})
