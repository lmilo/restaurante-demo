import { publicMenuBySlug } from '../../../../domain/publicMenu'

/** Carta pública sin mesa (/m/<slug>): solo lectura. 404 genérico si el tenant la tiene apagada */
export default defineEventHandler(async (event) => {
  try {
    return await publicMenuBySlug(getRouterParam(event, 'slug') ?? '', !!useRuntimeConfig(event).demoMode)
  } catch (err) {
    throw toHttpError(err)
  }
})
