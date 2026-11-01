import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-08-16',
  devtools: { enabled: false },

  modules: ['nuxt-auth-utils', '@nuxt/fonts', '@nuxt/icon'],

  css: ['~/assets/css/main.css'],

  // Se descargan en build y se sirven desde /_fonts: cero peticiones a Google en producción
  fonts: {
    families: [
      { name: 'Young Serif', provider: 'google', weights: [400] },
      { name: 'Atkinson Hyperlegible Next', provider: 'google', weights: ['400 800'] },
      { name: 'Atkinson Hyperlegible Mono', provider: 'google', weights: ['400 700'] }
    ]
  },

  // Lucide desde @iconify-json/lucide, empaquetado en el servidor: sin CDN ni API de Iconify
  icon: {
    mode: 'svg',
    serverBundle: { collections: ['lucide'] },
    clientBundle: { scan: true },
    fallbackToApi: false,
    size: '20px'
  },

  app: {
    head: {
      htmlAttrs: { lang: 'es-CO' },
      title: 'Comal Azul',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#F6F5F3' }
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/brand/isotipo.svg' }]
    }
  },

  vite: {
    plugins: [tailwindcss()]
  },

  runtimeConfig: {
    // La sesión dura un turno completo: la mesera no debe reloguearse en pleno servicio
    session: {
      password: process.env.NUXT_SESSION_PASSWORD || '',
      maxAge: 60 * 60 * 12
    },
    demoMode: process.env.DEMO_MODE === 'true',
    defaultTenantSlug: process.env.DEFAULT_TENANT_SLUG || 'demo'
  }
})
