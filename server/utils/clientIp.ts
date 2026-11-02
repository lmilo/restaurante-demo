import type { H3Event } from 'h3'

/**
 * IP real del cliente para el freno de login.
 *
 * `X-Forwarded-For` lo escribe el cliente: cada proxy solo AGREGA la IP que vio al
 * final. Con N proxies de confianza (NUXT_TRUSTED_PROXY_HOPS, 1 en Render) la IP
 * real es la N-ésima desde el final; todo lo anterior puede ser inventado. Sin
 * proxy configurado se usa la dirección del socket y la cabecera se ignora.
 */
export function clientIpFrom(socketIp: string | undefined, xff: string | undefined, trustedHops: number): string {
  const hops = Number.isInteger(trustedHops) && trustedHops > 0 ? trustedHops : 0
  if (hops > 0 && xff) {
    const chain = xff.split(',').map((s) => s.trim()).filter(Boolean)
    if (chain.length >= hops) return chain[chain.length - hops]!
  }
  return socketIp || 'unknown'
}

export function clientIp(event: H3Event): string {
  const hops = Number(useRuntimeConfig(event).trustedProxyHops ?? 0)
  return clientIpFrom(event.node.req.socket?.remoteAddress, getHeader(event, 'x-forwarded-for'), hops)
}
