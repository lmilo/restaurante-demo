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
  // Cuenta de pago a precio de lista, activada hace dos meses, con instalación ya pagada
  await seedAccount(db, DEMO_TENANT_ID, {
    kind: 'pago',
    installationFee: 800_000,
    installationPaidAt: localDateKey(twoMonthsAgo, 'America/Bogota'),
    cutDay: 5,
    billingCycle: 'monthly',
    freeMonths: 2,
    billingStartsOn: billingStart(localDateKey(twoMonthsAgo, 'America/Bogota'), 2, 5)
  })
  await seedAccount(db, SIMPLE_TENANT_ID, { kind: 'demo' })
}
