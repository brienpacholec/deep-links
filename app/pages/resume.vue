<script setup lang="ts">
import { education, jobs, person, skills } from '~/data/resume'

useHead({ title: 'Resume, Brien Pacholec', htmlAttrs: { class: 'paper' } })
useSeoMeta({ ogTitle: 'Resume, Brien Pacholec', ogUrl: 'https://brienpacholec.com/resume' })
</script>

<template>
  <article class="resume">
    <nav><NuxtLink to="/">Fly through it instead</NuxtLink></nav>
    <header>
      <h1>{{ person.name }}</h1>
      <p><a :href="`mailto:${person.email}`">{{ person.email }}</a>, {{ person.place }}</p>
    </header>
    <p class="summary">{{ person.summary }}</p>

    <h2>Experience</h2>
    <section v-for="j in jobs" :key="j.company">
      <h3>{{ j.company }}, {{ j.place }}</h3>
      <div v-for="r in j.roles" :key="r.title" class="role">
        <h4>{{ r.title }} <span>{{ r.dates }}</span></h4>
        <ul><li v-for="p in r.points" :key="p">{{ p }}</li></ul>
      </div>
    </section>

    <h2>Skills</h2>
    <dl>
      <div v-for="[k, v] in skills" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></div>
    </dl>

    <h2>Education</h2>
    <p v-for="e in education" :key="e.school" class="school"><strong>{{ e.degree }}</strong><br>{{ e.school }}, {{ e.date }}</p>
  </article>
</template>
