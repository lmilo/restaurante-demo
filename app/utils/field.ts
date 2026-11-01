import type { ComputedRef, InjectionKey } from 'vue'

/** Contexto que <UiField> pasa a su control (input, textarea, select, numérico) para el ARIA */
export interface FieldContext {
  id: string
  describedBy: ComputedRef<string | undefined>
  invalid: ComputedRef<boolean>
  required: ComputedRef<boolean>
}

export const FIELD_KEY: InjectionKey<FieldContext> = Symbol('field')

export function useFieldContext() {
  return inject(FIELD_KEY, null)
}
