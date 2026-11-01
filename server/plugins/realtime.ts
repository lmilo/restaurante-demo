import { startListener } from '../realtime/listener'

export default defineNitroPlugin(() => {
  // En build/prerender no hay base: el listener arranca solo con servidor real
  if (import.meta.prerender) return
  startListener().catch((err) => console.error('[realtime] no se pudo iniciar el listener', err))
})
