/** «30 s», «1 min», «5 min»: cuánto falta para volver a intentar (freno de PIN o de código) */
export function waitLabel(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds))
  return s < 60 ? `${s} s` : `${Math.ceil(s / 60)} min`
}
