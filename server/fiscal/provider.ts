import type { FiscalConfig, OrderChannel, PaymentMethod, PosDocumentPayload, TaxCode } from '../../shared/types'

/** Datos que caja entrega al proveedor fiscal; no dependen de cuál proveedor sea. */
export interface FiscalIssueInput {
  number: string
  consecutive: number
  issuedAt: Date
  timezone: string
  seller: { name: string; nit: string; taxRegime: string }
  config: FiscalConfig
  order: { id: string; number: number; channel: OrderChannel; tableLabel: string | null; tabName?: string | null }
  lines: {
    code: string
    description: string
    qty: number
    unitPrice: number
    total: number
    taxCode: TaxCode
    taxRateBps: number
    taxAmount: number
    courtesy?: { reason: string; listValue: number } | null
  }[]
  payments: { method: PaymentMethod; amount: number; tipAmount: number; reference: string | null }[]
}

export interface FiscalIssueResult {
  type: 'pos_electronico' | 'factura' | 'interno'
  provider: string
  providerDocId: string | null
  cude: string | null
  qrUrl: string | null
  status: string
  /** Representación completa para imprimir */
  payload: PosDocumentPayload
}

/**
 * Proveedor fiscal. La demo usa SimulatedProvider; un proveedor real (Alegra u
 * otro con endpoint POS electrónico) implementa esta misma interfaz sin tocar caja.
 */
export interface FiscalProvider {
  readonly name: string
  issue(input: FiscalIssueInput): Promise<FiscalIssueResult>
}
