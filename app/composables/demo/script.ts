/**
 * Guion del modo presentación. Cada paso dice qué mirar y en qué marco; los que
 * tienen acción se pueden ejecutar solos (POST /api/demo/script/:key) con
 * «Hacerlo por mí» o en «Automático». El orden es el de §4.7 de la propuesta.
 */

import type { TenantModules } from '~~/shared/types'

export type FrameId = 'mesera' | 'cocina' | 'cliente' | 'caja' | 'dashboard' | 'admin'
export type CenterId = 'cocina' | 'caja' | 'dashboard' | 'admin'

/**
 * Orden a un marco por postMessage (lo atiende app/plugins/demo-frame.ts). `target` es el
 * `data-demo` del control (estable); `text` es solo respaldo si el control no lo tiene.
 */
export type Nudge =
  | { frame: FrameId; type: 'demo:navigate'; to: string }
  | { frame: FrameId; type: 'demo:click' | 'demo:find'; target: string; text?: string }

export interface ScriptContext {
  tableId: string
  tableLabel: string
  fiscalNumber: string | null
}

export interface ScriptStep {
  key:
    | 'pedido' | 'barra' | 'cortesia' | 'agotado' | 'qr' | 'pedido-qr' | 'recoger-parcial' | 'recoger-todo'
    | 'cuenta' | 'cobro' | 'documento' | 'cierre' | 'dashboard'
  title: string
  /** Marco que se resalta */
  frame: FrameId
  /** App que ocupa el centro durante el paso */
  center: CenterId
  /** Qué hacer o mirar, en una o dos frases */
  instruction: string
  /** Módulo que el paso exige encendido (`cashier`) o apagado (`!cashier`); sin él, el paso va siempre */
  needs?: 'cashier' | '!cashier' | 'qrOrdering'
  /** Tiene acción ejecutable por la API */
  action: boolean
  /** Al entrar al paso (manual o automático) */
  onEnter?: (c: ScriptContext) => Nudge[]
  /** Después de ejecutar la acción por la API, para que el marco muestre el resultado */
  afterRun?: (c: ScriptContext) => Nudge[]
}

const toTable = (c: ScriptContext): Nudge => ({ frame: 'mesera', type: 'demo:navigate', to: `/mesera?mesa=${c.tableId}` })

const ALL_STEPS: ScriptStep[] = [
  {
    key: 'pedido',
    title: 'La mesera abre la mesa 4: cócteles, cervezas y algo de picar',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'Toca Mesa 4. Pide 2 Azul Talavera «Poco dulce», una margarita escarchada con sal, 2 Budweiser en michelada y quesadillas con alergia al maní. Envía.',
    action: true,
    afterRun: (c) => [toTable(c)]
  },
  {
    key: 'barra',
    title: 'La barra recibe los tragos y la cocina las quesadillas',
    frame: 'cocina',
    center: 'cocina',
    instruction: 'Cada estación ve solo lo suyo: la TV de la barra los cócteles y las cervezas, la de la cocina las quesadillas con «Llegan para el partido» y el bloque rojo ALERGIA · Maní.',
    action: false
  },
  {
    key: 'cortesia',
    title: 'Promo del martes: la Laguna azul va de cortesía',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Tomar pedido › Laguna azul › Cortesía › Promo del día. Llega a la barra como cualquier trago, pero en la cuenta vale $ 0 y queda quién la dio.',
    action: true,
    onEnter: (c) => [toTable(c)],
    afterRun: (c) => [toTable(c)]
  },
  {
    key: 'agotado',
    title: 'Se acabó la fruta: la mesera agota el mojito tropical',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Agotados › busca «mojito tropical» › actívalo. La TV avisa abajo quién lo agotó.',
    action: true
  },
  {
    key: 'qr',
    title: 'La carta QR lo marca agotado al instante',
    frame: 'cliente',
    center: 'cocina',
    instruction: 'En el celular del cliente el mojito tropical queda gris con «Agotado hoy», sin recargar. No se oculta: así nadie cree que la carta falla.',
    action: false,
    onEnter: () => [{ frame: 'cliente', type: 'demo:find', target: 'product-mojito-tropical', text: 'Mojito tropical' }]
  },
  {
    key: 'pedido-qr',
    needs: 'qrOrdering',
    title: 'El cliente pide otra ronda desde el QR de su mesa',
    frame: 'cliente',
    center: 'cocina',
    instruction: 'En el celular del cliente: 2 limonadas naturales y unos nachos › Enviar pedido. Llegan a la barra y a la cocina sin pasar por la mesera, que recibe el aviso en la mesa 4.',
    action: true,
    afterRun: (c) => [toTable(c)]
  },
  {
    key: 'recoger-parcial',
    title: 'La mesera recoge los Azul Talavera y el ticket se encoge',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Mesa 4 › Recoger en los 2 Azul Talavera. En la TV de la barra el ticket muestra lo que ya salió y lo que falta.',
    action: true,
    onEnter: (c) => [toTable(c)]
  },
  {
    key: 'recoger-todo',
    title: 'Recoge el resto y los tickets salen de las TV',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Recoger todo. Los tickets desaparecen y el tiempo de barra y cocina queda medido de enviado a recogido.',
    action: true
  },
  {
    key: 'cuenta',
    needs: 'cashier',
    title: 'La mesa pide la cuenta',
    frame: 'mesera',
    center: 'caja',
    instruction: 'En la mesera: Pedir la cuenta. La caja la ve de primera, con la cortesía en $ 0 y aparte.',
    action: true,
    afterRun: (c) => [{ frame: 'caja', type: 'demo:click', target: `order-table-${c.tableLabel}`, text: `Mesa ${c.tableLabel}` }]
  },
  {
    key: 'cobro',
    needs: 'cashier',
    title: 'Caja cobra en partes iguales y con propina',
    frame: 'caja',
    center: 'caja',
    instruction: 'En caja: Mesa 4 › Iguales, 2. Una parte en efectivo con propina del 10 % y la otra por Nequi. La cortesía no suma INC ni entra en las partes.',
    action: true,
    onEnter: (c) => [{ frame: 'caja', type: 'demo:click', target: `order-table-${c.tableLabel}`, text: `Mesa ${c.tableLabel}` }],
    // La mesa queda libre en el mapa de la mesera
    afterRun: () => [{ frame: 'mesera', type: 'demo:navigate', to: '/mesera' }]
  },
  {
    key: 'documento',
    needs: 'cashier',
    title: 'Sale el documento POS simulado, con la cortesía',
    frame: 'caja',
    center: 'caja',
    instruction: 'En caja: Documentos › el último. INC 8 % discriminado, la Laguna azul como cortesía en $ 0, consecutivo, CUDE y QR. Es simulado: no se transmite a la DIAN.',
    action: true,
    afterRun: (c) => [
      { frame: 'caja', type: 'demo:click', target: 'tab-documentos', text: 'Documentos' },
      ...(c.fiscalNumber ? [{ frame: 'caja', type: 'demo:click', target: `document-${c.fiscalNumber}`, text: c.fiscalNumber } as Nudge] : [])
    ]
  },
  {
    key: 'cierre',
    needs: '!cashier',
    title: 'La mesera cierra la mesa',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Mesa 4 › Cerrar mesa. Sin caja no hay cobro ni documento: la cuenta queda cerrada y la mesa libre en el mapa.',
    action: true,
    afterRun: () => [{ frame: 'mesera', type: 'demo:navigate', to: '/mesera' }]
  },
  {
    key: 'dashboard',
    title: 'El dueño lo ve en vivo, cortesías incluidas',
    frame: 'dashboard',
    center: 'dashboard',
    instruction: 'Ventas, ticket promedio, medios de pago, tiempos de barra y cocina, y cuánto se regaló hoy en cortesías a precio de carta, sin recargar.',
    action: false
  }
]

const NO_CASHIER_DASHBOARD =
  'Cuentas abiertas y cerradas, lo más pedido, tiempos de barra y cocina y cuántas cortesías se dieron hoy, sin recargar. Sin caja no hay montos.'

/** Guion según los módulos del bar: lo que no contrató no se muestra (sin caja no hay cobro ni documento) */
export function scriptFor(modules: Pick<TenantModules, 'cashier' | 'qrOrdering'>): ScriptStep[] {
  return ALL_STEPS.filter((s) => {
    if (s.needs === 'cashier') return modules.cashier
    if (s.needs === '!cashier') return !modules.cashier
    if (s.needs === 'qrOrdering') return modules.qrOrdering
    return true
  }).map((s) => (s.key === 'dashboard' && !modules.cashier ? { ...s, instruction: NO_CASHIER_DASHBOARD } : s))
}

export const FRAME_LABEL: Record<FrameId, string> = {
  mesera: 'Mesera',
  cocina: 'Barra · TV',
  cliente: 'Cliente · QR',
  caja: 'Caja',
  dashboard: 'Dashboard',
  admin: 'Admin'
}

export const FRAME_WHERE: Record<FrameId, string> = {
  mesera: 'Celular de la mesera',
  cocina: 'TV de la barra',
  cliente: 'Celular del cliente',
  caja: 'Caja',
  dashboard: 'Dashboard del dueño',
  admin: 'Admin de carta'
}

export const FRAME_ICON: Record<FrameId, string> = {
  mesera: 'smartphone',
  cocina: 'tv',
  cliente: 'qr-code',
  caja: 'banknote',
  dashboard: 'chart-column',
  admin: 'settings'
}

export const FRAME_IDS: FrameId[] = ['mesera', 'cocina', 'caja', 'dashboard', 'admin', 'cliente']

/** Marcos, pestañas del centro y atajos según el plan del bar: sin caja no hay marco ni pestaña de caja */
export function layoutFor(cashier: boolean) {
  const frameIds = FRAME_IDS.filter((id) => cashier || id !== 'caja')
  const focusIds: FrameId[] = ['mesera', 'cocina', 'cliente', ...(cashier ? (['caja'] as const) : []), 'dashboard']
  const focusItems = focusIds.map((id, i) => ({ id, key: String(i + 1) }))
  const centerIds: CenterId[] = ['cocina', ...(cashier ? (['caja'] as const) : []), 'dashboard', 'admin']
  const centers = centerIds.map((id) => ({ id, key: focusItems.find((f) => f.id === id)?.key ?? String(focusItems.length + 1) }))
  return { frameIds, focusItems, centers }
}
