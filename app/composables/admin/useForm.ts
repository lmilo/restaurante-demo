import type { ApiError } from '~/composables/useApi'
import { adminErrorText } from '~/composables/admin/useAdmin'

/**
 * Errores por campo + aviso general del formulario. `fromServer` reparte los `issues` de un 400
 * `validation_error` por campo; los demás códigos van al aviso con el texto en español.
 */
/** Respaldo: si el servidor aún manda el texto por defecto de zod en inglés, lo pasa a español legible */
export function spanishIssue(message: string): string {
  const big = /<=\s*(\d+)\s+(characters|items)/i.exec(message) ?? /at most (\d+) (characters|items)/i.exec(message)
  if (big) return big[2]!.toLowerCase() === 'items' ? `Máximo ${big[1]} elementos.` : `Máximo ${big[1]} caracteres.`
  const small = />=\s*(\d+)\s+(characters|items)/i.exec(message) ?? /at least (\d+) (characters|items)/i.exec(message)
  if (small) return small[2]!.toLowerCase() === 'items' ? `Mínimo ${small[1]} elementos.` : `Mínimo ${small[1]} caracteres.`
  if (/^[\x00-\x7F]+$/.test(message) && /expected|invalid|too (big|small)|required/i.test(message)) return 'El valor no es válido.'
  return message
}

// 409 por nombre repetido: el servidor explica en español y el mensaje va pegado al campo
const DUPLICATE = /duplicate|_taken|_exists|already|repetid/i

export function useFormErrors(duplicateField = 'name') {
  const errors = reactive<Record<string, string>>({})
  const general = ref<string | null>(null)
  function clear() {
    for (const k of Object.keys(errors)) delete errors[k]
    general.value = null
  }
  function fromServer(e: ApiError) {
    const issues = (e.data?.issues as Array<{ path: string; message: string }> | undefined) ?? []
    if (e.code === 'validation_error' && issues.length) {
      for (const i of issues) errors[i.path.split('.')[0]!] = spanishIssue(i.message)
      general.value = 'Revisa los campos marcados.'
    } else if (e.status === 409 && DUPLICATE.test(e.code)) {
      const field = typeof e.data?.field === 'string' ? e.data.field : duplicateField
      errors[field] = adminErrorText(e)
    } else {
      general.value = adminErrorText(e)
    }
  }
  const hasErrors = () => Object.keys(errors).length > 0
  return { errors, general, clear, fromServer, hasErrors }
}
