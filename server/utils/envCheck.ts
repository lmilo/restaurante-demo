import { z } from 'zod'

const present = z.string().trim().min(1, 'falta')
const pgUrl = present.refine((v) => /^postgres(ql)?:\/\//.test(v), 'no es una URL de Postgres')

const schema = z.object({
  DATABASE_URL: pgUrl,
  DATABASE_URL_PLATFORM: pgUrl,
  // iron (nuxt-auth-utils) exige 32 o más; sin esto falla con un 500 críptico en el primer login
  NUXT_SESSION_PASSWORD: present.refine((v) => v.length >= 32, 'mínimo 32 caracteres'),
  NUXT_PLATFORM_SECRET_KEY: present.refine((v) => Buffer.from(v, 'base64').length === 32, 'debe ser 32 bytes en base64'),
  // Detrás del proxy de Render, con 0 todos los clientes compartirían un solo contador de frenos
  NUXT_TRUSTED_PROXY_HOPS: present.refine((v) => Number.isInteger(Number(v)) && Number(v) >= 1, 'debe ser un entero >= 1'),
  // El disco de Render es efímero: el logo solo puede vivir en el bucket
  NUXT_S3_ENDPOINT: present.refine((v) => /^https?:\/\//.test(v), 'debe empezar por https://'),
  NUXT_S3_BUCKET: present,
  NUXT_S3_ACCESS_KEY_ID: present,
  NUXT_S3_SECRET_ACCESS_KEY: present,
  NUXT_PUBLIC_SITE_URL: present.refine((v) => /^https:\/\/[^\s/]+/.test(v), 'debe ser una URL https://')
})

export const REQUIRED_PRODUCTION_ENV = Object.keys(schema.shape)

export interface EnvProblem {
  name: string
  reason: string
}

/** Devuelve las variables que faltan o no son válidas. Nunca incluye valores: solo nombre y motivo. */
export function validateProductionEnv(env: Record<string, string | undefined>): EnvProblem[] {
  const input = Object.fromEntries(REQUIRED_PRODUCTION_ENV.map((k) => [k, env[k] ?? '']))
  const parsed = schema.safeParse(input)
  if (parsed.success) return []
  const seen = new Set<string>()
  const problems: EnvProblem[] = []
  for (const issue of parsed.error.issues) {
    const name = String(issue.path[0])
    if (seen.has(name)) continue
    seen.add(name)
    // «Too small» de .min(1) es el caso vacío: se dice «falta» en vez del mensaje genérico de zod
    problems.push({ name, reason: input[name] ? issue.message : 'falta' })
  }
  return problems
}

export function formatEnvProblems(problems: EnvProblem[]): string {
  return `Configuración de producción incompleta. Corrige estas variables y reinicia:\n${problems.map((p) => `  - ${p.name}: ${p.reason}`).join('\n')}`
}
