import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { FIELD_LENGTH, copyFrag, fieldFrag, fieldVert, finishFrag, fullscreenVert, holeFrag, skyFrag, skyVert } from './shaders'
import { createStops } from './stops'

export interface Engine {
  /** 0 to 1: how much of the sky is lit before launch */
  setReveal(v: number): void
  /** 0 to 1 over the whole scroll */
  setProgress(p: number): void
  /** 0 to 1: how far into the power failure we are */
  setFailure(v: number): void
  /** indexes of matching documents; an empty list clears the highlight */
  setMatches(list: number[]): void
  /** the words the constellation stop spells out */
  setQuery(q: string): void
  setPointer(x: number, y: number): void
  launch(done: () => void): void
  dispose(): void
}

// scroll position -> distance from the black hole, in horizon radii
const PATH: [number, number][] = [[0, 2400], [0.25, 900], [0.5, 230], [0.62, 72], [0.7, 34], [0.8, 19], [0.88, 9.5], [0.94, 4.2], [0.985, 1.04], [1, 1.02]]

function distanceAt(p: number) {
  for (let i = 1; i < PATH.length; i++) {
    const [p1, d1] = PATH[i]!
    if (p <= p1) {
      const [p0, d0] = PATH[i - 1]!
      return d0 * (d1 / d0) ** ((p - p0) / (p1 - p0))
    }
  }
  return PATH.at(-1)![1]
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt))

export function createEngine(canvas: HTMLCanvasElement, opts: { docCount: number; still: boolean }): Engine {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  const phone = Math.min(innerWidth, innerHeight) < 600
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95
  renderer.setClearColor(0x000000, 1)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, FIELD_LENGTH * 2)

  // --- sky, baked once
  const skyTarget = new THREE.WebGLCubeRenderTarget(phone ? 512 : 1024, { type: THREE.HalfFloatType })
  const skyScene = new THREE.Scene()
  const skyBox = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, toneMapped: false }))
  skyScene.add(skyBox)
  new THREE.CubeCamera(0.1, 20, skyTarget).update(renderer, skyScene)
  skyBox.geometry.dispose()
  skyBox.material.dispose()

  // --- black hole, drawn at its own resolution and stretched to fit
  const shift = new THREE.Vector2()
  const hole = new THREE.ShaderMaterial({
    vertexShader: fullscreenVert,
    fragmentShader: holeFrag,
    defines: { STEPS: phone ? 130 : 220 },
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      uSky: { value: skyTarget.texture }, uCam: { value: new THREE.Vector3() }, uBasis: { value: new THREE.Matrix3() },
      uTan: { value: 0.5 }, uAspect: { value: 1 }, uTime: { value: 0 }, uPix: { value: 0.001 },
      uReveal: { value: 0 }, uDisk: { value: 0 },
    },
  })
  const holeTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })
  const quad = new THREE.PlaneGeometry(2, 2)
  const holeScene = new THREE.Scene()
  const holeMesh = new THREE.Mesh(quad, hole)
  holeMesh.frustumCulled = false
  holeScene.add(holeMesh)

  const backdrop = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    vertexShader: fullscreenVert, fragmentShader: copyFrag, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uTex: { value: holeTarget.texture } },
  }))
  backdrop.frustumCulled = false
  backdrop.renderOrder = -1
  scene.add(backdrop)

  // --- document stars
  const fieldUniforms = {
    uTravel: { value: 0 }, uStreak: { value: 0 }, uSize: { value: 3 }, uReveal: { value: 0 }, uField: { value: 1 },
    uSearching: { value: 0 }, uTime: { value: 0 }, uShift: { value: shift }, uLean: { value: new THREE.Vector2() },
    uMatch: { value: new Array<number>(32).fill(0) },
  }
  const starCount = phone ? 14000 : 42000
  const lineCount = phone ? 2500 : 7000

  function makeField(count: number, lines: boolean) {
    const per = lines ? 2 : 1
    const pos = new Float32Array(count * per * 3)
    const info = new Float32Array(count * per * 4)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const r = 5 + Math.pow(Math.random(), 0.6) * 230
      const x = Math.cos(a) * r, y = Math.sin(a) * r, z = Math.random() * FIELD_LENGTH
      const doc = i % opts.docCount, temp = Math.random(), rank = Math.random()
      for (let k = 0; k < per; k++) {
        pos.set([x, y, z], (i * per + k) * 3)
        info.set([doc, temp, rank, k], (i * per + k) * 4)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 4))
    const mat = new THREE.ShaderMaterial({
      vertexShader: fieldVert, fragmentShader: fieldFrag, uniforms: fieldUniforms, defines: lines ? { LINES: 1 } : {},
      blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    })
    const obj = lines ? new THREE.LineSegments(geo, mat) : new THREE.Points(geo, mat)
    obj.frustumCulled = false
    scene.add(obj)
    return obj
  }
  const field = [makeField(starCount, false), makeField(lineCount, true)]

  const stops = createStops(scene, phone)

  // --- post
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.75, 0.85)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const finish = new ShaderPass(new THREE.ShaderMaterial({
    vertexShader: fullscreenVert, fragmentShader: finishFrag,
    uniforms: { tDiffuse: { value: null }, uFail: { value: 0 }, uPoint: { value: 0 }, uAspect: { value: 1 }, uTime: { value: 0 }, uBlack: { value: 0 } },
  }))
  composer.addPass(finish)

  // --- size, and a resolution that follows how fast the machine is
  let quality = phone ? 0.75 : 0.8
  let width = 1, height = 1, ratio = 1
  function sizeHole() {
    const w = width * ratio * quality, h = height * ratio * quality
    holeTarget.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)))
    stops.setSize(w, h)
  }
  function resize() {
    width = innerWidth
    height = innerHeight
    ratio = Math.min(devicePixelRatio, 1.5)
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    composer.setPixelRatio(ratio)
    composer.setSize(width, height)
    camera.aspect = width / height
    fieldUniforms.uSize.value = 2.6 * ratio
    sizeHole()
  }
  addEventListener('resize', resize)
  resize()

  // --- state
  let revealTo = 0.05, reveal = 0
  let progressTo = 0, progress = 0
  let failTo = 0, fail = 0
  let searchingTo = 0
  const matchTo = new Array<number>(32).fill(0)
  const pointerTo = new THREE.Vector2(), pointer = new THREE.Vector2()
  let launchedAt = -1, arrived = false, onArrive: (() => void) | null = null
  let time = 0, last = performance.now(), raf = 0
  let slow = 0, frames = 0, hold = 0
  let trial: { ms: number, quality: number } | null = null
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), worldUp = new THREE.Vector3(0.12, 1, 0).normalize()
  const ahead = new THREE.Vector3(0, 0, -1), toHole = new THREE.Vector3(), swing = new THREE.Quaternion()
  const turnBack = new THREE.Matrix4(), basis = new THREE.Matrix4()
  const CLIMB = 4.4 // seconds from Enter to orbit

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const raw = (now - last) / 1000
    last = now
    const dt = Math.min(raw, 0.05)
    if (!opts.still) time += dt

    // adapt resolution every 40 frames; ignore gaps from a hidden tab
    if (raw < 0.25) { slow += raw; frames++ }
    if (frames === 40) {
      const ms = (slow / frames) * 1000
      let next = quality
      if (trial && ms > trial.ms * 0.93) { next = trial.quality; hold = 12 } // it did not help, so something else is busy: put the detail back
      else if (hold > 0) hold--
      else if (ms > 24) next = Math.max(phone ? 0.4 : 0.45, quality * 0.8)
      else if (ms < 12) next = Math.min(1, quality * 1.08)
      trial = next < quality ? { ms, quality } : null
      if (Math.abs(next - quality) > 0.01) { quality = next; sizeHole() }
      slow = frames = 0
    }

    const before = progress
    progress = opts.still ? progressTo : damp(progress, progressTo, 4.5, dt)
    reveal = damp(reveal, revealTo, 3, dt)
    fail = damp(fail, failTo, 7, dt)
    pointer.lerp(pointerTo, 1 - Math.exp(-2.5 * dt))

    // Enter lifts you into orbit. The jump to warp speed comes later, when the scroll leaves Earth.
    let warp = opts.still ? 0 : smooth(0.2, 0.236, progress) * (1 - smooth(0.243, 0.285, progress))
    if (launchedAt >= 0 && !arrived) {
      const t = (now - launchedAt) / 1000 / CLIMB
      warp = opts.still ? 0 : 0.3 * smooth(0, 0.3, t) * (1 - smooth(0.4, 0.9, t))
      if (t >= 1 || opts.still) { arrived = true; onArrive?.() }
    }

    const speed = 2.2 + warp * warp * 640 + (Math.max(-0.4, Math.min(0.4, (progress - before) / Math.max(dt, 0.001)))) * 700
    fieldUniforms.uTravel.value += opts.still ? 0 : speed * dt
    fieldUniforms.uStreak.value = Math.max(0, Math.abs(speed) - 12) * 0.13
    fieldUniforms.uReveal.value = reveal
    fieldUniforms.uField.value = (1 - smooth(0.62, 0.8, progress)) * (1 - 0.72 * smooth(0.39, 0.42, progress) * (1 - smooth(0.49, 0.52, progress)))
    fieldUniforms.uTime.value = time
    fieldUniforms.uSearching.value = damp(fieldUniforms.uSearching.value, searchingTo, 5, dt)
    const m = fieldUniforms.uMatch.value
    for (let i = 0; i < m.length; i++) m[i] = damp(m[i]!, matchTo[i]!, 5, dt)
    if (!opts.still) fieldUniforms.uLean.value.set(-pointer.x * 1.6, -pointer.y * 1.2)

    camera.fov = 50 + warp * 38
    camera.updateProjectionMatrix()

    // the hole sits to the right of the words, then takes the middle as you fall in
    const wide = width > 900
    const side = 1 - smooth(0.8, 0.93, progress)
    const corner = smooth(0.2, 0.26, progress) * (1 - smooth(0.6, 0.665, progress)) // out of the way of the other stops
    const x = wide ? 0.34 + 0.46 * corner : 0.72 * corner, y = wide ? 0.04 + 0.58 * corner : 0.36 + 0.3 * corner
    shift.set(x * side - pointer.x * 0.025, y * side - pointer.y * 0.025)

    const lit = launchedAt >= 0 ? (opts.still ? 1 : smooth(0, CLIMB * 0.95, (now - launchedAt) / 1000)) : 0
    const u = hole.uniforms
    const dist = distanceAt(progress) * (1 + 3 * (1 - lit))
    const turn = 0.5 + progress * 2.1 + time * 0.004
    const rise = 0.1 + 0.16 * smooth(0.4, 0.8, progress) - 0.12 * smooth(0.86, 0.96, progress)
    const cam = u.uCam!.value as THREE.Vector3
    cam.set(Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise)).multiplyScalar(dist)
    forward.copy(cam).normalize() // camera looks down -z, so +z points away from the hole
    right.crossVectors(worldUp, forward).normalize()
    up.crossVectors(forward, right)
    u.uTan!.value = Math.tan((camera.fov * Math.PI) / 360)
    // turn the camera, rather than slide the picture, so the hole lands where the layout wants it
    toHole.set(shift.x * u.uTan!.value * (width / height), shift.y * u.uTan!.value, -1).normalize()
    turnBack.makeRotationFromQuaternion(swing.setFromUnitVectors(ahead, toHole).invert())
    basis.makeBasis(right, up, forward).multiply(turnBack)
    ;(u.uBasis!.value as THREE.Matrix3).setFromMatrix4(basis)
    u.uAspect!.value = width / height
    u.uTime!.value = time
    u.uPix!.value = (2 * u.uTan!.value) / holeTarget.height * 0.85
    u.uReveal!.value = launchedAt >= 0 ? Math.max(reveal * 0.35, lit) : reveal * 0.35
    // like an eye adjusting: the closer the disk, the more it is dimmed, so its detail survives
    const adapt = Math.min(1, (dist / 75) ** 1.0 + 0.07)
    u.uDisk!.value = lit * adapt
    bloom.strength = 0.16 + 0.26 * smooth(8, 90, dist)

    const f = finish.uniforms
    f.uFail!.value = fail
    f.uTime!.value = opts.still ? 0 : now / 1000
    f.uAspect!.value = width / height
    f.uBlack!.value = smooth(0.955, 0.982, progress)
    f.uPoint!.value = smooth(0.972, 0.995, progress)

    stops.update({ p: progress, lit, time, dt, tan: u.uTan!.value, aspect: width / height, wide, ratio, still: opts.still })
    stops.render(renderer, camera)
    renderer.setRenderTarget(holeTarget)
    renderer.render(holeScene, camera)
    renderer.setRenderTarget(null)
    composer.render()
  }
  raf = requestAnimationFrame(frame)

  return {
    setReveal: (v) => { revealTo = v },
    setProgress: (p) => { progressTo = p },
    setFailure: (v) => { failTo = v },
    setMatches(list) {
      matchTo.fill(0)
      for (const i of list) matchTo[i] = 1
      searchingTo = list.length ? 1 : 0
    },
    setQuery: (q) => { stops.setQuery(q) },
    setPointer: (x, y) => { pointerTo.set(x, y) },
    launch(done) { if (launchedAt < 0) { launchedAt = performance.now(); revealTo = 1.1; onArrive = done } },
    dispose() {
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
      for (const o of field) { o.geometry.dispose(); (o.material as THREE.Material).dispose() }
      stops.dispose(); quad.dispose(); hole.dispose(); (backdrop.material as THREE.Material).dispose()
      holeTarget.dispose(); skyTarget.dispose(); bloom.dispose(); composer.dispose(); renderer.dispose()
    },
  }
}
