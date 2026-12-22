import { existsSync, readFileSync } from 'node:fs'
import { act, Children, createElement, isValidElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, onTestFinished, vi } from 'vitest'
import { App } from '../src/web/App'
import { VaultScene3D } from '../src/web/VaultScene3D'
import { presets } from '../src/web/presets'


function checkMarkup(html: string) {
  expect(/\sstyle\s*=|<style\b/i.test(html)).toBe(false)
  for (const tag of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    expect(tag[1]).toMatch(/\bsrc="\/assets\//)
    expect(tag[2]?.trim()).toBe('')
  }
}

it('renders the workbench without inline styles or scripts', () => {
  const html = renderToStaticMarkup(createElement(App))
  checkMarkup(html)
  expect(html.includes('<canvas')).toBe(true)
  expect(html.includes('data-theme="light"')).toBe(true)
})

// npm test only builds the CLI. CI runs the web build first.
const entry = 'dist/web/index.html'
it.runIf(existsSync(entry))('ships only external scripts and styles', () => {
  const html = readFileSync(entry, 'utf8')
  checkMarkup(html)
  expect(html).toContain('rel="stylesheet"')
  expect(html).toContain('Content-Security-Policy')
})

// Node-only host for React effects. No browser emulator or persistent state.
function host(reduced = true, legacy = false) {
  onTestFinished(() => { vi.unstubAllGlobals() })
  const media = Object.assign(new EventTarget(), {
    matches: reduced,
    addListener: vi.fn((fn: EventListener) => EventTarget.prototype.addEventListener.call(media, 'change', fn)),
    removeListener: vi.fn((fn: EventListener) => EventTarget.prototype.removeEventListener.call(media, 'change', fn)),
  })
  if (legacy) Object.assign(media, { addEventListener: undefined, removeEventListener: undefined })
  function change(matches: boolean) {
    media.matches = matches
    act(() => { media.dispatchEvent(new Event('change')) })
  }
  const dataset: Record<string, string> = {}
  const doc = Object.assign(new EventTarget(), { documentElement: { dataset }, hidden: false })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    document: doc, HTMLIFrameElement: class {}, setTimeout, clearTimeout,
    matchMedia: (query: string) => query === '(prefers-reduced-motion: reduce)' ? media : { matches: true },
  }))
  vi.stubGlobal('document', doc)
  const container = Object.assign(new EventTarget(), {
    nodeType: 1, tagName: 'DIV', ownerDocument: doc, appendChild: vi.fn(), removeChild: vi.fn(),
  })
  const root = createRoot(container as unknown as HTMLElement)
  return { doc, media, change, dataset, root }
}

type Control = {
  children?: ReactNode, id?: string, className?: string, value?: string, disabled?: boolean,
  'aria-label'?: string, 'aria-pressed'?: boolean, onClick?: () => void,
  onChange?: (event: { target: { value: string, files?: Pick<File, 'arrayBuffer'>[] } }) => void,
}

function workbench(reduced = true, legacy = false) {
  const { root, dataset, doc, media, change } = host(reduced, legacy)
  const scene = canvasHost(doc)
  let canvas: ReactNode
  const storage = vi.fn(() => { throw new Error('Unexpected persistence') })
  for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(window, key, { get: storage })
  }
  Object.defineProperty(document, 'cookie', { get: storage, set: storage })
  let controls: Control[] = []
  let html = ''
  // Keep React state and effects live while inspecting native control props in Node.
  function inspect(node: ReactNode) {
    Children.forEach(node, child => {
      if (!isValidElement<Control>(child)) return
      if (child.type === VaultScene3D) canvas = child
      if (typeof child.type === 'string') controls.push(child.props)
      inspect(child.props.children)
    })
  }
  function Probe() {
    const tree = App()
    controls = []
    inspect(tree)
    html = renderToStaticMarkup(tree)
    checkMarkup(html)
    return canvas
  }
  function button(label: string) {
    return controls.find(c => c.onClick && (c['aria-label'] === label ||
      c.className === label || Children.toArray(c.children).includes(label)))!
  }
  const source = () => controls.find(c => c.id === 'source')!
  const click = (label: string) => act(() => { button(label).onClick!() })
  const paste = (value: string) => act(() => { source().onChange!({ target: { value } }) })
  act(() => root.render(createElement(Probe)))
  onTestFinished(() => { act(() => root.unmount()) })
  return { ...scene, change, media, dataset, storage, button, source, click, paste, markup: () => html,
    upload: (file: Pick<File, 'arrayBuffer'>) => act(() => {
      const input = controls.find(c => c['aria-label'] === 'Source file')!
      input.onChange!({ target: { value: '', files: [file] } })
    }),
  }
}

it('toggles the theme in memory with a keyboard-accessible pressed button', () => {
  const { dataset, storage, button, click, markup } = workbench()
  for (const theme of ['dark', 'light', 'dark']) {
    expect(dataset.theme).toBe(theme)
    expect(markup().includes('data-theme="' + theme + '"')).toBe(true)
    expect(button('Dark mode')['aria-pressed']).toBe(theme === 'dark')
    click('Dark mode')
  }
  expect(markup().includes('<button class="theme"') && markup().includes('tabindex="0"')).toBe(true)
  expect(storage).not.toHaveBeenCalled()
})

it('clears edited restore data, results and vault', () => {
  const { source, button, click, paste, markup } = workbench()
  click('primary')
  click('Restore')
  click('primary')
  expect(markup().includes('Exact match with original')).toBe(true)
  paste('edited ' + source().value)
  click('primary')
  expect(markup().includes('occurrences restored')).toBe(true)
  click('Clear session')
  expect(source().value === '').toBe(true)
  expect(markup().includes('Output will appear here') && !markup().includes('edited ')).toBe(true)
  expect(markup().includes('Vault empty') && !markup().includes('<mark')).toBe(true)
  click('Restore')
  expect(source().value === '' && button('primary').disabled).toBe(true)
  expect(markup().includes('Output will appear here')).toBe(true)
})

it('detects JSON automatically and warns about opaque HAR bodies alongside findings', () => {
  const { click, paste, markup } = workbench()
  click('Clear session')
  click('Sanitize')
  paste(presets.json.text)
  click('primary')
  expect(markup().includes('4 findings')).toBe(true)
  click('Browser HAR')
  const har = JSON.parse(presets.har.text)
  har.log.entries[0].response.content.encoding = 'base64'
  paste(JSON.stringify(har))
  click('primary')
  expect(markup().includes('<mark') && markup().includes('role="alert"') && markup().includes('opaque bodies skipped')).toBe(true)
})

it('ignores a file read that rejects after Clear session', async () => {
  const { upload, source, click, markup } = workbench()
  let rejectRead!: () => void
  const pending = new Promise<ArrayBuffer>((_, reject) => { rejectRead = reject })
  upload({ arrayBuffer: () => pending })
  expect(source().disabled).toBe(true)
  click('Clear session')
  await act(async () => { rejectRead() })
  expect(source().disabled).toBe(false)
  expect(source().value === '').toBe(true)
  expect(markup().includes('role="alert"')).toBe(false)
})

function canvasHost(doc: EventTarget, available = true) {
  const frame = vi.fn<(tick: FrameRequestCallback) => number>(() => 17)
  const cancel = vi.fn()
  vi.stubGlobal('requestAnimationFrame', frame)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const canvas = Object.assign(new EventTarget(), {
    nodeType: 1, tagName: 'CANVAS', ownerDocument: doc, clientWidth: 400, clientHeight: 180,
    getBoundingClientRect: vi.fn(() => ({ width: 400, height: 180 })),
    setAttribute: vi.fn(), getContext: vi.fn(),
  })
  const clearRect = vi.fn()
  const fillText = vi.fn()
  const disconnect = vi.fn()
  const observe = vi.fn()
  vi.stubGlobal('ResizeObserver', class { observe = observe; disconnect = disconnect })
  const remove = vi.spyOn(canvas, 'removeEventListener')
  const noop = () => undefined
  canvas.getContext.mockReturnValue(available ? {
    canvas, clearRect, fillText, transform: noop, rotate: noop, roundRect: noop, clip: noop,
    createLinearGradient: () => ({ addColorStop: noop }), save: noop, restore: noop, translate: noop, scale: noop,
    createRadialGradient: () => ({ addColorStop: noop }), fillRect: noop,
    beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, fill: noop, stroke: noop, arc: noop,
  } : null)
  Object.assign(doc, { createElement: () => canvas })
  return { frame, cancel, canvas, clearRect, fillText, observe, disconnect, remove }
}

it('shows Play on a static shield and honors both manual choices across OS changes', () => {
  const { button, click, frame, cancel, fillText, change, storage, markup } = workbench()
  expect(button('Play animation')['aria-pressed']).toBe(false)
  expect(markup()).toContain('d="M6 4v16l13-8Z"')
  expect(readFileSync('src/web/style.css', 'utf8')).not.toMatch(/\.scene button\s*\{[^}]*display:\s*none/)
  expect(fillText.mock.calls.some(([label]) => label === 'BLOCKED')).toBe(true)
  expect(frame).not.toHaveBeenCalled()
  click('Play animation')
  expect(button('Pause animation')['aria-pressed']).toBe(true)
  expect(markup()).toContain('d="M8 5v14m8-14v14"')
  expect(frame).toHaveBeenCalledTimes(1)
  change(false)
  change(true)
  expect(button('Pause animation')['aria-pressed']).toBe(true)
  frame.mockClear()
  cancel.mockClear()
  fillText.mockClear()
  click('Pause animation')
  expect(cancel).toHaveBeenCalledWith(17)
  change(false)
  expect(button('Play animation')['aria-pressed']).toBe(false)
  expect(fillText.mock.calls.some(([label]) => label === 'BLOCKED')).toBe(true)
  expect(frame).not.toHaveBeenCalled()
  expect(storage).not.toHaveBeenCalled()
})

it.each([false, true])('follows OS changes until a manual choice with legacy=%s', legacy => {
  const { button, change, click, frame, cancel, media } = workbench(false, legacy)
  expect(media.addListener).toHaveBeenCalledTimes(legacy ? 1 : 0)
  expect(button('Pause animation')['aria-pressed']).toBe(true)
  expect(frame).toHaveBeenCalledTimes(1)
  change(true)
  expect(cancel).toHaveBeenCalledWith(17)
  expect(button('Play animation')['aria-pressed']).toBe(false)
  click('Play animation')
  if (legacy) expect(media.removeListener).toHaveBeenCalledWith(media.addListener.mock.calls[0]![0])
})

it('retries an empty canvas without ResizeObserver and redraws on window resize', () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const { doc, root } = host()
  const { canvas, clearRect, frame } = canvasHost(doc)
  vi.stubGlobal('ResizeObserver', undefined)
  canvas.getBoundingClientRect.mockReturnValueOnce({ width: 0, height: 0 })
  act(() => root.render(createElement(VaultScene3D, { dark: false, pulse: 0 })))
  expect(clearRect).not.toHaveBeenCalled()
  vi.advanceTimersByTime(200)
  expect(clearRect).toHaveBeenCalledWith(0, 0, 400, 180)
  canvas.getBoundingClientRect.mockReturnValue({ width: 320, height: 150 })
  window.dispatchEvent(new Event('resize'))
  expect(clearRect).toHaveBeenCalledWith(0, 0, 320, 150)
  expect(frame).not.toHaveBeenCalled()
  act(() => root.unmount())
  window.dispatchEvent(new Event('resize'))
  expect(clearRect).toHaveBeenCalledTimes(2)
})

it.each([true, false])('mounts and releases the vault canvas with context=%s', available => {
  const { root, doc, media, change } = host(true, true)
  const { frame, cancel, canvas, clearRect, fillText, observe, disconnect, remove } = canvasHost(doc, available)
  act(() => root.render(createElement(VaultScene3D, { dark: true, pulse: 0 })))
  expect(canvas.getContext).toHaveBeenCalledWith('2d')
  expect(canvas.setAttribute).not.toHaveBeenCalledWith('style', expect.anything())
  if (available) {
    expect(observe).toHaveBeenCalledWith(canvas)
    expect(fillText.mock.calls.map(call => call[0])).toEqual(expect.arrayContaining(['BLOCKED', 'TM_01', 'LOCAL VAULT']))
  }
  expect(clearRect).toHaveBeenCalledTimes(available ? 1 : 0)
  expect(frame).not.toHaveBeenCalled()
  change(false)
  expect(frame).toHaveBeenCalledTimes(available ? 1 : 0)
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  if (available) expect(cancel).toHaveBeenCalledWith(17)
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  if (available) {
    fillText.mockClear()
    const start = performance.now()
    for (let i = 1; i <= 100; i++) frame.mock.calls.at(-1)![0](start + i * 50)
    expect(fillText.mock.calls.some(call => call[0] === 'MASKED')).toBe(true)
    act(() => root.render(createElement(VaultScene3D, { dark: false, pulse: 0, paused: true })))
    frame.mockClear()
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(frame).not.toHaveBeenCalled()
    act(() => root.render(createElement(VaultScene3D, { dark: false, pulse: 1, action: 'sanitize', paused: false })))
  }
  cancel.mockClear()
  disconnect.mockClear()
  remove.mockClear()
  act(() => root.unmount())
  expect(media.removeListener).toHaveBeenCalledWith(media.addListener.mock.calls[0]![0])
  if (available) {
    expect(disconnect).toHaveBeenCalled()
    for (const event of ['pointermove', 'pointerleave']) expect(remove).toHaveBeenCalledWith(event, expect.any(Function))
  }
  if (available) expect(cancel).toHaveBeenCalledWith(17)
  frame.mockClear()
  media.dispatchEvent(new Event('change'))
  doc.dispatchEvent(new Event('visibilitychange'))
  expect(frame).not.toHaveBeenCalled()
})
