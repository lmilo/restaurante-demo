/**
 * Cabeza de página de una superficie del PRODUCTO (login sin bar, /plataforma, /activar, landing):
 * favicon y color de barra de Otra Ronda y título «<título> · Otra Ronda». Las superficies del bar
 * no la usan y siguen con su favicon.
 *
 * El contenedor raíz de la página lleva además `data-surface="producto"` (ahí viven los tokens --or-*;
 * ver app/assets/css/producto.css). Acepta un getter para decidirlo en runtime:
 *
 *   useProductSurface('Panel')                                      // "Panel · Otra Ronda"
 *   useProductSurface(() => enrolled.value ? null : 'Autoriza este equipo')  // null = no es de producto
 */
export const PRODUCT_NAME = 'Otra Ronda'
export const PRODUCT_FAVICON = '/otra-ronda/favicon.svg'

export function useProductSurface(title: MaybeRefOrGetter<string | null | undefined>) {
  useHead(() => {
    const t = toValue(title)
    if (t == null) return {}
    return {
      // app.vue le pone «· <nombre del bar>» a todo título; aquí el título ya viene completo
      titleTemplate: '%s',
      title: t ? `${t} · ${PRODUCT_NAME}` : PRODUCT_NAME,
      // Misma `key` que el favicon por defecto de nuxt.config: este lo reemplaza
      link: [{ key: 'favicon', rel: 'icon', type: 'image/svg+xml', href: PRODUCT_FAVICON }],
      meta: [{ key: 'theme-color', name: 'theme-color', content: '#F7F5F0' }]
    }
  })
}
