/**
 * Modo presentación: la app dentro de un marco de /demo usa la sesión de su rol
 * (token firmado, ver docs/API.md §11) y no la cookie que comparte con la página padre.
 *
 * - El token llega una vez en `?demoFrame=` (documento inicial). Se guarda en el estado y en
 *   sessionStorage (clave por marco, con el `name` del iframe) y se quita de la URL: no queda en
 *   el historial ni en el Referer. La query solo vuelve a usarse para el SSE y para una recarga.
 * - Toda petición $fetch lleva la cabecera `x-demo-frame` (las escrituras la exigen).
 * - Un 401 dentro del marco (token vencido o revocado) avisa a /demo para que pida tokens nuevos.
 * - Escucha órdenes de /demo por postMessage (mismo origen): navegar, enfocar o tocar un control.
 *   El control se busca por `data-demo="…"` (estable aunque cambie el copy) y solo si no está, por texto.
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
    const inFrame = window.parent !== window
    const storeKey = inFrame && window.name ? `demoFrame:${window.name}` : null

    // Recarga dentro del marco sin token en la URL (p. ej. F5): vuelve a pedir el documento con él,
    // una sola vez, para que el SSR tenga la sesión del rol
    const stored = storeKey ? readStore(storeKey) : null
    if (!token.value && stored && !new URL(window.location.href).searchParams.has('demoFrame')) {
      const url = new URL(window.location.href)
      url.searchParams.set('demoFrame', stored)
      window.location.replace(url)
      return
    }

    const value = token.value
    if (value) {
      if (storeKey) writeStore(storeKey, value)
      globalThis.$fetch = globalThis.$fetch.create({
        headers: { 'x-demo-frame': value },
        onResponseError({ response }) {
          if (response.status === 401 && inFrame) window.parent.postMessage({ type: 'demo:expired' }, window.location.origin)
        }
      })
      // Fuera de la URL apenas carga: las navegaciones siguientes ya no lo llevan
      router.isReady().then(() => {
        const { demoFrame: _drop, ...query } = router.currentRoute.value.query
        if (_drop !== undefined) void router.replace({ query })
      })
    }

    // Dentro de un marco (también la carta pública, que no lleva token) atiende al /demo del mismo origen
    if (window.parent === window) return
    // El marco imita un dispositivo: sin la barra de scroll de escritorio
    document.documentElement.style.scrollbarWidth = 'none'
    window.addEventListener('message', (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const msg = e.data as { type?: string; to?: string; target?: string; text?: string }
      if (msg?.type === 'demo:navigate' && msg.to) void router.push(msg.to)
      else if (msg?.type === 'demo:click') tap(findTarget(msg, true))
      else if (msg?.type === 'demo:find') spotlight(findTarget(msg, false))
    })
  }
})

function readStore(key: string) {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}
function writeStore(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // Sin sessionStorage el marco pierde su token al recargar y /demo pide uno nuevo
  }
}

const isShown = (el: HTMLElement) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed'

/** Primero por `data-demo`; el texto visible solo es respaldo (un cambio de copy no rompe el guion) */
function findTarget(msg: { target?: string; text?: string }, clickable: boolean): HTMLElement | null {
  if (msg.target) {
    const found = [...document.querySelectorAll<HTMLElement>(`[data-demo="${CSS.escape(msg.target)}"]`)].find(isShown)
    if (found) return found
  }
  return msg.text ? findByText(msg.text, clickable) : null
}

/** Primer elemento visible cuyo texto contiene `text` (sin tildes ni mayúsculas) */
function findByText(text: string, clickable: boolean): HTMLElement | null {
  const wanted = foldText(text)
  const selector = clickable ? 'button, a, [role="button"], [role="tab"]' : 'button, a, li, h2, h3, p, [role="button"]'
  const nodes = [...document.querySelectorAll<HTMLElement>(selector)].filter(isShown)
  return nodes.find((el) => foldText(el.innerText || el.getAttribute('aria-label') || '').includes(wanted)) ?? null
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
  // Con movimiento reducido: sin desplazamiento suave ni pulso, solo el foco donde mirar
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.scrollIntoView({ block: 'center' })
    if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute('tabindex', '-1')
    el.focus({ preventScroll: true })
    return
  }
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
