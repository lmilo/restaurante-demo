/** Icono Lucide por alérgeno (texto libre del admin: lácteos, gluten, maní…). Sin coincidencia, alerta genérica */
const ICONS: [RegExp, string][] = [
  [/l[aá]cteo|leche|queso/i, 'milk-off'],
  [/gluten|trigo|harina/i, 'wheat-off'],
  [/man[ií]|nuez|nueces|fruto/i, 'nut-off'],
  [/huevo/i, 'egg-off'],
  [/pescado|marisco|camar[oó]n/i, 'fish-off'],
  [/soya|soja|legumbre/i, 'bean-off'],
  [/vegetariano|vegano/i, 'leaf']
]

export function allergenIcon(name: string) {
  return ICONS.find(([re]) => re.test(name))?.[1] ?? 'triangle-alert'
}
