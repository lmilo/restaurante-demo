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
  key: 'pedido' | 'alergia' | 'agotado' | 'qr' | 'recoger-parcial' | 'recoger-todo' | 'cobro' | 'documento' | 'dashboard'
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

export const SCRIPT: ScriptStep[] = [
  {
    key: 'pedido',
    title: 'La mesera abre la mesa 4 y pide con una alergia',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'Toca Mesa 4: se abre la carta. Agrega 2 tacos al pastor «Sin cebolla», tacos de birria con alergia al maní y un guacamole. Envía a cocina.',
    action: true,
    afterRun: (c) => [{ frame: 'mesera', type: 'demo:navigate', to: `/mesera?mesa=${c.tableId}` }]
  },
  {
    key: 'alergia',
    title: 'El pedido entra a la TV con la alergia en rojo',
    frame: 'cocina',
    center: 'cocina',
    instruction: 'El ticket de la mesa 4 trae «Cliente con afán» y el bloque rojo ALERGIA · Maní. La cocina no toca nada: solo mira y cocina.',
    action: false
  },
  {
    key: 'agotado',
    title: 'La mesera marca agotada la gringa',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Agotados › busca «gringa» › actívalo. La TV avisa abajo quién la agotó.',
    action: true
  },
  {
    key: 'qr',
    title: 'La carta QR la marca agotada al instante',
    frame: 'cliente',
    center: 'cocina',
    instruction: 'En el celular del cliente la gringa queda gris con «Agotado hoy», sin recargar. No se oculta: así nadie cree que la carta falla.',
    action: false,
    onEnter: () => [{ frame: 'cliente', type: 'demo:find', target: 'product-gringa-al-pastor', text: 'Gringa al pastor' }]
  },
  {
    key: 'recoger-parcial',
    title: 'La mesera recoge los tacos al pastor y el ticket se encoge',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Mesa 4 › Recoger en Tacos al pastor. En la TV el ticket muestra lo que ya salió y lo que falta.',
    action: true,
    onEnter: (c) => [{ frame: 'mesera', type: 'demo:navigate', to: `/mesera?mesa=${c.tableId}` }]
  },
  {
    key: 'recoger-todo',
    title: 'Recoge el resto y el ticket sale de la TV',
    frame: 'mesera',
    center: 'cocina',
    instruction: 'En la mesera: Recoger todo. El ticket desaparece de la TV y el tiempo de cocina queda medido de enviado a recogido.',
    action: true
  },
  {
    key: 'cobro',
    title: 'Caja cobra dividido y con propina',
    frame: 'caja',
    center: 'caja',
    instruction: 'En caja: Mesa 4 › Partes iguales, 2. Una parte en efectivo con propina del 10 % y la otra por Nequi.',
    action: true,
    onEnter: (c) => [{ frame: 'caja', type: 'demo:click', target: `order-table-${c.tableLabel}`, text: `Mesa ${c.tableLabel}` }],
    // La mesa queda libre en el mapa de la mesera
    afterRun: () => [{ frame: 'mesera', type: 'demo:navigate', to: '/mesera' }]
  },
  {
    key: 'documento',
    title: 'Sale el documento POS simulado',
    frame: 'caja',
    center: 'caja',
    instruction: 'En caja: Documentos › el último. INC 8 % discriminado, consecutivo, CUDE y QR. Es simulado: no se transmite a la DIAN.',
    action: true,
    afterRun: (c) => [
      { frame: 'caja', type: 'demo:click', target: 'tab-documentos', text: 'Documentos' },
      ...(c.fiscalNumber ? [{ frame: 'caja', type: 'demo:click', target: `document-${c.fiscalNumber}`, text: c.fiscalNumber } as Nudge] : [])
    ]
  },
  {
    key: 'dashboard',
    title: 'El dashboard del dueño sube en vivo',
    frame: 'dashboard',
    center: 'dashboard',
    instruction: 'Ventas, ticket promedio, medios de pago y el tiempo de cocina de la mesa 4, sin recargar.',
    action: false
  }
]

export const FRAME_LABEL: Record<FrameId, string> = {
  mesera: 'Mesera',
  cocina: 'Cocina · TV',
  cliente: 'Cliente · QR',
  caja: 'Caja',
  dashboard: 'Dashboard',
  admin: 'Admin'
}

export const FRAME_WHERE: Record<FrameId, string> = {
  mesera: 'Celular de la mesera',
  cocina: 'TV de la cocina',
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
