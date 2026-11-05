import { z } from 'zod'
import { body } from '../../../../utils/api'
import { definePlatformHandler } from '../../../../utils/platformApi'
import { setPlatformCookie } from '../../../../utils/platformSession'
import { confirmEnrollment } from '../../../../domain/platform/auth'

const Body = z.object({ code: z.string().transform((s) => s.replace(/\s/g, '')).pipe(z.string().regex(/^\d{6}$/, 'debe tener 6 dígitos')) })

export default definePlatformHandler(
  async (event, ctx) => {
    const { code } = await body(event, Body)
    const { recoveryCodes, token } = await confirmEnrollment(ctx, code)
    setPlatformCookie(event, token)
    return { recoveryCodes }
  },
  { mfa: false }
)
