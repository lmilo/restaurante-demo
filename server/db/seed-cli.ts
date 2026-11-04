import { closeDb } from './client'
import { seedDemo } from './seed'
import { seedSimpleDemo } from './seed-simple'

const started = Date.now()
const result = await seedDemo()
console.log(`Semilla lista en ${Date.now() - started} ms: ${result.orders} órdenes históricas, ${result.fiscalDocuments} documentos POS`)
const simple = await seedSimpleDemo()
console.log(simple.created ? 'Tenant demo-simple creado (sin caja, solo barra).' : 'Tenant demo-simple reiniciado (sin caja, solo barra).')
await closeDb()
