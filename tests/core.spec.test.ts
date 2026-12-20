import { expect, test } from 'vitest'
import { restore, sanitize } from '../src/core/index.js'
import type { DetectorId, Format, SpanMatch } from '../src/core/index.js'
import { compareMatches, qualifiesForEntropy, resolveMatches } from '../src/core/candidates.js'
import {
  archive, aws, bearer, config, github, ip, jwt, mail, openai, other, pem, presets, safe, stripe, v6,
} from './fixtures/synthetic.js'

function check(format: Format, input: string, expected?: string) {
  const result = sanitize(input, { format })
  if (!result.ok) throw Error(result.code)
  const { text, vault, findings } = result
  expect(vault.format).toBe(format)
  if (expected !== undefined) expect(text).toBe(expected)
  expect(sanitize(input, { format })).toEqual(result)
  expect(restore(text, vault)).toEqual({ ok: true, text: input, restored: findings.length })
  if (format === 'json' || format === 'har') JSON.parse(text)
  for (const entry of vault.entries) {
    expect(text).not.toContain(entry.decoded)
    for (const occurrence of entry.occurrences) {
      expect(text.slice(occurrence.output.start, occurrence.output.end)).toBe(occurrence.token)
    }
  }
  return result
}

function failure(value: unknown, code: string) {
  expect(value).toMatchObject({ ok: false, code })
  expect(Object.keys(value as object).every(k => ['ok', 'code', 'offset'].includes(k))).toBe(true)
}

function span(detector: DetectorId, start = 0, end = 8): SpanMatch {
  return { detector, start, end, decoded: 'x'.repeat(end - start), context: ['raw'] }
}

const email = '<<TM_EMAIL_01>>'
const marker = '<<TM_JWT_01>>'

// 01–10 precedence and detector controls
test('01 full precedence ladder and lexical provider tie', () => {
  const order: DetectorId[] = ['pem', 'jwt', 'aws', 'github', 'openai', 'stripe', 'bearer',
    'cookie', 'field', 'query', 'userinfo', 'email', 'ipv6', 'ipv4', 'entropy']
  for (const [i, id] of order.entries()) {
    for (const next of order.slice(i + 1)) {
      expect(compareMatches(span(id), span(next))).toBeLessThan(0)
      expect(resolveMatches([span(next), span(id)])).toEqual({ ok: true, matches: [span(id)] })
    }
  }
})
test('02 complete multiline PEM', () => {
  check('raw', 'before\n' + pem + '\nafter', 'before\n<<TM_PEM_01>>\nafter')
})
test('03 JWT outranks Bearer', () => {
  check('raw', 'Bearer ' + jwt, 'Bearer ' + marker)
})
test('04 all provider shapes beat generic Bearer', () => {
  for (const [type, key] of Object.entries({ aws, github, openai, stripe })) {
    check('raw', 'Bearer ' + key, 'Bearer <<TM_' + type.toUpperCase() + '_01>>')
  }
})
test('05 provider password and bracketed IPv6 keep URL punctuation', () => {
  check('raw', 'postgres://demo:' + github + '@[' + v6 + ']:5432/db',
    'postgres://TM_USERINFO_01:TM_GITHUB_01@[TM_IPV6_01]:5432/db')
})
test('06 Production Node/API Crash Log', () => {
  const result = check('raw', presets.raw)
  expect(result.findings.map(f => f.id)).toEqual(['TM_USERINFO_01', 'TM_USERINFO_02',
    'TM_BEARER_01', 'TM_EMAIL_01', 'TM_IPV4_01', 'TM_BEARER_01', 'TM_EMAIL_02'])
  expect(result.text).toContain('\r\n    at retry (app.js:4:2)\r\n')
  for (const secret of [ip, mail, other, bearer, 'FakePass']) expect(result.text).not.toContain(secret)
})
test('07 Leaked .env Config', () => {
  check('env', presets.env, presets.env.replaceAll(github, 'TM_GITHUB_01').replace('FakePass', 'TM_FIELD_01'))
})
test('08 entropy length, field, class and four-bit boundaries', () => {
  const alphabet = 'ABCDefgh01234567'
  const four = alphabet.repeat(2)
  const full = 'ABCDefgh0123456789ijklMN'
  for (const valid of [full, four, alphabet.repeat(16)]) expect(qualifiesForEntropy(valid, 'secret')).toBe(true)
  for (const invalid of [full.slice(1), alphabet.repeat(16) + 'Z', four.replace('A', 'B'),
    'abcdefghijklmnop'.repeat(2), ...safe]) expect(qualifiesForEntropy(invalid, 'secret')).toBe(false)
  expect(qualifiesForEntropy(four)).toBe(false)
  expect(qualifiesForEntropy(four, 'PUBLIC_LABEL')).toBe(false)
  check('raw', four, four)
})
test('09 safe paths, SHA, UUID, asset, URLs and config', () => {
  const raw = safe.join('\n')
  expect(check('raw', raw, raw).findings).toHaveLength(0)
  expect(check('env', config, config).findings).toHaveLength(0)
})
test('10 ENV comment detection preserves assignment and spacing', () => {
  check('env', 'export PORT=3000  # ' + mail + '\n', 'export PORT=3000  # ' + email + '\n')
})

// 11–20 conflict and collision rules
test('11 longest same-rank interval wins', () => {
  const long = span('userinfo', 0, 10)
  expect(resolveMatches([span('cookie'), long])).toEqual({ ok: true, matches: [long] })
})
test('12 earlier start beats lexical ID at equal length', () => {
  expect(compareMatches(span('userinfo'), span('cookie', 1, 9))).toBeLessThan(0)
})
test('13 partial overlap fails closed in either order', () => {
  const pair = [span('email'), span('ipv4', 4, 10)]
  failure(resolveMatches(pair), 'OVERLAP')
  failure(resolveMatches(pair.reverse()), 'OVERLAP')
})
test('14 touching winners cover a lower-ranked interval together', () => {
  const matches = [span('jwt'), span('aws', 8, 16)]
  expect(resolveMatches([span('field', 2, 12), ...matches])).toEqual({ ok: true, matches })
})
test('15 wrapped and bare reservations', () => {
  const prefix = email + ' TM_EMAIL_02 '
  check('raw', prefix + mail, prefix + '<<TM_EMAIL_03>>')
})
test('16 decoded marker reserves ID', () => {
  const prefix = '["\\u003c\\u003cTM_EMAIL_01>>","'
  check('json', prefix + mail + '"]', prefix + '<<TM_EMAIL_02>>"]')
})
test('17 marker inside a credential survives single-pass restore', () => {
  const source = 'PASSWORD="fake-TM_FIELD_02-end"\nTOKEN=FakePass'
  check('env', source, 'PASSWORD="TM_FIELD_01"\nTOKEN=TM_FIELD_03')
})
test('18 unrelated edit and unknown marker survive', () => {
  const { vault } = check('raw', mail, email)
  expect(restore('new ' + email + ' ' + marker, vault)).toEqual({
    ok: true, text: 'new ' + mail + ' ' + marker, restored: 1,
  })
})
test('19 malformed vault discloses nothing', () => {
  failure(restore(email, { version: 9 }), 'INVALID_VAULT')
})
test('20 unsupported ENV quoting rejects earlier edits', () => {
  failure(sanitize('TOKEN=FakePass\nBAD="oops', { format: 'env' }), 'INVALID_ENV')
})

// 21–30 lossless JSON
function json(input: string, expected: string) {
  return check('json', input, expected)
}
test('21 API JSON Payload with JWT & PII', () => {
  json(presets.json, JSON.stringify({ token: marker, nested: [marker, email, email] }))
})
test('22 escaped quote, slash and newline around email', () => {
  const input = '{"a":"\\" ' + mail + ' \\\\ \\n"}'
  json(input, input.replace(mail, email))
})
test('23 escaped payload uses original raw spelling', () => {
  const raw = 'fake\\"quote\\\\path\\n\\u0041'
  const result = json('{"password":"' + raw + '"}', '{"password":"<<TM_FIELD_01>>"}')
  expect(result.vault.entries[0]?.occurrences[0]?.raw).toBe(raw)
})
test('24 duplicate members, CRLF and number spelling', () => {
  const input = '{\r\n "a":1.20e+2, "a": "' + mail + '" }'
  json(input, input.replace(mail, email))
})
test('25 keys and non-string values stay intact', () => {
  const input = JSON.stringify({ [mail]: [true, null, 42, false] })
  json(input, input)
})
test('26 malformed JSON after secret', () => {
  failure(sanitize('["' + mail + '",]', { format: 'json' }), 'INVALID_JSON')
})
test('27 invalid Unicode escape', () => {
  failure(sanitize('"\\u12GG"', { format: 'json' }), 'INVALID_JSON')
})
test('28 ambiguous spelling after edit', () => {
  const { text, vault } = check('json', presets.json)
  failure(restore(' ' + text, vault), 'AMBIGUOUS_RESTORE')
})
test('29 escaped surrogate and literal astral offset', () => {
  const input = '["🚀","\\ud83d\\ude80 ' + mail + '"]'
  expect(json(input, input.replace(mail, email)).findings[0]?.start).toBe(input.indexOf(mail))
})
test('30 global identity promotes earlier email to sensitive field type', () => {
  json(JSON.stringify({ note: mail, password: mail }),
    '{"note":"<<TM_FIELD_01>>","password":"<<TM_FIELD_01>>"}')
})

// 31–40 HAR
function har(input: string) {
  return JSON.parse(check('har', input).text).log.entries[0]
}
test('31 Browser .har Network Capture', () => {
  const { request, response } = har(presets.har)
  expect(request.url).toBe('https://example.test/?token=TM_BEARER_01')
  expect(request.queryString).toEqual([{ name: 'token', value: 'TM_BEARER_01' }])
  expect(request.headers[0].value).toMatch(/^Bearer (?:<<TM_BEARER_01>>|TM_BEARER_01)$/)
  expect(request.headers[1].value).toBe('sid=TM_COOKIE_01')
  expect(JSON.parse(request.postData.text)).toEqual({ email })
  expect(JSON.parse(response.content.text)).toEqual({ token: '<<TM_BEARER_01>>' })
})
test('32 mixed-case API key header', () => {
  const entry = har(archive('{}', { headers: [{ value: github, name: 'x-Api-Key' }] }))
  expect(entry.request.headers[0].value).toMatch(/^(?:<<TM_GITHUB_01>>|TM_GITHUB_01)$/)
})
test('33 Set-Cookie attributes', () => {
  const entry = har(archive('{}', {}, { headers: [{ name: 'Set-Cookie', value: 'sid=Fake; Path=/; HttpOnly' }] }))
  expect(entry.response.headers[0].value).toBe('sid=TM_COOKIE_01; Path=/; HttpOnly')
})
test('34 cookie arrays', () => {
  const cookies = [{ name: 'sid', value: 'FakeSid' }]
  const entry = har(archive('{}', { cookies }, { cookies }))
  expect(entry.request.cookies).toEqual([{ name: 'sid', value: 'TM_COOKIE_01' }])
  expect(entry.response.cookies).toEqual(entry.request.cookies)
})
test('35 percent-decoded query correlation', () => {
  const entry = har(archive('{}', { url: 'https://example.test/?token=%46ake&x=1',
    queryString: [{ name: 'token', value: 'Fake' }] }))
  expect(entry.request.url).toBe('https://example.test/?token=TM_QUERY_01&x=1')
  expect(entry.request.queryString[0].value).toBe('TM_QUERY_01')
})
test('36 form postData', () => {
  const postData = { mimeType: 'application/x-www-form-urlencoded', text: 'token=Fake&limit=4' }
  expect(har(archive('{}', { postData })).request.postData.text).toBe('token=TM_QUERY_01&limit=4')
})
test('37 nested response escapes', () => {
  const body = '["\\u0064emo@example.test","' + mail + '","\\\\"]'
  expect(har(archive(body)).response.content.text).toBe(JSON.stringify([email, email, '\\']))
})
test('38 malformed HAR envelope', () => {
  failure(sanitize('{"log":{"entries":{}}}', { format: 'har' }), 'INVALID_HAR')
})
test('39 invalid embedded JSON', () => {
  failure(sanitize(archive('{"token":'), { format: 'har' }), 'INVALID_BODY')
})
test('40 opaque base64 skipped intact', () => {
  const content = { encoding: 'base64', mimeType: 'application/octet-stream', text: 'ZmFrZQ==', size: 4 }
  const input = archive('', {}, { content })
  expect(check('har', input, input).skipped).toMatchObject([{ reason: 'base64' }])
})
