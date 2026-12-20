#!/usr/bin/env node
import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
if (args.length === 1 && args[0] === '--version') {
  const manifest = new URL('../../package.json', import.meta.url)
  console.log(JSON.parse(readFileSync(manifest, 'utf8')).version)
} else if (args.length === 0 || (args.length === 1 && args[0] === '--help')) {
  console.log('Usage: tracemask [--help | --version]')
} else {
  console.error('Unsupported arguments. Run tracemask --help.')
  process.exitCode = 2
}
