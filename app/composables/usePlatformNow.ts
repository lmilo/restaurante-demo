/** Hora «de la página»: se fija en el servidor y viaja en el payload, así «Hace 3 min» no desajusta la hidratación */
export function usePlatformNow() {
  return useState('platform-now', () => Date.now())
}
