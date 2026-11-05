<script setup lang="ts">
/**
 * Raíz de la app. Tres destinos (decidido el 2026-11-05):
 *  1. con sesión → la pantalla de su rol (homeFor);
 *  2. sin sesión pero con este navegador autorizado como equipo de un bar (cookies `device*`) → /login;
 *  3. sin sesión y sin equipo → la landing de Otra Ronda (superficie del PRODUCTO: solo tokens --or-*).
 * Las cookies de dispositivo son httpOnly: solo se ven en la petición SSR, por eso la decisión se toma ahí
 * y nada en la app enlaza a «/» con navegación del lado del cliente (el «Entrar» de la landing es un <a> normal).
 */
definePageMeta({ layout: false })

const { loggedIn, user } = useUserSession()
if (loggedIn.value && user.value) {
  await navigateTo(homeFor(user.value.role), { replace: true })
} else if (import.meta.server && hasDeviceCookie(useRequestHeaders(['cookie']).cookie)) {
  await navigateTo('/login', { replace: true })
}

const config = useRuntimeConfig().public
const siteUrl = String(config.siteUrl).replace(/\/$/, '')
const whatsapp = String(config.contactWhatsapp).replace(/\D/g, '')
const email = String(config.contactEmail || '').trim()

// +57 314 745 0082 (celular colombiano); cualquier otro formato se muestra tal cual con «+»
const whatsappText = /^57\d{10}$/.test(whatsapp)
  ? `+57 ${whatsapp.slice(2, 5)} ${whatsapp.slice(5, 8)} ${whatsapp.slice(8)}`
  : `+${whatsapp}`
const waLink = (text: string) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`
const demoLink = waLink('Hola, quiero ver Otra Ronda en mi bar.')

// Precios: una sola fuente (shared/utils/pricing.ts). Formato de la landing: $99.000
const price = (n: number) => `$${formatNumber(n)}`
const loose = LIST_PRICES.base + LIST_PRICES.qrOrdering + LIST_PRICES.cashier
const saving = loose - LIST_PRICES.all

const plans = [
  {
    key: 'comandas',
    name: 'Comandas',
    amount: LIST_PRICES.base,
    prefix: '',
    lead: 'La base. Todo lo que necesitas para que el pedido llegue solo.',
    items: [
      'Mesas y pedidos desde el celular de la mesera',
      'Pantallas de barra y de cocina, con cronómetro y aviso de demora',
      'Carta con fotos, modificadores y agotados',
      'Equipo con PIN y equipos autorizados',
      'Tablero de tiempos',
      'Carta pública para tu Instagram y la puerta'
    ],
    recommended: false
  },
  {
    key: 'qr',
    name: 'Pedido QR',
    amount: LIST_PRICES.qrOrdering,
    prefix: '+',
    lead: 'Se suma a Comandas. La mesa pide la segunda ronda sin esperar a nadie.',
    items: [
      'Un QR por mesa: el cliente pide desde su celular',
      'El pedido entra solo a barra o cocina',
      'Opción de aceptar solo mesas que la mesera ya abrió',
      'Hoja de QR lista para imprimir'
    ],
    recommended: false
  },
  {
    key: 'caja',
    name: 'Caja',
    amount: LIST_PRICES.cashier,
    prefix: '+',
    lead: 'Se suma a Comandas. Si ya cobras con otro sistema, no la necesitas.',
    items: [
      'Cobros, cuenta dividida y propina',
      'Bre-B y turnos con cierre de caja',
      'Pedir la cuenta desde la mesa',
      'Montos en el tablero'
    ],
    recommended: false
  },
  {
    key: 'todo',
    name: 'Todo',
    amount: LIST_PRICES.all,
    prefix: '',
    lead: `Comandas, Pedido QR y Caja. Suelto saldría ${price(loose)}: ahorras ${price(saving)} al mes.`,
    items: ['Todo lo de Comandas', 'Todo lo de Pedido QR', 'Todo lo de Caja'],
    recommended: true
  }
]

const planLink = (name: string) => waLink(`Hola, quiero ver Otra Ronda (${name}) en mi bar.`)

// Copiar el número: el portapapeles puede no estar disponible (http sin localhost, permisos): en ese caso queda seleccionable
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
async function copyNumber() {
  try {
    await navigator.clipboard.writeText(whatsappText)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 2400)
  } catch {
    copied.value = false
  }
}
onBeforeUnmount(() => clearTimeout(copiedTimer))

useProductSurface('Comandas y pedido QR para bares')
const TITLE = 'Otra Ronda · Comandas y pedido QR para bares'
const DESCRIPTION = 'Tu mesera manda el pedido desde la mesa o el cliente lo pide con el QR, y la barra y la cocina lo ven al instante. Va al lado de tu POS. Instalamos en tu bar.'
useSeoMeta({
  title: TITLE,
  description: DESCRIPTION,
  ogTitle: TITLE,
  ogDescription: DESCRIPTION,
  ogImage: `${siteUrl}/landing/og.png`,
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: 'Otra Ronda: el pedido llega solo.',
  ogLocale: 'es_CO',
  ogType: 'website',
  ogUrl: `${siteUrl}/`,
  ogSiteName: 'Otra Ronda',
  twitterCard: 'summary_large_image',
  twitterTitle: TITLE,
  twitterDescription: DESCRIPTION,
  twitterImage: `${siteUrl}/landing/og.png`
})

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Otra Ronda',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  inLanguage: 'es-CO',
  url: `${siteUrl}/`,
  description: DESCRIPTION,
  offers: {
    '@type': 'Offer',
    price: String(LIST_PRICES.base),
    priceCurrency: 'COP',
    description: 'Desde, por local y por mes, IVA incluido',
    priceSpecification: { '@type': 'UnitPriceSpecification', price: LIST_PRICES.base, priceCurrency: 'COP', unitText: 'MONTH', valueAddedTaxIncluded: true }
  }
}
useHead({
  link: [
    { rel: 'canonical', href: `${siteUrl}/` },
    { rel: 'preload', href: '/fonts/archivo-800-w112-latin.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' }
  ],
  // El fondo de <html> cubre el rebote de scroll; el resto lo pinta el contenedor data-surface
  htmlAttrs: { lang: 'es-CO', style: 'background:#F7F5F0' },
  script: [{ type: 'application/ld+json', innerHTML: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }]
})
</script>

<template>
  <div data-surface="producto" class="l-root">
    <a href="#contenido" class="l-skip">Saltar al contenido</a>

    <header class="l-header">
      <div class="l-wrap l-header__in">
        <a href="/" class="l-header__logo" aria-label="Otra Ronda, inicio">
          <img src="/otra-ronda/logo.svg" alt="" width="182" height="32">
        </a>
        <nav class="l-header__nav" aria-label="Principal">
          <a href="#precios" class="l-navlink">Precios</a>
          <!-- Enlace normal a propósito: recarga completa, así /login resuelve el bar desde cero -->
          <a href="/login" class="l-navlink l-navlink--quiet">Entrar</a>
        </nav>
      </div>
    </header>

    <main id="contenido">
      <!-- 1 · Hero -->
      <section class="l-wrap l-hero" aria-labelledby="hero-title">
        <div class="l-hero__text">
          <p class="or-label l-muted">Comandas y pedido QR para bares</p>
          <h1 id="hero-title" class="or-display l-hero__title">El pedido llega solo.</h1>
          <p class="l-lead">Tu mesera lo manda desde la mesa o el cliente lo pide con el QR, y la barra lo ve al instante. Sin cambiar tu POS.</p>
          <div class="l-actions">
            <a :href="demoLink" class="l-btn l-btn--primary" target="_blank" rel="noopener">Agenda una demo en tu bar</a>
            <a href="#precios" class="l-btn l-btn--secondary">Ver precios</a>
          </div>
          <p class="l-small l-muted">Instalamos en tu local y nos quedamos un turno con tu equipo.</p>
        </div>

        <div class="l-hero__ticket">
          <!-- Tiquete dibujado: aparece una sola vez (sin movimiento con prefers-reduced-motion) -->
          <figure class="l-ticketwrap" aria-label="Ejemplo de pedido: Mesa 7, 2 Club Colombia y 1 Picada, 21:42">
            <div class="or-tiquete l-ticket">
              <div class="l-ticket__head or-label">
                <span>Mesa 7</span>
                <span class="or-mono l-tnum">21:42</span>
              </div>
              <hr class="or-corte">
              <ul class="l-ticket__lines">
                <li><span class="or-mono l-tnum">2 ×</span> <span>Club Colombia</span> <span class="l-tag or-label">Barra</span></li>
                <li><span class="or-mono l-tnum">1 ×</span> <span>Picada</span> <span class="l-tag or-label">Cocina</span></li>
              </ul>
              <hr class="or-corte">
              <p class="l-ticket__foot or-label">Llegó solo</p>
            </div>
          </figure>
        </div>
      </section>

      <!-- 2 · El sábado sin Otra Ronda -->
      <section class="l-band l-band--soft" aria-labelledby="sabado-title">
        <div class="l-wrap">
          <p class="or-label l-muted">El sábado sin Otra Ronda</p>
          <h2 id="sabado-title" class="or-display l-h2 l-sr">El sábado sin Otra Ronda</h2>
          <figure class="l-quote">
            <blockquote>
              <p>Un sábado la mesera hace cuarenta viajes a la barra con la libreta. El barman no le entiende la letra, la picada de la 7 termina en la 9 y una mesa se cansa de esperar y se va. Yo me entero el domingo, cuando ya no hay nada que hacer.</p>
            </blockquote>
            <figcaption class="or-label l-muted">Lo que se oye en la barra un domingo</figcaption>
          </figure>
          <ul class="l-pains" role="list">
            <li>
              <h3 class="l-h3">Viajes</h3>
              <p>La mesera manda el pedido desde la mesa. Barra y cocina lo ven en su pantalla al instante.</p>
            </li>
            <li>
              <h3 class="l-h3">Letra y olvidos</h3>
              <p>El pedido llega escrito, con notas, modificadores y alergias resaltadas.</p>
            </li>
            <li>
              <h3 class="l-h3">Esperas que nadie ve</h3>
              <p>Cada pedido lleva cronómetro: se pone amarillo, luego rojo, y avisa a la mesera.</p>
            </li>
          </ul>
        </div>
      </section>

      <!-- 3 · Cómo llega un pedido -->
      <section id="como" class="l-wrap l-section" aria-labelledby="como-title">
        <p class="or-label l-muted">Cómo llega un pedido</p>
        <h2 id="como-title" class="or-display l-h2">De la mesa a la barra, sin que nadie corra.</h2>
        <ol class="l-steps" role="list">
          <li class="l-step">
            <p class="l-step__n or-mono l-tnum" aria-hidden="true">01</p>
            <h3 class="l-h3">La mesera lo pide desde la mesa</h3>
            <p>Toca lo que pidió el cliente y revisa antes de enviar. Si tienes Pedido QR, también lo puede pedir la mesa desde su celular.</p>
            <div class="l-frame l-frame--phone">
              <img src="/landing/mesera-pedido.webp" width="390" height="844" loading="lazy" decoding="async" alt="Celular de la mesera con la carta de la Mesa 2: cerveza nacional, michelada y nachos en el pedido, y el botón «Revisar y enviar» con el total de 4 productos.">
            </div>
          </li>
          <li class="l-step">
            <p class="l-step__n or-mono l-tnum" aria-hidden="true">02</p>
            <h3 class="l-h3">Suena en la barra o en la cocina</h3>
            <p>El pedido aparece al instante en la pantalla de la estación: mesa, quién lo tomó y un cronómetro que cuenta desde que llegó.</p>
            <div class="l-frame l-frame--screen">
              <img src="/landing/barra.webp" width="460" height="542" loading="lazy" decoding="async" alt="Pantalla de barra con el ticket de la Mesa 2 a tiempo, tomado por Camila: 2 cervezas nacionales, 1 michelada y 1 nachos, y el listado all-day con los mismos productos.">
            </div>
          </li>
          <li class="l-step">
            <p class="l-step__n or-mono l-tnum" aria-hidden="true">03</p>
            <h3 class="l-h3">Sale y se marca</h3>
            <p>Cuando sale, la mesera lo marca como recogido. La mesa se ve ocupada y cada pedido queda con mesa, mesera y hora.</p>
            <div class="l-frame l-frame--phone">
              <img src="/landing/mesera-enviado.webp" width="390" height="844" loading="lazy" decoding="async" alt="Celular de la mesera con el mapa de mesas: la Mesa 2 aparece ocupada y abajo el aviso «Pedido enviado».">
            </div>
          </li>
        </ol>
      </section>

      <!-- 4 · La única banda oscura -->
      <section class="l-dark" data-surface="producto" data-theme="dark" aria-labelledby="pos-title">
        <div class="l-wrap l-dark__in">
          <div>
            <p class="or-label l-muted">Al lado, no encima</p>
            <h2 id="pos-title" class="or-display l-h2">Va al lado de tu POS.</h2>
            <p class="l-lead l-lead--dark">No te pedimos que cambies cómo cobras. Otra Ronda se encarga del pedido, del salón a la barra; lo demás sigue como hoy.</p>
          </div>
          <div class="l-dark__lists">
            <div>
              <h3 class="or-label l-muted">Lo que no cambia en tu bar</h3>
              <ul class="l-checks" role="list">
                <li><Icon name="lucide:check" aria-hidden="true" /> Tu POS o tu caja registradora</li>
                <li><Icon name="lucide:check" aria-hidden="true" /> Tu datáfono y tu forma de cobrar</li>
                <li><Icon name="lucide:check" aria-hidden="true" /> La facturación electrónica de tu contador</li>
                <li><Icon name="lucide:check" aria-hidden="true" /> Tus precios y tu equipo de siempre</li>
              </ul>
            </div>
            <div>
              <h3 class="or-label l-muted">Lo que sí hacemos nosotros</h3>
              <ul class="l-checks" role="list">
                <li><Icon name="lucide:plus" aria-hidden="true" /> Vamos a tu local y lo dejamos andando</li>
                <li><Icon name="lucide:plus" aria-hidden="true" /> Montamos tu carta, tus mesas y tus QR</li>
                <li><Icon name="lucide:plus" aria-hidden="true" /> Nos quedamos un turno con tu equipo trabajando</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <!-- 5 · Precios -->
      <section id="precios" class="l-band l-band--soft" aria-labelledby="precios-title">
        <div class="l-wrap">
          <p class="or-label l-muted">Precios</p>
          <h2 id="precios-title" class="or-display l-h2">Una base y los módulos que necesites.</h2>
          <p class="l-lead l-lead--narrow">Por local y por mes, en pesos colombianos, con IVA incluido. No cobramos por mesera, por mesa ni por pantalla.</p>

          <ul class="l-plans" role="list">
            <li v-for="plan in plans" :key="plan.key" class="l-plan">
              <article class="or-tiquete l-plancard" :class="{ 'l-plancard--rec': plan.recommended }" :aria-labelledby="`plan-${plan.key}`">
                <header class="l-plancard__head">
                  <h3 :id="`plan-${plan.key}`" class="or-label">{{ plan.name }}</h3>
                  <span v-if="plan.recommended" class="l-seal or-label">+1 recomendado</span>
                </header>
                <p class="l-price">
                  <span class="l-price__n or-mono l-tnum">{{ plan.prefix }}{{ price(plan.amount) }}</span>
                  <span class="or-mono l-price__u">/mes</span>
                </p>
                <p class="l-plancard__lead">{{ plan.lead }}</p>
                <hr class="or-corte">
                <ul class="l-list" role="list">
                  <li v-for="item in plan.items" :key="item"><Icon name="lucide:check" aria-hidden="true" /> <span>{{ item }}</span></li>
                </ul>
                <a :href="planLink(plan.name)" class="l-btn l-plancard__btn" :class="plan.recommended ? 'l-btn--primary' : 'l-btn--secondary'" target="_blank" rel="noopener">
                  Agenda una demo<span class="l-sr"> del plan {{ plan.name }}</span>
                </a>
              </article>
            </li>
          </ul>

          <div class="l-install">
            <div>
              <h3 class="or-label">Instalación</h3>
              <p class="l-price l-price--inline">
                <span class="l-price__n or-mono l-tnum">{{ price(LIST_PRICES.installation) }}</span>
                <span class="or-mono l-price__u">pago único</span>
              </p>
            </div>
            <ul class="l-list l-list--cols" role="list">
              <li><Icon name="lucide:check" aria-hidden="true" /> <span>Una visita de montaje y un turno de acompañamiento con tu equipo</span></li>
              <li><Icon name="lucide:check" aria-hidden="true" /> <span>Carta, mesas, estaciones y equipo montados por nosotros</span></li>
              <li><Icon name="lucide:check" aria-hidden="true" /> <span>QR impresos y pegados, equipos autorizados</span></li>
              <li><Icon name="lucide:check" aria-hidden="true" /> <span>Hasta 30 mesas y un piso; si es más grande, se cotiza</span></li>
            </ul>
          </div>
          <p class="l-small l-muted l-fine">Sin permanencia en el pago mensual. Pagando el año, son 10 mensualidades por 12 meses. La tablet o el TV de la barra y los celulares los pones tú; te damos la lista de equipos recomendados.</p>
        </div>
      </section>

      <!-- 7 · Contacto -->
      <section id="contacto" class="l-wrap l-section l-contact" aria-labelledby="contacto-title">
        <p class="or-label l-muted">Contacto</p>
        <h2 id="contacto-title" class="or-display l-h2">Lo vemos en tu bar.</h2>
        <p class="l-lead l-lead--narrow">Escríbenos por WhatsApp y agendamos una demo en tu local, en hora de servicio, con tu equipo.</p>
        <div class="l-actions">
          <a :href="demoLink" class="l-btn l-btn--primary" target="_blank" rel="noopener">Agenda una demo en tu bar</a>
        </div>

        <dl class="l-contact__lines">
          <div class="l-contact__row">
            <dt class="or-label l-muted">WhatsApp</dt>
            <dd>
              <span class="or-mono l-tnum l-contact__val" translate="no">{{ whatsappText }}</span>
              <button type="button" class="l-copy" @click="copyNumber">
                <Icon :name="copied ? 'lucide:check' : 'lucide:copy'" aria-hidden="true" />
                {{ copied ? 'Copiado' : 'Copiar número' }}
              </button>
              <span class="l-sr" role="status" aria-live="polite">{{ copied ? 'Número copiado' : '' }}</span>
            </dd>
          </div>
          <div v-if="email" class="l-contact__row">
            <dt class="or-label l-muted">Correo</dt>
            <dd><a :href="`mailto:${email}`" class="or-mono l-contact__val l-link">{{ email }}</a></dd>
          </div>
        </dl>
        <p class="or-mono l-small l-muted l-made">Hecho en Medellín</p>
      </section>
    </main>

    <footer class="l-footer">
      <div class="l-wrap l-footer__in">
        <p class="l-footer__sign or-mono"><ProductoIsotipo class="h-4 text-[var(--or-accent)]" /> OTRA RONDA</p>
        <a href="/login" class="l-navlink l-navlink--quiet">Entrar</a>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* Landing de Otra Ronda. Solo tokens --or-*. Retícula (LAYOUT.md): 12 columnas, máx. 1120, gutter 24;
   en celular 4 columnas con 16 px de margen. Secciones separadas por 72 px (escritorio) o 48 (celular). */
.l-root {
  --l-gap-section: 48px;
  --l-gutter: 16px;
  min-height: 100dvh;
  font-size: var(--or-text-body);
  line-height: 1.55;
  overflow-x: clip;
}
@media (min-width: 768px) {
  .l-root { --l-gap-section: 72px; --l-gutter: 24px; }
}
.l-wrap { width: 100%; max-width: calc(1120px + 2 * var(--l-gutter)); margin-inline: auto; padding-inline: var(--l-gutter); }
.l-section { padding-block: var(--l-gap-section); }
.l-band { padding-block: var(--l-gap-section); }
.l-band--soft { background: var(--or-bg-2); }
.l-muted { color: var(--or-fg-muted); }
.l-small { font-size: 0.9375rem; }
.l-tnum { font-variant-numeric: tabular-nums; }
.l-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.l-skip { position: absolute; left: 8px; top: -64px; z-index: 10; background: var(--or-fg); color: var(--or-bg); padding: 12px 16px; border-radius: var(--or-radius-sm); }
.l-skip:focus { top: 8px; }

/* Encabezado */
.l-header__in { display: flex; align-items: center; justify-content: space-between; min-height: 72px; gap: 16px; }
.l-header__logo { display: inline-flex; min-height: 48px; align-items: center; border-radius: var(--or-radius-sm); }
.l-header__logo img { height: 32px; width: auto; display: block; }
.l-header__nav { display: flex; align-items: center; gap: 4px; }
.l-navlink { display: inline-flex; align-items: center; min-height: 48px; padding-inline: 12px; font-weight: 600; font-size: 0.9375rem; color: var(--or-fg); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; text-decoration-color: transparent; border-radius: var(--or-radius-sm); }
.l-navlink:hover { text-decoration-color: currentColor; }
.l-navlink--quiet { color: var(--or-fg-2); font-weight: 400; }

/* Tipos */
.l-hero__title { font-size: var(--or-text-hero); line-height: 0.98; margin: 16px 0 0; }
.l-h2 { font-size: var(--or-text-h2); line-height: 1.08; margin: 12px 0 0; max-width: 20ch; }
.l-h3 { font-size: var(--or-text-h3); line-height: 1.2; font-weight: 700; margin: 0; }
.l-lead { font-size: var(--or-text-lead); line-height: 1.5; color: var(--or-fg-2); max-width: 36ch; margin-top: 20px; }
.l-lead--narrow { max-width: 56ch; }
.l-lead--dark { color: var(--or-fg-2); max-width: 44ch; }
.l-link { color: var(--or-accent); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }

/* Botones: 48 px de alto, radio 4 */
.l-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 28px; }
.l-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 22px; border-radius: var(--or-radius-sm); font-weight: 600; font-size: 1rem; line-height: 1.2; text-align: center; text-decoration: none; transition: background-color 120ms ease; }
.l-btn--primary { background: var(--or-accent); color: var(--or-on-accent); }
.l-btn--primary:hover { background: var(--or-accent-hover); }
.l-btn--secondary { background: transparent; color: var(--or-fg); border: 1.5px solid var(--or-control-border); }
.l-btn--secondary:hover { background: var(--or-accent-soft); }
@media (max-width: 479px) {
  .l-actions .l-btn { width: 100%; }
}

/* Hero */
.l-hero { display: grid; gap: 40px; padding-block: 24px var(--l-gap-section); align-items: center; }
.l-hero__text .l-small { margin-top: 20px; }
@media (min-width: 900px) {
  .l-hero { grid-template-columns: repeat(12, minmax(0, 1fr)); column-gap: 24px; padding-top: 56px; }
  .l-hero__text { grid-column: 1 / span 7; }
  .l-hero__ticket { grid-column: 9 / span 4; }
}
.l-hero__ticket { display: flex; justify-content: center; }

.l-ticketwrap { margin: 0; width: min(100%, 320px); filter: drop-shadow(0 1px 0 rgb(24 24 27 / 0.06)) drop-shadow(0 12px 18px rgb(24 24 27 / 0.16)); }
.l-ticket { background: var(--or-blanco); padding: 20px 20px 4px; animation: l-llega 220ms cubic-bezier(0.22, 1, 0.36, 1) 250ms both; }
.l-ticket__head { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 14px; color: var(--or-fg); font-size: 0.9375rem; }
.l-ticket__lines { list-style: none; margin: 0; padding: 14px 0; display: grid; gap: 10px; font-size: 1.125rem; font-weight: 600; }
.l-ticket__lines li { display: flex; align-items: baseline; gap: 10px; }
.l-ticket__lines li .l-tag { margin-left: auto; }
.l-tag { font-size: 0.75rem; color: var(--or-fg-muted); }
.l-ticket__foot { padding-top: 14px; color: var(--or-fg-muted); }
@keyframes l-llega {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .l-ticket { animation: none; }
}

/* 2 · Sábado */
.l-quote { margin: 32px 0 0; max-width: 62ch; border-left: 4px solid var(--or-fg); padding-left: 20px; }
.l-quote blockquote { margin: 0; }
.l-quote p { font-size: clamp(1.375rem, 1.6vw + 1rem, 1.875rem); line-height: 1.35; font-weight: 600; }
.l-quote figcaption { margin-top: 16px; }
.l-pains { list-style: none; margin: 40px 0 0; padding: 0; display: grid; gap: 28px; }
.l-pains li { border-top: 1.5px dashed var(--or-rule); padding-top: 16px; }
.l-pains p { margin-top: 8px; color: var(--or-fg-2); }
@media (min-width: 768px) {
  .l-pains { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; margin-top: 56px; }
}

/* 3 · Pasos */
.l-steps { list-style: none; margin: 40px 0 0; padding: 0; display: grid; gap: 56px; }
.l-step { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
.l-step p:not(.l-step__n) { color: var(--or-fg-2); max-width: 36ch; }
.l-step__n { font-size: 0.9375rem; font-weight: 600; letter-spacing: var(--or-tracking-label); color: var(--or-fg-muted); margin: 0; }
@media (min-width: 900px) {
  .l-steps { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
}
/* Marcos sencillos dibujados con CSS: sin mockups de marcas */
.l-frame { margin-top: 14px; background: var(--or-tinta); box-shadow: var(--or-shadow-papel); overflow: hidden; }
.l-frame img { display: block; width: 100%; height: auto; }
.l-frame--phone { width: min(100%, 232px); border: 7px solid var(--or-tinta); border-radius: 28px; }
.l-frame--phone img { border-radius: 21px; }
.l-frame--screen { width: min(100%, 304px); border: 6px solid var(--or-tinta); border-radius: 14px; }
.l-frame--screen img { border-radius: 8px; }

/* 4 · Banda oscura (la única): hereda los tokens oscuros de [data-theme=dark] */
.l-dark { padding-block: var(--l-gap-section); }
.l-dark__in { display: grid; gap: 40px; }
@media (min-width: 900px) {
  .l-dark__in { grid-template-columns: 5fr 7fr; column-gap: 48px; align-items: start; }
}
.l-dark__lists { display: grid; gap: 32px; }
@media (min-width: 600px) {
  .l-dark__lists { grid-template-columns: 1fr 1fr; }
}
.l-checks { list-style: none; margin: 16px 0 0; padding: 0; display: grid; gap: 14px; }
.l-checks li, .l-list li { display: flex; gap: 10px; align-items: flex-start; }
.l-checks :deep(svg), .l-list :deep(svg) { flex: none; margin-top: 0.28em; width: 18px; height: 18px; color: var(--or-accent); }
.l-checks li { color: var(--or-fg); }

/* 5 · Precios */
.l-plans { list-style: none; margin: 40px 0 0; padding: 0; display: grid; gap: 24px; }
@media (min-width: 640px) {
  .l-plans { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1040px) {
  .l-plans { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
.l-plan { display: flex; filter: drop-shadow(0 1px 0 rgb(24 24 27 / 0.06)) drop-shadow(0 10px 14px rgb(24 24 27 / 0.12)); }
.l-plancard { background: var(--or-blanco); width: 100%; padding: 24px 22px 8px; display: flex; flex-direction: column; gap: 12px; }
.l-plancard__head { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 28px; }
.l-seal { background: var(--or-carbon-50); color: var(--or-carbon); padding: 4px 8px; border-radius: var(--or-radius-sm); font-size: 0.75rem; white-space: nowrap; }
.l-price { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; margin: 0; }
.l-price__n { font-size: 2.125rem; font-weight: 600; line-height: 1.05; letter-spacing: -0.02em; color: var(--or-fg); }
.l-price__u { font-size: 0.875rem; color: var(--or-fg-muted); }
.l-plancard__lead { font-size: 0.9375rem; color: var(--or-fg-2); min-height: 3.1em; }
.l-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; font-size: 0.9375rem; }
.l-plancard .l-list { padding-top: 4px; flex: 1; }
.l-plancard__btn { margin: 8px 0 16px; }
.l-install { margin-top: 40px; display: grid; gap: 24px; padding-top: 28px; border-top: 1.5px dashed var(--or-rule); }
.l-price--inline { margin-top: 8px; }
.l-list--cols { font-size: 1rem; }
@media (min-width: 900px) {
  .l-install { grid-template-columns: 4fr 8fr; column-gap: 24px; }
  .l-list--cols { grid-template-columns: 1fr 1fr; gap: 12px 32px; }
}
.l-fine { margin-top: 24px; max-width: 70ch; }

/* 7 · Contacto */
.l-contact__lines { margin: 40px 0 0; display: grid; gap: 16px; max-width: 560px; }
.l-contact__row { display: grid; gap: 6px; padding-bottom: 16px; border-bottom: 1.5px dashed var(--or-rule); }
.l-contact__row dd { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.l-contact__val { font-size: 1.25rem; font-weight: 600; user-select: all; overflow-wrap: anywhere; }
.l-copy { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; background: transparent; color: var(--or-fg); border: 1.5px solid var(--or-control-border); border-radius: var(--or-radius-sm); font: inherit; font-size: 0.9375rem; font-weight: 600; cursor: pointer; }
.l-copy:hover { background: var(--or-accent-soft); }
.l-copy :deep(svg) { width: 18px; height: 18px; }
.l-made { margin-top: 32px; }

/* Pie */
.l-footer { border-top: 1.5px dashed var(--or-rule); }
.l-footer__in { display: flex; justify-content: space-between; align-items: center; min-height: 80px; gap: 16px; }
.l-footer__sign { display: inline-flex; align-items: center; gap: 8px; margin: 0; font-size: 0.75rem; letter-spacing: var(--or-tracking-label); color: var(--or-fg-muted); }
</style>
