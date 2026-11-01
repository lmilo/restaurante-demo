/** Error de dominio con estado HTTP y código estable para la UI. */
export class DomainError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public data?: Record<string, unknown>
  ) {
    super(message)
  }
}

export const notFound = (what: string) => new DomainError(404, 'not_found', `${what} no encontrado`)
export const conflict = (code: string, message: string, data?: Record<string, unknown>) =>
  new DomainError(409, code, message, data)
export const badRequest = (code: string, message: string, data?: Record<string, unknown>) =>
  new DomainError(400, code, message, data)
