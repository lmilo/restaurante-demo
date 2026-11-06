/**
 * Logger JSON de una línea por stdout (Render lo recoge tal cual). Sin dependencias.
 * Regla: nunca registrar cuerpos, cookies, tokens, PINs ni datos personales. Por eso el contexto
 * pasa por `redact`: toda clave sensible sale como [redacted] y los errores se reducen a nombre,
 * código y primera línea del mensaje (el resto de un error de Postgres trae la consulta y sus parámetros).
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export type LogContext = Record<string, unknown>

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

const SENSITIVE = /pass|pin|token|secret|cookie|authorization|auth|session|body|payload|key|hash|credential|otp|totp|recovery|email|phone|name|document|address|query|params|signature|mac/i

const MAX_DEPTH = 4
const MAX_STRING = 300

export function redact(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return serializeError(value)
  if (value === null || typeof value !== 'object') {
    return typeof value === 'string' && value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value
  }
  if (depth >= MAX_DEPTH) return '[truncated]'
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1))
  const out: LogContext = {}
  for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? '[redacted]' : redact(v, depth + 1)
  return out
}

export function serializeError(err: Error): LogContext {
  const e = err as Error & { code?: unknown; cause?: { code?: unknown }; statusCode?: unknown }
  return {
    errName: err.name,
    // El código de Postgres vive en err.cause (drizzle envuelve el error del driver)
    errCode: typeof e.code === 'string' ? e.code : typeof e.cause?.code === 'string' ? e.cause.code : undefined,
    status: typeof e.statusCode === 'number' ? e.statusCode : undefined,
    errMessage: err.message.split('\n')[0]?.slice(0, 200)
  }
}

export interface Logger {
  debug(msg: string, ctx?: LogContext): void
  info(msg: string, ctx?: LogContext): void
  warn(msg: string, ctx?: LogContext): void
  error(msg: string, ctx?: LogContext): void
  child(base: LogContext): Logger
}

export function createLogger(write: (line: string) => void, base: LogContext = {}, minLevel: LogLevel = 'info'): Logger {
  const emit = (level: LogLevel, msg: string, ctx?: LogContext) => {
    if (LEVELS[level] < LEVELS[minLevel]) return
    // level, msg y time van después del contexto: un contexto no puede pisarlos
    const line = { ...(redact({ ...base, ...ctx }) as LogContext), level, msg, time: new Date().toISOString() }
    write(JSON.stringify(line))
  }
  return {
    debug: (m, c) => emit('debug', m, c),
    info: (m, c) => emit('info', m, c),
    warn: (m, c) => emit('warn', m, c),
    error: (m, c) => emit('error', m, c),
    child: (extra) => createLogger(write, { ...base, ...extra }, minLevel)
  }
}

const fromEnv = (): LogLevel => {
  const v = process.env.LOG_LEVEL
  return v === 'debug' || v === 'info' || v === 'warn' || v === 'error' ? v : 'info'
}

export const logger: Logger = createLogger((line) => process.stdout.write(`${line}\n`), {}, fromEnv())

/** Los tokens de QR, activación y marco van en la ruta: se enmascaran los segmentos largos o con forma de id */
export const safeRoute = (path: string) =>
  path
    .split('?')[0]!
    .split('/')
    .map((seg) => (seg.length >= 16 || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(seg) ? ':id' : seg))
    .join('/')
