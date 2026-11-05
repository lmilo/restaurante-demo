import { usePlatformDb } from './client'
import { DEMO_TENANT_ID } from './seed'
import { SIMPLE_TENANT_ID } from './seed-simple'
import { seedAccount } from '../domain/platform/accounts'
import { billingStart } from '../../shared/utils/pricing'
import { localDateKey } from '../domain/time'

/**
 * Cuentas del panel de proveedor para los dos tenants de demo. No pisa lo que el proveedor ya editó
 * (ON CONFLICT DO NOTHING) y no lleva datos de contacto. Se llama después de sembrar los tenants.
 */
export async function seedPlatformAccounts(now = new Date()) {
  const db = usePlatformDb()
  const twoMonthsAgo = new Date(now)
  twoMonthsAgo.setUTCMonth(twoMonthsAgo.getUTCMonth() - 2)
  await seedAccount(db, DEMO_TENANT_ID, {
    kind: 'fundador',
    priceOverride: 150_000,
    installationFee: 700_000,
    installationPaidAt: localDateKey(twoMonthsAgo, 'America/Bogota'),
    cutDay: 5,
    billingCycle: 'monthly',
    // Comal Azul: 3 meses gratis desde su activación (4 nov 2026) → primer cobro el 5 feb 2027
    freeMonths: 3,
    billingStartsOn: billingStart('2026-11-04', 3, 5)
  })
  await seedAccount(db, SIMPLE_TENANT_ID, { kind: 'demo' })
}
