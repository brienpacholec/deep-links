import * as THREE from 'three'
import { fullscreenVert } from './shaders'
import { binaryFrag, earthFrag, fieldLineFrag, fieldLineVert, overFrag, pulsarFrag, wordsFrag, wordsVert } from './stopShaders'

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Where each scene lives in the scroll. The words for a stop are on screen for most of its range. */
export const RANGE = {
  earth: [0, 0.252],
  binary: [0.238, 0.392],
  words: [0.376, 0.527],
  pulsar: [0.508, 0.664],
} as const

/** Distance of the thing you are flying past: rush in, linger while you read, then pass it. */
const FLYBY: [number, number][] = [[0, 160], [0.3, 13.5], [0.72, 10], [0.9, 3], [1, 0.7]]
function flyby(u: number) {
  for (let i = 1; i < FLYBY.length; i++) {
    const [u1, z1] = FLYBY[i]!
    if (u <= u1) {
      const [u0, z0] = FLYBY[i - 1]!
      return z0 * (z1 / z0) ** ((u - u0) / (u1 - u0))
    }
  }
  return FLYBY.at(-1)![1]
}
const REF = 11 // the distance that placement on screen is worked out for

export interface Frame {
  p: number // progress, 0 to 1
  lit: number // launch, 0 to 1
  time: number
  dt: number
  tan: number
  aspect: number
  wide: boolean
  ratio: number
  still: boolean
}

export function createStops(scene: THREE.Scene, phone: boolean) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })
  const quad = new THREE.PlaneGeometry(2, 2)
  const shared = { uTan: { value: 0.5 }, uAspect: { value: 1 }, uTime: { value: 0 }, uFade: { value: 1 } }
  const full = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
    vertexShader: fullscreenVert, fragmentShader, uniforms: { ...shared, ...uniforms },
    blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
  })
  const v3 = () => ({ value: new THREE.Vector3() })
  const earth = full(earthFrag, { uCenter: v3(), uSun: v3(), uSpin: { value: 0 }, uAir: { value: 17 } })
  const binary = full(binaryFrag, { uA: v3(), uB: v3() })
  const pulsar = full(pulsarFrag, { uCenter: v3(), uAxis: v3() })

  const stopScene = new THREE.Scene()
  const screen = new THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>(quad, earth)
  screen.frustumCulled = false
  stopScene.add(screen)

  // drawn over the star field, so planets and suns hide the stars behind them
  const over = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    vertexShader: fullscreenVert, fragmentShader: overFrag, uniforms: { uTex: { value: target.texture } },
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    depthTest: false, depthWrite: false, toneMapped: false,
  }))
  over.frustumCulled = false
  over.renderOrder = 5
  scene.add(over)

  // --- pulsar field lines: a dipole, r = L sin²θ
  const linePos: number[] = [], lineAlong: number[] = []
  const LOOPS = 12, SEGS = 44
  for (const [k, L] of [1.5, 2.5, 3.9].entries()) {
    for (let i = 0; i < LOOPS; i++) {
      const phi = ((i + k * 0.33) / LOOPS) * Math.PI * 2
      const at = (s: number) => {
        const th = lerp(0.24, Math.PI - 0.24, s), r = L * Math.sin(th) ** 2
        return [r * Math.sin(th) * Math.cos(phi), r * Math.cos(th), r * Math.sin(th) * Math.sin(phi)]
      }
      for (let s = 0; s < SEGS; s++) {
        linePos.push(...at(s / SEGS), ...at((s + 1) / SEGS))
        lineAlong.push(s / SEGS, i + k * 5, (s + 1) / SEGS, i + k * 5)
      }
    }
  }
  const lineGeo = new THREE.BufferGeometry()
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3))
  lineGeo.setAttribute('aAlong', new THREE.Float32BufferAttribute(lineAlong, 2))
  const lines = new THREE.LineSegments(lineGeo, new THREE.ShaderMaterial({
    vertexShader: fieldLineVert, fragmentShader: fieldLineFrag, uniforms: shared,
    transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false,
  }))
  lines.frustumCulled = false
  lines.renderOrder = 6
  scene.add(lines)

  // --- the search, spelled in stars
  const COUNT = phone ? 9000 : 20000
  const home = new Float32Array(COUNT * 3), from = new Float32Array(COUNT * 2), to = new Float32Array(COUNT * 2), seed = new Float32Array(COUNT)
  for (let i = 0; i < COUNT; i++) {
    const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 16
    home.set([Math.cos(a) * r, Math.sin(a) * r * 0.7, (Math.random() - 0.6) * 26], i * 3)
    seed[i] = Math.random()
  }
  const wordGeo = new THREE.BufferGeometry()
  wordGeo.setAttribute('position', new THREE.BufferAttribute(home, 3))
  wordGeo.setAttribute('aFrom', new THREE.BufferAttribute(from, 2))
  wordGeo.setAttribute('aTo', new THREE.BufferAttribute(to, 2))
  wordGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  const wordUniforms = { uGather: { value: 0 }, uMorph: { value: 1 }, uSize: { value: 2 }, uTime: shared.uTime, uFade: { value: 1 }, uOffset: v3() }
  const words = new THREE.Points(wordGeo, new THREE.ShaderMaterial({
    vertexShader: wordsVert, fragmentShader: wordsFrag, uniforms: wordUniforms,
    transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false,
  }))
  words.frustumCulled = false
  words.renderOrder = 7
  scene.add(words)

  let spelled = '', text = '', box = [0, 0]

  /** Turn text into star positions by drawing it on a hidden canvas and picking points inside the letters. */
  function spell(next: string, width: number, height: number) {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    const parts = next.split(/\s+/).flatMap(w => w.match(/.{1,14}/g) ?? [])
    const longest = Math.max(9, ...parts.map(w => w.length))
    const rows: string[] = []
    for (const w of parts) {
      const lastRow = rows.at(-1)
      if (lastRow && lastRow.length + 1 + w.length <= longest) rows[rows.length - 1] = `${lastRow} ${w}`
      else rows.push(w)
    }
    rows.length = Math.min(rows.length, 4)
    const SIZE = 110, font = `640 ${SIZE}px "Archivo Variable", system-ui, sans-serif`
    ctx.font = font
    const w = Math.ceil(Math.max(...rows.map(r => ctx.measureText(r).width))) + 8, h = Math.ceil(rows.length * SIZE * 1.06 + SIZE * 0.4)
    canvas.width = w
    canvas.height = h
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    rows.forEach((r, i) => ctx.fillText(r, w / 2, SIZE * (0.65 + i * 1.06)))
    const px = ctx.getImageData(0, 0, w, h).data
    const inside: number[] = []
    for (let i = 3; i < px.length; i += 4) if (px[i]! > 128) inside.push((i - 3) / 4)
    if (!inside.length) return
    const scale = Math.min(width / w, height / h)
    const m = wordUniforms.uMorph.value
    for (let i = 0; i < COUNT; i++) {
      const k = Math.min(1, Math.max(0, (m - seed[i]! * 0.45) / 0.55)), e = k * k * (3 - 2 * k)
      for (const c of [0, 1]) from[i * 2 + c] = lerp(from[i * 2 + c]!, to[i * 2 + c]!, e)
      const at = inside[Math.floor(Math.random() * inside.length)]!
      to[i * 2] = ((at % w) + Math.random() - w / 2) * scale
      to[i * 2 + 1] = -(Math.floor(at / w) + Math.random() - h / 2) * scale
    }
    if (!spelled) from.set(to)
    wordGeo.attributes.aFrom!.needsUpdate = true
    wordGeo.attributes.aTo!.needsUpdate = true
    wordUniforms.uMorph.value = 0
    spelled = next
    box = [width, height]
  }

  const center = new THREE.Vector3(), axis = new THREE.Vector3(), spinAxis = new THREE.Vector3(0.28, 1, 0.35).normalize()
  const up = new THREE.Vector3(0, 1, 0)

  /** Put something at a spot on the screen, then let distance carry it past the camera. */
  function place(f: Frame, u: number, out: THREE.Vector3) {
    const x = (f.wide ? 0.42 : 0.04) * f.tan * f.aspect * REF, y = (f.wide ? 0 : 0.4) * f.tan * REF
    return out.set(x, y, -flyby(u))
  }

  return {
    setQuery(q: string) { text = q.trim().slice(0, 44) },

    setSize(w: number, h: number) { target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))) },

    update(f: Frame) {
      shared.uTan.value = f.tan
      shared.uAspect.value = f.aspect
      shared.uTime.value = f.time
      const within = (r: readonly [number, number]) => f.p >= r[0] && f.p < r[1]
      const local = (r: readonly [number, number]) => (f.p - r[0]) / (r[1] - r[0])
      over.visible = lines.visible = words.visible = false

      if (within(RANGE.pulsar)) {
        const u = local(RANGE.pulsar)
        place(f, u, center)
        // A real one this fast would strobe. This turns slowly enough to be safe to look at.
        axis.set(Math.sin(0.95), Math.cos(0.95), 0).applyAxisAngle(up, f.time * 1.5 + 0.6)
        axis.applyQuaternion(lines.quaternion.setFromUnitVectors(up, spinAxis))
        pulsar.uniforms.uCenter!.value.copy(center)
        pulsar.uniforms.uAxis!.value.copy(axis)
        shared.uFade.value = smooth(0, 0.14, u) * (1 - smooth(0.93, 1, u))
        lines.position.copy(center)
        lines.quaternion.setFromUnitVectors(up, axis)
        lines.visible = over.visible = true
        screen.material = pulsar
      }
      else if (within(RANGE.binary)) {
        const u = local(RANGE.binary)
        place(f, u, center)
        const a = f.time * 0.32 + u * 2.6 + 0.4
        axis.set(Math.cos(a), Math.sin(a) * 0.34 + Math.cos(a) * 0.22, Math.sin(a) * 0.95).multiplyScalar(f.wide ? 4.7 : 3.9)
        binary.uniforms.uA!.value.copy(center).addScaledVector(axis, -0.36)
        binary.uniforms.uB!.value.copy(center).addScaledVector(axis, 0.64)
        shared.uFade.value = smooth(0, 0.14, u) * (1 - smooth(0.93, 1, u))
        over.visible = true
        screen.material = binary
      }
      else if (within(RANGE.earth) && f.lit > 0) {
        // climb during launch, then keep rising with the scroll until Earth is a ball behind you
        const k = smooth(0.02, 0.21, f.p)
        const height = lerp(0.028, 0.15, f.lit) * (7.5 / 0.15) ** k
        const radius = Math.asin(1 / (1 + height))
        const dip = lerp(lerp(0.02, f.wide ? 0.17 : 0.1, f.lit), 0.1, k)
        const settle = f.wide ? -(dip + radius) : lerp(-(dip + radius), 0.13, k) // phones keep the words at the bottom, so Earth ends up above them
        const el = settle - smooth(0.2, 0.25, f.p) * 1.1, az = lerp(0.1, f.wide ? 0.36 : 0.05, k)
        center.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(1 + height)
        earth.uniforms.uCenter!.value.copy(center)
        // the sun breaks the horizon, then slides round to light the globe from the side
        const sunEl = lerp(-0.16, f.wide ? -0.135 : -0.07, smooth(0.25, 1, f.lit)) + k * 0.5
        const sunAz = (f.wide ? 0.33 : 0.12) + k * 1.75
        earth.uniforms.uSun!.value.set(Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), -Math.cos(sunAz) * Math.cos(sunEl))
        earth.uniforms.uSpin!.value = 0.6 + f.time * 0.006 + f.lit * 0.12 + f.p * 1.2
        earth.uniforms.uAir!.value = lerp(17, 7, k)
        shared.uFade.value = smooth(0, 0.25, f.lit) * (1 - smooth(0.235, 0.252, f.p))
        over.visible = true
        screen.material = earth
      }

      if (within(RANGE.words)) {
        const u = local(RANGE.words)
        const w = f.tan * f.aspect * REF * (f.wide ? 1.02 : 1.7), h = f.tan * REF * (f.wide ? 1.05 : 0.62)
        const next = text || 'search'
        if (next !== spelled || Math.abs(w - box[0]!) > 0.4 || Math.abs(h - box[1]!) > 0.4) spell(next, w, h)
        place(f, u, wordUniforms.uOffset.value)
        if (f.wide) wordUniforms.uOffset.value.x *= 1.07
        wordUniforms.uGather.value = smooth(0.16, 0.4, u)
        wordUniforms.uSize.value = 2 * f.ratio
        wordUniforms.uFade.value = smooth(0, 0.16, u) * (1 - smooth(0.95, 1, u))
        words.visible = true
      }
      wordUniforms.uMorph.value = f.still ? 1 : Math.min(1, wordUniforms.uMorph.value + f.dt / 1.1)
    },

    render(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
      if (!over.visible) return
      renderer.setRenderTarget(target)
      renderer.render(stopScene, camera)
    },

    dispose() {
      quad.dispose(); lineGeo.dispose(); wordGeo.dispose(); target.dispose()
      for (const m of [earth, binary, pulsar, over.material, lines.material, words.material]) m.dispose()
    },
  }
}
