/**
 * Escenario de /demo: qué marcos hay, de qué tamaño nativo, cómo se reparten las tres columnas
 * (19/62/19, o 70 % la enfocada) y la sesión de cada marco (token por rol, POST /api/demo/frames).
 * Todos los marcos viven en una capa con posición absoluta: enfocar uno solo cambia su transform;
 * moverlos en el DOM recargaría los iframes.
 */
import type { ApiResponse } from '~~/shared/types/api'
import { FRAME_LABEL, type CenterId, type FrameId } from '~/composables/demo/script'

export type FramesResponse = ApiResponse<'/api/demo/frames', 'post'>
/** Lo que necesita el escenario: lo traen /api/demo/frames y también /api/demo/reset */
export type DemoFrames = Pick<FramesResponse, 'frames' | 'table'>

interface Native { w: number; h: number; bezel: number; radius: number; kind: 'phone' | 'tv' | 'desk' }
const PHONE: Native = { w: 390, h: 844, bezel: 12, radius: 54, kind: 'phone' }
const DESK: Native = { w: 1440, h: 900, bezel: 10, radius: 14, kind: 'desk' }
export const NATIVE: Record<FrameId, Native> = {
  mesera: PHONE,
  cliente: PHONE,
  cocina: { w: 1920, h: 1080, bezel: 16, radius: 20, kind: 'tv' },
  caja: DESK,
  dashboard: DESK,
  admin: DESK
}
export const FRAME_IDS: FrameId[] = ['mesera', 'cocina', 'caja', 'dashboard', 'admin', 'cliente']
export const CENTERS: { id: CenterId; key: string }[] = [
  { id: 'cocina', key: '2' },
  { id: 'caja', key: '4' },
  { id: 'dashboard', key: '5' },
  { id: 'admin', key: '6' }
]
export const FOCUS_ITEMS: { id: FrameId; key: string }[] = [
  { id: 'mesera', key: '1' },
  { id: 'cocina', key: '2' },
  { id: 'cliente', key: '3' },
  { id: 'caja', key: '4' },
  { id: 'dashboard', key: '5' }
]
const LABEL_H = 30

export type Column = 'left' | 'center' | 'right'
export function columnOf(id: FrameId): Column {
  return id === 'mesera' ? 'left' : id === 'cliente' ? 'right' : 'center'
}

export interface Box { x: number; y: number; w: number; h: number; k: number }

export function useDemoStage(stage: Ref<HTMLElement | null>) {
  const { api } = useApi()

  // ── sesión de cada marco ──
  const setup = ref<DemoFrames | null>(null)
  const setupError = ref<string | null>(null)
  async function framesReq() {
    const r = await api('/api/demo/frames', { method: 'POST', toast: false })
    return r
  }
  async function loadFrames() {
    setupError.value = null
    try {
      const r = await framesReq()
      setup.value = { frames: r.frames, table: r.table }
    } catch (e) {
      setupError.value = (e as Error).message || 'No se pudo preparar el modo presentación.'
    }
  }

  function srcFor(id: FrameId) {
    const s = setup.value
    if (!s) return ''
    const t = (role: keyof DemoFrames['frames']) => encodeURIComponent(s.frames[role]?.token ?? '')
    switch (id) {
      case 'mesera': return `/mesera?demoFrame=${t('mesera')}`
      case 'cocina': return `/cocina?demoFrame=${t('cocina')}`
      case 'caja': return `/caja?demoFrame=${t('caja')}`
      case 'dashboard': return `/dashboard?demoFrame=${t('admin')}`
      case 'admin': return `/admin?demoFrame=${t('admin')}`
      case 'cliente': return s.table ? `/carta/${s.table.qrToken}` : ''
    }
  }

  function frameName(id: FrameId) {
    const s = setup.value
    const who = id === 'mesera' ? s?.frames.mesera?.name : id === 'caja' ? s?.frames.caja?.name : id === 'cliente' && s?.table ? `mesa ${s.table.label}` : null
    return who ? `${FRAME_LABEL[id]} · ${who}` : FRAME_LABEL[id]
  }

  // ── reparto y escala ──
  const center = ref<CenterId>('cocina')
  /** Columna enfocada («pantalla completa por rol»): ocupa el 70 % y las otras quedan de miniatura */
  const focus = ref<Column | null>(null)
  /** Admin se monta la primera vez que se abre: no hace falta en el guion */
  const mounted = reactive<Record<FrameId, boolean>>({ mesera: true, cocina: true, cliente: true, caja: true, dashboard: true, admin: false })
  const size = reactive({ w: 0, h: 0 })

  const boxes = computed(() => {
    const W = size.w
    const H = size.h
    const out = {} as Record<FrameId, Box>
    if (!W || !H) return out
    const gap = Math.max(12, Math.round(W * 0.016))
    const frac = (col: Column) => (focus.value ? (focus.value === col ? 0.7 : 0.15) : col === 'center' ? 0.62 : 0.19)
    const usable = W - 2 * gap
    const colX = { left: 0, center: usable * frac('left') + gap, right: usable * (frac('left') + frac('center')) + 2 * gap }
    for (const id of FRAME_IDS) {
      const col = columnOf(id)
      const n = NATIVE[id]
      const nw = n.w + 2 * n.bezel
      const nh = n.h + 2 * n.bezel
      const cw = usable * frac(col)
      const ch = H - LABEL_H
      const k = Math.min(cw / nw, ch / nh)
      const w = nw * k
      const h = nh * k
      // Arriba alineados: las etiquetas quedan en una sola línea y el aire sobra abajo, no en medio
      out[id] = { x: colX[col] + (cw - w) / 2, y: LABEL_H + Math.min(8, (ch - h) / 2), w, h, k }
    }
    return out
  })

  function visible(id: FrameId) {
    return columnOf(id) !== 'center' || center.value === id
  }
  function showCenter(id: CenterId) {
    mounted[id] = true
    center.value = id
  }
  function focusFrame(id: FrameId | null) {
    if (!id) {
      focus.value = null
      return
    }
    if (columnOf(id) === 'center') showCenter(id as CenterId)
    focus.value = columnOf(id)
  }

  let ro: ResizeObserver | null = null
  onMounted(() => {
    ro = new ResizeObserver(([entry]) => {
      if (!entry) return
      size.w = entry.contentRect.width
      size.h = entry.contentRect.height
    })
    if (stage.value) ro.observe(stage.value)
  })
  onBeforeUnmount(() => ro?.disconnect())

  return { setup, setupError, loadFrames, srcFor, frameName, center, focus, mounted, boxes, visible, showCenter, focusFrame }
}
