import type { RestoreResult, SanitizeOptions, SanitizeResult } from './types.js'

export type * from './types.js'

export const sanitize: (input: string, options?: SanitizeOptions) => SanitizeResult = () => {
  throw new Error('Not implemented')
}

export const restore: (input: string, vault: unknown) => RestoreResult = () => {
  throw new Error('Not implemented')
}
