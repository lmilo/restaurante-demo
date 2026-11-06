import type { TenantSettings } from '~~/shared/types'

/**
 * Marca del tenant (nombre, logo, colores) aplicada en runtime.
 *
 * app.vue la carga una vez (GET /api/public/brand, sirve también sin sesión) y escribe en
 * <html style> solo las variables --tenant-* (shared/utils/brand.ts). tokens.css deriva el resto.
 *
 *   const brand = useTenantBrand()
 *   brand.name.value        // nombre del bar
 *   brand.setBrand(menu.tenant.brand)   // la carta QR trae la marca de su propio tenant
 *   await brand.refresh()   // tras settings.updated (useStream ya lo hace solo)
 *
 * Nunca escribas el nombre ni un color de marca a mano en un componente.
 */

export type TenantBrand = TenantSettings['brand']

export function useTenantBrand() {
  const brand = useState<TenantBrand | null>('tenant-brand', () => null)
  const fetcher = useRequestFetch()

  /** `tenant`: slug explícito (`/login?tenant=`). Sin bar resuelto el servidor responde 404 y la marca queda neutra */
  async function refresh(tenant?: string) {
    try {
      const r = await fetcher('/api/public/brand', { query: tenant ? { tenant } : undefined })
      brand.value = r.brand
    } catch (e) {
      // Sin bar resuelto (404) la marca queda neutra: tokens por defecto (tinta y papel de Otra Ronda). Otro fallo conserva la que ya había
      if ((e as { statusCode?: number })?.statusCode === 404) brand.value = null
    }
  }

  function setBrand(next: TenantBrand | null | undefined) {
    if (next) brand.value = next
  }

  return {
    brand: readonly(brand),
    name: computed(() => brand.value?.name ?? ''),
    logoUrl: computed(() => brand.value?.logoUrl ?? null),
    colors: computed(() => brand.value?.colors ?? null),
    /** Clave del par tipográfico (shared/utils/brand.ts): fonts del bar, o comal si usa el kit /brand/, o neutra */
    fontPair: computed(() => resolveFontPair(brand.value)),
    /** Texto para <html style>: "--tenant-brand:#18181B;…" */
    style: computed(() => brandStyle(brand.value?.colors, brand.value ? resolveFontPair(brand.value) : null)),
    refresh,
    setBrand,
    clear: () => {
      brand.value = null
    }
  }
}
