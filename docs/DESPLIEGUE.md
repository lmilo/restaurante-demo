# Despliegue de Otra Ronda

Sigue el patrón de [`../gestion-glosas/DESPLIEGUE.md`](../../gestion-glosas/DESPLIEGUE.md) y su [`render.yaml`](../../gestion-glosas/render.yaml): **Render** para la app, **Neon** para Postgres y **Cloudflare R2** para archivos. La diferencia deliberada: aquí las migraciones **no** se corren desde un portátil, solo por el workflow «Migrar producción».

El `render.yaml` de este repo declara el servicio. Todas las variables van por **nombre**; los valores viven solo en el panel de Render y en los secretos de GitHub, nunca en el repo, en logs ni en chats.

| Pieza | Servicio | Nota |
|---|---|---|
| Aplicación | Render, servicio web `otra-ronda` (Node, sin Docker) | Build `corepack enable && pnpm install --frozen-lockfile && pnpm build`, start `node .output/server/index.mjs` |
| Base de datos | Neon (Postgres 16, región AWS `us-west-2`, junto a Render `oregon`) | PITR, ver §3 |
| Logos | Cloudflare R2 | Bucket privado, ver §4 |
| Esquema y GRANTs | GitHub Actions, workflow «Migrar producción» | Única vía, ver §6 |

> **Render free duerme.** Con el plan `free` el servicio se duerme tras ~15 min sin tráfico y la siguiente petición tarda **cerca de 50 s**. Avísalo al compartir enlaces. Una cocina o una barra reales no pueden depender de eso: para un bar en operación pasa a un plan de pago (siempre encendido). El health check no evita la suspensión.

## 1. Variables del servicio

Plantilla en [`.env.example`](../.env.example). En producción el arranque **aborta** si falta o es inválida alguna de estas (`server/plugins/00-env-check.ts`; el mensaje nombra la variable y el motivo, nunca el valor):

| Variable | Requisito |
|---|---|
| `DATABASE_URL` | Rol `restaurante_app`, cadena *pooled* con `?sslmode=require` |
| `DATABASE_URL_PLATFORM` | Rol `restaurante_platform`, *pooled* |
| `NUXT_SESSION_PASSWORD` | 32 o más caracteres (Render la genera) |
| `NUXT_PLATFORM_SECRET_KEY` | 32 bytes en base64 (`openssl rand -base64 32`) |
| `NUXT_TRUSTED_PROXY_HOPS` | Entero >= 1 (`1` en Render). Con `0` todos los clientes comparten el contador de frenos |
| `NUXT_S3_ENDPOINT`, `NUXT_S3_BUCKET`, `NUXT_S3_ACCESS_KEY_ID`, `NUXT_S3_SECRET_ACCESS_KEY` | Las cuatro (R2) |
| `NUXT_PUBLIC_SITE_URL` | URL `https://` de la landing (canonical y `og:*`) |

Opcionales: `DATABASE_URL_LISTEN` (conexión **directa** de `restaurante_app`, no pooled: LISTEN/NOTIFY no funciona detrás de pgBouncer; si falta usa `DATABASE_URL`), `NUXT_S3_REGION` (`auto`), `NUXT_DEMO_MODE` (`false`), `NUXT_PUBLIC_CONTACT_WHATSAPP`, `NUXT_PUBLIC_CONTACT_EMAIL`, `DEFAULT_TENANT_SLUG`, `LOG_LEVEL` (`debug|info|warn|error`).

El build no corre la validación (no hay variables de runtime en el build), y el CI ejecuta `pnpm build` sin ellas.

## 2. Roles de Postgres y cómo se crean

| Rol | Para qué | Cómo nace |
|---|---|---|
| Dueño (el de Neon, p. ej. `neondb_owner`) | Migraciones y DDL. Nunca lo usa la app | Lo crea Neon con el proyecto. Su cadena es el secreto `DATABASE_URL_OWNER` del environment `production` de GitHub |
| `restaurante_app` | La app. Sin dueño de tablas, sin `BYPASSRLS`: RLS le aplica | La migración `0001` lo crea `NOLOGIN` |
| `restaurante_platform` | Panel del proveedor. Sin `BYPASSRLS`, no dueño; esquema `platform` aislado por GRANTs | La migración `0012` lo crea `NOLOGIN` y le da sus GRANTs |

Habilitar el login de `restaurante_app` y `restaurante_platform` (`LOGIN` + clave) **no** se hace a mano contra producción: es un paso de despliegue revisado, o desde la consola de Neon como acto del propietario del proyecto, con claves generadas y guardadas solo en el gestor de secretos. Nunca `SUPERUSER`, `BYPASSRLS` ni propiedad de tablas. Los GRANTs vienen solo de migraciones (p. ej. `0012_plataforma.sql`, `0014_…`).

No corras `pnpm db:seed` contra producción: reinicia datos de demostración.

## 3. Neon: PITR y simulacro de restore

**Retención.** El historial de PITR de Neon depende del plan: en el gratuito es de **6 horas**, en planes de pago se configura (hasta 7 días en Launch y 30 en Scale). Con datos reales de un bar eso no basta con el plan gratuito: un error que se descubre al día siguiente no se puede deshacer. Antes del primer cliente de pago, sube el plan y fija la ventana a **7 días como mínimo** (Neon › Project settings › Storage › Restore window). Como respaldo adicional, un `pg_dump` semanal (patrón de `gestion-glosas` §6).

**Simulacro de restore.** Se hace **sin tocar la rama de producción**: se crea una rama, se mira y se descarta. Repítelo antes del primer cliente de pago y después cada trimestre, y anota fecha y resultado.

1. Elige el punto en el tiempo (`T`), dentro de la ventana de retención y anterior al incidente simulado (por ejemplo, hace 1 hora).
2. Neon › Branches › **Create branch**. Origen: la rama `main` (producción). Marca **Specific date and time** y fija `T`. Nómbrala `simulacro-AAAA-MM-DD`. (Con la CLI: `neon branches create --name simulacro-AAAA-MM-DD --parent main --parent-timestamp <T-en-ISO-8601>`.)
3. Copia la cadena de conexión **de esa rama** (rol de solo lectura si lo tienes; si no, el de la app). No reutilices la de producción.
4. Apunta un entorno de prueba a la rama: un servicio de Render temporal (o tu entorno local) con `DATABASE_URL` y `DATABASE_URL_PLATFORM` de la rama. **Nunca** cambies las variables del servicio de producción.
5. Verifica **solo conteos y fechas**, nunca filas de negocio. Con la cadena de la rama:
   - `select count(*) from tenants;` y `select count(*) from orders;` por tenant, comparados con los de producción a la hora `T`.
   - `select max(created_at) from orders;` debe ser anterior o igual a `T`.
   - `select count(*) from drizzle.__drizzle_migrations;` igual al de producción.
   - Abre `/api/health`: debe responder `ok` (db y listener).
6. Si algo no cuadra, anótalo como hallazgo: el restore real no se ha probado hasta que el simulacro pase.
7. **Descarta la rama** (Neon › Branches › Delete, o `neon branches delete simulacro-AAAA-MM-DD`) y el servicio temporal. Una rama olvidada consume cómputo.

Restore real (incidente): Neon › Branches › la rama de producción › **Restore** al punto `T` (conserva una copia de la rama previa), o promueve la rama restaurada y actualiza las cadenas del servicio. Lo que se restaura es la base entera: los bares pierden lo posterior a `T`.

## 4. Logos en R2

1. Cloudflare › R2 › **Create bucket** (p. ej. `otra-ronda-logos`), **privado**.
2. **Manage R2 API Tokens** › token con *Object Read & Write* limitado a ese bucket.
3. Carga en Render `NUXT_S3_ENDPOINT` (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`), `NUXT_S3_BUCKET`, `NUXT_S3_ACCESS_KEY_ID` y `NUXT_S3_SECRET_ACCESS_KEY`.
4. Activa el versionado del bucket para recuperar un logo borrado por error.

Sin las cuatro, el servicio ni arranca en producción: el disco de Render es efímero y nunca se cae a disco en silencio. Las fotos de `public/fotos/` (ignoradas por git, usadas por la semilla de Comal Azul) no se publican con este despliegue; si Comal Azul las necesita en producción, súbelas al bucket (decisión pendiente).

## 5. Render

1. **New › Blueprint**, conecta el repositorio (`lmilo`): Render lee `render.yaml`.
2. Rellena las variables `sync: false` (§1). `NUXT_SESSION_PASSWORD` la genera Render.
3. Comprueba `https://<servicio>.onrender.com/api/health`: `{ "ok": true, "db": "ok", "listener": "ok" }`. Responde **503** si cae la base o el listener de eventos (sin él barra, cocina y mesera se quedan sin tiempo real); Render marca el servicio como no saludable.
4. Los logs salen en JSON por stdout (`level`, `msg`, `time`, `scope`…). Los 5xx llevan `requestId`, método, ruta (con los tokens enmascarados) y código; nunca cuerpos, cookies, PIN ni datos de clientes.

## 6. Migraciones: solo con «Migrar producción»

Esquema, RLS, GRANTs y migraciones de producción se aplican **únicamente** con el workflow [«Migrar producción»](../.github/workflows/migrate.yml): Actions › Migrar producción › *Run workflow* con el SHA **completo** del commit (debe haber pasado CI; `actions/checkout` no resuelve un SHA corto). El environment `production` solo acepta la rama `main` y guarda el secreto `DATABASE_URL_OWNER`. Los revisores obligatorios no están disponibles en el plan gratis para repos privados: la revisión es lanzar el workflow a conciencia; si el repo pasa a un plan que los incluya, actívalos. Nunca `pnpm db:migrate` contra Neon desde un portátil.

Después de cada corrida, **lee el log del paso «Aplicar migraciones»**: las líneas `NOTICE:` informan lo que hicieron las migraciones. La `0016_kit_comal_explicito.sql` imprime `brand.kit = comal puesto en: <slugs>`; verifica que sean solo los bares esperados (Comal Azul) y no un bar de cliente.

## 7. Riesgos aceptados

Se documentan aquí (no en el README, que ya tiene su propia sección de riesgos del panel). Cada uno se revisa si cambia el contexto que lo justifica.

### I4. El 2FA del panel se enrola solo con la contraseña

- **Por qué se acepta.** El alta del usuario del panel la hace Camilo por CLI (`pnpm platform:user`) y entra de inmediato a configurar el 2FA; hoy hay uno o dos usuarios y ninguno es de terceros.
- **Riesgo residual.** Quien conozca la contraseña antes del primer ingreso legítimo puede enrolar su propio TOTP y quedarse con la cuenta.
- **Qué lo mitiga.** La contraseña (mínimo 12 caracteres) se pide por stdin y no se imprime; el login tiene freno por cuenta e IP; el enrolamiento se hace en el mismo momento del alta; `--reset-2fa` y `--disable` cierran sesiones; toda acción queda en la auditoría.
- **Cuándo deja de valer.** Si se crean usuarios del panel que no entran de inmediato, o más de un operador. Entonces: código de enrolamiento de un solo uso con vencimiento, exigido por `totp/setup`.

### I5. CSP con `script-src 'unsafe-inline'`

- **Por qué se acepta.** Nuxt escribe en línea `window.__NUXT__` (config y payload). Un nonce por petición exige `nuxt-security` y cambia el pipeline de render; el esfuerzo no compensa hoy.
- **Riesgo residual.** La CSP no frena un XSS si aparece un sink nuevo que inyecte HTML.
- **Qué lo mitiga.** Los sinks reales son pocos: un solo `v-html` con SVG local (`app/components/caja/PosReceipt.vue`) y el JSON-LD escapado. Sigue cerrado cargar scripts de otro origen, enmarcar desde fuera, enviar formularios o conexiones a terceros (`default-src 'self'`, `frame-ancestors 'self'`, `form-action 'self'`, `connect-src 'self'`, `object-src 'none'`). Las cookies son `httpOnly` y `sameSite=lax`.
- **Cuándo deja de valer.** Al añadir cualquier `v-html` con contenido que no sea del repo, o al aceptar HTML de usuarios.

### QA3-ADM-H04. PIN triviales (`0000`, `1234`…)

- **Por qué se acepta.** El PIN es de 4 dígitos por diseño: lo teclea la mesera en pleno servicio desde un aparato ya autorizado. Una lista de PIN prohibidos choca con los PIN de demostración y con la práctica del bar.
- **Riesgo residual.** Un PIN obvio se adivina en pocos intentos por quien ya tenga el aparato autorizado.
- **Qué lo mitiga.** El PIN solo funciona en un dispositivo autorizado con código de un solo uso; el freno de intentos vive en Postgres, por usuario y dispositivo, por IP y por enrolamiento; el admin desbloquea y desactiva usuarios; las acciones sensibles piden aprobación de supervisor.
- **Cuándo deja de valer.** Si un bar pide política de PIN. Entonces: lista de PIN débiles en `createUser` y en el cambio de PIN, con aviso en el diálogo de usuario.
