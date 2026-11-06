import { z } from 'zod'
import { COMP_REASONS, PAYMENT_METHODS, ROLES } from '../../shared/types'
import { FONT_PAIR_KEYS } from '../../shared/utils/brand'

/** Esquemas zod reutilizados por varios endpoints */
export const uuid = z.uuid()
export const money = z.number().int().min(0).max(100_000_000)
export const positiveMoney = z.number().int().min(1).max(100_000_000)
export const reason = z.string().trim().min(3).max(200)

export const compReason = z.enum(COMP_REASONS as [string, ...string[]]).transform((r) => r as (typeof COMP_REASONS)[number])

export const newItem = z.object({
  id: uuid.optional(),
  productId: uuid,
  qty: z.number().int().min(1).max(50).default(1),
  modifierIds: z.array(uuid).max(20).default([]),
  notes: z.string().trim().max(200).nullish(),
  quickNoteIds: z.array(uuid).max(10).default([]),
  /** Alergia: va aparte y destacada en cocina. hasAllergy por defecto = hay texto */
  allergyNote: z.string().trim().max(200).nullish(),
  hasAllergy: z.boolean().optional(),
  course: z.number().int().min(1).max(5).default(1),
  seat: z.number().int().min(1).max(30).nullish(),
  hold: z.boolean().optional(),
  /** Cortesía desde el pedido: se prepara igual y se cobra $0 (motivo «otro» exige nota) */
  comp: z.object({ reason: compReason, note: z.string().trim().max(120).nullish() }).nullish()
})

export const paymentMethod = z.enum(PAYMENT_METHODS as [string, ...string[]]).transform((m) => m as (typeof PAYMENT_METHODS)[number])
export const role = z.enum(ROLES as [string, ...string[]]).transform((r) => r as (typeof ROLES)[number])
export const pin = z.string().regex(/^\d{4}$/, 'El PIN debe tener 4 dígitos')
/** Par tipográfico del bar: lista cerrada (shared/utils/brand.ts), nunca una fuente escrita a mano */
export const fontPairKey = z.enum(FONT_PAIR_KEYS)
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)
/** URL de imagen o logo: https absoluta (R2, CDN) o ruta del mismo sitio ("/menu/flan.jpg", "/brand/logo.svg") */
export const assetUrl = z.union([z.url({ protocol: /^https$/ }), z.string().regex(/^\/(?!\/)[\w\-./]+$/, 'Ruta inválida').refine((v) => !v.split('/').some((seg) => seg === '..' || seg === '.'), 'Ruta inválida')]).pipe(z.string().max(500))

/** AAAA-MM-DD que además existe en el calendario: 2028-02-31 y 2028-13-01 no pasan (Postgres los rechaza con 500) */
function realDate(s: string): boolean {
  const [y, m, d] = s.split('-').map(Number) as [number, number, number]
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

const ymdOf = (d: Date) => d.toISOString().slice(0, 10)
const addYears = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear() + n, d.getUTCMonth(), d.getUTCDate()))

/**
 * Fecha de entrada: formato AAAA-MM-DD, existente en el calendario y dentro de un rango.
 * Por defecto 2000-01-01..2100-12-31 (cubre cualquier fecha de negocio y deja fuera el año 0 y el 10000, que rompen `date`).
 * `max` es función para evaluarse en cada petición y no al cargar el módulo.
 */
export function isoDate(opts: { min?: string; max?: () => string; rangeMessage?: string } = {}) {
  const min = opts.min ?? '2000-01-01'
  const max = opts.max ?? (() => '2100-12-31')
  return z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
    .refine(realDate, 'Esa fecha no existe en el calendario')
    .refine((v) => v >= min && v <= max(), opts.rangeMessage ?? 'La fecha está fuera del rango permitido')
}

/** «Cobra desde»: desde 2024-01-01 (el producto no existía antes) hasta hoy + 2 años */
export const billingStartDate = () =>
  isoDate({
    min: '2024-01-01',
    max: () => ymdOf(addYears(new Date(), 2)),
    rangeMessage: 'La fecha de cobro debe estar entre el 1 de enero de 2024 y dos años desde hoy'
  })

/** Mes AAAA-MM válido (01 a 12), desde 2024-01 hasta 12 meses después del actual */
export const isoMonth = () =>
  z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'Usa el formato AAAA-MM')
    .refine((v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v), 'Ese mes no existe en el calendario')
    .refine((v) => {
      const now = new Date()
      const max = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 12, 1)).toISOString().slice(0, 7)
      return v >= '2024-01' && v <= max
    }, 'El mes está fuera del rango permitido (desde enero de 2024 hasta 12 meses adelante)')
