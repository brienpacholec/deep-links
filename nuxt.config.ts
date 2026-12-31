const about = 'Elastic Certified Engineer building and operating search at scale. One search, from the cosmic web down to a single result.'
const site = 'https://brienpacholec.com'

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
        { name: 'description', content: about },
        { name: 'theme-color', content: '#000000' },
        // the preview when the link is shared. The address of the picture has to be a full one.
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'Brien Pacholec' },
        { property: 'og:url', content: `${site}/` },
        { property: 'og:title', content: 'Brien Pacholec, search engineer' },
        { property: 'og:description', content: about },
        { property: 'og:image', content: `${site}/share.jpg` },
        { property: 'og:image:type', content: 'image/jpeg' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: 'A black hole. Inside it: 1 result found, Brien Pacholec, Elastic Certified search engineer.' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
    },
  },
})
