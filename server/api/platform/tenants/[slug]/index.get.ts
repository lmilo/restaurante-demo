import { usePlatformDb } from '../../../../db/client'
import { tenantDetail } from '../../../../domain/platform/overview'
import { definePlatformHandler, platformSlug } from '../../../../utils/platformApi'

export default definePlatformHandler(async (event) => tenantDetail(usePlatformDb(), platformSlug(event)))
