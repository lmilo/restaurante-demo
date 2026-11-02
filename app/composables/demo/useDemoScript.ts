/**
 * Guion de /demo: paso actual, «Hacerlo por mí» (POST /api/demo/script/:step), órdenes a los
 * marcos por postMessage y el modo Automático. Cada arranque del Automático lleva un número de
 * generación: si se pausa y se vuelve a arrancar rápido, el bucle viejo se detiene solo y nunca
 * quedan dos vivos.
 */
import { SCRIPT, type CenterId, type FrameId, type Nudge, type ScriptContext, type ScriptStep } from '~/composables/demo/script'

interface ScriptHooks {
  /** Al entrar a un paso: qué app va al centro y qué columna se enfoca */
  onStep: (center: CenterId, frame: FrameId) => void
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function useDemoScript(iframes: Map<FrameId, HTMLIFrameElement>, hooks: ScriptHooks) {
  const { api } = useApi()

  const stepIndex = ref(0)
  const step = computed(() => SCRIPT[stepIndex.value]!)
  const ctx = reactive<ScriptContext>({ tableId: '', tableLabel: '4', fiscalNumber: null })
  const running = ref(false)
  const auto = ref(false)
  const done = reactive(new Set<number>())
  let generation = 0

  function post(n: Nudge) {
    const win = iframes.get(n.frame)?.contentWindow
    if (!win) return
    const { frame: _frame, ...msg } = n
    win.postMessage(msg, window.location.origin)
  }
  async function sendNudges(list: Nudge[]) {
    for (const n of list) {
      post(n)
      await wait(450)
    }
  }

  async function go(i: number) {
    if (i < 0 || i >= SCRIPT.length) return
    stepIndex.value = i
    const s = SCRIPT[i]!
    hooks.onStep(s.center, s.frame)
    if (s.onEnter) {
      await wait(300)
      await sendNudges(s.onEnter(ctx))
    }
  }

  // Ruta dinámica en una función propia con el resultado en una const (trampa de TS, UI.md §6)
  async function callStep(key: ScriptStep['key']) {
    const r = await api(`/api/demo/script/${key}`, { method: 'POST' })
    return r
  }

  async function runStep() {
    const s = step.value
    if (!s.action || running.value) return
    running.value = true
    try {
      const r = await callStep(s.key)
      if ('fiscalNumber' in r && r.fiscalNumber) ctx.fiscalNumber = r.fiscalNumber
      done.add(stepIndex.value)
      if (s.afterRun) {
        await wait(500)
        await sendNudges(s.afterRun(ctx))
      }
    } catch {
      stopAuto()
    } finally {
      running.value = false
    }
  }

  function next() {
    if (stepIndex.value < SCRIPT.length - 1) void go(stepIndex.value + 1)
  }
  function prev() {
    if (stepIndex.value > 0) void go(stepIndex.value - 1)
  }

  function stopAuto() {
    generation++
    auto.value = false
  }

  /** Automático: cada paso se anuncia, se ejecuta por la API y se deja ver antes de seguir */
  async function toggleAuto() {
    if (auto.value) return stopAuto()
    const mine = ++generation
    const alive = () => generation === mine
    auto.value = true
    try {
      await go(stepIndex.value === SCRIPT.length - 1 ? 0 : stepIndex.value)
      while (alive()) {
        await wait(2200)
        if (!alive()) return
        if (step.value.action && !done.has(stepIndex.value)) await runStep()
        await wait(step.value.action ? 3800 : 2600)
        if (!alive() || stepIndex.value >= SCRIPT.length - 1) return
        await go(stepIndex.value + 1)
      }
    } finally {
      // Al terminar el último paso (o al fallar) el botón vuelve a «Automático»
      if (alive()) auto.value = false
    }
  }

  function restart() {
    stopAuto()
    done.clear()
    ctx.fiscalNumber = null
  }

  onBeforeUnmount(stopAuto)

  return { SCRIPT, stepIndex, step, ctx, running, auto, done, go, next, prev, runStep, toggleAuto, stopAuto, restart }
}
