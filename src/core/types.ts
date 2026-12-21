export type FormatKind = 'auto' | 'raw' | 'env' | 'json' | 'har'
export type Format = Exclude<FormatKind, 'auto'>
export type DetectorId = 'pem' | 'jwt' | 'openai' | 'aws' | 'github' | 'stripe'
  | 'bearer' | 'userinfo' | 'query' | 'cookie' | 'field'
  | 'email' | 'ipv6' | 'ipv4' | 'entropy'
export type Layer = 'raw' | 'json-value' | 'json-key' | 'env-bare' | 'env-single'
  | 'env-double' | 'comment' | 'url' | 'form' | 'har-param' | 'header' | 'cookie'
  | 'url-username' | 'url-password' | 'url-host' | 'url-path'
  | 'url-query-key' | 'url-query' | 'url-fragment'
export type Context = readonly Layer[] // outermost first
export interface Range16 { readonly start: number; readonly end: number }
export interface SpanMatch extends Range16 {
  readonly detector: DetectorId
  readonly decoded: string
  readonly context: Context
}
export interface Finding extends Range16 {
  readonly detector: DetectorId
  readonly id: string
  readonly output: Range16
}
export interface Occurrence {
  readonly output: Range16
  readonly token: string
  readonly context: Context
  readonly raw: string
}
export interface VaultEntry {
  readonly id: string
  readonly type: DetectorId
  readonly decoded: string
  readonly occurrences: readonly Occurrence[]
}
export interface SanitizeVault {
  readonly version: 1
  readonly format: Format
  readonly maskKeys: boolean
  readonly sanitized: string
  readonly entries: readonly VaultEntry[]
}
export interface SanitizeOptions {
  readonly format?: Format
  readonly maskKeys?: boolean
}
export interface Skip extends Range16 { readonly reason: 'binary' | 'base64' }
export type ErrorCode = 'INVALID_JSON' | 'INVALID_HAR' | 'INVALID_BODY'
  | 'INVALID_ENV' | 'INVALID_ESCAPE' | 'DUPLICATE_KEY' | 'OVERLAP'
  | 'COLLISION' | 'LIMIT' | 'INVALID_OUTPUT' | 'INVALID_VAULT'
  | 'AMBIGUOUS_RESTORE' | 'INCOMPATIBLE_CONTEXT'
export interface Failure {
  readonly ok: false
  readonly code: ErrorCode
  readonly offset?: number
}
export type SanitizeResult = Failure | {
  readonly ok: true
  readonly text: string
  readonly findings: readonly Finding[]
  readonly skipped: readonly Skip[]
  readonly vault: SanitizeVault
}
export type RestoreResult = Failure | {
  readonly ok: true
  readonly text: string
  readonly restored: number
}
