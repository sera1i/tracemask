import { useEffect, useRef } from 'react'
import { drawInterceptor, type SceneAction } from './interceptor'

export type { SceneAction }
type SceneProps = { dark: boolean, paused: boolean, pulse: number, action?: SceneAction }

export function VaultScene3D({ dark, paused, pulse, action = 'sanitize' }: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const clock = useRef({ time: 0, elapsed: Infinity, lastPulse: 0, x: 0, y: 0 })
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const state = clock.current
    let x = 0, y = 0, frame = 0, last = 0
    if (pulse !== state.lastPulse) {
      state.lastPulse = pulse
      state.elapsed = paused || motion?.matches ? Infinity : 0
    }
    function tick(now: number) {
      if (document.hidden) return
      const still = paused || motion?.matches
      const dt = last && !still ? Math.min(.05, (now - last) / 1000) : 0
      last = now
      state.elapsed += dt
      state.time += dt
      state.x += (x - state.x) * dt * 6
      state.y += (y - state.y) * dt * 6
      drawInterceptor(ctx!, dark, action, motion?.matches
        ? { time: 4, elapsed: Infinity, x: 0, y: 0 }
        : state, !!motion?.matches)
      if (!still) frame = requestAnimationFrame(tick)
    }
    function refresh() {
      cancelAnimationFrame(frame)
      last = 0
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas!.width = Math.max(1, Math.round(canvas!.clientWidth * ratio))
      canvas!.height = Math.max(1, Math.round(canvas!.clientHeight * ratio))
      tick(performance.now())
    }
    function move(event: PointerEvent) {
      x = (event.offsetX / canvas!.clientWidth - .5) * .65
      y = (event.offsetY / canvas!.clientHeight - .5) * .5
    }
    function reset() { x = y = 0 }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refresh) : undefined
    observer?.observe(canvas)
    if (!observer) window.addEventListener('resize', refresh)
    document.addEventListener('visibilitychange', refresh)
    motion?.addEventListener?.('change', refresh)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerleave', reset)
    refresh()
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', refresh)
      document.removeEventListener('visibilitychange', refresh)
      motion?.removeEventListener?.('change', refresh)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', reset)
    }
  }, [dark, paused, pulse, action])
  return <canvas ref={ref} aria-hidden="true" />
}
