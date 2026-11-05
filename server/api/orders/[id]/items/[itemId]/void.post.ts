import { z } from 'zod'
import { verifyPin } from '../../../../../domain/auth'
import { DomainError } from '../../../../../domain/errors'
import { VOID_APPROVER_ROLES, voidItem } from '../../../../../domain/orders'
import { pin, reason } from '../../../../../utils/schemas'

const schema = z.object({
  reason,
  /** Aprobación de admin o cajero para anular un plato ya servido (la pide la mesera) */
  approval: z.object({ userId: z.uuid(), pin }).optional()
})

export default defineStaffHandler(['mesero', 'admin', 'cajero'], async (event, ctx, auth) => {
  const input = await body(event, schema)
  // El PIN del aprobador pasa por el mismo freno que el login (transacción propia: el fallo cuenta).
  // 403 y no 401: un PIN de aprobación errado no debe sacar a la mesera de su sesión
  const approvedBy = input.approval
    ? await verifyPin({ tenantId: auth.tenantId, ...input.approval, ip: clientIp(event), roles: VOID_APPROVER_ROLES }).then(
        (u) => u.id,
        (err) => {
          if (err instanceof DomainError && err.code === 'invalid_pin') {
            throw new DomainError(403, 'approval_invalid', 'PIN de aprobación incorrecto', err.data)
          }
          throw err
        }
      )
    : null
  return voidItem(ctx, param(event, 'id'), param(event, 'itemId'), input.reason, { role: auth.role, approvedBy })
}, { whileSuspended: true })
