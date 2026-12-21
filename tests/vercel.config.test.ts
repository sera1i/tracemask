import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('builds the static workbench and restricts connections on every route', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'))
  expect(config).toMatchObject({
    framework: 'vite',
    installCommand: 'npm ci',
    buildCommand: 'npm run build',
    outputDirectory: 'dist/web',
  })
  expect(config.headers).toHaveLength(1)
  const [rule] = config.headers
  expect(rule.source).toBe('/(.*)')
  const headers: { key: string, value: string }[] = rule.headers
  const policies = headers.filter(({ key }) => key.toLowerCase() === 'content-security-policy')
  expect(policies).toHaveLength(1)
  expect(policies[0]!.value.split(/\s*;\s*/).sort()).toEqual([
    "base-uri 'none'", "connect-src 'none'", "default-src 'self'", "font-src 'self'",
    "form-action 'none'", "frame-ancestors 'none'", "img-src 'self' data:",
    "object-src 'none'", "script-src 'self'", "style-src 'self'",
  ])
})
