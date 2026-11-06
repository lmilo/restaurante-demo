import { z } from 'zod'
import { renameDevice } from '../../../domain/devices'

const schema = z.object({ name: z.string().trim().min(1).max(60) })

export default defineStaffHandler(['admin'], async (event, ctx) => renameDevice(ctx.tx, param(event, 'id'), (await body(event, schema)).name), { whileSuspended: true })
