/** Tipos compartidos entre servidor y UI. Son parte del contrato de docs/API.md. */

export type Role = 'admin' | 'cajero' | 'mesero' | 'cocina'
export type TaxCode = 'INC8' | 'IVA19' | 'EXCL'
/** barra: cuenta a nombre del cliente, sin mesa, que se consume en el local */
export type OrderChannel = 'mesa' | 'llevar' | 'qr' | 'barra'
/** draft → sent (en cocina) → picked_up (recogido por la mesera); void y rejected_sold_out quedan fuera del flujo */
export type ItemStatus = 'draft' | 'sent' | 'picked_up' | 'void' | 'rejected_sold_out'
export type PaymentMethod = 'efectivo' | 'datafono' | 'nequi' | 'daviplata' | 'breb' | 'transferencia'
export type TableState = 'libre' | 'ocupada' | 'en_cocina' | 'pidio_cuenta'

export const PAYMENT_METHODS: PaymentMethod[] = ['efectivo', 'datafono', 'nequi', 'daviplata', 'breb', 'transferencia']
export const ROLES: Role[] = ['admin', 'cajero', 'mesero', 'cocina']

/** Motivo de una cortesía (línea que se prepara pero se cobra $0). «otro» exige texto */
export type CompReason = 'promo' | 'partido' | 'casa' | 'otro'
export const COMP_REASONS: CompReason[] = ['promo', 'partido', 'casa', 'otro']
export const COMP_REASON_LABEL: Record<CompReason, string> = {
  promo: 'Promo del día',
  partido: 'Partido',
  casa: 'Cortesía de la casa',
  otro: 'Otro'
}

export interface TenantModules {
  /** Caja, cobros, turnos, fiscal, propina, Bre-B, montos del dashboard y «pedir cuenta» */
  cashier: boolean
  /** El cliente pide desde el QR de su mesa */
  qrOrdering: boolean
  /** Carta pública /m/<slug> */
  publicMenu: boolean
}
export type ModuleKey = keyof TenantModules

export interface TenantSettings {
  brand: {
    name: string
    logoUrl: string | null
    /** Lema bajo el logo en la carta pública; null = no se muestra */
    tagline: string | null
    colors: { primary: string; secondary: string; accent: string }
    /** Par tipográfico curado (FONT_PAIR_KEYS en shared/utils/brand.ts). Ausente = neutra (o comal si `kit` es 'comal') */
    fonts?: 'neutra' | 'comal' | 'bistro' | 'taller'
    /** Kit de marca propio de Comal Azul (isotipo y tipografía del repo). Solo lo pone la semilla o una migración, nunca el admin del bar */
    kit?: 'comal'
  }
  tipsEnabled: boolean
  /** Módulos que el tenant enciende o apaga; apagar un módulo gatea, no borra código */
  modules: TenantModules
  /** Con el pedido por QR activo: solo se acepta si la mesera ya abrió la mesa */
  qrOrderingOnlyOpenTable: boolean
  /** Minutos desde el envío: amarillo desde warnMin, rojo y recordatorio a la mesera desde lateMin */
  kitchenThresholds: { warnMin: number; lateMin: number }
  timezone: string
  /** Cobro por Bre-B: la llave del negocio (y opcional la imagen del QR que entrega el banco) */
  payments: { brebKey: string | null; brebQrUrl: string | null }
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

/**
 * Documento equivalente POS listo para imprimir (`document` de GET /api/fiscal/documents/:id).
 * Lo arma el proveedor fiscal; el simulado sigue los arts. 19 y 20 de la Res. DIAN 165/2023.
 */
export interface PosDocumentPayload {
  simulated: boolean
  warning: string
  denomination: string
  seller: { name: string; nit: string; taxRegime: string }
  authorization: { resolution: string; prefix: string; rangeFrom: number; rangeTo: number; validFrom: string; validTo: string }
  number: string
  consecutive: number
  generatedAt: { date: string; time: string }
  issuedAt: { date: string; time: string }
  buyer: { idType: string; id: string; name: string }
  order: { id: string; number: number; channel: OrderChannel; tableLabel: string | null; tabName?: string | null }
  lines: {
    code: string
    description: string
    qty: number
    unit: string
    unitPrice: number
    total: number
    tax: { code: string; label: string; rateBps: number; amount: number }
    /** Cortesía: la línea va en $0 y sin INC; listValue es el precio de carta que no se cobró */
    courtesy?: { reason: string; listValue: number } | null
  }[]
  /** Resumen de cortesías del documento (documentos anteriores a 0008 no lo traen) */
  courtesies?: { count: number; listValue: number } | null
  taxes: { code: string; label: string; rateBps: number; base: number; amount: number }[]
  subtotal: number
  taxTotal: number
  total: number
  tip: { amount: number; note: string } | null
  totalWithTip: number
  payments: { method: PaymentMethod; amount: number; tipAmount: number; reference: string | null }[]
  software: { name: string; maker: string; makerNit: string }
  cude: { value: string; algorithm: string; simulated: boolean }
  qrUrl: string
  environment: string
}
