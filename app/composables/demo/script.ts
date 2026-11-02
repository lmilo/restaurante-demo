/**
 * Guion del modo presentación. Cada paso dice qué mirar y en qué marco; los que
 * tienen acción se pueden ejecutar solos (POST /api/demo/script/:key) con
 * «Hacerlo por mí» o en «Automático». El orden es el de §4.7 de la propuesta.
 */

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
  key: 'pedido' | 'barra' | 'cortesia' | 'agotado' | 'qr' | 'recoger-parcial' | 'recoger-todo' | 'cuenta' | 'cobro' | 'documento' | 'dashboard'
  title: string
  /** Marco que se resalta */
  frame: FrameId
  /** App que ocupa el centro durante el paso */
  center: CenterId
  /** Qué hacer o mirar, en una o dos frases */
  instruction: string
  /** Tiene acción ejecutable por la API */
  action: boolean
  /** Al entrar al paso (manual o automático) */
  onEnter?: (c: ScriptContext) => Nudge[]
  /** Después de ejecutar la acción por la API, para que el marco muestre el resultado */
  afterRun?: (c: ScriptContext) => Nudge[]
}

const toTable = (c: ScriptContext): Nudge => ({ frame: 'mesera', type: 'demo:navigate', to: `/mesera?mesa=${c.tableId}` })

export const SCRIPT: ScriptStep[] = [
  {
    key: 'pedido',
    title: 'La mesera abre la mesa 4: cócteles, cervezas y algo de picar',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'Toca Mesa 4. Pide 2 Comal Azul «Poco dulce», una margarita escarchada con sal, 2 Budweiser en michelada y empanaditas con alergia al maní. Envía.',
    action: true,
    afterRun: (c) => [toTable(c)]
  },
  {
    key: 'barra',
    title: 'La barra recibe los tragos y la cocina las empanaditas',
    frame: 'cocina',
    center: 'cocina',
    instruction: 'Cada estación ve solo lo suyo: la TV de la barra los cócteles y las cervezas, la de la cocina las empanaditas con «Llegan para el partido» y el bloque rojo ALERGIA · Maní.',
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
    key: 'recoger-parcial',
    title: 'La mesera recoge los Comal Azul y el ticket se encoge',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Mesa 4 › Recoger en los 2 Comal Azul. En la TV de la barra el ticket muestra lo que ya salió y lo que falta.',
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
    title: 'La mesa pide la cuenta',
    frame: 'mesera',
    center: 'caja',
    instruction: 'En la mesera: Pedir la cuenta. La caja la ve de primera, con la cortesía en $ 0 y aparte.',
    action: true,
    afterRun: (c) => [{ frame: 'caja', type: 'demo:click', target: `order-table-${c.tableLabel}`, text: `Mesa ${c.tableLabel}` }]
  },
  {
    key: 'cobro',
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
    key: 'dashboard',
    title: 'El dueño lo ve en vivo, cortesías incluidas',
    frame: 'dashboard',
    center: 'dashboard',
    instruction: 'Ventas, ticket promedio, medios de pago, tiempos de barra y cocina, y cuánto se regaló hoy en cortesías a precio de carta, sin recargar.',
    action: false
  }
]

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
