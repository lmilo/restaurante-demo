# Otra Ronda · restaurante-demo

**Comandas y pedido por QR para bares y restaurantes de Colombia**: mesera, TV de barra y de cocina en tiempo real, carta QR, caja con documento POS simulado, dashboard y panel de proveedor. Multi-tenant con RLS en Postgres desde el modelo de datos.

> **Estado honesto.** Es un proyecto de portafolio en desarrollo activo, no un producto en producción. La demo usa **Comal Azul**, una cantina mexicana ficticia: marca, carta, precios, personas y datos son inventados. El documento POS es simulado (no se transmite a la DIAN). Hoy **no hay demo desplegada**: se corre en local (ver [Arranque](#arranque)). Despliegue previsto en Render + Neon + R2 (`render.yaml`, [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md)).

## Flujo mesera → cocina → caja

![Flujo: la mesera toma la comanda, la TV de barra y cocina la recibe en tiempo real, la caja cobra y emite el documento simulado](docs/demo.gif)

## Qué resuelve

- La mesera toma la comanda desde el celular, aunque se caiga el internet (cola offline).
- La barra y la cocina ven el pedido al instante en una TV de solo lectura (Postgres `LISTEN/NOTIFY` + SSE); la mesera marca lo recogido.
- El cliente ve la carta y pide desde el QR de su mesa.
- La caja cobra (completo, por puesto, por ítem o en partes iguales, pagos mixtos, propina voluntaria) y emite el documento POS simulado.
- El proveedor da de alta bares y enciende módulos (Comandas, Pedido QR, Caja, Carta pública) desde `/plataforma`; el cliente solo los ve.

## Decisiones técnicas

- **Multi-tenant con RLS**: `tenant_id` en todas las tablas, política por `current_setting('app.tenant_id')` con `ENABLE` + `FORCE`; la app corre con un rol sin `BYPASSRLS` y los tests lo comprueban contra una base real.
- **Tres roles de base de datos**: dueño (migraciones), `restaurante_app` (la app) y `restaurante_platform` (panel del proveedor, esquema aislado: lo que cruza bares solo va por funciones `platform_*_overview()`, nunca filas de negocio).
- **Tiempo real sin broker**: `LISTEN/NOTIFY` de Postgres hacia Server-Sent Events.
- **Dispositivos autorizados + PIN**: solo un aparato autorizado ve el equipo; la sesión vive atada al dispositivo.
- **Migraciones de producción solo por CI** (workflow «Migrar producción»), nunca desde un portátil.
- Stack: Nuxt 4 (Nitro) + Drizzle + Postgres 16 · Tailwind v4 · Vitest · pnpm.

<details>
<summary>English summary</summary>

**Otra Ronda** is a multi-tenant order-taking system for small bars and restaurants in Colombia: waiter app (offline queue), real-time bar and kitchen displays (Postgres `LISTEN/NOTIFY` → SSE), QR menu with table ordering, a cashier with a simulated tax document, a dashboard and a provider back-office. Tenant isolation is enforced with Postgres row-level security under a role without `BYPASSRLS`, verified by an integration test suite against a real database. The demo tenant, **Comal Azul**, is a fictitious Mexican cantina; all data is made up. It is a work-in-progress portfolio project, with no live deployment yet: run it locally with Docker (Postgres 16) and `pnpm` (see *Arranque*). Stack: Nuxt 4, Drizzle, Postgres 16, Tailwind v4, Vitest.
</details>

## Licencia

Todos los derechos reservados. El código se publica para consulta; no se concede permiso de uso, copia ni redistribución. Ver [`LICENSE`](LICENSE).

## Flujo de servicio (barra y cocina cero clics)

1. La mesera toma el pedido en una mesa o en una **cuenta en barra a nombre** («Juan en la barra»): modificadores (hielo, michelada, escarchado, marca del cubetazo, media o botella), notas rápidas («Poco dulce», «Salsa aparte»), texto libre, **alergia aparte**, nota general («Llegan para el partido») y, si es una promo, la línea como **cortesía**.
2. Lo envía: el ítem pasa a `sent` y aparece en la TV de su estación (**Barra** casi todo; **Cocina** lo de picar). Si se agotó mientras tanto, vuelve como `rejected_sold_out`. Las porciones contadas se descuentan aquí.
3. **La cocina no toca nada**: su pantalla es solo lectura (tickets por antigüedad, alergias en rojo, all-day).
4. La mesera recoge en el pase y lo marca `picked_up` (por ítem o el ticket completo de un toque): el ticket sale de cocina. Si algo pasa de `lateMin` sin recoger, recibe un recordatorio.
5. Agotados: los marcan mesera, caja o admin; se reinician solos a medianoche.
6. **Otra ronda**: con todo recogido, un toque repite en borrador las bebidas del último envío y la mesera confirma.
7. **Cortesía**: una línea marcada (promo del día, partido, cortesía de la casa u otro) se prepara igual pero se cobra $ 0 y no suma INC; queda quién la dio y por qué, y el dashboard suma las del día a precio de carta.
8. Caja cobra (completo, por puesto, por ítem o en partes iguales, pagos mixtos, propina voluntaria) y emite el documento POS simulado.
9. El dashboard mide ventas, cortesías y el tiempo de barra y cocina como **enviado → recogido**.

- Propuesta y alcance: [`docs/PROPUESTA.md`](docs/PROPUESTA.md)
- **Contrato de la API (endpoints, roles, eventos SSE)**: [`docs/API.md`](docs/API.md)
- **Contrato de UI (componentes, composables, layouts, reglas de copy, worktrees)**: [`docs/UI.md`](docs/UI.md) · galería viva en `/dev/ui` (solo `pnpm dev`)
- Investigación: [`docs/investigacion/`](docs/investigacion/)

Stack: Nuxt 4 full-stack (Nitro) + Drizzle + Postgres 16, mismo patrón que `gestion-glosas`.

## Guion de la demo (`/demo`)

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
| 1 | La mesera abre la mesa 4 y pide: 2 Azul Talavera «Poco dulce», margarita escarchada con sal, 2 Budweiser en michelada y quesadillas con **alergia al maní** | Mesera |
| 2 | La TV de la barra recibe los tragos; la de la cocina, las quesadillas con «Llegan para el partido» y el bloque rojo **ALERGIA** | TV |
| 3 | Promo del martes: la Laguna azul entra **de cortesía**: va a la barra, en la cuenta vale $ 0 y queda quién la dio | Mesera |
| 4 | Se acabó la fruta: la mesera agota el mojito tropical (la TV avisa quién) | Mesera |
| 5 | La carta QR lo marca «Agotado hoy» al instante, sin recargar | Cliente |
| 6 | La mesera recoge los Azul Talavera: el ticket de la barra se encoge | Mesera |
| 7 | Recoge el resto: los tickets salen de las TV | Mesera |
| 8 | La mesa pide la cuenta: caja la ve primero, con la cortesía aparte | Mesera → Caja |
| 9 | Caja cobra en 2 partes iguales: efectivo con propina 10 % y Nequi (la cortesía no entra en las partes) | Caja |
| 10 | Documento POS simulado: INC 8 %, la Laguna azul como cortesía en $ 0, consecutivo, CUDE y QR | Caja |
| 11 | El dashboard sube: ventas, ticket promedio, tiempos y **cortesías de hoy** | Dashboard |

**Qué mostrar a mano después del guion** (lo que más luce en un bar con partido):

- **Cuenta en barra**: en la mesera, «En barra» › nombre («Juan en la barra») › pide un cubetazo. Sale en la sección Barra del mapa, en la TV con su nombre y en caja como «Barra · Juan en la barra».
- **Otra ronda**: en una mesa con todo recogido, «Otra ronda» repite las bebidas del último envío; ajusta y envía.
- **Cortesía después de pedir**: el icono de regalo en cualquier línea (mesera o caja) y «Cerrar sin cobro» cuando toda la cuenta es cortesía.
- **Cortesía sin PIN (decisión, no omisión)**: la mesera puede dar cortesía aunque el plato ya esté servido, a diferencia de anular, que pide PIN de caja o admin. Anular lo servido es el fraude clásico de POS; la cortesía deja la línea en $ 0 con quién, motivo y valor de carta, y el dashboard la suma. Se decide en `compItem` (`server/domain/orders.ts`).
- **Promos del día**: lunes de malteada (+ soda gratis), martes de margarita (+ Laguna azul), miércoles de cubetazo (+ 2 cervezas o quesadillas). Hoy se registran como cortesía con motivo «Promo del día»; reglas automáticas por día y hora quedan para una fase siguiente.

> Los precios que ves son **de ejemplo**: dilo al empezar. La carta QR lo dice en el pie.

- **Enfocar un rol**: `1` mesera, `2` cocina, `3` cliente, `4` caja, `5` dashboard (ocupa el 70 % de la pantalla); `Esc` vuelve a los tres marcos. También desde «Pantalla completa». Las pestañas de abajo cambian el marco central (Cocina, Caja, Dashboard, Admin).
- **Reiniciar**: botón «Reiniciar demo» (confirma y restaura los datos en ~3 s; los marcos se recargan solos). Desde la terminal: `pnpm db:seed`.
- Cada marco usa la sesión de su rol (mesera Camila, TV Ramiro, caja Julián) sin cerrar la tuya: ver `docs/API.md` §11. Esto solo existe con `NUXT_DEMO_MODE=true` (runtime; `setup-env.mjs` lo enciende en local).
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
| Ramiro (barra) | cocina (TV de barra y de cocina, solo lectura) | `5555` |

La sesión dura 12 h (un turno), vive atada a su dispositivo y se revoca al desactivar al usuario, cambiarle rol o PIN, cerrar sesión (una copia de la cookie deja de servir) o revocar el dispositivo. Cinco PIN errados de una persona en un dispositivo la frenan ahí 30 s, y cada fallo siguiente dobla la espera (tope 5 min); en otro dispositivo sigue entrando, y el admin la desbloquea en Admin › Usuarios. Por IP el tope es de 30 fallos. El freno vive en Postgres.

## Datos sembrados

Todo es ficticio (`server/db/seed-data.ts`):

- Marca **Comal Azul** (`_branding/`): logo SVG propio en `public/brand/`, colores en `tenants.settings.brand` (terracota `#A8431F`, talavera `#1F4E8C`, maíz `#F2B233`), tipografía Young Serif, umbrales de barra y cocina 6/12 min.
- 42 productos en 10 categorías (cócteles de la casa, cervezas, cubetazos, tequilas y licores, sangrías, malteadas con licor, antojitos, sodas, jugos y limonadas, bebidas calientes). **Precios de ejemplo**, con INC 8 % incluido. Las fotos de `public/menu/` son provisionales, generadas con IA.
- Estaciones **Barra** (principal: todo lo de tomar) y **Cocina** (los antojitos).
- Modificadores: hielo, escarchado (sal, tajín, azúcar), cerveza sola / limón y sal / michelada (+$ 3.000), marca del cubetazo, media o botella, acompañantes, salsa del choriqueso, sangría copa o jarra, sabor de la soda.
- 20 notas rápidas («Poco dulce», «Bien fría», «Salsa aparte», «Bien doradas»…).
- Porciones contadas: quesadillas (24) y el **cubetazo del partido** (10, «Del día», hasta agotar).
- Un salón de **24 mesas** con QR cada una. Plan completo: Comandas, Caja, Pedido QR y Carta pública.
- Llave Bre-B ficticia `@comalazul`. Razón social y NIT del documento POS: de ejemplo.
- 31 días de historial hasta el momento del reinicio (~800 órdenes), día por día según el calendario (`server/db/seed-calendar.ts`): festivos de Colombia, quincena, Halloween, partidos y la promo de cada día.
- Los IDs y los tokens QR de la demo son estables: la lista sale de `GET /api/tables` (campo `qrToken`) y la página es `/carta/<qrToken>`.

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
| `pnpm db:dev-roles` | Habilita `restaurante_platform` en un volumen local ya existente (solo `127.0.0.1`) |
| `pnpm platform:user` | Crea o administra usuarios del panel `/plataforma` (ver [Panel del proveedor](#panel-del-proveedor-plataforma-despliegue-y-operación)) |
| `pnpm tenant:create` | Alta de un bar con enlace de activación de 48 h |
| `pnpm tenant:modules` | Muestra o cambia los módulos del plan de un bar |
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
tests/         RLS, porciones concurrentes, idempotencia, caja, recogida y notas, cortesías y barra, permisos, unitarios
```

- **Multi-tenant**: `tenant_id` en todas las tablas, FKs y UNIQUE compuestos con `tenant_id`, RLS `ENABLE` + `FORCE` con política por `current_setting('app.tenant_id')`. La app se conecta con `restaurante_app` (sin ownership ni BYPASSRLS); las migraciones, con el dueño. Cada request abre una transacción con `withTenant(tenantId, fn)`, que hace `set_config('app.tenant_id', $1, true)`.
- **Tiempo real**: cada cambio escribe en `order_events` (seq por tenant, sin huecos ni desorden: se asigna con un contador bloqueado al final de la transacción) y hace `pg_notify` con IDs. Un listener con conexión propia reparte por SSE en `GET /api/stream?channels=…`, con replay por `Last-Event-ID` o `GET /api/events?after=`.
- **Porciones**: se descuentan al enviar a cocina, con `SELECT … FOR UPDATE` de los productos en orden de id; un ítem sin disponibilidad queda `rejected_sold_out`.
- **Cortesía** (migración 0008): columnas `comp_reason`, `comp_note`, `comp_by`, `comp_at`, `comp_value` en `order_items`. La línea queda con `line_total` y `tax_amount` en 0 (así total, INC, partes iguales, puestos y documento POS cuadran sin casos especiales) y el precio original sigue en los snapshots; `comp_value` guarda el valor de carta para el reporte. Un `CHECK` exige la cortesía completa.
- **Cuentas en barra** (0008): canal `barra` con `orders.tab_name` obligatorio (solo en barra), índice único por nombre entre las abiertas.
- **Estados del ítem**: `draft → sent → picked_up` (más `void` y `rejected_sold_out`). El rol `cocina` solo lee; un test recorre los handlers y falla si alguna escritura admite a `cocina`.
- **Recordatorio**: un intervalo de 1 min (plugin `realtime`) emite `pickup.overdue` una vez por ítem enviado que pasa `kitchenThresholds.lateMin` sin recoger; `GET /api/pickups/pending` da la lista.
- **Dinero** en enteros COP, precios con INC incluido, snapshots de nombre, precio e impuesto por línea. Nada se borra: se anula con motivo. `payments`, `payment_allocations`, `fiscal_documents`, `cash_movements` y `order_events` son de solo inserción para el rol de la app (migración 0005: sin `UPDATE`/`DELETE`, salvo marcar el reverso de un pago); el reinicio de demo los borra con la función `app_reset_append_only()`, que solo actúa sobre el tenant `demo`. `CHECK` en BD para montos y cantidades.
- **Seguridad**: login por `userId` + PIN con freno persistente por usuario e IP (`login_throttle`, backoff exponencial); sesión revocable (`users.session_version` comprobada en cada petición); cabeceras de seguridad en todas las respuestas y CSP en producción (`nuxt.config.ts`); stream público del QR con replay acotado, cupo de conexiones y eventos sin actor.

## Variables de entorno

Ver [`.env.example`](.env.example). `DATABASE_URL_LISTEN` es opcional: en producción con pooler (Neon), apúntala a la conexión directa porque LISTEN no funciona detrás de pgBouncer en modo transacción.

Producción (Render + Neon, mismo patrón de `gestion-glosas`; paso a paso en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md) y `render.yaml`). El arranque en producción aborta nombrando las variables que falten (`server/plugins/00-env-check.ts`):

- `NUXT_DEMO_MODE`: se lee en **runtime**; déjala en `false` salvo en el servicio de la demo comercial. Un build hecho con `DEMO_MODE=true` ya no la activa.
- `NUXT_TRUSTED_PROXY_HOPS=1` en Render (un proxy delante): el freno de login toma la IP real del final de `X-Forwarded-For`. Con `0` se usa la IP del socket.
- Las migraciones de producción corren solo con el workflow **«Migrar producción»** (`.github/workflows/migrate.yml`): se lanza a mano en Actions con el commit a migrar, espera la aprobación del environment `production` y usa el secreto `DATABASE_URL_OWNER` (rol dueño). Nunca `pnpm db:migrate` contra Neon desde un portátil (a diferencia de `gestion-glosas`, que sí lo hace).
- Configuración única en GitHub: Settings › Environments › `production` con revisores obligatorios y el secreto `DATABASE_URL_OWNER`. En Neon, la migración 0001 crea `restaurante_app` como `NOLOGIN`: dale `LOGIN` y una clave desde el panel de Neon o un paso de despliegue revisado (`ALTER ROLE restaurante_app LOGIN PASSWORD …`) y usa ese rol en `DATABASE_URL`.
- Postgres local escucha solo en `127.0.0.1:5442`. Si tu contenedor se creó antes de ese cambio, recréalo (`docker compose up -d --force-recreate postgres`; el volumen se conserva).

## Panel del proveedor (`/plataforma`): despliegue y operación

Panel de Otra Ronda para dar de alta bares, activar módulos, ver estado de cuenta y cobros. Tiene auth propia (contraseña + 2FA TOTP), sesiones aparte de las del bar y un rol de Postgres aparte. Lo que cruza bares va solo por las funciones `platform_*_overview()` (conteos, fechas y banderas, nunca filas de negocio); el resto de las tablas de bares lo lee el rol bajo RLS.

**Meses gratis:** los primeros 2 meses son gratis desde la activación (fundador: 3). El primer cobro es el primer corte después de eso (activado el 5 de noviembre con corte el 5 → primer cobro el 5 de enero). La instalación se cobra aparte. `platform.accounts.billing_starts_on` la fija el canje del enlace de activación; el panel la muestra y la puede editar, y no se generan cobros antes de esa fecha ni para bares sin activar.

### Base de datos y rol `restaurante_platform`

- Es un rol con `LOGIN`, sin superusuario, sin `BYPASSRLS` y que **no es dueño** de nada: las políticas RLS le aplican igual que a `restaurante_app`. Sus permisos son mínimos: lectura de las tablas de bares, escritura solo donde el proveedor aprovisiona un bar, y todo el esquema `platform` (cuentas, cobros, lista de precios, usuarios y sesiones del panel, auditoría). La app (`restaurante_app`) no tiene acceso al esquema `platform`.
- **Los GRANTs los aplica la migración** `server/db/migrations/0012_plataforma.sql`, que corre con el rol dueño (`DATABASE_URL_OWNER`). Si el rol no existe, la migración lo crea como `NOLOGIN` (mismo patrón de 0001 con `restaurante_app`). `docker/postgres-init.sql` solo lo crea con `LOGIN` y clave de desarrollo en volúmenes nuevos; en un volumen que ya existía, `pnpm db:dev-roles` (solo contra `127.0.0.1`/`localhost`).
- **En producción los cambios de esquema, los GRANTs y las migraciones van solo por el workflow «Migrar producción» (o una migración nueva que él aplique), nunca a mano.** Eso incluye dar `LOGIN` y clave al rol.
- **Neon**, siguiendo el patrón de [`../gestion-glosas/DESPLIEGUE.md`](../gestion-glosas/DESPLIEGUE.md) (§1 Neon, §2 R2, §4 Render):
  1. Corre `pnpm db:migrate` con `DATABASE_URL_OWNER` en el paso de despliegue. Crea `restaurante_platform` como `NOLOGIN` y le da sus GRANTs.
  2. En un paso de despliegue revisado (o desde el panel de Neon), habilita el rol: `ALTER ROLE restaurante_platform LOGIN PASSWORD …`, con una clave generada y guardada solo en el gestor de secretos. No le des `SUPERUSER`, `BYPASSRLS` ni propiedad de tablas.
  3. Pon en el servicio `DATABASE_URL_PLATFORM` con la cadena de ese rol. Usa la cadena *pooled* de Neon, con `?sslmode=require`.
  4. No corras `pnpm db:seed` contra producción: reinicia datos de demo.

### Variables de entorno nuevas

Solo nombres; los valores van en el gestor de secretos de Render, nunca en el repo. Plantilla en [`.env.example`](.env.example).

| Variable | Para qué | Notas |
|---|---|---|
| `DATABASE_URL_PLATFORM` | Conexión del rol `restaurante_platform` | Obligatoria para `/plataforma`, `pnpm platform:user`, `pnpm tenant:create` y `pnpm tenant:modules` |
| `NUXT_PLATFORM_SECRET_KEY` | Cifra el secreto TOTP de los usuarios del panel | 32 bytes en base64: `openssl rand -base64 32`. Si la cambias, los 2FA ya enrolados dejan de abrir: hay que correr `--reset-2fa` a cada usuario |
| `NUXT_S3_ENDPOINT` | Endpoint de R2: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` | Se lee en runtime |
| `NUXT_S3_BUCKET` | Bucket de los logos | |
| `NUXT_S3_ACCESS_KEY_ID`, `NUXT_S3_SECRET_ACCESS_KEY` | Llaves de R2 con permiso solo sobre ese bucket | |
| `NUXT_S3_REGION` | `auto` en R2 | |
| `NUXT_PUBLIC_SITE_URL` | Dominio de la landing (canonical, `og:url`, `og:image`) | Por defecto `https://otraronda.co` |
| `NUXT_PUBLIC_CONTACT_WHATSAPP` | WhatsApp de contacto: solo dígitos con indicativo (`wa.me/<número>`) | |
| `NUXT_PUBLIC_CONTACT_EMAIL` | Correo de contacto | Vacío = la landing no muestra la línea del correo |

- **Logos en R2.** En desarrollo, con las `NUXT_S3_*` vacías, los logos van a `.data/uploads`. En producción son obligatorias: sin ellas subir un logo falla con un error claro (el disco de Render es efímero; nunca cae a disco en silencio).
- Las `NUXT_PUBLIC_*` y `NUXT_S3_*` se leen en runtime, no en el build.
- Para agregar a un `.env` existente las claves nuevas de `.env.example` sin tocar las que ya tiene: `node scripts/setup-env.mjs --add-missing` (imprime los nombres agregados, nunca los valores). Genera `NUXT_PLATFORM_SECRET_KEY` sola.

### Primer usuario del panel

```bash
pnpm platform:user --email tu@correo.co --name "Tu nombre"   # pide la contraseña (mín. 12 caracteres) por stdin, sin eco
```

La contraseña nunca va por argumento ni se imprime. En el primer ingreso a `/plataforma/entrar` se configura el 2FA (QR + códigos de recuperación, que se muestran una sola vez). Mantenimiento de un usuario existente:

| Comando | Efecto |
|---|---|
| `pnpm platform:user --email … --reset-2fa` | Borra el 2FA y los códigos de recuperación, reinicia el contador de fallos y cierra sus sesiones; reenrola en el próximo ingreso |
| `pnpm platform:user --email … --disable` | Desactiva al usuario y cierra sus sesiones |
| `pnpm platform:user --email … --enable` | Lo reactiva |

### Alta de un bar

Desde `/plataforma/bares/nuevo`, o por terminal:

```bash
pnpm tenant:create --slug mi-bar --name "Mi Bar" --stations barra|cocina|ambas \
  [--tables 8] [--cashier] [--qr-ordering] [--no-public-menu] \
  [--kind pago|fundador|demo] [--price <cop>] [--cut-day <1-28>] [--base <url>]
```

Crea el bar, local, piso, mesas con QR, estaciones y la cuenta del proveedor, **sin usuarios ni productos**, y imprime un **enlace de activación** `/activar/<token>` de un solo uso que **vence en 48 h**. El dueño crea ahí su nombre y su PIN, y ese mismo paso autoriza su primer dispositivo; después entra a `/admin/bienvenida` y carga la carta (también por CSV). El enlace se ve una sola vez (no se guarda, solo su huella): si se pierde, se genera otro desde el panel. `--base` es el origen con el que se arma el enlace (por defecto `http://localhost:3210`; en producción pasa el dominio real). Ya no existe `--admin-pin`. Si el slug existe, aborta sin tocar nada.

**Módulos del plan** (`tenants.modules`: `cashier`, `qrOrdering`, `publicMenu`): solo el proveedor, desde la pestaña «Plan y cobro» de `/plataforma/bares/<slug>` o con `pnpm tenant:modules --slug mi-bar [--cashier on|off] [--qr-ordering on|off] [--public-menu on|off]` (sin flags solo muestra el estado). El admin del bar los ve en Ajustes, en solo lectura.

### Estados de cuenta

`Al día` (`active`), `Debe` (`past_due`) y `Pausado` (`suspended`); los cambia solo el proveedor desde la pestaña «Estado» del bar y queda en la auditoría. `Debe` solo muestra un aviso al admin del bar. `Pausado` muestra un aviso a todos y bloquea lo que vende (pedidos nuevos y pedidos QR, con 423 `tenant_suspended`, y el stream público de la mesa); sigue permitido cobrar, cerrar, anular y recoger lo que ya estaba abierto, y el admin sigue configurando (carta, usuarios, mesas, categorías, marca). La carta pública y la del QR dejan de estar disponibles. A la mesera el mapa le deshabilita abrir mesa con el motivo.

**Carta por QR de mesa (decisión).** El QR impreso de una mesa abre siempre la carta en solo lectura, en todos los planes, aunque el bar no tenga `publicMenu` (la carta pública `/m/<slug>`); pedir sí depende de `qrOrdering`. Es la misma carta que ya está en la mesa.

**Marca y kit de Comal Azul.** `settings.brand.kit = 'comal'` (isotipo y tipografía del repo) es una bandera explícita, la ponen la semilla y la migración `0016`; el admin del bar no puede escribirla (403 `brand_kit_platform_only`) y su logo solo puede ser el que sube él mismo desde Admin › Marca. Sin bar resuelto (`/activar/<token>`, `?tenant=` inexistente, equipo sin autorizar) las pantallas usan la marca neutra de Otra Ronda.

### Landing

`/` muestra la landing de Otra Ronda a quien no tiene sesión ni cookie de equipo; un navegador autorizado como equipo de un bar va a `/login`, y con sesión abierta va a su pantalla de rol. Las imágenes de `public/landing/` (incluida la OG de 1200×630) se regeneran con `node scripts/landing-images.mjs`, a partir de capturas con datos ficticios que no se versionan.

### Riesgos aceptados

Los de seguridad del panel (enrolamiento del 2FA solo con contraseña, CSP con `'unsafe-inline'`) y los PIN triviales están en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md) §7. Despliegue, roles, R2 y simulacro de restore, en ese mismo documento.

- **Cuenta bloqueada del panel sin aviso en el login.** El login responde siempre el mismo 401 `invalid_credentials` (correo inexistente, inactivo, contraseña mala o cuenta frenada), para no enumerar cuentas. Un operador frenado no ve el motivo: espera el bloqueo (máx. 60 min) o corre `pnpm platform:user --reset-2fa`. El 429 `account_locked` solo sale en el segundo factor, que ya exige haber pasado la contraseña.
- **El contador de fallos no decae con el tiempo.** `platform.users.failed_logins` no guarda cuándo fue el último fallo. Hay 5 fallos libres; del sexto en adelante bloquea 60 s, 2 min, 4 min… con tope de 60 min, y el contador sigue subiendo. Se reinicia solo con un segundo factor correcto (código TOTP o de recuperación), con la confirmación del enrolamiento, con la contraseña correcta **solo si la cuenta aún no tiene 2FA**, o con `pnpm platform:user --reset-2fa`. En una cuenta con 2FA, acertar la contraseña no lo reinicia a propósito (si lo hiciera, quien la conozca podría adivinar el TOTP en rondas de 5 intentos). No hay un comando de desbloqueo aparte.
- **Logos huérfanos en R2.** Al reemplazar o quitar un logo, el archivo anterior puede quedar en el bucket sin referencia.
- **Límite de pedidos QR en memoria por instancia.** Con varias instancias, limita en el proxy.
- **Escritura en un GET.** `GET /api/platform/charges` genera las filas de cobro del mes que falten (`ensureCharges`, idempotente) y luego lista.
