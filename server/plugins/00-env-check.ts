import { formatEnvProblems, validateProductionEnv } from '../utils/envCheck'

// Prefijo 00: Nitro carga los plugins en orden alfabético y este debe fallar antes de abrir el listener
export default defineNitroPlugin(() => {
  if (import.meta.dev || import.meta.prerender || process.env.NODE_ENV !== 'production') return
  const problems = validateProductionEnv(process.env)
  if (problems.length) throw new Error(formatEnvProblems(problems))
})
