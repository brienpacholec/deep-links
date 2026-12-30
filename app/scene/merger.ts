import * as THREE from 'three'

// Two galaxies falling together and settling into one, the way the Milky Way and Andromeda will.
// Every star is really pulled by both hearts, so the torn tails draw themselves. It is worked out once, in small
// pieces while the page is idle, and stored as a strip of moments. Scrolling plays the strip in either direction.
// Everything is measured in galaxy radii, around the middle of the galaxy that is left at the end.

const SPIN = 1.25 // how fast a whole galaxy turns before the two touch
const MASS_A = 1, MASS_B = 0.8, SOFT = 0.07 // the pull, and how spread out each heart is
const APPROACH = 6, FLIGHT = 30, SETTLE = 14 // moments spent coming in, colliding, and calming down
export const MOMENTS = APPROACH + FLIGHT + SETTLE
const SPAN = 0.2, STEPS = 10, DT = SPAN / STEPS
/** Share of the strip at which the two have become one and only have to calm down. */
export const JOINED = (APPROACH + FLIGHT) / (MOMENTS - 1)
const WIDE = 1024

type V = [number, number, number]

/** Where the two hearts are at every step. They lose speed as they plough through each other, so they sink together. */
function hearts() {
  const total = MASS_A + MASS_B, angle = -0.5
  const rel: V = [2.35 * Math.cos(angle), 0.25, 2.35 * Math.sin(angle)]
  const fall = 1.02, side = 0.5
  const vel: V = [-fall * Math.cos(angle) + side * Math.sin(angle), -0.12, -fall * Math.sin(angle) - side * Math.cos(angle)]
  const path: V[] = []
  for (let i = -APPROACH * STEPS; i < 0; i++) path.push(rel.map((v, c) => v + vel[c]! * i * DT) as V)
  for (let i = 0; i <= FLIGHT * STEPS; i++) {
    path.push([...rel])
    const r = Math.hypot(...rel), pull = total / (r * r + SOFT * 3) ** 1.5, drag = r < 1.3 ? 0.75 * (1.3 - r) + 0.25 : 0
    for (let c = 0; c < 3; c++) vel[c]! += (-pull * rel[c]! - drag * vel[c]!) * DT
    for (let c = 0; c < 3; c++) rel[c]! += vel[c]! * DT
  }
  const last = path.length - 1
  return {
    // seen from the point they circle, easing onto the exact middle at the end
    at(i: number, second: boolean, out: V) {
      const p = path[Math.min(last, i)]!, share = second ? MASS_A / total : -MASS_B / total, calm = 1 - Math.max(0, (i - (last - 60)) / 60)
      for (let c = 0; c < 3; c++) out[c] = p[c]! * share * calm
      return out
    },
  }
}

export function createMerger(stars: Float32Array, count: number, tilt: THREE.Quaternion, onDone: (path: THREE.DataTexture) => void) {
  const rows = Math.ceil(count / WIDE)
  const data = new Uint16Array(WIDE * rows * MOMENTS * 4)
  const half = THREE.DataUtils.toHalfFloat
  const way = hearts(), a: V = [0, 0, 0], b: V = [0, 0, 0]
  const end = new Float32Array(count * 6)
  const v = new THREE.Vector3(), spin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), upB = up.clone().applyQuaternion(tilt)
  const SIZE_B = 0.8
  const put = (moment: number, i: number, x: number, y: number, z: number) => {
    const o = (moment * rows * WIDE + i) * 4
    data[o] = half(x); data[o + 1] = half(y); data[o + 2] = half(z)
  }

  function follow(i: number) {
    const second = i % 2 === 1, o = i * 3
    // the first moments: each galaxy still whole, turning as it drifts in
    const x0 = stars[o]!, y0 = stars[o + 1]!, z0 = stars[o + 2]!
    const place = (t: number) => {
      const turn = SPIN * t, c = Math.cos(turn), s = Math.sin(turn)
      v.set(x0 * c + z0 * s, y0, z0 * c - x0 * s)
      if (second) v.multiplyScalar(SIZE_B).applyQuaternion(tilt)
      return v
    }
    for (let m = 0; m < APPROACH; m++) {
      const h = way.at(m * STEPS, second, a)
      place((m - APPROACH) * SPAN)
      put(m, i, v.x + h[0], v.y + h[1], v.z + h[2])
    }
    const from = APPROACH * STEPS, h0 = way.at(from, second, a), h1 = way.at(from + 1, second, b)
    place(0)
    const r2 = v.lengthSq(), mass = second ? MASS_B : MASS_A
    const speed = Math.sqrt(mass * r2 / (r2 + SOFT) ** 1.5)
    spin.crossVectors(second ? upB : up, v).normalize().multiplyScalar(speed)
    let x = v.x + h0[0], y = v.y + h0[1], z = v.z + h0[2]
    let vx = spin.x + (h1[0] - h0[0]) / DT, vy = spin.y + (h1[1] - h0[1]) / DT, vz = spin.z + (h1[2] - h0[2]) / DT
    for (let s = 0; s <= FLIGHT * STEPS; s++) {
      if (s % STEPS === 0 && s < FLIGHT * STEPS) put(APPROACH + s / STEPS, i, x, y, z)
      way.at(from + s, false, a)
      way.at(from + s, true, b)
      const ax = a[0] - x, ay = a[1] - y, az = a[2] - z, bx = b[0] - x, by = b[1] - y, bz = b[2] - z
      const da = ax * ax + ay * ay + az * az + SOFT, db = bx * bx + by * by + bz * bz + SOFT
      const pa = MASS_A / (da * Math.sqrt(da)) * DT, pb = MASS_B / (db * Math.sqrt(db)) * DT
      vx += ax * pa + bx * pb; vy += ay * pa + by * pb; vz += az * pa + bz * pb
      x += vx * DT; y += vy * DT; z += vz * DT
    }
    end.set([x, y, z, vx, vy, vz], i * 6)
  }

  /** Every star glides into a place in the calm galaxy: inner ones stay in, outer ones stay out. */
  function settle() {
    const reach = (o: Float32Array, i: number, n: number, zAt: number) => Math.hypot(o[i * n]!, o[i * n + zAt]!)
    const now = Array.from({ length: count }, (_, i) => i).sort((p, q) => reach(end, p, 6, 2) - reach(end, q, 6, 2))
    const then = Array.from({ length: count }, (_, i) => i).sort((p, q) => reach(stars, p, 3, 2) - reach(stars, q, 3, 2))
    now.forEach((i, k) => {
      const e = i * 6, t = then[k]! * 3
      const r0 = reach(end, i, 6, 2), r1 = Math.hypot(stars[t]!, stars[t + 2]!), a0 = Math.atan2(end[e + 2]!, end[e]!), a1 = Math.atan2(stars[t + 2]!, stars[t]!)
      let turn = a1 - a0
      while (turn > 0) turn -= Math.PI * 2 // always onward, never against the spin
      while (turn < -Math.PI * 2) turn += Math.PI * 2
      for (let m = 0; m < SETTLE; m++) {
        const u = m / (SETTLE - 1), ease = 1 - (1 - u) ** 2, calm = u * u * (3 - 2 * u)
        const r = r0 + (r1 - r0) * calm, ang = a0 + turn * ease
        put(APPROACH + FLIGHT + m, i, Math.cos(ang) * r, end[e + 1]! * (1 - calm) + stars[t + 1]! * calm, Math.sin(ang) * r)
      }
    })
  }

  let next = 0, timer = 0
  const work = () => {
    const stop = performance.now() + 9 // a slice at a time, so nothing stutters
    while (next < count && performance.now() < stop) for (let k = 0; k < 60 && next < count; k++) follow(next++)
    if (next < count) { timer = window.setTimeout(work, 4); return }
    settle()
    const path = new THREE.DataTexture(data, WIDE, rows * MOMENTS, THREE.RGBAFormat, THREE.HalfFloatType)
    path.needsUpdate = true
    onDone(path)
  }
  timer = window.setTimeout(work, 300)

  const heart: V = [0, 0, 0]
  return {
    rows,
    /** Where a galaxy is, and how far it has turned, at any point along the strip. */
    pose(t: number, second: boolean, out: THREE.Vector3) {
      const step = t * (MOMENTS - 1) * STEPS, i = Math.floor(step)
      way.at(i, second, heart)
      out.set(...heart)
      way.at(i + 1, second, heart)
      out.lerp(v.set(...heart), step - i)
      return SPIN * (step - APPROACH * STEPS) * DT
    },
    stop() { clearTimeout(timer) },
  }
}

export const mergerVert = /* glsl */ `
attribute vec3 aLook;            // seed, colour, 1 = a cloud of gas rather than a star
uniform highp sampler2D uPath;
uniform float uMoment, uPx, uScale, uRatio, uFade, uHot;
uniform int uRows;
varying vec3 vColor;
varying float vAlpha;
vec3 when(int m){ m=clamp(m,0,${MOMENTS - 1}); return texelFetch(uPath,ivec2(gl_VertexID%${WIDE},gl_VertexID/${WIDE}+m*uRows),0).xyz; }
void main(){
  float at=uMoment*${(MOMENTS - 1).toFixed(1)}, t=fract(at); int m=int(floor(at));
  vec3 a=when(m-1), b=when(m), c=when(m+1), d=when(m+2);
  vec3 p=b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(3.*(b-c)+d-a)));        // a smooth path through the moments
  vec4 mv=modelViewMatrix*vec4(p,1.);
  float z=max(-mv.z,.0001), gas=aLook.z;
  gl_Position=projectionMatrix*mv;
  float s=mix(.0056*(.5+2.4*pow(fract(aLook.x*17.),7.)),.05+.09*aLook.x,gas)*uScale*uPx/z;
  float px=clamp(s,1.3*uRatio,mix(7.,24.,gas)*uRatio);
  gl_PointSize=px;
  float second=float(gl_VertexID%2);
  vec3 tint=aLook.y<1.?mix(vec3(1.,.72,.45),vec3(.6,.76,1.),aLook.y):vec3(1.,.38,.5);
  tint=mix(tint,vec3(1.,.6,.36),second*.45*(1.-smoothstep(.6,1.,uMoment)));       // the failing one is older and redder
  vColor=mix(tint,mix(vec3(.5,.62,1.),vec3(1.,.42,.4),uHot*fract(aLook.x*7.)),gas*.7);
  vAlpha=mix(min(1.,s*s/(px*px))*.95,.05*(1.+uHot*.6)*mix(.12,1.,smoothstep(.02,.55,dot(p,p))),gas)*uFade*smoothstep(.01,.06,z)*step(0.,-mv.z);
}
`
