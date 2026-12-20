import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { scan } from './scan.js'

// Reviewed prose, synthetic examples, IPv6 separator and inline test cases.
// Pin matched bytes too, so same-length substitutions cannot pass.
const expected = new Map<string, [string, string]>([
  ['docs/01-understand.md', [
    'bearer@4163-4171 bearer@5399-5408 bearer@5622-5629 bearer@6109-6112 bearer@7688-7695',
    '5320bb372f32622164dbf170fb29c01140d88b4021711d8b39f5836c38251ac5',
  ]],
  ['docs/02-plan.md', [
    'email@5998-6012 email@6016-6034 bearer@8093-8101 bearer@9731-9734',
    'cda3d995d4a643eb7169f3b7044e33b5cba0271b6f1f0b5edb675d14933c74f8',
  ]],
  ['src/web/presets.ts', [
    'email@131-148 jwt@163-210 bearer@272-288 bearer@614-630 ipv4@650-660 userinfo@757-766 userinfo@767-777 ipv4@778-788 bearer@849-865 email@889-905 aws@1128-1148 email@1387-1408 query@1731-1742',
    '7624c8ab9cdd6299c2c60c9641a9e110fdd1a0d15e626782a15c97a243feb752',
  ]],
  ['src/core/detectors.ts', [
    'ipv6@1572-1574',
    'b8fb9846d7de002e0e4664cb34c34017375304a37517d0cceaa2e575b57d0020',
  ]],
  ['tests/core.spec.test.ts', [
    'userinfo@2745-2759 userinfo@2760-2772 query@8344-8356 query@9627-9633 query@9758-9769 email@10139-10160',
    '691d3e958dcb99562cee858832089eb142f74fdc945d314cf12c718cba7ddcd8',
  ]],
  ['tests/pr1-review-regressions.test.ts', [
    'userinfo@1858-1867 userinfo@1868-1872 userinfo@1967-1981 userinfo@1982-1996',
    'cf400c33a5a1550fc0e4aa07234ab28474b4e43e89ebf76ab5aae6b4bbc20104',
  ]],
])

function check() {
  const paths = execFileSync('git', ['ls-files', '-z'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  })
    .split('\0').filter(path => path && path !== 'tests/fixtures/synthetic.ts')
  const cli = fileURLToPath(new URL('./index.js', import.meta.url))
  let mismatch = false
  let reviewed = 0
  let files = 0
  for (const format of ['raw', 'auto']) {
    const batch = paths.filter(path => (/\.(md|tsx?|js)$/.test(path) ? 'raw' : 'auto') === format)
    if (!batch.length) continue
    const child = spawnSync(process.execPath, [
      cli, 'scan', '--fail-on-findings', '--json', '--format', format, '--',
      ...batch.map(path => path === '-' ? './-' : path),
    ], { encoding: 'utf8' })
    if (child.status !== 0 && child.status !== 1) throw new Error()
    const report: ReturnType<typeof scan> = JSON.parse(child.stdout)
    if (report.files !== batch.length || report.skipped.length) throw new Error()
    files += report.files
    for (const [index, path] of batch.entries()) {
      const hits = report.findings.filter(f => f.file === index + 1)
      if (!hits.length) continue
      const signature = hits.map(f => `${f.detector}@${f.start}-${f.end}`).join(' ')
      const source = readFileSync(path, 'utf8')
      const values = hits.map(f => source.slice(f.start, f.end))
      const digest = createHash('sha256').update(JSON.stringify(values)).digest('hex')
      const match = expected.get(path)
      if (!match || match[0] !== signature || match[1] !== digest) {
        console.error(`${format} file ${index + 1}: ${signature}`)
        mismatch = true
        continue
      }
      expected.delete(path)
      reviewed += hits.length
    }
  }
  if (mismatch || expected.size) {
    console.error('Self-scan findings differ from reviewed matches.')
    process.exitCode = 1
    return
  }
  console.log(`${files} tracked files, ${reviewed} reviewed matches, 0 unexpected findings, 0 skips`)
}

try {
  check()
} catch {
  console.error('Self-scan failed: check tracked files and reviewed matches.')
  process.exitCode = 2
}
