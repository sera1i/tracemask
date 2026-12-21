import { useEffect, useRef } from 'react'

type Point = { x: number, y: number, z: number }
const phi = (1 + Math.sqrt(5)) / 2
const vertices: Point[] = []
for (const a of [-1, 1]) for (const b of [-phi, phi]) {
  vertices.push({ x: 0, y: a, z: b }, { x: a, y: b, z: 0 }, { x: b, y: 0, z: a })
}

// Every equilateral triple of nearest neighbours is one facet of the icosahedron.
const faces: [number, number, number][] = []
function adjacent(i: number, j: number) {
  const a = vertices[i]!, b = vertices[j]!
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 2.01
}
for (let i = 0; i < vertices.length; i++) {
  for (let j = 0; j < i; j++) for (let k = 0; k < j; k++) {
    if (adjacent(i, j) && adjacent(j, k) && adjacent(k, i)) faces.push([i, j, k])
  }
}

function project(yaw: number, pitch: number, radius: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(pitch), v = Math.sin(pitch)
  return ({ x, y, z }: Point) => {
    const depth = z * c - x * s
    const rotatedZ = y * v + depth * u
    const scale = radius * 14 / (14 - rotatedZ)
    return { x: (x * c + z * s) * scale, y: (y * u - depth * v) * scale, z: rotatedZ }
  }
}

function draw(ctx: CanvasRenderingContext2D, dark: boolean, time: number, tilt: Point, pulse: number) {
  const { width, height } = ctx.canvas
  const unit = Math.min(height / 5.1, width / 11)
  const cyan = dark ? '#54efff' : '#007ba9'
  const blue = dark ? '#8594ff' : '#5046cc'
  const mint = dark ? '#78ffda' : '#008578'
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(width / 2, height / 2)
  ctx.scale(unit, unit)
  ctx.lineJoin = 'round'
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 3.8)
  halo.addColorStop(0, cyan + (dark ? '70' : '40'))
  halo.addColorStop(1, blue + '00')
  ctx.fillStyle = halo
  ctx.fillRect(-4, -4, 8, 8)
  const layers: { z: number, paint: () => void }[] = []
  function dot({ x, y, z }: Point, size: number, color: string) {
    layers.push({ z, paint() {
      ctx.globalAlpha = Math.min(1, .65 + z * .14 + pulse)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, size, 0, 2 * Math.PI)
      ctx.fill()
    } })
  }
  for (let i = 1; i <= 90; i++) {
    const z = 3 * Math.sin(i * 43 + time * .25)
    dot({ x: 7 * Math.sin(i * 17) + tilt.x * z, y: 2.3 * Math.cos(i * 13 + time * .08) + tilt.y * z, z },
      .012 + (i % 5) * .006, i % 2 ? cyan : blue)
  }
  for (const shell of [1, .57]) {
    const points = vertices.map(project(.48 + time * (shell === 1 ? .21 : -.36) + tilt.x,
      .35 + tilt.y + .16 * Math.sin(time * .4), shell * (1 + pulse * .12)))
    for (const [i, j, k] of faces) {
      const a = points[i]!, b = points[j]!, c = points[k]!
      const z = (a.z + b.z + c.z) / 3
      layers.push({ z, paint() {
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.lineTo(c.x, c.y)
        ctx.closePath()
        ctx.fillStyle = shell < 1 ? mint : i % 2 ? blue : cyan
        ctx.globalAlpha = (shell < 1 ? .3 : .09) + .036 * z + pulse * .14
        ctx.fill()
        ctx.strokeStyle = shell < 1 ? mint : z < 0 ? blue : cyan
        ctx.globalAlpha = Math.min(1, .5 + z * .21 + pulse)
        ctx.lineWidth = .024
        ctx.stroke()
      } })
    }
    for (const p of points) dot(p, .054, p.z > 0 ? mint : cyan)
  }

  // Split the orbit at the camera plane so the near arc passes in front.
  const orbit = project(time * .24, .29 + tilt.y * .4, 1)
  function ringPoint(i: number) {
    const angle = i * Math.PI / 48
    const p = orbit({ x: 4.25 * Math.cos(angle), y: 0, z: 4.25 * Math.sin(angle) })
    return { ...p, y: p.y - p.x * .14 }
  }
  for (let i = 0; i < 96; i++) {
    const a = ringPoint(i), b = ringPoint(i + 1)
    layers.push({ z: a.z, paint() {
      ctx.globalAlpha = .45 + .07 * a.z
      ctx.strokeStyle = blue
      ctx.lineWidth = .025
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    } })
    if (i % 16 === 0) {
      for (let j = -1; j <= 1; j++) dot({ ...a, x: a.x + .13 * j }, .046, cyan)
    }
  }
  for (const layer of layers.sort((a, b) => a.z - b.z)) layer.paint()
  if (pulse) {
    ctx.globalAlpha = pulse
    ctx.strokeStyle = mint
    ctx.lineWidth = .05
    ctx.beginPath()
    ctx.arc(0, 0, 1 + 2.5 * (1 - pulse), 0, 2 * Math.PI)
    ctx.stroke()
  }
  ctx.restore()
}

type SceneProps = { dark: boolean, paused: boolean, pulse: number }

export function VaultScene3D({ dark, paused, pulse }: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const clock = useRef({ time: 0, pulse: 0, lastPulse: 0 })
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const state = clock.current
    const tilt = { x: 0, y: 0, z: 0 }
    let x = 0, y = 0, frame = 0, last = 0
    if (pulse !== state.lastPulse) {
      state.lastPulse = pulse
      state.pulse = paused || motion?.matches ? 0 : 1
    }
    function tick(now: number) {
      if (document.hidden) return
      const still = paused || motion?.matches
      const dt = last && !still ? Math.min(.05, (now - last) / 1000) : 0
      last = now
      state.time += dt
      state.pulse = still ? 0 : Math.max(0, state.pulse - dt * 1.45)
      tilt.x += (x - tilt.x) * dt * 6
      tilt.y += (y - tilt.y) * dt * 6
      draw(ctx!, dark, state.time, tilt, state.pulse)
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
  }, [dark, paused, pulse])
  return <canvas ref={ref} aria-hidden="true" />
}
