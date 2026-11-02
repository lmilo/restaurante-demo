/**
 * Token del marco cuando la app corre dentro de /demo (modo presentación); null fuera de él.
 * Lo fija app/plugins/demo-frame.ts desde `?demoFrame=` y viaja en el payload del SSR.
 */
export function useDemoFrame() {
  return useState<string | null>('demo-frame', () => null)
}
