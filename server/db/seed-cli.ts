import { closeDb } from './client'
import { seedDemo } from './seed'

const started = Date.now()
const result = await seedDemo()
console.log(`Semilla lista en ${Date.now() - started} ms: ${result.orders} órdenes históricas, ${result.fiscalDocuments} documentos POS`)
await closeDb()
