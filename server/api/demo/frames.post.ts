import { and, asc, eq } from 'drizzle-orm'
import { diningTables, users } from '../../db/schema'
import { mintFrameToken } from '../../utils/demoFrame'

/** Mesa donde corre el guion de /demo (su carta QR va en el marco del cliente) */
const SCRIPT_TABLE = '4'

/**
 * Tokens de sesión por marco para /demo (docs/API.md §11). Solo admin y solo con
 * DEMO_MODE=true. Cada rol usa el primer usuario activo de ese rol; el admin, a sí mismo.
 */
export default defineStaffHandler(['admin'], async (_event, ctx, auth) => {
  if (!useRuntimeConfig().demoMode) {
    throw createError({ statusCode: 404, statusMessage: 'not_found', message: 'No disponible', data: { code: 'demo_disabled' } })
  }
  const staff = await ctx.tx.select().from(users).where(eq(users.active, true)).orderBy(asc(users.name))
  const pick = (role: 'mesero' | 'cocina' | 'cajero') => staff.find((u) => u.role === role) ?? null
  const frame = (u: { id: string; name: string; role: 'admin' | 'cajero' | 'mesero' | 'cocina' } | null) =>
    u ? { token: mintFrameToken({ id: u.id, tenantId: auth.tenantId, name: u.name, role: u.role }), name: u.name } : null
  const [table] = await ctx.tx
    .select({ id: diningTables.id, qrToken: diningTables.qrToken })
    .from(diningTables)
    .where(and(eq(diningTables.label, SCRIPT_TABLE), eq(diningTables.active, true)))
  return {
    frames: {
      mesera: frame(pick('mesero')),
      cocina: frame(pick('cocina')),
      caja: frame(pick('cajero')),
      admin: frame({ id: auth.userId, name: auth.name, role: 'admin' })
    },
    table: table ? { id: table.id, label: SCRIPT_TABLE, qrToken: table.qrToken } : null
  }
})
