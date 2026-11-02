import type { ApiError } from '~/composables/useApi'
import { adminErrorText } from '~/composables/admin/useAdmin'

/**
 * Errores por campo + aviso general del formulario. `fromServer` reparte los `issues` de un 400
 * `validation_error` por campo; los demás códigos van al aviso con el texto en español.
 */
export function useFormErrors() {
  const errors = reactive<Record<string, string>>({})
  const general = ref<string | null>(null)
  function clear() {
    for (const k of Object.keys(errors)) delete errors[k]
    general.value = null
  }
  function fromServer(e: ApiError) {
    const issues = (e.data?.issues as Array<{ path: string; message: string }> | undefined) ?? []
    if (e.code === 'validation_error' && issues.length) {
      for (const i of issues) errors[i.path.split('.')[0]!] = i.message
      general.value = 'Revisa los campos marcados.'
    } else {
      general.value = adminErrorText(e)
    }
  }
  const hasErrors = () => Object.keys(errors).length > 0
  return { errors, general, clear, fromServer, hasErrors }
}
