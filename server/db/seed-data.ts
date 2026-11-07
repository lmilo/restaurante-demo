import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { FiscalConfig, Role, TaxCode, TenantSettings } from '../../shared/types'

/**
 * Carta de demostración: Comal Azul (C.C. Sede principal, Bello). Los productos salen de su
 * carta e Instagram (_comal/BRIEF.md §2), pero NINGÚN precio es del local: son precios
 * sugeridos de mercado para un bar de centro comercial del área metropolitana (2025–2026), con
 * INC 8 % incluido. Se reemplazan por la carta real cuando el local la entregue.
 */

export const DEMO_TENANT_SLUG = 'demo'

export const DEMO_SETTINGS: TenantSettings = {
  // Marca Comal Azul (_branding/). Colores = selva, hawai-oscuro y pola de tokens.css
  brand: {
    name: 'Comal Azul',
    logoUrl: '/brand/logo.svg',
    tagline: '¡Más que un bar!',
    colors: { primary: '#1E4A2A', secondary: '#1F6E8C', accent: '#F7CA50' },
    fonts: 'comal',
    kit: 'comal'
  },
  tipsEnabled: true,
  // Comal Azul contrató Comandas + carta pública + pedido por QR; la caja no
  modules: { cashier: false, qrOrdering: true, publicMenu: true },
  qrOrderingOnlyOpenTable: false,
  // Barra y cocina comparten umbral: un cóctel a los 6 min ya se nota, unas empanaditas a los 12 llegan tarde
  kitchenThresholds: { warnMin: 6, lateMin: 12 },
  timezone: 'America/Bogota',
  // Llave ficticia: en la demo los pagos solo se registran
  payments: { brebKey: '@comalazul', brebQrUrl: null }
}

/** Razón social y NIT de ejemplo: el documento POS es simulado */
export const DEMO_TENANT = {
  name: 'Comal Azul (razón social de ejemplo)',
  nit: '901999999-1',
  taxRegime: 'responsable_inc'
}

export const DEMO_LOCATION = { name: 'Sede principal', address: 'Carrera 00 # 00-00, Medellín (dirección ficticia)' }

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
  // Rol cocina = las TV de barra y cocina (solo lectura)
  { key: 'cocina', name: 'Ramiro (barra)', role: 'cocina', pin: '5555' }
]

/**
 * Sin caja el rol `cajero` no tiene pantalla (ROLE_HOME apunta a /caja, apagada): Julián pasa a
 * mesero con el mismo PIN para que el equipo de la demo siga siendo de cinco personas.
 */
export function demoUsers(cashier: boolean): typeof DEMO_USERS {
  return DEMO_USERS.map((u) => (u.role === 'cajero' && !cashier ? { key: 'mesera3', name: 'Julián', role: 'mesero' as const, pin: u.pin } : u))
}

/** La barra hace casi todo; la cocina solo lo de picar. La barra va primero: es la TV por defecto */
export const DEMO_STATIONS = [
  { key: 'barra', name: 'Barra', sort: 1 },
  { key: 'cocina', name: 'Cocina', sort: 2 }
]

export const DEMO_FLOOR = 'Salón'

/**
 * Plano: 24 mesas en una sola zona, coordenadas en % (0–100) para que la UI dibuje el mapa.
 * Cuatro filas de seis: casi todas redondas de 2–4 (bistró) y algunas cuadradas de madera.
 */
export const DEMO_TABLES: { label: string; seats: number; shape: 'round' | 'square' | 'rect'; posX: number; posY: number }[] = Array.from(
  { length: 24 },
  (_, i) => {
    const row = Math.floor(i / 6)
    const col = i % 6
    const square = col === 0 || col === 5
    const big = i === 11 || i === 17
    return {
      label: String(i + 1),
      seats: big ? 6 : square ? 4 : row % 2 === 0 ? 2 : 4,
      shape: big ? 'rect' : square ? 'square' : 'round',
      posX: 8 + col * 17,
      posY: 12 + row * 25
    }
  }
)

export interface SeedGroup {
  key: string
  name: string
  min: number
  max: number
  options: { name: string; delta?: number }[]
}

export const DEMO_GROUPS: SeedGroup[] = [
  { key: 'hielo', name: 'Hielo', min: 0, max: 1, options: [{ name: 'Poco hielo' }, { name: 'Sin hielo' }] },
  {
    key: 'escarchado',
    name: 'Escarchado',
    min: 1,
    max: 1,
    options: [{ name: 'Sal' }, { name: 'Tajín' }, { name: 'Azúcar' }, { name: 'Sin escarchado' }]
  },
  {
    key: 'cerveza',
    name: 'Cerveza',
    min: 1,
    max: 1,
    options: [{ name: 'Sola' }, { name: 'Limón y sal' }, { name: 'Michelada', delta: 3000 }]
  },
  {
    key: 'cubetazo',
    name: 'Cerveza del cubetazo',
    min: 1,
    max: 1,
    options: [{ name: 'Budweiser' }, { name: 'Heineken', delta: 12000 }, { name: 'Corona', delta: 22000 }]
  },
  { key: 'licor', name: 'Presentación', min: 1, max: 1, options: [{ name: 'Media' }, { name: 'Botella', delta: 55000 }] },
  {
    key: 'acompanantes',
    name: 'Acompañantes',
    min: 0,
    max: 3,
    options: [{ name: 'Gaseosa' }, { name: 'Soda' }, { name: 'Agua' }, { name: 'Limón' }]
  },
  { key: 'jugo', name: 'Preparación', min: 1, max: 1, options: [{ name: 'En agua' }, { name: 'En leche', delta: 2000 }] },
  { key: 'chorizo', name: 'Chorizo', min: 1, max: 1, options: [{ name: 'Jalapeño' }, { name: 'Casero' }] },
  { key: 'sangria', name: 'Tamaño', min: 1, max: 1, options: [{ name: 'Copa' }, { name: 'Jarra', delta: 37000 }] },
  // El local no publica los nombres de sus 4 sabores: estos son de ejemplo
  {
    key: 'soda',
    name: 'Sabor',
    min: 1,
    max: 1,
    options: [{ name: 'Frutos rojos' }, { name: 'Maracuyá' }, { name: 'Mango biche' }, { name: 'Lyche' }]
  }
]

export interface SeedCategory {
  key: string
  name: string
  station: 'cocina' | 'barra'
}

export const DEMO_CATEGORIES: SeedCategory[] = [
  { key: 'cocteles', name: 'Cócteles de la casa', station: 'barra' },
  { key: 'cervezas', name: 'Cervezas', station: 'barra' },
  { key: 'cubetazos', name: 'Cubetazos', station: 'barra' },
  { key: 'licores', name: 'Licores', station: 'barra' },
  { key: 'sangrias', name: 'Sangrías', station: 'barra' },
  { key: 'malteadas', name: 'Malteadas con licor', station: 'barra' },
  { key: 'picar', name: 'Para picar', station: 'cocina' },
  { key: 'sodas', name: 'Sodas saborizadas', station: 'barra' },
  { key: 'jugos', name: 'Jugos y limonadas', station: 'barra' },
  { key: 'calientes', name: 'Bebidas calientes', station: 'barra' }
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
  /** Del día: etiqueta en la UI, fuera del nombre */
  daily?: boolean
  /** Peso relativo de popularidad para el historial */
  weight: number
  /** Minutos de preparación típicos [min, max] */
  prep: [number, number]
}

const COCKTAIL = ['hielo']

export const DEMO_PRODUCTS: SeedProduct[] = [
  // Cócteles de la casa
  { sku: 'COC-COT', category: 'cocteles', name: 'Comal Azul', description: 'El de la casa: verde que baja a azul, con cereza.', price: 24000, groups: COCKTAIL, weight: 7, prep: [3, 6] },
  { sku: 'COC-CHJ', category: 'cocteles', name: 'Chupote Jäger', description: 'Jägermeister bien frío en chupote para la mesa.', price: 25000, weight: 5, prep: [2, 4] },
  { sku: 'COC-PIN', category: 'cocteles', name: 'Piña colada', description: 'Ron blanco, crema de coco y piña.', price: 22000, groups: COCKTAIL, weight: 5, prep: [3, 6] },
  { sku: 'COC-MOJ', category: 'cocteles', name: 'Mojito tradicional', description: 'Ron blanco, limón, hierbabuena y soda.', price: 20000, groups: COCKTAIL, weight: 7, prep: [3, 6] },
  { sku: 'COC-MTR', category: 'cocteles', name: 'Mojito tropical', description: 'El mojito con fruta amarilla de temporada.', price: 22000, groups: COCKTAIL, weight: 4, prep: [3, 6] },
  { sku: 'COC-MFM', category: 'cocteles', name: 'Mojito de fresa y maracuyá', description: 'Fresa, maracuyá, hierbabuena y ron blanco.', price: 22000, groups: COCKTAIL, weight: 5, prep: [3, 6] },
  { sku: 'COC-CSU', category: 'cocteles', name: 'Corona sunrise', description: 'Corona con jugo de naranja y granadina.', price: 25000, weight: 4, prep: [2, 4] },
  { sku: 'COC-SOL', category: 'cocteles', name: 'Sol infernal', description: 'Cítrico y con un toque de picante.', price: 24000, groups: COCKTAIL, weight: 3, prep: [3, 6] },
  { sku: 'COC-MAR', category: 'cocteles', name: 'Margarita', description: 'Tequila, triple sec y limón.', price: 23000, groups: ['escarchado', 'hielo'], weight: 6, prep: [3, 5] },
  { sku: 'COC-LAG', category: 'cocteles', name: 'Laguna azul', description: 'Vodka, curazao azul y limón.', price: 21000, groups: COCKTAIL, weight: 4, prep: [3, 5] },
  { sku: 'COC-GIN', category: 'cocteles', name: 'Gin tonic', description: 'En copa balón, con limón y uchuva.', price: 30000, weight: 4, prep: [2, 4] },
  { sku: 'COC-BEL', category: 'cocteles', name: 'Bellanita', description: 'En taza tiki, con fresa y hierbabuena.', price: 23000, groups: COCKTAIL, weight: 3, prep: [3, 6] },
  { sku: 'COC-PAL', category: 'cocteles', name: 'Paloma', description: 'Tequila y toronja, escarchada con sal y chile.', price: 23000, groups: ['escarchado', 'hielo'], weight: 4, prep: [3, 5] },
  // Cervezas
  { sku: 'CER-BUD', category: 'cervezas', name: 'Budweiser', description: 'Botella de 330 ml.', price: 7000, groups: ['cerveza'], weight: 12, prep: [1, 2] },
  { sku: 'CER-HEI', category: 'cervezas', name: 'Heineken', description: 'Botella de 330 ml.', price: 9000, groups: ['cerveza'], weight: 10, prep: [1, 2] },
  { sku: 'CER-STE', category: 'cervezas', name: 'Stella Artois', description: 'Botella de 330 ml.', price: 10000, groups: ['cerveza'], weight: 5, prep: [1, 2] },
  { sku: 'CER-COR', category: 'cervezas', name: 'Corona', description: 'Botella de 355 ml.', price: 11000, groups: ['cerveza'], weight: 8, prep: [1, 2] },
  // Cubetazos
  { sku: 'CUB-SEI', category: 'cubetazos', name: 'Cubetazo', description: 'Balde con hielo y 6 cervezas. Elige la marca.', price: 38000, groups: ['cubetazo'], weight: 8, prep: [2, 3] },
  { sku: 'CUB-PAR', category: 'cubetazos', name: 'Cubetazo del partido', description: '6 Budweiser a precio de partido. Cupo del día, hasta agotar.', price: 35000, portions: 10, daily: true, weight: 4, prep: [2, 3] },
  // Licores
  { sku: 'LIC-AGU', category: 'licores', name: 'Aguardiente Antioqueño', description: 'Media o botella, con acompañantes.', price: 65000, groups: ['licor', 'acompanantes'], weight: 4, prep: [2, 3] },
  // Sangrías
  { sku: 'SAN-SAN', category: 'sangrias', name: 'Sangría', description: 'Base de Lambrusco rosé con fruta picada. Copa o jarra.', price: 18000, groups: ['sangria'], weight: 4, prep: [2, 4] },
  // Malteadas con licor
  { sku: 'MAL-ZAC', category: 'malteadas', name: 'Malteada Zacapa', description: 'Helado de vainilla y ron Zacapa.', price: 30000, allergens: ['lácteos'], weight: 3, prep: [3, 5] },
  { sku: 'MAL-RJG', category: 'malteadas', name: 'Malteada Red Jäger', description: 'Helado, frutos rojos y Jägermeister.', price: 27000, allergens: ['lácteos'], weight: 3, prep: [3, 5] },
  { sku: 'MAL-CAF', category: 'malteadas', name: 'Malteada de café con vodka', description: 'Café, helado de vainilla y vodka.', price: 24000, allergens: ['lácteos'], weight: 3, prep: [3, 5] },
  // Para picar (cocina)
  { sku: 'PIC-EMP', category: 'picar', name: 'Empanaditas', description: 'Porción de empanaditas con ají de la casa.', price: 14000, portions: 24, allergens: ['gluten'], weight: 9, prep: [5, 9] },
  { sku: 'PIC-NAC', category: 'picar', name: 'Nachos', description: 'Totopos con queso fundido, guacamole y pico de gallo.', price: 22000, allergens: ['lácteos'], weight: 6, prep: [6, 10] },
  { sku: 'PIC-PAS', category: 'picar', name: 'Pastelitos de pollo', description: 'Hojaldre relleno de pollo.', price: 12000, allergens: ['gluten', 'lácteos'], weight: 4, prep: [5, 8] },
  { sku: 'PIC-CHO', category: 'picar', name: 'Chorizo con papitas', description: 'Chorizo jalapeño o casero con papitas criollas.', price: 19000, groups: ['chorizo'], weight: 5, prep: [7, 11] },
  // Sodas saborizadas
  { sku: 'SOD-SAB', category: 'sodas', name: 'Soda saborizada', description: 'En frasco escarchado. Cuatro sabores.', price: 12000, groups: ['soda', 'hielo'], weight: 4, prep: [2, 3] },
  // Jugos y limonadas
  { sku: 'JUG-BAH', category: 'jugos', name: 'Jugo Bahamas', description: 'Mango, piña y maracuyá.', price: 11000, groups: ['jugo'], weight: 3, prep: [2, 4] },
  { sku: 'JUG-FRO', category: 'jugos', name: 'Jugo frutos rojos', description: 'Fresa, mora y arándanos.', price: 11000, groups: ['jugo'], weight: 3, prep: [2, 4] },
  { sku: 'JUG-SIL', category: 'jugos', name: 'Jugo silvestre', description: 'Guanábana y fresa.', price: 11000, groups: ['jugo'], weight: 2, prep: [2, 4] },
  { sku: 'JUG-TAM', category: 'jugos', name: 'Jugo de tamarindo', description: 'Vaso de 16 oz.', price: 9000, groups: ['jugo'], weight: 2, prep: [2, 4] },
  { sku: 'JUG-MAN', category: 'jugos', name: 'Jugo de mandarina', description: 'Vaso de 16 oz.', price: 9000, weight: 2, prep: [2, 4] },
  { sku: 'JUG-MGO', category: 'jugos', name: 'Jugo de mango', description: 'Vaso de 16 oz.', price: 9000, groups: ['jugo'], weight: 2, prep: [2, 4] },
  { sku: 'JUG-LIM', category: 'jugos', name: 'Limonada natural', description: 'Vaso de 16 oz.', price: 8000, weight: 5, prep: [1, 3] },
  { sku: 'JUG-LCO', category: 'jugos', name: 'Limonada de coco', description: 'Limón y crema de coco, frappé.', price: 13000, weight: 4, prep: [2, 4] },
  // Bebidas calientes
  { sku: 'CAL-TIN', category: 'calientes', name: 'Tinto', description: 'Café negro.', price: 3000, weight: 2, prep: [1, 2] },
  { sku: 'CAL-PER', category: 'calientes', name: 'Perico latte', description: 'Café con leche.', price: 5000, allergens: ['lácteos'], weight: 1, prep: [1, 3] },
  { sku: 'CAL-CHO', category: 'calientes', name: 'Chocolate en leche', description: 'Pocillo grande.', price: 6000, allergens: ['lácteos'], weight: 1, prep: [2, 3] },
  { sku: 'CAL-CAP', category: 'calientes', name: 'Capuchino', description: 'Espresso y leche espumada.', price: 7000, allergens: ['lácteos'], weight: 1, prep: [2, 3] }
]

/**
 * Fotos recortadas del Instagram del local (scripts/fotos-comal.mjs → public/fotos/comal/).
 * Es material de un tercero: no se versiona. En un clon limpio los archivos no están y el
 * producto queda sin foto (la UI pinta el placeholder de marca), por eso solo se asigna la que existe.
 */
export const DEMO_PHOTOS: Record<string, string> = {
  Comal Azul: '/fotos/comal/comal.webp',
  'Chupote Jäger': '/fotos/comal/chupote-jager.webp',
  'Mojito tradicional': '/fotos/comal/mojito-tradicional.webp',
  'Mojito tropical': '/fotos/comal/mojito-tropical.webp',
  'Mojito de fresa y maracuyá': '/fotos/comal/mojito-fresa-maracuya.webp',
  Margarita: '/fotos/comal/margarita.webp',
  'Laguna azul': '/fotos/comal/laguna-azul.webp',
  'Gin tonic': '/fotos/comal/gin-tonic.webp',
  Bellanita: '/fotos/comal/bellanita.webp',
  Paloma: '/fotos/comal/paloma.webp',
  Sangría: '/fotos/comal/sangria.webp',
  Cubetazo: '/fotos/comal/cubetazo.webp',
  'Cubetazo del partido': '/fotos/comal/cubetazo-partido.webp',
  Empanaditas: '/fotos/comal/empanaditas.webp',
  'Malteada de café con vodka': '/fotos/comal/malteada-cafe.webp',
  'Soda saborizada': '/fotos/comal/soda.webp'
}

/** Solo las fotos que de verdad están en public/ (dev, tests y build de producción) */
export function photoFor(name: string): string | null {
  const url = DEMO_PHOTOS[name]
  if (!url) return null
  const roots = [join(process.cwd(), 'public'), join(process.cwd(), '.output', 'public')]
  return roots.some((r) => existsSync(join(r, url))) ? url : null
}

/**
 * Notas rápidas: lo que la mesera anota a mano en cada comanda. No cambian el
 * precio (para eso están los modificadores). `target` es la categoría o el SKU.
 */
export const DEMO_QUICK_NOTES: { text: string; scope: 'global' | 'category' | 'product'; target?: string }[] = [
  { text: 'Sin pitillo', scope: 'global' },
  { text: 'Para compartir', scope: 'global' },
  { text: 'Poco dulce', scope: 'category', target: 'cocteles' },
  { text: 'Sin fruta', scope: 'category', target: 'cocteles' },
  { text: 'Bien fría', scope: 'category', target: 'cervezas' },
  { text: 'Vaso con hielo', scope: 'category', target: 'cervezas' },
  { text: 'Destapar en la mesa', scope: 'category', target: 'cubetazos' },
  { text: 'Hielo extra', scope: 'category', target: 'cubetazos' },
  { text: 'Copas extra', scope: 'category', target: 'licores' },
  { text: 'Ají aparte', scope: 'category', target: 'picar' },
  { text: 'Sin picante', scope: 'category', target: 'picar' },
  { text: 'Bien doraditas', scope: 'product', target: 'PIC-EMP' },
  { text: 'Ají extra', scope: 'product', target: 'PIC-EMP' },
  { text: 'Sin jalapeños', scope: 'product', target: 'PIC-NAC' },
  { text: 'Sin azúcar', scope: 'category', target: 'jugos' },
  { text: 'Sin hielo', scope: 'category', target: 'jugos' },
  { text: 'Sin azúcar', scope: 'category', target: 'calientes' },
  { text: 'Leche deslactosada', scope: 'category', target: 'calientes' },
  { text: 'Sin crema', scope: 'category', target: 'malteadas' },
  { text: 'Más frutas', scope: 'product', target: 'SAN-SAN' }
]

/** Nombres de las cuentas en barra del historial (de pie viendo el partido) */
export const DEMO_TAB_NAMES = ['Juan en la barra', 'Mafe', 'Don Carlos', 'Los del partido', 'Pipe', 'Caro y amigos', 'Andrés barra', 'Los de la esquina']
