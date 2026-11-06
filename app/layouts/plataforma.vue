<script setup lang="ts">
/**
 * Layout del panel del proveedor (/plataforma): superficie del PRODUCTO (Otra Ronda), solo tokens --or-*.
 * Barra lateral de 240 px (Bares · Planes · Cobros · Equipos), contenido de máx. 1280 px; en celular la
 * barra lateral pasa a una barra superior con menú. No carga la marca de ningún bar.
 */
const route = useRoute()
const { api, me } = usePlatformApi()

const NAV = [
  { to: '/plataforma', label: 'Bares', icon: 'lucide:store', match: (p: string) => p === '/plataforma' || p.startsWith('/plataforma/bares') },
  { to: '/plataforma/planes', label: 'Planes', icon: 'lucide:tag', match: (p: string) => p.startsWith('/plataforma/planes') },
  { to: '/plataforma/cobros', label: 'Cobros', icon: 'lucide:receipt', match: (p: string) => p.startsWith('/plataforma/cobros') },
  { to: '/plataforma/equipos', label: 'Equipos', icon: 'lucide:tablet-smartphone', match: (p: string) => p.startsWith('/plataforma/equipos') }
]

const menuOpen = ref(false)
const menuBtn = ref<HTMLButtonElement | null>(null)
function closeMenuOnEsc() {
  if (!menuOpen.value) return
  menuOpen.value = false
  menuBtn.value?.focus()
}
watch(() => route.path, () => (menuOpen.value = false))

const leaving = ref(false)
async function logout() {
  leaving.value = true
  try {
    await api('/api/platform/auth/logout', { method: 'POST' })
  } catch {
    // La sesión pudo vencer sola; igual se sale
  }
  me.value = null
  await navigateTo(PLATFORM_LOGIN)
}

useHead({ meta: [{ name: 'robots', content: 'noindex' }] })
</script>

<template>
  <div data-surface="producto">
    <div class="pf-root">
      <a href="#contenido" class="pf-skip">Saltar al contenido</a>

      <!-- Celular: barra superior con menú -->
      <header class="pf-topbar" @keydown.esc="closeMenuOnEsc">
        <div class="pf-topbar__row">
          <NuxtLink to="/plataforma" aria-label="Otra Ronda, inicio del panel"><img src="/otra-ronda/logo.svg" alt="Otra Ronda"></NuxtLink>
          <button ref="menuBtn" type="button" class="pf-btn pf-btn--secondary pf-btn--sm" :aria-expanded="menuOpen" aria-controls="pf-menu-movil" @click="menuOpen = !menuOpen">
            <Icon :name="menuOpen ? 'lucide:x' : 'lucide:menu'" aria-hidden="true" />
            Menú
          </button>
        </div>
        <div v-show="menuOpen" id="pf-menu-movil" class="pf-topbar__menu">
          <nav aria-label="Secciones del panel">
            <ul class="pf-nav">
              <li v-for="item in NAV" :key="item.to">
                <NuxtLink :to="item.to" :aria-current="item.match(route.path) ? 'page' : undefined"><Icon :name="item.icon" aria-hidden="true" />{{ item.label }}</NuxtLink>
              </li>
            </ul>
          </nav>
          <div class="pf-side__user" style="margin-top: 1rem">
            <small v-if="me">{{ me.user.name || me.user.email }}</small>
            <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" :disabled="leaving" @click="logout"><Icon name="lucide:log-out" aria-hidden="true" />Salir</button>
          </div>
        </div>
      </header>

      <div class="pf-shell">
        <aside class="pf-side">
          <NuxtLink to="/plataforma" class="pf-side__logo" aria-label="Otra Ronda, inicio del panel"><img src="/otra-ronda/logo.svg" alt="Otra Ronda"></NuxtLink>
          <nav aria-label="Secciones del panel">
            <ul class="pf-nav">
              <li v-for="item in NAV" :key="item.to">
                <NuxtLink :to="item.to" :aria-current="item.match(route.path) ? 'page' : undefined"><Icon :name="item.icon" aria-hidden="true" />{{ item.label }}</NuxtLink>
              </li>
            </ul>
          </nav>
          <div class="pf-side__user">
            <small v-if="me">{{ me.user.name || me.user.email }}</small>
            <button type="button" class="pf-btn pf-btn--secondary pf-btn--sm" :disabled="leaving" @click="logout"><Icon name="lucide:log-out" aria-hidden="true" />Salir</button>
          </div>
        </aside>
        <div class="pf-main">
          <main id="contenido" class="pf-content" tabindex="-1">
            <slot />
          </main>
        </div>
      </div>
    </div>
  </div>
</template>
