import type { InjectionKey, Ref } from 'vue'

/**
 * Superficie visual actual: 'staff' (personal claro), 'carta' (cliente, crema) o 'cocina' (TV oscura).
 * La fijan los layouts (y <UiSurface> en la galería); los componentes la leen cuando cambian de
 * forma o de texto, no solo de color ("Agotado hoy" en la carta, "AGOTADO" en cocina).
 * El color nunca se decide aquí: sale de los tokens por [data-surface].
 */
export type Surface = 'staff' | 'carta' | 'cocina'

const SURFACE: InjectionKey<Ref<Surface>> = Symbol('surface')

export function provideSurface(surface: MaybeRefOrGetter<Surface>) {
  provide(SURFACE, computed(() => toValue(surface)))
}

export function useSurface(): Readonly<Ref<Surface>> {
  return inject(SURFACE, ref<Surface>('staff'))
}

/** Para layouts: fija la superficie en <html> (fondo, color-scheme y portales heredan) */
export function useSurfaceRoot(surface: Exclude<Surface, 'staff'> | 'staff') {
  provideSurface(surface)
  const themeColor = { staff: '#F6F5F3', carta: '#FBF5EA', cocina: '#0E0C0A' }[surface]
  useHead({
    htmlAttrs: surface === 'staff' ? {} : { 'data-surface': surface },
    meta: [{ name: 'theme-color', content: themeColor, key: 'theme-color' }]
  })
}
