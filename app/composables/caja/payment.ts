/**
 * Reglas de cobro de la caja, puras y sin dependencias de Vue para poder probarlas.
 * Dinero siempre en pesos enteros. El servidor valida todo otra vez: esto solo evita
 * mandar cobros que sabemos que van a fallar y calcula lo que se muestra en pantalla.
 */
import { nextTick } from 'vue'
import type { PaymentMethod } from '../../../shared/types'
import { formatMoney } from '../../../shared/utils/money'

export type SplitMode = 'full' | 'seat' | 'items' | 'equal'

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  datafono: 'Datáfono',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  breb: 'Bre-B',
  transferencia: 'Transferencia'
}

export const METHOD_ICON: Record<PaymentMethod, string> = {
  efectivo: 'banknote',
  datafono: 'credit-card',
  nequi: 'smartphone',
  daviplata: 'smartphone',
  breb: 'qr-code',
  transferencia: 'landmark'
}

export const REFERENCE_MIN = 4

/** Ítems que ya cuentan para el cobro (enviados o recogidos) */
export interface ChargeableItem {
  id: string
  status: string
  lineTotal: number
  paidAmount: number
  seat: number | null
}

export function pendingOf(item: ChargeableItem): number {
  return Math.max(0, item.lineTotal - item.paidAmount)
}

export function isChargeable(item: { status: string }): boolean {
  return item.status === 'sent' || item.status === 'picked_up'
}

/** Partes iguales: la servidora cobra ceil(saldo / partes restantes); la última paga el saldo */
export function equalDue(balance: number, parts: number, paidParts: number): number {
  const remaining = Math.max(1, parts - paidParts)
  return remaining === 1 ? balance : Math.ceil(balance / remaining)
}

/** Cuántas partes iguales ya se cobraron y de cuántas ("equal:3" repetido por cada cobro) */
export function equalProgress(payments: { chargeId: string; splitKind: string }[]): { parts: number; paid: number } | null {
  const charges = new Map<string, string>()
  for (const p of payments) if (p.splitKind.startsWith('equal:')) charges.set(p.chargeId, p.splitKind)
  if (!charges.size) return null
  const parts = Number([...charges.values()][0]!.split(':')[1])
  return { parts, paid: charges.size }
}

/** Parte de la base sin INC que corresponde a lo que se cobra ahora (prorrateo) */
export function baseOf(due: number, totals: { subtotal: number; total: number }): number {
  if (totals.total <= 0) return 0
  return Math.round((due * totals.subtotal) / totals.total)
}

/** 10 % de la base de esta parte, sin pasar el tope que le queda a la orden */
export function suggestedTip(due: number, totals: { subtotal: number; total: number }, room: number, rateBps = 1000): number {
  return Math.max(0, Math.min(room, Math.round((baseOf(due, totals) * rateBps) / 10000)))
}

export type TipChoice = { kind: 'none' } | { kind: 'suggested' } | { kind: 'other'; amount: number | null }

/** `null` mientras no se elige: el botón Cobrar sigue deshabilitado */
export function tipAmount(choice: TipChoice | null, suggested: number): number | null {
  if (!choice) return null
  if (choice.kind === 'none') return 0
  if (choice.kind === 'suggested') return suggested
  return choice.amount
}

export interface TenderRow {
  uid: string
  method: PaymentMethod
  amount: number | null
  reference: string
  /** Solo efectivo: lo que entregó el cliente. null = exacto */
  received: number | null
}

export interface ChargeCheck {
  ok: boolean
  /** Qué falta, en una frase corta para el botón ("Falta $ 12.000") */
  reason: string | null
  sum: number
  /** Positivo = falta; negativo = sobra */
  gap: number
  change: number
}

/**
 * La propina viaja en la primera fila de pago. Si esa fila es efectivo, la propina también sale
 * de lo que entregó el cliente (cambio = recibido − monto − propina).
 */
export function checkCharge(args: { due: number; tip: number | null; tipRequired: boolean; tenders: TenderRow[] }): ChargeCheck {
  const { due, tip, tipRequired, tenders } = args
  const sum = tenders.reduce((acc, t) => acc + (t.amount ?? 0), 0)
  const gap = due - sum
  let change = 0
  const tipOnFirst = tip ?? 0
  for (const [i, t] of tenders.entries()) {
    if (t.method !== 'efectivo' || t.received === null || t.amount === null) continue
    change += Math.max(0, t.received - t.amount - (i === 0 ? tipOnFirst : 0))
  }
  const fail = (reason: string): ChargeCheck => ({ ok: false, reason, sum, gap, change })
  if (due <= 0) return fail('Nada por cobrar')
  if (tipRequired && tip === null) return fail('Elige una opción de propina')
  if (!tenders.length) return fail('Elige un medio de pago')
  if (tenders.some((t) => !t.amount || t.amount <= 0)) return fail('Falta un monto')
  if (gap > 0) return fail(`Falta ${formatMoney(gap)}`)
  if (gap < 0) return fail(`Sobra ${formatMoney(-gap)}`)
  const bad = tenders.find((t) => t.method !== 'efectivo' && t.reference.trim().length < REFERENCE_MIN)
  if (bad) return fail(`Falta la referencia de ${METHOD_LABEL[bad.method]}`)
  for (const [i, t] of tenders.entries()) {
    if (t.method === 'efectivo' && t.received !== null) {
      const need = (t.amount ?? 0) + (i === 0 ? tipOnFirst : 0)
      if (t.received < need) return fail(`El efectivo recibido no alcanza (${formatMoney(need)})`)
    }
  }
  return { ok: true, reason: null, sum, gap, change }
}

/** Cuerpo del POST de cobro. La propina va en la primera fila */
export function chargeBody(args: {
  mode: SplitMode
  seat: number | null
  itemIds: string[]
  parts: number
  tip: number
  tenders: TenderRow[]
}) {
  const split =
    args.mode === 'seat'
      ? { kind: 'seat' as const, seat: args.seat }
      : args.mode === 'items'
        ? { kind: 'items' as const, itemIds: args.itemIds }
        : args.mode === 'equal'
          ? { kind: 'equal' as const, parts: args.parts }
          : { kind: 'full' as const }
  return {
    split,
    tenders: args.tenders.map((t, i) => ({
      method: t.method,
      amount: t.amount ?? 0,
      ...(t.method !== 'efectivo' && t.reference.trim() ? { reference: t.reference.trim() } : {}),
      ...(i === 0 && args.tip > 0 ? { tip: args.tip } : {}),
      ...(t.method === 'efectivo' && t.received !== null ? { received: t.received } : {})
    }))
  }
}

/** Arqueo: esperado = base + efectivo + propinas en efectivo + entradas − salidas */
export function expectedCash(s: { openingFloat: number; cashSales: number; cashTips: number; cashIn: number; cashOut: number }): number {
  return s.openingFloat + s.cashSales + s.cashTips + s.cashIn - s.cashOut
}

/** Al enfocar un campo de dinero con valor, selecciona todo: teclear reemplaza en vez de añadir */
export function selectOnFocus(e: FocusEvent) {
  const el = e.target as HTMLInputElement
  // Tras el re-render del campo (pasa de "114.000" a "114000" al enfocar), no antes
  void nextTick(() => el.select())
}
