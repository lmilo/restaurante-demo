import { createHash } from 'node:crypto'
import type { PosDocumentPayload } from '../../shared/types'
import type { FiscalIssueInput, FiscalIssueResult, FiscalProvider } from './provider'
import { isoOffset, localDateKey } from '../domain/time'

const TAX_CODES_DIAN = { INC8: '04', IVA19: '01', EXCL: 'ZZ' } as const
const TAX_LABEL = { INC8: 'INC 8 %', IVA19: 'IVA 19 %', EXCL: 'Excluido' } as const

/** Adquirente anónimo: práctica conocida, sin verificar en el Anexo Técnico (informe 03 §1.1) */
export const CONSUMIDOR_FINAL = { idType: '13', id: '222222222222', name: 'Consumidor final' }

function localTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date)
}

/**
 * Genera el documento equivalente electrónico POS con los campos de los
 * arts. 19 y 20 de la Res. DIAN 165/2023. NO se transmite a la DIAN: el CUDE es
 * un SHA-384 de los campos (misma idea que el real, sin clave técnica ni firma)
 * y todo el documento va marcado como SIMULADO.
 */
export function buildSimulatedPos(input: FiscalIssueInput): FiscalIssueResult {
  const date = localDateKey(input.issuedAt, input.timezone)
  const time = localTime(input.issuedAt, input.timezone)
  const total = input.lines.reduce((a, l) => a + l.total, 0)

  const taxes = new Map<string, { code: string; label: string; rateBps: number; base: number; amount: number }>()
  for (const l of input.lines) {
    const t = taxes.get(l.taxCode) ?? { code: TAX_CODES_DIAN[l.taxCode], label: TAX_LABEL[l.taxCode], rateBps: l.taxRateBps, base: 0, amount: 0 }
    t.base += l.total - l.taxAmount
    t.amount += l.taxAmount
    taxes.set(l.taxCode, t)
  }
  const taxList = [...taxes.values()]
  const taxTotal = taxList.reduce((a, t) => a + t.amount, 0)
  const tips = input.payments.reduce((a, p) => a + p.tipAmount, 0)

  // Mismo orden de campos que el CUDE real: NumFac+FecFac+HorFac+ValFac+CodImp+ValImp...+ValTot+NitOFE+NumAdq+PIN+TipoAmbiente
  const inc = taxes.get('INC8')?.amount ?? 0
  const iva = taxes.get('IVA19')?.amount ?? 0
  const cudeSource = [
    input.number,
    date,
    `${time}${isoOffset(input.issuedAt, input.timezone)}`,
    (total - taxTotal).toFixed(2),
    '01', iva.toFixed(2),
    '04', inc.toFixed(2),
    total.toFixed(2),
    input.seller.nit,
    CONSUMIDOR_FINAL.id,
    'SIMULADO',
    '2'
  ].join('')
  const cude = createHash('sha384').update(cudeSource).digest('hex')
  const qrUrl = `https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=${cude}`

  const payload: PosDocumentPayload = {
    simulated: true,
    warning: 'DOCUMENTO SIMULADO: no fue transmitido ni validado por la DIAN. Sin validez fiscal.',
    denomination: 'Documento equivalente electrónico tiquete de máquina registradora con sistema P.O.S.',
    seller: { name: input.seller.name, nit: input.seller.nit, taxRegime: input.seller.taxRegime },
    authorization: {
      resolution: input.config.resolutionNumber,
      prefix: input.config.prefix,
      rangeFrom: input.config.rangeFrom,
      rangeTo: input.config.rangeTo,
      validFrom: input.config.validFrom,
      validTo: input.config.validTo
    },
    number: input.number,
    consecutive: input.consecutive,
    generatedAt: { date, time },
    issuedAt: { date, time },
    buyer: CONSUMIDOR_FINAL,
    order: input.order,
    lines: input.lines.map((l) => ({
      code: l.code,
      description: l.description,
      qty: l.qty,
      unit: 'UND',
      unitPrice: l.unitPrice,
      total: l.total,
      tax: { code: TAX_CODES_DIAN[l.taxCode], label: TAX_LABEL[l.taxCode], rateBps: l.taxRateBps, amount: l.taxAmount },
      courtesy: l.courtesy ?? null
    })),
    courtesies: courtesySummary(input.lines),
    taxes: taxList,
    subtotal: total - taxTotal,
    taxTotal,
    total,
    tip: { amount: tips, note: 'Propina voluntaria: no hace parte de la base del INC (art. 512-9 ET)' },
    totalWithTip: total + tips,
    payments: input.payments,
    software: { name: input.config.softwareName, maker: input.config.softwareMaker, makerNit: input.config.softwareMakerNit },
    cude: { value: cude, algorithm: 'SHA-384', simulated: true },
    qrUrl,
    environment: 'simulado'
  }
  return { type: 'pos_electronico', provider: 'simulated', providerDocId: null, cude, qrUrl, status: 'simulado', payload }
}

function courtesySummary(lines: FiscalIssueInput['lines']) {
  const comps = lines.filter((l) => l.courtesy)
  if (!comps.length) return null
  return { count: comps.reduce((a, l) => a + l.qty, 0), listValue: comps.reduce((a, l) => a + l.courtesy!.listValue, 0) }
}

export class SimulatedProvider implements FiscalProvider {
  readonly name = 'simulated'
  async issue(input: FiscalIssueInput) {
    return buildSimulatedPos(input)
  }
}
