import { definePlatformHandler } from '../../../../utils/platformApi'
import { startEnrollment } from '../../../../domain/platform/auth'

// El secreto sale solo aquí (para teclearlo a mano si el QR no se puede escanear); en BD queda cifrado
export default definePlatformHandler(async (_event, ctx) => startEnrollment(ctx), { mfa: false })
