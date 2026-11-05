import tailwindcss from '@tailwindcss/vite'

// Cabeceras de seguridad para todas las respuestas. /demo enmarca pantallas del
// mismo origen: frame-ancestors 'self' lo permite y bloquea el clickjacking externo.
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
}

// 'unsafe-inline' en script-src: Nuxt escribe en línea window.__NUXT__ (config y payload).
// Un nonce por petición exigiría nuxt-security; lo que sí queda cerrado es cargar
// scripts de otro origen, enmarcar desde fuera y enviar formularios o conexiones a terceros.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join('; ')

export default defineNuxtConfig({
  compatibilityDate: '2026-08-16',
  devtools: { enabled: false },

  modules: ['nuxt-auth-utils', '@nuxt/fonts', '@nuxt/icon'],

  // producto.css: tokens --or-* de Otra Ronda, solo bajo [data-surface="producto"]; plataforma.css: componentes .pf-* del panel del proveedor
  css: ['~/assets/css/main.css', '~/assets/css/producto.css', '~/assets/css/plataforma.css'],

  // Se descargan en build y se sirven desde /_fonts: cero peticiones a Google en producción
  fonts: {
    families: [
      // Par `comal` (_branding/TOKENS.md §Tipografía): Kaushan solo para el logotipo y el título de la carta
      { name: 'Bebas Neue', provider: 'google', weights: [400] },
      { name: 'Kaushan Script', provider: 'google', weights: [400] },
      // Pares de settings.brand.fonts (shared/utils/brand.ts). Fraunces (bistro) y Barlow Condensed (taller)
      // solo pesan si un bar los elige: @nuxt/fonts sirve el @font-face y el navegador baja el archivo al usarlo.
      { name: 'Fraunces', provider: 'google', weights: ['700 800'], styles: ['normal', 'italic'] },
      { name: 'Barlow Condensed', provider: 'google', weights: [700], styles: ['normal'] },
      { name: 'Figtree', provider: 'google', weights: ['400 800'] },
      { name: 'Atkinson Hyperlegible Mono', provider: 'google', weights: ['400 700'] },
      // Marca Otra Ronda (_producto/_branding/TOKENS.md §Tipografía): solo dentro de [data-surface="producto"].
      // Archivo 800 ancho 112 (titulares): @nuxt/fonts 0.14 no sirve el eje wdth, así que se
      // auto-hospeda en public/fonts con su @font-face en producto.css. Figtree es la de arriba.
      { name: 'IBM Plex Mono', provider: 'google', weights: [400, 600], styles: ['normal'] }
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
        { key: 'theme-color', name: 'theme-color', content: '#F5F6F2' }
      ],
      link: [{ key: 'favicon', rel: 'icon', type: 'image/svg+xml', href: '/brand/isotipo.svg' }]
    }
  },

  vite: {
    plugins: [tailwindcss()],
    // Solo dev: deja entrar por un túnel rápido de cloudflared (probar desde el celular fuera de la red local)
    server: { allowedHosts: ['.trycloudflare.com'] }
  },

  runtimeConfig: {
    // La sesión dura un turno completo: la mesera no debe reloguearse en pleno servicio
    session: {
      password: process.env.NUXT_SESSION_PASSWORD || '',
      maxAge: 60 * 60 * 12,
      // Secure solo en producción: en dev el celular entra por http://<ip-lan> y el navegador
      // descartaría una cookie Secure (localhost es la única excepción)
      cookie: { sameSite: 'lax', secure: process.env.NODE_ENV === 'production' }
    },
    // Se decide en runtime con NUXT_DEMO_MODE=true (nunca en el build): por defecto apagado
    demoMode: false,
    // Proxies de confianza delante de la app (NUXT_TRUSTED_PROXY_HOPS=1 en Render); 0 = ignora X-Forwarded-For
    trustedProxyHops: 0,
    defaultTenantSlug: process.env.DEFAULT_TENANT_SLUG || 'demo',
    // Cifra el secreto TOTP del panel de proveedor; se llena con NUXT_PLATFORM_SECRET_KEY (32 bytes en base64)
    platformSecretKey: '',
    // Archivos subidos (logo). Con NUXT_S3_* usa el bucket S3/R2; en dev, sin ellas, usa .data/uploads
    s3: { endpoint: '', bucket: '', accessKeyId: '', secretAccessKey: '', region: 'auto' },
    // Landing de Otra Ronda (/). Se cambian en runtime con NUXT_PUBLIC_*
    public: {
      // Dominio objetivo (aún sin comprar): canonical, og:url y og:image
      siteUrl: 'https://otraronda.co',
      // Solo dígitos con indicativo; el enlace es wa.me/<número>
      contactWhatsapp: '573147450082',
      // Aún no existe: vacío = la landing no muestra la línea del correo
      contactEmail: ''
    }
  },

  // Compatibilidad local: un .env viejo con DEMO_MODE=true sigue activando /demo en `nuxt dev`
  $development: {
    runtimeConfig: { demoMode: process.env.DEMO_MODE === 'true' }
  },

  routeRules: {
    '/**': { headers: SECURITY_HEADERS }
  },

  // CSP solo en producción: en desarrollo Vite inyecta scripts y abre el websocket de HMR
  $production: {
    routeRules: {
      '/**': {
        headers: {
          ...SECURITY_HEADERS,
          'Content-Security-Policy': CSP,
          'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
        }
      }
    }
  }
})
