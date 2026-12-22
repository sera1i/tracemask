export type SceneAction = 'sanitize' | 'restore' | 'clear'
type Frame = { time: number, elapsed: number, x: number, y: number }
type Paint = string | CanvasGradient
const raw = ['KEY', 'JWT', 'AUTH', 'COOKIE']
const masked = ['TM_01', 'TM_02', 'TM_03', 'TM_04']
const clamp = (n: number) => Math.max(0, Math.min(1, n))
function ease(n: number) {
  const t = clamp(n)
  return t * t * (3 - 2 * t)
}

export function drawInterceptor(ctx: CanvasRenderingContext2D, dark: boolean, action: SceneAction,
  { time, elapsed, x, y }: Frame, reduced: boolean) {
  const { width, height } = ctx.canvas
  const scale = Math.min(width / 460, height / 232)
  const cyan = dark ? '#54ecff' : '#006c91'
  const green = dark ? '#58ffd0' : '#007659'
  const coral = dark ? '#ff6977' : '#c51c42'
  const gold = dark ? '#ffbe57' : '#995000'
  const metal = dark ? '#5a799a' : '#728ba6'
  const base = dark ? '#0d1b30' : '#f6fbff'
  const edge = dark ? '#233950' : '#cedfed'
  const slope = -.115 + y * .09
  // Hold the conveyor for the 1.5 second inspection, then resume in phase.
  const cycle = time % 9.5
  const belt = cycle - Math.min(1.5, Math.max(0, cycle - 4))
  const clearing = action === 'clear' ? ease(elapsed * 5) * ease((1.6 - elapsed) * 2) : 0
  const restoring = action === 'restore' && elapsed < 1.8
  const sweep = action === 'sanitize' && elapsed < 1
  const impact = reduced ? .09 : sweep ? elapsed - .13 : cycle - 1.1

  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(width / 2 + x * 12 * scale, height / 2 + (10 + y * 12) * scale)
  ctx.scale(scale, scale)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  function path(points: number[], stroke: string, weight = 1, fill?: Paint) {
    ctx.beginPath()
    ctx.moveTo(points[0]!, points[1]!)
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!)
    if (fill) {
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
    }
    ctx.strokeStyle = stroke
    ctx.lineWidth = weight
    ctx.stroke()
  }
  function ring(cx: number, cy: number, radius: number, color: string, weight = 1, fill?: Paint) {
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill()
    }
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.stroke()
  }
  function glow(cx: number, cy: number, radius: number, color: string) {
    const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
    light.addColorStop(0, color)
    light.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = light
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
  }
  function label(text: string, cx: number, cy: number, color: string, size = 13) {
    ctx.font = 'bold ' + size + 'px ui-monospace, monospace'
    ctx.fillStyle = color
    ctx.fillText(text, cx, cy)
  }
  function core(cx: number, cy: number) {
    glow(cx, cy, 16, '#ffac30aa')
    ring(cx, cy, 5, gold, 1.5, '#ffb031')
    ring(cx, cy, 2, '#fff4bd', 1, '#fff4bd')
  }

  // Perspective grid and the two bevelled halves of the conveyor.
  for (let i = -12; i <= 12; i++) {
    path([i * 19 - x * 60, -92, i * 48 + x * 20, 110], metal + '22')
  }
  for (let i = 0; i < 10; i++) {
    const h = -92 + i * (10 + i * 1.45)
    path([-235, h, 235, h], metal + '22')
  }
  glow(0, -24, 108, cyan + '38')
  ctx.save()
  ctx.transform(1, slope, 0, 1, 0, 0)
  for (const side of [-1, 1]) {
    const color = side < 0 ? gold : cyan
    const end = side * 208
    path([0, 17, end + 10, 17, end + 10, 24, 0, 24], metal, 1, edge)
    path([0, -16, end - 10, -16, end + 10, 17, 0, 17], metal, 1, base)
    path([0, 15, end + 8, 15], color, 2)
    path([0, -14, end - 8, -14], color)
    for (let i = 20; i < 202; i += 16) {
      const u = side * i
      path([u - 4, -5, u + 2, 0, u - 4, 5], color + '75', 1.6)
      path([u, 20, u + 5, 20], metal, 2)
    }
  }
  ctx.restore()

  // The gate has a back plate, an inset shield and a moving laser line.
  const face = [-36,-85, 0,-101, 36,-72, 36,-19, 28,8, 3,35, -24,9, -36,-23]
  ctx.save()
  ctx.transform(1, 0, x * .14, 1, 0, 0)
  ctx.translate(-7, 2)
  path(face, cyan, 1.5, cyan + '28')
  ctx.translate(7, -2)
  const glass = ctx.createLinearGradient(-36, 0, 36, 0)
  glass.addColorStop(0, cyan + '85')
  glass.addColorStop(.52, cyan + '18')
  glass.addColorStop(1, green + '68')
  path(face, cyan, 2.4, glass)
  ctx.clip()
  path([0,-101, 0,35], cyan + '88')
  path([-36,-85, 0,-101, 0,35, -36,-23], cyan + '55', 1, base + '44')
  const scan = -102 + 140 * (sweep ? elapsed : .5 + .5 * Math.sin(time * 2.6))
  path([-38,scan - 6, 38,scan + 6], cyan + '55', sweep ? 21 : 8)
  path([-38,scan - 6, 38,scan + 6], sweep ? '#ffffff' : cyan, sweep ? 4 : 1.6)
  path([-14,-52, -4,-41, 15,-63], base, 9)
  path([-14,-52, -4,-41, 15,-63], green, 5)
  ctx.restore()

  // One packet crosses every two seconds. Both the claw and the shell use
  // the same rail position so they stay in contact throughout the lift.
  const decoy = !reduced && !sweep && !restoring && !clearing
  const grab = decoy ? ease((cycle - 3.48) / .52) * ease((6.06 - cycle) / .54) : 0
  const lift = grab * ease((cycle - 4) / .42) * ease((5.5 - cycle) / .36)
  const inspect = lift > .95
  for (let i = 0; i < 4; i++) {
    const u = (288 + belt * 52 - i * 104) % 416
    const px = (u < 0 ? u + 416 : u) - 208
    const py = slope * px - (i === 2 ? lift * 37 : 0)
    const local = px < 0
    const color = local ? gold : cyan
    ctx.save()
    ctx.globalAlpha = ease((183 - Math.abs(px)) / 26) * (1 - clearing)
    ctx.translate(px, py)
    ctx.rotate(Math.atan(slope))
    ctx.scale(Math.max(.05, ease(Math.abs(px) / 22)), 1)
    ctx.beginPath()
    ctx.roundRect(-37, -12, 74, 24, 12)
    ctx.fillStyle = local ? dark ? '#39281b' : '#fff3d9' : dark ? '#063446' : '#d8faff'
    ctx.fill()
    ctx.strokeStyle = color
    ctx.lineWidth = 1.7
    ctx.stroke()
    if (local) core(-25, 0)
    else ring(-25, 0, 5, color, 1.7)
    label(local ? raw[i]! : masked[(i + 2) % 4]!, 7, 1, color)
    if (i === 2 && inspect) {
      const shine = -30 + (cycle - 4.35) * 15
      glow(shine, -3, 13, '#ffffffbb')
      path([shine - 3,-3, shine + 3,-3], '#ffffff', 1.5)
      path([shine,-7, shine,1], '#ffffff', 1.5)
    }
    ctx.restore()
  }

  const drop = (belt + 80 / 52) % 2
  const flash = restoring || clearing ? 0 : ease((drop - .38) * 10) * ease((.9 - drop) * 2.5)
  path([-48,55, -35,43, 48,43, 36,55], green, 1.4, edge)
  path([-35,52, -30,47, 34,47, 29,52], green, 1, '#061727')
  path([36,55, 48,43, 48,72, 36,84], green, 1.4, edge)
  path([-48,55, 36,55, 36,84, -48,84], green, 1.6, base)
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const u = -6 + side * (21 + j * 6)
      path([u,63, u,76], metal, 2)
    }
    const shutter = side * 38 * (1 - clearing)
    path([side * 38,54, shutter,54, shutter + 10,44, side * 38 + 10,44], metal, 1, edge)
  }
  if (flash) {
    ctx.save()
    ctx.globalAlpha = flash
    glow(-6, 68, 44, '#19ffabcc')
    ctx.restore()
  }
  path([-11,68, -11,62, -8,59, -4,59, -1,62, -1,68], green, 2.5)
  path([-14,66, 2,66, 2,78, -14,78], green, 1, green)
  path([-6,70, -6,74], base, 2.5)
  label('LOCAL VAULT', -5, 97, green, 12)
  if (restoring) {
    for (let i = 0; i < 3; i++) {
      const p = ease((elapsed - i * .24) / 1.26)
      if (p > 0 && p < 1) core(-150 * p * p, 49 - 66 * p - 32 * Math.sin(Math.PI * p))
    }
  } else if (!clearing && drop < .49) {
    core(0, 49 * (drop / .49) ** 2)
  }

  // Faceted hood and recessed visor. The shoulder drives a hinged forearm.
  const strike = restoring || clearing ? 0 :
    ease((impact + (sweep ? .13 : .55)) / (sweep ? .13 : .55)) * ease((.43 - impact) / .32)
  const recoil = strike * ease(impact * 8)
  const shoulder = 156 + x * 18 + recoil * 8
  const high = -66 + y * 12 - recoil * 5
  ctx.save()
  ctx.translate(shoulder, high)
  glow(16, -10, 51, coral + '38')
  path([-14,18, -7,4, 0,-1, -8,-10, 3,-35, 22,-46, 39,-35, 50,-7,
    43,3, 55,16, 24,12, 12,18], coral, 1.7, '#1b1526')
  path([-8,-10, 3,-35, 22,-46, 11,-27], coral, 1, '#ae2347')
  path([22,-46, 39,-35, 50,-7, 30,-26, 11,-27], coral, 1, '#68213b')
  path([-5,-9, 11,-27, 30,-26, 36,-12, 21,5, 7,1], coral, 1, '#090f1c')
  path([0,-15, 11,-10, 29,-17, 23,-9, 11,-6, 3,-9], '#ff9290', 1, '#ff3e58')
  path([37,-10, 43,3, 16,14], coral, 2)
  path([-7,4, 12,12, 21,5], coral)
  ctx.restore()

  const target = 80 + (belt - 4) * 52
  const wristX = 112 + (60 - 112) * strike + (target - 112) * grab
  const wristY = -57 + 12 * strike + (target * slope - lift * 37 - 24 + 57) * grab
  const elbow = (shoulder + wristX) / 2 - 12
  const arm = [shoulder, high, elbow, high - 19 - grab * 8, wristX, wristY]
  path(arm, coral, 8)
  path(arm, '#33192e', 4)
  ring(elbow, arm[3]!, 6, coral, 2, base)
  ring(shoulder, high, 7, coral, 2, base)
  ctx.save()
  ctx.translate(wristX, wristY)
  ctx.rotate((1 - grab) * (.67 + strike * .9) + grab * Math.atan(slope))
  const spread = 13 + grab * 26
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    path([0,0, spread,9, spread + 2,21, spread - 4,30, spread - 1,14, 0,6], coral, 1.8, '#812039')
    ctx.restore()
  }
  ring(0, 0, 6, coral, 2, '#231124')
  ring(0, 0, 2, coral, 1, coral)
  ctx.restore()

  if (strike && impact >= 0 && impact < .43) {
    ctx.save()
    ctx.globalAlpha = 1 - impact / .43
    glow(35, -42, 32, '#75ffdda0')
    ring(35, -42, 6 + impact * 96, green, 2.4)
    ring(35, -42, 11 + impact * 112, cyan, 1.4)
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4
      const dx = Math.cos(angle), dy = Math.sin(angle)
      const r = 9 + impact * (60 + i * 6)
      path([35 + dx * r, -42 + dy * r, 35 + dx * (r + 9), -42 + dy * (r + 9)], i % 2 ? green : coral, 2)
    }
    ctx.restore()
  }
  if (inspect || (!restoring && !clearing && impact >= 0 && impact < .86)) {
    const ink = inspect ? cyan : green
    path([-50,-56, -70,-56, -79,-65], ink, 1.4)
    path([-160,-77, -83,-77, -75,-69, -75,-54, -152,-54, -160,-62], ink, 1.5, base)
    label(inspect ? 'MASKED' : 'BLOCKED', -118, -65, ink)
  }
  ctx.restore()
}
