import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { FIELD_LENGTH, copyFrag, fieldFrag, fieldVert, finishFrag, fullscreenVert, holeFrag, skyFrag, skyVert } from './shaders'
import { createCosmos, fallDistance, FALL_FROM, holeMass, lerp, smooth, type Label } from './cosmos'

export interface Engine {
  /** 0 to 1 over the whole scroll */
  setProgress(p: number): void
  /** merged: 0 = two galaxies closing in, 1 = one calm galaxy. red: how far the screen drops to emergency light */
  setMerger(merged: number, red: number): void
  /** which of the three filters are on */
  setFilters(on: boolean[]): void
  setPointer(x: number, y: number): void
  /** called every frame with the place of each planet label, in screen fractions */
  onLabels(f: (labels: Label[]) => void): void
  launch(done: () => void): void
  dispose(): void
}

const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt))

export function createEngine(canvas: HTMLCanvasElement, opts: { still: boolean }): Engine {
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
      uReveal: { value: 0 }, uDisk: { value: 0 }, uGas: { value: 0 }, uMass: { value: 0 }, uBowl: { value: 0 }, uTurn: { value: 0 }, uLapse: { value: 1 }, uClose: { value: 0 },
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

  // --- stars that streak past on the way from the galaxy into one solar system
  const fieldUniforms = {
    uTravel: { value: 0 }, uStreak: { value: 0 }, uSize: { value: 3 }, uField: { value: 0 },
    uTime: { value: 0 }, uShift: { value: shift }, uLean: { value: new THREE.Vector2() },
  }
  const starCount = phone ? 7000 : 18000
  const lineCount = phone ? 2000 : 5000

  function makeField(count: number, lines: boolean) {
    const per = lines ? 2 : 1
    const pos = new Float32Array(count * per * 3)
    const info = new Float32Array(count * per * 4)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const r = 5 + Math.pow(Math.random(), 0.6) * 230
      const x = Math.cos(a) * r, y = Math.sin(a) * r, z = Math.random() * FIELD_LENGTH
      const temp = Math.random(), rank = Math.random()
      for (let k = 0; k < per; k++) {
        pos.set([x, y, z], (i * per + k) * 3)
        info.set([0, temp, rank, k], (i * per + k) * 4)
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

  const cosmos = createCosmos(scene, phone, t => renderer.initTexture(t))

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
    cosmos.setSize(w, h)
  }
  function resize() {
    // Measured from the canvas, which ignores a phone's address bar sliding in and out. Rebuilding for that would make the picture jump.
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight
    if (w === width && h === height) return
    width = w
    height = h
    ratio = Math.min(devicePixelRatio, 1.5)
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    composer.setPixelRatio(ratio)
    composer.setSize(width, height)
    if (phone) bloom.setSize(width * ratio * 0.5, height * ratio * 0.5) // a glow is soft anyway
    camera.aspect = width / height
    fieldUniforms.uSize.value = 2.6 * ratio
    sizeHole()
  }
  addEventListener('resize', resize)
  resize()

  // --- state
  let progressTo = 0, progress = 0
  let redTo = 0, red = 0, mergedTo = 0, merged = 0
  const filtersTo = [0, 0, 0], filtersAt = [0, 0, 0], filters = [0, 0, 0]
  const pointerTo = new THREE.Vector2(), pointer = new THREE.Vector2()
  let launchedAt = -1, arrived = false, onArrive: (() => void) | null = null, sendLabels: ((l: Label[]) => void) | null = null
  let time = 0, last = performance.now(), raf = 0
  let rush = 0 // how hard we are being thrown forward, 0 to 1
  let slow = 0, frames = 0, hold = 0
  let trial: { ms: number, quality: number } | null = null
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), worldUp = new THREE.Vector3(0.03, 1, 0).normalize()
  const ahead = new THREE.Vector3(0, 0, -1), toTarget = new THREE.Vector3(), swing = new THREE.Quaternion()
  const turnBack = new THREE.Matrix4(), basis = new THREE.Matrix4()
  const FILTER_FADE = 1.8 // seconds for a filter to darken the galaxy, or bring it back
  const OPENING = 3.6 // seconds for the search to light up the web

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const raw = Math.max(0, now - last) / 1000 // the first frame can be stamped before the engine started
    last = now
    const dt = Math.min(raw, 0.05)
    if (!opts.still) time += dt

    // adapt resolution every 40 frames; ignore gaps from a hidden tab
    if (raw < 0.25) { slow += raw; frames++ }
    if (frames === 40) {
      const ms = (slow / frames) * 1000
      let next = quality
      if (trial && ms > trial.ms * 0.93) { next = trial.quality; hold = phone ? Infinity : 12 } // it did not help, so something else is busy: put the detail back
      else if (hold > 0) hold--
      else if (ms > 24) next = Math.max(phone ? 0.4 : 0.45, quality * 0.8)
      else if (ms < 12 && !phone) next = Math.min(1, quality * 1.08)
      trial = next < quality ? { ms, quality } : null
      if (Math.abs(next - quality) > 0.01) { quality = next; sizeHole() }
      slow = frames = 0
    }

    const before = progress
    progress = opts.still ? progressTo : damp(progress, progressTo, 4.5, dt)
    const quick = opts.still ? 1e6 : 5
    red = damp(red, redTo, quick, dt)
    merged = damp(merged, mergedTo, quick, dt)
    // A slow fade that starts and ends gently. It runs with reduced motion too: nothing moves, and a hard cut is worse.
    for (let i = 0; i < 3; i++) {
      const step = dt / FILTER_FADE, away = filtersTo[i]! - filtersAt[i]!
      filtersAt[i] = filtersAt[i]! + Math.max(-step, Math.min(step, away))
      filters[i] = smooth(0, 1, filtersAt[i]!)
    }
    pointer.lerp(pointerTo, 1 - Math.exp(-2.5 * dt))

    const since = (now - launchedAt) / 1000
    const lit = launchedAt < 0 ? 0 : opts.still ? 1 : smooth(0, OPENING, since)
    if (launchedAt >= 0 && !arrived && (opts.still || since > OPENING * 0.8)) { arrived = true; onArrive?.() }

    // the jump from a whole galaxy to one star is the longest, so it goes to warp
    // but only while you are actually moving: stop scrolling and the stars stop too
    const warp = opts.still ? 0 : smooth(0.583, 0.605, progress) * (1 - smooth(0.612, 0.645, progress))
    const pace = opts.still ? 0 : (progress - before) / Math.max(dt, 0.001)
    const speed = Math.max(-700, Math.min(700, pace * lerp(500, 9000, warp)))
    rush = damp(rush, Math.min(1, Math.abs(speed) / 450) * warp, 4, dt)
    fieldUniforms.uTravel.value += opts.still ? 0 : speed * dt
    fieldUniforms.uStreak.value = Math.max(0, Math.abs(speed) - 12) * 0.13
    fieldUniforms.uField.value = smooth(0.578, 0.6, progress) * (1 - smooth(0.63, 0.66, progress))
    fieldUniforms.uTime.value = time
    for (const o of field) o.visible = fieldUniforms.uField.value > 0

    // An upright screen is too narrow for the planets, so step back to fit them, then close in again before the fall.
    const aspect = width / height
    const fit = Math.max(1, 0.33 / (Math.tan((50 * Math.PI) / 360) * aspect))
    const tan = Math.tan(((50 + rush * 24) * Math.PI) / 360) * lerp(1, fit, smooth(0.6, 0.65, progress) * (1 - smooth(0.8, 0.915, progress)))
    camera.fov = (Math.atan(tan) * 360) / Math.PI
    camera.updateProjectionMatrix()

    // the target sits beside the words, then takes the middle as you fall in
    const wide = width > 900
    const side = 1 - (wide ? smooth(0.8, 0.9, progress) : smooth(0.74, 0.83, progress)) // on a phone the words go first, so use the whole screen
    shift.set((wide ? 0.36 * lerp(0.4, 1, lit) : 0) * side - pointer.x * 0.02, (wide ? 0.02 : lerp(0.36, 0.48, smooth(0.6, 0.65, progress)) * lit) * side - pointer.y * 0.02)
    toTarget.set(shift.x * tan * aspect, shift.y * tan, -1).normalize()

    cosmos.update({ p: progress, lit, time, dt, tan, aspect, height: height * ratio, ratio, toTarget, merged, filters })
    sendLabels?.(cosmos.labels)

    const u = hole.uniforms
    // The fall. The view bends into a bowl and rolls over backwards, while the universe behind closes to a point.
    const dive = opts.still ? 0 : Math.min(1, Math.max(0, (progress - FALL_FROM) / 0.057))
    const bowl = smooth(0, 0.32, dive)
    const dist = Math.min(4000, fallDistance(progress, bowl))
    const turn = 0.5 + progress * 2.1 + time * 0.003
    const rise = 0.27 - 0.15 * smooth(0.84, 0.95, progress)
    const cam = u.uCam!.value as THREE.Vector3
    cam.set(Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise)).multiplyScalar(dist)
    forward.copy(cam).normalize() // camera looks down -z, so +z points away from the hole
    right.crossVectors(worldUp, forward).normalize()
    up.crossVectors(forward, right)
    u.uTan!.value = tan
    // turn the camera, rather than slide the picture, so the hole lands where the layout wants it
    turnBack.makeRotationFromQuaternion(swing.setFromUnitVectors(ahead, toTarget).invert())
    basis.makeBasis(right, up, forward).multiply(turnBack)
    ;(u.uBasis!.value as THREE.Matrix3).setFromMatrix4(basis)
    u.uAspect!.value = aspect
    u.uTime!.value = time
    u.uPix!.value = (2 * u.uTan!.value) / holeTarget.height * 0.85
    // inside a galaxy at last, so the sky fills with its stars. The disk lights once the sun has collapsed.
    u.uReveal!.value = smooth(0.565, 0.64, progress)
    // like an eye adjusting: the closer the disk, the more it is dimmed, so its detail survives
    const adapt = Math.min(1, (dist / 75) ** 1.0 + 0.07)
    u.uDisk!.value = adapt
    // there is no disk until planets have been torn up to make one
    u.uGas!.value = smooth(0.806, 0.876, progress)
    u.uMass!.value = holeMass(progress)
    u.uBowl!.value = bowl
    u.uClose!.value = smooth(0.6, 0.9, dive)
    u.uTurn!.value = Math.PI * smooth(0.14, 0.66, dive)
    u.uLapse!.value = 1 - 0.97 * smooth(0.6, 0.94, dive)
    bloom.strength = 0.16 + 0.2 * smooth(8, 90, dist)

    const f = finish.uniforms
    f.uFail!.value = red
    f.uTime!.value = opts.still ? 0 : now / 1000
    f.uAspect!.value = aspect
    // the window behind you shuts, then black, then the one point left
    f.uBlack!.value = opts.still ? smooth(0.93, 0.95, progress) : smooth(0.977, 0.981, progress)
    f.uPoint!.value = smooth(0.982, 0.992, progress)

    cosmos.render(renderer, camera)
    backdrop.visible = progress > 0.56
    if (backdrop.visible) {
      renderer.setRenderTarget(holeTarget)
      renderer.render(holeScene, camera)
    }
    renderer.setRenderTarget(null)
    composer.render()
  }

  // Draw everything once, out of sight, so the graphics card has it all ready. Otherwise each level stalls the first time you reach it.
  const hidden: THREE.Object3D[] = []
  scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true } })
  cosmos.render(renderer, camera, true)
  renderer.setRenderTarget(holeTarget)
  renderer.render(holeScene, camera)
  renderer.setRenderTarget(null)
  composer.render()
  for (const o of hidden) o.visible = false

  raf = requestAnimationFrame(frame)

  return {
    setProgress: (p) => { progressTo = p },
    setMerger(to, light) { mergedTo = to; redTo = light },
    setFilters(on) { on.forEach((v, i) => { filtersTo[i] = v ? 1 : 0 }) },
    setPointer: (x, y) => { pointerTo.set(x, y) },
    onLabels: (f) => { sendLabels = f },
    launch(done) { if (launchedAt < 0) { launchedAt = performance.now(); onArrive = done } },
    dispose() {
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
      for (const o of field) { o.geometry.dispose(); (o.material as THREE.Material).dispose() }
      cosmos.dispose(); quad.dispose(); hole.dispose(); (backdrop.material as THREE.Material).dispose()
      holeTarget.dispose(); skyTarget.dispose(); bloom.dispose(); composer.dispose(); renderer.dispose()
    },
  }
}
