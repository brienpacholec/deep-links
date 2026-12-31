<script setup lang="ts">
import { filters, orbits, person, remaining, stops } from '~/data/resume'
import { PASS_RATE } from '~/scene/rates'
import type { Engine } from '~/scene/engine'

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const labelEls = useTemplateRef<HTMLElement[]>('labels')
const phase = ref<'idle' | 'launching' | 'flying'>('idle')
const ready = ref(false)
const noScene = ref(false)
const minutes = ref(90)
const progress = ref(0)
const current = ref(0) // which level we are at; stops.length means the singularity
let engine: Engine | null = null

// Scrolling switches the filters on one by one. Once you touch one, it is yours until you leave the galaxy.
const auto = ref([false, false, false])
const chosen = ref<(boolean | null)[]>([null, null, null])
const active = computed(() => auto.value.map((a, i) => chosen.value[i] ?? a))
const toggle = (i: number) => { chosen.value[i] = !active.value[i] }
watch(active, on => engine?.setFilters(on))

const between = (from: number, to: number, a: number, b: number, p: number) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)))
  return from * (to / from) ** t
}
const LAST_PLANET = 0.85 // where the last planet is swallowed, see the fall in cosmos.ts
const left = computed(() => {
  const p = progress.value
  if (p < 0.27) return between(remaining.everything, remaining.index, 0.1, 0.17, p)
  if (p < 0.43) return between(remaining.index, remaining.group, 0.27, 0.31, p)
  const matching = active.value.reduce((n, on, i) => (on ? n * PASS_RATE[i]! : n), remaining.group)
  if (p < 0.585) return matching
  if (p < 0.7) return between(matching, remaining.rank, 0.585, 0.64, p)
  // the last few go in with the planets: two left while the last planet falls, one once it has gone
  return p < LAST_PLANET ? between(remaining.rank, 2, 0.79, 0.832, p) : 1
})
// the counter runs to its new value instead of jumping
const shown = ref(remaining.everything)
let ticker = 0
watch(left, (to) => {
  cancelAnimationFrame(ticker)
  const step = () => {
    const next = shown.value * (to / shown.value) ** 0.16
    if (Math.abs(next / to - 1) < 0.004) { shown.value = to; return }
    shown.value = next
    ticker = requestAnimationFrame(step)
  }
  step()
})
// past the horizon there is nothing to count. The answer comes back out of the black as "1 result found".
const countShown = computed(() => 1 - Math.min(1, Math.max(0, (progress.value - 0.934) / 0.008)))
const count = computed(() => Math.round(shown.value).toLocaleString('en-US'))
// What the two galaxies are called, before, during and after
const pair = computed(() => (minutes.value <= 15 ? ['', 'One stable cluster'] : minutes.value < 90 ? ['Failing', 'Taking over'] : ['Primary cluster', 'Standby cluster']))
const levels = [...stops.map(s => ({ id: s.id, name: s.scale })), { id: 'result', name: 'Singularity' }]

function launch() {
  if (phase.value !== 'idle') return
  phase.value = 'launching'
  const arrive = () => {
    phase.value = 'flying'
    nextTick(onScroll)
  }
  if (engine) engine.launch(arrive)
  else arrive()
}

function goTo(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const top = id === 'result' ? document.documentElement.scrollHeight : el.offsetTop + (el.offsetHeight - tall()) * (id === 'failure' ? 0.05 : 0.45)
  scrollTo({ top, behavior: still ? 'auto' : 'smooth' })
}

// Three parts of the flight are slowed down, by giving them extra screens of scrolling: the merger, so you can watch the two
// settle, the collapse, so the planets have time to fall, and the crossing, so you can ride the warp. All in vh. The extra must match the heights in main.css.
const PLAIN = 1470
const SLOW = [{ from: 460, to: 590, extra: 300 }, { from: 0.735 * PLAIN, to: 0.9 * PLAIN, extra: 260 }, { from: 0.925 * PLAIN, to: 0.985 * PLAIN, extra: 330 }]
const LENGTH = SLOW.reduce((n, s) => n + s.extra, PLAIN)
function flight(scrolled: number) {
  let y = scrolled * LENGTH
  for (const s of SLOW) {
    if (y <= s.from) break
    const span = s.to - s.from
    if (y < s.to + s.extra) return (s.from + (y - s.from) * span / (span + s.extra)) / PLAIN
    y -= s.extra
  }
  return y / PLAIN
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

// The height of the picture. Not innerHeight: on a phone that changes mid scroll as the address bar slides away, and the flight would jump.
const tall = () => canvas.value?.clientHeight || innerHeight

function onScroll() {
  if (phase.value !== 'flying') return
  const high = tall(), room = document.documentElement.scrollHeight - high
  const p = room > 0 ? flight(clamp(scrollY / room)) : 0
  progress.value = p
  engine?.setProgress(p)

  let nearest = 0
  document.querySelectorAll<HTMLElement>('.stop').forEach((el, i) => {
    // 0 to 1 while it is pinned. Before and after, words come and go at the same pace however long the scene is.
    const y = scrollY - el.offsetTop, span = Math.max(1, el.offsetHeight - high), pace = high * 1.3
    const local = y < 0 ? y / pace : y > span ? 1 + (y - span) / pace : y / span
    const last = el.id === 'result'
    const fadeIn = i === 0 ? 1 : clamp(last ? (p - 0.985) / 0.008 : (local + 0.3) / 0.25)
    const o = Math.min(fadeIn, last ? 1 : clamp((1.25 - local) / 0.3))
    const inner = el.firstElementChild as HTMLElement
    inner.style.opacity = String(o)
    inner.style.visibility = o === 0 ? 'hidden' : 'visible'
    if (last ? y > high * 0.29 : local > -0.35) nearest = i

    if (el.id === 'failure') {
      // They touch, the clock starts, and it stops when the two have settled into one. In between is the danger zone.
      const merged = clamp((local + 0.2) / 1.05)
      minutes.value = Math.round(90 - 75 * clamp((local - 0.1) / 0.75))
      const danger = clamp((local - 0.08) / 0.12) * (1 - clamp((local - 0.5) / 0.3))
      engine?.setMerger(merged, danger * 0.75)
    }
    if (el.id === 'filter') {
      const on = [0.12, 0.36, 0.6].map(at => local > at)
      if (on.some((v, k) => v !== auto.value[k])) auto.value = on
      if ((local < -0.4 || local > 1.35) && chosen.value.some(v => v !== null)) chosen.value = [null, null, null]
    }
  })
  current.value = nearest
}

const onPointer = (e: PointerEvent) => {
  // a finger is scrolling, not pointing
  if (e.pointerType === 'mouse') engine?.setPointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
}

onMounted(async () => {
  history.scrollRestoration = 'manual'
  scrollTo(0, 0)
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll)
  addEventListener('pointermove', onPointer, { passive: true })
  try {
    const { createEngine } = await import('~/scene/engine')
    if (!canvas.value) return
    engine = createEngine(canvas.value, { still: matchMedia('(prefers-reduced-motion: reduce)').matches })
    engine.onLabels((list) => {
      const high = tall()
      list.forEach((l, i) => {
        const el = labelEls.value?.[i]
        if (!el) return
        el.style.opacity = String(l.show)
        if (l.show) el.style.transform = `translate(${(l.x * innerWidth).toFixed(1)}px, ${(l.y * high).toFixed(1)}px) translate(-50%, ${l.below ? 0 : -100}%)`
      })
    })
  }
  catch (e) {
    console.warn('3D scene unavailable, showing the words only', e)
    noScene.value = true
  }
  ready.value = true
})

onBeforeUnmount(() => {
  removeEventListener('scroll', onScroll)
  removeEventListener('resize', onScroll)
  removeEventListener('pointermove', onPointer)
  cancelAnimationFrame(ticker)
  engine?.dispose()
})

useHead({ htmlAttrs: { class: computed(() => (phase.value === 'flying' ? 'space' : 'space locked')) } })
</script>

<template>
  <div :class="['journey', phase]">
    <canvas ref="canvas" class="scene" :class="{ ready, gone: noScene }" aria-hidden="true" />

    <div class="labels" aria-hidden="true">
      <p v-for="o in orbits" :key="o.figure" ref="labels" class="planet"><strong>{{ o.figure }}</strong> {{ o.text }}</p>
      <p v-for="(name, i) in pair" :key="i" ref="labels" class="tag">{{ name }}</p>
    </div>

    <template v-if="phase !== 'flying'">
      <NuxtLink to="/resume" class="skip">Just show me the resume</NuxtLink>
      <div class="opening">
        <h1>Find me a software engineer.</h1>
        <button type="button" class="primary" @click="launch">Search the universe</button>
      </div>
    </template>

    <template v-else>
      <header class="hud">
        <button type="button" class="name" @click="goTo('everything')">Brien Pacholec</button>
        <p class="count" :style="{ opacity: countShown }" :aria-hidden="countShown === 0"><strong>{{ count }}</strong> {{ count === '1' ? 'possible match' : 'possible matches' }}</p>
        <NuxtLink to="/resume">Resume</NuxtLink>
      </header>
      <nav class="levels" aria-label="Levels">
        <button v-for="(l, i) in levels" :key="l.id" type="button" :aria-current="i === current ? 'step' : undefined" @click="goTo(l.id)">{{ l.name }}</button>
      </nav>
    </template>

    <main :inert="phase !== 'flying'">
      <section v-for="s in stops" :id="s.id" :key="s.id" class="stop">
        <div class="words">
          <h2>
            <span v-if="s.figure" class="figure">{{ s.id === 'failure' ? minutes : s.figure }}</span>
            {{ s.title }}
          </h2>
          <p>{{ s.body }}</p>
          <div v-if="s.id === 'filter'" class="filters">
            <button v-for="(f, i) in filters" :key="f" type="button" role="switch" :aria-checked="active[i]" @click="toggle(i)"><i />{{ f }}</button>
          </div>
          <ul v-if="s.id === 'rank'" class="orbits">
            <li v-for="o in orbits" :key="o.figure"><strong>{{ o.figure }}</strong> {{ o.text }}</li>
          </ul>
          <p v-if="s.when" class="when">{{ s.when }}</p>
        </div>
      </section>

      <section id="result" class="stop last">
        <div class="words">
          <h2>1 result found</h2>
          <p>Brien Pacholec. Software engineer, Elastic Certified, Layton, Utah.</p>
          <p class="links">
            <a class="primary" :href="`mailto:${person.email}`">Email me</a>
            <NuxtLink to="/resume">Read the resume</NuxtLink>
          </p>
        </div>
      </section>
    </main>
  </div>
</template>
