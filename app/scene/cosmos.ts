import * as THREE from 'three'
import { PASS_RATE } from './rates'
import { createMerger, mergerVert } from './merger'
import { fullscreenVert } from './shaders'
import {
  SPIRAL, WIND, debrisFrag, debrisVert, deepVert, discsFrag, discsVert, diskFrag, diskVert, orbitFrag, orbitVert, overFrag, planetFrag, planetVert, ringFrag, ringVert,
  spriteFrag, starsVert, sunFrag, webVert,
} from './cosmosShaders'

// One continuous zoom. Every level is built around the same point in space, at its own size,
// so nothing is swapped out: the camera simply gets closer and each level opens inside the last.

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

// Size of each level, measured in cosmic webs. Not to scale: the real steps are far bigger.
const SIZE = { cluster: 0.04, group: 0.0028, galaxy: 0.00084, system: 1.7e-7 }
/** Horizon of the black hole, in solar systems. */
export const HORIZON = 0.02

// scroll position -> how far the camera is from the target, in cosmic webs
const ZOOM: [number, number][] = [
  [0, 1.5], [0.09, 1.12],
  [0.18, SIZE.cluster * 2.9], [0.255, SIZE.cluster * 2.1],
  [0.325, SIZE.group * 2.9], [0.415, SIZE.group * 2.3],
  [0.47, SIZE.galaxy * 2.5], [0.575, SIZE.galaxy * 1.9],
  [0.64, SIZE.system * 3.1], [0.74, SIZE.system * 2.5],
]

/** Smooth curve through the points that never overshoots (monotone cubic, in log distance). */
function curve(points: [number, number][]) {
  const x = points.map(p => p[0]), y = points.map(p => Math.log(p[1])), n = x.length
  const slope = x.slice(1).map((v, i) => (y[i + 1]! - y[i]!) / (v - x[i]!))
  const m = y.map((_, i) => {
    if (i === 0) return slope[0]!
    if (i === n - 1) return slope[n - 2]!
    const a = slope[i - 1]!, b = slope[i]!
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (v: number) => {
    if (v <= x[0]!) return Math.exp(y[0]!)
    if (v >= x[n - 1]!) return Math.exp(y[n - 1]!)
    let i = 0
    while (v > x[i + 1]!) i++
    const h = x[i + 1]! - x[i]!, t = (v - x[i]!) / h, t2 = t * t, t3 = t2 * t
    return Math.exp((2 * t3 - 3 * t2 + 1) * y[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (3 * t2 - 2 * t3) * y[i + 1]! + (t3 - t2) * h * m[i + 1]!)
  }
}
const zoomAt = curve(ZOOM)
const fallAt = curve([[0.74, 2.5 / HORIZON], [0.79, 62], [0.84, 26], [0.885, 12.5], [0.925, 6], [0.945, 2.7], [0.96, 1.4], [0.972, 1.07], [0.982, 1.02], [1, 1.015]])

/** The black hole does not exist until the sun has gone in and the blast has come out. 0 = nothing there, 1 = full size. */
export const holeMass = (p: number) => smooth(0.788, 0.808, p)

/** Distance to the black hole, in horizon radii. */
export const holeDistance = (p: number) => (p < 0.74 ? zoomAt(p) / SIZE.system / HORIZON : fallAt(p))

/** Half the angle the black hole's shadow covers from this far away. Past 90 degrees it starts to close behind you. */
export function shadowAngle(r: number) {
  const s = Math.asin(Math.min(1, (2.598 * Math.sqrt(Math.max(0, 1 - 1 / r))) / r))
  return r > 1.5 ? s : Math.PI - s
}
export const FALL_FROM = 0.925
/** How much wider than flat glass the fishbowl sees. The shader uses the same number. */
export const BOWL = 2.7
/**
 * The last of the fall is steered by how big the hole looks, not by distance. The fishbowl shows more of the
 * scene, which on its own looks like being pushed back out, so we fall in exactly fast enough to beat it.
 */
export function fallDistance(p: number, bowl: number) {
  if (p <= FALL_FROM) return holeDistance(p)
  const start = Math.tan(shadowAngle(holeDistance(FALL_FROM)))
  // always growing, and settling just wide enough to leave a big round window of sky behind us
  const size = start + (0.86 - start) * (1 - Math.exp(-57 * (p - FALL_FROM)))
  const angle = lerp(Math.atan(size), size * BOWL, bowl)
  let near = 1.0001, far = 12
  for (let i = 0; i < 40; i++) { const r = (near + far) / 2; if (shadowAngle(r) > angle) near = r; else far = r }
  return (near + far) / 2
}

export interface Frame {
  p: number
  lit: number // 0 to 1 after the search starts
  time: number
  dt: number
  tan: number
  aspect: number
  height: number // pixels actually drawn
  ratio: number
  toTarget: THREE.Vector3 // unit vector from the camera to the thing we are falling towards
  merged: number // 0 = two galaxies on their way to each other, 1 = one calm galaxy
  filters: readonly number[]
}
export interface Label { x: number, y: number, show: number, below: boolean }

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2)

/** The cosmic web, grown the way it really forms: matter drifts along a random pull until it piles up in threads. */
function growWeb(side: number, waves: number) {
  const L = 4.4, count = side ** 3, W: number[][] = []
  while (W.length < waves) {
    const k = [0, 0, 0].map(() => Math.round((Math.random() * 2 - 1) * 11))
    const n = Math.hypot(...k)
    if (n < 2.2 || n > 11) continue
    const amp = n ** -1.1 * (0.6 + Math.random() * 0.8), K = (Math.PI * 2) / L
    // direction, wave number, how far it moves things, phase
    W.push([k[0]! / n, k[1]! / n, k[2]! / n, n * K, amp / (n * K), Math.random() * Math.PI * 2])
  }
  // scale the drift so that threads have formed but not yet smeared out
  let variance = 0
  for (const w of W) variance += (w[4]! * w[3]!) ** 2 / 2
  const gain = 1.3 / Math.sqrt(variance)
  const FILL = 3, total = count * (1 + FILL) // the worked-out points, plus cheap ones blended between neighbours
  const pos = new Float32Array(total * 3), den = new Float32Array(total)
  let best = -1e9, bx = 0, by = 0, bz = 0
  for (let i = 0; i < count; i++) {
    const qx = (((i % side) + Math.random()) / side - 0.5) * L
    const qy = (((Math.floor(i / side) % side) + Math.random()) / side - 0.5) * L
    const qz = ((Math.floor(i / side / side) + Math.random()) / side - 0.5) * L
    let dx = 0, dy = 0, dz = 0, pile = 0
    for (const w of W) {
      const a = (w[0]! * qx + w[1]! * qy + w[2]! * qz) * w[3]! + w[5]!, move = w[4]! * gain, s = Math.sin(a) * move
      dx += w[0]! * s
      dy += w[1]! * s
      dz += w[2]! * s
      pile -= Math.cos(a) * move * w[3]!
    }
    pos[i * 3] = qx + dx; pos[i * 3 + 1] = qy + dy; pos[i * 3 + 2] = qz + dz
    den[i] = Math.min(1, Math.max(0, (pile + 0.6) / 4.2))
    if (pile > best) { best = pile; bx = qx + dx; by = qy + dy; bz = qz + dz }
  }
  // Neighbours stay on one stretched sheet of matter, so blending between them fills in the threads without blurring them.
  const step = [1, side, side * side]
  let n = count
  for (let i = 0; i < count; i++) {
    const cell = [i % side, Math.floor(i / side) % side, Math.floor(i / side / side)]
    for (let f = 0; f < FILL; f++, n++) {
      const t = step.map((s, a) => (cell[a]! < side - 1 ? Math.random() : 0))
      for (let c = 0; c < 3; c++) {
        const from = pos[i * 3 + c]!
        pos[n * 3 + c] = from + t.reduce((sum, w, a) => (w ? sum + w * (pos[(i + step[a]!) * 3 + c]! - from) : sum), 0)
      }
      den[n] = den[i]!
    }
  }
  // put the densest knot in the middle: that is where we are going
  const wrap = (v: number) => v - Math.round(v / L) * L
  for (let i = 0; i < total; i++) {
    pos[i * 3] = wrap(pos[i * 3]! - bx); pos[i * 3 + 1] = wrap(pos[i * 3 + 1]! - by); pos[i * 3 + 2] = wrap(pos[i * 3 + 2]! - bz)
  }
  return { pos, den }
}

export function createCosmos(scene: THREE.Scene, phone: boolean, onTexture: (t: THREE.Texture) => void) {
  const junk: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => { junk.push(x); return x }
  const common = { uPx: { value: 1 }, uRatio: { value: 1 }, uTime: { value: 0 } }
  const glow = { transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false } as const
  const cover = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } as const
  const geometry = (attrs: Record<string, [Float32Array | number[], number]>) => {
    const g = keep(new THREE.BufferGeometry())
    for (const [name, [data, size]] of Object.entries(attrs)) g.setAttribute(name, new THREE.BufferAttribute(data instanceof Float32Array ? data : new Float32Array(data), size))
    return g
  }
  const add = <T extends THREE.Object3D>(parent: THREE.Object3D, o: T, order = 0) => {
    o.frustumCulled = false
    o.renderOrder = order
    parent.add(o)
    return o
  }
  const level = (x: number, y: number, z: number) => {
    const g = new THREE.Group()
    g.userData.tilt = new THREE.Euler(x, y, z)
    scene.add(g)
    return g
  }

  // ---- far background
  const DEEP = phone ? 1100 : 2600
  const deepPos = new Float32Array(DEEP * 3), deepLook = new Float32Array(DEEP * 2)
  for (let i = 0; i < DEEP; i++) {
    const v = new THREE.Vector3(gauss(), gauss(), gauss()).setLength(400)
    deepPos.set([v.x, v.y, v.z], i * 3)
    deepLook.set([Math.random(), Math.random()], i * 2)
  }
  const deepU = { ...common, uFade: { value: 0 } }
  const deep = add(scene, new THREE.Points(geometry({ position: [deepPos, 3], aLook: [deepLook, 2] }), keep(new THREE.ShaderMaterial({ vertexShader: deepVert, fragmentShader: spriteFrag, uniforms: deepU, ...glow }))))

  // ---- cosmic web
  const { pos, den } = growWeb(phone ? 44 : 66, phone ? 50 : 64)
  const webU = { ...common, uScale: { value: 1 }, uFade: { value: 1 }, uReveal: { value: 0 } }
  const web = level(0.2, 0, 0.1)
  add(web, new THREE.Points(geometry({ position: [pos, 3], aDensity: [den, 1] }), keep(new THREE.ShaderMaterial({ vertexShader: webVert, fragmentShader: spriteFrag, uniforms: webU, ...glow }))))

  // ---- painted galaxies, used for the cluster, the group's small members and galaxy cores
  type Kind = 'elliptical' | 'spiral' | 'barred' | 'lenticular' | 'ring' | 'irregular' | 'edgeOn' | 'merging'
  const KINDS: Kind[] = ['elliptical', 'spiral', 'barred', 'lenticular', 'ring', 'irregular', 'edgeOn', 'merging'] // the shader counts in this order
  type Disc = { at: [number, number, number], size: number, tilt: number, angle: number, kind: Kind, tint: [number, number, number], seed: number, wind: number, arms: number, bulge: number }
  const any = (a: number, b: number) => a + Math.random() * (b - a)
  /** A new galaxy of one kind. Everything not given is rolled fresh, within what that kind really looks like. */
  function grow(kind: Kind, at: [number, number, number], size: number, fixed: Partial<Disc> = {}): Disc {
    const flat = kind === 'spiral' || kind === 'barred' || kind === 'lenticular' || kind === 'ring'
    const bulge = Math.random(), age = Math.random()
    // big bulge, tight arms, older and yellower. Small bulge, open arms, younger and bluer.
    const wind = (kind === 'merging' ? any(0.7, 1.2) : lerp(1.1, 4.2, bulge) * any(0.85, 1.15)) * (Math.random() < 0.5 ? -1 : 1)
    const arms = kind === 'barred' ? 2 : [2, 2, 2, 3, 4, 5][Math.floor(Math.random() * 6)]!
    const blue = [any(0.38, 0.6), any(0.6, 0.74), 1], gold = [1, any(0.72, 0.84), any(0.44, 0.64)]
    const mix = kind === 'elliptical' || kind === 'lenticular' ? 1 : kind === 'irregular' || kind === 'ring' ? 0.15 * age : 0.65 * bulge * age
    const tint = blue.map((v, i) => lerp(v, gold[i]!, mix)) as [number, number, number]
    return { at, size, kind, tint, seed: any(0, 90), wind, arms, bulge, angle: any(0, 6.283), tilt: flat ? any(0.28, 1) : kind === 'elliptical' ? any(0.42, 1) : kind === 'edgeOn' ? 1 : any(0.6, 1), ...fixed }
  }
  function discs(list: Disc[]) {
    const plane = keep(new THREE.PlaneGeometry(2, 2)), g = keep(new THREE.InstancedBufferGeometry())
    g.index = plane.index
    g.setAttribute('position', plane.attributes.position!)
    g.instanceCount = list.length
    const put = (name: string, n: number, f: (d: Disc) => number[]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(f)), n))
    put('iPos', 3, d => d.at)
    put('iTint', 3, d => d.tint)
    put('iShape', 4, d => [d.size, d.tilt, d.angle, KINDS.indexOf(d.kind)])
    put('iForm', 4, d => [d.seed, d.wind, d.arms, d.bulge])
    const uniforms = { uScale: { value: 1 }, uFade: { value: 1 } }
    return { mesh: new THREE.Mesh(g, keep(new THREE.ShaderMaterial({ vertexShader: discsVert, fragmentShader: discsFrag, uniforms, ...glow }))), uniforms }
  }

  // ---- galaxy cluster
  // As in real clusters: old smooth galaxies crowd the middle, spirals and oddities live further out.
  const inner: [Kind, number][] = [['elliptical', 8], ['lenticular', 5], ['edgeOn', 2], ['spiral', 2], ['barred', 2], ['merging', 1]]
  const outer: [Kind, number][] = [['elliptical', 4], ['lenticular', 2], ['edgeOn', 3], ['spiral', 5], ['barred', 4], ['ring', 1], ['irregular', 3], ['merging', 1]]
  // dealt like cards rather than rolled, so every kind really turns up
  const deal = (mix: [Kind, number][]) => {
    let hand: Kind[] = []
    return () => {
      if (!hand.length) hand = mix.flatMap(([k, n]) => Array<Kind>(n).fill(k)).sort(() => Math.random() - 0.5)
      return hand.pop()!
    }
  }
  const dealInner = deal(inner), dealOuter = deal(outer)
  const members: Disc[] = []
  while (members.length < (phone ? 170 : 340)) {
    const r = 0.12 + 1.2 * Math.random() ** 1.25, v = new THREE.Vector3(gauss(), gauss() * 0.8, gauss()).setLength(r)
    const kind = r < 0.42 ? dealInner() : dealOuter(), big = Math.random() ** 4
    const scale = { elliptical: 1, lenticular: 0.95, spiral: 1.3, barred: 1.3, edgeOn: 1.25, ring: 0.95, irregular: 0.7, merging: 1.4 }[kind]
    members.push(grow(kind, [v.x, v.y, v.z], (0.024 + 0.085 * big) * scale))
  }
  const haze = grow('elliptical', [0, 0, 0], 1.5, { tilt: 0.8, angle: 0.4, bulge: 1, tint: [0.05, 0.034, 0.1] })
  const cluster = level(0.1, 0.3, 0)
  const clusterDiscs = discs([haze, ...members])
  add(cluster, clusterDiscs.mesh)

  // ---- a galaxy made of stars
  const STARS = phone ? 42000 : 105000
  const starPos = new Float32Array(STARS * 3), seed = new Float32Array(STARS), tint = new Float32Array(STARS), pass = new Float32Array(STARS)
  for (let i = 0; i < STARS; i++) {
    const kind = Math.random()
    if (kind < 0.16) {
      const r = 0.012 + 0.15 * Math.random() ** 2.2, v = new THREE.Vector3(gauss(), gauss() * 0.7, gauss()).setLength(r)
      starPos.set([v.x, v.y, v.z], i * 3)
      tint[i] = Math.random() * 0.25
    }
    else {
      const r = Math.min(1.12, 0.05 - Math.log(1 - Math.random()) * 0.27)
      const inArm = kind < 0.74
      const a = inArm ? WIND * Math.log(r / 0.12) + (Math.random() < 0.5 ? 0 : Math.PI) + gauss() * 0.3 : Math.random() * Math.PI * 2
      starPos.set([Math.cos(a) * r + gauss() * 0.008, gauss() * 0.011 * (1 + Math.exp(-r * 8) * 3), Math.sin(a) * r + gauss() * 0.008], i * 3)
      tint[i] = inArm ? (Math.random() < 0.05 ? 1.5 : Math.min(0.98, 0.35 + Math.random() * 0.65)) : Math.random() * 0.6
    }
    seed[i] = Math.random()
    pass[i] = PASS_RATE.reduce((bits, rate, b) => bits + (Math.random() < rate ? 2 ** b : 0), 0)
  }
  const starGeo = geometry({ position: [starPos, 3], aSeed: [seed, 1], aTint: [tint, 1], aPass: [pass, 1] })
  const diskGeo = keep(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2))
  // our star sits part of the way out along an arm
  const homeR = 0.4, homeA = WIND * Math.log(homeR / 0.12)
  const home = new THREE.Vector3(Math.cos(homeA) * homeR, 0, Math.sin(homeA) * homeR)

  function galaxy() {
    const holder = new THREE.Group()
    const u = { ...common, uScale: { value: 1 }, uFade: { value: 1 }, uGlow: { value: 1 }, uOn: { value: new THREE.Vector3() }, uFiltered: { value: 0 } }
    const diskMesh = add(holder, new THREE.Mesh(diskGeo, keep(new THREE.ShaderMaterial({ vertexShader: diskVert, fragmentShader: diskFrag, uniforms: u, side: THREE.DoubleSide, ...cover }))), 1)
    const core = discs([grow('elliptical', [0, 0, 0], 0.36, { tilt: 0.85, angle: 0, bulge: 1, tint: [0.42, 0.27, 0.13] })])
    add(holder, core.mesh, 2)
    return { holder, u, core, diskMesh }
  }

  const mainLevel = level(0.95, 0.35, 0.28)
  const main = galaxy()
  main.holder.position.copy(home).multiplyScalar(-1)
  mainLevel.add(main.holder)
  const mainStars = add(main.holder, new THREE.Points(starGeo, keep(new THREE.ShaderMaterial({ vertexShader: starsVert, fragmentShader: spriteFrag, uniforms: main.u, ...glow }))), 3)

  // ---- the merger: a second galaxy falls into the one we are heading for
  const other = galaxy()
  const otherTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0.4, -0.5)), turnY = new THREE.Quaternion(), upward = new THREE.Vector3(0, 1, 0)
  other.holder.scale.setScalar(0.8)
  main.holder.add(other.holder)
  const PAIR = phone ? 16384 : 49152
  const look = new Float32Array(PAIR * 3)
  for (let i = 0; i < PAIR; i++) look.set([seed[i]!, tint[i]!, Math.random() < 0.13 ? 1 : 0], i * 3)
  const pairU = { ...common, uScale: { value: 1 }, uFade: { value: 0 }, uMoment: { value: 0 }, uHot: { value: 0 }, uPath: { value: null as THREE.Texture | null }, uRows: { value: 1 } }
  const pair = add(main.holder, new THREE.Points(geometry({ position: [new Float32Array(PAIR * 3), 3], aLook: [look, 3] }), keep(new THREE.ShaderMaterial({ vertexShader: mergerVert, fragmentShader: spriteFrag, uniforms: pairU, ...glow }))), 3)
  const merger = createMerger(starPos, PAIR, otherTilt, (path) => { pairU.uPath.value = keep(path); onTexture(path) })
  pairU.uRows.value = merger.rows

  // ---- galaxy group: a few small neighbours looking on
  const group = level(0, 0, 0)
  const small = discs([
    grow('elliptical', [0.62, 0.45, -0.3], 0.085, { tilt: 0.75 }),
    grow('barred', [0.52, -0.55, 0.1], 0.15, { tilt: 0.62, wind: 1.5, bulge: 0.3, tint: [0.5, 0.7, 1] }),
    grow('irregular', [-0.42, -0.5, -0.4], 0.085),
    grow('edgeOn', [0.95, -0.05, -0.5], 0.12, { angle: 1.1, bulge: 0.4 }),
    grow('ring', [0.2, 0.8, -0.2], 0.07, { tilt: 0.7 }),
  ])
  add(group, small.mesh)

  // ---- solar system
  const target = keep(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }))
  const quad = keep(new THREE.PlaneGeometry(2, 2))
  const sunU = { uTan: { value: 0.5 }, uAspect: { value: 1 }, uTime: common.uTime, uFade: { value: 1 }, uRadius: { value: 0.15 }, uHeat: { value: 0 }, uBurst: { value: 0 }, uHole: { value: 0 }, uDark: { value: 0 }, uCenter: { value: new THREE.Vector3() } }
  const sunScene = new THREE.Scene()
  add(sunScene, new THREE.Mesh(quad, keep(new THREE.ShaderMaterial({ vertexShader: fullscreenVert, fragmentShader: sunFrag, uniforms: sunU, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false }))))
  const over = add(scene, new THREE.Mesh(quad, keep(new THREE.ShaderMaterial({ vertexShader: fullscreenVert, fragmentShader: overFrag, uniforms: { uTex: { value: target.texture } }, ...cover }))), 5)

  const system = level(0, 0, 0)
  const ball = keep(new THREE.SphereGeometry(1, 48, 32)), ringGeo = keep(new THREE.RingGeometry(1.4, 2.35, 96, 1))
  const sunAt = { value: new THREE.Vector3() }, planetFade = { value: 1 }, sunlight = { value: 1 }, shadow = { value: 0 }, systemScale = { value: 1 }
  const TURNS = 160
  const circle: number[] = [], angles: number[] = []
  for (let i = 0; i < TURNS; i++) for (const k of [i, i + 1]) {
    const a = (k / TURNS) * Math.PI * 2
    circle.push(Math.cos(a), 0, Math.sin(a))
    angles.push(k === TURNS ? Math.PI * 2 - 0.0001 : a)
  }
  const circleGeo = geometry({ position: [circle, 3], aAngle: [angles, 1] })
  // Our own planets, in their real order. Sizes and distances are squeezed so they all fit.
  // Closest first, the same order as the labels on the page.
  const planets = [
    { name: 'Mercury', orbit: 0.25, size: 0.016, start: 2.5, a: [0.17, 0.15, 0.135], b: [0.46, 0.41, 0.37], air: [0.1, 0.09, 0.08], bands: 0, rough: 1, kind: 0 },
    { name: 'Venus', orbit: 0.345, size: 0.027, start: 0.95, a: [0.62, 0.44, 0.2], b: [0.92, 0.78, 0.5], air: [0.8, 0.62, 0.3], bands: 0.55, rough: 0.55, kind: 0 },
    { name: 'Earth', orbit: 0.45, size: 0.031, start: 5.6, a: [0.02, 0.07, 0.2], b: [0.16, 0.24, 0.1], air: [0.3, 0.55, 1], bands: 0, rough: 1, kind: 1 },
    { name: 'Mars', orbit: 0.56, size: 0.022, start: 0.18, a: [0.36, 0.1, 0.035], b: [0.74, 0.32, 0.15], air: [0.6, 0.3, 0.2], bands: 0, rough: 1, kind: 2 },
    { name: 'Jupiter', orbit: 0.73, size: 0.066, start: 3.9, a: [0.42, 0.25, 0.14], b: [0.86, 0.7, 0.5], air: [0.5, 0.4, 0.3], bands: 1, rough: 1, kind: 3 },
    { name: 'Saturn', orbit: 0.93, size: 0.05, start: phone ? 3.4 : 2.35, a: [0.5, 0.4, 0.24], b: [0.8, 0.7, 0.48], air: [0.4, 0.36, 0.28], bands: 0.9, rough: 0.7, kind: 0 },
    { name: 'Uranus', orbit: 1.06, size: 0.036, start: 4.75, a: [0.32, 0.6, 0.64], b: [0.5, 0.78, 0.8], air: [0.4, 0.75, 0.8], bands: 0.9, rough: 0.25, kind: 0 },
    { name: 'Neptune', orbit: 1.18, size: 0.035, start: phone ? 5.5 : 2.95, a: [0.04, 0.13, 0.5], b: [0.16, 0.36, 0.85], air: [0.2, 0.4, 1], bands: 0.85, rough: 0.7, kind: 0 },
  ].map((d, i) => {
    const uHeat = { value: 0 }, uBreak = { value: 0 }
    const holder = new THREE.Group()
    const u = {
      uSun: sunAt, uColorA: { value: new THREE.Vector3(...d.a) }, uColorB: { value: new THREE.Vector3(...d.b) }, uAir: { value: new THREE.Vector3(...d.air) },
      uBands: { value: d.bands }, uRough: { value: d.rough }, uKind: { value: d.kind }, uSeed: { value: i * 2.7 + 1 }, uFade: planetFade, uTime: common.uTime,
      uSunlight: sunlight, uShadow: shadow, uHeat, uBreak,
    }
    const body = add(holder, new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ vertexShader: planetVert, fragmentShader: planetFrag, uniforms: u, ...cover }))), 6)
    let ring: THREE.Mesh | null = null
    if (d.name === 'Saturn') {
      ring = add(holder, new THREE.Mesh(ringGeo, keep(new THREE.ShaderMaterial({ vertexShader: ringVert, fragmentShader: ringFrag, uniforms: { uFade: planetFade, uSunlight: sunlight, uSun: sunAt, uShadow: shadow, uBreak }, side: THREE.DoubleSide, ...cover }))), 6)
      ring.rotation.set(phone ? 0.85 : 1.25, 0.3, 0) // tilted so the rings never sit edge on to us
    }
    system.add(holder)
    const ou = { uAngle: { value: 0 }, uFade: { value: 1 } }
    const path = add(system, new THREE.LineSegments(circleGeo, keep(new THREE.ShaderMaterial({ vertexShader: orbitVert, fragmentShader: orbitFrag, uniforms: ou, ...glow }))), 4)
    const BITS = phone ? 2000 : 6000, bits = new Float32Array(BITS * 4)
    for (let k = 0; k < BITS; k++) bits.set([Math.random() ** 1.4 * 0.6 - 0.09, gauss(), gauss() * 1.6, gauss()], k * 4)
    const du = { ...common, uSun: sunAt, uShadow: shadow, uFade: planetFade, uScale: systemScale, uFall: { value: 0 }, uOrbit: { value: d.orbit }, uAngle: { value: 0 }, uSize: { value: d.size } }
    const debris = add(system, new THREE.Points(geometry({ position: [new Float32Array(BITS * 3), 3], aBit: [bits, 4] }), keep(new THREE.ShaderMaterial({ vertexShader: debrisVert, fragmentShader: debrisFrag, uniforms: du, ...glow }))), 7)
    return { ...d, uHeat, uBreak, du, debris, holder, body, ring, path, ou, label: { x: 0, y: 0, show: 0, below: false } as Label }
  })

  const swing = new THREE.Quaternion(), lean = new THREE.Quaternion(), ahead = new THREE.Vector3(0, 0, -1), at = new THREE.Vector3(), euler = new THREE.Euler()
  let drawSun = false
  const failing: Label = { x: 0, y: 0, show: 0, below: false }, healthy: Label = { x: 0, y: 0, show: 0, below: true }
  function tag(l: Label, v: THREE.Vector3, lift: number, show: number, f: Frame) {
    l.x = 0.5 + v.x / -v.z / (f.tan * f.aspect) / 2
    l.y = Math.max(phone ? 0.135 : 0.1, 0.5 - (v.y + lift) / -v.z / f.tan / 2) // stay clear of the header
    l.show = show
  }

  function pose(g: THREE.Group, scale: number, f: Frame, turn: number) {
    const t = g.userData.tilt as THREE.Euler
    g.position.copy(f.toTarget)
    g.quaternion.copy(swing).multiply(lean.setFromEuler(euler.set(t.x, t.y + turn, t.z)))
    g.scale.setScalar(scale)
  }

  return {
    labels: [...planets.map(p => p.label), failing, healthy],

    setSize(w: number, h: number) { target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))) },

    update(f: Frame) {
      common.uPx.value = f.height / (2 * f.tan)
      common.uRatio.value = f.ratio
      common.uTime.value = f.time
      swing.setFromUnitVectors(ahead, f.toTarget)
      const R = zoomAt(f.p) * lerp(1.5, 1, f.lit), breathe = Math.sin(f.time * 0.05) * 0.06

      deepU.uFade.value = smooth(0.12, 0.2, f.p) * (1 - smooth(0.56, 0.6, f.p))
      deep.visible = deepU.uFade.value > 0
      deep.rotation.y = f.p * 0.5

      // web
      webU.uFade.value = smooth(0.05, 0.3, R)
      web.visible = webU.uFade.value > 0
      if (web.visible) {
        webU.uScale.value = 1 / R
        webU.uReveal.value = lerp(0.46, 1.1, f.lit)
        pose(web, 1 / R, f, f.p * 2.4 + f.time * 0.008)
      }

      // cluster
      const dc = R / SIZE.cluster
      const cf = (1 - smooth(9, 22, dc)) * smooth(0.6, 2.1, dc) // gone before the next words need the space
      cluster.visible = cf > 0
      if (cluster.visible) {
        clusterDiscs.uniforms.uScale.value = 1 / dc
        clusterDiscs.uniforms.uFade.value = cf * 0.6
        pose(cluster, 1 / dc, f, (f.p - 0.2) * 3 + breathe)
      }

      // group
      const dg = R / SIZE.group
      const gf = (1 - smooth(10, 26, dg)) * smooth(0.16, 0.42, dg)
      group.visible = gf > 0
      if (group.visible) {
        small.uniforms.uScale.value = 1 / dg
        small.uniforms.uFade.value = gf
        pose(group, 1 / dg, f, (f.p - 0.37) * 1.6 + breathe * 0.5)
      }

      // the galaxy we go into
      const dm = R / SIZE.galaxy
      const mf = (1 - smooth(35, 88, dm)) * smooth(0.0008, 0.006, dm)
      mainLevel.visible = mf > 0
      if (!mainLevel.visible) failing.show = healthy.show = 0
      if (mainLevel.visible) {
        const s = 1 / dm
        pose(mainLevel, s, f, (f.p - 0.5) * 1.3 + breathe * 0.4)
        // Two whole galaxies come in. As they touch, the painted glow gives way to stars that really move,
        // and it returns once everything has calmed down into one.
        const m = pairU.uPath.value ? Math.max(f.merged, smooth(0.405, 0.43, f.p)) : 1, // always finished by the time we fly in, even on a jump
          whole = 1 - smooth(0.13, 0.3, m), calm = smooth(0.8, 1, m)
        const near = mf * (0.1 + 0.9 * smooth(0.02, 0.4, dm))
        main.u.uScale.value = main.core.uniforms.uScale.value = pairU.uScale.value = s
        other.core.uniforms.uScale.value = s * 0.8
        main.u.uFade.value = near * smooth(0.88, 1, m)
        mainStars.visible = main.u.uFade.value > 0
        main.u.uGlow.value = near * Math.max(whole, calm)
        pairU.uFade.value = near * (1 - smooth(0.93, 1, m))
        pairU.uMoment.value = m
        pairU.uHot.value = smooth(0.2, 0.45, m) * (1 - smooth(0.7, 0.95, m))
        pair.visible = pairU.uFade.value > 0
        const turned = merger.pose(m, false, at)
        main.diskMesh.position.copy(at)
        main.core.mesh.position.copy(at)
        main.diskMesh.rotation.y = m < 0.5 ? turned : 0
        other.holder.visible = m < 0.82
        merger.pose(m, true, other.holder.position)
        other.holder.quaternion.copy(otherTilt).multiply(turnY.setFromAxisAngle(upward, turned))
        other.u.uGlow.value = near * whole
        other.diskMesh.visible = whole > 0
        other.core.uniforms.uFade.value = near * 0.8 * (1 - smooth(0.6, 0.8, m))
        const show = smooth(0.306, 0.32, f.p) * (1 - smooth(0.4, 0.418, f.p))
        mainLevel.updateMatrixWorld()
        const lift = s * 0.8
        other.holder.getWorldPosition(at)
        tag(failing, at, lift, show * (1 - smooth(0.5, 0.6, m)), f)
        main.core.mesh.getWorldPosition(at)
        tag(healthy, at, -s * 0.95, show * Math.max(1 - smooth(0.5, 0.6, m), smooth(0.93, 1, m)), f)
        main.u.uOn.value.set(f.filters[0]!, f.filters[1]!, f.filters[2]!)
        // squared, because the eye sees the last bit of light going as a much bigger drop than the first
        const [a, b, c] = f.filters.map(v => 1 - (1 - v) ** 2) as [number, number, number]
        const strict = 1 - (1 - a * 0.9) * (1 - b * 0.55) * (1 - c * 0.65)
        main.u.uFiltered.value = strict
        main.core.uniforms.uFade.value = mf * (1 - 0.95 * strict) * smooth(0.05, 0.3, dm)
        main.diskMesh.visible = dm > 0.05 && main.u.uGlow.value > 0
      }

      // the last solar system, then the collapse
      const ds = holeDistance(f.p) * HORIZON
      const sf = 1 - smooth(14, 50, ds)
      system.visible = over.visible = drawSun = sf > 0 && f.p < 0.925
      if (!system.visible) for (const p of planets) p.label.show = 0
      else {
        const s = 1 / ds
        system.userData.tilt.x = lerp(0.46, 0.27, smooth(0.74, 0.8, f.p)) // seen from higher up while the labels are showing
        pose(system, s, f, 0)
        const swell = smooth(0.735, 0.757, f.p), shrink = smooth(0.757, 0.773, f.p) ** 1.6
        sunU.uTan.value = f.tan
        sunU.uAspect.value = f.aspect
        sunU.uCenter.value.copy(f.toTarget).multiplyScalar(ds)
        sunU.uRadius.value = 0.15 * (1 + 0.28 * swell) * (1 - shrink)
        sunU.uHeat.value = shrink
        sunU.uBurst.value = smooth(0.771, 0.855, f.p)
        sunU.uHole.value = holeMass(f.p)
        sunU.uFade.value = sf
        sunAt.value.copy(f.toTarget)
        planetFade.value = sf
        sunlight.value = 1 - 0.8 * smooth(0.76, 0.776, f.p) // after that, only the disk lights them
        shadow.value = (2.6 * HORIZON / ds) * holeMass(f.p)
        sunU.uDark.value = shadow.value
        systemScale.value = s
        planets.forEach((p, i) => {
          // The nearest goes first. Each is gone before the camera gets as close in as it is.
          const from = 0.762 + i * 0.002, to = 0.806 + i * 0.008
          const fall = Math.max(0, (f.p - from) / (to - from)), t = Math.min(1, fall), left = 1 - t
          const base = p.start + Math.sin(f.time * 0.12) * 0.07 + (Math.min(f.p, 0.75) - 0.68) * 1.1 / p.orbit
          const orbit = p.orbit * left ** 0.8, a = base + SPIRAL * ((left + 0.04) ** -0.6 - 1.04 ** -0.6)
          const pull = smooth(0.3, 1, t), long = 1 + 3.2 * pull * pull, thin = (1 - 0.45 * pull) / Math.sqrt(long)
          p.holder.position.set(Math.cos(a) * orbit, 0, Math.sin(a) * orbit)
          const along = -a - Math.PI / 2 - 0.5 * pull // long side along the way it is falling, by the shortest turn
          p.holder.rotation.y = (along - Math.PI * Math.round(along / Math.PI)) * smooth(0.05, 0.4, t)
          p.holder.scale.set(p.size * long * (1 - 0.45 * pull), p.size * thin, p.size * thin)
          p.holder.visible = t < 0.985
          p.uHeat.value = smooth(0.25, 0.85, t)
          p.uBreak.value = smooth(0.6, 0.98, t)
          p.du.uFall.value = fall
          p.du.uAngle.value = base
          p.debris.visible = fall > 0.2 && fall < 1.6
          p.path.scale.setScalar(p.orbit)
          p.ou.uAngle.value = a
          p.ou.uFade.value = sf * 0.8 * (1 - smooth(0, 0.18, fall)) // nothing holds the orbit any more
          p.holder.updateWorldMatrix(true, false)
          p.holder.getWorldPosition(at)
          // pass behind the sun properly
          const order = at.length() > 1 ? 4.5 : 6
          p.body.renderOrder = order
          if (p.ring) p.ring.renderOrder = order + 0.1
          p.label.x = 0.5 + at.x / -at.z / (f.tan * f.aspect) / 2
          p.label.below = Math.sin(a) > 0 // on the near side the name goes underneath, clear of the sun
          p.label.y = 0.5 - (at.y / -at.z + (p.size * (p.label.below ? -1.4 : 1.25)) / ds) / f.tan / 2
          p.label.show = smooth(0.63, 0.65, f.p) * (1 - smooth(0.735, 0.75, f.p))
        })
      }
    },

    render(renderer: THREE.WebGLRenderer, camera: THREE.Camera, always = false) {
      if (!drawSun && !always) return
      renderer.setRenderTarget(target)
      renderer.render(sunScene, camera)
    },

    dispose() { merger.stop(); for (const j of junk) j.dispose() },
  }
}
