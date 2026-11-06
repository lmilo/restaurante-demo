import { z } from 'zod'

const TYPES: Record<string, string> = {
  string: 'texto',
  number: 'un número',
  int: 'un número entero',
  boolean: 'verdadero o falso',
  array: 'una lista',
  object: 'un objeto',
  null: 'nulo'
}

const UNITS = { string: 'caracteres', array: 'elementos', set: 'elementos' } as const

const FORMATS: Record<string, string> = {
  uuid: 'no es un identificador válido',
  guid: 'no es un identificador válido',
  url: 'no es una dirección web válida',
  email: 'no es un correo válido',
  regex: 'tiene un formato inválido'
}

type Issue = {
  code: string
  input?: unknown
  expected?: string
  origin?: string
  minimum?: number | bigint
  maximum?: number | bigint
  inclusive?: boolean
  format?: string
  values?: unknown[]
  keys?: string[]
}

function received(input: unknown) {
  return input === undefined || input === null ? 'es obligatorio' : null
}

/**
 * Mensajes de validación en español para toda la API: un solo traductor central
 * en lugar de parches por endpoint. Un mensaje explícito en el esquema gana.
 */
export function spanishIssue(iss: Issue): string | undefined {
  switch (iss.code) {
    case 'invalid_type':
      return received(iss.input) ?? `debe ser ${TYPES[iss.expected ?? ''] ?? 'un valor válido'}`
    case 'too_small': {
      const n = Number(iss.minimum)
      const unit = UNITS[iss.origin as keyof typeof UNITS]
      if (unit) return n <= 1 && iss.origin === 'string' ? 'no puede estar vacío' : `debe tener al menos ${n} ${unit}`
      return iss.inclusive === false ? `debe ser mayor que ${n}` : `debe ser como mínimo ${n}`
    }
    case 'too_big': {
      const n = Number(iss.maximum)
      const unit = UNITS[iss.origin as keyof typeof UNITS]
      if (unit) return `debe tener como máximo ${n} ${unit}`
      return iss.inclusive === false ? `debe ser menor que ${n}` : `debe ser como máximo ${n}`
    }
    case 'invalid_format':
      return FORMATS[iss.format ?? ''] ?? 'tiene un formato inválido'
    case 'invalid_value':
      return `debe ser uno de: ${(iss.values ?? []).map(String).join(', ')}`
    case 'not_multiple_of':
      return 'no es un múltiplo válido'
    case 'unrecognized_keys':
      return `campos no permitidos: ${(iss.keys ?? []).join(', ')}`
    case 'invalid_union':
      return 'no tiene un formato válido'
    default:
      return 'valor inválido'
  }
}

/**
 * Registra el traductor en la zod del servidor. Un `import './zodEs'` solo por su efecto NO basta: Nitro
 * trata los módulos de usuario como libres de efectos y el bundle de producción descartaba la llamada
 * (los mensajes salían en inglés). Por eso la llama server/plugins/zod-es.ts, que sí se conserva siempre.
 */
export function installZodEs() {
  z.config({ customError: (iss) => spanishIssue(iss as Issue) })
}

installZodEs()
