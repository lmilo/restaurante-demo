# 03 — Marco colombiano, pagos, arquitectura y hosting para POS de restaurante

Fecha de corte: 1 de noviembre de 2026. Investigación web, sin asesoría legal ni tributaria.
Convención: **[oficial]** = texto normativo o página oficial; **[secundaria]** = prensa, blog contable o vendedor; **sin verificar** = no lo confirmé en una fuente confiable en esta sesión. Antes de producción, que un contador revise la sección 1.

---

## 1. Marco colombiano

### 1.1 Facturación electrónica: documento equivalente electrónico POS

**Norma base.** La Resolución DIAN 000165 de 2023 crea el "Documento equivalente electrónico tiquete de máquina registradora con sistema P.O.S." (POS electrónico). La modificaron la 000008 de 2024 (calendario) y la 000119 de 2024 (nombre y Anexo Técnico 1.0 del documento equivalente). Según la nota de vigencia del normograma, la 000119 quedó compilada en la **Resolución 227 de 2025**. No pude leer el texto de la 227/2025: **sin verificar** si cambió algún requisito.
- Texto compilado de la 165/2023 [oficial]: https://cancilleria.gov.co/normograma/compilacion/docs/resolucion_dian_0165_2023.htm
- Nota de compilación en la 227/2025 [oficial]: https://cancilleria.gov.co/normograma/compilacion/docs/resolucion_dian_0119_2024.htm

**Calendario.** Ya venció. Según la Res. 000008 de 2024: grandes contribuyentes desde el 1 de mayo de 2024, declarantes de renta desde el 1 de junio de 2024, y no declarantes y demás sujetos desde el 1 de julio de 2024. El tiquete POS en papel quedó solo para contingencias. Quien no quiera implementar el POS electrónico puede emitir **factura electrónica en el 100 % de sus operaciones**.
- INCP [secundaria]: https://incp.org.co/publicaciones/infoincp-publicaciones/impuestos/2024/02/dian-modifica-el-calendario-de-implementacion-del-p-o-s-y-demas-documentos-equivalentes/
- Siigo [secundaria]: https://www.siigo.com/blog/guia-pos-electronico
- Actualícese, sobre la opción de facturar todo [secundaria]: https://actualicese.com/conoce-cuando-aplica-el-pos-electronico-para-grandes-contribuyentes-que-exige-la-dian-y-como-opera-este-documento-equivalente/

**Tope de 5 UVT.** El límite de 5 UVT por tiquete viene del art. 616-1 ET y de la Res. 1092 de 2022, y regía para el **tiquete POS en papel**. El art. 16 de la Res. 165 dice que el electrónico se expide "independientemente del valor de la operación", y el Concepto DIAN 1563 de 2024 lo confirma.
- Concepto 1563 de 2024 [secundaria que cita a la DIAN]: https://accounter.co/normatividad/pos-electronico-soporte-de-costos-y-deducciones-en-renta-concepto-1563-dian-de-2024
- Algunos sitios en 2026 siguen hablando de un tope de 5 UVT para el POS (por ejemplo https://colombiatramita.co/dian-impuestos/pos-electronico-dian/). Lo considero desactualizado.
- Referencia en pesos: UVT 2026 = **$52.374** (Res. DIAN 000238 del 15-dic-2025), así que 5 UVT = $261.870 y 3.500 UVT = $183.309.000. Fuente [secundaria]: https://incp.org.co/publicaciones/infoincp-publicaciones/impuestos/2025/12/dian-fijo-en-52-374-en-valor-de-la-uvt-para-el-ano-gravable-2026/

**¿Puede el cliente pedir factura electrónica en vez del POS electrónico?** Siigo dice que no. No encontré la regla en el texto oficial: **sin verificar**. Para el diseño, soporta ambos tipos de documento y un flujo de "factura a nombre de" con NIT o cédula.

**Requisitos del POS electrónico.** Res. 165, art. 19 (comunes) y art. 20 num. 1 (específicos del POS) [oficial]. Estos son los campos que el sistema debe capturar o producir:
1. Denominación del documento.
2. Nombre o razón social y NIT del vendedor.
3. Discriminación de IVA, INC, impuesto a bolsas y otros impuestos, con su tarifa.
4. Consecutivo, más número, rango y vigencia autorizados por la DIAN.
5. Fecha y hora de generación, y fecha y hora de expedición.
6. Valor total.
7. Calidad de agente retenedor, autorretenedor, gran contribuyente o SIMPLE, cuando aplique.
8. Nombre y NIT del fabricante del software, y nombre del software.
9. **CUDE**.
10. **Código QR** con la URL de la DIAN en la representación gráfica.
11. Firma digital del emisor.
12. Entrega al adquirente junto con el "Documento validado por la DIAN" (contenedor electrónico).
13. Específicos del POS: cantidad, unidad de medida, descripción y código de cada bien o servicio, y tarifa de IVA o INC por producto (el software debe permitir programar "departamentos").

**Adquirente.** Si el documento no identifica al adquirente con nombre y número de identificación, no sirve como soporte de costos, deducciones ni impuestos descontables (art. 19, par. 1). Para el consumidor final anónimo, es una práctica conocida usar el identificador 222222222222; no lo verifiqué en el Anexo Técnico: **sin verificar**.

**Anulación y contingencia** (Res. 165) [oficial]:
- Art. 22: anulas o corriges con una **nota de ajuste**; no puedes ajustar notas de ajuste entre sí.
- Art. 37: si falla la DIAN, transmites dentro de las **48 h** siguientes a que se restablezca el servicio. Si falla tu sistema, expides un documento físico y transmites el electrónico dentro de las 48 h siguientes a superar el problema. Debes conservar los soportes del inconveniente.

**Quién no está obligado a facturar.** Entre otros, las personas naturales no responsables de IVA ni de INC (arts. 437 y 512-13 ET).
- Siigo [secundaria]: https://www.siigo.com/blog/guia-pos-electronico
- Art. 512-13 ET [compilación confiable]: https://estatuto.co/512-13. No es responsable del INC de restaurantes la persona natural que cumple todo esto: ingresos brutos de la actividad en el año anterior **inferiores a 3.500 UVT** y **máximo un establecimiento**. Si celebra una operación gravada individual de 3.500 UVT o más, debe inscribirse antes como responsable.

**Régimen SIMPLE.** La exención de INC para el SIMPLE solo rigió en 2022 (512-13 par. 5). Hoy el SIMPLE suma la tarifa del INC (8 %) a sus anticipos bimestrales (art. 908 ET, según Actualícese: https://actualicese.com/estatutotributario/908-2/). Que el contribuyente SIMPLE esté obligado a facturar electrónicamente lo afirma Siigo: **verificar con contador**.

**Implicación de diseño.** Una persona jurídica o un restaurante formal casi seguro está obligado. Una persona natural pequeña con un solo local puede no estarlo. El sistema debe permitir operar **sin fiscalización** (solo comprobante interno o pre-cuenta) **o con un proveedor tecnológico**, configurable por tenant.

### 1.2 ¿Proveedor tecnológico propio o integración por API?

Recomendación: **integrarte por API con un proveedor tecnológico autorizado. No te habilites como proveedor**. Para serlo necesitas autorización de la DIAN (por periodos de 5 años, según https://sovos.com/es/blog/iva/colombia-extiende-plazo-implementacion-documento-soporte/), además de firma digital, XML UBL 2.1, el Anexo Técnico y la responsabilidad operativa. Esa carga desproporcionada no tiene sentido para una demo ni para un SaaS pequeño.

| Proveedor | ¿Expone documento equivalente POS por API? | Precio | Fuente |
|---|---|---|---|
| **Alegra** | Un SDK de terceros generado desde la especificación lista `POST /equivalent-documents/pos` y notas de ajuste. La página oficial que revisé no lo muestra: **sin verificar oficialmente**. Sus términos exigen autorización escrita antes de comercializar un producto sobre la API (según Apideck). | Planes POS de $25.900 a $199.900/mes (mensual). Facturas ilimitadas; no dice si cubren el POS electrónico. | https://www.alegra.com/colombia/pos/precios/ · https://pypi.org/project/alegra-sdk-python/ · https://developers.apideck.com/apis/accounting/alegra/overview · https://developer.alegra.com/ |
| **Factus** | La documentación pública lista factura (incluye contingencia tipo 03), notas, documento soporte y nómina. **No lista POS electrónico**. Autenticación OAuth2. | Por WhatsApp, en "paquetes de documentos": **sin precio público**. | https://www.factus.com.co/ · https://developers.factus.com.co/ |
| **Siigo** | Sus planes POS y GastroBar dicen explícitamente que la emisión ilimitada **no incluye** el documento equivalente electrónico POS. No encontré una API pública para integradores. | Facturación desde $9.992/mes (24 docs/año, pago anual). POS desde $28.750/mes. GastroBar PRO $87.494/mes (anual). | https://www.siigo.com/promociones |
| **The Factory HKA** | Proveedor autorizado según un contrato de distribución. API de Colombia no pública. | Por cotización. El certificado digital y la bolsa de documentos se compran aparte. | https://www.contapyme.com/acuerdos/facturacion-electronica/tfhka.pdf |
| **Dataico, Facture y otros** | No encontré precios ni documentación pública. | **Sin verificar** | — |

**Conclusión práctica.** No hay un precio público por documento confiable. Pide cotización a 2 o 3 proveedores y pregunta explícitamente cuatro cosas: (a) si tienen endpoint de documento equivalente POS electrónico, (b) si tienen sandbox, (c) si permiten reventa o multi-NIT para SaaS, y (d) el costo por documento. Plan B legal: emitir **factura electrónica** para todo (Res. 165 lo permite), y con eso cualquier API de factura sirve, Factus incluida.

### 1.3 Impuesto al consumo (INC) frente a IVA

- **Art. 426 ET** (modificado por la Ley 2010 de 2019, art. 2): el expendio de comidas y bebidas en restaurantes, cafeterías, panaderías, bares, etc. es **servicio excluido de IVA** y está sujeto al **INC**. **Excepción: las franquicias causan IVA** (Oficios DIAN 8006 y 8262 de 2019). https://estatuto.co/426
- **Art. 512-9 ET**: la tarifa es del **8 % sobre todo consumo**. La base es el precio total, incluidas las bebidas acompañantes. El INC **se discrimina en la cuenta** y se incluye en el precio al público. **La propina no hace parte de la base del INC.** El domicilio también está gravado (Oficio 904106 de 2022). https://estatuto.co/512-9
- Impacto en el modelo: cada producto lleva su tratamiento tributario (INC 8 %, IVA 19 % si es franquicia o se vende un bien no preparado, excluido). Guarda una instantánea de tarifa e impuesto por línea, con precios que ya incluyen impuestos y el desglose calculado. La propina va **fuera** de la base.

### 1.4 Propina voluntaria: Ley 1935 de 2018 e instrucciones de la SIC

Ley 1935 de 2018 [oficial]: https://normativa.colpensiones.gov.co/colpensiones/docs/ley_1935_2018.htm (también en https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=87873)
- **Art. 1**: aplica a establecimientos de alimentos, bebidas o espectáculos, y a cualquier lugar donde se sugiera propina.
- **Art. 2**: la propina es un reconocimiento **voluntario** del consumidor. El establecimiento puede sugerirla.
- **Art. 3**: si se sugiere e incorpora a la factura con aceptación del cliente, **no puede superar el 10 %** del valor del servicio. La SIC fija cómo informar.
- **Art. 4**: la factura o documento equivalente se entrega **antes de pagar**, con el detalle de cada producto, su valor unitario y el total. Quien atiende **debe preguntar** si el cliente quiere incluir la propina o prefiere indicar otro valor.
- **Art. 5**: la propina pertenece **solo a la cadena de servicio**. Si no hay acuerdo, se reparte por partes iguales en un plazo máximo de un mes. Dueños y administradores no pueden intervenir en el reparto, usarla para gastos ni retenerla. **No es salario** ni factor salarial.
- **Art. 6**: la SIC vigila.

Instrucciones de la SIC (actualización de la Circular Única, septiembre de 2022) [secundaria, prensa]: https://www.lafm.com.co/economia/asi-quedaron-las-nuevas-instrucciones-sobre-las-propinas-en-colombia · https://forbes.co/2022/09/14/actualidad/superindustria-actualizo-las-instrucciones-sobre-propinas-en-el-pais
- Deben fijarse avisos en las entradas, en las cartas y en las listas de precios sobre la voluntariedad y la destinación de la propina, y sobre la posibilidad de acudir a la SIC.
- Al pedir la cuenta se pregunta. El cliente puede modificar el valor **incluso después de facturar** si no se le preguntó.
- **Precios**: lista o carta **física** visible; si es carta, al menos una visible antes de entrar. **No se puede exigir registro ni datos personales para ver precios.** Nada de textos engañosos como "20k".
- Multas de hasta 2.000 SMMLV.
- No encontré el número exacto de la circular ni si una carta QR sustituye a la física: **sin verificar**. Por la regla de la carta física, el menú QR debe ser **complementario** y no debe pedir datos al cliente.

**Implicaciones de diseño:**
- `tip_amount` va por cuenta o por pago, separado del subtotal y del impuesto.
- En la pre-cuenta: un selector "¿Deseas incluir propina voluntaria? 10 % / otro valor / no", con default neutral (que el cliente decida) y un tope del 10 % solo para el valor *sugerido*.
- Leyenda fija en la pre-cuenta y en el menú QR: "La propina es voluntaria…".
- Reporte de propinas por turno y por empleado para el reparto. El sistema solo informa; no "asigna" propinas al dueño.
- Si lo hace el proveedor fiscal, el campo de propina va como cargo no gravado (validar con el proveedor).

### 1.5 Protección de datos (Ley 1581 de 2012 y Decreto 1377 de 2013, hoy en el DUR 1074 de 2015)

Fuentes: Ley 1581 [oficial] https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981 · Decreto 1377 [oficial] https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=53646 · Concepto SIC 15-283428 [oficial] https://www.sic.gov.co/sites/default/files/normatividad/Concepto_15-283428.pdf
- La autorización debe ser **previa, expresa e informada**. Para la SIC no existe consentimiento tácito; el silencio no vale.
- Debes tener **política de tratamiento** y **aviso de privacidad** a más tardar al recoger los datos.
- El responsable debe conservar prueba de la autorización e informar la finalidad (art. 17).
- **RNBD**: solo se inscriben las sociedades y ESAL con activos totales **superiores a 100.000 UVT** y las entidades públicas (Decreto 090 de 2018). Un restaurante pequeño normalmente no está obligado, pero el resto de deberes sí aplica. https://www.hklaw.com/es/insights/publications/2025/01/obligaciones-del-registro-nacional-de-bases-de-datos-personales
- Roles en el SaaS: el restaurante es **Responsable** y tú eres **Encargado**. Necesitas un **contrato de transmisión** de datos (Decreto 1377, art. 25) y cuidar la transferencia internacional si el hosting está fuera de Colombia (Circular SIC 005 de 2017, lista de países adecuados): **sin verificar en esta sesión**.

**Implicaciones de diseño:**
- Minimiza: el pedido no necesita datos personales. Captura nombre, documento y correo solo cuando el cliente pide factura a su nombre (obligación legal) o se inscribe a fidelización (con checkbox de autorización desmarcado, más fecha, versión de la política e IP).
- Tabla `consents` y endpoint para ejercer el hábeas data (consultar, actualizar, suprimir).
- No mezcles la base de clientes entre tenants.

---

## 2. Medios de pago en Colombia

| Medio | Estado (nov. 2026) | Integración realista |
|---|---|---|
| **Efectivo** | Dominante en lo informal | Registro y arqueo |
| **Datáfono Bold** | **API Integrations (beta)**: tu app envía el cobro al datáfono vía `https://integrations.api.bold.co` con `x-api-key`. Métodos `POS` (tarjeta), `NEQUI`, `DAVIPLATA`, `PAY_BY_LINK`. Tiene sandbox. Requiere datáfono compatible encendido con la app abierta. https://developers.bold.co/api-integrations/integration · https://developers.bold.co/api-integrations/integration-sandbox | **v2**: es el único datáfono con API pública documentada que encontré. Tarifa: se cita 2,99 % por transacción o débito 1,79 % / crédito 2,69 % según la fuente; sin fecha y **sin verificar** (la página oficial de tarifas no cargó). |
| **Wompi (Bancolombia)** | En sep./oct. 2026 se reportó QR al **1 % + IVA** (cuentas Bancolombia o Nequi; según la nota, el QR aplica a personas naturales). Plan avanzado 2,65 % + $700 + IVA. Tarjeta presencial en Nequi Negocios 1,99 % + IVA. https://www.enter.co/fintech/wompi-baja-la-tarifa-del-qr-al-1-y-amplia-los-pagos-desde-el-celular/ | Fuerte para pago en línea o link. Para presencial no encontré una API de datáfono equivalente a la de Bold. |
| **Redeban / Credibanco** | Credibanco acepta QR Bre-B en sus datáfonos y concilia en HubConnect. Redeban expone API/SDK e "integración a caja" bajo contrato. https://dplnews.com/colombia-credibanco-mejora-la-experiencia-de-los-comercios-con-el-sistema-de-pagos-inmediatos-bre-b/ · https://www.redeban.com/sites/default/files/2026-03/Guia%20del%20Cliente%20Pagos%20Inmediatos%20Marzo%202026.pdf | Sin documentación pública para integradores: es una negociación comercial. Fuera de alcance para v1 y v2. |
| **Nequi** | APIs oficiales: pago **push** (el POS inicia el cobro y el cliente aprueba en la app), **QR dinámico**, suscripciones. Requiere contrato, certificación (casos de prueba en JSON) y llaves de producción. https://www.nequi.com.co/negocios/apis · https://www.nequi.com.co/negocios/como-te-integras | **v2/v3**: el push encaja bien con la mesera, pero el onboarding lo hace cada comercio. |
| **Daviplata** | No investigué su API directa. Bold la soporta en su API de datáfono. | Vía Bold o solo registro |
| **Bre-B** | Operación masiva desde el **6-oct-2025**. A abril de 2026: más de 670 millones de transacciones, más de 34 millones de usuarios, más de 103 millones de llaves y QR interoperable para comercios. https://banrep.gov.co/es/noticias/seis-meses-bre-b-acumula-34-millones-usuarios · Al año (oct. 2026): más de 116 millones de llaves. El BanRep exige una **"Referencia de Pago"** en los QR estáticos y dinámicos (ajuste a la Circular DSP-465; los plazos no aparecen en la nota). https://www.diariodelsur.com.co/noticias/banco-de-la-republica-cumple-un-ano-con-bre-b-y-ajusta-reglas-para-codigos-qr | **v1**: mostrar el QR o la llave del comercio (generados por su banco) y registrar la referencia. No hay API abierta de Bre-B para terceros que no sean entidades participantes. La conciliación automática depende del banco o adquirente: **sin verificar**. |

**Recomendación v1.** **No integres ningún medio de pago.** Registra el medio, la referencia y el monto, con pagos divididos y mixtos:
- `payment_method` (efectivo, tarjeta-datáfono, Nequi, Daviplata, Bre-B, transferencia, otro).
- `reference` (últimos 4 dígitos o número de aprobación).
- `amount` y `tip_amount`.
- `received_amount` y `change_amount` para el efectivo.
- Pantalla de "cobrar" que muestre el QR Bre-B estático del comercio como imagen subida por el tenant.

**v2.** Adapter de Bold API Integrations, en beta. Mantén la interfaz `PaymentTerminal` abstracta para poder enchufar más adelante Nequi push o Wompi.

---

## 3. Arquitectura con camino a SaaS

### 3.1 Multi-tenancy

| Modelo | Pros | Contras | Veredicto |
|---|---|---|---|
| **Pool: `tenant_id` por fila + RLS** | Una sola migración y un solo backup. Lo más barato. Onboarding instantáneo. | El aislamiento depende de la disciplina; los errores de RLS son silenciosos. | **Elegido** |
| Bridge: schema por tenant | Aislamiento lógico | Las migraciones se multiplican por N y el onboarding es complejo. AWS recomienda BD por tenant antes que schema por tenant, porque los schemas no separan los datos en disco. | No |
| Silo: BD por tenant | Aislamiento máximo | Costo y operación por N | Solo como salida para un cliente grande |

Fuentes: AWS sobre RLS [oficial del proveedor] https://aws.amazon.com/blogs/database/multi-tenant-data-isolation-with-postgresql-row-level-security · AWS sobre patrones silo/bridge/pool https://aws.amazon.com/blogs/database/choose-the-right-postgresql-data-access-pattern-for-your-saas-application/ · Documentación de PostgreSQL sobre RLS https://www.postgresql.org/docs/current/ddl-rowsecurity.html

**Reglas concretas:**
1. Pon `tenant_id` en **todas** las tablas de negocio, también las hijas como `order_items` y `payments`. Ejemplo de lo que no debes hacer: en `satisfecho/pos`, `OrderItem` no tiene `tenant_id` mientras `Order` sí.
2. Usa FKs compuestas `(tenant_id, order_id) → orders(tenant_id, id)` para que sea imposible cruzar tenants por FK. Índices con `tenant_id` primero.
3. RLS: `ENABLE` + **`FORCE ROW LEVEL SECURITY`**, porque el dueño de la tabla se salta RLS por defecto. La app se conecta con un rol **que no es dueño ni tiene `BYPASSRLS`**. Superusuarios y `BYPASSRLS` siempre se saltan RLS.
4. El tenant se fija por transacción con `SELECT set_config('app.tenant_id', $1, true)`. El `true` lo deja local a la transacción, y así el valor no sobrevive en conexiones reutilizadas por pgBouncer en modo transacción. AWS advierte del riesgo de las variables de sesión con pooling.
5. Política del tipo `USING (tenant_id = current_setting('app.tenant_id')::uuid)`. Sin `WITH CHECK` explícito, se usa el mismo `USING`. Sin políticas, RLS deniega todo por defecto.
6. RLS es **defensa en profundidad**: el repositorio igual filtra por `tenant_id`. Agrega un test automático que recorra todas las tablas y verifique `relrowsecurity` y `relforcerowsecurity`, y otro que intente leer datos de otro tenant.
7. Usa IDs **UUIDv7** generados en el cliente. Te sirven para offline e idempotencia, y para no exponer IDs secuenciales.
8. Ojo: `TRUNCATE`, `REFERENCES` y las comprobaciones de unicidad o FK no pasan por RLS. Un `UNIQUE` global filtra existencia entre tenants, así que haz los `UNIQUE` compuestos con `tenant_id`.

### 3.2 Tiempo real (cocina, KDS)

- **Postgres LISTEN/NOTIFY** [oficial: https://www.postgresql.org/docs/current/sql-notify.html]:
  - El payload debe ser menor de 8.000 bytes.
  - Se entrega **solo al hacer commit** y en orden de commit.
  - No se guarda para sesiones que no estén escuchando (es una inferencia: la documentación solo dice que se entrega a quienes hicieron `LISTEN`).
  - Requiere una conexión dedicada, que **no funciona tras pgBouncer en modo transacción**: usa conexión directa para el listener.
- **Supabase Realtime** [oficial: https://supabase.com/docs/guides/realtime/postgres-changes]:
  - Postgres Changes autoriza cada evento contra cada suscriptor y procesa en **un solo hilo**.
  - Por encima de unos 3.000 suscriptores la documentación recomienda **Broadcast**.
  - Límites: Free con 200 conexiones concurrentes y 2 millones de mensajes al mes; Pro con 500 conexiones y 5 millones de mensajes (https://supabase.com/pricing).
- **Cloudflare Durable Objects + WebSocket Hibernation**: escala barato por "sala" (un tenant o local = un objeto), pero te saca de Postgres como fuente de eventos. https://developers.cloudflare.com/workers/platform/pricing/

**Recomendación.** El backend propio emite **SSE** (o WebSocket) por canal `tenant:{id}:station:{id}`. La fuente del evento es Postgres:
1. La transacción que cambia el estado escribe en una tabla `order_events` (append-only, con `seq` monotónico por tenant) y hace `pg_notify('orders', '<tenant>:<seq>')`.
2. Un listener en el backend reenvía el evento a los clientes conectados.
3. El cliente guarda su `last_seq` y al reconectar pide `GET /events?after=seq`. Esto tapa la no durabilidad de NOTIFY y los cortes de wifi de la cocina.

Por qué no Supabase Realtime de entrada: te ata al proveedor. Es válido si eliges Supabase como plataforma completa; en ese caso usa **Broadcast** con `seq` + refetch, no Postgres Changes. Por qué SSE en el KDS: el flujo es unidireccional (las acciones van por POST), reconecta solo y atraviesa proxies sin problema. Cuando escale a varias instancias, sustituye NOTIFY por Redis o NATS pub/sub, o mantén NOTIFY si todos los nodos escuchan.

### 3.3 PWA offline para meseros

**Restricciones verificadas:**
- **Background Sync API** es "Limited availability" y no es Baseline (MDN: https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API). En la práctica solo funciona en Chromium, aunque eso último no lo verifiqué en la tabla de MDN. No dependas de ella: sincroniza con `online`, `visibilitychange` y un intervalo.
- **Safari/WebKit** puede desalojar el almacenamiento de orígenes sin interacción "por un tiempo" (vía ITP) y usa LRU. `navigator.storage.persist()` se concede por heurística (por ejemplo, si la app se abre como web app de pantalla de inicio) y no está garantizado (https://webkit.org/blog/14403/updates-to-storage-policy/). La cifra de "7 días" que repiten los blogs no aparece en ese post: **sin verificar**.

**Diseño recomendado: offline-tolerant, no offline-first completo:**
- El menú, los precios, las mesas y la lista de agotados van a **IndexedDB** (Dexie), con un service worker que cachea el shell.
- Las acciones del mesero son **comandos** en un **outbox** local: `{id: uuidv7, idempotency_key, type: 'add_items'|'send_to_kitchen'|..., payload, created_at}`. El servidor guarda la `idempotency_key` con `UNIQUE (tenant_id, key)`; `satisfecho/pos` hace lo mismo con `OfflineOrderIdempotency`.
- **El servidor es la autoridad.** Los conflictos se reducen por diseño:
  - Agregar ítems es append-only y no choca.
  - Las transiciones de estado se validan en el servidor con una máquina de estados.
  - Agotados: si el ítem se agotó mientras el mesero estaba offline, el servidor rechaza esa línea y la marca `rejected_sold_out`, y la UI le avisa al mesero.
  - Para editar la misma orden desde dos dispositivos, usa versión optimista (`version` int) y rechaza con 409 para que el cliente vuelva a basarse en el estado actual.
- **Siempre en línea:** cobro y cierre de caja, emisión DIAN (o cola de contingencia con plazo de 48 h, ver 1.1) y el KDS (que es local al wifi del restaurante).
- **Motores de sync** como PowerSync, Electric o Replicache resuelven esto genéricamente, pero son sobreingeniería para v1. Reconsidéralos si el offline real (horas sin internet) resulta ser un requisito. Fuente [secundaria]: https://devtoollab.com/blog/local-first-apps-crdt-sync-engine-guide
- **Alternativa robusta** si el internet del local es malo: un servidor en LAN, como hace `Raktim94/nodedr-restaurant-pos`. Esa arquitectura es otra y no conviene para un SaaS.

### 3.4 Modelo de datos típico (mínimo para v1)

```
tenants(id, name, nit, tax_regime, fiscal_provider, fiscal_config jsonb, settings jsonb)
locations(id, tenant_id, name, address)                         -- sede; preparado para multi-sede
users(id, tenant_id, name, role[admin|cajero|mesero|cocina], pin_hash)
floors(id, tenant_id, location_id, name, sort)
tables(id, tenant_id, floor_id, label, seats, shape, pos_x, pos_y, parent_table_id, qr_token)
stations(id, tenant_id, location_id, name)                      -- cocina, bar, parrilla
categories(id, tenant_id, name, sort, default_station_id)
products(id, tenant_id, category_id, name, price, tax_code[INC8|IVA19|EXCL], station_id,
         is_available, sold_out_until, sku)
modifier_groups(id, tenant_id, name, min_select, max_select)    -- "término", "acompañante"
modifiers(id, tenant_id, group_id, name, price_delta)
product_modifier_groups(tenant_id, product_id, group_id, sort)
orders(id uuid, tenant_id, location_id, table_id, opened_by, channel[mesa|llevar|qr],
       status[open|sent|partially_paid|paid|void], guests, version, opened_at, closed_at)
order_items(id uuid, tenant_id, order_id, product_id, name_snapshot, unit_price_snapshot,
            qty, tax_code_snapshot, tax_amount, notes, course, seat,
            status[draft|sent|preparing|ready|served|void|rejected_sold_out],
            station_id, sent_at, ready_at, voided_by, void_reason)
order_item_modifiers(id, tenant_id, order_item_id, modifier_id, name_snapshot, price_delta_snapshot)
order_events(seq bigserial, tenant_id, order_id, type, payload jsonb, actor_id, at)  -- feed tiempo real y auditoría
cash_sessions(id, tenant_id, location_id, opened_by, opened_at, opening_float,
              closed_by, closed_at, counted_cash, expected_cash, difference, notes)  -- turno y arqueo
cash_movements(id, tenant_id, cash_session_id, type[in|out], amount, reason, actor_id)
payments(id uuid, tenant_id, order_id, cash_session_id, method, amount, tip_amount,
         received_amount, change_amount, reference, created_by, voided_at)
payment_allocations(tenant_id, payment_id, order_item_id, amount)    -- dividir la cuenta por ítem
fiscal_documents(id, tenant_id, order_id, type[pos_electronico|factura|nota_ajuste|interno],
                 provider, provider_doc_id, number, cude_cufe, qr_url, status, payload, error, issued_at)
customers(id, tenant_id, doc_type, doc_number, name, email)     -- solo si piden factura o se fidelizan
consents(id, tenant_id, customer_id, policy_version, granted_at, channel, ip)
idempotency_keys(tenant_id, key, response_hash, created_at)  UNIQUE(tenant_id, key)
```

Notas:
- **Dinero en enteros** (pesos, sin decimales; el COP no usa centavos en la práctica).
- Instantánea de nombre, precio e impuesto en cada línea.
- Estados **por ítem** para el KDS, con el estado de la orden derivado. Nunca borres: anula con motivo.
- El arqueo se calcula así: esperado = fondo inicial + efectivo cobrado + entradas − salidas. Diferencia = contado − esperado. Odoo `pos.session` usa exactamente ese patrón: `cash_register_balance_start`, `cash_register_balance_end` y `cash_register_balance_end_real`, de modo que la diferencia es real − teórico.

### 3.5 Repositorios open source para estudiar (datos de GitHub vía `gh api`, 1-nov-2026)

| Repo | Stars / licencia / último push | Qué rescatar |
|---|---|---|
| **odoo/odoo** (`addons/point_of_sale`, `addons/pos_restaurant`, `pos_self_order`) | 55k / LGPL core / activo | `restaurant.floor` y `restaurant.table` (`seats`, `shape`, posición, `parent_id` para unir mesas). `pos.session` con fondo inicial, cierre teórico y real, y notas de apertura y cierre. `pos_self_order` como referencia de menú QR. Es el modelo de referencia más maduro. |
| **satisfecho/pos** (FastAPI + Angular + Postgres) | 66 / AGPL-3.0 / oct. 2026 | **El más parecido a tu caso.** Multi-tenant por `tenant_id`, `KitchenStation`, `OrderItemStatus` por ítem, `OrderPayment` + `OrderPaymentItem` (dividir cuenta por línea, propina por pago), `OfflineOrderIdempotency`, instantáneas de precio e impuesto, soft-delete con motivo. Antipatrón: `OrderItem` sin `tenant_id`. **AGPL: estudia el modelo, no copies código a un SaaS cerrado.** |
| **tastyigniter/TastyIgniter** (Laravel) | 3.8k / MIT / oct. 2026 | Menú en línea, opciones de menú y reservas. Útil para el menú QR y los modificadores. |
| **Raktim94/nodedr-restaurant-pos** (NestJS + Next.js + Postgres) | 273 / AGPL-3.0 / activo | Offline-first en servidor LAN, KDS, QR ordering. Referencia si el internet del cliente es malo. |
| **ahmedali5530/restaurant-pos** (POSR: React + SurrealDB + IndexedDB + WebSockets) | 80 / source-available (PSAL) / activo | Flujo de mesas, asientos, modificadores, rutas de cocina y fiscalización vía "Integration Manager" por eventos (patrón adapter para la DIAN). Licencia no OSI. |
| **emreeren/SambaPOS-3** (C#) | 555 / sin licencia declarada / 2022 | Modelo clásico de tickets, órdenes, estados y reglas. Solo conceptual. |

Descarté proyectos de 1 a 3 estrellas (`lostal/tally`, `OpenTill`, `CulinaryOS`, `OpenEats`) por falta de madurez.

---

## 4. Hosting y costos (USD, noviembre de 2026)

| Servicio | Gratis | Producción pequeña | Notas | Fuente |
|---|---|---|---|---|
| **Render** | Web service free: **se duerme tras 15 min sin tráfico (incluye mensajes WebSocket)**, arranque de unos 60 s, 750 h al mes. Postgres free **expira a los 30 días** (14 de gracia y luego se borra), 1 GB, sin backups. | Starter **$7/mes** (0,5 CPU / 512 MB) + Postgres Basic-256mb **$6/mes**: unos $13–14/mes (cifras de terceros; la página oficial no cargó: **sin verificar oficialmente**). | Con el free tier, el KDS se cae en demo. Avisa del arranque de unos 50–60 s al compartir el enlace. | https://render.com/docs/free · https://render.com/docs/compute-plans · https://render.com/articles/how-much-does-cloud-application-hosting-cost-for-small-businesses |
| **Neon** (Postgres) | 100 CU-h/proyecto/mes, 0,5–1 GB/proyecto, scale-to-zero a los 5 min (no se puede desactivar). | Launch: pago por uso, **$0,106/CU-h**, $0,35/GB-mes, sin mínimo. Ejemplo intermitente: unos $15/mes. | El arranque en frío al despertar afecta al primer request. El listener de NOTIFY mantiene viva la compute, así que evalúa el costo. | https://neon.com/pricing |
| **Supabase** | 500 MB, **pausa tras 1 semana sin actividad**, 2 proyectos, Realtime 200 conexiones / 2 M mensajes. | Pro **$25/mes** (incluye $10 de compute = 1 Micro), 8 GB, sin pausa, Realtime 500 conexiones / 5 M mensajes. | Auth + Postgres + Realtime + Storage en un solo lugar | https://supabase.com/pricing |
| **Fly.io** | **Sin free tier** (prueba de 2 h o 7 días) | shared-cpu-1x 256 MB $2,19, 512 MB $3,69, 1 GB $6,70 al mes. Volúmenes $0,15/GB. Managed Postgres desde **$38/mes**. | Autostop: pagas solo lo que corre. | https://docs.fly.io/about/pricing |
| **Railway** | Trial de $5 por 30 días; Free con $1 al mes | Hobby **$5/mes** con $5 de uso incluidos; RAM unos $10/GB-mes, CPU unos $20/vCPU-mes | Postgres como servicio con volumen ($0,15/GB) | https://railway.com/pricing |
| **Cloudflare** | Workers 100k req/día. DO, D1 y Hyperdrive con capa gratuita. | Workers Paid **$5/mes** mínimo. DO con hibernación de WebSocket (lo inactivo no paga duración). | Pages o Workers para el front estático y el menú QR | https://developers.cloudflare.com/workers/platform/pricing/ |

**Recomendaciones de hosting:**
- **Demo (unos $0–7/mes)**: front PWA en Cloudflare Pages (gratis), API en Render free o Starter y Postgres en Neon free. Sigue el patrón de `gestion-glosas` (Render + Neon + R2), como dice la lección de Personal. **Si la demo incluye el KDS en vivo, paga Render Starter ($7) durante la demo**, porque el free tier corta los WebSockets y SSE a los 15 min y tarda unos 60 s en despertar. Postgres free de Render no sirve: se borra a los 30 + 14 días.
- **Producción pequeña (unos $20–35/mes)**: Render Starter ($7) + Neon Launch (unos $5–15) + R2. Otra opción es Supabase Pro ($25) si decides usar su Auth y Realtime.

---

## 5. Riesgos

1. **Fiscal (alto).** Elegir un proveedor sin endpoint de POS electrónico, o sin modelo multi-NIT o de reventa, bloquea el paso a SaaS. Mitigación: interfaz `FiscalProvider` desde el día 1, cotizar 2 o 3 proveedores y tener como plan B la factura electrónica para todo.
2. **Normativo sin cerrar.** Si el cliente puede exigir factura en vez del POS electrónico, el contenido de la Res. 227 de 2025, el número de la circular de la SIC sobre propinas y la validez de la carta QR frente a la física quedan **sin verificar**. Valídalo con un contador antes del go-live.
3. **Propina mal implementada.** Default preseleccionado, más del 10 % sugerido o la propina dentro de la base del INC son fuente de multas de la SIC y de reclamos.
4. **Fuga entre tenants.** RLS mal configurado falla en silencio (devuelve 0 filas, no un error). Tablas hijas sin `tenant_id`, el rol dueño o pgBouncer con `SET` de sesión son los vectores típicos. Mitigación: tests automáticos de aislamiento y `set_config(..., true)`.
5. **Offline.** Desalojo de IndexedDB en iOS, Background Sync sin soporte en Safari, y pedidos duplicados sin idempotencia. Mitigación: outbox + idempotency key + servidor autoritativo, y nunca cobrar offline sin un registro de contingencia.
6. **Tiempo real.** NOTIFY no es durable y el wifi de cocina es inestable. Mitigación: `seq` + replay al reconectar, y un indicador visible de conexión en el KDS.
7. **Hosting gratuito.** Render free duerme y borra su Postgres; Supabase free se pausa a la semana. Ninguno sirve para la operación real de un restaurante.
8. **Pagos.** La API de Bold está en beta. Nequi y los adquirentes exigen contrato y certificación por comercio, y las tarifas cambian seguido (las de Bold están sin verificar). Por eso v1 solo registra.
9. **Licencias.** Las referencias AGPL (`satisfecho`, `nodedr`) y PSAL (POSR) no se pueden copiar a un SaaS propietario. Úsalas solo como inspiración de modelo.
10. **Datos personales.** Exigir datos para ver el menú QR está prohibido por la SIC. Recoger correos sin autorización expresa y sin política infringe la Ley 1581. Falta el contrato de transmisión Responsable–Encargado.
