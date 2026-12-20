import { Fragment, useRef, useState } from 'react'
import { restore, sanitize, type Format, type FormatKind, type SanitizeResult } from '../core/index.js'
import { presets } from './presets'
import './style.css'

type Success = Extract<SanitizeResult, { ok: true }>
const icons = {
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z M8 12l3 3 5-6',
  clear: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  copy: 'M9 9h12v12H9z M15 6V3H3v12h3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5',
  raw: 'M4 5l7 7-7 7m9 0h7',
  env: 'M3 7h5m4 0h9M3 17h9m4 0h5M8 4v6h4V4zM12 14v6h4v-6z',
  json: 'M9 3Q5 3 5 7v2q0 3-3 3 3 0 3 3v2q0 4 4 4M15 3q4 0 4 4v2q0 3 3 3-3 0-3 3v2q0 4-4 4',
  har: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0h20M12 2q-9 10 0 20 9-10 0-20',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  list: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
}
function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>
}

function download(text: string, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function Copy({ text }: { text: string | undefined }) {
  const [status, setStatus] = useState('Copy')
  async function copy() {
    if (text === undefined) return
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copied')
    } catch {
      setStatus('Copy manually')
    }
    setTimeout(() => setStatus('Copy'), 2200)
  }
  return <button disabled={text === undefined} onClick={copy} aria-live="polite"><Icon name="copy"/>{status}</button>
}

function Highlight({ result }: { result: Success }) {
  const { findings, text } = result
  return <>{findings.map(({ output, detector }, i) =>
    <Fragment key={output.start}>
      {text.slice(findings[i - 1]?.output.end ?? 0, output.start)}
      <mark id={'hit-' + i} tabIndex={-1} title={detector}>{text.slice(output.start, output.end)}</mark>
    </Fragment>)}{text.slice(findings.at(-1)?.output.end ?? 0)}</>
}

function Findings({ result }: { result: Success }) {
  const counts = new Map<string, number>()
  for (const { detector } of result.findings) counts.set(detector, (counts.get(detector) ?? 0) + 1)
  function exportVault() {
    if (window.confirm('Plaintext vault contains original secrets. Keep local. Never share or commit. Download now?')) {
      download(JSON.stringify(result.vault), 'tracemask.tmvault.json')
    }
  }
  return <section className="panel findings">
    <div className="bar">
      <h2><Icon name="list"/>Findings <b>{result.findings.length}</b></h2>
      <div className="chips">{Array.from(counts, ([kind, count]) =>
        <button key={kind} onClick={() => document.getElementById('hit-' +
          result.findings.findIndex(f => f.detector === kind))?.focus()}>{kind} <strong>{count}</strong></button>)}</div>
      <button onClick={exportVault}><Icon name="lock"/>Export vault</button>
    </div>
    <div className="scroll">
      <table aria-label="Identity correlation">
        <thead><tr><th>Placeholder ID</th><th>Detector</th><th>Occurrences</th><th>Masked preview</th></tr></thead>
        <tbody>{result.vault.entries.map(({ id, type, occurrences }) =>
          <tr key={id}><td><code>{id}</code></td><td>{type}</td><td>{occurrences.length}</td><td>••••••••</td></tr>)}</tbody>
      </table>
    </div>
  </section>
}

export function App() {
  const [input, setInput] = useState(presets.raw.text)
  const [format, setFormat] = useState<FormatKind>('raw')
  const [result, setResult] = useState<SanitizeResult | null>(() => sanitize(input, { format: 'raw' }))
  const [returning, setReturning] = useState(false)
  const [snippet, setSnippet] = useState<string>()
  const [uploaded, setUploaded] = useState<unknown>()
  const [restored, setRestored] = useState<ReturnType<typeof restore>>()
  const [fileError, setFileError] = useState('')
  const [busy, setBusy] = useState(false)
  const epoch = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const clean = result?.ok ? result : undefined
  const vault = uploaded ?? clean?.vault
  const source = returning ? snippet ?? clean?.text ?? '' : input
  const output = returning ? restored : result
  const text = output?.ok ? output.text : undefined
  const error = fileError || (output && !output.ok ? output.code : '')

  function replace(value: string, mode: FormatKind, run = false) {
    epoch.current++
    setBusy(false)
    setInput(value)
    setFormat(mode)
    setResult(run ? sanitize(value, mode === 'auto' ? {} : { format: mode }) : null)
    if (run) setSnippet(undefined)
    setRestored(undefined)
    setUploaded(undefined)
    setFileError('')
    setReturning(false)
  }

  async function read(file: File) {
    const ticket = ++epoch.current
    setBusy(true)
    setFileError('')
    setRestored(undefined)
    if (returning) setUploaded(false)
    else setResult(null)
    try {
      const bytes = await file.arrayBuffer()
      if (ticket !== epoch.current) return
      const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      if (returning) {
        const parsed: unknown = JSON.parse(value)
        const check = restore('', parsed)
        if (!check.ok && check.code === 'INVALID_VAULT') throw new Error()
        setUploaded(parsed)
      } else {
        const ext = file.name.toLowerCase().split('.').pop()
        replace(value, ext === 'har' || ext === 'json' || ext === 'env' ? ext : 'auto')
      }
    } catch {
      setFileError(returning ? 'INVALID_VAULT' : 'Cannot read file as UTF-8')
    } finally {
      if (ticket === epoch.current) setBusy(false)
    }
  }

  function switchMode(next: boolean) {
    if (!next) setUploaded(undefined)
    setReturning(next)
    setRestored(undefined)
    setFileError('')
  }

  return <>
    <header><div className="wrap">
      <h1><Icon name="shield"/>TraceMask</h1>
      <span className="privacy">100% Client-Side · Zero Network Calls · In-Memory Vault Only</span>
      <button onClick={() => replace('', 'auto')}><Icon name="clear"/>Clear session</button>
    </div></header>
    <main className="wrap">
      <nav aria-label="Workbench">
        <button disabled={busy} aria-pressed={!returning} onClick={() => switchMode(false)}><Icon name="shield"/>Sanitize</button>
        <button disabled={busy} aria-pressed={returning} onClick={() => switchMode(true)}><Icon name="clear"/>Restore</button>
        <span><Icon name="lock"/>{returning && uploaded === false ? 'Load a valid vault' : returning && uploaded !== undefined ? 'Uploaded vault' :
          clean ? clean.vault.entries.length + ' identities in memory' : 'Vault empty'}</span>
      </nav>
      {!returning ? <section className="presets">
        <h2>Synthetic presets</h2>
        <div>{(Object.keys(presets) as Format[]).map(key =>
          <button key={key} aria-pressed={format === key && input === presets[key].text}
            onClick={() => replace(presets[key].text, key, true)}>
            <Icon name={key}/>{presets[key].title}
          </button>)}</div>
      </section> : <p>Paste the edited snippet with its original placeholders. Use only a trusted, matching vault.</p>}
      {error && <p id="failure" role="alert">{error} · No output released. Check the format, input and matching vault.</p>}
      <div className="panes">
        <section className="panel">
          <div className="bar">
            <h2><label htmlFor="source">{returning ? 'Edited snippet' : 'Input'}</label></h2>
            {!returning && <label>Format <select value={format} disabled={busy}
              onChange={e => replace(input, e.target.value as FormatKind)}>
              {['auto','raw','env','json','har'].map(f => <option key={f} value={f}>{f}</option>)}
            </select></label>}
            <input hidden ref={fileInput} type="file" aria-label={returning ? 'Vault JSON' : 'Source file'}
              accept={returning ? '.json' : '.log,.env,.json,.har,.txt'}
              onChange={e => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void read(file)
              }}/>
            <button disabled={busy} onClick={() => fileInput.current?.click()}><Icon name="upload"/>
              {returning ? 'Load vault' : 'Open file'}</button>
          </div>
          <textarea id="source" key={String(returning)} disabled={busy} autoComplete="off" autoCapitalize="off"
            autoCorrect="off" spellCheck={false} value={source} aria-describedby={error ? 'failure' : undefined}
            placeholder={returning ? 'Paste text with <<TM_…>> tokens' : 'Paste logs, .env, JSON or HAR here'}
            onChange={e => {
              if (!returning) replace(e.target.value, format)
              else {
                setSnippet(e.target.value)
                setRestored(undefined)
              }
            }}/>
          <div className="bar foot">
            <span>{source.length.toLocaleString()} characters</span>
            <button className="primary" disabled={busy || !source || (returning && (!vault || !!fileError))}
              onClick={() => returning ? setRestored(restore(source, vault)) : replace(input, format, true)}>
              <Icon name={returning ? 'clear' : 'shield'}/>{returning ? 'Restore' : 'Sanitize'}</button>
          </div>
        </section>
        <section className="panel">
          <div className="bar">
            <h2>{returning ? 'Restored output' : 'Sanitized output'}</h2>
            <Copy text={text}/>
            {!returning && <button disabled={!clean} onClick={() => clean &&
              download(clean.text, 'sanitized.' + (clean.vault.format === 'raw' ? 'txt' : clean.vault.format))}>
              <Icon name="download"/>Download</button>}
          </div>
          <pre tabIndex={0} aria-label="Output">{!returning && clean ? <Highlight result={clean}/> :
            text ?? <span>Output will appear here</span>}</pre>
          <div className="bar foot" role="status">
            {returning ? restored?.ok ? (uploaded === undefined && restored.text === input ?
              'Exact match with original' : restored.restored + ' occurrences restored') : 'Restored text can contain secrets.' :
              clean ? clean.findings.length + ' findings · Review for missed secrets before sharing.' : 'Awaiting sanitization'}
          </div>
        </section>
      </div>
      {!returning && clean && <>
        {!clean.findings.length && !!clean.skipped.length && <p role="alert">{clean.skipped.length} opaque bodies skipped. Review before sharing.</p>}
        <Findings result={clean}/>
      </>}
    </main>
  </>
}
