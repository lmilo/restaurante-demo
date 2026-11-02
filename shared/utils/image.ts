/**
 * Miniatura de una foto del sitio, generada por `scripts/thumbs.mjs`
 * (/menu/flan.jpg → /menu/thumb/flan.webp, 416 px de ancho). Una URL externa
 * no tiene miniatura y se usa tal cual.
 */
export function thumbUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const m = /^\/menu\/([\w-]+)\.(?:jpe?g|png|webp)$/i.exec(url)
  return m ? `/menu/thumb/${m[1]}.webp` : url
}
