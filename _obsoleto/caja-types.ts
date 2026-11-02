/** Forma de `document` en GET /api/fiscal/documents/:id (docs/API.md §8). El handler lo devuelve sin tipar (JSON) */
export interface PosLine {
  code: string
  description: string
  qty: number
  unit: string
  unitPrice: number
  total: number
  tax: { code: string; label: string; rateBps: number; amount: number }
}

export interface PosDocumentData {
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
  order: { id: string; number: number; channel: string; tableLabel: string | null }
  lines: PosLine[]
  taxes: { code: string; label: string; rateBps: number; base: number; amount: number }[]
  subtotal: number
  taxTotal: number
  total: number
  tip: { amount: number; note: string } | null
  totalWithTip: number
  payments: { method: string; amount: number; tipAmount: number; reference: string | null }[]
  software: { name: string; maker: string; makerNit: string }
  cude: { value: string; algorithm: string; simulated: boolean }
  qrUrl: string
  environment: string
}

export interface PosDocumentView {
  id: string
  orderId: string
  number: string
  cude: string
  qrUrl: string
  status: string
  issuedAt: string
  document: PosDocumentData
}
