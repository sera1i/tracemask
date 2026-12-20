import { test } from 'vitest'
import { restore, sanitize } from '../src/core/index.js'
import { archive, mail, other } from './fixtures/synthetic.js'

const value = process.env.TRACEMASK_FUZZ_SEED ?? '20261220'
const seed = Number(value)
if (!/^[0-9]{1,16}$/.test(value) || !Number.isSafeInteger(seed)) {
  throw new Error('Expected a nonnegative decimal safe integer seed')
}

const iterations = 1000
test('seeded synthetic templates', () => {
  process.stdout.write(`seed=${seed}\n`)
  let state = (seed ^ Math.floor(seed / 2 ** 32)) >>> 0
  function draw() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }

  let passed = 0
  try {
    for (let i = 0; i < iterations; i++) {
      const sentinel = draw() < 0.5 ? mail : other
      const id = Math.floor(draw() * 100000)
      const line = draw() < 0.5 ? '\n' : '\r\n'
      const label = draw() < 0.5 ? 'demo' : 'café'
      const json = JSON.stringify({ id, label, contacts: [sentinel, sentinel] }, null, draw() < 0.5 ? 2 : 0)
      const inputs = {
        raw: `INFO ${label} order=${id} contact=${sentinel}${line}`,
        env: `ORDER_ID=${id}${line}CONTACT="${sentinel}"${line}`,
        json,
        har: archive(json),
      }
      for (const format of ['raw', 'env', 'json', 'har'] as const) {
        const input = inputs[format]
        const masked = sanitize(input, { format })
        const marker = format === 'env' ? 'TM_EMAIL_01' : '<<TM_EMAIL_01>>'
        if (!masked.ok || masked.text !== input.replaceAll(sentinel, marker)) throw new Error()
        if (format === 'json') JSON.parse(masked.text)
        if (format === 'har') {
          const { log } = JSON.parse(masked.text)
          JSON.parse(log.entries[0].response.content.text)
        }
        const restored = restore(masked.text, masked.vault)
        if (!restored.ok || restored.text !== input) throw new Error()
        passed++
      }
    }
  } catch {
    // Never forward parser messages, input, vault data or assertion diffs.
    throw new Error(`seed=${seed} passed=${passed}`)
  }
  process.stdout.write(`passed=${passed}\n`)
}, 60_000)
