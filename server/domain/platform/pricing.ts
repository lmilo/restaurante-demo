import { sql } from 'drizzle-orm'
import { PRICE_ITEMS, type PriceItem, type Prices } from '../../../shared/utils/pricing'
import type { Db, Tx } from '../../db/client'
import { localDateKey } from '../time'

export { PRICE_ITEMS, PLAN_LABEL, planOf, listMonthly, monthlyFor, chargeAmount, billingStart, defaultFreeMonths, isFreePeriod } from '../../../shared/utils/pricing'
export type { PriceItem, Prices, Plan, AccountKind, PricedAccount } from '../../../shared/utils/pricing'

/** Los precios se fijan por fecha de Bogotá: es la fecha con la que se acuerdan con el cliente */
const PRICE_TZ = 'America/Bogota'
export const priceDateKey = (d: Date) => localDateKey(d, PRICE_TZ)

/** Precio vigente de cada ítem: la fila más reciente con effective_from <= at */
export async function currentPrices(db: Db | Tx, at: Date): Promise<Prices> {
  const rows = (await db.execute(sql`
    select distinct on (item) item, amount
    from platform.price_list
    where effective_from <= ${priceDateKey(at)}::date
    order by item, effective_from desc`)) as unknown as { item: PriceItem; amount: number }[]
  const prices = Object.fromEntries(PRICE_ITEMS.map((i) => [i, 0])) as Prices
  for (const r of rows) prices[r.item] = Number(r.amount)
  return prices
}
