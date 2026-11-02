import type { FiscalConfig, Role, TaxCode, TenantSettings } from '../../shared/types'

/**
 * Carta de demostración: comida mexicana en Colombia, precios COP 2026 con INC
 * incluido. Datos ficticios. La marca real del restaurante reemplaza
 * `settings.brand` cuando llegue.
 */

export const DEMO_TENANT_SLUG = 'demo'

export const DEMO_SETTINGS: TenantSettings = {
  // Marca provisional Comal Azul (_branding/). Colores = terracota 600, talavera 600 y maíz 500 de tokens.css
  brand: {
    name: 'Comal Azul',
    logoUrl: '/brand/logo.svg',
    colors: { primary: '#A8431F', secondary: '#1F4E8C', accent: '#F2B233' }
  },
  tipsEnabled: true,
  // A tiempo 0–7 min, atención desde 8, tarde (y recordatorio a la mesera) desde 15
  kitchenThresholds: { warnMin: 8, lateMin: 15 },
  timezone: 'America/Bogota',
  // Llave ficticia: en la demo los pagos solo se registran
  payments: { brebKey: '@comalazul', brebQrUrl: null }
}

export const DEMO_TENANT = {
  name: 'Restaurante Demo S.A.S.',
  nit: '901999999-1',
  taxRegime: 'responsable_inc'
}

export const DEMO_FISCAL: FiscalConfig = {
  prefix: 'DEMO',
  resolutionNumber: '18760000000000 (ficticia)',
  rangeFrom: 1,
  rangeTo: 500000,
  validFrom: '2026-01-01',
  validTo: '2027-12-31',
  softwareName: 'Restaurante Demo POS',
  softwareMaker: 'Software de demostración',
  softwareMakerNit: '900000000-0'
}

/** PINs de demostración (ficticios, documentados en el README) */
export const DEMO_USERS: { key: string; name: string; role: Role; pin: string }[] = [
  { key: 'admin', name: 'Andrea (admin)', role: 'admin', pin: '1111' },
  { key: 'cajero', name: 'Julián (caja)', role: 'cajero', pin: '2222' },
  { key: 'mesera1', name: 'Camila', role: 'mesero', pin: '3333' },
  { key: 'mesera2', name: 'Sofía', role: 'mesero', pin: '4444' },
  { key: 'cocina', name: 'Ramiro (cocina)', role: 'cocina', pin: '5555' }
]

export const DEMO_STATIONS = [
  { key: 'cocina', name: 'Cocina', sort: 1 },
  { key: 'barra', name: 'Barra', sort: 2 }
]

/** Plano: coordenadas en % del salón (0–100) para que la UI dibuje el mapa */
export const DEMO_TABLES: { label: string; seats: number; shape: 'round' | 'square' | 'rect'; posX: number; posY: number }[] = [
  { label: '1', seats: 2, shape: 'round', posX: 10, posY: 15 },
  { label: '2', seats: 2, shape: 'round', posX: 30, posY: 15 },
  { label: '3', seats: 4, shape: 'square', posX: 50, posY: 15 },
  { label: '4', seats: 4, shape: 'square', posX: 70, posY: 15 },
  { label: '5', seats: 6, shape: 'rect', posX: 90, posY: 20 },
  { label: '6', seats: 4, shape: 'square', posX: 10, posY: 55 },
  { label: '7', seats: 4, shape: 'square', posX: 30, posY: 55 },
  { label: '8', seats: 2, shape: 'round', posX: 50, posY: 55 },
  { label: '9', seats: 6, shape: 'rect', posX: 75, posY: 60 },
  { label: '10', seats: 2, shape: 'round', posX: 15, posY: 88 }
]

export interface SeedGroup {
  key: string
  name: string
  min: number
  max: number
  options: { name: string; delta?: number }[]
}

export const DEMO_GROUPS: SeedGroup[] = [
  { key: 'tortilla', name: 'Tortilla', min: 1, max: 1, options: [{ name: 'Maíz' }, { name: 'Harina' }] },
  {
    key: 'picante',
    name: 'Nivel de picante',
    min: 1,
    max: 1,
    options: [{ name: 'Sin picante' }, { name: 'Suave' }, { name: 'Medio' }, { name: 'Picante' }]
  },
  {
    key: 'proteina',
    name: 'Proteína extra',
    min: 0,
    max: 2,
    options: [
      { name: 'Extra pastor', delta: 5000 },
      { name: 'Extra carnitas', delta: 5000 },
      { name: 'Extra pollo', delta: 4000 },
      { name: 'Extra queso', delta: 3000 }
    ]
  },
  {
    key: 'birria',
    name: 'Término de la birria',
    min: 1,
    max: 1,
    options: [{ name: 'Jugosa' }, { name: 'Dorada' }, { name: 'Extra dorada' }]
  },
  {
    key: 'cerveza_michelada',
    name: 'Cerveza para la michelada',
    min: 1,
    max: 1,
    options: [{ name: 'Nacional' }, { name: 'Mexicana', delta: 5000 }]
  },
  {
    key: 'escarchado',
    name: 'Escarchado',
    min: 1,
    max: 1,
    options: [{ name: 'Sal' }, { name: 'Tajín' }, { name: 'Azúcar' }, { name: 'Sin escarchado' }]
  }
]

export interface SeedCategory {
  key: string
  name: string
  station: 'cocina' | 'barra'
}

export const DEMO_CATEGORIES: SeedCategory[] = [
  { key: 'tacos', name: 'Tacos', station: 'cocina' },
  { key: 'antojitos', name: 'Antojitos', station: 'cocina' },
  { key: 'fuertes', name: 'Platos fuertes', station: 'cocina' },
  { key: 'sopas', name: 'Sopas', station: 'cocina' },
  { key: 'postres', name: 'Postres', station: 'cocina' },
  { key: 'sin_alcohol', name: 'Bebidas sin alcohol', station: 'barra' },
  { key: 'con_alcohol', name: 'Bebidas con alcohol', station: 'barra' }
]

export interface SeedProduct {
  sku: string
  category: string
  name: string
  description: string
  price: number
  groups?: string[]
  allergens?: string[]
  taxCode?: TaxCode
  /** Porciones contadas (contador «quedan N») */
  portions?: number
  /** Plato del día: etiqueta en la UI, fuera del nombre */
  daily?: boolean
  /** Peso relativo de popularidad para el historial */
  weight: number
  /** Minutos de preparación típicos [min, max] */
  prep: [number, number]
}

/**
 * Fotos provisionales por nombre de plato (public/menu/, copiadas de _branding/fotos/).
 * Los platos sin entrada quedan sin foto a propósito: la carta debe verse bien así también.
 */
export const DEMO_PHOTOS: Record<string, string> = {
  'Tacos al pastor': '/menu/tacos-al-pastor.jpg',
  'Tacos de carnitas': '/menu/tacos-de-carnitas.jpg',
  'Tacos de birria': '/menu/tacos-de-birria.jpg',
  'Tacos de suadero': '/menu/tacos-de-suadero.jpg',
  'Tacos campechanos': '/menu/taco-campechano.jpg',
  'Tacos vegetarianos': '/menu/tacos-vegetarianos.jpg',
  'Quesadilla de queso': '/menu/quesadilla.jpg',
  'Gringa al pastor': '/menu/gringa.jpg',
  'Nachos con queso': '/menu/nachos.jpg',
  'Guacamole con totopos': '/menu/guacamole-con-totopos.jpg',
  'Elote preparado': '/menu/elote.jpg',
  'Burrito de carnitas': '/menu/burrito.jpg',
  'Enchiladas rojas': '/menu/enchiladas.jpg',
  'Chilaquiles verdes': '/menu/chilaquiles.jpg',
  'Sopa de tortilla': '/menu/sopa-de-tortilla.jpg',
  'Churros con cajeta': '/menu/churros.jpg',
  'Flan napolitano': '/menu/flan.jpg',
  'Agua de jamaica': '/menu/agua-de-jamaica.jpg',
  Horchata: '/menu/horchata.jpg',
  'Agua de tamarindo': '/menu/agua-de-tamarindo.jpg',
  Gaseosa: '/menu/refresco.jpg',
  'Cerveza nacional': '/menu/cerveza.jpg',
  Michelada: '/menu/michelada.jpg',
  'Margarita clásica': '/menu/margarita.jpg'
}

const TACO_GROUPS = ['tortilla', 'picante']

export const DEMO_PRODUCTS: SeedProduct[] = [
  // Tacos (orden de 3)
  { sku: 'TAC-PAS', category: 'tacos', name: 'Tacos al pastor', description: 'Orden de 3. Cerdo adobado al trompo, piña, cebolla y cilantro.', price: 21000, groups: TACO_GROUPS, weight: 14, prep: [6, 11] },
  { sku: 'TAC-CAR', category: 'tacos', name: 'Tacos de carnitas', description: 'Orden de 3. Cerdo confitado estilo Michoacán con salsa verde.', price: 21000, groups: TACO_GROUPS, weight: 9, prep: [6, 11] },
  { sku: 'TAC-BIR', category: 'tacos', name: 'Tacos de birria', description: 'Orden de 3. Res en adobo de chiles secos, queso fundido y consomé para sumergir.', price: 24000, groups: ['tortilla', 'birria', 'picante'], allergens: ['lácteos'], weight: 12, prep: [8, 13] },
  { sku: 'TAC-SUA', category: 'tacos', name: 'Tacos de suadero', description: 'Orden de 3. Res suave en su grasa, cebolla y cilantro.', price: 22000, groups: TACO_GROUPS, weight: 6, prep: [6, 11] },
  { sku: 'TAC-CAM', category: 'tacos', name: 'Tacos campechanos', description: 'Orden de 3. Suadero con longaniza y chicharrón.', price: 23000, groups: TACO_GROUPS, weight: 5, prep: [7, 12] },
  { sku: 'TAC-VEG', category: 'tacos', name: 'Tacos vegetarianos', description: 'Orden de 3. Hongos, nopal y frijol con queso fresco.', price: 19000, groups: TACO_GROUPS, allergens: ['lácteos'], weight: 4, prep: [6, 10] },
  // Antojitos
  { sku: 'ANT-QQU', category: 'antojitos', name: 'Quesadilla de queso', description: 'Tortilla con queso Oaxaca fundido.', price: 15000, groups: ['tortilla', 'proteina'], allergens: ['lácteos', 'gluten'], weight: 5, prep: [5, 9] },
  { sku: 'ANT-QTI', category: 'antojitos', name: 'Quesadilla de tinga', description: 'Pollo deshebrado en chipotle con queso.', price: 18000, groups: ['tortilla', 'picante'], allergens: ['lácteos', 'gluten'], weight: 5, prep: [6, 10] },
  { sku: 'ANT-GRI', category: 'antojitos', name: 'Gringa al pastor', description: 'Tortilla de harina, pastor, queso fundido y piña.', price: 19000, groups: ['picante'], allergens: ['lácteos', 'gluten'], weight: 6, prep: [6, 10] },
  { sku: 'ANT-NAC', category: 'antojitos', name: 'Nachos con queso', description: 'Totopos, queso fundido, frijol, pico de gallo y jalapeños.', price: 22000, groups: ['picante', 'proteina'], allergens: ['lácteos'], weight: 6, prep: [5, 9] },
  { sku: 'ANT-NSU', category: 'antojitos', name: 'Nachos supremos', description: 'Nachos con pastor, guacamole y crema.', price: 29000, groups: ['picante'], allergens: ['lácteos'], weight: 4, prep: [7, 11] },
  { sku: 'ANT-GUA', category: 'antojitos', name: 'Guacamole con totopos', description: 'Aguacate machacado al momento, tomate, cebolla, cilantro y limón.', price: 19000, groups: ['picante'], weight: 7, prep: [4, 7] },
  { sku: 'ANT-ELO', category: 'antojitos', name: 'Elote preparado', description: 'Mazorca con mayonesa, queso cotija, chile en polvo y limón.', price: 9000, groups: ['picante'], allergens: ['lácteos', 'huevo'], weight: 4, prep: [4, 7] },
  { sku: 'ANT-ESQ', category: 'antojitos', name: 'Esquites', description: 'Maíz en vaso con epazote, mayonesa y queso.', price: 9000, allergens: ['lácteos', 'huevo'], weight: 3, prep: [3, 6] },
  // Platos fuertes
  { sku: 'FUE-BCA', category: 'fuertes', name: 'Burrito de carnitas', description: 'Tortilla de harina, carnitas, arroz, frijol y pico de gallo.', price: 27000, groups: ['picante', 'proteina'], allergens: ['gluten'], weight: 6, prep: [9, 14] },
  { sku: 'FUE-BPO', category: 'fuertes', name: 'Burrito de pollo', description: 'Pollo asado, arroz, frijol, queso y crema.', price: 25000, groups: ['picante', 'proteina'], allergens: ['gluten', 'lácteos'], weight: 6, prep: [9, 14] },
  { sku: 'FUE-BVE', category: 'fuertes', name: 'Burrito vegetariano', description: 'Hongos, pimentón, frijol, arroz y guacamole.', price: 23000, groups: ['picante'], allergens: ['gluten'], weight: 2, prep: [8, 13] },
  { sku: 'FUE-ERO', category: 'fuertes', name: 'Enchiladas rojas', description: 'Tres enchiladas de pollo en salsa de guajillo, crema, queso y cebolla morada.', price: 26000, groups: ['picante'], allergens: ['lácteos'], weight: 4, prep: [11, 17] },
  { sku: 'FUE-EMO', category: 'fuertes', name: 'Enchiladas de mole', description: 'Tres enchiladas de pollo bañadas en mole poblano y ajonjolí.', price: 28000, allergens: ['frutos secos', 'ajonjolí'], weight: 3, prep: [11, 17] },
  { sku: 'FUE-CHI', category: 'fuertes', name: 'Chilaquiles verdes', description: 'Totopos en salsa verde con huevo frito, crema, queso fresco y cebolla.', price: 22000, groups: ['picante'], allergens: ['lácteos', 'huevo'], weight: 4, prep: [8, 13] },
  { sku: 'FUE-COC', category: 'fuertes', name: 'Cochinita pibil', description: 'Cerdo en achiote cocido lento, cebolla morada y tortillas.', price: 29000, portions: 12, daily: true, weight: 4, prep: [8, 12] },
  { sku: 'FUE-POZ', category: 'fuertes', name: 'Pozole rojo', description: 'Caldo de maíz pozolero con cerdo, rábano, lechuga y tostadas.', price: 26000, portions: 10, daily: true, weight: 3, prep: [6, 10] },
  // Sopas
  { sku: 'SOP-TOR', category: 'sopas', name: 'Sopa de tortilla', description: 'Caldo de jitomate, tiras de tortilla, aguacate, queso y crema.', price: 16000, allergens: ['lácteos'], weight: 4, prep: [5, 8] },
  // Postres
  { sku: 'POS-CHU', category: 'postres', name: 'Churros con cajeta', description: 'Cinco churros con azúcar y canela, cajeta para untar.', price: 12000, allergens: ['gluten', 'lácteos'], weight: 4, prep: [5, 8] },
  { sku: 'POS-FLA', category: 'postres', name: 'Flan napolitano', description: 'Flan casero de vainilla con caramelo.', price: 10000, allergens: ['lácteos', 'huevo'], weight: 3, prep: [2, 4] },
  { sku: 'POS-TRE', category: 'postres', name: 'Pastel tres leches', description: 'Bizcocho bañado en tres leches con canela.', price: 12000, portions: 8, daily: true, allergens: ['gluten', 'lácteos', 'huevo'], weight: 2, prep: [2, 4] },
  // Bebidas sin alcohol
  { sku: 'BEB-JAM', category: 'sin_alcohol', name: 'Agua de jamaica', description: 'Vaso de 16 oz.', price: 8000, weight: 7, prep: [1, 3] },
  { sku: 'BEB-HOR', category: 'sin_alcohol', name: 'Horchata', description: 'Arroz, canela y vainilla. Vaso de 16 oz.', price: 8000, allergens: ['lácteos'], weight: 6, prep: [1, 3] },
  { sku: 'BEB-TAM', category: 'sin_alcohol', name: 'Agua de tamarindo', description: 'Vaso de 16 oz.', price: 8000, weight: 4, prep: [1, 3] },
  { sku: 'BEB-LIM', category: 'sin_alcohol', name: 'Limonada natural', description: 'Vaso de 16 oz.', price: 7000, weight: 4, prep: [1, 3] },
  { sku: 'BEB-GAS', category: 'sin_alcohol', name: 'Gaseosa', description: 'Botella de 350 ml.', price: 6000, weight: 5, prep: [1, 2] },
  { sku: 'BEB-AGU', category: 'sin_alcohol', name: 'Agua sin gas', description: 'Botella de 600 ml.', price: 5000, weight: 3, prep: [1, 2] },
  // Bebidas con alcohol
  { sku: 'ALC-CNA', category: 'con_alcohol', name: 'Cerveza nacional', description: 'Botella de 330 ml.', price: 9000, weight: 7, prep: [1, 2] },
  { sku: 'ALC-CMX', category: 'con_alcohol', name: 'Cerveza mexicana', description: 'Botella de 355 ml.', price: 14000, weight: 5, prep: [1, 2] },
  { sku: 'ALC-MIC', category: 'con_alcohol', name: 'Michelada', description: 'Cerveza con limón, sal, salsas y chile.', price: 15000, groups: ['cerveza_michelada'], weight: 5, prep: [2, 4] },
  { sku: 'ALC-MAR', category: 'con_alcohol', name: 'Margarita clásica', description: 'Tequila, triple sec y limón.', price: 26000, groups: ['escarchado'], weight: 4, prep: [3, 5] },
  { sku: 'ALC-MTA', category: 'con_alcohol', name: 'Margarita de tamarindo', description: 'Tequila, tamarindo y chamoy.', price: 28000, groups: ['escarchado'], weight: 3, prep: [3, 5] },
  { sku: 'ALC-MEZ', category: 'con_alcohol', name: 'Mezcal (copa)', description: 'Copa de 1,5 oz con naranja y sal de gusano.', price: 18000, weight: 2, prep: [1, 3] }
]

/**
 * Notas rápidas: lo que la mesera anota a mano en cada comanda. No cambian el
 * precio (para eso están los modificadores). `target` es la categoría o el SKU.
 */
export const DEMO_QUICK_NOTES: { text: string; scope: 'global' | 'category' | 'product'; target?: string }[] = [
  { text: 'Sin cebolla', scope: 'global' },
  { text: 'Sin cilantro', scope: 'global' },
  { text: 'Salsa aparte', scope: 'global' },
  { text: 'Bien dorados', scope: 'category', target: 'tacos' },
  { text: 'Doble tortilla', scope: 'category', target: 'tacos' },
  { text: 'Limón aparte', scope: 'category', target: 'tacos' },
  { text: 'Sin piña', scope: 'product', target: 'TAC-PAS' },
  { text: 'Piña extra', scope: 'product', target: 'TAC-PAS' },
  { text: 'Consomé extra', scope: 'product', target: 'TAC-BIR' },
  { text: 'Sin jalapeños', scope: 'category', target: 'antojitos' },
  { text: 'Totopos extra', scope: 'category', target: 'antojitos' },
  { text: 'Sin crema', scope: 'category', target: 'fuertes' },
  { text: 'Sin queso', scope: 'category', target: 'fuertes' },
  { text: 'Arroz y frijol aparte', scope: 'category', target: 'fuertes' },
  { text: 'Sin tostadas', scope: 'product', target: 'FUE-POZ' },
  { text: 'Para compartir (2 cucharas)', scope: 'category', target: 'postres' },
  { text: 'Sin hielo', scope: 'category', target: 'sin_alcohol' },
  { text: 'Poco dulce', scope: 'category', target: 'sin_alcohol' },
  { text: 'Bien fría', scope: 'category', target: 'con_alcohol' },
  { text: 'Sin sal en el borde', scope: 'product', target: 'ALC-MIC' }
]
