/** Postgres no guarda \u0000 en text ni en jsonb: llegaba a la base y volvía como 500. Se corta en la entrada. */

/** `%00` en la URL (también escrito en mayúsculas/minúsculas) o un NUL ya decodificado */
export function urlHasNul(url: string): boolean {
  return /%00/i.test(url) || url.includes('\u0000')
}

/** NUL crudo, o la escapa JSON `\u0000` con un número impar de barras antes (`\\u0000` es texto legítimo) */
export function jsonTextHasNul(raw: string): boolean {
  return raw.includes('\u0000') || /(?<!\\)(?:\\\\)*\\u0000/i.test(raw)
}

export const NUL_MESSAGE = 'El texto contiene caracteres no permitidos'
