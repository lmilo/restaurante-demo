import { z } from 'zod'
import { usePlatformDb } from '../../../db/client'
import { generateCharges } from '../../../domain/platform/charges'
import { body } from '../../../utils/api'
import { isoMonth } from '../../../utils/schemas'
import { definePlatformHandler } from '../../../utils/platformApi'

const schema = z.object({ month: isoMonth() })

export default definePlatformHandler(async (event, { user }) => generateCharges(usePlatformDb(), (await body(event, schema)).month, user.id))
