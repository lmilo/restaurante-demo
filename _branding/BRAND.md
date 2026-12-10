# Comal Azul: marca provisional

> Estado: **provisional** (fase 0, 2026-11-01). El nombre, logo y colores reales del cliente llegan después y se cargan en `tenants.settings` (`name`, `logoUrl`, `colors`). Ningún componente puede tener el nombre o el color escrito a mano: todo sale de tokens (ver `TOKENS.md` §Re-tematizar).

## Nombre

**Comal Azul · cocina mexicana**

- **Comal**: la plancha de barro donde se calientan las tortillas. Es la herramienta más casera de la cocina mexicana; no evoca una cadena ni un destino turístico, evoca la cocina de una casa.
- **Azul**: el azul de la talavera poblana y del maíz azul. Le da al nombre un color propio que también es el color secundario del sistema.
- Dos palabras cortas, fáciles de decir en Colombia, sin tildes problemáticas en URLs ni en el QR (`comalazul`).
- **Verificación**: búsqueda web (2026-11-01) sin coincidencias exactas de "Comal Azul" como restaurante o cadena. Existen restaurantes independientes llamados solo "Comal" (Berkeley, Ensenada, Guayaquil) y una cadena "Los Comales" en Chicago. Para una demo es suficiente; si el cliente quisiera conservarlo, toca revisar en SIC antes de registrarlo.
- Descartados: *Barro y Maíz* (existe "Maiz & Barro", Illinois), *Barro* (Adelaida, 2026), *Tres Comales* (muy cerca de "Los Comales"), *Achiote* (varios en EE. UU. y Filipinas).

## Concepto

**Fonda de barrio con oficio.** Un local pequeño donde se cocina con cuidado y se sirve en barro. La calidez sale de los materiales: barro, papel crema, azulejo, maíz. El disfraz queda fuera.

Dos registros en un mismo sistema:

| Registro | Superficies | Cómo se siente |
|---|---|---|
| **Casa** (cliente) | Carta QR, documento POS impreso | Cálido, tradicional, tranquilo. Serif con carácter, papel crema, terracota, una franja de talavera. |
| **Oficio** (personal) | Mesera, cocina, caja, dashboard, admin | Sobrio, alto contraste, rápido. La marca aparece en el logo y en la acción principal; nada decorativo compite con la información. |

## Voz y tono

Habla como una mesera buena de un local de barrio en Colombia: cercana, clara, sin afán y sin adornos.

- **Tuteo** al cliente y al personal ("Pídele a tu mesera", "Elige el término"). Nada de "usted" ni de voseo.
- **Español colombiano neutro.** Vocabulario mexicano solo en los nombres de los platos (suadero, campechano, totopos), con descripción en español claro: "Suadero: res cocinada lento en su grasa, picada fina".
- **Corto.** Botones de 1 a 3 palabras, con verbo: "Enviar a cocina", "Cobrar", "Marcar agotado".
- **Dinero claro.** Formato `$ 18.000` (es-CO, sin decimales). Siempre se dice si incluye INC.
- **Sin culpas ni alarmas.** Los errores dicen qué pasó y qué hacer, no "¡Ups!".
- **Sin emojis** en ninguna pantalla. Los estados se dicen con icono vectorial + palabra.

### Microcopy de referencia

**Botones**

| Contexto | Texto |
|---|---|
| Mesera: enviar pedido | **Enviar a cocina** |
| Mesera: confirmación grande | **Mesa 7 · Enviar 5 platos** / secundario: *Revisar* |
| Mesera: para llevar | **Nuevo para llevar** |
| Mesera: cuenta | **Pedir la cuenta** |
| Mesera: recogido | **Recogido** (por plato) / **Recoger todo (5 platos)** / toast: *Recogido: 2 Birria · Deshacer* |
| Mesera: notas | Chips **Sin cebolla**, **Salsa aparte**, **Poco picante**; campo *Escribe algo para cocina…* |
| Mesera: alergia | Caja **Alergia** con chips **Maní**, **Mariscos**, **Lácteos**, **Gluten**, **Otra…** |
| Mesera / caja: agotados | **Agotados** (acceso), switch **Agotado**, *Agotado por Paola · 12:40* |
| Cocina (TV, solo lectura) | Sin botones ni leyendas de teclas. Barra inferior: *En línea · actualizado hace 2 s* |
| Caja | **Cobrar $ 64.800**, **Dividir cuenta**, **Imprimir documento** |
| Caja: propina | **10 % · $ 6.000** / **Otro valor** / **Sin propina** |
| Admin | **Guardar cambios**, **Agregar plato**, **Descargar QR de la mesa** |
| Demo | **Reiniciar demo** |

**Estados vacíos**

- Mesera, sin mesas ocupadas: "Todo tranquilo por ahora. Toca una mesa para abrir un pedido."
- Cocina, sin tickets: "Sin pedidos pendientes." (grande, centrado, sin ilustración: a 3 m solo importa saber que no hay nada).
- Dashboard antes de la primera venta: "Hoy todavía no hay ventas. Los números aparecen apenas se cobre la primera cuenta."
- Carta, categoría vacía: "Esta sección vuelve pronto."
- Admin, sin platos: "Tu carta está vacía. Empieza por una categoría, por ejemplo *Tacos*."

**Agotado y porciones**

- Carta (cliente): chip **Agotado hoy**. Nunca "No disponible" (suena a error del sistema).
- Mesera: plato en gris, chip **Agotado**, no se puede tocar. Si lo intenta: "Se agotó hoy. Paola lo marcó a las 12:40."
- TV de cocina, al marcarse un agotado: "Gringa agotada por Paola" (aviso de 5 s en la barra inferior).
- Porciones: **Quedan 3** (cliente y mesera). En cocina: **QUEDAN 3**.
- Plato rechazado al sincronizar: "La gringa se agotó mientras enviabas. Quítala o cámbiala por otro plato."

**Recordatorios y cocina**

- Sin recoger: "**Mesa 2 lleva 25 min sin recoger** · 5 platos siguen en cocina."
- Varias: "+2 mesas sin recoger".
- TV, alergia: bloque **ALERGIA · Maní · puesto 2** (la palabra siempre en mayúsculas, nunca solo el icono).
- TV, nota general: "Cliente con afán", "Cumpleaños: postre al final".
- TV, parcial: "2 de 5 · ya salieron: 2 Suadero".
- TV, desbordamiento: "+3 en cola".
- TV, conexión: "Reconectando…" / "Sin conexión desde 12:40".

**Errores**

- Sin conexión (mesera): "Sin conexión. Tu pedido quedó guardado y se envía solo cuando vuelva el internet. No lo repitas."
- PIN errado: "Ese PIN no es. Te quedan 3 intentos."
- Cobro fallido: "No pudimos registrar el pago. Revisa la conexión e inténtalo otra vez; la cuenta sigue abierta."
- Modificador obligatorio: "Falta elegir el término de la carne."
- Cierre de caja con diferencia: "Hay una diferencia de $ 12.000 entre lo esperado y lo contado. Escribe el motivo para cerrar."

**Avisos legales (carta)**

- "Precios con INC incluido."
- Si la propina está activa: "La propina es voluntaria. Si quieres dejarla, díselo a tu mesera." (sin porcentaje sugerido en la carta).
- "Si tienes alguna alergia, cuéntale a tu mesera antes de pedir."

## Lo que NO se hace

- Sombreros, bigotes, calaveras, cactus caricatura, sarapes, papel picado de clip-art, tipografías "western" o "chili pepper". Tampoco ilustraciones de personajes.
- Emojis en la interfaz, incluido el de fuego para "picante": va el icono vectorial `flame` + la palabra.
- Decoración en las pantallas del personal: ni fotos de fondo, ni texturas, ni la franja de talavera (va solo en la carta y en el encabezado del POS).
- Color como única señal: cada estado lleva además palabra, icono o patrón.
- Terracota en botones del personal: ahí la acción es azul talavera, para no confundirse con el rojo de "Anular".
- Propina preseleccionada o "Sin propina" escondida o más pequeña.
- Gris sobre gris para "deshabilitado" que no se lee: el texto deshabilitado también cumple 4.5:1.
- Fotos de banco con texto o marcas visibles. Las fotos IA son provisionales (ver `fotos/INDEX.md`).
- Tipografía display (Young Serif) en botones, tablas o en la TV de cocina.

## Activos

| Archivo | Uso |
|---|---|
| `logo.svg` | Lockup a color. El isotipo lleva fondo crema propio; el wordmark cambia a crema con `prefers-color-scheme: dark`. En la app, mejor inline como componente para controlar el color del wordmark con el tema. |
| `logo-mono.svg` | Una tinta (`currentColor`). Documento POS en impresora térmica, sellos, favicon monocromo. |
| `isotipo.svg` | Solo el comal con la flor. Favicon, ícono de PWA, avatar. |
| `fotos/` | 24 fotos de platos generadas con IA, provisionales. |
| `preview.html` | Hoja de estilo visual. Ábrela directo en el navegador (solo carga Google Fonts y las fotos de `fotos/`). |
