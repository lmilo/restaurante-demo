import { z } from 'zod'
import { createEnrollCode } from '../../../../domain/devices'

const schema = z.object({ name: z.string().trim().min(1).max(60) })

/** Código de 6 dígitos (10 min, un solo uso) para autorizar un aparato nuevo; `url` va en el QR */
export default defineStaffHandler(['admin'], async (event, ctx, auth) => createEnrollCode(ctx, { name: (await body(event, schema)).name, createdBy: auth.userId }), { whileSuspended: true })
