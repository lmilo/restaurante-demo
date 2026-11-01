/** Tipos compartidos entre servidor y UI. Son parte del contrato de docs/API.md. */

export type Role = 'admin' | 'cajero' | 'mesero' | 'cocina'
export type TaxCode = 'INC8' | 'IVA19' | 'EXCL'
export type OrderChannel = 'mesa' | 'llevar' | 'qr'
/** draft → sent (en cocina) → picked_up (recogido por la mesera); void y rejected_sold_out quedan fuera del flujo */
export type ItemStatus = 'draft' | 'sent' | 'picked_up' | 'void' | 'rejected_sold_out'
export type PaymentMethod = 'efectivo' | 'datafono' | 'nequi' | 'daviplata' | 'breb' | 'transferencia'
export type TableState = 'libre' | 'ocupada' | 'en_cocina' | 'pidio_cuenta'

export const PAYMENT_METHODS: PaymentMethod[] = ['efectivo', 'datafono', 'nequi', 'daviplata', 'breb', 'transferencia']
export const ROLES: Role[] = ['admin', 'cajero', 'mesero', 'cocina']

export interface TenantSettings {
  brand: {
    name: string
    logoUrl: string | null
    colors: { primary: string; secondary: string; accent: string }
  }
  tipsEnabled: boolean
  /** Minutos desde el envío: amarillo desde warnMin, rojo y recordatorio a la mesera desde lateMin */
  kitchenThresholds: { warnMin: number; lateMin: number }
  timezone: string
}

export interface FiscalConfig {
  prefix: string
  resolutionNumber: string
  rangeFrom: number
  rangeTo: number
  validFrom: string
  validTo: string
  softwareName: string
  softwareMaker: string
  softwareMakerNit: string
}

/** Impuesto en puntos básicos por código (precio con impuesto incluido) */
export const TAX_RATE_BPS: Record<TaxCode, number> = { INC8: 800, IVA19: 1900, EXCL: 0 }

/** Canales SSE. kitchen:<stationId> por estación; "kitchen" escucha todas las estaciones */
export type StreamChannel = 'waiter' | 'menu' | 'cashier' | 'dashboard' | 'kitchen' | `kitchen:${string}`

export interface DomainEvent {
  seq: number
  type: string
  orderId: string | null
  channels: string[]
  payload: Record<string, unknown>
  actorId: string | null
  at: string
}
