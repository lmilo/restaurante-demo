/** Plantilla para importar la carta: `;` como separador y BOM UTF-8 para que Excel en español la abra con tildes y columnas */
const TEMPLATE = [
  'categoria;nombre;precio;impuesto;estacion;descripcion;sku',
  'Bebidas;Limonada natural;8000;INC8;;Jugo de limón con hielo;BEB-001',
  'Platos fuertes;Pollo a la plancha;28000;INC8;;Con arroz y ensalada;PLA-001',
  'Postres;Brownie con helado;12000;IVA19;;;'
].join('\r\n')

export default defineStaffHandler(['admin'], async (event) => {
  setResponseHeaders(event, {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': 'attachment; filename="plantilla-carta.csv"',
    'cache-control': 'no-store'
  })
  return `﻿${TEMPLATE}\r\n`
})
