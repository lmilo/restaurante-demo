import { sql } from 'drizzle-orm'
import { useDb } from '../db/client'
import { subscriberCount } from '../realtime/hub'

export default defineEventHandler(async () => {
  await useDb().execute(sql`select 1`)
  return { ok: true, sseSubscribers: subscriberCount(), demoMode: useRuntimeConfig().demoMode }
})
