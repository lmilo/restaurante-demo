export default defineNuxtConfig({
  compatibilityDate: '2026-08-16',
  devtools: { enabled: false },

  modules: ['nuxt-auth-utils'],

  app: {
    head: {
      htmlAttrs: { lang: 'es-CO' },
      title: 'Restaurante Demo',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }]
    }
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
