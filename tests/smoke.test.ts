import { expect, expectTypeOf, test } from 'vitest'
import type { Format, SanitizeOptions } from '../src/core/index.js'

test('core options accept a concrete format', () => {
  const options: SanitizeOptions = { format: 'json' }
  expectTypeOf(options.format).toEqualTypeOf<Format | undefined>()
  expect(options.format).toBe('json')
})
