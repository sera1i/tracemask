import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { restore, sanitize, type Format } from '../src/core/index.js'
import { presets } from '../src/web/presets'

// Independent synthetic canaries include both spellings of the JSON address.
const cases = {
  raw: [9, ['SyntheticRetry42', 'demo_user', 'FakePass42', '@example.test', '10.24.', 'sam@', 'alex@']],
  env: [3, ['ghp_', 'Fake42', 'AKIA', 'EXAMPLE0', 'FakePass42']],
  json: [4, ['eyJhbGci', 'ZmFrZQ', '@example.test', '\\u0061lex', 'alex@']],
  har: [7, ['DemoSession42', 'DemoQuery42', 'SyntheticRetry42', '@example.test']],
} as const

for (const format of Object.keys(cases) as Format[]) {
  it(`masks and restores synthetic ${format} exactly`, () => {
    const { text } = presets[format]
    const result = sanitize(text, { format })
    if (!result.ok) throw new Error(result.code)
    const [count, canaries] = cases[format]
    expect(result.findings).toHaveLength(count)
    for (const value of canaries) {
      expect(text.includes(value)).toBe(true)
      expect(result.text.includes(value)).toBe(false)
    }
    for (const entry of result.vault.entries) {
      expect(result.text.includes(entry.decoded)).toBe(false)
      for (const occurrence of entry.occurrences) expect(result.text.includes(occurrence.raw)).toBe(false)
    }
    if (format === 'raw') expect(result.vault.entries).toHaveLength(6)
    if (format === 'env') {
      for (const line of text.split('\n').slice(1, 5)) expect(result.text.includes(line)).toBe(true)
    }
    if (format === 'json') {
      const { token, account, history } = JSON.parse(result.text)
      expect(account.active).toBe(true)
      expect(history).toEqual([{ token, email: account.email }])
      expect(result.vault.entries).toHaveLength(2)
    }
    if (format === 'har') {
      const { log } = JSON.parse(result.text)
      expect(log.entries).toHaveLength(1)
      const { request, response } = log.entries[0]
      const body = JSON.parse(response.content.text)
      expect(body.email).toContain('TM_EMAIL_')
      expect(body.token).toContain(new URL(request.url).searchParams.get('token'))
      expect(request.queryString[0].value).toContain('TM_')
      expect(request.headers[1].value).toContain(request.cookies[0].value)
    }
    const back = restore(result.text, result.vault)
    expect(back.ok && back.text === text).toBe(true)
  })
}

it('keeps the web source free of network, persistence and remote asset references', () => {
  const files = readdirSync('src/web', { recursive: true, withFileTypes: true })
    .filter(file => file.isFile()).map(file => file.parentPath + '/' + file.name)
  expect(files.length).toBeGreaterThan(0)
  for (const path of ['index.html', ...files]) {
    const source = readFileSync(path, 'utf8')
    expect(/\b(?:fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB)/i.test(source), path).toBe(false)
    expect(/document\s*\.\s*cookie|\.style\s*[.[]|\bstyle\s*=/i.test(source), path).toBe(false)
    expect(/<(?:link|script)\b[^>]*\b(?:href|src)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(source), path).toBe(false)
  }
})
