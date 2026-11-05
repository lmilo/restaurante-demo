import { welcomeSteps, type WelcomeStep } from '~~/shared/utils/welcome'

/**
 * Estado de la lista de bienvenida (/admin/bienvenida) con las APIs que el admin ya usa.
 * El estado es global (useState): la barra del admin muestra la entrada mientras falten pasos
 * sin repetir las consultas en cada página.
 */
export function useWelcome() {
  const { api } = useApi()
  const steps = useState<WelcomeStep[] | null>('welcome-steps', () => null)
  const qrOrdering = useState('welcome-qr', () => false)
  const failed = useState('welcome-failed', () => false)
  const loading = useState('welcome-loading', () => false)

  async function load(force = false) {
    if (loading.value || (steps.value && !force)) return
    loading.value = true
    failed.value = false
    try {
      const s = await api('/api/admin/settings', { toast: false })
      const p = await api('/api/admin/products', { toast: false })
      const t = await api('/api/admin/tables', { toast: false })
      const d = await api('/api/admin/devices', { toast: false })
      qrOrdering.value = s.settings.modules.qrOrdering
      steps.value = welcomeSteps({
        brand: s.settings.brand,
        productCount: p.length,
        tableCount: t.filter((x) => x.active).length,
        activeDeviceCount: d.filter((x) => !x.revokedAt).length,
        qrOrdering: qrOrdering.value
      })
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  const doneCount = computed(() => steps.value?.filter((x) => x.done).length ?? 0)
  const total = computed(() => steps.value?.length ?? 0)
  const pending = computed(() => !!steps.value && doneCount.value < total.value)
  return { steps, qrOrdering, failed, loading, load, doneCount, total, pending }
}
