/**
 * Avisos efímeros (toasts) y su cola global. Los pinta <UiToaster> (montado una vez en app.vue).
 *
 *   const toast = useToast()
 *   toast.success('Pedido enviado')
 *   toast.show({ title: 'Recogido: 2 Azul Talavera', variant: 'neutral', duration: 6000,
 *                action: { label: 'Deshacer', onClick: undo } })
 *
 * Reglas de BRAND.md: dicen qué pasó y qué hacer, sin "¡Ups!". 4–6 s; con "Deshacer", 6 s.
 * Errores de envío usan variant 'danger' (se anuncian con aria-live assertive).
 * Con barra fija abajo: `toast.setOffset(96)` en onMounted y `toast.setOffset(16)` en onBeforeUnmount.
 */

export type ToastVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

export interface ToastAction {
  label: string
  onClick: () => void | Promise<void>
}

export interface ToastInput {
  title: string
  description?: string
  variant?: ToastVariant
  /** Nombre de icono Lucide sin prefijo ("wifi-off"). Por defecto, uno por variante */
  icon?: string
  /** ms; 0 = no se cierra solo */
  duration?: number
  action?: ToastAction
}

export interface Toast extends Required<Pick<ToastInput, 'title' | 'variant' | 'duration'>> {
  id: number
  description?: string
  icon?: string
  action?: ToastAction
}

// Estado de módulo: los toasts solo se crean en el cliente (eventos de usuario o SSE)
const toasts = ref<Toast[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let seq = 0
const MAX_VISIBLE = 3
/** Distancia desde el borde inferior: súbela si la pantalla tiene una barra fija abajo */
const offset = ref(16)
/** Hojas inferiores abiertas: mientras haya una, los avisos suben arriba para no tapar sus botones */
const sheetsOpen = ref(0)

function dismiss(id: number) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id)
}

function show(input: ToastInput): number {
  if (import.meta.server) return -1
  const id = ++seq
  const toast: Toast = {
    id,
    title: input.title,
    description: input.description,
    variant: input.variant ?? 'neutral',
    icon: input.icon,
    action: input.action,
    duration: input.duration ?? (input.action ? 6000 : 4500)
  }
  toasts.value = [...toasts.value, toast].slice(-MAX_VISIBLE)
  if (toast.duration > 0) timers.set(id, setTimeout(() => dismiss(id), toast.duration))
  return id
}

export function useToast() {
  return {
    toasts: readonly(toasts),
    offset: readonly(offset),
    atTop: computed(() => sheetsOpen.value > 0),
    /** Lo llama UiSheet (hoja inferior) al abrir (+1) y cerrar (-1) */
    holdTop: (delta: 1 | -1) => {
      sheetsOpen.value = Math.max(0, sheetsOpen.value + delta)
    },
    /** px desde abajo; p. ej. 96 encima de la barra "Revisar y enviar". Vuelve a 16 al salir */
    setOffset: (px: number) => {
      offset.value = px
    },
    show,
    dismiss,
    success: (title: string, opts: Omit<ToastInput, 'title' | 'variant'> = {}) => show({ ...opts, title, variant: 'success' }),
    warning: (title: string, opts: Omit<ToastInput, 'title' | 'variant'> = {}) => show({ ...opts, title, variant: 'warning' }),
    error: (title: string, opts: Omit<ToastInput, 'title' | 'variant'> = {}) => show({ ...opts, title, variant: 'danger' }),
    info: (title: string, opts: Omit<ToastInput, 'title' | 'variant'> = {}) => show({ ...opts, title, variant: 'info' }),
    clear: () => toasts.value.forEach((t) => dismiss(t.id))
  }
}
