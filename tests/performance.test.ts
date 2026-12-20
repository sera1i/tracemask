import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { archive, mail } from './fixtures/synthetic.js'

const rows = Array.from({ length: 128 }, (_, index) => ({
  index, contact: mail, status: 'complete', route: '/synthetic/orders',
}))
const json = JSON.stringify(rows)
const fixtures = {
  raw: rows.map(row => `INFO order=${row.index} contact=${mail} status=complete\n`).join(''),
  env: rows.map(row => `CONTACT_${row.index}="${mail}" # synthetic\n`).join(''),
  json,
  har: archive(json),
}

// Include process startup, parsing, masking and output in the per-document budget.
const budget = 10_000
for (const [format, input] of Object.entries(fixtures)) {
  test(`${format} completes within budget (${Buffer.byteLength(input)} bytes)`, () => {
    const start = performance.now()
    const result = spawnSync(process.execPath, ['dist-cli/cli/index.js', 'sanitize', '--format', format], {
      input, encoding: 'utf8', timeout: budget, killSignal: 'SIGKILL',
    })
    expect(performance.now() - start).toBeLessThan(budget)
    expect(result.status).toBe(0)
    expect(result.stdout.includes(mail)).toBe(false)
    expect(result.stdout.split('TM_EMAIL_01').length - 1).toBe(rows.length)
  }, budget + 2000)
}
