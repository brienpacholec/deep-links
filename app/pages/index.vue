<script setup lang="ts">
import { docs, person, stops } from '~/data/resume'
import type { Engine } from '~/scene/engine'

const suggestions = ['who is Brien Pacholec?', 'disaster recovery', 'python']

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const openingInput = useTemplateRef<HTMLInputElement>('openingInput')
const hudInput = useTemplateRef<HTMLInputElement>('hudInput')
const query = ref('')
const phase = ref<'idle' | 'launching' | 'flying'>('idle')
const panelOpen = ref(false)
const ready = ref(false)
const noScene = ref(false)
const minutes = ref(90)
let panelAt = 0 // where the page was when the results opened; scrolling away closes them
const took = ref(0)
let engine: Engine | null = null

const hits = computed(() => search(query.value))

watch(panelOpen, (open) => { if (open) panelAt = scrollY })

watch(query, (q) => {
  const t = performance.now()
  search(q)
  took.value = performance.now() - t
  engine?.setMatches(hits.value.map(h => h.index))
  engine?.setQuery(q)
  if (phase.value === 'idle') engine?.setReveal(0.05 + Math.min(q.length, 22) * 0.032)
})

function launch(q?: string) {
  if (phase.value !== 'idle') return
  query.value = q ?? (query.value.trim() || suggestions[0]!)
  openingInput.value?.blur()
  phase.value = 'launching'
  const arrive = () => {
    phase.value = 'flying'
    panelOpen.value = true
    nextTick(onScroll)
  }
  if (engine) engine.launch(arrive)
  else arrive()
}

function goTo(id: string) {
  panelOpen.value = false
  const el = document.getElementById(id)
  if (!el) return
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const top = id === 'result' ? document.documentElement.scrollHeight : el.offsetTop + (el.offsetHeight - innerHeight) / 2
  scrollTo({ top, behavior: still ? 'auto' : 'smooth' })
}

function restart() {
  scrollTo({ top: 0, behavior: 'auto' })
  hudInput.value?.focus()
}

function onScroll() {
  if (phase.value !== 'flying') return
  if (Math.abs(scrollY - panelAt) > 60) panelOpen.value = false
  const room = document.documentElement.scrollHeight - innerHeight
  engine?.setProgress(room > 0 ? Math.min(1, scrollY / room) : 0)

  for (const el of document.querySelectorAll<HTMLElement>('.stop')) {
    const local = (scrollY - el.offsetTop) / Math.max(1, el.offsetHeight - innerHeight) // 0 to 1 while it is pinned
    const last = el.id === 'result'
    const first = el.id === 'hello'
    const fadeIn = first ? 1 : Math.min(1, Math.max(0, last ? (local - 0.8) / 0.12 : (local + 0.3) / 0.25))
    const fadeOut = last ? 1 : Math.min(1, Math.max(0, (1.25 - local) / 0.3))
    const o = Math.min(fadeIn, fadeOut)
    const inner = el.firstElementChild as HTMLElement
    inner.style.opacity = String(o)
    inner.style.visibility = o === 0 ? 'hidden' : 'visible'
    if (el.id === 'failure') {
      const t = Math.min(1, Math.max(0, (local - 0.25) / 0.45))
      minutes.value = Math.round(90 - 75 * t)
      engine?.setFailure(local < -0.15 || local > 1.3 ? 0 : 1 - Math.max(0, (t - 0.35) / 0.65))
    }
  }
}

const onPointer = (e: PointerEvent) => engine?.setPointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { panelOpen.value = false; hudInput.value?.blur() }
  if (e.key === '/' && phase.value === 'flying' && document.activeElement !== hudInput.value) {
    e.preventDefault()
    hudInput.value?.focus()
  }
}

onMounted(async () => {
  history.scrollRestoration = 'manual'
  scrollTo(0, 0)
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll)
  addEventListener('pointermove', onPointer, { passive: true })
  addEventListener('keydown', onKey)
  try {
    const { createEngine } = await import('~/scene/engine')
    if (!canvas.value) return
    engine = createEngine(canvas.value, { docCount: docs.length, still: matchMedia('(prefers-reduced-motion: reduce)').matches })
  }
  catch (e) {
    console.warn('3D scene unavailable, showing the words only', e)
    noScene.value = true
  }
  ready.value = true
  if (matchMedia('(hover: hover)').matches) openingInput.value?.focus()
})

onBeforeUnmount(() => {
  removeEventListener('scroll', onScroll)
  removeEventListener('resize', onScroll)
  removeEventListener('pointermove', onPointer)
  removeEventListener('keydown', onKey)
  engine?.dispose()
})

useHead({ htmlAttrs: { class: computed(() => (phase.value === 'flying' ? 'space' : 'space locked')) } })
</script>

<template>
  <div :class="['journey', phase]">
    <canvas ref="canvas" class="scene" :class="{ ready, gone: noScene }" aria-hidden="true" />

    <NuxtLink v-if="phase !== 'flying'" to="/resume" class="skip">Just show me the resume</NuxtLink>

    <form v-if="phase !== 'flying'" class="opening" role="search" @submit.prevent="launch()">
      <h1 class="sr">Brien Pacholec, search engineer</h1>
      <label class="sr" for="q">Search</label>
      <div class="bar">
        <input id="q" ref="openingInput" v-model="query" type="text" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="Search for anything">
        <button type="submit">Launch</button>
      </div>
      <p class="try">
        Try
        <button v-for="s in suggestions" :key="s" type="button" @click="launch(s)">{{ s }}</button>
      </p>
    </form>

    <header v-else class="hud">
      <button type="button" class="name" @click="restart">Brien Pacholec</button>
      <div class="find" role="search">
        <label class="sr" for="hudq">Search the resume</label>
        <input id="hudq" ref="hudInput" v-model="query" type="text" autocomplete="off" spellcheck="false" placeholder="Search again" @focus="panelOpen = true" @input="panelOpen = true" @keydown.enter="hits[0] && goTo(hits[0].doc.stop)">
        <div v-if="panelOpen && query.trim()" class="panel">
          <p class="count" aria-live="polite">
            {{ hits.length }} of {{ docs.length }} documents<template v-if="hits.length">, {{ took < 0.1 ? 'under 0.1' : took.toFixed(1) }}ms</template>
          </p>
          <p v-if="!hits.length" class="none">Nothing matches that. Try “elasticsearch”, “leadership” or “aws”.</p>
          <ol v-else>
            <li v-for="h in hits.slice(0, 5)" :key="h.index">
              <button type="button" @click="goTo(h.doc.stop)">
                <strong>{{ h.doc.title }}</strong>
                <span>{{ h.doc.body }}</span>
              </button>
            </li>
          </ol>
        </div>
      </div>
      <NuxtLink to="/resume">Resume</NuxtLink>
    </header>

    <main :inert="phase !== 'flying'">
      <section v-for="s in stops" :id="s.id" :key="s.id" class="stop">
        <div class="words">
          <h2>
            <span v-if="s.figure" class="figure">{{ s.id === 'failure' ? minutes : s.figure }}</span>
            {{ s.title }}
          </h2>
          <p>{{ s.body }}</p>
          <p v-if="s.when" class="when">{{ s.when }}</p>
        </div>
      </section>

      <section id="result" class="stop last">
        <div class="words">
          <h2>1 result found</h2>
          <p>Brien Pacholec. Search engineer, Elastic Certified, Layton, Utah.</p>
          <p class="links">
            <a class="primary" :href="`mailto:${person.email}`">Email me</a>
            <NuxtLink to="/resume">Read the resume</NuxtLink>
          </p>
        </div>
      </section>
    </main>
  </div>
</template>
