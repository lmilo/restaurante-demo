import { installZodEs } from '../utils/zodEs'

// Se llama aquí (y no solo se importa) para que el bundle de Nitro conserve el registro de mensajes en español
export default defineNitroPlugin(() => {
  installZodEs()
})
