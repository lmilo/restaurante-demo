# Restaurante Demo

Sistema de atención para un bar o restaurante pequeño en Colombia: mesera, TV de barra y de cocina, QR de consulta, caja con documento POS simulado, dashboard y admin de carta. Multi-tenant con RLS desde el modelo de datos.

Hoy está montado como **demo de venta para Comal Azul** (@comalazul, Carrera 00 # 00-00, Medellín (dirección ficticia)): su marca, su carta y un salón de 24 mesas. **Los precios son de ejemplo** (sugeridos de mercado para un bar de centro comercial del área metropolitana, 2025–2026): el local no los publica y hay que reemplazarlos por su carta real. La marca anterior (Comal Azul, cocina mexicana) quedó en `_branding/_comal-azul/`.

## Flujo de servicio (barra y cocina cero clics)

1. La mesera toma el pedido en una mesa o en una **cuenta en barra a nombre** («Juan en la barra»): modificadores (hielo, michelada, escarchado, marca del cubetazo, media o botella), notas rápidas («Poco dulce», «Ají aparte»), texto libre, **alergia aparte**, nota general («Llegan para el partido») y, si es una promo, la línea como **cortesía**.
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

## Cómo presentar la demo a Comal Azul

> **Corre en tu portátil**, con datos ficticios. No depende de internet ni de Render (que duerme ~50 s en el plan gratis y corta el tiempo real). Los pagos solo se registran y el documento POS es simulado: no se transmite a la DIAN.

Arranque (con el repo ya instalado, ver [Arranque](#arranque) la primera vez):

```bash
docker compose up -d     # Postgres en :5442
pnpm db:migrate          # por si hay migraciones nuevas
pnpm db:seed             # datos de ejemplo limpios
pnpm dev                 # http://localhost:3210
```

0. **Antes de la reunión**: si tienes `_comal/` (material del local, no versionado), corre `node scripts/fotos-comal.mjs && pnpm db:seed` para que la carta tenga sus fotos. En un clon limpio no hay fotos: los productos salen con el placeholder de marca, sin imágenes rotas. Ten a mano las preguntas de `_comal/BRIEF.md` §6 (carta con precios, horario, mesas, promos, permiso para usar su logo).
1. Abre **http://localhost:3210/demo** en Chrome, entra con el PIN de admin **1111** y espera a que carguen los marcos (la primera vez, en `pnpm dev`, tarda unos 10 s). Si el login dice «Este dispositivo no está autorizado», corre `pnpm device:code` y escribe el código (pasa una sola vez por navegador: reiniciar la demo o correr `pnpm db:seed` no borra los dispositivos autorizados).
2. Pantalla de 1920×1080 ideal; funciona desde 1366×768. `F` o «Pantalla completa» para el proyector.
3. Sigue el guion con **Siguiente paso** (o `→`). La franja de arriba dice qué hacer y el marco resaltado dice dónde. Hazlo a mano en el marco o toca **Hacerlo por mí**. **Automático** (`A`) corre todo solo con pausas, para presentar sin manos.

| Paso | Qué pasa | Dónde |
|---|---|---|
| 1 | La mesera abre la mesa 4 y pide: 2 Comal Azul «Poco dulce», margarita escarchada con sal, 2 Budweiser en michelada y empanaditas con **alergia al maní** | Mesera |
| 2 | La TV de la barra recibe los tragos; la de la cocina, las empanaditas con «Llegan para el partido» y el bloque rojo **ALERGIA** | TV |
| 3 | Promo del martes: la Laguna azul entra **de cortesía**: va a la barra, en la cuenta vale $ 0 y queda quién la dio | Mesera |
| 4 | Se acabó la fruta: la mesera agota el mojito tropical (la TV avisa quién) | Mesera |
| 5 | La carta QR lo marca «Agotado hoy» al instante, sin recargar | Cliente |
| 6 | La mesera recoge los Comal Azul: el ticket de la barra se encoge | Mesera |
| 7 | Recoge el resto: los tickets salen de las TV | Mesera |
| 8 | La mesa pide la cuenta: caja la ve primero, con la cortesía aparte | Mesera → Caja |
| 9 | Caja cobra en 2 partes iguales: efectivo con propina 10 % y Nequi (la cortesía no entra en las partes) | Caja |
| 10 | Documento POS simulado: INC 8 %, la Laguna azul como cortesía en $ 0, consecutivo, CUDE y QR | Caja |
| 11 | El dashboard sube: ventas, ticket promedio, tiempos y **cortesías de hoy** | Dashboard |

**Qué mostrar a mano después del guion** (lo que más le pega a un bar de fútbol):

- **Cuenta en barra**: en la mesera, «En barra» › nombre («Juan en la barra») › pide un cubetazo. Sale en la sección Barra del mapa, en la TV con su nombre y en caja como «Barra · Juan en la barra».
- **Otra ronda**: en una mesa con todo recogido, «Otra ronda» repite las bebidas del último envío; ajusta y envía.
- **Cortesía después de pedir**: el icono de regalo en cualquier línea (mesera o caja) y «Cerrar sin cobro» cuando toda la cuenta es cortesía.
- **Promos reales del local** (brief §3): lunes de malteada (+ soda gratis), martes de margarita (+ Laguna azul), miércoles de cubetazo (+ 2 cervezas o empanaditas). Hoy se registran como cortesía con motivo «Promo del día»; reglas automáticas por día y hora quedan para una fase siguiente.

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

- Marca **Comal Azul** (`_branding/`): logo SVG propio en `public/brand/`, colores en `tenants.settings.brand` (selva `#1E4A2A`, hawai oscuro `#1F6E8C`, pola `#F7CA50`), umbrales de barra y cocina 6/12 min.
- 41 productos en 10 categorías (cócteles de la casa, cervezas, cubetazos, licores, sangrías, malteadas con licor, para picar, sodas saborizadas, jugos y limonadas, bebidas calientes), tomados de su carta e Instagram. **Precios sugeridos de mercado, de ejemplo**, con INC 8 % incluido.
- Estaciones **Barra** (principal: todo lo de tomar) y **Cocina** (lo de picar).
- Modificadores de bar: hielo, escarchado (sal, tajín, azúcar), cerveza sola / limón y sal / michelada (+$ 3.000), marca del cubetazo (Heineken +$ 12.000, Corona +$ 22.000), media o botella (+$ 55.000), acompañantes, jugo en agua o en leche, chorizo jalapeño o casero, sangría copa o jarra, sabor de la soda (los 4 sabores son de ejemplo).
- 20 notas rápidas («Poco dulce», «Bien fría», «Destapar en la mesa», «Ají aparte», «Bien doraditas», «Sin azúcar»…).
- Porciones contadas: empanaditas (24) y el **cubetazo del partido** (10, «Del día», hasta agotar).
- **Fotos**: `node scripts/fotos-comal.mjs` recorta 16 fotos de producto desde `_comal/ig/` a `public/fotos/comal/` (con miniaturas). Ninguna de las dos carpetas se versiona (`.git/info/exclude`): son material del local. La semilla solo asigna la foto si el archivo existe; **en un clon limpio salen placeholders de marca**. Las fotos viejas de `public/menu/` (Comal Azul) ya no se usan.
- Un salón de **24 mesas** con QR cada una (redondas de 2–4 y algunas cuadradas; las 12 y 18 de 6).
- Llave Bre-B ficticia `@comalazul`. Razón social y NIT del documento POS: de ejemplo.
- 31 días de historial de bar hasta el momento del reinicio (~900 órdenes), día por día según el calendario (`server/db/seed-calendar.ts`): festivos de Colombia y domingos de puente, quincena, Halloween, partidos de Nacional y la promo de cada día (lunes malteada, martes margarita, miércoles cubetazo, cortesía del partido). El horario cambia por día (domingo y festivo desde las 12, viernes, sábado y víspera de festivo hasta medianoche), entre semana floja atiende una sola mesera y las mesas no se cruzan. Pagos, turnos cerrados con arqueo y documentos POS. Hoy quedan abiertas las cuentas que siguen en curso a esa hora (menos las mesas 3 y 4, que usan el smoke y el guion de /demo) y el turno de caja de hoy.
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
| `node scripts/fotos-comal.mjs` | Recorta las fotos de producto de Comal Azul desde `_comal/ig/` (solo en local; luego `pnpm db:seed`) |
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

Producción (Render + Neon, mismo patrón de `gestion-glosas`):

- `NUXT_DEMO_MODE`: se lee en **runtime**; déjala en `false` salvo en el servicio de la demo comercial. Un build hecho con `DEMO_MODE=true` ya no la activa.
- `NUXT_TRUSTED_PROXY_HOPS=1` en Render (un proxy delante): el freno de login toma la IP real del final de `X-Forwarded-For`. Con `0` se usa la IP del socket.
- `pnpm db:migrate` corre con el rol dueño (`DATABASE_URL_OWNER`) en el paso de despliegue, nunca a mano. En Neon, la migración 0001 crea `restaurante_app` como `NOLOGIN`: dale `LOGIN` y una clave desde el panel de Neon o un paso de despliegue revisado (`ALTER ROLE restaurante_app LOGIN PASSWORD …`) y usa ese rol en `DATABASE_URL`.
- Postgres local escucha solo en `127.0.0.1:5442`. Si tu contenedor se creó antes de ese cambio, recréalo (`docker compose up -d --force-recreate postgres`; el volumen se conserva).
