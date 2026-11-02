# UI: contrato para las pantallas por rol

> Fase 1.5 · 2026-11-01. Base compartida para los 4 agentes que construyen en paralelo: (1) mesera, (2) cocina + carta QR, (3) caja + documento POS, (4) dashboard + admin. Si algo transversal falta o no te sirve, **no lo cambies: pídelo en tu reporte**.
>
> Lee también: `docs/API.md` (contrato de datos), `_branding/BRAND.md` (voz y copy), `_branding/TOKENS.md` (color, tipo, motion), `_branding/LAYOUT.md` (retícula y estados de cada pantalla). Patrones vivos en **`/dev/ui`** (solo en dev). Capturas de referencia en `docs/screens/fase-1-5/`.

## 1. Dónde escribe cada agente

Cada agente escribe **solo** en sus carpetas. Todo lo demás es de lectura.

| Agente | Páginas | Componentes | Composables |
|---|---|---|---|
| Mesera | `app/pages/mesera/**` (+ `mesera.vue` → muévelo a `mesera/index.vue`) | `app/components/mesera/**` | `app/composables/mesera/**` |
| Cocina + carta QR | `app/pages/cocina/**`, `app/pages/carta/**` | `app/components/cocina/**`, `app/components/carta/**` | `app/composables/cocina/**`, `app/composables/carta/**` |
| Caja + POS | `app/pages/caja/**` | `app/components/caja/**` | `app/composables/caja/**` |
| Dashboard + admin | `app/pages/dashboard/**`, `app/pages/admin/**` | `app/components/dashboard/**`, `app/components/admin/**` | `app/composables/dashboard/**`, `app/composables/admin/**` |

- Las páginas actuales (`mesera.vue`, `cocina.vue`, `caja.vue`, `dashboard.vue`, `admin.vue`, `carta/[qrToken].vue`) son placeholders: reemplázalas enteras. Si pasas a carpeta (`mesera/index.vue`), mueve el archivo con `git mv`, no lo borres.
- Nombres auto-importados por carpeta: `app/components/mesera/TableCard.vue` → `<MeseraTableCard>`. Los composables en subcarpetas **no** se auto-importan: impórtalos con `import { useX } from '~/composables/mesera/useX'`.
- Prohibido tocar: `app/components/ui/**`, `app/components/shared/**`, `app/composables/*.ts`, `app/layouts/**`, `app/assets/css/**`, `shared/**`, `server/**`, `nuxt.config.ts`, `package.json`. Si necesitas una dependencia, pídela.
- `app/pages/demo.vue` es de la fase 4. `app/pages/dev/ui.vue` es de esta fase.

## 2. Cómo correr el proyecto en tu worktree

La BD es **una sola** (Postgres en Docker, puerto 5442) y la comparten todos los agentes.

```bash
cd <tu-worktree>
cp /home/crincon/Documents/Personal/restaurante-demo/.env .env   # copiar SIN abrirlo ni imprimirlo
pnpm install
ss -ltnp | grep -E ':32[0-9]{2}\b'                               # elige un puerto libre (3210 es del repo principal)
pnpm exec nuxt dev --port 3211                                    # 3211, 3212, 3213, 3214…
```

- **No llames `POST /api/demo/reset` ni `pnpm db:seed`**: borran lo que los otros agentes están probando. Tampoco `db:migrate`.
- Usa datos propios: abre tu mesa/orden y trabaja con ella. Los PINs demo están en el README (admin 1111, caja 2222, meseras 3333/4444, cocina 5555).
- `pnpm typecheck` y `pnpm test` deben quedar en verde antes de tu reporte (los tests usan otra base, `restaurante_test`).
- Detén tu servidor al terminar. Deja Postgres arriba.

## 3. Estilos

- Tailwind v4 (`@tailwindcss/vite`) + `app/assets/css/tokens.css` (copia de `_branding/tokens.css`). **Solo utilidades semánticas**: `bg-surface text-ink border-line`, `bg-action text-on-action`, `bg-soldout-bg text-soldout-fg`, `rounded-card`, `rounded-control`, `min-h-tap`, `min-h-tap-primary`. Nunca hex sueltos ni primitivos (`--selva-600`) en componentes de rol (las excepciones están en `_branding/TOKENS.md` §Cómo se organizan).
- Superficies: las fija el layout en `<html data-surface>`. `staff` (personal claro, `:root`), `carta` (arena), `cocina` (TV de barra y de cocina, oscura). Los componentes `ui/` cambian solos con la superficie.
- Variantes por superficie: `carta:…` y `cocina:…` (y `dark:` para el personal oscuro, `data-theme="dark"`, hoy sin interruptor).
- Cocina: tamaños `text-kds-meta|item|mod|allergy|order-note|head|allday`; colores `text-kds-mod-ink`, `text-kds-item-ink`, `text-kds-note`, `text-kds-hold`, `bg-kds-allergy-bg`, `bg-kds-order-note-bg`, `bg-kds-normal|attn|late`. **Ojo:** `text-kds-mod` es el tamaño; el color lleva `-ink` (antes chocaban y el texto salía invisible).
- Cifras: dinero y tiempos con `data-money`, `data-timer` o `.tabular` (tabulares). `<UiMoney>` y `<UiElapsed>` ya lo hacen.
- `.caps` (versalitas de estado), `.stripe` (trama diagonal de atención/tarde/agotado), `.pb-safe`.
- Fuentes autoalojadas (`@nuxt/fonts`): `font-sans` Figtree (todo, también los nombres de producto de la carta), `font-display` Bebas Neue (títulos de categoría y precios grandes de la carta, encabezado POS; solo mayúsculas, sin `font-bold`), `font-script` Kaushan Script (**solo** el wordmark de `UiBrandLogo variant="name"` y el eslogan de la carta), `font-mono` Atkinson Hyperlegible Mono (cronómetros, arqueo).
- Iconos: `<Icon name="lucide:shield-alert" class="size-5" aria-hidden="true" />` (`@nuxt/icon`, Lucide local, sin CDN). Tabla de iconos por concepto en `TOKENS.md §Iconografía`. Siempre con texto al lado, salvo `<UiIconButton>` (lleva `label`).
- Motion: solo `transform` y `opacity`, duraciones `duration-(--dur-fast)` / `--dur-base`, `ease-out`. `prefers-reduced-motion` ya pone todo en 0.

## 4. Layouts

| Layout | Uso | Qué trae |
|---|---|---|
| `staff` | mesera, caja, dashboard, admin | Barra de 64 px: logo del tenant, título, `#actions`, indicador en línea (si hay stream), usuario + rol, salir. Barra ámbar fina al reconectar y aviso completo sin conexión. "Saltar al contenido". Contenido a 1440 px (`wide` para quitar el tope) |
| `kitchen` | `/cocina` | Pantalla completa oscura, sin chrome, 24 px de overscan, wake lock, sin cursor. Tú pintas la barra de estado inferior con `<UiOnlineIndicator variant="bar">` |
| `public` | `/carta/:qrToken` | Arena, guirnalda de bombillos de 16 px, columna de 560 px. Llama `useTenantBrand().setBrand(menu.tenant.brand)` |

```vue
<script setup lang="ts">
definePageMeta({ layout: 'staff', roles: PAGE_ROLES.caja, title: 'Caja' })
</script>
```

Con acciones en la barra (p. ej. "Agotados"):

```vue
<script setup lang="ts">
definePageMeta({ layout: false, roles: PAGE_ROLES.mesera })
</script>
<template>
  <NuxtLayout name="staff" title="Mesas">
    <template #actions><UiButton size="sm" variant="secondary" icon="ban" @click="open = true">Agotados</UiButton></template>
    …
  </NuxtLayout>
</template>
```

En celular (mesera) la barra muestra logo y salir; el título de la pantalla va en tu propio encabezado ("← Mesa 7").

## 5. Sesión y roles

- `/login`: elegir persona + PIN de 4 dígitos (teclado en pantalla y físico). Redirige a `?next=` o a la casa del rol: mesero → `/mesera`, cocina → `/cocina`, cajero → `/caja`, admin → `/dashboard`.
- Tabla única en `shared/utils/roles.ts` (auto-importada): `ROLE_HOME`, `ROLE_LABEL`, `PAGE_ROLES`, `homeFor(role)`.

| Pantalla | Roles (`PAGE_ROLES`) |
|---|---|
| mesera | mesero, admin |
| cocina | cocina, admin |
| caja | cajero, admin |
| dashboard, admin, demo | admin |
| carta QR, login | pública (sin `roles`) |

- `definePageMeta({ roles })` + middleware global `auth`: sin sesión → `/login?next=…`; con otro rol → su casa. Una 401 desde `useApi` también lleva al login.

## 6. Composables (auto-importados)

### `useApi()` → `{ api, toApiError }`
Fetch tipado: la respuesta sale del handler del servidor (sin tipos a mano). En SSR reenvía la cookie.

```ts
const { api } = useApi()
const order = await api(`/api/orders/${id}`)                                  // OrderView
const r = await api(`/api/orders/${id}/send`, { method: 'POST', body: { items }, idempotencyKey: key })
```
- Opciones extra: `idempotencyKey`, `toast: false` (no mostrar toast) o `toast: 'Texto propio'`.
- Errores: lanza `ApiError { status, code, message, data, offline }`. Decide por `err.code` (códigos en `API.md`). Por defecto muestra un toast con el texto del servidor; red caída → toast ámbar `wifi-off`.
- **Trampa de TypeScript**: no asignes el resultado directo a una ref tipada ni lo devuelvas desde un callback con tipo esperado (`me.value = await api(…)`, `useAsyncData(k, () => api(…), opts)`, `run(() => api(…))`): TS infiere la ruta al revés y falla con "Excessive stack depth". Guárdalo antes en una `const` dentro de una función propia:
  ```ts
  async function loadTables() { const r = await api('/api/tables'); return r }
  const { data } = await useAsyncData('tables', loadTables)
  ```

### `useStream(channels, options)` → `{ status, isOnline, lastSeq, lastEventAt, offlineSince, on, connect, close }`
SSE con reconexión exponencial (1 s → 30 s), replay con `?after=<seq>` y descarte de duplicados por `seq`, perro guardián de 45 s, eventos `online/offline` del navegador.

```ts
const stream = useStream(['waiter', 'menu'], {
  persistKey: 'mesera',               // guarda el último seq: al recargar no se pierde nada
  onReady: () => refreshAll(),        // carga el estado DESPUÉS de ready
  onEvent: (e) => { if (e.type.startsWith('order.')) refreshTables() }
})
stream.on('pickup.overdue', (e) => …)
```
- Carta QR: `useStream([], { url: \`/api/public/stream/${qrToken}\` })`.
- `demo.reset` recarga la app (o `onReset`); `settings.updated` refresca la marca sola.
- Publica su estado en `useConnection()` para el indicador del layout. Usa **un** stream por página.

### `useSession()` → `{ loggedIn, user, role, me, settings, home, loadMe, login, logout, hasRole }`
`await session.loadMe()` trae `settings` (umbrales de cocina 8/15, propina, zona horaria). `session.logout()` cierra y va a `/login`.

### `useMoney()` → `{ money, compact, number }`
`money(18000)` → `$ 18.000`; `compact(2400000)` → `$ 2,4 M`. Funciones puras también auto-importadas: `formatMoney`, `formatMoneyCompact`, `formatNumber`.

### `useNow()`, `useClock(tz?)`, `useElapsed(start, thresholds?)`, `syncServerTime(iso)`
Un solo reloj alineado al segundo para toda la app (nada de un `setInterval` por ticket). Seguro con SSR.
```ts
syncServerTime(tickets.serverTime)                       // cocina: usa la hora del servidor, no la de la TV
const { label, urgency, minutes } = useElapsed(() => t.startedAt, () => thresholds)   // '09:40', 'warn'
const clock = useClock()                                  // '12:47'
```
Puras: `formatElapsed(s)`, `urgencyFor(s, thresholds)`, `formatClock(iso, tz)`.

### `useIdempotencyKey()` → `{ key, renew, run }`
```ts
const idem = useIdempotencyKey()
await idem.run((key) => sendOrder(key))   // éxito: renueva la clave; fallo: la conserva para reintentar
```
Si cambia el cuerpo (otro plato, otro monto), `idem.renew()` antes. `uuidv7()` también está auto-importado (IDs de ítems en el cliente).

### `useTenantBrand()` → `{ brand, name, logoUrl, colors, style, refresh, setBrand }`
`app.vue` la carga en SSR (`GET /api/public/brand`) y escribe en `<html style>` solo `--tenant-*` (`shared/utils/brand.ts`). Nunca escribas el nombre o un color de marca a mano. Admin de marca: `brandIssues(colors)` y `darkenUntil(hex)` validan AA y sugieren un color legible (TOKENS.md §Re-tematizar).

### `useToast()` → `{ show, success, warning, error, info, dismiss, clear, setOffset }`
```ts
toast.show({ title: 'Recogido: 2 Birria', action: { label: 'Deshacer', onClick: undo } })   // 6 s
toast.success('Enviado a cocina')
toast.warning('Guardado. Se envía solo al volver la conexión', { icon: 'wifi-off' })
```
Con barra fija abajo: `toast.setOffset(96)` al montar y `toast.setOffset(16)` al desmontar.

### `useSurface()` / `<UiSurface surface="carta">`
Lee la superficie actual (la fija el layout). Solo para cambiar forma o texto, nunca color.

### Tipos de la API (`~~/shared/types/api`)
Derivados de los handlers (no se duplican): `OrderView`, `OrderItemView`, `TableView`, `TablesResponse`, `MenuResponse`, `MenuProduct`, `PublicMenuResponse`, `KitchenTicket`, `KitchenTicketItem`, `AllDayResponse`, `PendingPickupsResponse`, `BillResponse`, `ChargeResult`, `CashSessionResponse`, `FiscalDocument`, `DashboardToday`, `DashboardCompare`, `AdminSettings`, `StaffMember`, `Urgency`… y el genérico `ApiResponse<'/api/ruta', 'post'>`. Enums de dominio (`Role`, `ItemStatus`, `PaymentMethod`, `DomainEvent`, `TenantSettings`) en `~~/shared/types`.

```ts
import type { OrderView, KitchenTicket } from '~~/shared/types/api'
```

## 7. Componentes `ui/` (auto-importados como `<Ui…>`)

| Componente | Props clave | Notas |
|---|---|---|
| `UiButton` | `variant` primary · secondary · danger · ghost · success · success-outline; `size` sm(40, solo escritorio) · md(48) · lg(56); `block`, `icon`, `iconRight`, `loading`, `loadingText`, `to` | Deshabilitado legible; di qué falta en el texto ("Falta el término"). `loading` no cambia el ancho |
| `UiIconButton` | `icon`, `label` (obligatorio), `variant`, `size` md(48) · lg(56) | aria-label + title |
| `UiChip` | `v-model:pressed`, `variant` note · category, `tone` danger, `count`, `icon` | Nota rápida 44 px (activa = hawai oscuro + check); `tone="danger"` para la caja de alergia; `category` 44 px (40 en carta) |
| `UiStatusBadge` | `status` soldout · portions · allergen · allergy · held · ok · warn · late · success · warning · danger · info · neutral; `count`, `label`, `icon`, `size` | Texto por superficie: "Agotado" / "Agotado hoy" (carta) / "AGOTADO" (cocina). "Quedan N" de ancho fijo |
| `UiCard` | `title`, `subtitle`, `padding`, `interactive`, slot `#actions` | Sin sombra en oscuro y cocina |
| `UiSheet` | `v-model:open`, `title`, `description`, `side` bottom · right, slot `#footer` | Hoja inferior (asa para deslizar) o panel lateral 480 px (admin) |
| `UiDialog` | `v-model:open`, `title`, `description`, `size`, slot `#footer="{ close }"` | Confirmaciones. La confirmación de envío de la mesera es pantalla completa, no diálogo |
| `UiToaster` | — | Ya está en `app.vue`. Usa `useToast()` |
| `UiTabs` | `v-model`, `items [{ value, label, icon?, count? }]`, `label`, `variant` segmented · underline, `block` | Un slot por `value`; sin slots es segmentado puro |
| `UiField` | `label`, `hint`, `error`, `required`, `hideLabel` | Conecta id/aria del control de adentro |
| `UiInput` | `v-model`, `icon`, `type`, `invalid` | 48 px |
| `UiTextarea` | `v-model`, `rows`, `maxlength` (contador) | Nota libre de la mesera: `:maxlength="80"` |
| `UiSelect` | `v-model`, `options [{ value, label }]`, `placeholder` | Nativo |
| `UiNumberInput` | `v-model`, `min`, `max`, `step`, `money` | Stepper − N +; `money` muestra miles |
| `UiSwitch` | `v-model`, `label`, `tone` danger | 52×32; "Agotado" en rojo |
| `UiMoney` | `value`, `display` (Bebas Neue, carta), `strike` (agotado o cortesía), `compact`, `signed` | `data-money` tabular |
| `UiElapsed` | `start`, `thresholds`, `showIcon`; slot `{ label, urgency, minutes, seconds }` | Icono reloj/triángulo/octágono por urgencia |
| `UiEmptyState` | `icon`, `title`, `description`, `size` md · kds | Copy de BRAND.md §Estados vacíos |
| `UiSkeleton` | `lines`, `rounded`; tamaño por clase | |
| `UiOnlineIndicator` | `status`, `lastEventAt`, `offlineSince`, `queued`, `variant` badge · bar · banner | `bar` = pie de la TV; `banner` = mesera sin conexión |
| `UiAllergyBlock` | `note`, `seat`, `item`, `variant` staff · kds | Siempre la palabra ALERGIA + escudo |
| `UiBanner` | `tone`, `icon`, `title`, `description`, `to` o `@click`, `compact` | Avisos persistentes ("Mesa 2 lleva 25 min sin recoger") |
| `UiBrandLogo` | `variant` logo · name | Del tenant; nunca a mano |
| `UiSurface` | `surface` | Superficie anidada (galería, modo presentación) |
| `UiSpinner` | `size` | Interno de botones |

### Compartido entre roles: cortesías
- `<SharedCompSheet :item="item" :order-id="id" @update:item @done="(o) => …" />`: hoja para dar o quitar cortesía a una línea ya pedida (`POST`/`DELETE /api/orders/:id/items/:itemId/comp`). La usan la mesera (detalle de la mesa) y caja (detalle de la cuenta). Traduce los `409` a texto (`item_paid`, `comp_below_paid`…).
- `<SharedCompPicker v-model:reason v-model:note />`: los cuatro motivos (Promo del día · Partido · Cortesía de la casa · Otro + texto). Lo usa también la hoja del producto de la mesera (cortesía al agregar).
- `<SharedCompBadge :reason :by />`: chip pola «Cortesía · motivo · quién» con `gift`.
- `accountLabel(channel, label, number)` (`app/utils/text.ts`): «Mesa 4», «Barra · Juan», «Para llevar #L-12». Úsalo en vez de armar el texto a mano.

### Compartido entre roles: `<SharedAvailabilityList :stream="stream" />`
Lista de disponibilidad (buscador sin tildes, filtro "Agotados", switch Agotado, stepper de porciones, toast con Deshacer). La usan **mesera y caja** dentro de su propia `<UiSheet title="Agotados">`. Con `stream` se actualiza en vivo con `product.availability_changed`.

## 8. Copy (de BRAND.md, obligatorio)

- **Tuteo**, español colombiano neutro. Nada de "usted" ni voseo.
- **Producto, no plato**; **Preparando, no «en cocina»**: en Comal Azul casi todo sale de la barra.
- Botones de 1 a 3 palabras con verbo: "Enviar", "Otra ronda", "Dar de cortesía", "Cobrar $ 64.800", "Marcar agotado", "Recoger todo (5 productos)", "Pedir la cuenta".
- Dinero `$ 18.000` (usa `UiMoney`/`formatMoney`), sin decimales; di si incluye INC.
- Errores: qué pasó y qué hacer, sin "¡Ups!" ni culpas. "Sin conexión. Tu pedido quedó guardado y se envía solo cuando vuelva el internet. No lo repitas."
- **Sin emojis.** Estado = icono Lucide + palabra; nunca solo color. Alergia siempre con la palabra ALERGIA.
- Agotado: carta "Agotado hoy" (nunca "No disponible"); mesera "Agotado"; cocina "AGOTADO". Porciones: "Quedan 3" / "QUEDAN 3".
- Propina: "10 % · $ 6.000" / "Otro valor" / "Sin propina", mismo tamaño, **ninguno preseleccionado**.
- Vacíos: "Todo tranquilo por ahora. Toca una mesa para abrir un pedido." · "Sin pedidos pendientes." · "Hoy todavía no hay ventas…" · "Esta sección vuelve pronto." · "Tu carta está vacía…".
- Las TV de barra y de cocina no tienen botones, foco, hover ni leyendas de teclas (la barra oculta de §13 es la única excepción). El título es el nombre de la estación en mayúsculas: **BARRA** o **COCINA**.

## 9. Accesibilidad mínima

Objetivos táctiles ≥ 48 px (56 la acción principal de la mesera), foco visible (ya lo dan los componentes), etiquetas visibles en campos, `aria-live="polite"` para cambios en vivo (agotados, recordatorios), `assertive` solo para errores de envío (el toast `danger` ya lo hace), `lang="es-CO"`, zoom 200 % sin pérdida en carta, mesera y caja. Contraste: usa los tokens; no inventes pares.

## 10. Cambios de backend de esta fase (para que no te sorprendan)

- `GET /api/public/brand[?tenant=]` (público): `{ brand }` para pintar el login sin sesión.
- `401 invalid_pin` trae `data.attemptsLeft`.
- `imageUrl` (productos) y `logoUrl` (marca) aceptan rutas del mismo sitio (`/menu/flan.jpg`, `/brand/logo.svg`) además de URLs absolutas.
- Semilla: marca **Comal Azul** (`/brand/logo.svg`, terracota `#A8431F`, talavera `#1F4E8C`, maíz `#F2B233`), umbrales de cocina **8/15 min** y 24 fotos en `public/menu/` (14 platos quedan sin foto a propósito: la UI debe verse bien sin ella; usa el isotipo al 20 % sobre `surface-2` como en `/dev/ui`). "Enchiladas verdes" pasó a "Enchiladas rojas" y "Chilaquiles rojos" a "Chilaquiles verdes" para que coincidan con sus fotos.

## 11. Cambios de la fase 4 (integración y modo presentación)

- **Modo presentación `/demo`** (admin): `app/pages/demo.vue` + guion en `app/composables/demo/script.ts`. Tres marcos con la app real (mesera 390×844, TV 1920×1080, carta QR de la mesa 4) y, al centro por pestañas, caja, dashboard y admin (1440×900). Proporción 19/62/19; cada marco se escala con `ResizeObserver`. Todos viven en una sola capa con posición absoluta: enfocar uno solo cambia su `transform` (moverlo en el DOM recargaría el iframe). La TV lleva `pointer-events: none`.
  - Barra: paso N de 9, «Siguiente paso», «Automático», «Pantalla completa» (enfoca un rol al 70 % y pide pantalla completa) y «Reiniciar demo» (confirma y llama `POST /api/demo/reset`). Franja: dónde mirar, qué hacer y «Hacerlo por mí» (`POST /api/demo/script/:step`).
  - Teclado: `←`/`→` pasos, `1`–`5` enfocar, `Esc` ver todo, `A` automático, `F` pantalla completa. Bajo 1280 px muestra «El modo presentación necesita al menos 1366×768».
- **Sesión por marco**: `useDemoFrame()` da el token del marco (o `null` fuera de `/demo`). `app/plugins/demo-frame.ts` lo agrega a `$fetch` (cabecera `x-demo-frame`), a cada navegación (`?demoFrame=`) y `useStream` lo pone en la URL del SSE. Dentro de un marco el layout `staff` oculta «Salir». El plugin también atiende órdenes de `/demo` por `postMessage` (mismo origen): `demo:navigate`, `demo:click` (toque completo, sirve para pestañas de reka-ui) y `demo:find` (desplaza y resalta).
- **QR**: un solo generador, `qrSvg()` y `qrPath()` en `app/composables/useQr.ts` (auto-importados, librería `uqr`). Caja y la hoja de QR de admin lo usan; las copias anteriores quedaron en `_obsoleto/`.
- **Carta y mesera**: `isDaily` se muestra como `<UiStatusBadge status="info" label="Del día" icon="chef-hat" />` (nunca en el nombre). Filas y listas usan `thumbUrl` (webp de 416 px, `pnpm thumbs`); la foto grande (`imageUrl`) solo en el detalle. Para URLs fuera de la API, `thumbUrl()` de `shared/utils/image.ts`.
- **Mesera**: la vista va en la URL (`/mesera?mesa=<id>` o `?llevar=<orderId>`, `&vista=carta`), así el botón atrás del teléfono navega mapa ↔ mesa ↔ carta. El mapa muestra «En cocina · 12 min» con `order.kitchenSince`.
- **Cocina**: los tickets ya traen `waiterName` y `pickedItems`; `useKitchenBoard` no pide cada orden.
- **Caja**: la llave Bre-B sale de `settings.payments` (se edita en admin › Ajustes, con imagen de QR opcional). El documento POS se tipa con `FiscalDocument` de `~~/shared/types/api` (ya no hay tipos a mano). «Documentos del turno» filtra en el servidor con `sessionId`. Si la cuenta en pantalla se cobra o se anula desde otro equipo, caja la suelta y avisa.
- **`UiNumberInput` con `money`**: al enfocar selecciona todo después del re-render ("200.000" → "200000"), así lo tecleado reemplaza el valor en vez de pegarse en medio.
- **Layout `staff`**: el indicador «En línea» va envuelto en `hidden md:block` (su `inline-flex` pisaba el `hidden` y salía en celular).

## 12. Correcciones de la auditoría externa (2026-11-01)

Capturas antes/después en `docs/screens/auditoria/` (`antes/` son las de la auditoría; `despues/` el flujo completo y `/demo` en Automático).

- **TV de cocina (`useTicketFit`)**: un ticket nunca pierde platos. Si es más alto que la pantalla toma 2, 3… columnas contiguas (`span`) y sus platos fluyen entre ellas con un filete punteado («Sigue →» en la cabecera). Si ni con todas cabe, se condensa (`dense`: modificadores y notas a la letra del plato, sin versalitas) y, como último recurso, se corta a la altura de la pantalla con una franja roja al pie que nombra los platos que siguen. La compactación 1-2 también se dispara con un ticket recortado. Mientras mide (`measuring`) nadie se recorta. La alergia dice a qué plato pertenece (`UiAllergyBlock :item`) y se repite bajo el plato.
- **Caja**: tras la parte 1 de «Iguales» el panel sigue en «Iguales · parte 2 de N»; subtotal e INC se prorratean sobre lo que se cobra ahora («A cobrar ahora»). Desde 1024 px son dos columnas (qué se cobra + totales | propina + medios) y Cobrar queda a la vista a 1024×768 y 1366×768. Chips de efectivo `min-h-tap` sin el monto duplicado; al agregar un medio el foco va a la referencia o a lo recibido.
- **Navegación**: `SharedSurfaceNav` en la barra `staff` (tabla en `app/utils/surfaces.ts`, roles de `PAGE_ROLES`). Solo aparece si el rol entra a 2 o más pantallas (hoy, admin); oculta dentro de los marcos de `/demo`.
- **Mesera**: la página solo compone. `useMeseraNavigation` (vista ↔ URL), `useOrderCommands` (tomar, enviar, cambiar agotado) y el estado vivo con `provideMesera()` / `useMeseraContext()` (mismo patrón que caja; ya no hay prop `mesera`). Tocar una mesa libre abre la carta: la orden se crea al enviar (el comando de la cola la abre con su id) y los comensales se piden en la confirmación. «Recoger» por plato, «Pedir la cuenta» visible cuando todo salió y sin diálogo, «Seguir pidiendo» en la confirmación. Lo ya servido se anula con aprobación (PIN de caja o admin en la misma hoja).
- **Admin**: tipos derivados de los handlers (`Item<ApiResponse<'/api/admin/…'>>`); listas con `useAdminList((l) => l.categories)`. Sin `as unknown as`.
- **/demo**: `useDemoStage` (marcos, escala, sesión por marco) y `useDemoScript` (guion y Automático con número de generación). Las órdenes a los marcos buscan `data-demo="…"` y el texto visible es respaldo. Selectores estables: `order-table-<mesa>`, `tab-<valor>` (todas las `UiTabs`), `document-<número>`, `product-<slug>`, `tender-<medio>`, `tip`, `charge`, `pickup-item`, `pickup-all`, `request-bill`, `take-order`, `review-order`, `send-order`, `availability`, `new-takeaway`. Si cambias el copy de uno de esos controles, el guion no se rompe; si quitas el atributo, sí.
- **Token del marco**: se lee una vez de `?demoFrame=`, se guarda en `sessionStorage` (`demoFrame:<name del iframe>`), viaja en la cabecera `x-demo-frame` y se quita de la URL. Tras `POST /api/demo/reset` `/demo` usa los `frames` nuevos; un 401 dentro de un marco avisa a `/demo` (`demo:expired`) para pedir tokens y recargar. Dentro de un marco `demo.reset` no recarga solo.
- **Utilidades**: `foldText()` y `slugText()` en `app/utils/text.ts` (auto-importadas). `UiElapsed` pasa sus clases al `<span>`. Un 401 (`session_revoked` incluido) refresca la sesión y lleva al login.

### Correcciones del enjambre de QA (2026-11-02)

Capturas en `docs/screens/qa/` (`antes-*` salen del informe del enjambre; `*-despues-*` son de esta pasada).

- **TV sin parámetro**: `/cocina` elige la estación con más tickets activos (empate: menor orden) y nunca se queda en una vacía si otra tiene trabajo (`useKitchenBoard`: `counts`, `others`). El encabezado dice «⇄ Barra 5» con lo que hay en las demás estaciones y el estado vacío nombra la estación («Sin pedidos pendientes en Barra. Hay pedidos en Cocina (9)»). Sin parámetro se escuchan los canales de todas las estaciones; con estación fija, el aviso se refresca cada 20 s.
- **ALERGIA nunca en la cola** (`useTicketFit(area, keys, isPriority)`): el tanteo prueba los huecos tras el corte; si no cabe, cede el lugar el ticket normal más reciente (uno a uno); solo si ni solo cabe, se ensancha. La ficha de la cola lleva «Alergia» (`QueueChip`).
- **Disponibilidad en la TV**: primero los agotados, condensados en fichas que fluyen en líneas; después las porciones. `SidePanel` mide el alto real y muestra «+N más: 2 agotados y 3 con porciones» en vez de recortar en silencio.
- **«Nuevo» en la cabecera (nivel 1-2)**: la fila hace `flex-wrap`; si no cabe junto a mesa y cronómetro baja a su propia línea. El cronómetro es `shrink-0`.
- **Toast sobre hojas**: mientras hay una `UiSheet` inferior abierta, `useToast().holdTop()` sube los avisos arriba para que no tapen sus botones.
- **Descripción accesible**: `UiDialog` y `UiSheet` sin `description` renderizan un `DialogDescription` solo para lector de pantalla (título), así reka-ui no avisa en consola.
- **Iniciales/emoji**: `firstGrapheme()` e `initialsOf()` en `app/utils/text.ts` (Intl.Segmenter, mismo resultado en servidor y cliente). `login.vue` debe usar `initialsOf(name)` en lugar de su `initials()` (pendiente del dueño de login).
- **Formularios de admin**: `maxlength` igual al límite del servidor; `useFormErrors(duplicateField)` pega el mensaje de un 409 por duplicado al campo y traduce el texto por defecto de zod si aún llega en inglés (`spanishIssue`).
- **Error propio (`app/error.vue`)**: español, con marca; 404 con salida al inicio del rol (`homeFor`); en `/carta/…` registro cliente sin enlaces. `/carta/<token inválido>` lanza `createError(404, fatal)` en SSR: respuesta 404 real. El «Failed to load resource 404» en consola es el propio estado HTTP del documento.
- **Caja**: una cuenta cerrada por otro equipo se suelta (`clearSelection`) con aviso, sin dejar `order`/`bill` viejos; `order_not_open` en el cobro hace lo mismo. `MovementDialog` valida la salida contra el efectivo esperado y muestra el error del servidor bajo el campo. `order.bill_reopened` marca la cuenta «Reabierta» y avisa con un toast (`useCashier.noteReopened`).
- **Mesera**: `ConfirmSend` avisa «La cuenta ya se pidió; al enviar se reabre» cuando la orden tiene `billRequestedAt`. `RejectionDialog` dice cuántas porciones quedaban (`portions_insufficient` + `portionsLeft`); la hoja de producto avisa si la cantidad pasa de las porciones.

## 13. Barra oculta de la TV y panel «En vivo» (2026-11-02)

Capturas en `docs/screens/en-vivo/`.

- **Barra de la TV** (`CocinaTopBar`, la monta `layouts/kitchen.vue`): overlay fijo de 56 px, translúcido (`bg-surface/85` + blur), sobre el encabezado; no ocupa lugar y no tapa tickets. Aparece con `mousemove`, `pointerdown`, `touchstart` o `keydown` y se oculta a los 3 s (`useIdleVisibility`); sigue visible mientras haya un diálogo abierto o el selector tenga el foco. Oculta va `inert` y `aria-hidden`. Solo anima `opacity` y `transform`, y con `prefers-reduced-motion` no anima. El cursor, oculto en la TV, vuelve mientras la barra está a la vista.
  - Admin: «Viendo como cocina», selector de estación, «Pantalla completa» (Fullscreen API; no sale si el navegador no la soporta) y «Volver al admin» (`/dashboard`, o el `?from=` si es una ruta interna: `safeFrom` descarta URLs externas).
  - Cocina: selector de estación y «Cerrar sesión» con `UiDialog`; tras cerrar va a `/login` (el dispositivo sigue autorizado).
  - La estación elegida se guarda en `localStorage` (`kds:station`, slug, con `try/catch`). `/cocina` sin estación en la URL abre la recordada; sin nada recordado sigue la regla automática. `/cocina/<slug>` visitada a mano también la recuerda. El selector conserva `?from=`.
  - Dentro de un marco de `/demo` (`useDemoFrame()`) la barra no se pinta.
  - Archivos: `app/components/cocina/TopBar.vue`, `app/composables/cocina/useKitchenBar.ts`. `Board.vue` ya no fija `cursor-none` (lo decide el layout).
- **Panel «En vivo»** (`DashboardLive`, en `/dashboard` entre las cifras y las gráficas; solo admin porque la página lo es). Dos pestañas con contador: Cocina y Salón. No abre otro stream: la página enchufa `stream.on('*')` del dashboard a `refreshSoon()` y los minutos corren con `useNow()`. Estados de carga con `UiSkeleton` y vacíos con copy propio, sin datos inventados.
  - Cocina: una tarjeta por estación con abiertos, más antiguo, atrasados (umbral `lateMin` de settings), promedio de hoy enviado→recogido y los 5 tickets más viejos (mesa o «Para llevar #n», mesera, platos, ALERGIA, minutos con `UiStatusBadge` ok/warn/late). «Ver TV» abre `/cocina/<slug>`.
  - Salón: «Pidieron la cuenta» (minutos desde `billRequestedAt`; color por umbrales), «Sentadas sin pedir» (desde `openedAt`, sin nada enviado), «Otra ronda» (`ANOTHER_ROUND_MIN` = 25 min desde el último envío, solo mesas con todo recogido) y «Carga por mesera». Cada fila va a `/mesera?mesa=<id>` (el mapa abre esa mesa; caja no tiene ruta por orden).
  - Datos (`app/composables/dashboard/useLive.ts`): `/api/kitchen/tickets` (todas las estaciones), `/api/tables` (desde 2026-11-02 trae `order.openedBy` y `order.lastSentAt` y la lista `tabs` de cuentas en barra: ya no se lee `/api/orders/:id` por mesa), `/api/menu` (estación de cada producto, para el promedio por estación) y `dashboard/today` (promedios). Las cuentas en barra salen como «Barra · nombre» y abren `/mesera?barra=<id>`.
  - Pendiente del backend: promedio enviado→recogido por estación en `GET /api/dashboard/today` (hoy se pondera por producto con `/api/menu`).

## 14. Comal Azul: marca, cortesías, barra y Otra ronda (2026-11-02)

Capturas en `docs/screens/comal/`. Marca y tokens en `_branding/` (Comal Azul quedó en `_branding/_comal-azul/`).

- **Marca**: selva `#1E4A2A` (principal), hawai oscuro `#1F6E8C` (acción del personal), pola `#F7CA50` (acento). Logo SVG propio en `public/brand/`. La TV pasa a verde noche; la carta a arena con guirnalda.
- **Mesera**
  - Mapa: 24 mesas en un solo salón, y arriba la sección **Barra · cuentas a nombre** (`GET /api/tables` → `tabs`). Abajo, **En barra** (hoja con el nombre del cliente; la cuenta se abre al enviar con `channel: "barra"` y `tabName`) y **Para llevar**. Rutas: `/mesera?barra=<orderId>`.
  - Hoja del producto: «Cuándo sale» (Ya / Después, antes Entrada / Fuerte) y bloque **Cortesía** con interruptor y motivo; el carrito lleva `comp` y la cola offline lo manda en el ítem.
  - Detalle: icono `gift` por línea (abre `SharedCompSheet`), chip de cortesía, «N de cortesía (no se cobra)» bajo el total y **Otra ronda (N)** cuando todo lo enviado ya se recogió: copia en borrador las líneas de la estación Barra (por nombre `/barra/i`; si no hay, todo el envío) del último envío con cortesías excluidas, y abre la confirmación.
- **Caja**: la lista y el panel nombran «Barra · nombre»; la línea en cortesía muestra $ 0 con el precio de carta tachado, el chip con quién la dio y su `gift` para quitarla; «Cortesías (N) sin cobro ni INC» sobre el subtotal; en «Por ítem» la cortesía no es seleccionable. Saldo 0 con algo cobrable → **Cerrar sin cobro** (`POST /api/cashier/orders/:id/close`). El documento POS marca la línea «(cortesía)» y suma «Cortesías (N), no cobradas».
- **TV**: título BARRA o COCINA (icono `martini` / `chef-hat`); la cuenta en barra sale con el nombre del cliente truncado.
- **Carta QR**: eslogan en Kaushan, categorías en Bebas, nombres en Figtree 800, precios en Bebas; sin foto (o si la foto no carga) va el placeholder de marca; pie con «Precios de ejemplo…» (solo con `NUXT_DEMO_MODE=true`) y la leyenda de la Ley 124 de 1994.
- **Dashboard**: KPI **Cortesías de hoy** (valor a precio de carta, unidades, cuentas y motivo principal) y canal «Cuentas en barra».
