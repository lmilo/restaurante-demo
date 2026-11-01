# 01 — Panorama de software para restaurantes (internacional + LatAm/Colombia)

Fecha de corte: 2026-11-01. Precios tomados de páginas oficiales cuando fue posible; lo demás viene de agregadores y lo marco como tal. **"sin verificar"** = no lo pude confirmar en fuente primaria.

## Cómo se hizo y qué límites tiene

- Páginas de precios oficiales leídas: Fudo CO, Toteat CO, Loggro, Siigo POS Gastrobar, Alegra POS, Vendty, Poster, Loyverse, Lightspeed, TouchBistro, Odoo, Square (parcial).
- Toast bloqueó la lectura (403), así que sus cifras vienen de agregadores (2026).
- **Reddit no se pudo leer**: el buscador lo bloquea y Google vía Apify no devolvió hilos. **Capterra/G2 también devolvieron 403**. Para compensar usé Trustpilot (lectura directa), foros de la comunidad Square, NBC News, la demanda de la FTC contra Toast (texto primario) y **reseñas reales de Google Play Colombia** (1–2 estrellas, extraídas con Apify, costo < USD 0,10) de Fudo, Loggro Restobar, Toteat, Siigo "A la Orden" y Loyverse.
- Reseñas citadas sin nombre de autor.

---

## 1. Tabla comparativa

Leyenda: ✔ incluido · $ add-on pago · ✖ no · ? sin verificar

| Producto | Origen / presencia CO | Precio aprox. (mes) | QR menú / pedido en mesa | App mesero celular | KDS | Inventario / recetas | Fact. electrónica DIAN | Delivery (Rappi/DiDi) | Propinas / dividir cuenta | Hardware |
|---|---|---|---|---|---|---|---|---|---|---|
| **Toast** | EE. UU.; no opera en CO (?) | Starter USD 0; POS USD 69/local (agregadores); proceso ~2,49% + 15¢ | ✔ | ✔ (Toast Go, USD 409–699 + ~50/mes, agregadores) | $ | $ (xtraCHEF) | ✖ | ✖ (integraciones US) | ✔ / ✔ | **Propietario** (Android de Toast); inservible si cancelas |
| **Square for Restaurants** | EE. UU.; tarjetas solo en US, CA, AU, JP, UK, IE, FR, ES | Free / Plus / Premium (USD 49–60 Plus según fuente); KDS **USD 30/disp.** (Plus) o 20 (Premium) — oficial | ✔ | ✔ | $ | ✔ Plus | ✖ | ✖ | ✔ / ✔ | iPad/Android + hardware Square |
| **Lightspeed Restaurant** | Canadá | USD 69 / 189 / 399; KDS **USD 30/pantalla** (oficial) | ✔ | ? | $ | ✔ avanzado | ✖ | ? | ✔ / ✔ (quejas) | iPad; pagos integrados obligatorios por plan |
| **TouchBistro** | Canadá | POS desde USD 69; bundle con hardware USD 119 (oficial); add-ons "a cotizar" | $ | ✔ | $ (cotizar) | ✔ | ✖ | ? | ✔ / ✔ | iPad + servidor local |
| **Revel (Shift4)** | EE. UU. | ~USD 99/terminal, contrato 3 años, mínimo 2 terminales (agregadores) | ✔ | ✔ | ✔ | ✔ | ✖ | ? | ✔ / ✔ | iPad; implementación desde ~USD 674 |
| **SpotOn** | EE. UU. | USD 0 (proceso más caro) o ~USD 55/estación (agregadores, inconsistentes) | ✔ | ✔ | ✔ | ✔ | ✖ | ? | ✔ / ✔ | Propietario/propio |
| **Loyverse** | Global, muy usado en LatAm | **Gratis**; add-ons: empleados USD 5/empleado, inventario avanzado USD 25/tienda, historial ilimitado USD 9/tienda (oficial) | ✖ | ✔ (POS en celular) | ✔ gratis | ✔ básico | ✖ | ✖ | ? / ✔ (tickets abiertos) | El celular/tablet que tengas |
| **Odoo POS Restaurant** | Bélgica; partners en CO | One App Free USD 0 (1 app, ¿POS cuenta? sin verificar); Standard USD 8,95–11,20/usuario (oficial) | ✔ (Self-Order v19) | ✔ | ✔ (v18+, + módulos de terceros) | ✔ completo (ERP) | Módulo comunitario `l10n_co_pos_dian` | ✖ nativo | ✔ / ✔ | Cualquier navegador; IoT Box opcional |
| **Floreant / uniCenta** | Open source (Java, escritorio) | Gratis (GPL) | ✖ | ✖ | Impresora / monitor cocina | ✔ básico | ✖ | ✖ | ✔ / ✔ | PC local; mantenimiento activo sin verificar |
| **Fudo** | Argentina; opera en CO | **COP 62.900 / 118.900 / 144.900** + KDS **38.900** + Delivery apps 38.900 + Fact. elect. desde 9.000 + Mesas 12.900 (oficial, sin IVA) | ✔ (pedido en mesa desde Avanzado) | ✔ todos | $ | ✔ desde Avanzado | $ | $ (no nombra Rappi) | ✔ / ~ ("ventas por comensal" $) | Navegador / tablet |
| **Toteat** | Chile; >500 clientes en CO | **COP 139.900 + 0,7 % de ventas** / **269.900 + 0,5 %** / corporativo (oficial) | ✔ | ✔ (NFC meseros en Avanzado) | ✔ solo Avanzado | ✔ solo Avanzado | ✔ (vía Factura1) | ✔ hasta 3 / 8 apps | ? | Navegador; tiene modo offline |
| **Loggro Restobar** (absorbió PirPos) | Colombia | **COP 120.990 / 175.990 / 219.990** (oficial, sin IVA); topes de mesas (15/30) y usuarios | ✔ | ✔ | Estándar+ ("pantalla de comanda") | ✔ | ✔ con tope por plan; ilimitado desde 45.990 | Rappi $20.990/mes **+ setup 681.990** (incluido en Premium) | ? | Navegador; equipos desde COP 290.000 |
| **Siigo POS Gastrobar** | Colombia | **COP 87.494/mes (PRO)** o 241.290 (PRO+Premium), pago anual (oficial) | ? | **$ ("A la Orden" pago aparte)** | ? (FAQ dice que sí se puede) | ✔ básico / premium | ✔ (pero PRO "no incluye tiquete POS") | Rappi sin costo (fuente de terceros) | ? | Navegador + 2 impresoras |
| **Alegra POS** | Colombia | COP 25.900 / 79.900 / 139.900 / 199.900 por tope de ingresos (oficial) | ✖ | ✖ | ✖ | ✔ | ✔ fuerte | ✖ | ✖ — es POS retail, no restaurante | Navegador |
| **Vendty** | Colombia | COP 155.000 mensual o 85.000–140.000 con pago anual (oficial, página con inconsistencias) | Menú digital ✔ | ✔ | Comanda en pantalla ✔ | ✔ recetas | ✔ ilimitada | Domicilios propios ✔ | ✔ / ✔ | Navegador; **4 h offline**; versión escritorio híbrida |
| **Poster POS** | Ucrania; opera en CO con DIAN | USD 26–29 / 44–49 / 62–69 (oficial) + mesero extra USD 9 | ✔ | ✔ desde Business | ✔ desde Business | ✔ fuerte | ✔ integración DIAN | ✔ gestión (no nombra apps) | ✔ / ✔ | Tablet/PC propio |
| **Soft Restaurant** | México (National Soft) | Licencia perpetua o anual por nodos vía distribuidor; **precio CO sin verificar** | ? | ✔ comandero móvil | ✔ | ✔ | ? en CO | ? | ✔ / ✔ | PC Windows local + distribuidor |
| **Treinta** | Colombia | Essential/Pro; precio CO sin verificar | ✖ | ✖ | ✖ | ✔ básico | ? | ✖ | ✖ — app de tenderos, no restaurante | Celular |
| **Bistrosoft** | Argentina | sin verificar; foco AR/MX, no CO | ? | ? | ? | ? | ? | ? | ? | ? |
| **AESSPOS** | Colombia | COP 47.900 o gratis (Capterra) | ? | ? | ? | ✔ | ✔ | ? | ? | ? |

**Lectura rápida**: en Colombia los relevantes son **Loggro, Siigo Gastrobar, Fudo, Toteat, Vendty, Poster** (y Loyverse como gratis de entrada). Toast y Square **no operan pagos en Colombia**: sirven como referencia de producto, no como competencia directa.

---

## 2. Notas por producto

### Internacional
- **Toast**: el más completo para full-service en EE. UU. (handheld Toast Go, KDS, nómina, xtraCHEF para costos). Precio de entrada bajo, pero el costo real está en el procesamiento y el hardware propietario. **El 29-oct-2026 la FTC + 7 fiscales estatales + Los Ángeles y San Francisco lo demandaron** (caso 3:26-cv-12705, N.D. Cal.) por afirmaciones falsas sobre suscripciones y financiación, no ofrecer forma simple de cancelar y cobrar sin consentimiento (alegatos aún no probados). Fuente: [complaint FTC](https://www.ftc.gov/system/files/ftc_gov/pdf/Toast-Redacted-Complaint-Filed.pdf). Trustpilot 2,6/5 con 1.505 reseñas ([Trustpilot](https://www.trustpilot.com/review/toasttab.com)). En 2023 tuvo que retirar un cargo de USD 0,99 al comensal tras la protesta de los restaurantes ([QSR Magazine](https://www.qsrmagazine.com/growth/fast-casual/toast-shuts-down-its-99-cent-fee/)).
- **Square**: fuerte en simplicidad y self-onboarding. KDS cobrado por dispositivo ([precios Square](https://squareup.com/us/en/point-of-sale/restaurants/pricing)). Problemas documentados de modo offline (ver falencias).
- **Lightspeed**: buen inventario y reportes "avanzados" en papel, pero las reseñas se quejan de reportes, propinas y división de cuenta ([Trustpilot](https://www.trustpilot.com/review/lightspeedhq.com)). Precios oficiales en [lightspeedhq.com](https://www.lightspeedhq.com/pos/restaurant/pricing/).
- **TouchBistro**: iPad con servidor local (funciona sin internet). Las reseñas hablan de caídas frecuentes y soporte lento; Trustpilot 1,5/5 (346 reseñas) según agregado de búsqueda ([Trustpilot IE](https://ie.trustpilot.com/review/touchbistro.com)).
- **Revel**: enterprise; contrato de 3 años, penalidades de salida altas (reportadas de USD 2.000 a 28.000, sin verificar) ([costbench](https://costbench.com/software/restaurant-pos/revel-systems/hidden-costs/)).
- **SpotOn**: precios inconsistentes entre fuentes; el plan "gratis" sale caro por el procesamiento ([rezku](https://rezku.com/blog/top-spoton-pos-alternatives-for-restaurants-in-2026/)).
- **Loyverse**: el punto de referencia "gratis": POS + KDS + multi-tienda sin costo; cobra por empleados, inventario avanzado e historial > 31 días ([loyverse.com/pricing](https://loyverse.com/pricing)). 4,67 en Play con 18 mil calificaciones. Reseñas negativas recientes: una actualización dejó de imprimir sin conexión, el inventario no siempre se descuenta, el KDS no corre en Android TV, no se puede compartir el ticket como PDF por WhatsApp.
- **Odoo**: lo más completo funcionalmente (ERP + POS + KDS + Self-Order QR en v19), pero exige implementador. Hay módulo de DIAN para POS en el app store de Odoo ([l10n_co_pos_dian](https://apps.odoo.com/apps/modules/19.0/l10n_co_pos_dian)).
- **Floreant / uniCenta**: open source de escritorio, Java, sin cloud ni móvil; útiles como referencia de modelo de datos, no como competidor.

### LatAm / Colombia
- **Fudo** ([precios CO](https://fu.do/es-co/precios/)): plan base barato, pero **KDS, delivery, mesas, facturación electrónica y "ventas por comensal" son add-ons** → un restaurante completo termina en ~COP 230–260 mil/mes. 4,07 en Play (468 calificaciones). Las quejas: soporte solo por WhatsApp, subidas de precio ("290 % me aumentó de un mes al otro"), cambio a cobrar porcentaje de ventas, actualizaciones que rompen el servicio en días pico.
- **Toteat** ([precios CO](https://toteat.com/es-co/precios)): **fee fijo + 0,5–0,7 % de la venta neta**. KDS e inventario solo en Avanzado. App Android 3,44/5 con bloqueo recurrente "Please install Chrome Stable 72" (es una TWA, o sea un wrapper web).
- **Loggro Restobar** ([precios](https://www.loggro.com/precios/)): colombiano, absorbió PirPos ([Wikipedia](https://en.wikipedia.org/wiki/Loggro)). **Cobra por mesa (COP 8.990/mesa extra), por zona de comanda, por usuario, por caja; Rappi tiene setup de COP 681.990**. App 4,27 (48 calif.); quejas: comandas duplicadas por error de conexión, app que se cierra al cerrar cada venta.
- **Siigo POS Gastrobar** ([precios](https://www.siigo.com/sistema-pos/restaurantes)): fuerte por la marca contable de Siigo y DIAN. **La app de meseros "A la Orden" se cobra aparte** y tiene **2,23/5** (13 calif.): "se sale a cada nada, no deja imprimir", "pagué por gastrobar y llevo dos meses sin poderlo utilizar", "no se actualizan las mesas o pedidos".
- **Vendty** ([precios](http://vendty.com/precios)): cubre casi todo (recetas, comandas en pantalla, división de cuentas, propinas, domicilios) con **modo offline de 4 horas**; página de precios con cálculos inconsistentes.
- **Poster** ([precios](https://joinposter.com/en/pricing)): mejor relación funciones/precio en USD; KDS y app mesero desde USD 44; integración DIAN ([Poster DIAN](https://joinposter.com/en/applications/facturacion-electronica-colombia)).
- **Alegra POS** ([precios](https://www.alegra.com/colombia/pos/precios/)): facturación y POS retail; **sin mesas/comandas/cocina**. No es competidor directo, pero sí la referencia de facturación electrónica barata.
- **Soft Restaurant**: licencia por nodos vía distribuidores, escritorio Windows; precio en Colombia no encontrado.
- **Treinta**: app de tenderos; no es restaurante.
- **Bistrosoft**: foco AR/MX; no encontré presencia en Colombia.

### Contexto regulatorio Colombia
- **Resolución DIAN 000165 de 2023** creó el *documento equivalente electrónico tiquete POS*, sin el tope de 5 UVT del POS en papel; calendario modificado por la Res. 000008 de 2024 ([INCP](https://incp.org.co/publicaciones/infoincp-publicaciones/impuestos/2024/02/dian-modifica-el-calendario-de-implementacion-del-p-o-s-y-demas-documentos-equivalentes/), [Sovos](https://sovos.com/es/blog/iva/la-resolucion-000165-dian-revoluciona-la-facturacion-electronica/)). Para un producto en Colombia es requisito, no diferenciador. Lo práctico es integrarse con un proveedor tecnológico autorizado (como hace Toteat con Factura1) en vez de hacerse proveedor.
- **Rappi**: ~17.000 restaurantes aliados ([Valora Analitik](https://www.valoraanalitik.com/?p=302072)). Klikit, un competidor (sesgado), dice que la integración Rappi–POS es superficial: los cambios de menú se hacen a mano en el portal y el inventario no se sincroniza ([klikit](https://klikit.io/en/learn/rappi-alternative-colombia-latam)). Integración DiDi Food: sin verificar.

---

## 3. Falencias reales (con fuente)

| # | Falencia | Quién la sufre | Evidencia |
|---|---|---|---|
| 1 | **Cobros escondidos, subidas de precio y cancelación difícil** | Dueño | Demanda FTC vs Toast, 29-oct-2026: cancelación sin mecanismo simple y cobros sin consentimiento ([FTC](https://www.ftc.gov/system/files/ftc_gov/pdf/Toast-Redacted-Complaint-Filed.pdf)). Lightspeed: "they increase prices all the time", mes extra cobrado por preaviso ([Trustpilot](https://www.trustpilot.com/review/lightspeedhq.com)). Fudo: "290% me aumentó de un mes al otro", "constantemente cambian los planes y los costos" (Google Play CO, 2024–2026) |
| 2 | **Cobro por porcentaje de ventas** (impuesto al crecimiento) | Dueño | Toteat cobra 0,5–0,7 % de la venta neta además del fee ([Toteat](https://toteat.com/es-co/precios)). Fudo, sep-2026: "empezar a querer cobrar un porcentaje de las ventas… es un absoluto abuso" (Play CO) |
| 3 | **Precio "desde" que se infla con add-ons y topes** (KDS, mesas, usuarios, cajas, Rappi) | Dueño | Fudo: KDS, mesas, delivery y facturación aparte ([Fudo](https://fu.do/es-co/precios/)). Loggro: COP 8.990 por mesa extra, setup de Rappi COP 681.990 ([Loggro](https://www.loggro.com/precios/)). Square: KDS USD 30/dispositivo ([Square](https://squareup.com/us/en/point-of-sale/restaurants/pricing)). Siigo: app de meseros pagada aparte ([Siigo](https://www.siigo.com/sistema-pos/restaurantes)) |
| 4 | **Se cae con internet o cuando falla la nube; el offline es parcial o pierde datos** | Todos | Square, sep-2023: transacciones offline que desaparecieron, regla de 24 h; un restaurante perdió ~USD 2.000 ([NBC News](https://www.nbcnews.com/business/consumer/square-outage-costs-small-business-owners-thousands-lost-revenue-rcna103504), [comunidad Square](https://community.squareup.com/t5/Square-for-Restaurants/Performance-Issue-Square-Services-Disruption-7-Sept-2023/m-p/681082)). KDS de Square sin modo offline ([comunidad](https://community.squareup.com/t5/Feedback-Discussions/KDS-Offline-Mode/m-p/709387/highlight/true)). Loyverse 2026: "no me deja imprimir si no estoy conectado". Loggro: "tiende a duplicar comandas por error de conexión" |
| 5 | **Actualizaciones que rompen la operación en días pico** | Mesero / cajero | Fudo: "nos súper falló un día antes del 14 de febrero"; "la nueva actualización no me permite ver las mesas"; colores de mesas "apenas distinguibles" (Play CO). Loyverse: escáneres e impresión rotos tras actualizar |
| 6 | **App de mesero mala** (wrapper web, se cierra, sesión que expira, no sincroniza mesas) | Mesero | Siigo A la Orden 2,23/5: "se sale a cada nada", "no se actualizan las mesas o pedidos". Toteat: "Please install Chrome Stable 72" (TWA). Fudo: "te cierra la sesión", "en Android es inservible", "hay que ver toda una lista para seleccionar una bebida" (Play CO) |
| 7 | **Soporte lento, por bots o solo por WhatsApp** | Dueño | Toast Trustpilot oct-2026: "technical support is incompetent". Square: "all you can talk to is bots" ([Trustpilot](https://www.trustpilot.com/review/squareup.com)). TouchBistro: soporte 3,4/5 ([Software Advice](https://www.softwareadvice.co.uk/software/3504/touchbistro)). Fudo: "todo es por WhatsApp", "estás solo y tu negocio abandonado" |
| 8 | **Lock-in de hardware y contratos largos** | Dueño | El hardware Toast solo corre Toast ([startupowl](https://startupowl.com/reviews/toast)). Revel: 3 años, mínimo 2 terminales. Lightspeed: penalidades de cancelación ([G2](https://g2.com/products/lightspeed-restaurant/reviews?page=4)). Toteat (2023): pago inicial de COP 900.000 que se pierde al irte (Play CO) |
| 9 | **Reportes pobres, liquidaciones que no cuadran, propinas y división de cuenta mal resueltas** | Dueño / contador | Lightspeed: "Reports are a joke", "they cant figure out gratuity issues or split checks", P&L poco confiable ([Trustpilot](https://www.trustpilot.com/review/lightspeedhq.com)). Toast: "the amount settled… doesn't match the sales from the night before" ([Trustpilot](https://www.trustpilot.com/review/toasttab.com)) |
| 10 | **Diseñado por gente que no ha trabajado en restaurante** (flujo lento, onboarding largo, la venta promete más de lo que hay) | Todos | Fudo: "parece que los cambios los hicieran un grupo de nerds informáticos que JAMÁS han tocado un restaurante". Toast: el onboarding "truly do[es] not understand restaurants"; "They promised all features to be included" ([Trustpilot](https://www.trustpilot.com/review/toasttab.com)). Lightspeed: "Awaiting promised features for over a year" |
| 11 | **Retención y fondos congelados** (procesador integrado) | Dueño | Square: "Would not release funds", "Day 18: no money, no explanation" ([Trustpilot](https://www.trustpilot.com/review/squareup.com)) |
| 12 | **Facturación electrónica que no funciona bien en Colombia o vive en otra app** | Cajero / contador | Fudo: "Imposible trabajar con Facturas Electrónicas con ellos en Colombia"; "en la app no se puede facturar y tienes que ir a la página" (Play CO). Siigo PRO no incluye tiquete POS ([Siigo](https://www.siigo.com/sistema-pos/restaurantes)) |
| 13 | **Cocina: reimpresión, comanda perdida, KDS limitado a cierto hardware** | Cocinero | Fudo: "las comandas deberían poder imprimirse nuevamente, si falla la impresora ya no hay forma". Loyverse: "el KDS no sea posible instalarlo con Android TV" (Play CO). Toast: tickets atascados en "Loading Tickets" ([Toast support](https://support.toasttab.com/en/article/Loading-Tickets-message-stuck-on-Kitchen-Display-Screen-KDS?lang=en_US)) |
| 14 | **Delivery no integrado de verdad**: menú y agotados se duplican a mano en Rappi | Dueño / cocina | Klikit (fuente sesgada): sin sincronizar menú ni inventario ([klikit](https://klikit.io/en/learn/rappi-alternative-colombia-latam)). Fudo: "con las integraciones funciona pésimo" (Play CO) |

**Sobre cocineros**: no pude leer r/KitchenConfidential. Los dolores de KDS que menciono (reimpresión, Android TV, tickets atascados) vienen de Play Store y de soporte de vendors. Brillo de pantalla, grasa en el táctil y pérdida del "riel" visible son hipótesis comunes de la industria, **sin verificar con usuarios**.

---

## 4. Patrones que repiten los mejores

1. **Mesero en el celular o en un handheld** con mapa de mesas, modificadores rápidos y envío por estación (cocina, bar). Es estándar en Toast, Square, Loggro, Fudo y Poster.
2. **Ruteo de comandas por estación** (impresora o KDS) con estados: nuevo → preparando → listo. Odoo v19 y Square lo tienen.
3. **Menú QR** que pasa de solo carta a pedir y pagar en mesa. Es el upsell típico: Fudo lo da desde Avanzado y Loggro el pago QR en Premium.
4. **Inventario por receta (escandallo)**: se descuenta el insumo al vender. Casi siempre está en el tier medio o alto.
5. **Usuarios ilimitados** como argumento comercial (Fudo, Toteat) frente a cobro por usuario (Loggro, Odoo).
6. **App del dueño** con ventas en vivo (Poster Boss, Toteat, Loggro).
7. **Modo offline** como requisito de venta: Toteat lo anuncia en el plan básico, Vendty da 4 h, TouchBistro tiene servidor local.
8. **Agregador de delivery** (varias apps en una pantalla) como add-on.
9. **Precio por tiers + add-ons modulares**: es la norma y también la fuente de las quejas.

## 5. Oportunidades (lo que nadie hace bien)

1. **Offline-first de verdad** (PWA + sync local en LAN, CRDT o cola de eventos). Que mesero → cocina → caja siga funcionando sin internet y sin perder ni duplicar comandas, y que la factura DIAN se emita en diferido. Hoy el offline es parcial (Square, Loggro, Loyverse) o es un servidor en iPad (TouchBistro).
2. **Agotados (86) en tiempo real y en todos los canales.** La cocina marca agotado en el KDS y desaparece en el instante de la app del mesero y del menú QR, con contador de porciones ("quedan 4"), e idealmente se pausa en Rappi. Nadie lo destaca como flujo de primera clase, y en Rappi se hace a mano.
3. **Precio plano y honesto en COP**: sin % de ventas, sin cobro por mesa ni por usuario, KDS y app de mesero incluidos, cancelación en un clic y exportación de datos. Es un diferenciador directo frente a Toteat, Fudo, Loggro y Siigo, y encaja con el clima regulatorio (demanda FTC a Toast).
4. **Hardware cualquiera**: celular Android barato del mesero, tablet o TV Android vieja como KDS (el pedido de Loyverse en Android TV), impresora térmica ESC/POS genérica. Sin lock-in.
5. **App de mesero nativa o PWA rápida y pensada para el turno**: favoritos, búsqueda por 2 letras, modificadores en un toque, sesión que no expira, división de cuenta por comensal o por ítem y propina sugerida (en Colombia el servicio es voluntario, 10 %). El nivel actual es bajo: Siigo 2,2/5 y Toteat con la TWA rota.
6. **Cierre de caja y reportes que cuadran**: arqueo por medio de pago, propinas por mesero, conciliación con datáfono y Nequi/Daviplata, y P&L diario con costo de receta. Las quejas de reportes son transversales.
7. **KDS hecho con cocineros**: alto contraste, botones grandes, *bump* sin táctil (teclado o bump bar), reimpresión, tiempos por plato, sonido por estación, "todo junto por mesa" y *all-day count*. Cambios de UI controlados (feature flags, nunca en viernes, rollback).
8. **Multi-tenant SaaS listo desde el día 1 pero vendido como "tu restaurante"**: onboarding en 15 minutos (importar carta desde foto o Excel), soporte humano en horario de servicio (noches y fines de semana) y status page pública. El soporte es la queja número uno en LatAm.

### Riesgos para tener presentes
- La DIAN es requisito para salir a producción con clientes reales. Para la demo basta con simularla, pero hay que diseñar el modelo de documentos (factura, tiquete POS electrónico, notas) desde el inicio.
- Competir en precio contra Loyverse (gratis) no funciona. El argumento es flujo de restaurante completo + offline + sin sorpresas.

---

## Fuentes principales
- Precios oficiales: [Fudo CO](https://fu.do/es-co/precios/) · [Toteat CO](https://toteat.com/es-co/precios) · [Loggro](https://www.loggro.com/precios/) · [Siigo Gastrobar](https://www.siigo.com/sistema-pos/restaurantes) · [Alegra POS](https://www.alegra.com/colombia/pos/precios/) · [Vendty](http://vendty.com/precios) · [Poster](https://joinposter.com/en/pricing) · [Loyverse](https://loyverse.com/pricing) · [Lightspeed](https://www.lightspeedhq.com/pos/restaurant/pricing/) · [TouchBistro](https://www.touchbistro.com/pricing/) · [Odoo](https://www.odoo.com/pricing) · [Square](https://squareup.com/us/en/point-of-sale/restaurants/pricing)
- Agregadores (Toast, Revel, SpotOn): [costbench Toast](https://www.costbench.com/software/restaurant-pos/toast-pos/) · [startupowl](https://startupowl.com/reviews/toast) · [posusa](https://www.posusa.com/toast-pos-pricing/) · [loman Revel](https://loman.ai/blog/revel-pos-pricing) · [pricingsaas SpotOn](https://pricingsaas.com/companies/spoton)
- Quejas: [FTC vs Toast](https://www.ftc.gov/system/files/ftc_gov/pdf/Toast-Redacted-Complaint-Filed.pdf) · [Trustpilot Toast](https://www.trustpilot.com/review/toasttab.com) · [Trustpilot Square](https://www.trustpilot.com/review/squareup.com) · [Trustpilot Lightspeed](https://www.trustpilot.com/review/lightspeedhq.com) · [NBC Square outage](https://www.nbcnews.com/business/consumer/square-outage-costs-small-business-owners-thousands-lost-revenue-rcna103504) · [Comunidad Square offline](https://community.squareup.com/t5/Square-for-Restaurants/Performance-Issue-Square-Services-Disruption-7-Sept-2023/m-p/681082) · Google Play CO: [Fudo](https://play.google.com/store/apps/details?id=do.fu.app) · [Loggro Restobar](https://play.google.com/store/apps/details?id=com.loggro.restobar) · [Toteat](https://play.google.com/store/apps/details?id=com.toteat.res.twa) · [Siigo A la Orden](https://play.google.com/store/apps/details?id=siigo.siigo_a_la_orden) · [Loyverse](https://play.google.com/store/apps/details?id=com.loyverse.sale)
- Regulación y mercado CO: [INCP Res. 000008/2024](https://incp.org.co/publicaciones/infoincp-publicaciones/impuestos/2024/02/dian-modifica-el-calendario-de-implementacion-del-p-o-s-y-demas-documentos-equivalentes/) · [Sovos Res. 000165](https://sovos.com/es/blog/iva/la-resolucion-000165-dian-revoluciona-la-facturacion-electronica/) · [Toteat en CO (descubre.vc)](https://www.descubre.vc/noticia/toteat-consolida-su-operaci-n-en-colombia-y-gestiona-m-s-de-usd-30-millones-mensuales-2026-10-01) · [Rappi aliados](https://www.valoraanalitik.com/?p=302072)
