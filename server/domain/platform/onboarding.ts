import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { usePlatformDb } from '../../db/client'
import { newTenantProvision, provisionTenant, setCounters } from '../../db/provision'
import { platformAccounts, tenantActivations, users } from '../../db/schema'
import { withTenant, type TenantCtx } from '../../db/tenant'
import { resolveTenantId } from '../auth'
import { conflict } from '../errors'
import { audit } from './audit'
import { defaultFreeMonths } from './pricing'
import { SLUG_RE } from './scope'

export const ACTIVATION_TTL_MS = 48 * 60 * 60_000

const text = (max: number) => z.string().trim().max(max).nullable().optional()

export const assistedTenantInput = z.object({
  slug: z.string().regex(SLUG_RE, 'Usa minúsculas, números y guiones (2 a 41 caracteres)'),
  name: z.string().trim().min(1, 'Escribe el nombre del bar').max(80),
  stations: z.enum(['barra', 'cocina', 'ambas']),
  tables: z.number().int().min(1).max(200).default(8),
  modules: z.object({ cashier: z.boolean(), qrOrdering: z.boolean(), publicMenu: z.boolean() }),
  account: z
    .object({
      kind: z.enum(['pago', 'fundador', 'demo']).optional(),
      priceOverride: z.number().int().min(0).max(100_000_000).nullable().optional(),
      billingCycle: z.enum(['monthly', 'annual']).optional(),
      secondSite: z.boolean().optional(),
      installationFee: z.number().int().min(0).max(100_000_000).nullable().optional(),
      cutDay: z.number().int().min(1).max(28).optional(),
      freeMonths: z.number().int().min(0).max(12).optional(),
      contactName: text(120),
      contactPhone: text(40),
      notes: text(1000)
    })
    .default({})
})
export type AssistedTenantInput = z.input<typeof assistedTenantInput>

export const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex')

const slugTaken = () => conflict('slug_taken', 'Ya existe un bar con ese identificador. Elige otro.')

/** Slug libre, o el primer `slug-N` libre como sugerencia */
export async function slugAvailability(slug: string): Promise<{ available: boolean; suggestion?: string }> {
  const db = usePlatformDb()
  if (!(await resolveTenantId(slug, db))) return { available: true }
  for (let n = 2; n < 100; n++) {
    const suffix = `-${n}`
    const candidate = `${slug.slice(0, 41 - suffix.length)}${suffix}`
    if (!(await resolveTenantId(candidate, db))) return { available: false, suggestion: candidate }
  }
  return { available: false }
}

/**
 * Emite un enlace de activación: el token (32 bytes) solo existe en la respuesta; en BD va su sha256.
 * Antes revoca cualquier enlace vigente sin usar del bar, así hay uno solo a la vez.
 */
export async function issueActivation(ctx: TenantCtx, actorId: string | null, now = new Date()) {
  const { tx, tenantId } = ctx
  await tx
    .update(tenantActivations)
    .set({ revokedAt: now })
    .where(and(eq(tenantActivations.tenantId, tenantId), isNull(tenantActivations.usedAt), isNull(tenantActivations.revokedAt), gt(tenantActivations.expiresAt, now)))
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + ACTIVATION_TTL_MS)
  await tx.insert(tenantActivations).values({ tenantId, tokenHash: sha256Hex(token), createdAt: now, expiresAt, createdBy: actorId })
  return { token, expiresAt }
}

const urlFor = (origin: string, token: string) => `${origin.replace(/\/$/, '')}/activar/${token}`

/**
 * Alta asistida desde el panel: bar completo SIN usuarios + cuenta del proveedor + enlace de activación,
 * todo en una transacción (si algo falla no queda ni el bar ni la cuenta). El dueño crea su PIN en el enlace.
 */
export async function createTenantAssisted(raw: AssistedTenantInput, actorId: string | null, origin: string) {
  const input = assistedTenantInput.parse(raw)
  if (await resolveTenantId(input.slug, usePlatformDb())) throw slugTaken()
  const tenantId = randomUUID()
  try {
    return await withTenant(
      tenantId,
      async (ctx) => {
        await provisionTenant(ctx, newTenantProvision({ ...input, ...input.modules }, []))
        await setCounters(ctx, { order_number: 0, fiscal_pos: 0 })
        const defined = Object.fromEntries(Object.entries(input.account).filter(([, v]) => v !== undefined))
        // Fundador: 3 meses gratis; el resto 2 (default de la tabla). Un valor explícito manda.
        const freeMonths = input.account.freeMonths ?? defaultFreeMonths(input.account.kind ?? 'pago')
        // billing_starts_on queda NULL: lo fija la activación del dueño
        await ctx.tx.insert(platformAccounts).values({ tenantId, ...defined, freeMonths })
        const { token, expiresAt } = await issueActivation(ctx, actorId)
        // Sin token ni datos de contacto: el rastro lo leen personas
        await audit(ctx.tx, { actorId, tenantId, action: 'tenant.created', detail: { slug: input.slug, stations: input.stations, tables: input.tables, modules: input.modules, kind: input.account.kind ?? 'pago' } })
        return { tenantId, slug: input.slug, activationUrl: urlFor(origin, token), expiresAt: expiresAt.toISOString() }
      },
      { db: usePlatformDb() }
    )
  } catch (err) {
    // Dos altas simultáneas con el mismo slug: gana una y la otra cae en la restricción única
    const pg = (err as { cause?: { code?: string; constraint_name?: string } })?.cause ?? (err as { code?: string; constraint_name?: string })
    if (pg?.code === '23505' && pg.constraint_name?.includes('slug')) throw slugTaken()
    throw err
  }
}

/** Enlace nuevo para un bar cuyo dueño aún no activó; con admin ya creado se niega (eso es del PIN de Soporte) */
export async function regenerateActivation(ctx: TenantCtx, actorId: string | null, origin: string) {
  const [admin] = await ctx.tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.active, true), eq(users.role, 'admin')))
    .limit(1)
  if (admin) throw conflict('already_activated', 'Este bar ya tiene administrador. Usa “Restablecer PIN” en Soporte.')
  const { token, expiresAt } = await issueActivation(ctx, actorId)
  await audit(ctx.tx, { actorId, tenantId: ctx.tenantId, action: 'tenant.activation_regenerated', detail: {} })
  return { activationUrl: urlFor(origin, token), expiresAt: expiresAt.toISOString() }
}
