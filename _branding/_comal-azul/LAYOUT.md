# Layout: Comal Azul

Retícula, layout por superficie y componentes clave con sus estados. Cada decisión dice por qué. Referencia visual: `preview.html` y `screens/`.

## Principios

1. **Distancia de lectura manda.** Celular a 30 cm (mesera, cliente), tablet a 50 cm (caja), monitor a 60 cm (dashboard, admin), TV a 2–3 m (cocina). La escala tipográfica y la densidad salen de ahí, no de un breakpoint.
2. **Una acción principal por pantalla**, en la zona del pulgar en celular (tercio inferior) y arriba a la derecha en escritorio.
3. **El estado nunca va solo en color:** palabra + icono + (en cocina) patrón y borde.
4. **Lo que cambia en vivo no mueve el layout.** Cifras tabulares, chips de ancho fijo para "Quedan N", tickets que entran al final de la fila y salen sin reacomodar a los más viejos.
6. **La cocina no toca nada.** La TV es solo lectura; la mesera cierra el ciclo (recogido, disparar fuerte) y mesera o caja marcan agotados.
5. **Celular primero para mesera y carta; TV primero para cocina; escritorio primero para dashboard y admin.**

## Retícula

| Superficie | Viewport de diseño | Columnas | Gutter | Margen |
|---|---|---|---|---|
| Carta QR | 390×844 (mín. 320) | 1 columna fluida, máx. 560 px centrada | — | 16 px |
| Mesera | 390×844 (mín. 360) | 4 columnas | 12 px | 16 px |
| Cocina | 1920×1080 (TV 16:9) | 4 columnas de tickets + panel fijo de 360 px | 18 px | 24 px (overscan) |
| Caja | 1024×768 tablet horizontal → 1440 escritorio | 12 columnas | 24 px | 24 px |
| Dashboard | 1440×900 (mín. 1280) | 12 columnas | 24 px | 32 px |
| Admin | 1280+ (usable en tablet) | barra lateral 240 px + contenido 12 col. | 24 px | 32 px |
| Modo presentación | 1920×1080 y 1366×768 | 3 marcos 19/62/19 % + pestañas | 2 % del ancho | 2,2 % |

## Carta QR (cliente, celular)

```
┌──────────────────────────────┐
│▓▓▓ franja talavera 14px ▓▓▓▓▓│
│ [logo]              Mesa 4   │  encabezado (no fijo)
├──────────────────────────────┤
│ (Tacos)(Especialidades)(…) → │  chips de categoría: FIJOS al hacer scroll
├──────────────────────────────┤
│ ┌──────────────────────────┐ │
│ │      foto 16:10          │ │  destacado (1 por carta, opcional)
│ │ Tacos al pastor          │ │
│ │ descripción…  $ 18.000   │ │
│ └──────────────────────────┘ │
│ Tacos                        │  título de categoría (Young Serif 24)
│ Nombre del plato     ┌─────┐ │
│ Descripción 2 líneas │foto │ │  fila de plato: texto | foto 104×104
│ $ 22.000  [Quedan 3] └─────┘ │
│ ──────────────────────────── │
│ …                            │
│ Precios con INC incluido…    │  avisos legales al pie
└──────────────────────────────┘
```

- **Lista con foto a la derecha, no cuadrícula.** En 390 px una cuadrícula de 2 columnas corta nombres como "Tacos de suadero" y esconde la descripción. La lista muestra 4–5 platos por pantalla con nombre, descripción, precio y estado en una sola lectura. La foto a la derecha deja el texto alineado a la izquierda (ahí empieza el ojo).
- **Chips de categoría fijos** (`position: sticky`) con `scroll-snap` y la categoría activa marcada por scroll-spy. Altura 40 px (es consulta, no operación: no hace falta 48).
- **Tocar un plato** abre una hoja inferior con foto grande, descripción completa, alérgenos y modificadores informativos. No hay botón de pedir (la mesera registra el pedido); la hoja cierra con "Cerrar" de 48 px y deslizando hacia abajo.
- **Agotado:** el plato se queda en su lugar (si desaparece, el cliente cree que la carta falla). Foto en escala de grises al 55 % con trama diagonal, nombre y descripción en `ink-muted`, precio tachado, chip oscuro "Agotado hoy". `aria-label="Gringa, agotado por hoy"`.
- **Quedan N:** chip maíz junto al precio. Si llega a 0, pasa a agotado con un fundido de 140 ms.
- **Imágenes:** `<NuxtImg>` 208×208 (2x) en filas y 780×488 en destacado, `loading="lazy"` salvo las tres primeras. Peso objetivo de la carta completa < 600 KB en 4G.
- Sin registro, sin cookies de seguimiento, sin pop-ups.

## App mesera (celular, una mano)

Zona del pulgar: el tercio inferior es para acciones; arriba solo información. Todo lo tocable ≥ 48 px, la acción principal 56 px y a lo ancho.

**La mesera cierra el ciclo de cocina.** La TV es solo lectura, así que la mesera envía el pedido, marca lo **recogido** (por plato o el ticket completo) y marca **agotados**. Caja también puede marcar agotados.

### Mapa de mesas

```
┌──────────────────────────────┐
│ Mesas       Paola [Agotados] │  acceso directo a Disponibilidad
│ ┌ 25 min sin recoger: Mesa 2 ┐│  recordatorio fijo arriba (ver abajo)
│ ┌──────┐ ┌──────┐ ┌──────┐   │
│ │  1   │ │  2   │ │  3   │   │  cuadrícula 3 columnas (≤10 mesas caben sin scroll)
│ │Libre │ │25 min│ │Ocup. │   │
│ └──────┘ └──────┘ └──────┘   │
│ …                            │
│ Para llevar  #L-12 · #L-13   │  fila de pedidos para llevar
│ ┌──────────────────────────┐ │
│ │ + Nuevo para llevar      │ │  56px, zona del pulgar
│ └──────────────────────────┘ │
└──────────────────────────────┘
```

| Estado de mesa | Fondo | Borde | Icono | Texto |
|---|---|---|---|---|
| Libre | `table-free` | `line-strong` 1 px | — | "Libre" |
| Ocupada | `table-busy` | talavera 2 px | `users` | "Ocupada · 2 pers." |
| En cocina | `table-kitchen` | maíz oscuro 2 px | `chef-hat` | "En cocina · 6 min" + "2 de 5" si hay recogidos |
| Sin recoger (pasó el umbral) | `warning-bg` | `warning` 3 px | `timer` | "25 min" |
| Pidió la cuenta | `table-bill` | terracota 2 px | `receipt-text` | "Cuenta" |

Ya no existe el estado "Listo para servir": la cocina no marca nada. La mesera ve el plato en el pase y lo marca recogido.

Cada mesa es un botón de 104×88 px mínimo con el número a 28 px/800. El orden de la cuadrícula imita el plano real del local (configurable en admin), no el orden numérico: la mesera se ubica por posición.

### Toma de pedido

```
┌──────────────────────────────┐
│ ← Mesa 7          Puesto [2▾]│  encabezado: mesa, comensal activo
│ [lupa] Buscar (2 letras)     │  búsqueda (icono lucide search)
│ (Tacos)(Especial.)(Bebidas)  │  categorías
│ Tacos al pastor   $18.000 [+]│  filas de 56px; [+] 48×48 a la derecha
│ Birria  Quedan 3  $22.000 [+]│
│ Gringa  AGOTADO   $19.000    │  gris, sin [+], no tocable
│ …                            │
├──────────────────────────────┤
│ 5 platos · $ 86.000          │  barra de pedido fija abajo
│ [ Revisar y enviar        ]  │  56px talavera
└──────────────────────────────┘
```

- Búsqueda desde 2 letras, sin tildes ("birr" → Birria, "sua" → Suadero).
- Tocar `+` siempre suma; tocar el **nombre** del plato abre la hoja de notas. Si el plato tiene modificador obligatorio, `+` abre la hoja directamente.
- Mantener presionado un plato abre un menú corto: "Notas", "Marcar agotado", "Cambiar porciones".
- Tiempo (entrada / fuerte) como segmentado de 2 opciones dentro de la hoja; por defecto "Todo junto" si el tenant no usa tiempos.

### Hoja de notas y modificadores

Las notas son lo que más le importa a la cocina, así que la hoja las pone primero y las vuelve un toque.

1. **Obligatorios** arriba (término, salsa), con la etiqueta **Obligatorio** y su contador ("Elige 1"). Botones de 48 px en 2 columnas.
2. **Notas rápidas** como chips de 44 px (configurables por plato en admin): "Sin cebolla", "Sin cilantro", "Salsa aparte", "Poco picante", "Bien dorado", "Para compartir". Activo = talavera con check; un segundo toque lo quita. Si la cantidad es > 1, un chip activo pregunta "¿A cuántos?" con un selector 1…N ("2 sin cebolla").
3. **Nota libre**: campo de texto de 1–2 líneas, "Escribe algo para cocina…". Máx. 80 caracteres (a 3 m más no se lee).
4. **Alergia**: caja propia con borde rojo `danger` 2 px, escudo `shield-alert` y la etiqueta "Alergia · va aparte, en rojo en la TV". Chips (Maní, Mariscos, Lácteos, Gluten, Huevo, Otra…) + texto si es "Otra". Separada de la nota libre a propósito: una alergia escrita entre "bien dorado" y "sin cebolla" se pierde.
5. Botón "Agregar · $ 36.000" deshabilitado hasta completar lo obligatorio; el texto dice qué falta ("Falta el término").

La alergia se puede poner por plato o por puesto (en el encabezado del pedido: "Puesto 2 · alergia al maní"); en la TV aparece una sola vez por ticket, en su bloque rojo.

### Nota general de la orden

En la confirmación, encima del botón de enviar: chips "Cliente con afán", "Cumpleaños", "Todo junto", "Para llevar a la mesa 3" + texto libre. Aparece en la cabecera del ticket de cocina, en franja celeste.

### Confirmación

Pantalla completa, no un modal pequeño: es la última barrera contra enviar a la mesa equivocada.

```
┌──────────────────────────────┐
│          MESA                │
│           7                  │  número 96px/800, color action
│  5 platos · 2 en espera      │
│  [ALERGIA · Maní (puesto 2)] │  si hay alergia, se repite aquí en rojo
│  2 Suadero                   │
│  1 Sopa de tortilla "compart"│
│  2 Birria (fuerte, en espera)│
│  Nota: (Cliente con afán)(+) │  nota general
│ [ Revisar ]  [ Enviar a coc.]│  48 / 56px; Enviar ocupa 2/3 del ancho
└──────────────────────────────┘
```

Tras enviar: toast verde "Enviado a cocina" y vuelve al mapa. Sin conexión: toast ámbar con `wifi-off` "Guardado. Se envía solo al volver la conexión" y la mesa muestra un reloj de "pendiente de envío".

### Recogido (por plato y ticket completo)

```
┌──────────────────────────────┐
│ ← Mesa 2        [Con afán]   │
│ ┌ Mesa 2 lleva 25 min sin   ┐│  recordatorio, si aplica
│ └ recoger · 5 en cocina     ┘│
│ EN COCINA · 5   2 de 7 recog.│
│ 2 Birria         [Recogido]  │  fila 64px; botón 112×48 a la derecha
│   1 sin queso                │
│ 1 Enchiladas     [Recogido]  │
│ 2 Suadero        [Recogido]  │
│ YA RECOGIDOS                 │
│ 2 Agua de jamaica      12:31 │  atenuado, punteado
├──────────────────────────────┤
│ Recogido: 2 Agua…  Deshacer  │  toast 6 s
│ [ Recoger todo (5 platos) ]  │  56px, éxito, ancho completo
└──────────────────────────────┘
```

- **Por plato:** botón "Recogido" de 112×48 px a la derecha de cada fila (zona del pulgar derecho), con contorno verde; no es sólido para que "Recoger todo" sea la acción dominante.
- **Ticket completo:** "Recoger todo (5 platos)" sólido en `success`, 56 px, abajo. Un solo toque, sin diálogo de confirmación.
- **Deshacer** en toast durante 6 s: un toque equivocado saca el plato de la TV, así que la salida tiene que ser reversible. Al deshacer, el plato vuelve a su ticket en la TV (con su tiempo original).
- Recogido parcial: el plato pasa a "Ya recogidos" con la hora y la TV lo quita de ese ticket.
- Desde el mapa, mantener presionada una mesa "En cocina" ofrece "Recoger todo" sin entrar al pedido.

### Recordatorio "sin recoger"

Cuando el plato más viejo de una mesa supera el umbral (default 20 min, configurable en `tenants.settings.kitchen.pickupReminderMin`):

- Banner fijo arriba del mapa y del pedido: `warning-bg`, filete izquierdo `warning` 6 px, icono `timer`, "**Mesa 2 lleva 25 min sin recoger** · 5 platos siguen en cocina". Se toca para ir a la mesa.
- La mesa en el mapa cambia a "25 min" con borde `warning` 3 px.
- Vibración corta una sola vez al cruzar el umbral (`navigator.vibrate(200)`), no repetida.
- Va a la mesera que tomó el pedido; si pasa de 30 min, también a las demás y a caja ("Mesa 2 · Paola · 32 min").
- Se apilan máximo 2 banners; el resto como "+2 mesas sin recoger".

### Disponibilidad (agotados y porciones)

Pantalla propia accesible desde el encabezado del mapa ("Agotados") y desde el menú de mantener presionado un plato. Igual en caja.

- Buscador arriba; lista de platos con: switch "Agotado" (52×32 px, rojo cuando está activo) para los platos sin conteo, o stepper `− N +` (44 px por botón) para los de porciones.
- Debajo del nombre, quién y cuándo: "Agotado por Paola · 12:40".
- Al marcar agotado: toast "Gringa agotada · Deshacer" y el cambio llega en < 1 s a la carta QR, a las demás meseras y al panel de disponibilidad de la TV.
- Se reinician solos al día siguiente.

## Pantalla de cocina (TV 16:9, solo lectura)

La cocina **no interactúa**: sin teclado, sin foco, sin botones, sin táctil. La TV muestra lo que hay que cocinar y nada más. Todo cambio lo hace la mesera (recogido, disparar fuerte, agotado) o la caja (agotado). Detalle de tamaños en `TOKENS.md` §Escala de cocina.

```
┌────────────────────────────────────────────────────────────────┬──────────────────┐
│ COCINA   7 tickets · 18 platos                          12:47  │                  │ 56px
├────────────────┬────────────────┬────────────────┬─────────────┤ ALL-DAY          │
│▨ M2    25:10 ▨ │▨ M7    09:40 ▨ │ NUEVO          │ M9   00:30  │ sin recoger      │
│▨ TARDE  Paola ▨│▨ ATENCIÓN     ▨│ M4     00:40   │ …           │  5 Al pastor     │
│[Cliente c/afán]│ 1 Sopa         │ A TIEMPO       │             │    3 SIN CEBOLLA │
│ 2 Birria       │  "para compart"│[ALERGIA Maní  ]│             │  2 Birria        │
│  1 SIN QUESO   │ 2 Al pastor    │ 3 Al pastor    │             │  2 Suadero       │
│ 1 Enchiladas   │  SIN CEBOLLA   │  2 SIN CEBOLLA │             │  2 En espera     │
│  SALSA VERDE   │┄ EN ESPERA ┄┄┄ │  SALSA APARTE  │             │──────────────────│
│ 2 Suadero      │●●○○○ 2 de 5    │ 1 Quesadilla   │             │ DISPONIBILIDAD   │
│                │ ya salieron: 2 │  "bien dorada" │             │ Gringa  AGOTADO  │
├────────────────┴────────────────┴────────────────┴─────────────┤ Birria  QUEDAN 3 │
│ +3 en cola: M10 00:12 · L-14 00:20 · …                          │                  │
├─────────────────────────────────────────────────────────────────┴──────────────────┤
│ ● En línea · actualizado hace 2 s          Solo lectura · la mesera marca lo recogido │ 40px
└────────────────────────────────────────────────────────────────────────────────────┘
```

### Estructura

- **Área de tickets** (4 columnas en 1920 px) + **panel lateral fijo** de 360 px a la derecha con all-day y disponibilidad. All-day no es un modo que se active: siempre está, porque nadie puede cambiar de modo sin teclado.
- **Orden de llegada estricto:** el ticket más viejo arriba a la izquierda; los nuevos entran al final, de izquierda a derecha y de arriba abajo. Grid con `grid-auto-flow: row` (sin `dense`) para que el orden nunca salte; CSS `columns` se descarta porque reacomoda todos los tickets cada vez que uno sale.
- **Barra inferior de estado:** conexión ("En línea" en verde, "Reconectando…" en ámbar, "Sin conexión desde 12:40" en rojo con icono) y "actualizado hace N s". En una pantalla que nadie toca, saber que está viva es la única forma de confiar en ella.

### Ticket: jerarquía invertida

El cocinero se sabe el plato; lo que no sabe es qué le cambiaron. Por eso, de arriba abajo y de más a menos peso:

| Orden | Elemento | Estilo |
|---|---|---|
| 1 | Cabecera: mesa (o `L-14`), cronómetro, estado, mesera | 40 px / 800, color por antigüedad |
| 2 | **Nota general de la orden** ("Cliente con afán") | franja celeste `#8FD3FF` con texto `#0B2533`, 26 px / 800, icono `message-square-text`, pegada a la cabecera |
| 3 | **ALERGIA** | bloque propio: fondo `#8E1B12` sólido, texto blanco 30 px / 800, filete izquierdo `#FF6B5E` de 8 px, escudo `shield-alert` y la palabra "ALERGIA". 9:1 de contraste. Sin trama para no confundirse con "tarde" |
| 4 | Por plato: **modificadores** | maíz, 30 px / 800, MAYÚSCULAS ("SIN CEBOLLA", "2 SIN CEBOLLA") |
| 4 | Por plato: **nota libre** | celeste, 28 px / 700, entre comillas |
| 5 | Nombre del plato con cantidad | `#E8E1D6`, 26 px / 600; cantidad en mono |
| 6 | En espera | bloque punteado lila, "EN ESPERA · Fuerte: la mesera lo dispara" |
| 7 | Ya salieron | línea punteada, puntos de avance (●●○○○) + "2 de 5 · ya salieron: 2 Suadero", 22 px / 600 en `ink-muted` |

### Antigüedad

Ver `TOKENS.md` §Cocina: a tiempo (piedra oscura, círculo) → atención (maíz con trama, triángulo, borde 3 px) → tarde (rojo con trama, octágono, borde 5 px, pulso de 1,6 s). Umbrales en `tenants.settings.kitchen.thresholds` (default 8 y 15 min).

### Ciclo de vida y animación

| Momento | Qué pasa | Animación | Con `prefers-reduced-motion` |
|---|---|---|---|
| La mesera envía | El ticket entra al final de la fila con franja crema "NUEVO" por 60 s y un tono corto (configurable) | fundido + 12 px hacia arriba, `260 ms`, `ease-out` | aparece sin movimiento; la franja NUEVO se mantiene |
| La mesera recoge un plato | La fila del plato desaparece; el ticket se encoge; aparece/actualiza "Ya salieron" y los puntos de avance | fundido + colapso de alto con `grid-template-rows: 1fr → 0fr`, `220 ms`, `ease-in` | desaparece al instante |
| La mesera recoge todo | El ticket sale; los siguientes ocupan su lugar | fundido `220 ms`, luego FLIP de los demás `280 ms`, `ease-in-out` | salto directo |
| La mesera deshace | El plato o ticket vuelve a su posición original (por hora de envío) | igual que la entrada, sin franja NUEVO | instantáneo |
| La mesera dispara el fuerte | El bloque "EN ESPERA" se convierte en filas de plato normales; el cronómetro de esos platos arranca | cambio de color `140 ms` | instantáneo |

Nada rebota ni se sacude. Solo `transform` y `opacity` (el colapso usa grid rows, que no fuerza reflujo del resto). El único movimiento continuo es el pulso del ticket tarde.

### Cuando no caben (sin scroll manual)

Opciones evaluadas:

| Opción | Problema |
|---|---|
| Achicar tickets o tipografía | A 3 m, un plato a 18 px deja de leerse. La legibilidad es el requisito duro. |
| Paginado automático (rota cada N s) | El cocinero tiene que esperar a que vuelva la página para ver un ticket; la página 2 tiene los tickets **nuevos**, que son los que acaba de oír llegar. Además el movimiento periódico distrae. |
| **Cola visible + compactación por pasos** (elegida) | Siempre se ve lo más viejo (lo urgente) y se sabe cuánto falta. |

Cómo funciona:

1. **Compactación 1** (si no caben): se oculta el nombre de la mesera, la fila de estado se fusiona con la cabecera y se reduce el padding. La tipografía **no** cambia.
2. **Compactación 2**: los tickets con 1–2 platos pasan a formato de una línea por plato (sin separadores).
3. **Cola**: lo que aún no cabe se resume en una franja al pie del área de tickets: "+3 en cola: M10 00:12 · L-14 00:20 · …", en orden de llegada. Cuando la mesera recoge un ticket, el primero de la cola entra solo.
4. Si un ticket en cola pasa a "atención" o "tarde" (porque su mesa lleva mucho), su chip en la franja toma el color del estado; con ≤10 mesas eso solo pasa en un servicio colapsado, y la mesera ya tiene el recordatorio en su celular.

Con ≤10 mesas y una cocina, el pico real es de 10–14 tickets; 4 columnas × 2–3 tickets de alto cubren casi siempre sin cola.

### Agotados y porciones en la TV

Solo informativos, en el panel lateral: agotado = nombre tachado + chip crema "AGOTADO" con `ban`; porciones = chip maíz "QUEDAN 3". Cuando una mesera o la caja marca un agotado, aparece un aviso de 5 s en la barra inferior: "Gringa agotada por Paola".

### Hardware sugerido

- **TV** de 43–50" a 1080p, montada a la altura de los ojos del cocinero, fuera del vapor directo de la plancha.
- **Stick o mini PC** por HDMI (por ejemplo, un stick con Android TV o ChromeOS Flex, o un mini PC con Linux) con Chromium en **modo kiosko**: `chromium --kiosk --noerrdialogs --disable-session-crashed-bubble --autoplay-policy=no-user-gesture-required https://<dominio>/cocina?token=<token-de-pantalla>`.
- Arranque automático al encender la TV, sin login: la ruta `/cocina` se autentica con un token de dispositivo de solo lectura (no con PIN), revocable desde admin.
- `navigator.wakeLock` para que no se apague la pantalla; TV en modo "tienda" sin protector de pantalla.
- Sin teclado, mouse ni bump bar. Si hay que reconfigurar algo, se hace desde admin y la TV se actualiza sola por SSE.
- Margen de seguridad (overscan de TVs baratas): 24 px por lado.

## Caja (tablet horizontal / escritorio)

```
┌───────────────────────┬──────────────────────────────────────────┐
│ Cuentas abiertas      │ Mesa 7 · Cuenta 2 de 2                   │
│ ▸ Mesa 7  $ 129.600   │ [Por orden] [Por puesto] [Por ítem] [Iguales] │ segmentado
│   Mesa 2  $  48.000   │ ┌ Puesto 3 ─────────┐ ┌ Puesto 4 ─────────┐│
│   #L-12   $  31.000   │ │ 1 Suadero  17.000 │ │ 1 Birria   22.000 ││
│                       │ └───────────────────┘ └───────────────────┘│
│ Turno: abierto 11:02  │ Subtotal  $ 60.000                          │
│ [Entrada] [Salida]    │ INC 8 %   $  4.800                          │
│ [Cerrar turno]        │ Total     $ 64.800   (36px tabular)         │
│                       │ Propina voluntaria  (10 %)(Otro)(Sin propina)│
│                       │ Medios: [Efectivo][Datáfono][Nequi][Daviplata][Bre-B] │
│                       │ [ Cobrar $ 64.800 ]                         │
└───────────────────────┴──────────────────────────────────────────┘
   4 de 12 columnas          8 de 12 columnas
```

- **Cobro dividido:** cuatro modos en un segmentado. "Por puesto" usa los puestos que marcó la mesera; "Por ítem" permite arrastrar o tocar ítems hacia cuentas (tocar es el camino principal; arrastrar es atajo). "Iguales" pide número de partes y muestra el residuo de redondeo en la última.
- **Pagos mixtos:** cada medio agrega una fila con monto y referencia (obligatoria en datáfono, Nequi, Daviplata y Bre-B). Un contador "Falta $ 12.000" en `warning-fg` hasta cuadrar; "Cambio $ 3.000" en éxito si sobra en efectivo.
- **Propina neutral:** tres botones del mismo tamaño, peso y color: "10 % · $ 6.000", "Otro valor", "Sin propina". **Ninguno preseleccionado.** El botón Cobrar está deshabilitado con el texto "Elige una opción de propina" hasta que se elige. La propina se calcula sobre el subtotal sin INC y se muestra en línea aparte. Si el tenant tiene la propina apagada, el bloque no existe.
- **Documento POS:** al cobrar, vista previa a 80 mm de ancho con logo mono, NIT, consecutivo, INC discriminado, CUDE ficticio y QR. Botones "Imprimir" (ESC/POS) y "Descargar PDF".
- **Cierre de turno:** tabla por medio de pago: esperado | contado (campo) | diferencia. Diferencia ≠ 0 en `danger-fg` con campo de motivo obligatorio.
- **Disponibilidad:** botón "Agotados" en la barra superior de caja que abre el mismo componente de la mesera (switch agotado + stepper de porciones).
- Recordatorios "sin recoger" de más de 30 min también llegan a caja como banner.
- Objetivos táctiles ≥ 48 px aunque sea escritorio: la caja suele ser una tablet.

## Dashboard (escritorio)

```
┌────────────────────────────────────────────────────────────────────┐
│ Hoy · sábado 1 nov          [Hoy][7 días][30 días]   En vivo ●     │
├──────────┬──────────┬──────────┬──────────┬────────────────────────┤
│ Ventas   │ Órdenes  │ Ticket   │ Propinas │                        │ 4 KPI × 3 col.
│ $2,4 M   │ 63       │ $ 38.100 │ $ 186 mil│                        │
│ +12 % vs │ …        │          │          │                        │
├──────────┴──────────┴──────────┴──────────┴────────────────────────┤
│ Ventas por hora (barras, hoy vs promedio 4 sábados)    8 col.      │ Más vendidos 4 col.
├────────────────────────────────────────────┬───────────────────────┤
│ Por medio de pago (barras horizontales)    │ Tiempos de cocina     │
│ Por canal: mesa / llevar                    │ prom. por plato,      │
│                                             │ órdenes sobre umbral  │
└────────────────────────────────────────────┴───────────────────────┘
```

- KPI a 36 px tabular, etiqueta arriba a 14 px, variación con flecha + signo + palabra ("+12 % vs. sábado pasado"), no solo verde/rojo.
- Gráficas: barras (no tortas) para medios de pago y canal; línea o barras por hora. Serie principal en talavera 600, comparativo en piedra 300. Nada de terracota en gráficas (la reservamos para la marca y evitamos confusión con peligro).
- "En vivo" con punto que late (se detiene con reduced-motion) y "actualizado hace 3 s".
- Densidad media: el dueño lo mira de pie, a ratos. Un solo scroll en 1440×900 muestra KPI + ventas por hora + más vendidos.

## Admin de carta (escritorio, usable en tablet)

- Barra lateral 240 px: Carta · Modificadores · Mesas y QR · Usuarios · Marca · Ajustes.
- **Carta:** lista de categorías a la izquierda (reordenables) y tabla de platos a la derecha: foto 48 px, nombre, precio tabular, estación, impuesto, disponible (switch). Editar abre panel lateral de 480 px, no página nueva, para no perder el contexto de la lista.
- **Marca:** nombre, logo (subida a R2), color principal y secundario con vista previa en vivo de tres muestras (tarjeta de carta, botón del personal, ticket) y validación de contraste (ver `TOKENS.md` §Re-tematizar). No guarda colores que fallen AA.
- **Mesas y QR:** plano editable en cuadrícula y botón "Descargar QR" por mesa (PDF A6 con el logo, número de mesa y la frase "Mira la carta aquí").
- **Usuarios:** PIN de 4 dígitos por rol, con botón "Mostrar" que se oculta a los 5 s.

## Modo presentación (`/demo`)

Una sola pantalla con la app real en tres marcos.

```
┌────────────────────────────────────────────────────────────────────┐
│ COMAL AZUL · DEMO EN VIVO     Paso 3 de 9 · Mesera marca agotado  [Reiniciar demo] │
│                                                                    │
│  MESERA            COCINA · TV                          CLIENTE    │
│ ┌──────┐   ┌──────────────────────────────────┐        ┌──────┐   │
│ │390×844│  │        1920×1080 escalado         │        │390×844│  │
│ │ ×0.55 │  │            ×0.33                  │        │ ×0.55 │  │
│ └──────┘   └──────────────────────────────────┘        └──────┘   │
│ [Caja] [Dashboard] [Admin]   ← pestañas que abren un cuarto marco  │
└────────────────────────────────────────────────────────────────────┘
```

- **Marcos = `<iframe>` de las rutas reales** (`/mesera`, `/cocina`, `/m/4`), renderizados a su tamaño nativo y escalados con `transform: scale(k)` y `transform-origin: top left`. Así la demo ejercita la app real (SSE, agotados, colas) y no una maqueta.
- **Proporciones:** 19 % / 62 % / 19 % del ancho. La TV va al centro y es la más grande porque es la que más información carga y la que el público mira cuando algo "aparece".
- **Escala calculada** con `ResizeObserver`: `k = min(anchoMarco / anchoNativo, altoDisponible / altoNativo)`.
  - 1920×1080: celulares ×0.55 (≈ 215×464), TV ×0.33 (≈ 640×360) + espacio para pestañas.
  - 1366×768: celulares ×0.40 (≈ 156×338), TV ×0.24 (≈ 460×259). Sigue legible porque la TV usa letras de 30–40 px nativos (→ 7–10 px); para la audiencia, el presentador puede **enfocar un marco** (clic o teclas `1`/`2`/`3`) y ese marco pasa a ocupar el 70 % con los otros dos como miniaturas laterales.
- **Guion actualizado** (la cocina no interactúa): la mesera pide con nota y alergia → el ticket entra en la TV con el bloque ALERGIA → la mesera marca agotada la gringa → desaparece en el QR y en las otras meseras → la mesera recoge 2 platos (el ticket se encoge) → salta el recordatorio "sin recoger" en otra mesa → recoge todo (el ticket sale) → caja cobra dividido → factura POS → el dashboard sube.
- El marco de la TV lleva `pointer-events: none`: ni siquiera en la demo se toca la cocina.
- **Pestañas inferiores** (Caja, Dashboard, Admin) abren un cuarto marco que reemplaza temporalmente el central; `Esc` vuelve a los tres.
- **Barra superior:** paso del guion ("Paso 3 de 9 · La mesera marca agotada la gringa") con flechas para avanzar, y "Reiniciar demo" (confirma con un diálogo: "Se borran los pedidos de la demo y vuelven los datos de ejemplo").
- Fondo del escenario `#2A2622` (piedra muy oscura): neutro para que los tres marcos (claro, oscuro, crema) se lean con su propio color.
- En pantallas < 1280 px de ancho se muestra un aviso: "El modo presentación necesita al menos 1366×768".

## Componentes clave y estados

| Componente | Estados | Notas |
|---|---|---|
| **Botón** (`primary`, `secondary`, `danger`, `ghost`) | reposo · hover (`action-hover`) · presionado (`scale(.98)`, 80 ms) · foco (anillo 2+2 px `focus`) · deshabilitado (`surface-2` + `ink-muted`, texto que explica qué falta) · cargando (spinner 16 px + texto "Enviando…", ancho fijo) | Alto 48 px, principal móvil 56 px. Texto 17 px/700. |
| **Tarjeta de plato (carta)** | disponible · quedan N · agotado · con foto / sin foto (placeholder crema con isotipo al 20 %) | Ver Carta QR. |
| **Fila de plato (mesera)** | disponible · quedan N · agotado (no tocable, `aria-disabled`) · con modificador obligatorio (icono `list-checks`) · agregado (contador "×2" en talavera) | 56 px de alto. |
| **Chip de categoría** | reposo · activa (barro 900 + crema) · foco | 40 px carta, 44 px mesera. |
| **Mesa (mapa)** | libre · ocupada · en cocina (con "2 de 5") · sin recoger (umbral) · cuenta · pendiente de envío (offline) | Ver tabla de mesera. |
| **Ticket de cocina** (solo lectura) | nuevo · a tiempo · atención · tarde · con nota general · con alergia · parcial (puntos + "ya salieron") · plato saliendo (colapso) · saliendo (fundido) · en cola | Ver Cocina. Sin estados de foco ni hover: nadie lo toca. |
| **Selector de propina** | ninguna elegida (estado inicial obligatorio) · 10 % · otro (abre campo numérico) · sin propina | Radiogroup accesible con flechas. |
| **Toast / banner** | éxito · atención (offline, sin recoger) · error · info | Toast 4–6 s con "Deshacer" (recogido, agotado); banner persistente para "sin recoger" y offline. |
| **Botón Recogido** | reposo (contorno éxito) · presionado · hecho (fila pasa a "Ya recogidos") · deshecho | 112×48 por plato; "Recoger todo" 56 px sólido. |
| **Chip de nota rápida** | reposo · activo (talavera + check) · activo con cantidad ("2 sin cebolla") | 44 px de alto. |
| **Caja de alergia** | vacía · con alergia (chip rojo sólido) · "Otra" con texto | Borde `danger` 2 px, escudo; se repite en la confirmación. |
| **Switch agotado / stepper porciones** | disponible · agotado (rojo) · con N porciones · 0 → pasa a agotado | 52×32 y 44 px por botón. |
| **Campo** | reposo (`line-strong`) · foco · error (borde `danger` + mensaje debajo con icono) · deshabilitado | Etiqueta siempre visible arriba, nunca solo placeholder. |
| **Indicador de conexión** | en línea (no se muestra) · reconectando (barra ámbar fina arriba) · sin conexión (banner ámbar con conteo de pedidos en cola) | Mesera y cocina. |
| **KPI** | cargando (skeleton) · valor · sin datos ("—" + texto) · en vivo | Dashboard. |

## Accesibilidad transversal

- Contraste AA en todo (tabla en `TOKENS.md`), AAA en texto principal de cocina.
- Foco visible siempre (`:focus-visible`), orden de tabulación natural, "Saltar al contenido" en dashboard y admin.
- `lang="es-CO"`, números con `Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })`.
- Cambios en vivo anunciados con `aria-live="polite"` (agotados en la carta, recordatorio "sin recoger" en la mesera); `assertive` solo para errores de envío.
- Zoom del navegador al 200 % sin pérdida en carta, mesera y caja.
- `prefers-reduced-motion` respetado (ver `TOKENS.md` §Motion).
