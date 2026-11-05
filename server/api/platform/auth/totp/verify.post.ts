import { z } from 'zod'
import { body } from '../../../../utils/api'
import { definePlatformHandler } from '../../../../utils/platformApi'
import { setPlatformCookie } from '../../../../utils/platformSession'
import { verifySecondFactor } from '../../../../domain/platform/auth'

const Body = z
  .object({
    code: z.string().transform((s) => s.replace(/\s/g, '')).pipe(z.string().regex(/^\d{6}$/, 'debe tener 6 dígitos')).optional(),
    recoveryCode: z.string().trim().min(1).max(32).optional()
  })
  .refine((b) => (b.code === undefined) !== (b.recoveryCode === undefined), { message: 'Envía el código de la app o un código de recuperación, no ambos' })

export default definePlatformHandler(
  async (event, ctx) => {
    const b = await body(event, Body)
    const { token } = await verifySecondFactor(ctx, b.code !== undefined ? { code: b.code } : { recoveryCode: b.recoveryCode! })
    setPlatformCookie(event, token)
    return { ok: true }
  },
  { mfa: false }
)
