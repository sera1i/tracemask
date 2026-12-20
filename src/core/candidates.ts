import type { Failure, SpanMatch } from './types.js'

// Internal seams for testing synthetic candidates independently of detection.
export const compareMatches: (a: SpanMatch, b: SpanMatch) => number = () => {
  throw new Error('Not implemented')
}

export const resolveMatches: (matches: readonly SpanMatch[]) =>
  Failure | { readonly ok: true; readonly matches: readonly SpanMatch[] } = () => {
    throw new Error('Not implemented')
}

export const qualifiesForEntropy: (value: string, fieldName?: string) => boolean = () => {
  throw new Error('Not implemented')
}
