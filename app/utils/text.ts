/** Texto sin tildes y en minúsculas, para buscar ("Jalapeño" → "jalapeno") */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Identificador estable a partir de un nombre ("Gringa al pastor" → "gringa-al-pastor") */
export function slugText(text: string): string {
  return foldText(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
