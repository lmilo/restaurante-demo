import { usePlatformDb } from '../../../db/client'
import { listTenants } from '../../../domain/platform/overview'
import { definePlatformHandler } from '../../../utils/platformApi'

export default definePlatformHandler(async () => listTenants(usePlatformDb()))
