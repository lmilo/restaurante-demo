import { definePlatformHandler } from '../../../utils/platformApi'
import { clearPlatformCookie } from '../../../utils/platformSession'
import { revokeSession } from '../../../domain/platform/sessions'

export default definePlatformHandler(
  async (event, { session }) => {
    await revokeSession(session.id)
    clearPlatformCookie(event)
    return { ok: true }
  },
  { mfa: false }
)
