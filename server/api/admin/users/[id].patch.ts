import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { users } from '../../../db/schema'
import { updateUser } from '../../../domain/admin'
import { DEMO_FRAME_HEADER } from '../../../utils/demoFrame'
import * as s from '../../../utils/schemas'

const schema = z.object({ name: z.string().trim().min(1).max(60).optional(), role: s.role.optional(), pin: s.pin.optional(), active: z.boolean().optional() })

export default defineStaffHandler(['admin'], async (event, ctx, auth) => {
  const id = param(event, 'id')
  const view = await updateUser(ctx, id, await body(event, schema))
  // El admin que cambia su propio PIN revoca sus otras sesiones, no la que está usando.
  // Desde un marco de /demo no: escribir la sesión pisaría la cookie del presentador
  if (id === auth.userId && !getHeader(event, DEMO_FRAME_HEADER)) {
    const [me] = await ctx.tx.select({ v: users.sessionVersion }).from(users).where(eq(users.id, id))
    const current = await getUserSession(event)
    if (current.user) await setUserSession(event, { user: current.user, loggedInAt: current.loggedInAt, secure: { ...current.secure, v: me!.v } })
  }
  return view
}, { whileSuspended: true })
