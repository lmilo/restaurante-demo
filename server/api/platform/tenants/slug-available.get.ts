import { z } from 'zod'
import { slugAvailability } from '../../../domain/platform/onboarding'
import { SLUG_RE } from '../../../domain/platform/scope'
import { query } from '../../../utils/api'
import { definePlatformHandler } from '../../../utils/platformApi'

const schema = z.object({ slug: z.string().regex(SLUG_RE, 'Usa minúsculas, números y guiones (2 a 41 caracteres)') })

// Ruta estática: Nitro la prefiere a `tenants/[slug]`
export default definePlatformHandler(async (event) => slugAvailability(query(event, schema).slug))
