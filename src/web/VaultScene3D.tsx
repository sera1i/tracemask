import { useEffect, useRef, useState } from 'react'
import { drawInterceptor, type SceneAction } from './interceptor'

export type { SceneAction }
type SceneProps = { dark: boolean, paused?: boolean, pulse: number, action?: SceneAction }

export function useReducedMotion(enabled = true) {
  const [query] = useState(() => typeof window === 'undefined'
    ? undefined : window.matchMedia?.('(prefers-reduced-motion: reduce)'))
  const [reduced, setReduced] = useState(query?.matches ?? false)
  useEffect(() => {
    if (!enabled || !query) return
    const update = () => setReduced(query.matches)
    update()
    if (query.addEventListener && query.removeEventListener) {
      query.addEventListener('change', update)
      return () => query.removeEventListener('change', update)
    }
    query.addListener?.(update)
    return () => query.removeListener?.(update)
  }, [enabled, query])
  return reduced
}

export function VaultScene3D({ dark, paused: controlledPaused, pulse, action = 'sanitize' }: SceneProps) {
  const reduced = useReducedMotion(controlledPaused === undefined)
  const paused = controlledPaused ?? reduced
  const ref = useRef<HTMLCanvasElement>(null)
  const clock = useRef({ time: 0, elapsed: Infinity, lastPulse: 0, x: 0, y: 0 })
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const state = clock.current
    let x = 0, y = 0, frame = 0, last = 0
    let retry: number | undefined
    if (pulse !== state.lastPulse) {
      state.lastPulse = pulse
      state.elapsed = paused ? Infinity : 0
    }
    function tick(now: number) {
      if (document.hidden) return
      const dt = last && !paused ? Math.min(.05, (now - last) / 1000) : 0
      last = now
      state.elapsed += dt
      state.time += dt
      state.x += (x - state.x) * dt * 6
      state.y += (y - state.y) * dt * 6
      drawInterceptor(ctx!, dark, action, paused
        ? { time: 4, elapsed: Infinity, x: 0, y: 0 }
        : state, paused)
      if (!paused) frame = requestAnimationFrame(tick)
    }
    function refresh() {
      cancelAnimationFrame(frame)
      last = 0
      window.clearTimeout(retry)
      if (document.hidden) return
      const { width, height } = canvas!.getBoundingClientRect()
      if (width <= 0 || height <= 0) {
        if (!observer) retry = window.setTimeout(refresh, 150)
        return
      }
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas!.width = Math.max(1, Math.round(width * ratio))
      canvas!.height = Math.max(1, Math.round(height * ratio))
      tick(performance.now())
    }
    function move(event: PointerEvent) {
      if (!canvas!.clientWidth || !canvas!.clientHeight) return
      x = (event.offsetX / canvas!.clientWidth - .5) * .65
      y = (event.offsetY / canvas!.clientHeight - .5) * .5
    }
    function reset() { x = y = 0 }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refresh) : undefined
    observer?.observe(canvas)
    if (!observer) window.addEventListener('resize', refresh)
    document.addEventListener('visibilitychange', refresh)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerleave', reset)
    refresh()
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(retry)
      observer?.disconnect()
      window.removeEventListener('resize', refresh)
      document.removeEventListener('visibilitychange', refresh)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', reset)
    }
  }, [dark, paused, pulse, action])
  return <canvas ref={ref} aria-hidden="true" />
}
