# Propuesta — Sistema de atención para restaurante (demo)

> Estado: **borrador para aprobación** · 2026-11-01
> Investigación completa con fuentes en `docs/investigacion/` (01 panorama de software, 02 operación y flujo, 03 Colombia y arquitectura).

## 1. Contexto y decisiones cerradas

Restaurante pequeño en Colombia (≤10 mesas, una cocina), hoy en papel y caja manual. Servicio a la mesa con meseras + para llevar/mostrador. Sin domicilios propios; apps (Rappi/DiDi) sin confirmar.

| Tema | Decisión |
|---|---|
| Tipo de entrega | Demo con flujo real end-to-end (backend, BD y tiempo real), datos ficticios |
| Presentación | Todo desde **una sola pantalla**: modo presentación con los roles lado a lado |
| Stack | Nuxt 4 full-stack (Nitro) + Drizzle + Postgres, patrón `gestion-glosas` |
| SaaS | Multi-tenant desde el modelo de datos, sin registro ni facturación de suscripciones |
| Marca | La del restaurante, configurable por tenant; provisional mientras llega el material |
| Menú QR | Solo consulta (la mesera registra el pedido). Pedido/pago desde la mesa: fase posterior |
| Módulos | Núcleo (QR, mesera, cocina, agotados) + caja y cierre + dashboard + admin de carta + factura POS DIAN simulada |
| Propina | Opcional por tenant; si está activa, el reporte muestra el total, no por mesera |

## 2. Lo que dice el mercado (resumen)

- **Internacionales** (Toast, Square, Lightspeed, TouchBistro) no sirven en Colombia: no procesan pagos aquí ni emiten documentos DIAN.
- **Locales** (Fudo, Loggro, Toteat, Siigo Gastrobar, Vendty, Poster) cubren el flujo, pero con precio "desde" que se infla por módulos: KDS, mesas, usuarios y Rappi se cobran aparte, y Toteat cobra además 0,5–0,7 % de las ventas.
- **Loyverse** es gratis y tiene KDS, pero no emite documentos DIAN y es débil sin internet.
- **QR:** la mayoría de clientes prefiere la carta física, y la SIC exige carta física visible desde 2022. El QR complementa, no reemplaza.

### Falencias reales → cómo respondemos

| Queja recurrente (fuente en 01/02) | Nuestra respuesta |
|---|---|
| Sin internet se pierden ventas o se duplican comandas (Square, Loggro) | Cola local con clave de idempotencia: reenviar nunca duplica. Camino abierto a un nodo local en el restaurante |
| La app de mesero se cierra o caduca la sesión (Siigo 2,2/5, Fudo) | App web instalable con sesión por PIN que no expira en servicio; pedido en ≤3 toques |
| Agotados que se enteran tarde | Cocina marca agotado en su pantalla y desaparece **al instante** del celular de la mesera y del QR; contador "quedan N" |
| Actualizaciones que rompen el día pico | (Producción) despliegues fuera de horario y con rollback |
| Reportes pobres, la caja no cuadra | Arqueo por medio de pago (efectivo, datáfono, Nequi, Daviplata, Bre-B) y dashboard del día en vivo |
| Hardware atado al proveedor | Corre en navegador: celular Android, TV con mini PC, impresora ESC/POS genérica |
| Precios escondidos y lock-in (FTC vs Toast, oct-2026) | (Si llega a SaaS) precio plano en COP, exportar datos, cancelar en un clic |
| Hecho por gente que no conoce la cocina | Pantalla de cocina diseñada con las prácticas de KDS profesionales (ver §4.2) |

## 3. Alcance de la demo

**Entra:** QR de consulta · app mesera · pantalla de cocina · agotados · caja y cierre · dashboard de ventas · admin de carta · factura POS simulada · modo presentación · marca configurable.

**No entra (y por qué):**
- Pedido y pago del cliente desde el QR: el canal principal en Colombia es el mesero; se decide después de ver la demo.
- Integración real con datáfono o billeteras: Bold API está en beta y Nequi exige contrato por comercio. En la demo los pagos solo se registran.
- Transmisión DIAN real: requiere un proveedor tecnológico (por cotizar). Se deja la interfaz lista.
- Inventario por receta: en negocios pequeños se desactualiza y marca falsos agotados.
- Servidor local offline, domicilios, Rappi, multi-sede, registro SaaS.

## 4. Experiencia por rol

### 4.1 Mesera (celular, app instalable)
- Mapa de mesas con estado: libre, ocupada, pedido en cocina, listo para servir, pidió la cuenta.
- Tomar el pedido: búsqueda con 2 letras o categorías, **modificadores obligatorios** ("término") exigidos en el momento, puesto/comensal y tiempo (entrada/fuerte).
- **Observaciones del cliente**: notas rápidas predefinidas en un toque ("sin cebolla", "salsa aparte"), texto libre, **campo de alergia aparte** y nota general del pedido ("cliente con afán").
- Los platos agotados salen grises y no se pueden pedir; los de porciones muestran "quedan N".
- Confirmación grande de mesa antes de enviar.
- Marca **"recogido"** al llevarse los platos del pase (por plato o todo el ticket). Recordatorio: "mesa 4 lleva 25 min sin recoger".
- **Marca agotados** en un toque (también la caja). Las porciones contadas se agotan solas al llegar a 0; los agotados se reinician al día siguiente.
- Pedidos para llevar sin mesa.

### 4.2 Cocina (TV, **solo lectura, cero clics**) — decisión 2026-11-01
- La cocina no toca nada: ve, cocina y entrega. Hardware: TV + stick o mini PC en modo kiosko, sin teclado.
- Los tickets aparecen cuando la mesera envía y salen cuando la **mesera marca "recogido"** (por plato o ticket completo). Un ticket parcial se encoge.
- Columnas tipo periódico en orden de llegada, con color, icono y trama por antigüedad (umbrales configurables). Si no caben, se compactan o paginan solos.
- **Notas y modificadores más grandes que el nombre del plato**; **alergias en bloque rojo con icono**; nota general de la orden en la cabecera.
- Panel fijo **all-day**: total vivo por plato ("6 al pastor, 2 sin cebolla").
- Sin aviso de "listo": la cocina canta el pedido como hoy. Costo asumido: el tiempo medido es "enviado → recogido".

### 4.3 Cliente (QR en la mesa)
- Carta con fotos, descripción y alérgenos; los platos agotados se ven marcados en vivo, no ocultos.
- Sin registro ni datos personales (SIC). Avisos legales de propina si aplica.

### 4.4 Caja
- Cobro por orden o **dividido** (por puesto, por ítem o en partes iguales); pagos mixtos por medio de pago con referencia.
- Propina voluntaria (si está activa): selector neutral 10 % / otro / no, nunca preseleccionado, fuera de la base del INC.
- Genera el **documento equivalente POS** simulado: INC 8 % discriminado, consecutivo, CUDE ficticio y QR. Se descarga e imprime.
- Turno de caja: apertura con base, entradas y salidas, cierre con arqueo (esperado vs contado y diferencia).

### 4.5 Dashboard (dueño)
- Hoy en vivo: ventas, número de órdenes, ticket promedio, platos más vendidos, ventas por hora, por medio de pago y por canal (mesa/llevar), propinas totales.
- Tiempos de cocina: promedio por plato y órdenes que pasaron del umbral.
- Comparativo contra días anteriores con datos sembrados.

### 4.6 Admin de carta
- Categorías, platos (precio, foto, estación, impuesto), grupos de modificadores (mínimo/máximo, recargos), mesas y QR por mesa, usuarios con PIN por rol, marca (nombre, logo, colores) y ajustes (propina, umbrales de cocina).

### 4.7 Modo presentación (una pantalla)
- Una ruta `/demo` con tres marcos que corren la app real: celular de mesera, TV de cocina 16:9 y celular del cliente con el QR. Debajo, pestañas de caja y dashboard.
- Guion sugerido: la mesera pide con una alergia → aparece en cocina con la alergia en rojo → la mesera marca un plato agotado → desaparece del QR → la mesera marca recogido → sale de la TV → caja cobra dividido → factura POS → el dashboard sube.
- Botón "reiniciar demo" que restaura los datos sembrados.

## 5. Arquitectura

- **Un repo Nuxt 4**: páginas por rol + API en Nitro + Drizzle. Postgres local en Docker; Neon cuando se despliegue.
- **Multi-tenant**: `tenant_id` en todas las tablas (también las hijas), llaves foráneas y `UNIQUE` compuestos, **RLS con `FORCE`**, rol de app sin BYPASSRLS, `set_config('app.tenant_id', …, true)` por transacción y tests de aislamiento.
- **Tiempo real**: cada cambio escribe en `order_events` (secuencia por tenant) + `pg_notify` solo con IDs. La API reparte por **SSE** por canal (estación, mesera, QR, dashboard). Al reconectar, el cliente pide `GET /events?after=seq` y no se pierde nada.
- **Tolerancia a cortes**: carta, mesas y agotados en caché local; los pedidos de la mesera van a una cola con UUIDv7 + clave de idempotencia. El servidor decide: un plato que se agotó mientras la mesera estaba sin conexión vuelve como `rejected_sold_out`. Cobro, cierre y factura solo en línea.
- **Fiscal**: interfaz `FiscalProvider` con implementación `SimulatedProvider`. El proveedor real (Alegra u otro con endpoint POS) se conecta después sin tocar caja.
- **Dinero en enteros (COP)**; cada línea guarda copia de nombre, precio e impuesto; nada se borra, se anula con motivo.
- **Modelo de datos**: `docs/investigacion/03-colombia-arquitectura.md` §3.4, con estos ajustes:
  - `products.portions_left` (nullable) para el contador de porciones.
  - `tenants.settings` con marca, propina activa y umbrales de cocina.
  - Sin `customers`/`consents` en la demo (no se piden datos personales).
- **Dónde corre la demo**: en tu portátil (se presenta desde una pantalla), sin depender de que Render despierte. Opcional: Render Starter (USD 7) + Neon free para mandar un enlace después. El plan free de Render duerme ~50 s y corta el tiempo real.

## 6. Plan de construcción y orquestación

| Fase | Qué | Quién | Paralelo |
|---|---|---|---|
| 0 | Brief de marca provisional → `_branding/` (BRAND, TOKENS, LAYOUT, MOODBOARD) + sistema de diseño base | Opus (skill `impeccable`) | — |
| 1 | Base: repo, Docker, esquema + RLS + migraciones, semilla (carta, mesas, 30 días de ventas), auth por PIN, bus de eventos SSE, contratos de API | Opus | — |
| 2 | Mesera · Cocina + agotados · QR | 3 agentes Sonnet en worktrees separados | Sí |
| 3 | Caja + factura simulada · Dashboard · Admin de carta | 3 agentes Sonnet en worktrees | Sí |
| 4 | Modo presentación + guion + reinicio de demo | Opus | — |
| 5 | QA: enjambre de usuarios simulados contra local, revisión visual por rol, tests de aislamiento entre tenants | skill `enjambre-qa` + Opus | — |

El paralelo solo arranca cuando la fase 1 deja fijos el esquema, los contratos de API y el sistema de diseño; así los agentes no chocan. Cada fase cierra con verificación en navegador antes de seguir.

## 7. Pendientes con el cliente (no bloquean la demo)

1. Nombre, logo, colores y carta real con fotos y precios.
2. ¿Cocina por tiempos (entrada/fuerte) o todo junto? ¿Hay un bar o barra de bebidas que debería ver solo lo suyo?
3. Tickets en la hora pico y si alguien hace de "pase".
4. Celulares de las meseras (Android/iPhone) y qué tan estable es el Wi-Fi; frecuencia de cortes de internet.
5. Tipo de agotados: ¿platos del día con porciones contadas o ingredientes que se acaban?
6. Régimen tributario: ¿están obligados al POS electrónico o son no responsables (<3.500 UVT, un local)?
7. ¿Usan o quieren Rappi/DiDi? ¿Cobran propina hoy?

## 8. Riesgos

- **Normativa sin verificar en fuente oficial** (Res. DIAN 227/2025, circular SIC de propinas): un contador debe revisar antes de producción.
- **Proveedor fiscal**: varios no emiten POS electrónico (Siigo lo excluye, Factus no lo documenta). Cotizar 2–3 antes de prometer fecha.
- **Fuga entre tenants**: RLS falla en silencio; por eso hay tests de aislamiento desde la fase 1.
- **Licencias**: no copiar código AGPL (`satisfecho/pos`, `nodedr`) en un futuro SaaS cerrado; solo estudiar el modelo.
- **Expectativa**: la demo no cumple aún con DIAN ni procesa pagos reales; decirlo así al cliente.
