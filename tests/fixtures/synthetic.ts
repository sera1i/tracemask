// Synthetic only. Reserved domains, documentation addresses and fabricated shapes.
export const mail = 'demo@example.test'
export const other = 'retry@example.test'
export const ip = '192.0.2.42'
export const v6 = '2001:db8::42'
export const bearer = 'SyntheticRetryOnly42'
export const aws = 'AKIA' + 'EXAMPLE0'.repeat(2)
export const github = 'ghp_' + 'Fake42'.repeat(6)
export const openai = 'sk-' + 'DemoOnly'.repeat(6)
export const stripe = 'sk_test_' + 'Demo42'.repeat(4)
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
export const jwt = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: 'demo' }), 'ZmFrZQ'].join('.')
export const pem = ['-----BEGIN PRIVATE KEY-----', 'U1lOVEhFVElD', '-----END PRIVATE KEY-----'].join('\n')
export const safe = [
  '123e4567-e89b-42d3-a456-426614174000', 'abcdef0123'.repeat(4),
  'https://example.test/docs/intro', '/opt/demo/logs/app.log',
  'data:image/png;base64,' + 'QWJjMTIz'.repeat(6),
]
export const config = 'PORT=3000\nNODE_ENV=production\nPUBLIC_URL=https://example.test\nFEATURE_X=true\n'

export function archive(text: string, request = {}, response = {}) {
  return JSON.stringify({ log: {
    version: '1.2', creator: { name: 'Synthetic', version: '1' },
    entries: [{
      startedDateTime: '2026-01-01T00:00:00Z', time: 0,
      request: {
        method: 'POST', url: 'https://example.test/', httpVersion: 'HTTP/1.1',
        headers: [], cookies: [], queryString: [], headersSize: -1, bodySize: -1, ...request,
      },
      response: {
        status: 200, statusText: 'OK', httpVersion: 'HTTP/1.1', headers: [], cookies: [],
        redirectURL: '', headersSize: -1, bodySize: -1,
        content: { size: text.length, mimeType: 'application/json', text }, ...response,
      },
      cache: {}, timings: { send: 0, wait: 0, receive: 0 },
    }],
  } })
}

export const presets = {
  raw: [
    'Error: postgres://demo:FakePass@example.test/db',
    'Authorization: Bearer ' + bearer, mail + ' ' + ip,
    '    at retry (app.js:4:2)', 'Authorization: Bearer ' + bearer, other,
  ].join('\r\n'),
  env: "# Synthetic\r\n\r\nexport API_KEY = '" + github + "'  # demo\r\n" +
    'BACKUP="' + github + '"\r\nPASSWORD="FakePass"\r\n' + config,
  json: JSON.stringify({ token: jwt, nested: [jwt, mail, mail] }).replace(mail, '\\u0064emo@example.test'),
  har: archive(JSON.stringify({ token: bearer }), {
    url: 'https://example.test/?token=' + bearer,
    queryString: [{ name: 'token', value: bearer }],
    headers: [{ name: 'Authorization', value: 'Bearer ' + bearer }, { name: 'Cookie', value: 'sid=FakeSid' }],
    postData: { mimeType: 'application/json', text: JSON.stringify({ email: mail }) },
  }),
}
