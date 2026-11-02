/**
 * Miniatura de una foto del sitio, generada por `scripts/thumbs.mjs` o `scripts/fotos-comal.mjs`
 * (/fotos/comal/margarita.webp → /fotos/comal/thumb/margarita.webp, 416 px de ancho).
 * Una URL externa no tiene miniatura y se usa tal cual.
 */
export function thumbUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const m = /^\/(menu|fotos\/[\w-]+)\/([\w-]+)\.(?:jpe?g|png|webp)$/i.exec(url)
  return m ? `/${m[1]}/thumb/${m[2]}.webp` : url
}
