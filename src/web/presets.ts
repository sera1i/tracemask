import type { Format } from '../core/index.js'

// Synthetic data only. Reserved domains and fabricated credentials.
const user = 'alex@example.test'
const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.ZmFrZQ'
const headers = [
  { name: 'Authorization', value: 'Bearer SyntheticRetry42' },
  { name: 'Cookie', value: 'sid=DemoSession42' },
]
const body = JSON.stringify({ token: 'DemoQuery42', email: user })

export const presets: Record<Format, { title: string, text: string }> = {
  raw: {
    title: 'Production Node/API Crash Log',
    text: `[14:32:08] ERROR  POST /api/orders → 500
Authorization: Bearer SyntheticRetry42
user=${user}  host=10.24.8.12
Error: connection refused
    at connect (db.js:42:11)
    at retry (orders.js:18:5)
postgres://demo_user:FakePass42@10.24.8.12/orders
[14:32:09] RETRY  user=${user}
Authorization: Bearer SyntheticRetry42
[14:32:10] INFO   next=sam@example.test`,
  },
  env: {
    title: 'Leaked .env Config',
    text: `# Synthetic configuration
NODE_ENV=production
PORT=3000
PUBLIC_URL=https://example.test
FEATURE_X=true
GITHUB_TOKEN='ghp_${'Fake42'.repeat(6)}'
AWS_ACCESS_KEY_ID=AKIAEXAMPLE0EXAMPLE0
PASSWORD="FakePass42"`,
  },
  json: {
    title: 'API JSON Payload with JWT & PII',
    text: JSON.stringify({ token: jwt, account: { email: user, active: true },
      history: [{ email: user, token: jwt }] }, null, 2).replace(user, '\\u0061lex@example.test'),
  },
  har: {
    title: 'Browser .har Network Capture',
    text: JSON.stringify({ log: {
      version: '1.2', creator: { name: 'Synthetic', version: '1' },
      entries: [{
        startedDateTime: '2026-01-01T00:00:00Z', time: 0,
        request: {
          method: 'GET', url: 'https://example.test/orders?token=DemoQuery42',
          headers, queryString: [{ name: 'token', value: 'DemoQuery42' }],
          cookies: [{ name: 'sid', value: 'DemoSession42' }],
          httpVersion: 'HTTP/1.1', headersSize: -1, bodySize: -1,
        },
        response: {
          status: 200, statusText: 'OK', httpVersion: 'HTTP/1.1', headers: [], cookies: [],
          content: { mimeType: 'application/json', text: body, size: body.length },
          redirectURL: '', headersSize: -1, bodySize: -1,
        },
        cache: {}, timings: { send: 0, wait: 0, receive: 0 },
      }],
    } }, null, 2),
  },
}
