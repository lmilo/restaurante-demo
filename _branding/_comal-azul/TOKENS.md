# Tokens: Comal Azul

Implementación: `tokens.css` (Tailwind v4: `@theme` + `@theme inline`, mismo patrón que `gestion-glosas/app/assets/css/main.css`). Este documento explica el porqué y lleva la tabla de contraste.

## Cómo se organizan

```
primitivos (terracota-600, talavera-300, crema-100…)   ← nunca en componentes
   └─ semánticos (--bg, --surface, --ink, --action, --success-bg…)   ← lo que usan los componentes
         └─ superficie: :root (personal claro) · [data-theme=dark] · [data-surface=carta] · [data-surface=cocina]
```

- Los componentes solo usan semánticos vía utilidades: `bg-surface text-ink border-line`, `bg-action text-on-action`, `bg-soldout-bg text-soldout-fg`.
- La superficie se fija una vez en el layout de cada ruta: `layouts/carta.vue` → `<div data-surface="carta">`, `layouts/cocina.vue` → `data-surface="cocina"`. Mesera, caja, dashboard y admin usan `:root`, con modo oscuro opcional por `data-theme="dark"` (`@nuxtjs/color-mode` con `dataValue: 'theme'`).
- La cocina es siempre oscura, sin importar el sistema: una TV en una cocina iluminada necesita fondo oscuro para no encandilar y para que el color de estado sea lo más brillante de la pantalla.

## Color

### Primitivos

| Familia | Tonos | Origen |
|---|---|---|
| Terracota | 50 `#FBEFE9` · 100 `#F5D9CC` · 300 `#E58A66` · 500 `#C4572F` · **600 `#A8431F`** · 700 `#8C3718` | Barro cocido, comal |
| Barro | 500 `#9C8268` · 700 `#6B5444` · **900 `#2B1D14`** | Tinta cálida de la carta |
| Talavera | 50 `#EEF3FA` · 100 `#E4ECF6` · 300 `#8FB0DD` · **600 `#1F4E8C`** · 700 `#173C6D` · 900 `#0D2240` | Azul cobalto de la talavera |
| Crema | 50 `#FFFDF8` · **100 `#FBF5EA`** · 200 `#F3E8D4` · 300 `#E6D6BA` | Papel de fonda, mantel |
| Maíz | 300 `#F8E3B5` · **500 `#F2B233`** · 600 `#E8A317` | Maíz amarillo; atención y porciones |
| Piedra | 0 `#FFFFFF` · 50 `#F6F5F3` · 100 `#EFEDEA` · 200 `#E7E4E0` · 300 `#D9D4CE` · 500 `#8A837B` · 600 `#6B645C` · 700 `#57514A` · 900 `#1C1916` | Neutro cálido del personal (no gris azulado: convive con el barro) |

### Roles semánticos por superficie

| Rol | Personal claro (`:root`) | Personal oscuro | Carta (cliente) | Cocina (TV) |
|---|---|---|---|---|
| `--bg` | `#F6F5F3` | `#141210` | `#FBF5EA` crema | `#0E0C0A` |
| `--surface` | `#FFFFFF` | `#1E1B18` | `#FFFDF8` | `#1C1916` (ticket) |
| `--surface-2` | `#EFEDEA` | `#282420` | `#F3E8D4` | `#26221E` |
| `--ink` | `#1C1916` | `#F3EFE9` | `#2B1D14` barro | `#F5F0E8` |
| `--ink-muted` | `#57514A` | `#B5ADA3` | `#6B5444` | `#BDB4A8` |
| `--ink-subtle` | `#6B645C` | `#9A9288` | `#6B5444` | `#BDB4A8` |
| `--line` (divisor) | `#D9D4CE` | `#3A352F` | `#E6D6BA` | `#3A352F` |
| `--line-strong` (control, ≥3:1) | `#8A837B` | `#6E665D` | `#9C8268` | `#6E665D` |
| `--brand` | terracota 600 | terracota 300 | terracota 600 | — |
| `--action` / `--on-action` | talavera 600 / blanco | talavera 300 / talavera 900 | terracota 600 / `#FFF8F0` | — (solo lectura: sin acciones) |
| `--focus` | talavera 600 | talavera 300 | talavera 600 | — (sin foco: solo lectura) |

**Por qué la acción del personal es azul y la del cliente terracota.** En la carta, la terracota es la casa y no hay acciones destructivas. En caja y mesera conviven "Cobrar" y "Anular"; una terracota junto al rojo de peligro se confunde, sobre todo con deuteranopía. El azul talavera mantiene la marca y separa las dos intenciones.

### Estados

| Rol | Sólido / texto encima | Fondo suave / texto | Oscuro (suave / texto) |
|---|---|---|---|
| Éxito (`success`) | `#1E6B43` / blanco | `#E3F2E8` / `#14532F` | `#13301F` / `#86DBA8` |
| Atención (`warning`) | `#E8A317` / `#1C1206` | `#FDF0D5` / `#7A3E00` | `#352409` / `#F5C46A` |
| Peligro (`danger`) | `#B42318` / blanco | `#FDE8E6` / `#8F1C13` | `#3A1512` / `#FF9C92` |
| Info (`info`) | `#0B6378` | `#E0F1F5` / `#084C5C` | `#0E2A31` / `#86D3E3` |

Atención va con texto oscuro sobre amarillo, nunca blanco sobre amarillo (falla AA).

### Disponibilidad de platos

| Rol | Personal | Carta | Cocina |
|---|---|---|---|
| Agotado (`soldout-bg` / `-fg`) | `#E7E4E0` / `#4A443E` + plato atenuado, no tocable | chip `#2B1D14` / `#FBF5EA` "Agotado hoy" + foto en gris con trama + precio tachado | chip `#F5F0E8` / `#0E0C0A` "AGOTADO" + nombre tachado |
| Porciones (`portions-bg` / `-fg`) | `#FDF0D5` / `#7A3E00` "Quedan 3" | `#F8E3B5` / `#6E3A00` | `#F2B233` / `#1A1206` "QUEDAN 3" |
| Alérgeno / dieta (`allergen`) | — | `#E4ECF6` / `#173C6D` + icono | — |

### Mesas (mapa de la mesera)

`--table-free` blanco · `--table-busy` talavera 50 · `--table-kitchen` maíz suave · `--table-ready` éxito suave · `--table-bill` terracota 100. El color nunca va solo: cada mesa lleva la palabra del estado y un icono (ver `LAYOUT.md`).

### Cocina: antigüedad del ticket

| Estado | Umbral (default, configurable en `tenants.settings`) | Cabecera | Texto | Señales redundantes |
|---|---|---|---|---|
| A tiempo | 0–7 min | `#34302B` piedra oscura | `#F5F0E8` | icono reloj (círculo), sin borde |
| Atención | 8–14 min | `#F2B233` maíz + trama diagonal | `#1A1206` | icono triángulo, borde 3 px maíz |
| Tarde | 15+ min | `#B3261E` rojo + trama diagonal | `#FFFFFF` | icono octágono, borde 5 px `#EF5A4C`, pulso de 1,6 s |
| Nuevo | primeros 60 s | franja crema `#F5F0E8` "NUEVO" arriba | `#0E0C0A` | posición: entra al final de la fila |

No hay estado de foco: la TV es **solo lectura** (sin teclado, sin puntero). Por eso tampoco hay tokens `--kds-focus`.

**Daltonismo.** La secuencia va por luminancia (oscuro → muy claro → medio) y no por tono: con deuteranopía el rojo y el verde se confunden, por eso "a tiempo" no es verde. Luminancia relativa: 0,03 → 0,51 → 0,11. Además cambia la forma del icono, aparece la trama y el borde crece. Se distinguen en escala de grises.

### Cocina: contenido del ticket (jerarquía invertida)

Lo que cambia el plato pesa más que el nombre del plato.

| Rol | Token | Color | Peso / tamaño | Señal además del color |
|---|---|---|---|---|
| Nota general de la orden | `--kds-order-note-bg` / `-on` | `#8FD3FF` / `#0B2533` | 26 / 800 | franja pegada a la cabecera + icono `message-square-text` |
| **Alergia** | `--kds-allergy-bg` / `-on` / `-edge` | `#8E1B12` / `#FFFFFF` / `#FF6B5E` | 30 / 800 | bloque propio, palabra ALERGIA, escudo `shield-alert`, filete izquierdo 8 px; sin trama (la trama es de "tarde") |
| Modificador | `--kds-mod` | `#F2B233` | 30 / 800, MAYÚSCULAS | sangría bajo el plato |
| Nota libre por plato | `--kds-note` | `#8FD3FF` | 28 / 700 | entre comillas |
| Nombre del plato | `--kds-item` | `#E8E1D6` | 26 / 600 | cantidad en mono |
| En espera | `--kds-hold` | `#B9A8F0` | 22 / 800 | borde punteado + reloj de arena |
| Ya salieron | `--kds-picked` | `#BDB4A8` | 22 / 600 | línea punteada + puntos de avance ●●○○○ |
| Conexión | `--kds-online` | `#86DBA8` | 16 / 700 | punto + palabra "En línea" |

## Tipografía

| Rol | Familia | Pesos | Uso |
|---|---|---|---|
| Display | **Young Serif** | 400 | Nombres de plato y títulos de la carta, títulos de sección, precio en la carta, encabezado del POS. Voz de cartel de fonda, con remates suaves. No va en botones ni en la TV. |
| UI | **Atkinson Hyperlegible Next** | 400–800 (variable) | Todo lo funcional. La diseñó el Braille Institute para baja visión: distingue `1 l I`, `0 O`, `rn m`. En una TV a 3 m y en un celular con reflejo, eso vale más que el estilo. |
| Cifras | **Atkinson Hyperlegible Mono** | 400–700 | Cronómetros del KDS, reloj, tablas de arqueo. |

Las tres vienen de Google Fonts y se autoalojan con `@nuxt/fonts` (cero peticiones a Google en producción):

```ts
// nuxt.config.ts
modules: ['@nuxt/fonts'],
fonts: {
  families: [
    { name: 'Young Serif', weights: [400] },
    { name: 'Atkinson Hyperlegible Next', weights: ['400 800'] },
    { name: 'Atkinson Hyperlegible Mono', weights: ['400 700'] }
  ]
}
```

**Cifras tabulares.** Atkinson Hyperlegible Next trae dígitos **proporcionales por defecto** y soporta `tnum` (verificado en navegador: "1111" mide 70 px proporcional y 101 px tabular). Todo dinero en tablas, totales y cronómetros lleva `font-variant-numeric: tabular-nums` (clase `.tabular` o atributos `[data-money]`, `[data-timer]` en `tokens.css`).

**El cero tachado.** El `0` de Atkinson lleva barra (rasgo de legibilidad). En cocina y caja es una ventaja; en la carta se ve técnico. Por eso el precio de la carta va en Young Serif.

### Escala (personal y carta, base 16)

| Token | px | Interlínea | Uso |
|---|---|---|---|
| `text-xs` | 13 | 1.35 | Metadatos, leyendas. Nunca acciones. |
| `text-sm` | 14 | 1.4 | Ayudas, chips |
| `text-base` | 16 | 1.5 | Texto base. Mínimo en celular. |
| `text-lg` | 18 | 1.35 | Nombre de plato en lista (mesera) |
| `text-xl` | 22 | 1.25 | Títulos de hoja, modificadores |
| `text-2xl` | 28 | 1.15 | Títulos de pantalla |
| `text-3xl` | 36 | 1.1 | Total de caja, KPI del dashboard |
| `text-4xl` | 48 | 1.0 | Número de mesa en la confirmación |

### Escala de cocina (TV 43–50" a 1080p, lectura a 2–3 m)

En una TV de 43" a 1080p un píxel mide ~0,5 mm. La guía de señalética (≈25 mm de altura de letra por cada 3 m para lectura cómoda) pide cabeceras grandes; el contenido del ticket se lee de más cerca (1–2 m, desde la plancha).

| Token | px | Altura de mayúscula aprox. (43") | Uso |
|---|---|---|---|
| `text-kds-meta` | 22 | 8 mm | Mesera, "ya salieron", barra de estado |
| `text-kds-item` | 26 | 9 mm | Nombre del plato (600) |
| `text-kds-order-note` | 26 | 9 mm | Nota general en la cabecera (800) |
| `text-kds-allday` | 28 | 10 mm | Panel lateral all-day |
| `text-kds-mod` | 30 | 11 mm | Modificadores y notas por plato (800) |
| `text-kds-allergy` | 30 | 11 mm | Bloque ALERGIA (800) |
| `text-kds-head` | 40 | 15 mm | Mesa y cronómetro |

Pesos en cocina: 600 para el nombre del plato, 800 para modificadores, alergias, mesa y estados. Nada por debajo de 600 sobre fondo oscuro a distancia. La compactación por falta de espacio (ver `LAYOUT.md`) quita padding y metadatos, **nunca** baja estos tamaños.

## Espaciado

Base 4 px (escala por defecto de Tailwind v4, `--spacing: 0.25rem`). Ritmos usados:

| Uso | Valor |
|---|---|
| Separación dentro de un control | 8 px (`2`) |
| Entre controles relacionados | 12 px (`3`) |
| Padding de tarjeta | 16 px (`4`) celular · 20 px (`5`) escritorio |
| Entre bloques | 24–32 px (`6`–`8`) |
| Margen lateral de página | 16 px celular (gutter fijo) · 24 px tablet · 32 px escritorio |
| Gutter entre tickets de cocina | 18 px |

Tamaños funcionales: `--tap-min: 48px` (todo lo tocable en mesera y caja), `--tap-primary: 56px` (botón principal en la zona del pulgar). Utilidades: `h-tap`, `min-h-tap-primary`.

## Radios

| Token | px | Uso |
|---|---|---|
| `radius-xs` | 4 | Chips de cocina, teclas |
| `radius-sm` | 6 | Botones y campos del personal, tickets |
| `radius-md` | 10 | Tarjetas del personal, controles de la carta |
| `radius-lg` | 14 | Tarjeta de plato en la carta |
| `radius-xl` | 20 | Hojas inferiores (bottom sheet) |
| `radius-pill` | 999 | Chips de categoría y etiquetas |

`--card-radius` y `--control-radius` (utilidades `rounded-card`, `rounded-control`) cambian por superficie: la carta es más redonda (casera), la cocina más recta (densa).

## Sombras

Tinte barro `rgb(43 29 20 / α)`, nunca negro puro.

| Token | Uso |
|---|---|
| `shadow-xs` | Separar chip de fondo |
| `shadow-sm` | Tarjeta en reposo |
| `shadow-md` | Tarjeta destacada en la carta, menú desplegable |
| `shadow-lg` | Modal, marcos del modo presentación |
| `shadow-sheet` | Hoja inferior de la mesera |

En oscuro y en cocina no se usan sombras: la jerarquía se hace con `surface` / `surface-2`.

## Motion

| Token | Valor | Uso |
|---|---|---|
| `--dur-instant` | 80 ms | Presión de botón (`scale(.98)`) |
| `--dur-fast` | 140 ms | Hover, selección de chip, cambio de color de estado |
| `--dur-base` | 220 ms | Entrada de ticket, hoja inferior, toast |
| `--dur-slow` | 360 ms | Transición entre pantallas del modo presentación |
| `--dur-kds-pulse` | 1600 ms | Pulso del ticket tarde |
| `--dur-kds-enter` | 260 ms | Ticket nuevo: fundido + 12 px hacia arriba |
| `--dur-kds-exit` | 220 ms | Plato o ticket recogido: fundido + colapso |
| `--dur-kds-reflow` | 280 ms | FLIP de los tickets que ocupan el lugar del que salió |
| `--ease-out` | `cubic-bezier(.22,1,.36,1)` | Entradas (todo lo que aparece) |
| `--ease-in-out` | `cubic-bezier(.65,0,.35,1)` | Movimientos de lugar |
| `--ease-in` | `cubic-bezier(.55,0,1,.45)` | Salidas (ticket despachado) |

Reglas:
- Solo `transform` y `opacity`; nunca animar `height` ni `top`.
- Un plato que se agota en vivo hace un fundido de 140 ms al estado agotado, sin sacudirse.
- **`prefers-reduced-motion: reduce`** pone todas las duraciones en 0. El ticket tarde deja de pulsar y se sigue distinguiendo por borde, icono y trama. La TV de cocina debería configurarse así si el pulso molesta.

## Re-tematizar con la marca del cliente

El layout raíz lee `tenants.settings.colors` y escribe solo las variables `--tenant-*`:

```vue
<!-- app.vue -->
<script setup lang="ts">
const { data: tenant } = await useFetch('/api/tenant/branding')
const style = computed(() => brandStyle(tenant.value?.colors))
useHead({ htmlAttrs: { style } })
</script>
```

```ts
// shared/utils/brand.ts
type BrandColors = { primary?: string, secondary?: string }

const INK = '#2B1D14'
const WHITE = '#FFFFFF'

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Texto sobre el color de marca: blanco o tinta, el que dé más contraste */
export function onColor(bg: string): string {
  return contrast(bg, WHITE) >= contrast(bg, INK) ? WHITE : INK
}

export function brandStyle(colors?: BrandColors): string {
  if (!colors?.primary) return ''
  const vars = [
    `--tenant-brand:${colors.primary}`,
    `--tenant-on-brand:${onColor(colors.primary)}`
  ]
  if (colors.secondary) vars.push(`--tenant-brand-2:${colors.secondary}`)
  return vars.join(';')
}
```

Validación en el admin (al guardar la marca): el color principal debe dar ≥ 4.5:1 contra `#FFFDF8` (porque se usa como texto de precio) y su `onColor` ≥ 4.5:1; el secundario ≥ 4.5:1 contra blanco (es la acción del personal). Si no cumple, el admin muestra: "Este color no se lee bien como texto. Prueba uno más oscuro" con una sugerencia oscurecida (`color-mix(in oklch, <color>, black 20%)`) y no lo guarda hasta que pase. Para el oscuro, `--tenant-brand-dark` y `--tenant-brand-2-dark` se derivan aclarando en OKLCH hasta ≥ 4.5:1 sobre `#1E1B18`.

Lo que **no** se re-tematiza: estados (éxito/atención/peligro), colores de cocina, neutros. Un cliente con marca verde no puede volver verde el "a tiempo" de la cocina.

## Iconografía

**Lucide** vía Iconify con `@nuxt/icon` + `@iconify-json/lucide` (autoalojado, sin CDN): trazo 2 px, extremos redondos, mismo grosor visual que Atkinson 600. Se descartó Phosphor porque su estilo duotono invita a decorar las pantallas del personal.

| Concepto | Icono Lucide |
|---|---|
| A tiempo / cronómetro | `clock` |
| Atención | `triangle-alert` |
| Tarde | `octagon-alert` |
| Agotado | `ban` |
| Porciones / en espera | `hourglass` |
| Recogido (por plato) | `check` |
| Recoger todo | `hand-platter` |
| Sin recoger (recordatorio) | `timer` |
| Deshacer | `undo-2` |
| Alergia | `shield-alert` |
| Nota general de la orden | `message-square-text` |
| Picante | `flame` |
| Vegetariano | `leaf` |
| Sin gluten / alérgenos | `wheat-off`, `milk-off`, `egg-off`, `nut-off` |
| Pidió la cuenta (aviso) | `bell-ring` |
| Pidió la cuenta | `receipt-text` |
| Para llevar | `shopping-bag` |
| Sin conexión | `wifi-off` |
| Cocina | `chef-hat` |
| Mesa | `armchair` o número dentro de forma |

Tamaños: 20 px en controles, 24 px en estados de cocina (trazo 2,5), 16 px en chips. Siempre con texto al lado, salvo botones de icono con `aria-label` y objetivo ≥ 48 px.

## Contraste (WCAG 2.2 AA)

Calculado con la fórmula de luminancia relativa de WCAG. Mínimos: 4.5:1 texto normal, 3:1 bordes de controles y anillos de foco (1.4.11). En cocina se exige **7:1** al texto principal (AAA) porque se lee a distancia, con vapor y con reflejo.

### Personal claro

| Par | Texto | Fondo | Ratio | Mínimo | |
|---|---|---|---|---|---|
| text on bg | `#1C1916` | `#F6F5F3` | 16.06:1 | 4.5:1 | OK |
| text on surface | `#1C1916` | `#FFFFFF` | 17.50:1 | 4.5:1 | OK |
| text-muted on bg | `#57514A` | `#F6F5F3` | 7.19:1 | 4.5:1 | OK |
| text-muted on surface-2 | `#57514A` | `#EFEDEA` | 6.70:1 | 4.5:1 | OK |
| text-subtle on surface | `#6B645C` | `#FFFFFF` | 5.83:1 | 4.5:1 | OK |
| text-subtle on bg | `#6B645C` | `#F6F5F3` | 5.35:1 | 4.5:1 | OK |
| on-action on action | `#FFFFFF` | `#1F4E8C` | 8.31:1 | 4.5:1 | OK |
| on-action on action-hover | `#FFFFFF` | `#173C6D` | 11.03:1 | 4.5:1 | OK |
| action (link) on surface | `#1F4E8C` | `#FFFFFF` | 8.31:1 | 4.5:1 | OK |
| brand (texto) on surface | `#A8431F` | `#FFFFFF` | 6.02:1 | 4.5:1 | OK |
| border-strong (control) on surface | `#8A837B` | `#FFFFFF` | 3.74:1 | 3.0:1 | OK |
| focus ring on bg | `#1F4E8C` | `#F6F5F3` | 7.63:1 | 3.0:1 | OK |
| success-fg on success-bg | `#14532F` | `#E3F2E8` | 7.86:1 | 4.5:1 | OK |
| on-success on success | `#FFFFFF` | `#1E6B43` | 6.48:1 | 4.5:1 | OK |
| warning-fg on warning-bg | `#7A3E00` | `#FDF0D5` | 7.39:1 | 4.5:1 | OK |
| on-warning on warning | `#1C1206` | `#E8A317` | 8.50:1 | 4.5:1 | OK |
| danger-fg on danger-bg | `#8F1C13` | `#FDE8E6` | 7.62:1 | 4.5:1 | OK |
| on-danger on danger | `#FFFFFF` | `#B42318` | 6.57:1 | 4.5:1 | OK |
| info-fg on info-bg | `#084C5C` | `#E0F1F5` | 8.22:1 | 4.5:1 | OK |
| soldout-fg on soldout-bg | `#4A443E` | `#E7E4E0` | 7.58:1 | 4.5:1 | OK |
| portions-fg on portions-bg | `#7A3E00` | `#FDF0D5` | 7.39:1 | 4.5:1 | OK |
| alergia (campo) borde on surface | `#B42318` | `#FFFFFF` | 6.57:1 | 3.0:1 | OK |
| alergia chip | `#8F1C13` | `#FDE8E6` | 7.62:1 | 4.5:1 | OK |
| chip nota rápida activa | `#FFFFFF` | `#1F4E8C` | 8.31:1 | 4.5:1 | OK |
| chip nota rápida reposo | `#1C1916` | `#FFFFFF` | 17.50:1 | 4.5:1 | OK |

### Carta (cliente)

| Par | Texto | Fondo | Ratio | Mínimo | |
|---|---|---|---|---|---|
| text on bg | `#2B1D14` | `#FBF5EA` | 15.02:1 | 4.5:1 | OK |
| text on surface | `#2B1D14` | `#FFFDF8` | 16.03:1 | 4.5:1 | OK |
| text-muted on bg | `#6B5444` | `#FBF5EA` | 6.50:1 | 4.5:1 | OK |
| text-muted on surface | `#6B5444` | `#FFFDF8` | 6.94:1 | 4.5:1 | OK |
| text-muted on surface-2 | `#6B5444` | `#F3E8D4` | 5.81:1 | 4.5:1 | OK |
| on-action on action | `#FFF8F0` | `#A8431F` | 5.72:1 | 4.5:1 | OK |
| on-action on action-hover | `#FFF8F0` | `#8C3718` | 7.45:1 | 4.5:1 | OK |
| brand (precio/títulos) on surface | `#A8431F` | `#FFFDF8` | 5.92:1 | 4.5:1 | OK |
| talavera (link) on bg | `#1F4E8C` | `#FBF5EA` | 7.66:1 | 4.5:1 | OK |
| border-strong on surface | `#9C8268` | `#FFFDF8` | 3.56:1 | 3.0:1 | OK |
| focus ring on bg | `#1F4E8C` | `#FBF5EA` | 7.66:1 | 3.0:1 | OK |
| soldout chip | `#FBF5EA` | `#2B1D14` | 15.02:1 | 4.5:1 | OK |
| soldout texto atenuado on surface | `#6B5444` | `#FFFDF8` | 6.94:1 | 4.5:1 | OK |
| portions chip | `#6E3A00` | `#F8E3B5` | 7.34:1 | 4.5:1 | OK |
| allergen chip | `#173C6D` | `#E4ECF6` | 9.26:1 | 4.5:1 | OK |
| on-brand-2 on talavera | `#FFFFFF` | `#1F4E8C` | 8.31:1 | 4.5:1 | OK |

### Personal oscuro

| Par | Texto | Fondo | Ratio | Mínimo | |
|---|---|---|---|---|---|
| text on bg | `#F3EFE9` | `#141210` | 16.32:1 | 4.5:1 | OK |
| text on surface | `#F3EFE9` | `#1E1B18` | 14.96:1 | 4.5:1 | OK |
| text-muted on surface | `#B5ADA3` | `#1E1B18` | 7.73:1 | 4.5:1 | OK |
| text-muted on surface-2 | `#B5ADA3` | `#282420` | 6.95:1 | 4.5:1 | OK |
| text-subtle on surface | `#9A9288` | `#1E1B18` | 5.58:1 | 4.5:1 | OK |
| on-action on action | `#0D2240` | `#8FB0DD` | 7.14:1 | 4.5:1 | OK |
| action (link) on surface | `#8FB0DD` | `#1E1B18` | 7.69:1 | 4.5:1 | OK |
| brand on surface | `#E58A66` | `#1E1B18` | 6.66:1 | 4.5:1 | OK |
| border-strong on surface | `#6E665D` | `#1E1B18` | 3.04:1 | 3.0:1 | OK |
| focus ring on bg | `#8FB0DD` | `#141210` | 8.38:1 | 3.0:1 | OK |
| success-fg on success-bg | `#86DBA8` | `#13301F` | 8.65:1 | 4.5:1 | OK |
| warning-fg on warning-bg | `#F5C46A` | `#352409` | 9.23:1 | 4.5:1 | OK |
| danger-fg on danger-bg | `#FF9C92` | `#3A1512` | 8.04:1 | 4.5:1 | OK |
| info-fg on info-bg | `#86D3E3` | `#0E2A31` | 8.92:1 | 4.5:1 | OK |
| soldout-fg on soldout-bg | `#B5ADA3` | `#2E2A26` | 6.42:1 | 4.5:1 | OK |
| on-success on success | `#06140C` | `#3FA36B` | 5.99:1 | 4.5:1 | OK |
| on-warning on warning | `#1A1206` | `#F2B233` | 9.88:1 | 4.5:1 | OK |
| on-danger on danger | `#1A0503` | `#E5544A` | 5.34:1 | 4.5:1 | OK |
| info on surface | `#4FB3C9` | `#1E1B18` | 7.04:1 | 4.5:1 | OK |
| portions-fg on portions-bg | `#F5C46A` | `#352409` | 9.23:1 | 4.5:1 | OK |

### Cocina (TV)

| Par | Texto | Fondo | Ratio | Mínimo | |
|---|---|---|---|---|---|
| text on bg | `#F5F0E8` | `#0E0C0A` | 17.21:1 | 7.0:1 | OK |
| text on ticket | `#F5F0E8` | `#1C1916` | 15.43:1 | 7.0:1 | OK |
| muted on ticket | `#BDB4A8` | `#1C1916` | 8.55:1 | 4.5:1 | OK |
| normal: head text | `#F5F0E8` | `#34302B` | 11.54:1 | 7.0:1 | OK |
| atención: head text | `#1A1206` | `#F2B233` | 9.88:1 | 7.0:1 | OK |
| tarde: head text | `#FFFFFF` | `#B3261E` | 6.54:1 | 4.5:1 | OK |
| nuevo (franja) | `#0E0C0A` | `#F5F0E8` | 17.21:1 | 7.0:1 | OK |
| nombre de plato on ticket | `#E8E1D6` | `#1C1916` | 13.48:1 | 7.0:1 | OK |
| ALERGIA: texto on bloque | `#FFFFFF` | `#8E1B12` | 9.07:1 | 7.0:1 | OK |
| ALERGIA: borde on ticket | `#FF6B5E` | `#1C1916` | 6.26:1 | 3.0:1 | OK |
| nota de orden (franja cabecera) | `#0B2533` | `#8FD3FF` | 9.75:1 | 7.0:1 | OK |
| recogidos (resumen) on ticket | `#BDB4A8` | `#1C1916` | 8.55:1 | 4.5:1 | OK |
| estado conexión ok on bg | `#86DBA8` | `#0E0C0A` | 11.82:1 | 4.5:1 | OK |
| agotado chip | `#0E0C0A` | `#F5F0E8` | 17.21:1 | 4.5:1 | OK |
| porciones chip | `#1A1206` | `#F2B233` | 9.88:1 | 4.5:1 | OK |
| modificador (acento) on ticket | `#F2B233` | `#1C1916` | 9.33:1 | 4.5:1 | OK |
| nota on ticket | `#8FD3FF` | `#1C1916` | 10.77:1 | 4.5:1 | OK |
| en espera (tiempo) on ticket | `#B9A8F0` | `#1C1916` | 8.27:1 | 4.5:1 | OK |
| borde tarde vs bg | `#EF5A4C` | `#0E0C0A` | 5.80:1 | 3.0:1 | OK |
| borde atención vs bg | `#F2B233` | `#0E0C0A` | 10.40:1 | 3.0:1 | OK |

Si cambia un color, recalcula con la misma `contrast()` de arriba (sirve en un test de Vitest: un caso por fila de esta tabla) antes de tocar `tokens.css`.
