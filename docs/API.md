# API: contrato para las UIs

> Fase 1 · 2026-11-01, con los cambios de integración de la fase 4 (sesión por marco, guion de `/demo`, `isDaily`/`thumbUrl`, `kitchenSince`, `waiterName`/`pickedItems`, `unpickup`, `hourly`, `payments` y documentos por turno). Incluye el cambio de alcance «cocina cero clics» y notas estructuradas; fase 1.5 agrega `GET /api/public/brand`, `attemptsLeft` y rutas del sitio en imágenes). Los tipos de cada respuesta para la UI salen de los handlers: `shared/types/api.d.ts` (ver `docs/UI.md`). Es la fuente de verdad para los agentes de las fases 2–4. Si el código y este documento difieren, el error está en el código: avisa antes de adaptar la UI.
>
> Los ejemplos salieron de respuestas reales del servidor (IDs recortados con `…` donde no aportan).

## 0. Convenciones

- **Base**: `http://localhost:3210`. Todo es JSON (`content-type: application/json`) salvo los streams SSE.
- **Sesión**: cookie sellada `nuxt-session` (la pone `POST /api/auth/login`, dura 12 h). En el navegador basta con `credentials: 'include'` (o `$fetch`/`useFetch` de Nuxt, que la mandan solos en el mismo origen). Cada petición autenticada comprueba en la base que el usuario siga activo, con el mismo rol y la misma versión de sesión: si el admin lo desactiva o le cambia rol o PIN, la siguiente petición responde `401 session_revoked` y borra la cookie (trátalo como `unauthenticated`: al login).
- **Roles**: `admin`, `cajero`, `mesero`, `cocina`. En cada endpoint, «Rol» lista quién puede llamarlo; «staff» significa cualquier usuario autenticado.
- **Dinero**: enteros en COP, **con INC incluido** (el precio de carta ya trae el 8 %). Nunca hay decimales.
- **IDs**: UUID. Los IDs nuevos son UUIDv7. Puedes generar el `id` de una orden o de un ítem en el cliente (para la cola offline); si ya existe, el servidor lo trata como reintento.
- **Fechas**: ISO 8601 en UTC (`2026-11-01T22:33:26.053Z`). La zona del negocio es `settings.timezone` (America/Bogota).
- **Idempotencia**: los endpoints marcados aceptan la cabecera `Idempotency-Key: <texto ≤ 200>`. La misma clave con el mismo cuerpo devuelve la respuesta guardada (cabecera `Idempotent-Replayed: true` y, donde aplica, `"replayed": true`). La misma clave con otro cuerpo responde `422 idempotency_key_reused`. Si la operación falla, la clave queda libre.
- **Errores**: siempre con esta forma (el `stack` solo sale en desarrollo):

```json
{
  "statusCode": 409,
  "statusMessage": "table_occupied",
  "message": "La mesa ya tiene una orden abierta",
  "data": { "code": "table_occupied", "orderId": "01a1993e-…" }
}
```

`data.code` es estable: decide la UI por el código, no por el texto. Códigos generales: `unauthenticated` (401), `session_revoked` (401), `forbidden` (403), `validation_error` (400, con `data.issues: [{path, message}]`), `not_found` (404), `invalid_id` (400), `conflict` (409), `invalid_reference` (400), `invalid_body` (400, JSON roto: ya no se trata como cuerpo vacío), `origin_mismatch` (403). Los códigos de dominio se listan en cada endpoint.

**Errores de la base de datos** (`toHttpError`): se desenvuelve la causa de Postgres y se traduce, siempre sin SQL ni parámetros en el mensaje (en cualquier modo): `23505` → `409 duplicate` con `data.field` (`name` o `label`) y mensaje por entidad («Ya existe una categoría con ese nombre», «…un producto…», «…una estación…», «…una mesa con esa etiqueta», «…un usuario activo con ese nombre»); `23503` → `400 invalid_reference` («Referencia a un registro que no existe»); `23514` (CHECK) y `22003` (número fuera de rango) → `400 validation_error`; cualquier otro código de Postgres → `500 server_error` genérico.

**Validación**: los mensajes de `data.issues[].message` salen en español desde un traductor central (`server/utils/zodEs.ts`): «es obligatorio», «no puede estar vacío», «debe tener como máximo N caracteres», «no es un identificador válido», etc. `message` resume el primero: «Datos inválidos (name): no puede estar vacío». Los 404 concuerdan en género: «Categoría no encontrada», «Producto no encontrado».

**PATCH sin campos válidos** (cuerpo vacío o solo campos desconocidos) → `400 empty_patch` «No hay cambios para guardar» (antes 500).

**Origen (CSRF)**: los métodos `POST/PUT/PATCH/DELETE` con cabecera `Origin` (o, si falta, `Referer`) cuyo host no coincide con el `Host` de la petición (o `X-Forwarded-Host`) responden `403 origin_mismatch`. Detrás de un túnel el Host es el dominio del túnel y coincide. Sin `Origin` ni `Referer` (curl, tests) se permite.

**Nombres únicos por tenant** (migración 0006): categoría, producto y estación por nombre, mesa por etiqueta (sin distinguir mayúsculas ni espacios de borde) y usuario por nombre entre los **activos** (desactivar libera el nombre; reactivar puede chocar: `409`).

## 1. Tiempo real (SSE)

### Modelo

Cada cambio de dominio escribe una fila en `order_events` dentro de la misma transacción, con `seq` creciente **por tenant y sin huecos**, y hace `pg_notify` con solo IDs. El servidor reparte por SSE. El evento **no trae el estado completo**: trae IDs y, a veces, el estado nuevo; la UI decide si refresca con el endpoint de lectura correspondiente.

```json
{
  "seq": 22,
  "type": "order.items_added",
  "orderId": "01a1993e-…",
  "channels": ["waiter"],
  "payload": { "orderId": "01a1993e-…", "itemIds": ["01a1993f-…", "01a1993f-…"] },
  "actorId": "dd323f0d-…",
  "at": "2026-11-01T22:33:26.025Z"
}
```

### Canales

| Canal | Quién lo escucha | Para qué |
|---|---|---|
| `kitchen:<stationId>` | Pantalla de una estación (Cocina, Barra), solo lectura | Tickets de esa estación: entran al enviar y salen al recogerlos |
| `kitchen` | Pantalla que ve todas las estaciones | Todo lo de cocina |
| `waiter` | App de mesera (no `cocina`: lleva ids de orden y mesa) | Mesas, órdenes, recogidas, rechazos por agotado, recordatorios de «sin recoger» |
| `menu` | Mesera, cocina y QR público | Agotados, porciones, cambios de carta y de marca |
| `cashier` | Caja (solo `admin`, `cajero`) | Órdenes, cuenta pedida o reabierta, pagos, turno |
| `dashboard` | Dashboard (solo `admin`, `cajero`) | Ventas y tiempos en vivo |

Un evento enviado al canal `kitchen` (difusión: agotados, cierre de orden, reinicio) llega también a quien escucha `kitchen:<id>`. Suscribirse a `kitchen` recibe los eventos de todas las estaciones.

### `GET /api/stream?channels=<lista>[&after=<seq>]` · Rol: staff

`channels` va separado por comas: `?channels=waiter,menu`. `cashier` y `dashboard` exigen `admin` o `cajero` (si no, `403 channel_forbidden`).

Formato del stream:

```
event: ready
data: {"lastSeq":4,"channels":["kitchen:d45b532a-…"]}

id: 9
data: {"seq":9,"type":"order.sent",…}

event: ping
data: {"at":"2026-11-01T22:40:00.000Z"}
```

- Los eventos de dominio van **sin nombre** (`onmessage` / `addEventListener('message')`); `id` es el `seq`.
- `channels` vacío o solo comas → `400`. Pedir un canal que tu rol no puede escuchar → `403 channel_forbidden` (`cocina` no puede `waiter`).
- `ready` llega una vez, cuando terminó el replay. Trae `lastSeq`: carga el estado con los endpoints de lectura **después** de `ready` y guarda ese número.
- `ping` llega cada ~20 s. Si pasan 45 s sin nada, reconecta.
- **Reconexión sin pérdidas**: `EventSource` reenvía solo la cabecera `Last-Event-ID` y el servidor reenvía lo perdido antes de seguir en vivo. Si reconectas a mano (por ejemplo tras recargar la página), usa `?after=<último seq guardado>`. Sin `after` ni `Last-Event-ID`, el stream arranca en vivo desde el seq actual.

### `GET /api/events?after=<seq>&channels=<lista>[&limit=500]` · Rol: staff

Replay por HTTP (para la cola offline o para depurar). Con `channels` vacío responde `400` y con un canal que tu rol no puede ver, `403 channel_forbidden` (igual que el stream).

```json
{ "events": [ { "seq": 23, "type": "order.sent", … } ], "lastSeq": 31, "hasMore": false }
```

`lastSeq` es el último seq revisado (aunque no te interesara); úsalo como siguiente `after`. Si `hasMore` es `true`, pide otra página. El filtro por canal corre en SQL.

### `GET /api/public/stream/:qrToken` · Público

Igual que `/api/stream` pero fijo en el canal `menu` y con `?after=<seq>` para reanudar (tope de replay público abajo). Para el QR del cliente. Diferencias por ser público:

- Los eventos salen **proyectados**: `actorId: null`, `orderId: null`, `channels: ["menu"]` y en `payload` solo `products`, `entity` e `id`.
- El replay por `Last-Event-ID` solo cubre los últimos 200 eventos; si el cliente viene de más atrás arranca en vivo (el `ready` trae el `lastSeq` actual): recarga la carta y sigue.
- Cupo de conexiones por instancia: 20 por IP y tenant, 300 por tenant. Pasado el cupo: `429 too_many_streams` (`data.retryAfterSeconds`).

`GET /api/stream` también tiene cupo: 12 streams abiertos por usuario (`429 too_many_streams`).

### Catálogo de eventos

| type | Canales | payload |
|---|---|---|
| `order.opened` | waiter, cashier, dashboard | `{orderId, tableId, channel}` |
| `order.updated` | waiter, cashier, kitchen | `{orderId, fields}` (cambió la nota general o los comensales) |
| `order.items_added` | waiter | `{orderId, itemIds}` |
| `order.sent` | waiter, cashier, dashboard, `kitchen:<id>` de cada estación involucrada | `{orderId, tableId, batchId, itemIds, stationIds}` |
| `item.rejected_sold_out` | waiter | `{orderId, tableId, itemIds, productIds}` |
| `order.course_fired` | waiter, `kitchen:<id>` | `{orderId, course, itemIds, stationIds}` |
| `item.picked_up` | waiter, dashboard, `kitchen:<id>` | `{orderId, itemIds, stationIds, batchId?}` (`batchId` cuando se recogió el ticket completo) |
| `item.unpicked` | waiter, cashier, dashboard, `kitchen:<id>` | `{orderId, itemIds, stationIds}`: se deshizo un recogido y el plato vuelve a su ticket |
| `pickup.overdue` | waiter | `{orderId, tableId, itemIds, minutesWaiting, lateMin}`: una sola vez por ítem, al pasar `lateMin` sin recoger |
| `item.voided` | waiter, cashier, dashboard, `kitchen:<id>` si ya estaba en cocina | `{orderId, itemIds, stationIds, previousStatus}` |
| `item.comped` | waiter, cashier, dashboard | `{orderId, itemIds, reason}` (la línea pasó a cortesía; barra y cocina no cambian) |
| `item.uncomped` | waiter, cashier, dashboard | `{orderId, itemIds}` |
| `order.bill_requested` | waiter, cashier | `{orderId, tableId}`. Solo la primera vez: pedirla de nuevo no la repite |
| `order.bill_reopened` | waiter, cashier | `{orderId, tableId, trigger}` con `trigger` = `items_added` \| `sent`. Se emite cuando, con la cuenta ya pedida, se agregan o se envían platos: `billRequestedAt` vuelve a `null` y la mesa deja de estar en `pidio_cuenta`. La pre-cuenta que el cliente vio ya no vale: la mesera debe volver a pedirla y caja ve el cambio |
| `order.voided` | waiter, cashier, dashboard, `kitchen:<id>` | `{orderId, tableId, itemIds, stationIds}` |
| `table.moved` | waiter, cashier, kitchen | `{orderId, fromTableId, toTableId}` |
| `table.merged` | waiter, cashier, kitchen | `{targetTableId, tableIds, orderId, itemIds}` |
| `table.unmerged` | waiter, cashier | `{targetTableId, tableIds}` |
| `tables.updated` | waiter, cashier | `{tableId}` (admin cambió una mesa) |
| `product.availability_changed` | menu, waiter, kitchen | `{products: [{id, available, unavailableReason, soldOutUntil, portionsLeft}]}` |
| `menu.updated` | menu, waiter, kitchen | `{entity, id}`; `entity` = `product`, `category`, `modifier_group`, `modifier`, `quick_note` o `station` |
| `payment.created` | cashier, dashboard, waiter | `{orderId, chargeId, paymentIds}` |
| `order.closed` | waiter, cashier, dashboard, kitchen | `{orderId, tableId, fiscalDocumentId}` |
| `cash.session_opened` · `cash.session_closed` | cashier, dashboard | `{sessionId}` |
| `cash.movement` | cashier, dashboard | `{sessionId, type}` |
| `settings.updated` | todos | `{}`: vuelve a pedir `/api/auth/me` o la carta |
| `demo.reset` | todos | `{}`: descarta todo el estado local y recarga |

## 2. Autenticación

### Dispositivos autorizados (desde 2026-11)

Solo un aparato autorizado ve el personal y puede iniciar sesión. El aparato se autoriza **una vez** con un código de 6 dígitos de un solo uso (vence a los 10 min) y recibe la cookie **`device`** (httpOnly, `SameSite=Lax`, `Secure` en producción, 1 año) con un token aleatorio de 32 bytes; en BD solo van los sha256 del token y del código (`devices`, `device_enroll_codes`, migración 0007, RLS forzado). Un aparato no se borra: se revoca.

- **Primer arranque** (nadie autorizado): `pnpm device:code [--name "Portátil caja"] [--base http://IP:3210] [--json]` crea un código con acceso local a la BD e imprime el código y la URL `/autorizar?code=…`.
- **Después**: un admin, desde un aparato ya autorizado, en Admin › Dispositivos › «Autorizar nuevo» (QR + código).
- **Sesión ligada al aparato**: la sesión guarda `d` (devices.id) y `sid`, y `devices.session_id` es la única sesión viva del aparato (un navegador = una cookie de sesión). Cada petición autenticada comprueba, en una sola consulta junto con `users.session_version`, que el aparato no esté revocado, que llegue la cookie de dispositivo DEL TENANT de la sesión (`device_<tenantId>`; la de otro restaurante no cuenta) y que `sid` siga siendo `devices.session_id`. Revocado: `401 device_revoked`; cookie copiada a otro navegador, logout o login de otra persona en el aparato: `401 session_revoked`. En ambos casos el servidor borra la cookie de sesión. Las sesiones de antes de esta versión (sin `d`/`sid`) quedan revocadas.
- **Por qué `sid` en el aparato y no subir `users.session_version` en el logout**: subir la versión cerraría la sesión de esa persona en todos sus aparatos, revocaría los marcos de `/demo` del admin y el reinicio de demo la devuelve a 1 (reviviría copias viejas). El `sid` por aparato invalida exactamente la cookie que salió y no crece una tabla por cada login.
- `last_seen_at` se escribe como mucho cada 5 min (en `staff`, `login` y en peticiones autenticadas).
- El **reinicio de demo no toca** `devices` ni `device_enroll_codes` (y `created_by` no tiene FK, así que el `delete from users` del reinicio no choca): el presentador sigue autorizado y con sesión.
- Los **marcos de `/demo`** no necesitan cookie `device`: el token del marco lo emite un admin ya autenticado en un aparato autorizado; lo acotan su vida de 2 h y la época de demo. Desde un marco, `POST /api/auth/device` responde `403 demo_frame_session`.

### `POST /api/auth/device` · Público (frenado por IP)

Body: `{ "code": "123456", "name"?: "Tablet de la barra" (≤ 60), "tenant"?: "demo" }`. Canjea el código, crea el aparato y pone la cookie `device_<tenantId>` (un navegador puede estar autorizado en varios restaurantes; la cookie única `device` de antes se acepta y se migra al usarla). `name` reemplaza al que puso el admin al pedir el código. Si el navegador ya tenía una cookie vigente de ese tenant, ese aparato queda revocado (reautorizar no duplica). Cierra la sesión del navegador solo si era de ese tenant.

```json
{ "device": { "id": "6bc53631-…", "name": "Tablet de la barra" } }
```

Errores (`data.attemptsLeft` antes del freno): `400 enroll_code_invalid` «Ese código no existe…», `400 enroll_code_used` «Ese código ya se usó…», `400 enroll_code_expired` «Ese código venció (dura 10 minutos)…», `400 validation_error` (no son 6 dígitos), `429 too_many_attempts` (`data.retryAfterSeconds`, `data.scope: "enroll"`). Freno: 10 fallos por IP, luego 1, 2, 4… min (tope 60, caduca en 1 h).

### `GET /api/auth/staff[?tenant=demo]` · Dispositivo autorizado

Nombres y roles para el teclado de PIN, y el nombre del aparato. `?tenant=` manda; sin él, el último restaurante usado, luego el único con cookie válida, luego el de por defecto. Sin dispositivo válido EN ESE tenant (falta, inventado o revocado; la cookie de otro tenant no sirve): **`403 device_not_enrolled`** con `data.tenant` (el restaurante a autorizar) y no se revela la lista. `GET /api/auth/restaurants` lista slug y nombre de los tenants con cookie válida en este navegador.

```json
{ "device": { "name": "Tablet de la barra" }, "users": [ { "id": "08c73ffa-…", "name": "Andrea (admin)", "role": "admin" }, … ] }
```

### `POST /api/auth/login` · Dispositivo autorizado

Body: `{ "pin": "3333", "userId": uuid, "tenant"?: "demo" }`. **`userId` es obligatorio**: el PIN se compara solo contra la persona elegida en el teclado. Sin `userId`: `400 validation_error` (se valida antes que el aparato). Sin aparato: `403 device_not_enrolled`. Sin `tenant` usa `DEFAULT_TENANT_SLUG`.

```json
{ "user": { "id": "dd323f0d-…", "tenantId": "a4d1a5de-…", "name": "Camila", "role": "mesero" } }
```

Errores: `401 invalid_pin` (`data.attemptsLeft`: intentos antes del bloqueo; 0 = acaba de bloquearse), `429 too_many_attempts` (`data.retryAfterSeconds`, `data.scope`: `"user_device"` = esa persona en este aparato, el admin la puede desbloquear; `"ip"` = toda la red), `403 device_not_enrolled`, `404 tenant_not_found`. Un `userId` inexistente o inactivo responde igual que un PIN errado.

Freno (en Postgres, compartido entre instancias):
- **Por persona y aparato** (`user:<id>:dev:<deviceId>`): 5 fallos libres, luego 30 s, 1 min, 2 min, 4 min, tope 5 min; caduca a las 24 h sin fallos. Un acierto de esa persona en ese aparato lo limpia. Nadie bloquea a una mesera desde otro aparato, y un error de dedo de un compañero no la deja fuera mucho rato.
- **Por IP**: 30 fallos, luego 1, 2, 4… min (tope 60; caduca en 1 h). Sin cambios.
- Las aprobaciones de supervisor (anulaciones) siguen con la llave `user:<id>` y la escalera corta.
- La IP es la del socket; detrás de un proxy se configura `NUXT_TRUSTED_PROXY_HOPS` (1 en Render) y se toma esa posición desde el final de `X-Forwarded-For`, nunca el primer valor.

UI del login: con `scope: "user_device"` muestra «Demasiados intentos para Camila en este dispositivo. Espera 1 min o pide al admin que lo desbloquee.» y el nombre elegido va grande sobre el teclado.

### `POST /api/auth/logout` · Público → `{ "ok": true }`

Borra la cookie **y** suelta `devices.session_id` si sigue siendo esta sesión: una copia de la cookie deja de servir (`401 session_revoked`). Un logout con un `sid` viejo no cierra la sesión vigente del aparato. Desde un marco: `403 demo_frame_session`.

### Admin › Dispositivos · Rol: admin

| Método y ruta | Body | Respuesta |
|---|---|---|
| `GET /api/admin/devices` | — | `[{id, name, createdAt, lastSeenAt, revokedAt, createdBy: {id, name} \| null, current}]`. `current` = el aparato de esta sesión. Orden: vigentes primero, por último uso. `createdBy: null` = creado con `pnpm device:code`. Nunca expone el token ni el hash |
| `PATCH /api/admin/devices/:id` | `{name}` (1–60) | `{id, name}` |
| `POST /api/admin/devices/:id/revoke` | — | `{id, name, revokedAt}`. Su sesión cae en la siguiente petición (`401 device_revoked`). Idempotente. `409 cannot_revoke_current` si es el aparato que estás usando |
| `POST /api/admin/devices/enroll-codes` | `{name}` (1–60) | `{id, code: "123456", url: "/autorizar?code=123456", expiresAt}`. La UI arma el QR con `location.origin + url` |
| `GET /api/admin/devices/enroll-codes/:id` | — | `{id, status: "pending" \| "used" \| "expired", expiresAt, device: {id, name} \| null}`. Para cerrar el QR cuando el aparato se autoriza (polling cada 2 s) |
| `POST /api/admin/users/:id/unlock` | — | `{ok: true, cleared: n}`. Limpia el freno de PIN de esa persona en todos los aparatos (no toca el de IP) |

Páginas: `/login` (sin aparato: «Este dispositivo no está autorizado» + campo de código y nombre opcional), `/autorizar?code=…` (destino del QR: autoriza al cargar, quita el código de la URL y lleva al login), `/admin/dispositivos`.

### `GET /api/public/brand[?tenant=demo]` · Público

Marca del tenant para pintar el login antes de tener sesión (y para `useTenantBrand`).

```json
{ "brand": { "name": "Comal Azul", "logoUrl": "/brand/logo.svg", "colors": { "primary": "#1E4A2A", "secondary": "#1F6E8C", "accent": "#F7CA50" } } }
```

### `GET /api/auth/me` · Rol: staff

```json
{
  "user": { "id": "dd323f0d-…", "tenantId": "a4d1a5de-…", "name": "Camila", "role": "mesero" },
  "settings": {
    "brand": { "name": "Comal Azul", "logoUrl": "/brand/logo.svg", "colors": { "primary": "#1E4A2A", "secondary": "#1F6E8C", "accent": "#F7CA50" } },
    "tipsEnabled": true,
    "kitchenThresholds": { "warnMin": 8, "lateMin": 15 },
    "timezone": "America/Bogota",
    "payments": { "brebKey": "@comalazul", "brebQrUrl": null }
  }
}
```

`settings.payments`: llave Bre-B del negocio y, opcional, la imagen del QR que da el banco. Caja la muestra cuando el cliente paga por Bre-B (solo se registra el pago; no hay conexión con el banco). Se edita en admin › Ajustes.

`nuxt-auth-utils` también expone `GET /api/_auth/session` y el composable `useUserSession()` (`loggedIn`, `user`, `fetch`, `clear`).

## 3. Carta

### `GET /api/menu` · Rol: staff

Carta con disponibilidad en vivo. Excluye productos retirados (`isAvailable=false`) y categorías inactivas.

```json
{
  "tenant": { "id": "a4d1a5de-…", "name": "Restaurante Demo", "brand": { … }, "tipsEnabled": true, "timezone": "America/Bogota" },
  "stations": [ { "id": "d45b532a-…", "name": "Cocina" }, { "id": "d3523707-…", "name": "Barra" } ],
  "categories": [
    {
      "id": "95dfa85b-…", "name": "Cócteles de la casa", "sort": 1,
      "products": [
        {
          "id": "ac0d3038-…", "categoryId": "95dfa85b-…", "name": "Margarita",
          "description": "Orden de 3. Res en adobo de chiles secos, queso fundido y consomé para sumergir.",
          "allergens": [], "price": 23000, "imageUrl": "/fotos/comal/margarita.webp",
          "thumbUrl": "/fotos/comal/thumb/margarita.webp", "isDaily": false, "sort": 3,
          "available": true, "unavailableReason": null, "portionsLeft": null,
          "modifierGroups": [
            { "id": "46a5583d-…", "name": "Tortilla", "minSelect": 1, "maxSelect": 1,
              "modifiers": [ { "id": "dfaf333d-…", "name": "Maíz", "priceDelta": 0 }, { "id": "33fe8171-…", "name": "Harina", "priceDelta": 0 } ] },
            { "id": "b5fbb0c4-…", "name": "Escarchado", "minSelect": 1, "maxSelect": 1, "modifiers": [ … ] }
          ],
          "quickNotes": [
            { "id": "…", "text": "Sin cebolla", "scope": "global" },
            { "id": "…", "text": "Bien dorados", "scope": "category" },
            { "id": "…", "text": "Consomé extra", "scope": "product" }
          ],
          "taxCode": "INC8", "stationId": "d45b532a-…", "sku": "TAC-BIR", "soldOutUntil": null
        }
      ]
    }
  ],
  "generatedAt": "2026-11-01T22:33:25.917Z"
}
```

- `available=false` → `unavailableReason`: `sold_out` (agotado manual, vence en `soldOutUntil`, medianoche local) o `portions_exhausted` (`portionsLeft = 0`).
- `portionsLeft` no nulo = plato con porciones contadas: muestra «quedan N».
- `isDaily`: plato del día. Va como etiqueta («Del día»), nunca en el nombre. Se edita en admin (`isDaily` en el producto). La semilla marca cochinita pibil, pozole rojo y tres leches.
- `thumbUrl`: miniatura de 416 px (webp, `pnpm thumbs` la genera desde `public/menu/`) para listas y filas; `imageUrl` (grande) solo en el detalle. Si la foto es una URL externa, `thumbUrl` = `imageUrl`. También viene en la carta pública.
- `quickNotes` (solo en la carta de staff): notas rápidas que aplican al producto, en orden global → categoría → producto. Se mandan por id en `quickNoteIds` al pedir. No cambian el precio (para eso están los modificadores).
- Grupo con `minSelect ≥ 1` es **obligatorio** (ej. «Escarchado» de la margarita o «Cerveza del cubetazo»). La UI debe exigirlo: el servidor responde `400 modifier_group_selection` si no se cumple.

### `GET /api/public/menu/:qrToken` · Público

Igual que la carta de staff pero sin `stations`, `quickNotes`, `taxCode`, `stationId`, `sku`, `soldOutUntil` ni `tenant.id`. Añade:

```json
{
  "table": { "label": "1" },
  "tenant": { "name": "Comal Azul", "brand": { … }, "tipsEnabled": true },
  "categories": [ … ],
  "legal": {
    "tips": "La propina es voluntaria y se entrega a quienes te atienden. Puedes aceptarla, modificarla o rechazarla. Para quejas: Superintendencia de Industria y Comercio.",
    "prices": "Precios en pesos colombianos con impuesto al consumo (INC 8 %) incluido.",
    "alcohol": "Prohíbese el expendio de bebidas embriagantes a menores de edad. El exceso de alcohol es perjudicial para la salud.",
    "samplePrices": "Precios de ejemplo para esta demostración: la carta real la confirma el local."
  },
  "generatedAt": "…"
}
```

`legal.alcohol` es la leyenda de la Ley 124 de 1994 (la carta la pinta en el pie). `legal.samplePrices` solo viene con `NUXT_DEMO_MODE=true` (en otro caso, `null`): en la demo de venta los precios no son del local. `404 not_found` si el token no existe. Los agotados **se muestran marcados**, no se ocultan.

## 4. Mesas

### `GET /api/tables` · Rol: mesero, admin, cajero (la cocina no: trae totales y comensales)

```json
{
  "floors": [ { "id": "ed2fd4c1-…", "name": "Salón", "sort": 1 } ],
  "tables": [
    {
      "id": "3ea2edf6-…", "floorId": "ed2fd4c1-…", "label": "5", "seats": 6, "shape": "rect",
      "posX": 76, "posY": 37, "parentTableId": null, "qrToken": "IYcVSGRFmOQWUt-iV4UEuW",
      "state": "ocupada",
      "order": {
        "id": "01a1993e-…", "number": 1242, "guests": null, "openedAt": "2026-11-01T22:33:02.570Z",
        "openedBy": { "id": "dd323f0d-…", "name": "Camila" },
        "billRequestedAt": null, "lastSentAt": "2026-11-01T22:58:40.120Z",
        "total": 0, "balance": 0, "note": "Llegan para el partido",
        "kitchenSince": "2026-11-01T22:40:11.300Z",
        "counts": { "draft": 0, "inKitchen": 2, "pickedUp": 2, "inKitchenQty": 3, "pickedUpQty": 2, "overdue": 1 }
      }
    }
  ],
  "tabs": [
    { "tabName": "Juan en la barra", "state": "en_cocina", "order": { …misma forma que tables[].order… } }
  ]
}
```

- `state` (derivado, de mayor a menor prioridad): `pidio_cuenta` > `en_cocina` (hay ítems enviados sin recoger) > `ocupada` > `libre`. Con cocina cero clics ya no existe «listo para servir»: la mesera ve en el pase lo que está listo.
- `order.kitchenSince`: hora de envío (o disparo) de lo más viejo que sigue en cocina sin recoger; `null` si no hay nada. La mesera muestra «En cocina · 12 min».
- `counts.inKitchen`: enviados sin recoger. `counts.overdue`: de esos, los que pasaron `kitchenThresholds.lateMin` (para resaltar la mesa).
- `posX`, `posY`: posición en % del plano (0–100). `shape`: `round`, `square` o `rect`.
- Mesa unida: `parentTableId` apunta a la principal; su `state` y `order` son los de la principal.
- `order.openedBy`: quién abrió la cuenta (`name` puede ser `null` si el usuario ya no existe). `order.lastSentAt`: el envío a barra/cocina (o disparo de curso) más reciente de lo vivo, o `null` si aún no envían nada. Salen de la misma consulta: el panel En vivo del dashboard («Otra ronda», carga por mesera) ya no lee cada orden.
- `tabs`: **cuentas en barra** abiertas (canal `barra`, a nombre y sin mesa), de la más antigua a la más nueva, con el mismo `order` y su `state`. La mesera las ve en la sección «Barra» del mapa.

### `POST /api/tables/:id/open` · Rol: mesero, admin, cajero

Body: `{ "guests"?: 1-30, "orderId"?: uuid }`. Devuelve una **OrderView** (§5). Errores: `409 table_occupied` (`data.orderId`), `409 table_merged` (`data.parentTableId`), `404`. Evento `order.opened`.

### `POST /api/tables/:id/move` · Rol: mesero, admin, cajero

Body: `{ "toTableId": uuid }`. Mueve la orden abierta a una mesa libre. Devuelve OrderView. Errores: `409 table_free`, `table_occupied`, `table_merged`, `400 same_table`. Evento `table.moved`.

### `POST /api/tables/:id/merge` · Rol: mesero, admin, cajero

Body: `{ "tableIds": [uuid, …] }` (las que se unen a `:id`). Los ítems de sus órdenes pasan a la orden de la principal y esas órdenes quedan `void` con motivo «unida a la mesa X». Devuelve el mismo cuerpo que `GET /api/tables`. Errores: `409 table_merged`, `table_is_parent`, `order_has_payments`, `400 no_tables`. Evento `table.merged`.

### `POST /api/tables/:id/unmerge` · Rol: mesero, admin, cajero

Separa las mesas unidas a `:id`. Devuelve el cuerpo de `GET /api/tables`. Evento `table.unmerged`. Al cerrar o anular la orden, las mesas se separan solas.

## 5. Órdenes

### OrderView (forma común)

```json
{
  "id": "01a1993e-…", "number": 1242, "channel": "mesa", "status": "open",
  "tableId": "3ea2edf6-…", "tableLabel": "5", "tabName": null, "guests": 2, "note": "cliente con afán", "version": 4,
  "openedBy": "dd323f0d-…", "openedAt": "2026-11-01T22:33:02.570Z",
  "billRequestedAt": null, "closedAt": null, "voidReason": null,
  "kitchenState": "en_cocina",
  "paymentState": "pendiente",
  "totals": { "subtotal": 65741, "tax": 5259, "total": 71000, "paid": 0, "tips": 0, "balance": 71000, "draftTotal": 0,
              "comps": { "count": 1, "value": 21000 } },
  "items": [
    {
      "id": "01a1993f-…", "productId": "e804f19f-…", "name": "Budweiser", "unitPrice": 7000, "qty": 2,
      "modifiers": [
        { "id": "dfaf333d-…", "groupId": "46a5583d-…", "group": "Cerveza", "name": "Michelada", "priceDelta": 3000 }
      ],
      "lineTotal": 20000, "taxCode": "INC8", "taxRateBps": 800, "taxAmount": 1481,
      "notes": "una sin sal",
      "quickNotes": ["Bien fría"],
      "allergy": { "note": "alérgica al maní" },
      "course": 1, "seat": 1, "held": false, "status": "sent",
      "stationId": "d45b532a-…", "sendBatchId": "01a1993f-…", "paidAmount": 0, "comp": null,
      "sentAt": "2026-11-01T22:33:26.053Z", "firedAt": null, "pickedUpAt": null, "voidReason": null
    }
  ],
  "payments": [
    { "id": "647f869d-…", "chargeId": "01a1993f-…", "splitKind": "equal:2", "method": "efectivo", "amount": 35500,
      "tipAmount": 0, "receivedAmount": 50000, "changeAmount": 14500, "reference": null, "createdAt": "…" }
  ]
}
```

- `status` (de la orden): `open`, `closed` (pagada) o `void`. `note`: nota general de la orden (se edita con `PATCH /api/orders/:id`).
- `items[].status` (**cocina cero clics**): `draft` (sin enviar) → `sent` (la mesera envió; aparece en cocina) → `picked_up` (la mesera lo recogió en el pase; sale de la pantalla de cocina). Fuera del flujo: `void` (anulado con motivo) y `rejected_sold_out` (agotado al enviar). No hay `preparing`, `ready` ni `served`.
- `kitchenState` (derivado): `sin_items`, `borrador` (solo borradores), `con_borrador` (borradores y recogidos), `en_cocina` (algo enviado sin recoger), `recogido` (todo lo enviado ya se recogió).
- `paymentState`: `sin_cargos`, `pendiente`, `parcial`, `pagada`.
- `totals.total` solo suma ítems enviados (`sent` y `picked_up`). `draftTotal` es lo que suman los borradores. `subtotal` = total sin INC.
- Notas del ítem, en tres campos separados: `quickNotes` (textos de las notas rápidas elegidas), `notes` (texto libre) y `allergy` (`null` o `{ note }`; `note` puede ser `null` si solo se marcó la alerta). Cocina pinta `allergy` en rojo.
- `course`: 1 entrada, 2 fuerte, 3 postre (libre hasta 5). `held=true`: curso retenido, cocina no lo ve como activo hasta `fire`.
- `seat`: puesto o comensal (1–30) o `null` (compartido).
- `paidAmount`: lo asignado a ese ítem por cobros divididos por ítem o por puesto.
- `comp` (**cortesía**, desde 0008): `null` o `{ "reason": "promo" | "partido" | "casa" | "otro", "note", "value", "byId", "byName", "at" }`. Una línea en cortesía se prepara como cualquier otra (va a barra o cocina, se recoge) pero `lineTotal` y `taxAmount` valen 0: no suma al total, al INC, a las partes iguales ni a los puestos. `unitPrice` y los modificadores siguen con el precio de carta; `value` es lo que habría costado la línea. `totals.comps` = unidades y valor de carta de las cortesías cobrables (`sent`, `picked_up`).
- `tabName`: nombre de la cuenta en barra (`channel: "barra"`); `null` en los demás canales.

**Las órdenes no tienen dueña (decisión de diseño).** Cualquier mesera, cajero o admin puede ver y operar cualquier orden abierta (agregar, enviar, fire, anular ítem, recoger, pedir la cuenta): en un restaurante pequeño las meseras se cubren entre sí. La responsabilidad se conserva por rastro, no por bloqueo: `openedBy` en la orden y `actor_id` en cada fila de `order_events` (quién ejecutó cada acción, no quién abrió la orden; lo verifica `tests/cuenta-caja-validaciones.spec.ts`). El rol `cocina` no lee órdenes, cuentas ni mesas: solo `/api/kitchen/*`, `/api/menu` y los canales `kitchen:*` y `menu`.

### `GET /api/orders` · Rol: mesero, admin, cajero

Órdenes abiertas (mesa, barra y para llevar), en orden de apertura:

```json
[ { "id": "…", "number": 1243, "channel": "barra", "tableId": null, "tableLabel": null, "tabName": "Mafe", "openedAt": "…",
    "billRequestedAt": null, "kitchenState": "en_cocina", "paymentState": "pendiente", "totals": { … } } ]
```

### `POST /api/orders` · Rol: mesero, admin, cajero

Body: `{ "id"?: uuid, "channel": "mesa" | "llevar" | "barra", "tableId"?: uuid, "guests"?: int, "note"?: string, "tabName"?: string }` (`note` = nota general de la orden, ≤ 200; una nota de solo espacios se guarda como `null`, igual que `notes` y `allergyNote` de los ítems). `mesa` exige `tableId`; `llevar` y `barra` no lo admiten. **Cuenta en barra**: `barra` exige `tabName` (1–40, «Juan en la barra»): es como «para llevar» pero se consume en el local; los demás canales no lo admiten. No puede haber dos cuentas abiertas con el mismo nombre (sin importar mayúsculas ni espacios; índice único en BD). Si `id` ya existe, devuelve esa orden (reintento seguro). Devuelve OrderView. Errores: `400 table_required`, `table_not_allowed`, `tab_name_required`, `tab_name_not_allowed`, `409 table_occupied`, `table_merged`, `tab_name_taken` (`data.orderId`).

### `GET /api/orders/:id` · Rol: mesero, admin, cajero → OrderView

### `PATCH /api/orders/:id` · Rol: mesero, admin, cajero

Body: `{ "note"?: string | null, "guests"?: int | null }`. Cambia la nota general («cliente con afán») o los comensales. Devuelve OrderView. Evento `order.updated` (cocina lo recibe para refrescar la nota del ticket).

### `POST /api/orders/:id/items` · Rol: mesero, admin, cajero · Idempotente

Agrega ítems en **borrador** (no van a cocina todavía).

```json
{
  "items": [
    { "productId": "e804f19f-…", "qty": 2, "seat": 1, "course": 1,
      "modifierIds": ["dfaf333d-…", "a36725a1-…"],
      "quickNoteIds": ["…id de «Sin cebolla»…", "…id de «Piña extra»…"],
      "notes": "una con salsa verde",
      "allergyNote": "alérgica al maní" },
    { "id": "01a19…(opcional, generado en el cliente)", "productId": "…", "qty": 1, "seat": 2, "course": 2, "hold": true }
  ]
}
```

Campos de ítem: `comp`? (`{ "reason": "promo" | "partido" | "casa" | "otro", "note"?: string }`: nace como cortesía; «otro» exige `note` de 3+ caracteres → `400 comp_note_required`), `id`? (uuid), `productId`, `qty` (1–50, por defecto 1), `modifierIds` (por defecto `[]`), `quickNoteIds` (≤ 10, deben aplicar al producto; por defecto `[]`), `notes`? (texto libre ≤ 200), `allergyNote`? (≤ 200), `hasAllergy`? (por defecto `true` si hay `allergyNote`; puedes mandarlo `true` sin texto), `course` (1–5, por defecto 1), `seat`? (1–30 o null), `hold`? (retiene el ítem hasta `fire`).

Respuesta: `{ "itemIds": [...nuevos], "skipped": [...ids que ya existían], "order": OrderView }`.

No rechaza agotados (eso pasa al enviar). Errores: `400 invalid_product`, `invalid_qty`, `invalid_quick_note` (`data.quickNoteId`), `invalid_modifier` (`data.modifierIds`), `modifier_group_selection` (`data.groupId, min, max, selected`), `negative_price` (descuentos de modificadores que dejan el precio unitario en negativo; ya no es 500), `409 order_not_open`, `item_id_taken`, `order_too_large` (más de 300 unidades vivas por orden: `data.units, max`; 50 por línea sigue igual). Evento `order.items_added`. La respuesta trae `billReopened` (ver `request-bill`).

### `POST /api/orders/:id/send` · Rol: mesero, admin, cajero · Idempotente (úsala siempre)

Envía a cocina los borradores. Body (todo opcional):

```json
{ "items": [ …mismo formato que /items… ], "itemIds": ["…"], "holdCourses": [2] }
```

- `items`: agrega y envía en una sola operación (ideal para la cola offline: un comando, una clave).
- `itemIds`: envía solo esos borradores (por defecto, todos). Un id que no pertenece a la orden → `400 unknown_items` (`data.itemIds`); uno que ya se envió se tolera (reintento de la cola offline). Si llegan `items`, se envían solo los recién agregados más los `itemIds` explícitos: los borradores de otro dispositivo no salen con la cola offline.
- `holdCourses`: los ítems de esos cursos salen retenidos (`held=true`).

Al enviar, cada ítem se valida contra la disponibilidad **en ese momento**: si el producto está agotado o no alcanzan las porciones, queda `rejected_sold_out`. Las porciones se descuentan aquí (no al pagar), con bloqueo de fila: nunca hay sobreventa.

```json
{
  "orderId": "01a1993e-…",
  "batchId": "01a1993f-…",
  "sent": ["01a1993f-…", "01a1993f-…"],
  "rejected": [ { "itemId": "…", "productId": "…", "reason": "portions_exhausted", "portionsLeft": 0 } ],
  "billReopened": false,
  "order": { …OrderView },
  "replayed": false
}
```

`reason`: `sold_out`, `portions_exhausted` (no quedan), `portions_insufficient` (quedan, pero menos de las pedidas: `portionsLeft` dice cuántas, para que la mesera baje la cantidad) o `retired`. `billReopened: true` avisa que la cuenta ya pedida se reabrió (ver `order.bill_reopened`). Sin borradores responde `200` con `sent: []` y `batchId: null`. Eventos: `order.sent`; `item.rejected_sold_out` si hubo rechazos; `product.availability_changed` si cambió algún contador.

### `POST /api/orders/:id/fire` · Rol: mesero, admin, cajero

Body: `{ "course": 2 }`. Libera los ítems retenidos de ese curso. Respuesta: `{ orderId, course, itemIds, order: OrderView }`. Evento `order.course_fired`. El reloj del ticket en cocina arranca al disparar.

### `POST /api/orders/:id/items/:itemId/void` · Rol: mesero, admin, cajero

Body: `{ "reason": "cliente cambió de opinión", "approval"?: { "userId": uuid, "pin": "2222" } }` (motivo 3–200). Anula sin borrar. Si el ítem estaba `sent` (aún sin recoger) devuelve la porción al contador. Devuelve OrderView. Evento `item.voided` (`payload.approvedBy`: quién aprobó, o `null`).

- **Lo ya servido (`picked_up`)**: admin y cajero lo anulan directo; la mesera necesita `approval` con el PIN de un admin o cajero. Sin aprobación: `403 void_requires_approval` (`data.approverRoles`). Flujo sugerido: intentar sin `approval`; ante ese código, pedir en la misma hoja «PIN de caja o admin» (elegir la persona de `GET /api/auth/staff` con rol admin/cajero) y reintentar. PIN errado: `403 approval_invalid` (`data.attemptsLeft`; **403, no 401**: no saca a la mesera de su sesión); el PIN del aprobador pasa por el mismo freno del login (`429 too_many_attempts`).
- Con abonos, el total no puede quedar por debajo de lo pagado: `409 void_below_paid` (`data.paid`, `data.totalAfter`).
- Otros errores: `409 item_already_void`, `item_paid`.

### `POST /api/orders/:id/items/:itemId/comp` · Rol: mesero, admin, cajero

Marca la línea como **cortesía** (promo del día, partido, cortesía de la casa u otro). Body: `{ "reason": "promo" | "partido" | "casa" | "otro", "note"?: string ≤ 120 }`. La línea no sale de barra ni de cocina: se sigue preparando. Queda en $0 sin INC, con `comp.value` = su precio de carta y quién la dio (`byId`, `byName`) y cuándo. Vale para `draft`, `sent` y `picked_up`. Devuelve OrderView. Evento `item.comped` (canales waiter, cashier, dashboard).

Errores: `400 comp_note_required` («otro» sin nota), `409 item_already_comp`, `item_not_compable` (anulada o agotada), `item_paid` (ya tiene pagos por ítem o puesto), `comp_below_paid` (con abonos, el total quedaría por debajo de lo pagado: `data.paid, totalAfter`), `order_not_open`.

### `DELETE /api/orders/:id/items/:itemId/comp` · Rol: mesero, admin, cajero

Quita la cortesía: la línea vuelve a su precio de carta (precio y modificadores del snapshot). Respuesta: `{ "billReopened": bool, "order": OrderView }`; si la cuenta ya estaba pedida se reabre (`order.bill_reopened` con `trigger: "uncomp"`), porque sube lo que se cobra. Errores: `409 item_not_comp`, `item_not_compable`. Evento `item.uncomped`.

En BD la cortesía va completa o no va (`order_items_comp_consistent`): motivo de la lista, `comp_by`, `comp_at`, `comp_value ≥ 0` y la línea en 0.

### `POST /api/orders/:id/pickup` · Rol: mesero, admin, cajero

La mesera marca **recogidos** en el pase ítems sueltos. Body: `{ "itemIds"?: [uuid] }` (sin la clave: todo lo enviado y no retenido de la orden; una lista vacía es `400`, no significa «todo»). Guarda `pickedUpAt`. Respuesta: `{ "orderId", "itemIds": [...recogidos], "order": OrderView }`. Errores: `409 invalid_transition` (`data.itemId, from`: el ítem no está `sent`), `409 item_held` (curso retenido: dispáralo primero), `404`. Evento `item.picked_up`. Para recoger el ticket completo de un toque usa `POST /api/kitchen/tickets/:batchId/pickup` (§6).

### `POST /api/orders/:id/unpickup` · Rol: mesero, admin, cajero

Deshace un recogido equivocado (el «Deshacer» del toast de la mesera): `picked_up → sent`, borra `pickedUpAt` y el plato vuelve a su ticket con su hora de envío original. Body: `{ "itemIds": [uuid] }` (1–100, obligatorio). Respuesta: `{ "orderId", "itemIds": [...restaurados], "order": OrderView }`. Errores: `404` si algún ítem no es de la orden, `409 invalid_transition` (`data.itemId, from`) si alguno no está recogido, `409 order_not_open`. Evento `item.unpicked`.

### `POST /api/orders/:id/request-bill` · Rol: mesero, admin, cajero

Sin body. La mesa pasa a `pidio_cuenta`. Devuelve OrderView. Evento `order.bill_requested`.

- Sin ningún plato enviado → `409 nothing_to_bill`.
- **Idempotente**: pedirla otra vez devuelve la orden tal cual, conserva la hora original de `billRequestedAt` (mide la espera del cliente) y no repite el evento.
- **Se reabre sola**: si después se agregan platos (`/items`) o se envían (`/send`), `billRequestedAt` vuelve a `null`, se emite `order.bill_reopened` y las respuestas de `/items` y `/send` traen `billReopened: true`. Pendiente de UI: mostrar «La cuenta cambió: vuelve a pedirla».

### `POST /api/orders/:id/void` · Rol: admin, cajero

Body: `{ "reason": "…" }`. Anula la orden entera (solo si no tiene pagos) y devuelve al contador las porciones de lo enviado sin recoger (emite `product.availability_changed`). Devuelve OrderView. Error `409 order_has_payments`. Evento `order.voided`.

### `GET /api/orders/:id/bill` · Rol: mesero, admin, cajero

Pre-cuenta (Ley 1935, art. 4: detalle antes de pagar).

```json
{
  "order": { …OrderView },
  "taxes": [ { "taxCode": "INC8", "rateBps": 800, "base": 65741, "amount": 5259 } ],
  "seats": [ { "seat": 1, "total": 42000, "unpaid": 42000 }, { "seat": 2, "total": 29000, "unpaid": 29000 } ],
  "tips": {
    "enabled": true, "suggestedRateBps": 1000, "suggestedAmount": 6574, "maxTotal": 6574, "alreadyTipped": 0,
    "legend": "La propina es voluntaria. Puedes aceptarla, modificarla o rechazarla. Si tienes inconvenientes, comunícate con la Superintendencia de Industria y Comercio."
  }
}
```

Con propina desactivada: `"tips": { "enabled": false }`. `seats` incluye `seat: null` para lo compartido. La propina sugerida es el 10 % de la base **sin INC**; la UI la ofrece como opción neutral («10 % / otro valor / no»), **nunca preseleccionada**.

### `GET /api/orders/:id/fiscal` · Rol: admin, cajero → documento fiscal de la orden (forma de §8). `404` si aún no está pagada.

## 6. Cocina (cero clics) y pase

**La pantalla de cocina es solo lectura.** El rol `cocina` no puede escribir nada (cualquier `POST`/`PUT`/`PATCH` responde `403`). Un ticket entra al enviarlo la mesera y sale cuando ella lo recoge en el pase. Los agotados los marcan mesera, caja o admin (§6.1).

### `GET /api/kitchen/stations` · Rol: staff → `[ { "id": "…", "name": "Cocina", "sort": 1 }, … ]`

### `GET /api/kitchen/tickets[?stationId=uuid]` · Rol: staff

Tickets vivos (un ticket = ítems de una orden enviados juntos a una estación y aún sin recoger), del más viejo al más nuevo.

```json
{
  "thresholds": { "warnMin": 10, "lateMin": 18 },
  "serverTime": "2026-11-01T23:10:00.100Z",
  "tickets": [
    {
      "batchId": "01a19949-…", "stationId": "d45b532a-…", "orderId": "01a19949-…", "orderNumber": 1253,
      "channel": "mesa", "tableLabel": "3", "waiterName": "Camila", "orderNote": "cliente con afán",
      "sentAt": "2026-11-01T23:09:40.053Z", "startedAt": "2026-11-01T23:09:40.053Z",
      "ageSeconds": 20, "urgency": "ok", "allHeld": false, "hasAllergy": true,
      "items": [
        { "id": "01a19949-…", "name": "Tacos al pastor", "qty": 1,
          "modifiers": [ { "group": "Tortilla", "name": "Maíz" }, { "group": "Nivel de picante", "name": "Medio" } ],
          "quickNotes": ["Sin cebolla", "Piña extra"],
          "notes": "una con salsa verde",
          "allergy": { "note": "alérgica al maní" },
          "seat": 1, "course": 1, "held": false },
        { "id": "01a19949-…", "name": "Margarita", "qty": 1,
          "modifiers": [ { "group": "Tortilla", "name": "Maíz" }, { "group": "Término de la birria", "name": "Dorada" }, { "group": "Nivel de picante", "name": "Suave" } ],
          "quickNotes": [], "notes": null, "allergy": null, "seat": 2, "course": 1, "held": false }
      ],
      "pickedItems": [ { "name": "Guacamole con totopos", "qty": 1 } ]
    }
  ]
}
```

- `urgency`: `ok`, `warn` (≥ `warnMin`) o `late` (≥ `lateMin`), medido desde `startedAt` (envío, o disparo si era un curso retenido). Si todo el ticket está retenido (`allHeld: true`), `urgency` es siempre `ok`: aún no hay nada que preparar. Para el reloj en vivo usa `serverTime` como referencia y no el reloj del TV.
- `allergy` viene **separada** de las notas para pintarla en rojo; `hasAllergy` marca el ticket completo.
- `waiterName`: quien abrió la orden. `pickedItems`: lo de este mismo envío y estación que ya se recogió (para el «2 de 5» y «ya salieron» del ticket parcial), sin pedir cada orden.
- `orderNote` es la nota general de la orden. `held: true` = curso retenido (muéstralo atenuado). `allHeld`: todo el ticket está retenido.
- Refresca ante `order.sent`, `order.course_fired`, `item.picked_up`, `item.voided`, `order.updated`, `order.voided`, `order.closed`, `table.*`.

### `GET /api/kitchen/all-day[?stationId=uuid]` · Rol: staff

```json
{
  "items": [
    { "productId": "…", "name": "Tacos al pastor", "stationId": "…", "qty": 6, "heldQty": 0,
      "variants": [ { "modifiers": ["Maíz", "Medio"], "qty": 4 }, { "modifiers": ["Harina", "Medio"], "qty": 2 } ] }
  ]
}
```

Cuenta los ítems enviados sin recoger de órdenes abiertas.

### `POST /api/kitchen/tickets/:batchId/pickup` · Rol: mesero, cajero, admin

La mesera recoge el ticket completo de un toque. Body: `{ "stationId"?: uuid }` (recomendado: solo los ítems de esa estación). Marca `picked_up` lo enviado y no retenido del ticket (lo retenido se queda en cocina). Respuesta: `{ "batchId": "…", "orderId": "…", "itemIds": [...] }`. Error `409 nothing_to_pickup`. Evento `item.picked_up` con `batchId`.

### `GET /api/pickups/pending` · Rol: mesero, cajero, admin

Recordatorio: ítems enviados (no retenidos) que llevan más de `kitchenThresholds.lateMin` sin recoger, por orden y del más antiguo al más nuevo.

```json
{
  "lateMin": 18,
  "orders": [
    { "orderId": "…", "orderNumber": 1250, "tableId": "…", "tableLabel": "4", "channel": "mesa", "minutesWaiting": 25,
      "items": [ { "id": "…", "name": "Sopa de tortilla", "qty": 1, "stationId": "…", "batchId": "…", "sentAt": "…" } ] }
  ]
}
```

Además, el servidor revisa cada minuto y emite `pickup.overdue` (canal `waiter`) **una sola vez por ítem** al pasar el umbral: «mesa 4 lleva 25 min sin recoger».

### 6.1 Agotados y porciones · Rol: mesero, cajero, admin

Los tres devuelven `{ "id", "available", "unavailableReason", "soldOutUntil", "portionsLeft" }` y emiten `product.availability_changed`. Las porciones contadas se agotan solas al llegar a 0 al enviar.

- `POST /api/products/:id/sold-out`: agotado hasta la medianoche local; se reinicia solo al día siguiente.
- `POST /api/products/:id/restock` con body `{ "portions"?: int ≥ 0 | null }`: quita el agotado. Con `portions` fija el contador (`null` lo quita); sin él, un contador en 0 se quita.
- `PUT /api/products/:id/portions` con body `{ "portions": int ≥ 0 | null }`: fija el contador («quedan N»). En 0 el plato queda agotado.

## 7. Caja

### Turno

Todos con Rol: cajero, admin. Los cuatro devuelven un **SessionSummary**:

```json
{
  "id": "80ae6d94-…", "openedBy": "a0f47774-…", "openedAt": "2026-11-01T16:00:00.000Z",
  "closedBy": null, "closedAt": null,
  "openingFloat": 200000, "cashSales": 314000, "cashTips": 31900, "cashIn": 0, "cashOut": 0,
  "expectedCash": 545900, "countedCash": null, "difference": null, "notes": null,
  "byMethod": {
    "efectivo": { "count": 5, "amount": 314000, "tips": 31900 },
    "datafono": { "count": 13, "amount": 909500, "tips": 18500 },
    "nequi": { "count": 3, "amount": 198500, "tips": 3000 },
    "daviplata": { "count": 1, "amount": 80000, "tips": 0 },
    "breb": { "count": 4, "amount": 365000, "tips": 6900 },
    "transferencia": { "count": 0, "amount": 0, "tips": 0 }
  },
  "totalSales": 1867000, "totalTips": 60300, "paymentsCount": 26,
  "movements": [ { "id": "…", "type": "in", "amount": 20000, "reason": "sencillo", "actorId": "…", "createdAt": "…" } ]
}
```

**Arqueo**: `expectedCash = openingFloat + cashSales + cashTips + cashIn − cashOut` (las propinas en efectivo están en el cajón). `difference = countedCash − expectedCash` (negativo = faltante).

- `GET /api/cashier/session` → `{ "session": SessionSummary | null }`. La semilla deja abierto el turno de hoy.
- `POST /api/cashier/session/open` con body `{ "openingFloat": int ≥ 0 }`. Error `409 session_already_open`. Evento `cash.session_opened`.
- `POST /api/cashier/session/movements` con body `{ "type": "in" | "out", "amount": int > 0, "reason": "…" }`. Errores `409 no_open_session` y `409 cash_out_exceeds_expected` (una salida mayor que el efectivo esperado del turno; `data.expectedCash, amount`). Evento `cash.movement`.
- `POST /api/cashier/session/close` con body `{ "countedCash": int ≥ 0, "notes"?: string }`. Si `countedCash` difiere del esperado, `notes` (≥ 3 caracteres) es obligatoria: `400 difference_note_required` (`data.difference`). Evento `cash.session_closed`.
- `GET /api/cashier/sessions[?limit=10]` → `SessionSummary[]` (más reciente primero; la semilla trae un turno cerrado por día).

### `GET /api/cashier/orders` · Rol: cajero, admin

Igual que `GET /api/orders`.

### `POST /api/cashier/orders/:id/close` · Rol: cajero, admin

Cierra **sin cobro** una cuenta con saldo 0: todo quedó en cortesía, o los abonos ya cubren lo que queda después de una cortesía (`/charges` responde `409 nothing_to_charge` en ese caso). Exige turno abierto. Emite el documento POS como un cobro: `{ "closed": true, "fiscalDocument": { "id", "number", "cude" } }`. Errores: `409 balance_pending` (`data.balance`), `nothing_to_bill` (nada enviado: anúlala), `order_has_drafts`, `no_open_session`, los fiscales de `/charges`. Evento `order.closed`.

### `POST /api/cashier/orders/:id/charges` · Rol: cajero, admin · Idempotente (úsala siempre)

Cobra una parte de la cuenta con uno o varios medios de pago. Exige turno abierto y que la orden no tenga borradores.

```json
{
  "split": { "kind": "seat", "seat": 2 },
  "tenders": [
    { "method": "nequi", "amount": 21000, "reference": "NQ123", "tip": 3000 },
    { "method": "datafono", "amount": 21000, "reference": "VOUCHER9" }
  ]
}
```

`split` (por defecto `{ "kind": "full" }`):

| kind | Monto a cobrar (`due`) | Regla |
|---|---|---|
| `full` | hasta el saldo | La suma de `tenders` puede ser menor (abono) pero no mayor |
| `seat` (`seat`: int o `null` = compartido) | lo pendiente de los ítems de ese puesto | Suma exacta. Queda en `payment_allocations` |
| `items` (`itemIds`) | lo pendiente de esos ítems | Suma exacta. Un ítem ya pagado da `400 invalid_items` |
| `equal` (`parts`: 2–20) | `ceil(saldo / partes restantes)`; la última parte paga el saldo | Suma exacta |

`tenders[]`: `method` (`efectivo`, `datafono`, `nequi`, `daviplata`, `breb`, `transferencia`), `amount` (entero > 0, sin propina), `tip`? (entero ≥ 0), `received`? (solo efectivo: lo que entregó el cliente; por defecto, exacto), `reference` (voucher, número de transacción: **obligatoria, mínimo 4 caracteres, en todo medio que no sea efectivo**; si falta → `400 reference_required`, `data.method`). Cambio en efectivo = `received − amount − tip`.

Propina: solo si `settings.tipsEnabled` (si no, `400 tips_disabled`). La suma de propinas de la orden no puede superar el 10 % de la base sin INC (`400 tip_over_cap`, `data.max`). No hace parte de la base del INC.

```json
{
  "chargeId": "01a1993f-…", "due": 35500, "change": 0,
  "payments": [ { "id": "d08c238d-…", "method": "nequi", "amount": 35500, "tipAmount": 4000, "receivedAmount": null, "changeAmount": 0, "reference": "NQ-778" } ],
  "closed": true,
  "fiscalDocument": { "id": "3cc7e337-…", "number": "DEMO1242", "cude": "a52b21f1…" },
  "bill": { …misma forma que GET /api/orders/:id/bill },
  "replayed": false
}
```

Cuando el saldo llega a 0: la orden pasa a `closed`, las mesas unidas se separan y se emite el documento POS (`fiscalDocument`). Lo enviado y aún no recogido conserva su estado (no se falsea el tiempo de cocina) y sale de la pantalla de cocina porque la orden ya no está abierta. Errores: `409 no_open_session`, `order_not_open`, `order_has_drafts`, `nothing_to_charge`, `equal_parts_done`; `400 no_tenders`, `invalid_amount`, `amount_mismatch` (`data.due, sum`), `insufficient_cash` (`data.needed`), `invalid_parts`, `invalid_items`, `invalid_tip`. Eventos `payment.created` y, al cerrar, `order.closed`.

Si el cobro **cierra** la orden, antes de registrar el pago se valida que el documento POS se pueda emitir: `409 fiscal_resolution_expired` (`data.validTo`), `fiscal_resolution_not_valid_yet` (`data.validFrom`) o `fiscal_range_exhausted`. Así un rechazo fiscal no deja un pago hecho en el datáfono sin documento. Los abonos que no cierran pasan. Al cruzar el 80 % del rango se emite una vez `fiscal.range_low` (`cashier`, `dashboard`). El CUDE simulado usa el desfase de `settings.timezone`. El proveedor simulado emite dentro de la transacción del cobro; un proveedor remoto real debe ir con outbox (documento `pending` + emisión fuera de la transacción con reintentos por `number`): pendiente.

## 8. Documento POS (simulado)

### `GET /api/fiscal/documents/:id` · Rol: cajero, admin

Datos completos para imprimir. Campos de los arts. 19–20 de la Res. DIAN 165/2023. **No se transmite a la DIAN**: `simulated: true` y `warning` deben verse en la representación impresa.

```json
{
  "id": "3cc7e337-…", "orderId": "01a1993e-…", "type": "pos_electronico", "provider": "simulated",
  "number": "DEMO1242", "cude": "a52b21f1…(96 hex)", "qrUrl": "https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=a52b…",
  "status": "simulado", "issuedAt": "2026-11-01T22:33:40.566Z",
  "document": {
    "simulated": true,
    "warning": "DOCUMENTO SIMULADO: no fue transmitido ni validado por la DIAN. Sin validez fiscal.",
    "denomination": "Documento equivalente electrónico tiquete de máquina registradora con sistema P.O.S.",
    "seller": { "name": "Restaurante Demo S.A.S.", "nit": "901999999-1", "taxRegime": "responsable_inc" },
    "authorization": { "resolution": "18760000000000 (ficticia)", "prefix": "DEMO", "rangeFrom": 1, "rangeTo": 500000, "validFrom": "2026-01-01", "validTo": "2027-12-31" },
    "number": "DEMO1242", "consecutive": 1242,
    "generatedAt": { "date": "2026-11-01", "time": "17:33:40" },
    "issuedAt": { "date": "2026-11-01", "time": "17:33:40" },
    "buyer": { "idType": "13", "id": "222222222222", "name": "Consumidor final" },
    "order": { "id": "01a1993e-…", "number": 1242, "channel": "mesa", "tableLabel": "5" },
    "lines": [
      { "code": "TAC-PAS", "description": "Tacos al pastor", "qty": 2, "unit": "UND", "unitPrice": 21000, "total": 42000,
        "tax": { "code": "04", "label": "INC 8 %", "rateBps": 800, "amount": 3111 } }
    ],
    "taxes": [ { "code": "04", "label": "INC 8 %", "rateBps": 800, "base": 65741, "amount": 5259 } ],
    "subtotal": 65741, "taxTotal": 5259, "total": 71000,
    "tip": { "amount": 4000, "note": "Propina voluntaria: no hace parte de la base del INC (art. 512-9 ET)" },
    "totalWithTip": 75000,
    "payments": [ { "method": "efectivo", "amount": 35500, "tipAmount": 0, "reference": null }, { "method": "nequi", "amount": 35500, "tipAmount": 4000, "reference": "NQ-778" } ],
    "software": { "name": "Restaurante Demo POS", "maker": "Software de demostración", "makerNit": "900000000-0" },
    "cude": { "value": "a52b21f1…", "algorithm": "SHA-384", "simulated": true },
    "qrUrl": "https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=a52b…",
    "environment": "simulado"
  }
}
```

Las horas de `generatedAt`/`issuedAt` están en hora local del tenant. `unitPrice` incluye modificadores. Una **cortesía** sale como línea `"description": "Laguna azul (cortesía)"`, `unitPrice` y `total` en 0, `tax.amount` 0 y `"courtesy": { "reason": "Promo del día", "listValue": 21000 }`; el documento trae `"courtesies": { "count", "listValue" }` (o `null`). `order.tabName` lleva el nombre de la cuenta en barra. Los documentos anteriores a 0008 no traen esos campos. El QR se genera en la UI a partir de `qrUrl` (`qrSvg()` de `app/composables/useQr.ts`, el mismo generador de la hoja de QR de admin).

`document` está tipado: `PosDocumentPayload` en `shared/types` (la UI lo recibe como `FiscalDocument['document']`, sin tipos a mano). Un proveedor fiscal real debe devolver esta misma forma.

### `GET /api/fiscal/documents[?limit=20][&sessionId=uuid]` · Rol: cajero, admin

Del más nuevo al más viejo. Con `sessionId`, solo los documentos de órdenes con algún pago (no anulado) en ese turno de caja: es lo que lista caja en «Documentos del turno».

```json
[ { "id": "…", "orderId": "…", "number": "DEMO1242", "status": "simulado", "total": 71000, "issuedAt": "…" } ]
```

## 9. Dashboard · Rol: admin

Ventas = líneas cobrables de órdenes **cerradas** en el día local. Medios de pago y propinas salen de los pagos del día. Las propinas se reportan **en total**, sin desglose por mesera.

Las cortesías valen $0 y no suman a ventas. `today.comps` las cuenta aparte, a precio de carta: unidades (`count`), valor (`value`), órdenes y desglose por motivo, de las órdenes cerradas hoy **y de las abiertas** (en un partido la cuenta vive horas y el dueño quiere ver lo regalado mientras pasa). `byChannel` incluye `barra`.

### `GET /api/dashboard/today`

```json
{
  "date": "2026-11-01", "timezone": "America/Bogota", "generatedAt": "…",
  "sales": 1938000, "orders": 22, "avgTicket": 88091, "tipsTotal": 64300,
  "live": { "openOrders": 0, "openAmount": 0, "occupiedTables": 0 },
  "byHour": [ { "hour": 0, "sales": 0, "orders": 0 }, …, { "hour": 13, "sales": 545000, "orders": 7 }, … ],
  "comps": { "count": 6, "value": 118000, "orders": 5, "byReason": [ { "reason": "promo", "count": 4, "value": 76000 }, … ] },
  "byChannel": [ { "channel": "mesa", "sales": 1478000, "orders": 15 }, { "channel": "barra", "sales": 120000, "orders": 3 }, { "channel": "llevar", "sales": 340000, "orders": 4 }, { "channel": "qr", "sales": 0, "orders": 0 } ],
  "byMethod": [ { "method": "efectivo", "amount": 349500, "tips": 31900, "count": 6 }, … ],
  "topProducts": [ { "productId": "…", "name": "Budweiser", "qty": 31, "sales": 217000 }, … ],
  "kitchen": {
    "thresholds": { "warnMin": 10, "lateMin": 18 },
    "sentToPickupMinutes": {
      "average": 9.4,
      "items": 61,
      "byProduct": [ { "productId": "…", "name": "Pozole rojo", "items": 2, "averageMinutes": 12.4 } ]
    },
    "lateTickets": [ { "orderId": "…", "orderNumber": 1230, "batchId": "…", "stationId": "…", "sentToPickupMinutes": 21.5, "pickedUp": true } ],
    "lateCount": 1
  }
}
```

`byHour` siempre trae las 24 horas (hora local). `byMethod` siempre trae los 6 medios. `topProducts` trae hasta 10.

**Tiempo de cocina = enviado → recogido** (`sentToPickupMinutes`, en minutos con un decimal): desde el envío (o el disparo, si era un curso retenido) hasta que la mesera lo recoge en el pase. `average` es `null` si hoy no se ha recogido nada. `lateTickets` lista los tickets cuyo enviado → recogido pasó `lateMin`, incluidos los que siguen sin recoger (`pickedUp: false`).

### `GET /api/dashboard/compare?days=7|30`

```json
{
  "days": 7, "timezone": "America/Bogota",
  "today": { "sales": 1938000, "orders": 22, "avgTicket": 88091 },
  "average": { "sales": 3810857, "orders": 42.3, "avgTicket": 90122, "salesUntilNow": 1798143, "tips": 187086 },
  "deltaPct": { "salesVsAvgUntilNow": 7.8, "avgTicket": -2.3 },
  "series": [ { "date": "2026-10-25", "sales": 4007000, "orders": 44, "avgTicket": 91068, "salesUntilNow": 1869000, "tips": 224200 }, … ]
}
```

El día de hoy no ha terminado: compara `today.sales` contra `average.salesUntilNow` (promedio de lo vendido hasta esta misma hora). `series` trae los N días anteriores, del más viejo al más reciente. `deltaPct` es `null` si el promedio es 0.

### `GET /api/dashboard/hourly?days=7|30`

Promedio diario de ventas por hora local de los N días anteriores (sin hoy), para dibujar la curva «promedio» junto a `today.byHour`. Solo lectura.

```json
{ "days": 7, "byHour": [ { "hour": 0, "sales": 0, "orders": 0 }, …, { "hour": 13, "sales": 512000, "orders": 6.1 }, … ] }
```

Siempre 24 horas. `sales` = suma de líneas cobrables de las órdenes cerradas a esa hora ÷ días; `orders` con un decimal.

## 10. Admin · Rol: admin

Nada se borra: para retirar algo usa `active: false` (o `isAvailable: false` en productos). Cada cambio de carta emite `menu.updated`; cada cambio de mesa, `tables.updated`. Los `PATCH` aceptan cualquier subconjunto de los campos del `POST`.

| Método y ruta | Body | Respuesta |
|---|---|---|
| `GET /api/admin/stations` | — | `[{id, name, sort}]` |
| `POST /api/admin/stations` | `{name, sort?}` | fila de estación |
| `PATCH /api/admin/stations/:id` | `{name?, sort?}` | fila |
| `GET /api/admin/categories` | — | `[{id, tenantId, name, sort, defaultStationId, active}]` (incluye inactivas) |
| `POST /api/admin/categories` | `{name, sort?, defaultStationId?}` | fila |
| `PATCH /api/admin/categories/:id` | `{name?, sort?, defaultStationId?, active?}` | fila |
| `GET /api/admin/products` | — | productos (ver abajo), incluye retirados |
| `POST /api/admin/products` | ver abajo | fila de producto |
| `PATCH /api/admin/products/:id` | subconjunto | fila |
| `GET /api/admin/modifier-groups` | — | `[{id, tenantId, name, minSelect, maxSelect, sort, active, modifiers: [{id, groupId, name, priceDelta, sort, active, …}]}]` |
| `POST /api/admin/modifier-groups` | `{name, minSelect, maxSelect, sort?, modifiers?: [{name, priceDelta?}]}` | grupo con `modifiers` |
| `PATCH /api/admin/modifier-groups/:id` | `{name?, minSelect?, maxSelect?, sort?, active?}` | grupo con `modifiers` |
| `POST /api/admin/modifiers` | `{groupId, name, priceDelta?, sort?}` | fila |
| `PATCH /api/admin/modifiers/:id` | `{name?, priceDelta?, sort?, active?}` | fila |
| `GET /api/admin/quick-notes` | — | `[{id, tenantId, text, scope, categoryId, productId, sort, active}]` (incluye inactivas) |
| `POST /api/admin/quick-notes` | `{text (≤ 60), scope: "global" \| "category" \| "product", categoryId? (si scope=category), productId? (si scope=product), sort?, active?}` | fila |
| `PATCH /api/admin/quick-notes/:id` | subconjunto | fila |
| `GET /api/admin/tables` | — | `[{id, tenantId, floorId, label, seats, shape, posX, posY, parentTableId, qrToken, active, sort}]` |
| `POST /api/admin/tables` | `{label, seats?, shape?, posX?, posY?, sort?, floorId?}` | fila (con `qrToken` nuevo) |
| `PATCH /api/admin/tables/:id` | subconjunto + `active?` | fila |
| `POST /api/admin/tables/:id/regenerate-qr` | — | fila con `qrToken` nuevo (invalida el QR impreso) |
| `GET /api/admin/users` | — | `[{id, name, role, active, createdAt}]` (nunca expone el PIN) |
| `POST /api/admin/users` | `{name, role, pin}` | usuario |
| `PATCH /api/admin/users/:id` | `{name?, role?, pin?, active?}` | usuario |
| `GET /api/admin/settings` | — | ver abajo |
| `PATCH /api/admin/settings` | ver abajo | igual que GET |

**Producto (POST)**: `{ categoryId, name (≤ 80), description?, allergens?: string[], price (entero > 0, con INC), taxCode?: "INC8" | "IVA19" | "EXCL" (por defecto INC8), stationId? (por defecto la de la categoría), imageUrl?: url | ruta del sitio ("/menu/flan.jpg"), sort?, sku?, isAvailable?, portionsLeft?: int | null, isDaily?: boolean, modifierGroupIds?: uuid[] (reemplaza los grupos, en ese orden) }`.

`GET /api/admin/products` devuelve cada producto con todas sus columnas más `available`, `unavailableReason`, `soldOutUntil`, `portionsLeft` y `modifierGroupIds`:

```json
{ "id": "e804f19f-…", "tenantId": "…", "categoryId": "…", "name": "Tacos al pastor", "description": "…", "allergens": [],
  "price": 21000, "taxCode": "INC8", "stationId": "…", "imageUrl": null, "sort": 1, "sku": "TAC-PAS", "isAvailable": true,
  "soldOutUntil": null, "portionsLeft": null, "createdAt": "…", "updatedAt": "…", "available": true, "unavailableReason": null,
  "modifierGroupIds": ["46a5583d-…", "29f13a97-…", "7948d666-…"] }
```

**Settings**:

```json
{
  "name": "Restaurante Demo S.A.S.", "nit": "901999999-1", "taxRegime": "responsable_inc", "fiscalProvider": "simulated",
  "fiscalConfig": { "prefix": "DEMO", "resolutionNumber": "18760000000000 (ficticia)", "rangeFrom": 1, "rangeTo": 500000, "validFrom": "2026-01-01", "validTo": "2027-12-31", "softwareName": "Restaurante Demo POS", "softwareMaker": "Software de demostración", "softwareMakerNit": "900000000-0" },
  "settings": { "brand": { "name": "Comal Azul", "logoUrl": "/brand/logo.svg", "colors": { "primary": "#1E4A2A", "secondary": "#1F6E8C", "accent": "#F7CA50" } }, "tipsEnabled": true, "kitchenThresholds": { "warnMin": 8, "lateMin": 15 }, "timezone": "America/Bogota", "payments": { "brebKey": "@comalazul", "brebQrUrl": null } }
}
```

`PATCH /api/admin/settings` body (todo opcional, se mezcla con lo actual): `{ brand?: { name?, logoUrl?: url https | ruta del sitio ("/brand/logo.svg") | null, colors?: { primary?, secondary?, accent? } (#RRGGBB) }, tipsEnabled?: boolean, kitchenThresholds?: { warnMin?, lateMin? }, timezone?: zona IANA ("America/Bogota"; otra cosa: 400), payments?: { brebKey?: string (3–60) | null, brebQrUrl?: url | ruta del sitio | null } }`. Error `400 invalid_thresholds` si `warnMin ≥ lateMin`. Emite `settings.updated`.

Errores de admin: `409 label_taken`, `cannot_demote_self`, `last_admin` (no se desactiva ni se quita el rol al último admin activo; se decide con las filas de los admins bloqueadas en la misma transacción, así dos admins que se desactivan a la vez no se dejan sin acceso), `conflict` (nombre repetido, ver §0); `400 invalid_pin`, `invalid_min_max`, `station_required`, `no_floor`, `category_required`, `product_required`, `empty_patch`, `modifier_group_unsatisfiable` (un grupo activo no puede exigir `minSelect` mayor que sus opciones activas: al editar el grupo con opciones, al quitar opciones y al enlazarlo a un producto; un grupo recién creado sin opciones se permite hasta enlazarlo), `negative_price` (con los descuentos de sus modificadores, el producto podría quedar con precio negativo; se revisa al crear/editar modificadores, enlazar grupos y bajar el precio). `logoUrl`, `imageUrl` y `brebQrUrl` ya no aceptan rutas con segmentos `..` o `.`.

Notas rápidas: `global` aplica a toda la carta, `category` a los productos de una categoría y `product` a uno solo. El alcance decide la referencia: al cambiar `scope`, la referencia que no corresponde se pone en `null`.

## 11. Demo y salud

`NUXT_DEMO_MODE` se lee en **runtime** (por defecto `false`); en `nuxt dev` un `.env` viejo con `DEMO_MODE=true` también lo enciende. Sin él, todo lo de esta sección responde `404 demo_disabled`.

### `POST /api/demo/reset` · Rol: admin (solo con `NUXT_DEMO_MODE=true` y en el tenant de demo)

Restaura la semilla (carta, mesas, usuarios, 30 días de historial, turno de hoy abierto). Tarda ~3 s. Los IDs y los `qrToken` de la demo son estables entre reinicios. **Revoca los tokens de marco anteriores** y devuelve los nuevos. Respuesta: `{ "ok": true, "tenantId": "…", "orders": 1240, "fiscalDocuments": 1240, "ms": 3074, "frames": { …como /api/demo/frames }, "table": { … } }`. Emite `demo.reset` a todos los canales.

> **Cambio para `/demo` (frontend):** tras `reset`, los iframes deben recargar con `frames` de esta respuesta (o volver a pedir `POST /api/demo/frames`). Con el token viejo responden `401 invalid_demo_frame`.

### Sesión por marco del modo presentación (`/demo`) · solo con `NUXT_DEMO_MODE=true`

Los iframes de `/demo` comparten la cookie del navegador: si cada uno iniciara sesión, la última pisaría a las demás. Por eso cada marco lleva un **token firmado de su rol**:

- **Mecanismo preferido: cabecera `x-demo-frame`** en todo `fetch`/`$fetch` (incluidas las escrituras).
- **`?demoFrame=<token>` solo vale en `GET`/`HEAD`**: carga del documento del iframe y `EventSource` (que no admite cabeceras). Una escritura con el token solo en la query responde `401 demo_frame_header_required`. Las respuestas a peticiones con token llevan `Referrer-Policy: no-referrer` y `Cache-Control: no-store`. Recomendado para el frontend: tras la primera carga, guardar el token en `sessionStorage` del marco y no reescribirlo en cada navegación (`router.beforeEach`); la query queda solo para el documento inicial y el SSE.
- `server/middleware/demo-frame.ts` lo verifica (HMAC-SHA256 con una clave derivada de `NUXT_SESSION_PASSWORD`) y lo pone como la sesión **de esa petición**, sin escribir la cookie. **Vence en 2 h** y lleva la versión de sesión del usuario y la época de demo: desactivar al usuario, cambiarle rol o PIN, o reiniciar la demo lo revoca. Token inválido, vencido o revocado: `401 invalid_demo_frame` (`/demo` debe pedir tokens nuevos). Desde un marco, `POST /api/auth/login` y `/logout` responden `403 demo_frame_session` (escribirían la cookie del presentador).
- Sin `NUXT_DEMO_MODE=true` el middleware ni mira la query ni la cabecera: fuera de la demo no existe.
- Los permisos no cambian: el token de cocina sigue siendo solo lectura.

### `POST /api/demo/frames` · Rol: admin (solo con `NUXT_DEMO_MODE=true` y en el tenant de demo)

Tokens para los marcos: mesera (primer mesero activo), cocina, caja (primer cajero) y admin (quien llama), más la mesa del guion. Vencen a las 2 h: si la presentación dura más, pide tokens nuevos (o reinicia, que también los devuelve).

```json
{
  "frames": {
    "mesera": { "token": "eyJ1Ijoi…", "name": "Camila" }, "cocina": { "token": "…", "name": "Ramiro (barra)" },
    "caja": { "token": "…", "name": "Julián (caja)" }, "admin": { "token": "…", "name": "Andrea (admin)" }
  },
  "table": { "id": "b3edb955-…", "label": "4", "qrToken": "…" }
}
```

### `POST /api/demo/script/:step` · Rol: admin (solo con `NUXT_DEMO_MODE=true` y en el tenant de demo)

Ejecuta un paso del guion de `/demo` («Hacerlo por mí» y «Automático») **con el usuario del rol que lo haría** (la mesera firma el pedido y la recogida; el cajero, el cobro). Idempotente: un paso ya hecho responde `skipped: true`.

| `step` | Qué hace |
|---|---|
| `pedido` | Abre la mesa 4 (nota «Llegan para el partido») y envía 2 Comal Azul «Poco dulce», una margarita escarchada con sal, 2 Budweiser en michelada y empanaditas con alergia «Maní» (barra y cocina) |
| `barra`, `qr`, `dashboard` | Nada (pasos para mirar) |
| `cortesia` | Agrega y envía una Laguna azul de cortesía (motivo `promo`, «Martes: margarita + Laguna azul») |
| `agotado` | Marca agotado el mojito tropical |
| `recoger-parcial` | Recoge los 2 Comal Azul (el ticket de la barra se encoge) |
| `recoger-todo` | Recoge lo que falta (los tickets salen de las TV) |
| `cuenta` | La mesera pide la cuenta |
| `cobro` | Abre turno si no hay; cobra en 2 partes iguales: efectivo con propina sugerida y Nequi. Devuelve `fiscalDocumentId` |
| `documento` | Devuelve `fiscalDocumentId` y `fiscalNumber` del cobro |

Respuesta: `{ "step": "cobro", "orderId": "…", "fiscalDocumentId": "…" }`. Error `400 demo_step_order` si se pide un paso antes del pedido.

### `GET /api/health` · Público → `{ "ok": true }`; con sesión además `sseSubscribers`

Ya no publica `demoMode` (configuración interna).

### Cabeceras de seguridad

Todas las respuestas: `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy` (sin cámara, micrófono, geolocalización ni pagos). En producción además `Strict-Transport-Security` y una CSP: `default-src 'self'`, scripts y estilos del mismo origen (`'unsafe-inline'` por el `window.__NUXT__` en línea), imágenes `self data: blob: https:`, `connect-src 'self'`, `frame-src 'self'` y `frame-ancestors 'self'` (los iframes de `/demo` son del mismo origen). Un recurso de otro origen (CDN de fuentes, iconos por API, imágenes `http:`) queda bloqueado en producción.

## 12. Notas para las UIs

- **Mesera offline**: guarda los comandos en un outbox con `Idempotency-Key` por comando y reintenta. Para pedir y enviar usa un solo `POST /api/orders/:id/send` con `items` (IDs de ítem generados en el cliente) y su clave. Si vuelve con `rejected`, avisa con el nombre del plato.
- **Mesera en el pase**: la cocina no marca nada. La mesera ve en su app lo enviado (`status: "sent"`) y lo marca recogido por ítem (`POST /api/orders/:id/pickup`) o por ticket (`POST /api/kitchen/tickets/:batchId/pickup`). Ante `pickup.overdue` muestra el aviso («mesa 4 lleva 25 min sin recoger») y usa `GET /api/pickups/pending` para la lista completa.
- **Cocina**: suscríbete a `kitchen:<stationId>` y refresca `GET /api/kitchen/tickets?stationId=`. Sin botones ni teclado: es una pantalla de solo lectura. El color por antigüedad sale de `thresholds` y `startedAt`; las alergias (`allergy`) van en rojo y aparte de `quickNotes` y `notes`.
- **QR**: `GET /api/public/menu/:qrToken` + `GET /api/public/stream/:qrToken`; ante `product.availability_changed` puedes actualizar en sitio con `payload.products` sin refetch.
- **Caja**: tras `payment.created` u `order.closed`, refresca la cuenta y el turno. Si la cuenta abierta en pantalla se cerró desde otro equipo, caja la suelta y avisa.
- Ante `demo.reset` o `settings.updated`, recarga todo.
