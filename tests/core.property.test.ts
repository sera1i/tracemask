import { expect, test } from 'vitest'
import { restore, sanitize } from '../src/core/index.js'
import { archive } from './fixtures/synthetic.js'

// Numerical Recipes LCG. Generate during collection so test execution order is irrelevant.
let state = 20261220
function draw(limit: number) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0
  return Math.floor((state / 2 ** 32) * limit)
}

for (const format of ['raw', 'env', 'json', 'har'] as const) {
  for (let i = 0; i < 64; i++) {
    const id = draw(1_000_000)
    const secret = 'synthetic' + id + '@example.test'
    const second = 'retry' + id + '@example.test'
    const values = [secret, second, ...Array<string>(1 + draw(4)).fill(secret)]
    const newline = draw(2) ? '\r\n' : '\n'
    const gap = ' '.repeat(1 + draw(4))
    const note = '🚀' + gap + '<<TM_EMAIL_01>>'
    const body = JSON.stringify({ note, values, count: i, ok: true }, null, gap)
      .replaceAll('\n', newline)
      .replace(secret, draw(2) ? secret.replace('s', '\\u0073') : secret)
    const quote = draw(2) ? "'" : '"'
    const input = {
      raw: note + newline + values.join(gap + '|' + gap),
      env: '# ' + note + newline + values.map((v, n) =>
        'export CONTACT_' + n + gap + '=' + gap + quote + v + quote).join(newline),
      json: body,
      har: archive(body, { headers: [{ name: 'X-Contact', value: second }] }),
    }[format]

    function inspect(text: string) {
      if (format === 'json') return JSON.parse(text)
      if (format === 'har') return JSON.parse(JSON.parse(text).log.entries[0].response.content.text)
    }

    test('seed 20261220 ' + format + ' ' + i, () => {
      const original = inspect(input)
      if (original) expect(original.values).toEqual(values)
      const result = sanitize(input, { format })
      if (!result.ok) throw Error(result.code)
      const { text, findings, vault } = result
      expect(sanitize(input, { format })).toEqual(result)
      expect(findings).toHaveLength(values.length + Number(format === 'har'))
      expect(text).toContain('<<TM_EMAIL_01>>')
      const parsed = inspect(text)
      if (parsed) {
        expect(parsed).toMatchObject({ note, count: i, ok: true })
        expect(parsed.values).toHaveLength(values.length)
      }
      for (const value of [secret, second]) {
        expect(text.includes(value)).toBe(false)
        if (parsed) expect(JSON.stringify(parsed).includes(value)).toBe(false)
      }
      let sourceEnd = 0
      let outputEnd = 0
      for (const finding of findings) {
        expect(finding.start).toBeGreaterThanOrEqual(sourceEnd)
        expect(finding.end).toBeGreaterThan(finding.start)
        expect(finding.output.start).toBeGreaterThanOrEqual(outputEnd)
        expect(text.slice(outputEnd, finding.output.start)).toBe(input.slice(sourceEnd, finding.start))
        expect(finding.id).toMatch(/^TM_EMAIL_0[23]$/)
        expect(text.slice(finding.output.start, finding.output.end)).toContain(finding.id)
        sourceEnd = finding.end
        outputEnd = finding.output.end
      }
      expect(text.slice(outputEnd)).toBe(input.slice(sourceEnd))
      expect(restore(text, vault)).toEqual({ ok: true, text: input, restored: findings.length })
    })
  }
}
