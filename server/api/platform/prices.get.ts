import { usePlatformDb } from '../../db/client'
import { listPrices } from '../../domain/platform/prices'
import { definePlatformHandler } from '../../utils/platformApi'

export default definePlatformHandler(async () => listPrices(usePlatformDb()))
