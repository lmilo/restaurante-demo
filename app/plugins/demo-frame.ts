/**
 * Modo presentación: la app dentro de un marco de /demo usa la sesión de su rol
 * (token en `?demoFrame=`, ver server/utils/demoFrame.ts) y no la cookie que
 * comparte con la página padre.
 *
 * - Toda petición $fetch lleva la cabecera `x-demo-frame` (useApi, useUserSession).
 * - Cada navegación conserva `?demoFrame=`: una recarga (p. ej. tras `demo.reset`) sigue en su rol.
 * - Escucha órdenes de /demo por postMessage (mismo origen): navegar, enfocar o tocar un texto.
 */
export default defineNuxtPlugin({
  name: 'demo-frame',
  enforce: 'pre',
  setup() {
    const token = useDemoFrame()
    if (!token.value) {
      const fromUrl = useRequestURL().searchParams.get('demoFrame')
      if (fromUrl) token.value = fromUrl
    }
    if (import.meta.server) return
    const router = useRouter()
    const value = token.value
    if (value) {
      globalThis.$fetch = globalThis.$fetch.create({ headers: { 'x-demo-frame': value } })
      router.beforeEach((to) => {
        if (to.query.demoFrame !== value) return { ...to, query: { ...to.query, demoFrame: value } }
      })
    }

    // Dentro de un marco (también la carta pública, que no lleva token) atiende al /demo del mismo origen
    if (window.parent === window) return
    window.addEventListener('message', (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const msg = e.data as { type?: string; to?: string; text?: string }
      if (msg?.type === 'demo:navigate' && msg.to) void router.push(msg.to)
      else if (msg?.type === 'demo:click' && msg.text) tap(findByText(msg.text, true))
      else if (msg?.type === 'demo:find' && msg.text) spotlight(findByText(msg.text, false))
    })
  }
})

/** Primer elemento visible cuyo texto contiene `text` (sin tildes ni mayúsculas) */
function findByText(text: string, clickable: boolean): HTMLElement | null {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const wanted = fold(text)
  const selector = clickable ? 'button, a, [role="button"], [role="tab"]' : 'button, a, li, h2, h3, p, [role="button"]'
  const nodes = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.offsetParent !== null)
  return nodes.find((el) => fold(el.innerText || el.getAttribute('aria-label') || '').includes(wanted)) ?? null
}

/** Toque completo: las pestañas de reka-ui se activan con pointerdown/mousedown, no con click */
function tap(el: HTMLElement | null) {
  if (!el) return
  el.scrollIntoView({ block: 'nearest' })
  const opts = { bubbles: true, cancelable: true, button: 0 }
  el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse' }))
  el.dispatchEvent(new MouseEvent('mousedown', opts))
  el.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerType: 'mouse' }))
  el.dispatchEvent(new MouseEvent('mouseup', opts))
  el.click()
}

function spotlight(el: HTMLElement | null) {
  if (!el) return
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.animate(
    [
      { boxShadow: '0 0 0 0 rgba(242, 178, 51, 0)' },
      { boxShadow: '0 0 0 6px rgba(242, 178, 51, .9)' },
      { boxShadow: '0 0 0 0 rgba(242, 178, 51, 0)' }
    ],
    { duration: 1400, iterations: 2, easing: 'ease-out' }
  )
}
