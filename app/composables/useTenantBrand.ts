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

  async function refresh() {
    try {
      const r = await fetcher('/api/public/brand')
      brand.value = r.brand
    } catch {
      // Sin marca se usan los tokens por defecto (tinta y papel de Otra Ronda, neutros): la app sigue usable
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
    setBrand
  }
}
