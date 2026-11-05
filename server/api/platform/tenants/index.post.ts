import { assistedTenantInput, createTenantAssisted } from '../../../domain/platform/onboarding'
import { body } from '../../../utils/api'
import { definePlatformHandler } from '../../../utils/platformApi'

/** Alta asistida: bar sin usuarios, cuenta y enlace de activación de 48 h (la respuesta es la única vez que se ve) */
export default definePlatformHandler(async (event, { user }) => {
  const input = await body(event, assistedTenantInput)
  return createTenantAssisted(input, user.id, getRequestURL(event).origin)
})
