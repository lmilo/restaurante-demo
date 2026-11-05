import { desc } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { platformPriceList } from '../../db/schema'
import { badRequest } from '../errors'
import { audit } from './audit'
import { currentPrices, priceDateKey, type PriceItem } from './pricing'

export async function listPrices(db: Db, now = new Date()) {
  const history = await db.select().from(platformPriceList).orderBy(desc(platformPriceList.effectiveFrom), platformPriceList.item)
  return {
    current: await currentPrices(db, now),
    history: history.map((r) => ({ id: r.id, item: r.item as PriceItem, amount: r.amount, effectiveFrom: r.effectiveFrom, createdAt: r.createdAt.toISOString() }))
  }
}

/** Los precios solo cambian hacia adelante: una fecha pasada reescribiría lo que ya se cobró. La unicidad (ítem, fecha) la cuida la BD. */
export async function addPrice(db: Db, input: { item: PriceItem; amount: number; effectiveFrom: string }, actorId: string | null, now = new Date()) {
  if (Number.isNaN(Date.parse(`${input.effectiveFrom}T00:00:00Z`))) throw badRequest('invalid_date', 'La fecha no es válida')
  if (input.effectiveFrom < priceDateKey(now)) throw badRequest('past_date', 'La vigencia no puede ser una fecha pasada')
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(platformPriceList).values({ ...input, createdBy: actorId }).returning()
    await audit(tx, { actorId, action: 'price.added', detail: { item: input.item, amount: input.amount, effectiveFrom: input.effectiveFrom } })
    return { id: row!.id, item: input.item, amount: input.amount, effectiveFrom: input.effectiveFrom }
  })
}
