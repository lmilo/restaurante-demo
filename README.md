# Restaurante Demo

Sistema de atención para un restaurante pequeño de comida mexicana en Colombia (≤ 10 mesas, una cocina): mesera, cocina, QR de consulta, caja con documento POS simulado, dashboard y admin de carta. Multi-tenant con RLS desde el modelo de datos.

## Flujo de servicio (cocina cero clics)

1. La mesera toma el pedido: modificadores (con los obligatorios exigidos), notas rápidas predefinidas («sin cebolla», «bien dorados»), texto libre, **alergia aparte** y una nota general de la orden («cliente con afán»).
2. Lo envía: el ítem pasa a `sent` y aparece en la pantalla de cocina. Si se agotó mientras tanto, vuelve como `rejected_sold_out`. Las porciones contadas se descuentan aquí.
3. **La cocina no toca nada**: su pantalla es solo lectura (tickets por antigüedad, alergias en rojo, all-day).
4. La mesera recoge en el pase y lo marca `picked_up` (por ítem o el ticket completo de un toque): el ticket sale de cocina. Si algo pasa de `lateMin` sin recoger, recibe un recordatorio.
5. Agotados: los marcan mesera, caja o admin; se reinician solos a medianoche.
6. Caja cobra (completo, por puesto, por ítem o en partes iguales, pagos mixtos, propina voluntaria) y emite el documento POS simulado.
7. El dashboard mide ventas y el tiempo de cocina como **enviado → recogido**.

- Propuesta y alcance: [`docs/PROPUESTA.md`](docs/PROPUESTA.md)
- **Contrato de la API (endpoints, roles, eventos SSE)**: [`docs/API.md`](docs/API.md)
- **Contrato de UI (componentes, composables, layouts, reglas de copy, worktrees)**: [`docs/UI.md`](docs/UI.md) · galería viva en `/dev/ui` (solo `pnpm dev`)
- Investigación: [`docs/investigacion/`](docs/investigacion/)

Stack: Nuxt 4 full-stack (Nitro) + Drizzle + Postgres 16, mismo patrón que `gestion-glosas`.

## Cómo presentar la demo

> **Corre en tu portátil**, con datos ficticios. No depende de internet ni de Render (que duerme ~50 s en el plan gratis y corta el tiempo real). Los pagos solo se registran y el documento POS es simulado: no se transmite a la DIAN.

Arranque (con el repo ya instalado, ver [Arranque](#arranque) la primera vez):

```bash
docker compose up -d     # Postgres en :5442
pnpm db:migrate          # por si hay migraciones nuevas
pnpm db:seed             # datos de ejemplo limpios
pnpm dev                 # http://localhost:3210
```

1. Abre **http://localhost:3210/demo** en Chrome, entra con el PIN de admin **1111** y espera a que carguen los marcos (la primera vez, en `pnpm dev`, tarda unos 10 s). Si el login dice «Este dispositivo no está autorizado», corre `pnpm device:code` y escribe el código (pasa una sola vez por navegador: reiniciar la demo o correr `pnpm db:seed` no borra los dispositivos autorizados).
2. Pantalla de 1920×1080 ideal; funciona desde 1366×768. `F` o «Pantalla completa» para el proyector.
3. Sigue el guion con **Siguiente paso** (o `→`). La franja de arriba dice qué hacer y el marco resaltado dice dónde. Hazlo a mano en el marco o toca **Hacerlo por mí**. **Automático** (`A`) corre todo solo con pausas, para presentar sin manos.

| Paso | Qué pasa | Dónde |
|---|---|---|
| 1 | La mesera abre la mesa 4 y pide: tacos al pastor «Sin cebolla», birria con **alergia al maní**, guacamole | Mesera |
| 2 | El ticket entra a la TV con «Cliente con afán» y el bloque rojo **ALERGIA** | Cocina |
| 3 | La mesera marca agotada la gringa (la TV avisa quién) | Mesera |
| 4 | La carta QR la marca «Agotado hoy» al instante, sin recargar | Cliente |
| 5 | La mesera recoge los tacos al pastor: el ticket se encoge («2 de 4») | Mesera |
| 6 | Recoge el resto: el ticket sale de la TV | Mesera |
| 7 | Caja cobra dividido en 2: efectivo con propina 10 % y Nequi | Caja |
| 8 | Documento POS simulado: INC 8 %, consecutivo, CUDE y QR | Caja |
| 9 | El dashboard sube: ventas, ticket promedio, tiempo de cocina | Dashboard |

- **Enfocar un rol**: `1` mesera, `2` cocina, `3` cliente, `4` caja, `5` dashboard (ocupa el 70 % de la pantalla); `Esc` vuelve a los tres marcos. También desde «Pantalla completa». Las pestañas de abajo cambian el marco central (Cocina, Caja, Dashboard, Admin).
- **Reiniciar**: botón «Reiniciar demo» (confirma y restaura los datos en ~3 s; los marcos se recargan solos). Desde la terminal: `pnpm db:seed`.
- Cada marco usa la sesión de su rol (mesera Camila, cocina Ramiro, caja Julián) sin cerrar la tuya: ver `docs/API.md` §11. Esto solo existe con `NUXT_DEMO_MODE=true` (runtime; `setup-env.mjs` lo enciende en local).
- Para mostrar un rol suelto en otro dispositivo (tablet, celular), autorízalo primero en Admin › Dispositivos › «Autorizar nuevo»: escanea el QR con el aparato y entra con su PIN (tabla de abajo). Para mostrar la seguridad: revoca ese aparato desde Admin y su sesión cae en la siguiente acción.

## Puertos

| Servicio | Puerto | Nota |
|---|---|---|
| App (`pnpm dev`) | **3210** | 3000, 8000 y 8081 suelen estar tomados por otros proyectos |
| Postgres (Docker) | **5442** | 5435 y 5436 los usan otros proyectos |

Antes de cambiar un puerto, revisa con `ss -ltnp`.

## Arranque

Requisitos: Docker con `docker compose` v2, [mise](https://mise.jdx.dev) (instala Node 24) y `pnpm`.

```bash
mise trust && mise install
pnpm install
node scripts/setup-env.mjs      # crea .env con las claves de desarrollo y un sello de sesión aleatorio
docker compose up -d            # Postgres 16 en :5442 (crea el rol de la app y la base de tests)
pnpm db:migrate                 # migraciones con el rol dueño (incluye RLS)
pnpm db:seed                    # carta, mesas, usuarios y 30 días de historial (idempotente)
pnpm dev                        # http://localhost:3210
pnpm device:code                # código de 6 dígitos para autorizar el primer dispositivo
```

**Primer dispositivo.** Solo un aparato autorizado ve el equipo y pide PIN. La primera vez nadie lo está: `pnpm device:code` (con acceso local a la base) imprime un código de un solo uso, válido 10 minutos, y la URL `http://localhost:3210/autorizar?code=…`. Ábrela en ese navegador (o escribe el código en `/login`) y entra con el PIN de admin. Desde ahí, los demás aparatos se autorizan en **Admin › Dispositivos › Autorizar nuevo** (QR + código). Para otro aparato de la red: `pnpm device:code --name "Tablet barra" --base http://<IP>:3210`. Detalle en `docs/API.md` §2.

Para apagar: `Ctrl+C` en `pnpm dev` y `docker compose stop`.

`pnpm install` funciona directo en esta carpeta: `~/Documents/Personal` no tiene `pnpm-workspace.yaml` que la absorba.

## Usuarios de demostración

Datos ficticios. Login en `/login` desde un dispositivo autorizado, o por la API: `POST /api/auth/device {"code"}` (cookie `device`) y luego `POST /api/auth/login {"pin": "…", "userId": "…"}` (el `userId` sale de `GET /api/auth/staff`, que exige la cookie `device`).

| Usuario | Rol | PIN |
|---|---|---|
| Andrea (admin) | admin | `1111` |
| Julián (caja) | cajero | `2222` |
| Camila | mesero | `3333` |
| Sofía | mesero | `4444` |
| Ramiro (cocina) | cocina | `5555` |

La sesión dura 12 h (un turno), vive atada a su dispositivo y se revoca al desactivar al usuario, cambiarle rol o PIN, cerrar sesión (una copia de la cookie deja de servir) o revocar el dispositivo. Cinco PIN errados de una persona en un dispositivo la frenan ahí 30 s, y cada fallo siguiente dobla la espera (tope 5 min); en otro dispositivo sigue entrando, y el admin la desbloquea en Admin › Usuarios. Por IP el tope es de 30 fallos. El freno vive en Postgres.

## Datos sembrados

- Marca provisional **Comal Azul** (`_branding/`): logo en `public/brand/`, colores en `tenants.settings.brand`, umbrales de cocina 8/15 min.
- 38 productos en 7 categorías (tacos, antojitos, platos fuertes, sopas, postres, bebidas con y sin alcohol), precios COP con INC 8 % incluido.
- Modificadores (cambian el plato o el precio): tortilla maíz/harina, nivel de picante, proteína extra, término de la birria (obligatorio), cerveza de la michelada y escarchado.
- 20 notas rápidas (no cambian el precio) globales, por categoría o por producto: «Sin cebolla», «Sin cilantro», «Salsa aparte», «Bien dorados», «Piña extra», «Consomé extra», «Sin crema», «Sin hielo», «Bien fría»…
- 24 fotos provisionales (IA) en `public/menu/`, asignadas por nombre de plato; el resto queda sin foto. Miniaturas webp de 416 px en `public/menu/thumb/` (`pnpm thumbs` las regenera).
- Platos del día (etiqueta «Del día», no va en el nombre) con porciones contadas: cochinita pibil (12), pozole rojo (10) y pastel tres leches (8).
- Llave Bre-B ficticia `@comalazul` (admin › Ajustes).
- Estaciones `Cocina` y `Barra` (bebidas). 10 mesas con posición en el plano.
- 30 días de historial (~1.250 órdenes, pagos, turnos cerrados con arqueo y documentos POS) con picos de almuerzo y noche, más altos viernes y sábado. El turno de caja de hoy queda abierto.
- Los IDs y los tokens QR de la demo son estables: la carta de la mesa 1 queda siempre en la misma URL (la lista sale de `GET /api/tables`, campo `qrToken`; la página es `/carta/<qrToken>`).

`POST /api/demo/reset` (admin, con `NUXT_DEMO_MODE=true`) restaura todo en ~3 s.

## Scripts

| Script | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo en :3210 |
| `pnpm typecheck` | `nuxt typecheck` (vue-tsc) |
| `pnpm test` | Vitest contra la base `restaurante_test` (aplica migraciones solo) |
| `pnpm db:generate` | Genera una migración desde `server/db/schema.ts` |
| `pnpm db:migrate` | Aplica migraciones con `DATABASE_URL_OWNER` |
| `pnpm db:seed` | Reinicia el tenant de demo a la semilla |
| `pnpm db:setup` | `db:migrate` + `db:seed` |
| `pnpm thumbs` | Genera las miniaturas de `public/menu/` (sharp) |
| `pnpm smoke` | Smoke test del flujo completo contra el servidor en marcha (`BASE=http://localhost:3210`, requiere `jq`) |
| `pnpm audit:prod` | `pnpm audit --prod --audit-level=high` (lo corre CI) |

CI (`.github/workflows/ci.yml`): instala con lockfile congelado, levanta Postgres 16, corre `typecheck`, todos los tests (unitarios e integración con RLS real) y la auditoría de dependencias de producción.

## Arquitectura

```
server/
  db/          schema Drizzle, migraciones, cliente, withTenant(), semilla
  domain/      lógica de negocio pura (sin Nitro): órdenes, mesas, cocina, caja, menú, dashboard, admin
  fiscal/      FiscalProvider + SimulatedProvider (documento equivalente POS)
  realtime/    LISTEN/NOTIFY → hub en memoria → SSE
  api/         handlers delgados: validan con zod y llaman a domain/
  utils/       defineStaffHandler (rol + transacción con tenant), esquemas zod
app/           Tailwind v4 + tokens, componentes ui/, composables, layouts staff/kitchen/public, login,
               pantallas por rol y modo presentación /demo (contrato en docs/UI.md)
tests/         RLS, porciones concurrentes, idempotencia, caja, recogida y notas, permisos, unitarios
```

- **Multi-tenant**: `tenant_id` en todas las tablas, FKs y UNIQUE compuestos con `tenant_id`, RLS `ENABLE` + `FORCE` con política por `current_setting('app.tenant_id')`. La app se conecta con `restaurante_app` (sin ownership ni BYPASSRLS); las migraciones, con el dueño. Cada request abre una transacción con `withTenant(tenantId, fn)`, que hace `set_config('app.tenant_id', $1, true)`.
- **Tiempo real**: cada cambio escribe en `order_events` (seq por tenant, sin huecos ni desorden: se asigna con un contador bloqueado al final de la transacción) y hace `pg_notify` con IDs. Un listener con conexión propia reparte por SSE en `GET /api/stream?channels=…`, con replay por `Last-Event-ID` o `GET /api/events?after=`.
- **Porciones**: se descuentan al enviar a cocina, con `SELECT … FOR UPDATE` de los productos en orden de id; un ítem sin disponibilidad queda `rejected_sold_out`.
- **Estados del ítem**: `draft → sent → picked_up` (más `void` y `rejected_sold_out`). El rol `cocina` solo lee; un test recorre los handlers y falla si alguna escritura admite a `cocina`.
- **Recordatorio**: un intervalo de 1 min (plugin `realtime`) emite `pickup.overdue` una vez por ítem enviado que pasa `kitchenThresholds.lateMin` sin recoger; `GET /api/pickups/pending` da la lista.
- **Dinero** en enteros COP, precios con INC incluido, snapshots de nombre, precio e impuesto por línea. Nada se borra: se anula con motivo. `payments`, `payment_allocations`, `fiscal_documents`, `cash_movements` y `order_events` son de solo inserción para el rol de la app (migración 0005: sin `UPDATE`/`DELETE`, salvo marcar el reverso de un pago); el reinicio de demo los borra con la función `app_reset_append_only()`, que solo actúa sobre el tenant `demo`. `CHECK` en BD para montos y cantidades.
- **Seguridad**: login por `userId` + PIN con freno persistente por usuario e IP (`login_throttle`, backoff exponencial); sesión revocable (`users.session_version` comprobada en cada petición); cabeceras de seguridad en todas las respuestas y CSP en producción (`nuxt.config.ts`); stream público del QR con replay acotado, cupo de conexiones y eventos sin actor.

## Variables de entorno

Ver [`.env.example`](.env.example). `DATABASE_URL_LISTEN` es opcional: en producción con pooler (Neon), apúntala a la conexión directa porque LISTEN no funciona detrás de pgBouncer en modo transacción.

Producción (Render + Neon, mismo patrón de `gestion-glosas`):

- `NUXT_DEMO_MODE`: se lee en **runtime**; déjala en `false` salvo en el servicio de la demo comercial. Un build hecho con `DEMO_MODE=true` ya no la activa.
- `NUXT_TRUSTED_PROXY_HOPS=1` en Render (un proxy delante): el freno de login toma la IP real del final de `X-Forwarded-For`. Con `0` se usa la IP del socket.
- `pnpm db:migrate` corre con el rol dueño (`DATABASE_URL_OWNER`) en el paso de despliegue, nunca a mano. En Neon, la migración 0001 crea `restaurante_app` como `NOLOGIN`: dale `LOGIN` y una clave desde el panel de Neon o un paso de despliegue revisado (`ALTER ROLE restaurante_app LOGIN PASSWORD …`) y usa ese rol en `DATABASE_URL`.
- Postgres local escucha solo en `127.0.0.1:5442`. Si tu contenedor se creó antes de ese cambio, recréalo (`docker compose up -d --force-recreate postgres`; el volumen se conserva).
