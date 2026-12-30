export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  css: ['@fontsource-variable/archivo/wdth.css', '~/assets/main.css'],
  nitro: { prerender: { routes: ['/', '/resume'] } },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Brien Pacholec, search engineer',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Elastic Certified Engineer building and operating search at scale. One search, from the cosmic web down to a single result.' },
        { name: 'theme-color', content: '#000000' },
      ],
    },
  },
})
