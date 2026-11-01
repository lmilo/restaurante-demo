import { startListener } from '../realtime/listener'
import { startReminders } from '../realtime/reminders'

export default defineNitroPlugin(() => {
  // En build/prerender no hay base: listener y recordatorios arrancan solo con servidor real
  if (import.meta.prerender) return
  startListener().catch((err) => console.error('[realtime] no se pudo iniciar el listener', err))
  startReminders()
})
