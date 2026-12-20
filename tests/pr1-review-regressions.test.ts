import { expect, test } from 'vitest'
import { restore, sanitize } from '../src/core/index.js'
import type { Format } from '../src/core/index.js'
import { archive } from './fixtures/synthetic.js'

function roundTrip(input: string, format: Format) {
  const result = sanitize(input, { format })
  if (!result.ok) throw Error(result.code)
  expect(restore(result.text, result.vault)).toMatchObject({ ok: true, text: input })
  return result
}

const base = 'https://example.test/?token='
const secret = 'SyntheticSecret)))'

test('JSON keeps the complete query suffix and shares one ID with the token field', () => {
  const input = JSON.stringify({ url: base + secret, token: secret })
  const { text, vault } = roundTrip(input, 'json')
  expect(vault.entries).toHaveLength(1)
  const id = vault.entries[0]!.id
  expect(text).toBe(JSON.stringify({ url: base + id, token: '<<' + id + '>>' }))
})

test('HAR request URL and queryString agree on the entire value', () => {
  const har = (value: string) => archive('{}', {
    url: base + value, queryString: [{ name: 'token', value }],
  })
  expect(roundTrip(har(secret), 'har').text).toBe(har('TM_QUERY_01'))
})

test('ENV quotes and comments stay outside the URL', () => {
  const env = (value: string) => 'ENDPOINT="' + base + value + '" # synthetic'
  expect(roundTrip(env(secret + "',;."), 'env').text).toBe(env('TM_QUERY_01'))
})

test('free text keeps ambiguous query punctuation private and preserves surrounding prose', () => {
  const line = (value: string) => 'GET ' + base + value + ' HTTP/1.1'
  expect(roundTrip(line(secret + ',;.'), 'raw').text).toBe(line('TM_QUERY_01'))
  const safe = 'See https://example.test/?page=2.'
  expect(roundTrip(safe, 'raw').text).toBe(safe)
})

test('userinfo bytes cannot become query syntax but still restore in edited userinfo', () => {
  const input = 'https://synthetic:p&ss@example.test/'
  const { text, vault } = roundTrip(input, 'raw')
  expect(text).toBe('https://TM_USERINFO_01:TM_USERINFO_02@example.test/')
  for (const token of ['TM_USERINFO_02', '<<TM_USERINFO_02>>']) {
    expect(restore('https://example.test/?password=' + token, vault))
      .toEqual({ ok: false, code: 'INCOMPATIBLE_CONTEXT' })
  }
  expect(restore(text + 'edited', vault)).toEqual({ ok: true, text: input + 'edited', restored: 2 })
})

test('query spellings restore only in query values', () => {
  const { vault } = roundTrip(base + 'Synthetic%29', 'raw')
  expect(restore(base + 'TM_QUERY_01&page=2', vault))
    .toMatchObject({ ok: true, text: base + 'Synthetic%29&page=2' })
  for (const url of ['https://TM_QUERY_01/', 'https://example.test/TM_QUERY_01',
    'https://example.test/#TM_QUERY_01', 'https://example.test/?TM_QUERY_01=value']) {
    expect(restore(url, vault)).toEqual({ ok: false, code: 'INCOMPATIBLE_CONTEXT' })
  }
})
