/** Canales SSE. Un evento lleva la lista de canales a los que interesa. */
export const CH = {
  waiter: 'waiter',
  menu: 'menu',
  cashier: 'cashier',
  dashboard: 'dashboard',
  kitchen: (stationId: string) => `kitchen:${stationId}`
} as const

export const ALL_STAFF_CHANNELS = [CH.waiter, CH.menu, CH.cashier, CH.dashboard, 'kitchen']

/**
 * ¿Le interesa el evento a un suscriptor de estos canales?
 * - Suscribirse a "kitchen" recibe los eventos de todas las estaciones.
 * - Un evento al canal "kitchen" (difusión: agotados, cierre de orden, reinicio)
 *   llega a cualquier suscriptor de cocina, también a los de "kitchen:<id>".
 */
export function matchesChannels(eventChannels: string[], subscribed: string[]): boolean {
  return eventChannels.some(
    (c) =>
      subscribed.includes(c) ||
      (c.startsWith('kitchen:') && subscribed.includes('kitchen')) ||
      (c === 'kitchen' && subscribed.some((s) => s.startsWith('kitchen')))
  )
}
