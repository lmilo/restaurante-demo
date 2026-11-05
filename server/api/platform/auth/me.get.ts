import { definePlatformHandler } from '../../../utils/platformApi'

export default definePlatformHandler(
  async (_event, { session, user }) => ({
    user: { id: user.id, email: user.email, name: user.name },
    mfa: !!session.mfaAt,
    enrolled: !!user.totpConfirmedAt
  }),
  { mfa: false }
)
