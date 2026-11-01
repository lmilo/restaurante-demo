# 02 — Operación y flujo: KDS, hardware de cocina, toma de pedidos, agotados, menú QR y conectividad

Investigación web, 2026-11-01. Contexto: demo para un restaurante pequeño/mediano en Colombia, presupuesto de pyme, posible SaaS. El dueño quiere cocina sin papel, pero no tiene claro que quiera tablets en cocina.

**Cómo leer este informe**
- Cada afirmación lleva su fuente. Si no la pude verificar, dice **[sin verificar]**.
- Lo marcado **[análisis propio]** es inferencia mía a partir de las fuentes, no un dato.
- Casi todo el material de KDS viene de documentación de proveedores (Toast, Square, Oracle, Lightspeed, Fresh). Esas fuentes describen bien cómo funciona el producto, pero sus cifras de mejora son marketing.
- Reddit (r/KitchenConfidential) bloqueó la lectura automática (WebFetch y Apify devolvieron la página vacía). Solo conseguí títulos y fragmentos de búsqueda, así que la opinión de cocineros reales quedó **débil**. La sustituí con una prueba de campo documentada (Bouzon Digital) y con fragmentos de foros de proveedores.

---

## 1. KDS: cómo funciona en serio

### 1.1 Conceptos y flujo base

| Concepto | Qué es en la práctica | Fuente |
|---|---|---|
| **Ruteo por estación** | Cada producto (o componente) se asigna a una o más estaciones de preparación (parrilla, fríos, bar). Cada pantalla de estación muestra solo sus ítems. | [vp0.com](https://vp0.com/blogs/restaurant-kitchen-display-system-kds-ui/), [Fresh KDS](https://www.fresh.technology/kds) |
| **Expo / pase** | Pantalla del expedidor: ve la orden completa y el avance de cada estación, con lo ya terminado atenuado. Junta los platos y despacha. | [vp0.com](https://vp0.com/blogs/restaurant-kitchen-display-system-kds-ui/), [Clubessential](https://clubessential.atlassian.net/wiki/x/AoDgqg) |
| **Bump** | Marcar como hecho y quitar de la pantalla. Se hace por ítem o por ticket completo. En Toast es doble toque en el ticket, o tocar y elegir "Fulfill". | [Toast: fulfillment](https://support.toasttab.com/article/Item-and-Order-Fulfillment-on-KDS) |
| **Recall** | Recuperar un ticket ya despachado. En Toast vuelve a la cola en su hora original. En Oracle, el recall reinicia el temporizador. | [Toast](https://support.toasttab.com/article/Item-and-Order-Fulfillment-on-KDS), [Oracle KDS](https://docs.oracle.com/cd/E76065_01/doc.29/e69880/c_featuresandupdates_kds.htm) |
| **Colores por antigüedad** | Temporizadores con umbrales configurables. En Square se definen los minutos para el amarillo y el rojo (Settings > Timers & Alerts). La convención común es gris o neutro (nuevo), amarillo (cerca del límite), rojo (atrasado), verde (despachado). | [Square](https://squareup.com/help/us/en/article/7924-beta-kds-android), [GoTab](https://success.gotab.io/knowledge/kds-ticket-timer) |
| **All-day count** | Total vivo por ítem sobre todas las órdenes abiertas ("18 hamburguesas"), para cocinar por lotes. Toast permite agrupar solo por ítem o por ítem con subgrupos por modificador. | [Toast All Day](https://support.toasttab.com/en/article/KDS-All-Day-1493055871075), [Square](https://www.sellercommunity.com/t5/Product-Updates/New-KDS-Basic-Expeditor-Station-and-Launchpad-amp-All-Day-Counts/ba-p/272563) |
| **Modificadores** | Se resaltan con color, negrita o cursiva y se pueden tachar al completarlos (Fresh). Square asigna un color de KDS por opción de modificador. En Toast, un modificador no se marca solo, salvo que vaya a otra estación o a otro tiempo. | [Fresh](https://www.fresh.technology/kds), [Square](https://squareup.com/help/us/en/article/7924-beta-kds-android), [Toast](https://support.toasttab.com/article/Item-and-Order-Fulfillment-on-KDS) |
| **Tiempos / cursos** | La orden se envía completa, pero los cursos posteriores quedan en **HOLD**. Se disparan de forma automática al cerrar el curso anterior (por las estaciones o por el expo) o de forma manual desde el expo. | [Toast: course firing](https://support.toasttab.com/en/article/Automated-and-Expediter-Course-Firing?lang=en_US), [Toast pacing](https://doc.toasttab.com/doc/platformguide/platformKDSWorkflowUsingCoursePacing.html) |
| **Fire por tiempo de preparación** | Escalona ítems para que salgan juntos. Oracle, con un objetivo de 10 min y un ítem de 6 min, dispara ese ítem a los 4 min. Toast y Square lo llaman "prep timing" o "fire by prep time". | [Oracle](https://docs.oracle.com/cd/E76065_01/doc.29/e69880/c_featuresandupdates_kds.htm), [Toast](https://doc.toasttab.com/doc/platformguide/adminFireByPrepTime.html), [Square](https://squareup.com/help/us/en/article/7924-beta-kds-android) |

### 1.2 Detalles por producto

- **Toast KDS**
  - Pantallas de estación (prep) y de expo.
  - Ritmo de cursos: los tickets en HOLD pueden mostrarse solo en el expo o también en las estaciones.
  - Vista All Day.
  - Bump por ítem o por ticket, configurable.
  - Solo admite la bump bar KRS.
  - Imprime tickets de expo únicamente cuando cae en modo offline, si se configura así.
  - Fuentes: [course firing](https://support.toasttab.com/en/article/Automated-and-Expediter-Course-Firing?lang=en_US), [All Day](https://support.toasttab.com/en/article/KDS-All-Day-1493055871075), [bump bar](https://support.toasttab.com/article/Use-a-Bump-Bar-With-Toast-KDS), [KDS FAQ](https://support.toasttab.com/en/article/KDS-FAQ?lang=en_US).
- **Square KDS**
  - Solo Android (abandonó iOS) y no corre en teléfonos.
  - Precio en EE. UU.: USD 20 por dispositivo al mes. Ilimitado en el plan Restaurants Plus.
  - Temporizadores amarillo y rojo, prep timing, colores por modificador, All Day en estaciones y en Launchpad.
  - Un moderador del foro reportó que solo hace recall de tickets completos, no de ítems [foro, puede estar desactualizado].
  - Según Merchant Maverick, **Square KDS requiere internet para recibir tickets**. El modo offline está "en desarrollo, apuntando a 2026", sin fecha confirmada.
  - Fuentes: [Square KDS](https://squareup.com/us/en/point-of-sale/restaurants/kitchen-display-system), [Merchant Maverick](https://www.merchantmaverick.com/square-kds/), [foro offline](https://community.squareup.com/t5/Food-and-Beverage/KDS-Offline-Mode/td-p/709200).
- **Fresh KDS** (independiente, se integra con varios POS)
  - Ruteo a estaciones, temporizadores con color, bump por ítem y por ticket, recall, bump bar USB, all-day e incluso all-day por ingrediente, modificadores tachables.
  - Corre en iOS 13+ y Android 7+, en tablets o monitores táctiles. No corre en teléfonos ni en computadores.
  - Precio: USD 20 por pantalla al mes (Essentials) y USD 27 (Premium).
  - Su página no menciona expo, cursos ni modo offline.
  - Fuentes: [fresh.technology/kds](https://www.fresh.technology/kds), [Fresh + TouchBistro](https://www.fresh.technology/kds/pos/touchbistro).
- **Lightspeed (Restaurant / K-Series)**
  - La pantalla de cocina corre en **Chrome a pantalla completa** sobre un Intel Stick (mini PC con Windows) conectado por HDMI a un monitor. Se maneja con una **bump bar USB**, que es la navegación preferida con monitor no táctil.
  - Recomiendan conexión cableada (adaptador USB-Ethernet).
  - La URL puede ser de la nube o de un **servidor local** ("Liteserver", `IP:8080/kitchen/`).
  - Fuente: [Lightspeed: monitor + Intel Stick + bump bar](https://resto-support.lightspeedhq.com/hc/en-us/articles/360038228514-Setting-up-a-Monitor-Intel-Stick-and-Bumpbar).
- **Oracle Simphony KDS** (gama enterprise)
  - Bump bar con funciones de una sola tecla: marcar, marcar y despachar, revisar, recall, iniciar, "Fire All / Fire Item" (solo expo), vista remota de otras estaciones desde el expo.
  - Cook Summary por estado (Sent → Fired → Started → Done).
  - Prioridades del 1 al 8.
  - Opción para impedir el bump hasta que la cuenta esté pagada.
  - Envía los componentes de un plato a distintas estaciones para que terminen juntos.
  - Fuente: [Oracle KDS features](https://docs.oracle.com/cd/E76065_01/doc.29/e69880/c_featuresandupdates_kds.htm).

### 1.3 Agrupar por plato o por orden

- **Por orden (ticket o chit)** es el modo estándar en estaciones y en expo: respeta el orden de llegada y la mesa.
- **Por plato (all-day / item view)** consolida cantidades para cocinar por lotes. Toast lo ofrece como un botón que alterna con la vista normal. Flipdish deja elegir si los modificadores y las notas cuentan para agrupar.
- Fuentes: [Toast All Day](https://support.toasttab.com/en/article/KDS-All-Day-1493055871075), [Flipdish](https://help.flipdish.com/en/articles/9587776-group-menu-items-on-your-kds).
- **[análisis propio]** Para un restaurante pequeño: vista por orden como base, más una franja o un botón de all-day. No hace falta una pantalla aparte para el all-day.

### 1.4 Lecciones de una prueba de campo con cocineros (Bouzon Digital, España)

Fuente: [Bouzon Digital](https://www.bouzondigital.com/en/blog/kds-pantalla-cocina-restaurante/).

- **Densidad de tickets.** En una tablet horizontal se veían unos 2,5 tickets. Quitar la barra lateral (19 % del ancho), pasar a columnas tipo periódico y a 3 columnas en 1024×768 mejoró mucho la lectura.
- **Tickets fuera de pantalla.** Los nuevos caían abajo, fuera de vista, y solo sonaba un aviso. Solución: una insignia "nuevo" que dura hasta que alguien toca la tarjeta, un contador de "N tickets abajo" y una alerta repetida hasta que todo esté reconocido.
- **Prioridad.** "Rush" debe ser una marca de tiempo, no un interruptor permanente.
- **Cuándo vale la pena dejar el papel.** Cuando se cumplen al menos dos de estas condiciones:
  - varias secciones que trabajan a distinto ritmo;
  - más de 4 o 5 tickets vivos en el pico;
  - varios canales de pedido;
  - comandas perdidas o duplicadas en el pasado;
  - fallas recurrentes de impresora.
- **Ruteo híbrido.** Un solo sitio de configuración en el que cada estación sale a pantalla, a impresora o a ambas. Ejemplo: el bar sigue en papel y la cocina pasa a pantalla.

### 1.5 Opinión de cocineros (evidencia débil)

- El hilo de r/KitchenConfidential "[Bring back ticket machines!!!! No more iPads!!](https://www.reddit.com/r/KitchenConfidential/comments/1gn3rax/bring_back_ticket_machines_no_more_ipads/)" existe. Por el fragmento de búsqueda, la queja tiene que ver con fallas de integración: el expo no ve la cuenta. **No pude leer los comentarios [sin verificar el contenido completo].**
- Lo que repiten incluso los proveedores:
  - algunos chefs prefieren el papel porque pueden reordenar tickets físicamente en el riel;
  - las pantallas que se congelan en el pico son el riesgo nº 1;
  - se recomienda correr papel y KDS en paralelo 2 o 3 días al implementar.
  - Fuentes: [TouchBistro](https://www.touchbistro.com/blog/kitchen-printers-vs-kds), [GoTab](https://gotab.com/latest/kitchen-display-screens-vs-kitchen-printers), [búsqueda agregada](https://www.lilachbullock.com/best-kitchen-display-systems/).
- Consenso de las fuentes: la impresora depende solo de corriente y papel, y el KDS depende de la red y del software. Lo habitual es **KDS más una impresora de respaldo** ([TouchBistro](https://www.touchbistro.com/blog/kitchen-printers-vs-kds), [katalystos](https://www.katalystos.com/blog/do-you-need-a-kitchen-display-system)).

---

## 2. Alternativas de hardware a la tablet en cocina

### 2.1 Opciones

| Opción | Cómo funciona | Pros | Contras | Costo aprox. Colombia |
|---|---|---|---|---|
| **TV o monitor + mini PC (Intel N100 o similar) + Chrome en kiosko + bump bar o teclado numérico** | Patrón que usa Lightspeed (Chrome a pantalla completa en un stick Windows con bump bar). | Pantalla grande (32" o más) legible a distancia, sin tocar con las manos sucias, cable Ethernet, repuestos baratos. | Hay que configurar el kiosko y el arranque automático. Un TV de consumo no está sellado. | TV 32": ~COP 500.000–680.000 ([Pulzo, sin fecha](https://www.pulzo.com/economia/alkosto-exito-falabella-avisan-ganga-con-televisores-que-valen--499000-PP4102002A)). Mini PC N100: **[sin verificar en COP]**, en Europa ~EUR 134–180 ([MuyComputer](https://www.muycomputer.com/?p=338935)). |
| **TV + Fire TV Stick o Android TV + Fully Kiosk Browser** | Fully Kiosk permite el modo kiosko en Fire OS 5–8 sin herramientas de terceros. | La opción más barata. | En Fire TV algunos permisos fallan y hay que otorgarlos por ADB. El soporte de bump bar USB **[sin verificar]**, porque el stick no trae USB estándar. El login con Google se bloquea en webviews. | Fire TV Stick: ~COP 170.000–219.000 en Falabella (vendedores terceros, sin fecha) ([Falabella](https://www.falabella.com.co/falabella-co/shop/fire-tv-stick-10k)). Fully Plus es de pago ([Fully FAQ Fire](https://www.fully-kiosk.com/docs/en/faq/fire)). |
| **TV + Raspberry Pi + Chromium `--kiosk`** | Arranque automático con labwc en Bookworm, watchdog que reinicia, unclutter para ocultar el cursor. | Barato, USB para bump bar, Ethernet. Puede ser también el **servidor local**. | Más trabajo técnico. La microSD es frágil **[análisis propio]**. | Precio en COP **[sin verificar]**. Precio de lista USD 45 (1 GB) con alzas de 18–41 % en 2026 ([Notebookcheck](https://www.notebookcheck.org/Raspberry-Pi-confirma-nuevos-precios-para-los-populares-ordenadores-monoplaca.1264243.0.html)). Guía: [zbotic](https://zbotic.in/raspberry-pi-kiosk-mode-touchscreen-information-display/). |
| **Bump bar profesional** | Teclado sellado con teclas de marcar, despachar y navegar. | Hecho para cocina, se usa con la mano grasosa. | Caro, importado. | Logic Controls KB1700: **USD 160–230** ([CDW](https://www.cdw.com/product/logic-controls-kb1700-q-u-bump-bar/7949546), [Barcode Factory](https://www.barcodefactory.com/logic-controls/keyboards/model-kb1700/kb1700u-pj-bk)). No encontré distribuidor en Colombia. |
| **Teclado numérico USB como bump bar** | Se mapean teclas 1–9 a tickets, Enter a bump, `.` a recall. | Muy barato. Se cambia si se daña. | No está sellado: usar funda de silicona o bolsa **[análisis propio]**. | Havit KB223: ~COP 33.500 en Éxito ([Éxito](https://www.exito.com/teclado-numerico-havit-kb223-negro-usb-ideal-para-contabilidad-y-finanzas-104775652-mp/p)). |
| **Monitor táctil POS 15"** | Monitor táctil capacitivo o resistivo con VESA. | Diseñado para POS, montable. | Pantalla pequeña para cocina. El táctil se confunde con grasa, agua y guantes ([Dojo](https://dojofood.lovable.app/kds-hardware)). | COP 827.000–1.049.000 (AON, StarPos, SAT, DigitalPos) en [Capital Colombia](https://www.capitalcolombia.com/productos/colombia/bogota/hardware/computadores_y_monitores_para_punto_de_venta_pos/starpos/monitor_touch_starpos_de_15_para_punto_de_venta_pos__star_m15_cc1923c.php). |
| **Pantalla KDS industrial (IP54/IP65, sin ventilador, acero)** | Posiflex KDS (IP54), NCR (acero inoxidable, sin partes móviles). | Aguanta calor, grasa y limpieza. | Caro, por cotización. | **[sin verificar en COP]**. Fuentes: [Posiflex/Quad](https://www.quad.de/en/portfolio/posiflex/kds-serie/), [NCR](https://ncrvoyix.com/hardware/kitchen). |
| **Impresora térmica de comandas (respaldo o principal)** | 80 mm con red LAN y **timbre**. | Funciona sin internet si la red local está viva. Es lo que el cocinero ya conoce. | Consume papel, el papel térmico se borra con el calor. | Jaltech JAL-C260 (USB, serial y LAN, con timbre): **COP 388.000**. DigitalPos K200L: **COP 360.000**. 80 mm USB básica: ~COP 189.000–300.000. Rollos 80 mm × 60 m: COP 42.000 por 10 unidades ([Capital Colombia](https://www.capitalcolombia.com/productos/fotogrande/colombia/bogota/hardware/impresoras_para_puntos_de_ventas_pos/jaltech/impresora_termica_para_punto_de_venta_pos_80mm_usb_mas_serial_mas_lan_con_timbre_para_comandas__jaltech_jal_c260_cc1610_i1c.php)). |

> Los precios son instantáneas de tiendas en línea, sin fecha garantizada. Confírmalos antes de cotizar. Mercado Libre Colombia exigió login y no pude consultarlo.

### 2.2 Ubicación y montaje

- No montar directamente sobre fuentes de calor o vapor ([Fleksa](https://fleksa.com/docs/restaurant-pos/kitchen-display/6-6-device-features)). Evitar calor, humedad y grasa ([guía KIOSK01](https://cdn.shopify.com/s/files/1/0183/5769/files/KIOSK01_Gen_2_Android_User_Guide.pdf)).
- **No encontré una distancia mínima a la freidora**: hay que revisar el rango de temperatura de operación del equipo.
- IP65 certifica polvo y agua, no grasa. "Resistente a grasa" es una afirmación del fabricante ([búsqueda agregada](https://www.umd.com.au/itd/products/senor_kds65.html)).
- Preferir equipos sin ventilador, con frente de vidrio y bisel que se pueda limpiar con desinfectante ([Dojo](https://dojofood.lovable.app/kds-hardware)).
- Montaje en pared, poste, techo o brazo articulado ([NCR](https://ncrvoyix.com/hardware/kitchen), [Annoncer](https://annonceronline.com/en/products/prestige/mounting)). El brazo o el techo permiten sacar la pantalla de la línea de fuego sin perder visibilidad.

### 2.3 Recomendación de hardware **[análisis propio]**

- **Recomendado: TV de 32" + mini PC N100 (o Raspberry Pi 5) por Ethernet + Chrome en kiosko + teclado numérico USB con funda como bump bar + impresora térmica LAN con timbre como respaldo.**
  - Nadie toca una pantalla con las manos sucias.
  - Se lee a 2–3 m.
  - Total estimado: unos COP 1,2–1,6 M por estación **[sin verificar: el mini PC y la Pi no tienen precio confirmado en COP]**.
- **Alternativa mínima:** Fire TV Stick + Fully Kiosk, solo visualización. El bump lo hace el expo o el mesero desde su teléfono o una tablet en el pase. Es más barato, pero frágil.
- **Para el dueño escéptico:** empezar con **impresora de comandas + pantalla de expo** (una sola pantalla en el pase). Las estaciones siguen en papel y se migran cuando la cocina pida pantalla. Es el esquema híbrido que recomiendan [Bouzon](https://www.bouzondigital.com/en/blog/kds-pantalla-cocina-restaurante/) y [GoTab](https://gotab.com/latest/kitchen-display-screens-vs-kitchen-printers).

---

## 3. Toma de pedidos por meseros

### 3.1 Dispositivo

| Opción | Pros | Contras | Fuente |
|---|---|---|---|
| **Handheld dedicado** (Toast Go, Sunmi V2s/V3 con impresora integrada y 4G) | Robusto, controlado por el restaurante. Algunos imprimen y cobran. | Costo. El Sunmi V2s parece descontinuado y reemplazado por el V3. Sin precio en COP. | [Levata/Sunmi](https://www.levata.com/sunmi-v2s-all-in-ones), [Qoyod](https://www.qoyod.com/en/knowledge-base/pos-device-images-and-specifications/) |
| **Celular propio del mesero (BYOD)** | Hardware a costo cero. Es lo que ya ofrecen POS colombianos como Loggro, Siigo y Toteat (toma de pedido en celular que envía la comanda a cocina). | ¿Quién paga el uso del equipo y los datos? Robo o pérdida, apps no gestionadas. Sin control de batería ni de red. | [Hospitality Tech](https://hospitalitytech.com/using-byod-policy-proceed-caution), [Siigo](https://www.siigo.com/blog/tecnologia-innovacion/sistema-comandas-top-software/), [klikit](https://klikit.io/en/learn/best-restaurant-pos-colombia-2026) |
| **Tablet compartida** (una o dos en la estación de meseros) | Barata, fácil de controlar. | Vuelve el "viaje al POS" que el handheld elimina. | [Toast](https://pos.toasttab.com/blog/on-the-line/handheld-pos-systems) |

- **Evidencia de impacto.** En una prueba de Toast en Odd Duck (Austin), un mesero con handheld recortó **46 min** de rotación de mesas frente a uno con libreta, en un solo turno y un solo restaurante. El "15–20 % más rápido" es cifra del proveedor sin estudio independiente. Toast reconoce que los handhelds complementan las terminales fijas, no las reemplazan.
  - Fuente: [Toast handheld](https://pos.toasttab.com/blog/on-the-line/handheld-pos-systems).

### 3.2 UX que acelera (patrones documentados)

- **Mapa de mesas** con estado (libre, ocupada, cuenta pedida). Mover, unir y dividir mesas al vuelo, con **registro de cada movimiento para auditoría** ([Petpooja](https://blog.petpooja.com/industry-business-guides/fine-dine-pos-what-handle-on-busy-floor/)).
- **Puestos o comensales.** Asignar cada ítem a un puesto permite dividir la cuenta por puesto con un toque.
  - Toast sugiere volver a combinar puestos después de dividir ([Toast split](https://support.toasttab.com/en/article/Splitting-Checks-by-Item-1492811097734?lang=en_US)).
  - En Square, los ítems compartidos se reparten solos, pero la app móvil no divide un ítem entre varios (por ejemplo, una botella de vino) ([Square seats](https://squareup.com/help/us/en/article/8583-manage-seats-in-your-restaurant)).
- **Transferir mesa o puesto.** En Square, los ítems de mesa no se mueven con el puesto si antes no se reasignan. Los usuarios piden que el cambio de puesto se refleje en vivo en el KDS ([Square seats](https://squareup.com/help/us/en/article/8583-manage-seats-in-your-restaurant), [foro Square](https://sellercommunity.com/t5/Square-for-Restaurants/Split-Check-by-Seat-Number-Restaurant-POS/idi-p/369567/highlight/true)). En Eats365, transferir a una mesa ocupada crea una mesa dividida ([Eats365](https://support.eats365pos.com/mpos/manage-tables-in-the-mpos-app)).
- **Enviar por cursos.** Se toma todo el pedido, se retiene y se disparan los tiempos ([Petpooja](https://blog.petpooja.com/industry-business-guides/fine-dine-pos-what-handle-on-busy-floor/), [Toast](https://support.toasttab.com/en/article/Automated-and-Expediter-Course-Firing?lang=en_US)).
- **Modificadores rápidos y obligatorios.** Los modificadores obligatorios deben exigirse en el momento y marcar la selección incompleta en tiempo real ([auditoría UX](https://review-focus.lovable.app/summary-report)). El orden de los modificadores debe ser estable: los usuarios de Square se quejan de que el POS los muestra en otro orden que el Dashboard ([foro Square](https://community.squareup.com/t5/Feedback-Discussions/Upcoming-Fix-Modifier-Set-Order-on-POS-amp-Other-Surfaces/m-p/779717)).

### 3.3 Errores típicos

- Modificador mal capturado o que no llega a cocina: "sin picante" se digitó, pero el ticket salió sin la nota ([orderout](https://www.orderout.co/blog/order-entry-errors/)).
- La nota de texto libre es el punto débil. La mayoría de errores vienen de **pedidos memorizados sin anotar** ([caso de formación](https://www.cliffsnotes.com/study-notes/24982459), fuente de baja calidad).
- Errores humanos de captura ≈ 4 % de pérdida de ventas. Cita de la NRA vía blog de proveedor **[sin verificar en la fuente primaria]** ([orderout](https://www.orderout.co/blog/order-entry-errors/)).
- Mesa equivocada: **no encontré fuente**. **[análisis propio]** Se mitiga con una confirmación visual grande de mesa y puesto antes de enviar.

### 3.4 Offline en la toma de pedidos

- Lightspeed K-Series sin internet pero con LAN:
  - **sí funciona**: tomar pedidos, sincronizar entre POS, imprimir comandas, cobrar en efectivo y ver el menú completo;
  - **no funciona**: pagos integrados con tarjeta (salvo terminal con 4G en modo autónomo), reportes, cambios de menú desde el back office, pedidos en línea.
  - Fuente: [Lightspeed offline](https://k-series-support.lightspeedhq.com/hc/en-us/articles/53028167251867-Offline-POS-functionality).
- Loyverse: el POS funciona offline, pero los tickets abiertos **no se sincronizan** entre dispositivos ([Loyverse](https://help.loyverse.com/help/offline-work-of-pos)). Esto es crítico si varios meseros comparten mesas.

---

## 4. Agotados ("86")

### 4.1 Cómo lo hacen los sistemas

| Nivel | Cómo funciona | Ejemplos |
|---|---|---|
| **1. Toggle manual** | Marcar el ítem "agotado". El mesero lo ve gris, no se puede seleccionar y muestra un 0. | Toast: mantener presionado el botón, Quick Edit, Out of stock, **con clave de gerente** ([Toast 86](https://support.toasttab.com/en/article/86-an-Item)). Square: marcar sold out desde la app de restaurante, Register o Terminal; **se reinicia solo al final del día hábil** o a la hora que elijas ([Square](https://squareup.com/help/us/en/article/6425-managing-items-with-square-for-restaurants)). |
| **2. Contador de porciones** | Se fija la cantidad disponible ("quedan 12"), baja con cada orden y llega a "agotado" en 0. El conteo aparece en el botón del POS. | Toast ([inventario por ítem](https://doc.toasttab.com/doc/platformguide/adminMenuItemInventoryOverview.html)). En la integración con Lunchbox, el conteo baja **al disparar a cocina** ([Lunchbox](https://support.lunchbox.io/en/articles/8684459-2n-how-to-86-items-modifiers-toast)). TouchBistro "Countdown" ([TouchBistro](https://cdn.touchbistro.com/help/articles/setting-menu-items)). Square distingue "on hand" de "available", que es on hand menos lo comprometido en cuentas abiertas. |
| **3. Descuento por receta o inventario** | Cada venta descuenta ingredientes. Al quedarse sin un insumo, se bloquean los platos que lo usan. | TouchBistro, inventario por ingrediente ([TouchBistro](https://cdn.touchbistro.com/help/articles/setting-using-touchbistro-ingredient-based-inventory-system)). |
| **Propagación a canales** | En Toast, el 86 se aplica de inmediato a la tienda en línea: el ítem sigue visible pero no se puede comprar. En Retail existe "Hide out of stock items". Si dos clientes piden la última unidad al mismo tiempo, Toast no impide la segunda venta. Los ítems duplicados se marcan uno por uno. | [Toast stock](https://support.toasttab.com/en/article/Setting-the-Stock-Status-and-Count-for-Menu-Items?lang=en_US) |
| **Quién lo marca** | Toast: clave de gerente en el POS, o permisos específicos en Toast Now. Square: el permiso de ítems. Hay reportes de que también se puede desde Square KDS **[sin verificar en la documentación actual]**. | [Toast 86](https://support.toasttab.com/en/article/86-an-Item), [Square](https://squareup.com/help/us/en/article/6425-managing-items-with-square-for-restaurants), [foro Square](https://www.sellercommunity.com/t5/Product-Updates/Mark-an-Item-as-Sold-Out-with-Square-and-86-Items-with-Square/ba-p/299271) |

### 4.2 Pros y contras para un restaurante pequeño **[análisis propio basado en lo anterior]**

- **Toggle manual**
  - Pro: cero configuración y es lo que la cocina ya hace de viva voz.
  - Contra: depende de que alguien se acuerde y llega tarde (el mesero ya prometió el plato).
  - Clave: **que la cocina pueda marcarlo desde el KDS o la bump bar** sin buscar al gerente, y con reinicio automático al día siguiente, como en Square.
- **Contador de porciones**
  - Pro: ideal para platos del día o de producción limitada (sopa, postre, pesca del día). Avisa antes de agotarse con un umbral de "quedan pocos" (Toast lo fija en 5).
  - Contra: alguien tiene que cargar el conteo al abrir.
  - Decisión de diseño: descontar al enviar a cocina (no al pagar) y reservar las unidades en cuentas abiertas.
- **Receta e inventario**
  - Pro: exactitud y control de costos.
  - Contra: exige recetas estandarizadas y conteos físicos disciplinados. En una pyme suele quedar desactualizado y genera falsos agotados.
  - Recomendación: dejarlo como fase 2, no para la demo.
- **Menú QR.** Si existe, mostrar "agotado" visible y no seleccionable es mejor que ocultarlo (evita "¿y el plato que vi ayer?"). Toast hace eso por defecto. Ocultarlo es opcional.

---

## 5. Menú digital QR

### 5.1 Adopción y quejas

- **EE. UU.**
  - Toast (encuesta ciega, 2024, 850 adultos): **81 % prefiere carta física y 1 % prefiere QR**. 90 % de los mayores de 55 prefiere papel. La queja nº 1 es el texto demasiado pequeño (26 %).
  - Ipsos (2025): entre quienes usan QR, el **58 % quisiera volver al papel** (51 % en 2023). El uso sigue creciendo: el 65 % lo ha usado alguna vez.
  - William Blair (2023): 47 % no se siente cómodo viendo, pidiendo o pagando por QR, y 65 % entre los mayores de 60.
  - Fuentes: [duck-hub (compilado)](https://www.duck-hub.com/blog/qr-code-menu-statistics), [Restaurant Business](https://restaurantbusinessonline.com/technology/customers-really-dont-qr-code-menus).
  - Ojo: la cifra "78 % prefiere QR" es un error de denominador que repiten blogs de proveedores.
- **Colombia (regulatorio, clave para la demo)**
  - En mayo de 2022, la **SIC** exigió volver a la carta física. El QR es **solo una modalidad alternativa** y debe haber **al menos una carta física visible a la entrada** para que el consumidor decida si entra según los precios.
  - Sanciones posibles según el art. 61 de la Ley 1480 de 2011: multas de hasta 2.000 SMMLV y cierre de hasta 180 días.
  - Fuentes: [ENTER.CO](https://www.enter.co/colombia/menus-con-codigos-qr-ya-no-son-obligatorios-sic), [Infobae](https://www.infobae.com/america/colombia/2022/05/05/establecimientos-de-consumo-en-colombia-tendran-que-volver-a-brindar-menus-fisicos-a-sus-clientes/), [Portafolio](https://www.portafolio.co/negocios/empresas/sic-hace-un-llamado-a-bares-y-restaurantes-a-volver-a-menus-fisicos-564963).
- **Anécdota de Barranquilla:** un bar volvió a la carta impresa y las ventas de cocina subieron **60 % la primera semana**. Algunos clientes mayores no sabían abrir el QR ([El Heraldo, 2022](https://www.elheraldo.co/sociedad/2022/05/09/menu-fisico-o-codigo-qr-ambas-propuestas-caben-en-la-mesa-907095/)).
- No encontré una encuesta colombiana de 2025–2026 sobre preferencia QR o papel **[sin verificar]**.

### 5.2 Modelos

| Modelo | Uso típico | Notas |
|---|---|---|
| **Solo consulta** | Complemento de la carta física: fotos, alérgenos, idioma. | Bajo riesgo. Cumple con la SIC si existe carta física. |
| **Pedido desde la mesa** | Casual o de alta rotación. | Los proveedores reportan más de 90 % de adopción tras implementarlo (QikServe, cifra propia sin verificar) ([Innovorder](https://www.innovorder.com/en/ebook/commande-a-table-via-qr-code-le-guide-ultime)). Choca con el servicio a la mesa tradicional y con la preferencia por el papel. |
| **Pago desde la mesa** | Evita esperar el datáfono. | En Colombia, **Bre-B** ya tiene QR interoperable: más de 34 M de usuarios y más de 90.000 comercios con llave a abril de 2026 ([BanRep](https://banrep.gov.co/es/noticias/seis-meses-bre-b-acumula-34-millones-usuarios), [Valora Analitik](https://www.valoraanalitik.com/colombianos-han-movido-mas-de-100-billones-por-bre-b-en-sus-primeros-seis-meses-micropagos-lideran/)). No encontré casos específicos en restaurantes ni tarifas. Facturación electrónica DIAN al pagar desde la mesa: **fuera de alcance de este informe, sin verificar**. |

- **LatAm:** no encontré datos de adopción de pedido o pago desde la mesa en México o Brasil.
- Los POS locales (Loggro, Siigo, Toteat) centran su propuesta en la **comanda desde el celular del mesero**, no en el autopedido del cliente ([klikit](https://klikit.io/en/learn/best-restaurant-pos-colombia-2026), [Siigo](https://www.siigo.com/blog/tecnologia-innovacion/sistema-comandas-top-software/)).
- **[análisis propio]** Esto sugiere que en Colombia el mesero sigue siendo el canal principal.

---

## 6. Conectividad: qué pasa cuando cae el internet

### 6.1 Cómo lo resuelven los grandes

| Sistema | Sin internet, con red local | Sin red local | Fuente |
|---|---|---|---|
| **Toast** | Con un **hub local** (un dispositivo Toast cableado que se asigna solo), las órdenes del mismo local siguen llegando al KDS y a las impresoras. Los pedidos en línea y de fuera del local **no** llegan. Varias subredes rompen el modo offline. | Las terminales no se comunican: no hay tickets ni en KDS ni en impresoras. | [Toast offline/local sync](https://doc.toasttab.com/doc/platformguide/platformOfflineModeLocalSync.html), [Toast KDS offline](https://doc.toasttab.com/doc/platformguide/platformOfflineKDSDevices.html), [impresoras offline](https://doc.toasttab.com/doc/platformguide/platformKitchenPrintersOffline.html) |
| **Lightspeed K** | Pedidos, sincronización entre POS, KDS e impresión de comandas siguen funcionando. Las tarjetas solo funcionan con terminal 4G en modo autónomo. | Solo el POS activo sigue y guarda en caché. KDS e impresoras se detienen. | [Lightspeed](https://k-series-support.lightspeedhq.com/hc/en-us/articles/53028167251867-Offline-POS-functionality) |
| **Oracle Simphony** | **CAPS** (servidor en el local) recibe las transacciones. Las terminales casi no notan el corte, pero los cambios centrales (EMC) no llegan. Al reconectar, la cola se reenvía. Modos: amarillo (sin nube, con CAPS) y rojo (sin red). | Caché offline en cada terminal. | [Oracle modos](https://docs.oracle.com/en/industries/food-beverage/simphony/19.3/sipou/c_workstation_online_offline_modes.htm), [CAPS](https://docs.oracle.com/en/industries/food-beverage/simphony-essentials/sslcg/c_admin_caps.htm) |
| **Square KDS** | **Requiere internet para recibir tickets.** El modo offline sigue en desarrollo (2026, sin fecha). | — | [Merchant Maverick](https://www.merchantmaverick.com/square-kds/), [foro](https://community.squareup.com/t5/Food-and-Beverage/KDS-Offline-Mode/td-p/709200) |
| **Loyverse** | El POS funciona, pero los tickets abiertos no se sincronizan entre equipos. | — | [Loyverse](https://help.loyverse.com/help/offline-work-of-pos) |
| **Odoo POS** | Guarda las ventas en caché y sincroniza después (fuente de terceros). El KDS offline depende del módulo. | — | [ecosire](https://ecosire.com/es/guides/odoo/pos), [módulo EH KDS](https://apps.odoo.com/apps/modules/19.0/eh_pos_kds) |

**Patrón común:** el que sobrevive al corte es el que tiene un **nodo local** que distribuye las órdenes por LAN (hub de Toast, CAPS de Oracle, Liteserver de Lightspeed). Lo que siempre se pierde sin internet:
- pagos integrados (salvo 4G);
- pedidos en línea y QR desde fuera de la LAN;
- cambios de menú centrales;
- reportes.

### 6.2 Arquitectura sugerida para la demo / SaaS **[análisis propio]**

1. **Nube como fuente de verdad del catálogo y los reportes, y un nodo local para el servicio.** Un mini PC o Raspberry Pi en el local corre un servidor ligero que recibe pedidos de los meseros por Wi-Fi, los rutea a los KDS y a la impresora LAN, y sincroniza con la nube cuando hay conexión (cola de eventos idempotentes con ID generado en el cliente). Es el mismo patrón que CAPS, el hub de Toast y el Liteserver de Lightspeed.
2. **Alternativa más simple: PWA offline-first sin servidor local.** Cada dispositivo guarda en IndexedDB y sincroniza contra la nube. Sirve para que el mesero no pierda el pedido, pero **sin internet el pedido no llega a cocina**, porque los dispositivos no se ven entre sí. Solo es aceptable si hay **router con respaldo 4G** (costo en COP sin verificar).
3. **Impresora LAN con timbre como respaldo** desde el nodo local. Un navegador no imprime directo a una impresora ESC/POS de red sin un agente local; el nodo local resuelve esto **[conocimiento técnico, sin fuente citada]**.
4. **Una sola subred.** Toast advierte que varias subredes rompen el modo offline. Usar un router dedicado del restaurante y conectar por cable el nodo y las pantallas de cocina, como recomienda Lightspeed.
5. **Pagos:** con internet caído, solo efectivo o datáfono con SIM propia. El QR Bre-B depende del internet del cliente, no del restaurante **[análisis propio]**.

---

## 7. Preguntas para validar con el dueño antes de diseñar

1. ¿Cuántas estaciones reales hay (parrilla, fríos, bar, postres) y cuántas personas por estación en el pico?
2. ¿Cuántas comandas vivas hay en la hora pico? (El umbral de Bouzon es más de 4–5.)
3. ¿Hay expedidor o "pase", o cada cocinero entrega directo?
4. ¿Sirven por tiempos (entrada, fuerte, postre) o todo junto?
5. ¿Los meseros tienen smartphone propio y aceptarían usarlo? ¿Hay Wi-Fi estable en todo el salón?
6. ¿Qué tan seguido cae el internet? ¿Hay plan de datos de respaldo?
7. ¿Qué platos se agotan con frecuencia? ¿Son de producción diaria limitada (contador) o se acaban por insumo (receta)?
8. ¿Domicilios (Rappi u otros) entran por la misma cocina?
9. Del menú QR, ¿qué quiere: solo consulta, pedido o pago? (La carta física es obligatoria según la SIC.)
