# Módulo Pedidos

> Manifiesto en prosa según `Analisis/41-arquitectura-por-capas.md` §3.1, con
> lo que el módulo es hoy (§3.2 y §5). El manifiesto ejecutable vive en
> `registro.ts` cuando F2 lo cree. Sin secretos ni identificadores.

## Manifiesto

| Campo | Valor hoy |
|---|---|
| **Qué contiene hoy** | `pedidos`, checkout del carrito (dentro de `catalogoWeb.ts`), `Pedidos.tsx`, `Memoria del carrito` |
| **Depende de** | Productos |
| **Límite por plan** | — |
| **Configuración** | `config/pedidos` (hoy dentro de `config/venta`), con lista blanca por manifiesto |
| **Colecciones** | `pedidos` |
| **Pestañas** | Pedidos (`admin` y `oper`) |
| **Prompt** | fragmento de venta del prompt (`Flujos/prompts/modulos/pedidos.md`, hoy dentro del prompt del Demo B) |
| **Herramientas** | las del carrito del esqueleto de venta |
| **Nodos (lo que queda en n8n)** | nodos Code del Demo B sin extraer (15, con Core, Cobros y Catálogo web); F2 los extrae con `ensamblar-flujo.mjs extraer` |
| **Ganchos** | `alCierre` (venta) |
| **Mensajes por conversación** | 0 (la Function; el rescate de 22 h lo envía el flujo n8n consumidor, +1 por conversación rescatada) |
| **Pruebas** | `carrito-podado.test.ts`, `demo-b-catalogo.test.ts`, `entrantes-por-tipo.test.ts`; la suite del Demo B |

**Ubicación compartida (05/10/2026):** si un pedido de delivery trae `ubicacion { lat, lng }` (opcional; la escribe el servidor desde el catálogo web), `Pedidos.tsx` muestra «Ubicación compartida · Abrir en Maps». El enlace se arma solo con `ubicacion.ts` (`ubicacionValida` / `enlaceAMaps`: números finitos, rango, no (0,0), 5 decimales) y se abre con `target="_blank" rel="noopener noreferrer"`; nunca se usa texto ni URL del pedido. Las reglas de `pedidos` ya permiten leer el documento entero a quien lee conversaciones, sin lista de campos: no cambian. Prueba: `admin/pruebas/modulos/pedidos/ubicacion.test.ts`. Mensajes: 0.

**Pedido de catálogo externo (B5a, 09/11/2026; Casa Bermejo / NovuTienda).** `armarPedidoWa` acepta, además de las líneas del catálogo propio, líneas con la forma cerrada `{externa: true, id, nombre, cantidad, precioCentavos, moneda, detalle?, subtotalCentavos?}` (cualquier otra clave descarta la línea). Solo entran si el tenant tiene el DATO `tenants/{t}/config/pedidos.catalogoExterno = {activo: true, monedas: ['BOB'|'ARS']}` (lo escribe el servidor; las reglas no abren `config/pedidos` al cliente; sin el dato el comportamiento es el de siempre, probado). Congela id (`^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$`, sin `__`; es el `productoId` que se enviará a NovuTienda), nombre, precio y moneda declarados por el flujo, porque ese catálogo no está en Firestore y el servidor no puede recalcularlos; sí los acota (precio entero 1..100.000.000 centavos, ARS en múltiplos de 100, moneda dentro de las habilitadas, una sola moneda por pedido, cantidad entera 1..`MAX_UNIDADES_WA`, hasta `MAX_LINEAS_WA`, ids repetidos descartados) y recalcula subtotales y total; un `subtotalCentavos` que no coincide descarta la línea. El pedido lleva `catalogo: 'externo'` e ítems con `precioCentavos`; sin monto de QR `totalDistinto` es `true`, salvo en `pedido_sin_cobro` (Argentina), donde es `false`. `PedidoWa.moneda` admite `ARS`. Estado `recibido`; el Confirmar es B5b (abajo). `facturacion` solo la limpia de siempre; el teléfono, enmascarado. Disparo: `qr_enviado` (Bolivia, QR abierto) o `pedido_sin_cobro` (Argentina; la ingesta lo reenvía al gancho igual que `qr_enviado`, sin tocar solicitud ni conteo). Pruebas: `admin/pruebas/modulos/pedidos/pedido-externo.test.ts`. El dato se escribe con `admin/scripts/plataforma/aplicar-catalogo-externo.mjs` (seco por omisión, `--monedas BOB,ARS` o `--desactivar`, respaldo, precondición y `--revertir`; solo ese campo, nunca `config/cobros` ni alias; prueba `admin/pruebas/plataforma/aplicar-catalogo-externo.test.ts`). Mensajes: 0.

**Confirmar un pedido externo (B5b, 09/11/2026; Casa Bermejo / NovuTienda).** Callable `confirmarPedidoExterno` (`admin/functions/src/modulos/pedidos/confirmarExterno.ts`, declarada en el manifiesto). Entrada: SOLO `{tenantId, pedidoId}` (cualquier otra clave se rechaza; con el recibo encendido, ver «Recibo por pedido confirmado»). Se exige `esAdminDe` / `esOperDe` de ESE `tenantId` (contraseña y correo verificado; el soporte de NovuChat no): un comercio ajeno es `permission-denied` (mismo patrón que `verComprobante`). Además `cuentaVigenteDe`, comercio `activo`, módulo `pedidos` y `config/pedidos.catalogoExterno.activo`. **Sesión reciente: no se exige** (`exigirSesionReciente` es para mover dinero a mano); acá el operador confirma un pedido de su propio comercio y NovuTienda es idempotente por `pedidoId`, así que repetir una confirmación no daña. App Check por ambiente (producción sí; staging y emulador no, como `verComprobante`) y `concurrency` 10 (no en staging).

Estados de un pedido: `recibido`, `confirmando` (nuevo), `confirmado` (nuevo), `reemplazado`, `cancelado`. Flujo: una transacción relee todo y pasa `recibido` a `confirmando` (`confirmandoEn`, `confirmandoPor`) ANTES de llamar; mientras tanto `cerrarPedidoWa` (solo actúa sobre `recibido`) no puede reemplazarlo ni cancelarlo, y una segunda confirmación simultánea no llama (una sola llamada). 200: `confirmado` con `confirmadoEn` = EXACTAMENTE el instante enviado (se parsea del cuerpo) y `confirmadoPor`. 409, 429/503 agotados, red, tiempo o error de contrato: vuelve a `recibido` en transacción (solo si el reclamo sigue siendo propio). Un `confirmando` de más de 2 min (la Function murió a medias, o la escritura final falló) se puede retomar; uno más reciente responde «ya se está confirmando». Si el pedido se borra durante la llamada, `not-found`. `confirmado` responde OK sin llamar de nuevo y sin necesitar el secreto.

Llamada: `POST {baseUrl}/api/novuchat/v1/pedidos/confirmar`, cuerpo exacto `{"pedidoId","items":[{"productoId","cantidad"}],"confirmadoEn"}` (se copia campo por campo: precio, nombre y teléfono nunca salen), `X-Marca-Tiempo` (ms, reloj del servidor, uno por intento) y `X-Firma` = HMAC-SHA256 hex de `"{marca}.{cuerpo exacto}"` (ventana de 5 min). **Sin Bearer:** NovuTienda no lo usa y lo ignora; solo se envía `Authorization` si el mapa del secreto trae `bearer`. `confirmadoEn` es ISO 8601 UTC con Z. Idempotente por `pedidoId`. Sin seguir redirecciones; tope de 8 s por intento. 429/503: hasta 3 intentos (esperas de 0,5 y 1,5 s) y luego `unavailable`. 400, 401, 405 y cualquier otro código: `internal`, sin reintento. Red caída o tiempo agotado: `unavailable`, sin reintento.

**Contrato real (fuente: la integración de NovuTienda, §2; ya no hay supuestos).** Respuestas: 200, 400, 401 (firma o credencial), 405, 409, 429, 503 (allá no hay secreto: se reintenta como el 429). **409:** es SIN STOCK solo si el cuerpo es `{ok:false, error:'stock-insuficiente', faltantes:[{productoId, pedido, disponible}]}` (`clasificar409`): se devuelve `failed-precondition` con `motivo: 'stock_insuficiente'` y los faltantes legibles, solo de ítems de ESTE pedido (el nombre sale del pedido, no de la respuesta; la cantidad `pedido` sale a la consola como `solicitado`; se acepta `solicitado` como alias de entrada). Cualquier otro 409 de inventario (`{error, mensaje}` sin faltantes, otro `error` aunque traiga `faltantes`, cuerpo ilegible) es `failed-precondition` con `motivo: 'inventario_rechazo'`, mensaje fijo, sin faltantes inventados, sin copiar el texto ajeno y sin reintento; en ambos el pedido vuelve a `recibido`. **409 `pedido-anulado` (25/11/2026):** definitivo, sin reintento; el pedido NO se confirma y vuelve a `recibido`; la Consola muestra «Este pedido fue anulado en la tienda: no se puede confirmar.» (detalle `motivo: pedido_anulado`; el texto ajeno de `mensaje` nunca se copia). **200 con `repetida:true`** es éxito (cualquier 200 confirma). El endpoint opcional `/pedidos/anular` NO se llama desde ninguna parte: la Consola no tiene hoy un camino para anular un pedido.

**La nota del cliente a nivel de pedido y su envío a NovuTienda (27/11/2026; el envío nace APAGADO).**
- **Campo `notaCliente`.** El flujo manda la nota UNA vez, como campo propio `nota` del cuerpo de la ingesta (junto a `lineas`, `entrega` y `facturacion`). `normalizar` (`ingesta.ts`) la acepta solo si es texto (se corta a 2000 unidades antes de pasarla) y solo con `qr_enviado` o `pedido_sin_cobro` y líneas; cualquier otro tipo, o sin líneas, se ignora sin error. Llega por `despuesDelTurnoPedidos` → `crearPedidoWa` → `armarPedidoWa`, que la sanea con `notaLimpia` (`comprable.ts`; «entera, una vez», 28/11/2026) y la guarda como `notaCliente` del pedido (catálogo propio y externo). **`notaLimpia` CONSERVA** «&», «<», «>» y cualquier otro carácter imprimible, el ZWJ (U+200D) **solo entre dos emojis** (los emojis compuestos llegan enteros; a su izquierda un `\p{Extended_Pictographic}` con U+FE0F o tono de piel opcionales y a su derecha otro; en cualquier otro lugar se QUITA, para que un ZWJ no esconda un enlace como `ht\u200dtps://` ni deje una nota «invisible» de solo ZWJ) y los selectores de variación. El ZWJ se normaliza ANTES de quitar los enlaces, así que la regla de enlaces no es más débil que la de `lineaLimpia`. Las etiquetas Unicode (U+E0020–E007F, `\p{Cf}`) se quitan: las banderas de subdivisión (p. ej. Inglaterra) quedan como 🏴. El recorte a 500 puntos no parte una secuencia de emoji (si cae dentro, la secuencia se va entera) ni deja un ZWJ colgando. **QUITA** los sustitutos sueltos, el uso privado (`\p{Co}`), todo `\p{Cf}` salvo el ZWJ (las marcas bidireccionales U+200E/200F/202A–202E/2066–2069 incluidas) y los enlaces (`https://…`, `www.…`, la misma regla `quitarEnlaces` que `lineaLimpia`). **Convierte en espacio** los controles (`\p{Cc}`, incluidos saltos de línea y tabulaciones), U+2028 y U+2029, y colapsa los espacios: una nota de varias líneas se guarda en UNA sola línea. Recorta a `MAX_NOTA_WA` = 500 PUNTOS de código sin partir pares. **El escape de «<» y «&» es de PRESENTACIÓN**, no del almacenamiento: «<script>…» se guarda como texto literal y la Consola (`notaDelCliente` + React) lo pinta como texto, nunca como HTML. `lineaLimpia` (que sigue sirviendo al `detalle`) no cambió: convierte «&», «<», «>» y `\p{Cf}` en espacio. Vacía o solo espacios tras limpiar: el pedido NO lleva la clave. `MAX_DETALLE_WA` sigue en 120: el detalle por línea no cambia. Un flujo viejo (sin `nota`) produce el pedido de siempre, y un flujo nuevo contra un servidor viejo simplemente no guarda la nota (la ingesta descarta lo que no conoce). Pruebas (`normalizar` se prueba por `normalizarParaPruebas`, que no se re-exporta desde `index.ts`): `admin/pruebas/ingesta-nota-pedido.test.ts`, `nota-saneo.test.ts`, `nota-del-cliente.test.ts` y `nota-novutienda.test.ts` (N1).
- **Envío a NovuTienda.** `confirmarPedidoExterno` agrega al cuerpo firmado una clave OPCIONAL `nota` (al final: `pedidoId`, `items`, `confirmadoEn`, `nota`) SOLO si el comercio tiene la bandera `tenants/{t}/config/pedidos.notaANovuTienda === true` (booleano estricto: ausente, `false`, `'true'` o `1` = apagada) Y el pedido trae una `notaCliente` válida: texto de 1 a 500 puntos de código, sin caracteres de control (`\p{Cc}`, U+2028, U+2029), sin `\p{Cf}` que no sea el ZWJ (las marcas bidi no salen), sin pares sustitutos cortados y no solo espacios. **Conteo confirmado por NovuTienda por escrito (27/11/2026):** de 1 a 500 PUNTOS de código (`Array.from(nota).length`; un emoji cuenta 1, no unidades UTF-16); NovuTienda rechaza con 400 (no recorta) cualquier control U+0000–001F, U+007F–009F, U+2028 y U+2029 (incluidos `\n` y `\t`); `nota` ausente o vacía = sin nota. La nota se envía tal como se guardó (`notaCliente`, que `notaLimpia` ya limpia); la validación del servidor es defensa en profundidad. Una nota inválida NO aborta la confirmación: simplemente no se envía. Sin nota, el cuerpo es BYTE A BYTE el de hoy; la firma HMAC se calcula sobre el cuerpo exacto enviado (mismo cuerpo en cada reintento). La bandera la lee la misma transacción que ya lee `config/pedidos` (cero lecturas nuevas). Pruebas: `nota-novutienda.test.ts` (N2 y N3).
- **Antes de ENCENDER la bandera, NovuTienda debe confirmar que muestra la nota como TEXTO** (la nota viaja con «<», «>» y «&» tal como los escribió el cliente: no se escapan al guardar ni al enviar). **La bandera** vive junto a `catalogoExterno`, NO dentro (`aplicar-catalogo-externo.mjs` reescribe ese objeto entero). Se enciende o apaga con el envoltorio `scripts/fijar-nota-novutienda-comercio.sh` (no pide ni imprime el proyecto; seco por omisión; `--aplicar --confirmo <comercio>`; en producción, `--activar --aplicar` exige además `--novutienda-acepta-nota`, solo tras el aviso de NovuTienda; respaldo en carpeta temporal 0700; `--revertir <respaldo>`; prueba `admin/pruebas/plataforma/envoltorios-nota-lectura.test.ts`), que llama a `admin/scripts/modulos/pedidos/fijar-nota-novutienda.mjs` (seco por omisión; `--aplicar` exige `--respaldo` y `--confirmo <comercio>`; `--desactivar`; `--revertir`; escribe solo ese campo y deja auditoría; rechaza demos, ensayo y NovuChat; prueba `nota-novutienda-script.test.ts`). Las reglas de Firestore no cambian: `config/pedidos` solo lo escribe el SDK Admin.
- **Campo `contacto` (04/12/2026).** El flujo puede mandar `entrega.contacto = { nombre, celular }` en `qr_enviado` y en `pedido_sin_cobro`; la ingesta pasa `entrega` tal cual y `armarPedidoWa` lo sanea con `contactoLimpio` (`pedidoDelQr.ts`): exige un objeto plano (con `entrega` en forma de texto no hay contacto); `nombre` por `lineaLimpia` (una línea, hasta 80, sin HTML ni enlaces); `celular` solo con dígitos (se quitan espacios, «+», guion y paréntesis), de 8 a 15; sin nada válido, el pedido NO lleva la clave. Se guarda como `contacto` del pedido, en envío y en recojo, y el celular va completo (decisión de Andres, 04/12/2026); el CI no entra. Nunca pasa por `registrar`, `logger` ni auditoría. La Consola (`Pedidos.tsx`, `contacto.ts`) lo muestra como «Nombre: X · Celular: Y» con `TextoSeguro`; el CSV no cambia. Las reglas de Firestore no cambian: lo lee quien puede leer conversaciones. La pieza del flujo es `Flujos/src/modulos/pedidos/contacto-del-pedido.js` (`pcContacto`); hoy solo la usa Casa Bermejo (Walisuma y Q'Taco, en otro PR). Mensajes por conversación: 0. Pruebas: `pedido-del-qr.test.ts`, `pedido-externo.test.ts`, `contacto-del-pedido.test.ts`, `pedidos-reglas.test.ts` y `tenants/casa-bermejo/contacto-recojo.test.ts`.
- **Orden de despliegue.** Hoy NovuTienda rechaza con 400 cualquier clave desconocida del cuerpo. Por eso la bandera nace apagada y **no se enciende (no se envía `nota`) hasta que NovuTienda avise** que ya acepta el campo; encenderla es un paso aparte, con la autorización de Andres. Orden: 1) desplegar Functions (guardan `notaCliente`; no envían nada); 2) el flujo manda `nota`; 3) NovuTienda avisa; 4) encender la bandera por comercio. Mensajes por conversación: 0.

Secreto: UNO solo en Secret Manager, `NOVUTIENDA_CONFIRMAR`, con el mapa `{ "<tenantId>": { "baseUrl": "https://…", "firmaSecreto": "…", "bearer"?: "…" } }` (decisión de Andres; el secreto de firma es único de la plataforma y el tenant es fijo en el servidor; `bearer` es OPCIONAL, y si se envía debe tener 8 o más caracteres; los mapas con bearer siguen válidos). Nunca en el repositorio, en Firestore ni en un log (los logs llevan solo un código y el estado HTTP). Ausente, ilegible, sin la entrada del comercio, URL no https o claves cortas: falla cerrado, no sale nada y el pedido no cambia. **IAM:** el nombre cae en el prefijo `NOVUTIENDA_` de la condición de `desplegadorSecretos` (`secretos-iam-prefijos.test.ts`). Staging: `./scripts/preparar-staging.sh novutienda` (amplía la condición y crea el secreto con un valor aleatorio, que la Function rechaza hasta cargar el mapa; la fase `cuentas` ya arma la condición con el prefijo). Producción: `./scripts/nube-novutienda.sh` (seco por omisión; `--aplicar --confirmo produccion` amplía la condición, crea el secreto con `{}` y da `secretAccessor` a `sa-functions`; `--cargar <archivo>` agrega el mapa real sin mostrarlo; `--revertir-iam`). Pendiente de ese paso: una callable nueva no nace invocable; falta `confirmarpedidoexterno` en la lista cerrada de `nube-visor.sh`. Todo lo hace Claude con el «sí» de Andres, antes de desplegar.

Consola: botón «Confirmar» en `Pedidos.tsx` solo para pedidos externos `recibido` Y cuando la sesión es admin u oper de ese comercio (`rolEn`); envía `{tenantId, pedidoId}`. Un pedido `confirmando` se rotula «Confirmando…» sin botón; el 409 muestra los faltantes. Pruebas: `admin/pruebas/modulos/pedidos/confirmar-externo.test.ts` (emulador), `confirmar-pantalla.test.ts`, `admin/pruebas/plataforma/preparar-staging-novutienda.test.ts` y `nube-novutienda.test.ts`. Mensajes por conversación: 0.

**Observación:** hoy es parte del vertical `venta`; el checkout escribe pedidos y descuenta stock. El checkout que escribe `pedidos` sale de `catalogoWeb.ts` (que se parte) y viene acá. La pantalla Pedidos es la única de la consola que se mira con las manos ocupadas (§4nonies.1, abajo)

Carpetas destino (F2): `admin/functions/src/modulos/<m>/`,
`admin/web/src/modulos/<m>/`, `Flujos/src/modulos/<m>/`,
`admin/pruebas/modulos/<m>/`, y una línea en el registro.

## Aviso de agotado al operador y «Anular pedido» (30/11/2026, PR-A; plan `NOVUCHAT_plan-opcion-b-agotado-y-anular_2026-11-30`)

- **El rechazo se guarda en el pedido.** Ante un 409 definitivo de NovuTienda (stock, pedido anulado, otro de inventario), `confirmarPedidoExterno` escribe `ultimoRechazo:{en, motivo:'stock_insuficiente'|'pedido_anulado'|'inventario_rechazo', faltantes?}` (hasta 30, solo ids del pedido) en la MISMA transacción que devuelve el pedido a `recibido` (cero escrituras extra). 429/503, red y 400/401/405 no lo escriben. El 200 lo borra. La Consola lo lee del documento (`rechazoDelPedido`), así que se ve al recargar y para otro operador; los errores pasajeros viven en `Pedidos()` como `Map<pedidoId, ResultadoDeError>`.
- **Anular.** Callable `anularPedidoExterno` (`admin/functions/src/modulos/pedidos/anularExterno.ts`): entrada SOLO `{tenantId, pedidoId}`; **solo el administrador** (D5); cuenta vigente, comercio activo con módulo `pedidos` y catálogo externo. `confirmado` -> `anulando` (transacción, con `anulandoEn`/`anulandoPor`) -> `anulado` solo con un 200 (`anuladoEn` = instante enviado, `anuladoPor`); cualquier otro resultado vuelve a `confirmado` si el reclamo es propio; un `anulando` de más de 2 min se retoma; `anulado` responde `{yaAnulado:true}` sin llamar. Llamada firmada igual que confirmar (mismo secreto, misma firma, reintentos solo en 429/503) a `{base}/api/novuchat/v1/pedidos/anular` con el cuerpo exacto `{pedidoId, anuladoEn, tenantId}`; el `tenantId` es la clave opcional `tenantTienda` del mapa del secreto o, si falta, el de NovuChat. Un pedido `anulado` no se vuelve a confirmar ni lo toca `cerrarPedidoWa`. Los textos de error son propios; nunca se copia el de NovuTienda.
- **Estados** de `ESTADOS_DE_PEDIDO`: se suman `anulando` y `anulado`. Las reglas siguen sin permitir escribir pedidos desde el navegador (`pedidos-reglas.test.ts`).
- **Mensajes por conversación: 0.** Pruebas: `confirmar-externo.test.ts`, `anular-externo.test.ts`, `confirmar-pantalla.test.ts`, `anular-pantalla.test.ts`, `pedidos-reglas.test.ts`. PR-B (aviso al cliente, +1 mensaje por aviso) no está en este PR.

## Avisos al cliente: agotado y anulación (30/11/2026, PR-B; D1, D2, D4, D8)

- **Qué es.** El operador pulsa «Avisar al cliente» y el SERVIDOR arma el texto y lo encola con autor `sistema` en la cola de «Salida de persona» (Core: `encolarMensajeDelSistema`, B1). El flujo n8n existente lo envía sin cambios y se cuenta con `sumarMensajePersona`. Nunca sale solo (D1) y el texto jamás viene del navegador (la callable rechaza cualquier clave que no sea `tenantId` y `pedidoId`).
- **Callables** (`admin/functions/src/modulos/pedidos/avisosAlCliente.ts`): `avisarAgotadoAlCliente({tenantId, pedidoId})`, solo con un pedido externo `recibido` cuyo `ultimoRechazo.motivo` sea `stock_insuficiente`; y `avisarAnulacionAlCliente({tenantId, pedidoId})` (D4), solo con un pedido externo `anulado`. Acceso: administrador u operador de ESE comercio (como «Confirmar»; el soporte y un comercio ajeno no), cuenta vigente, comercio activo y habilitado para escribir como persona (`exigirComercioHabilitado`) y con el módulo `pedidos`. Sin secreto ni llamada de red: solo Firestore.
- **Un rechazo, un aviso (B3).** Clave del mensaje: `aviso-agotado-{pedidoId}-{ms de ultimoRechazo.en}` (anulación: `aviso-anulacion-{pedidoId}`); Core la crea con `tx.create`, así que una doble pulsación produce un solo mensaje. Si el id no cupiera en los 128 caracteres de la clave de Core, se deriva de forma estable con `h` + los 32 primeros hex de `sha256(pedidoId)`. Un rechazo nuevo trae otro `en`, otra clave y permite un aviso nuevo. El pedido guarda `avisoAgotado:{en, mensajeId}` / `avisoAnulacion:{en, mensajeId}` y la auditoría `aviso_agotado_creado` / `aviso_anulacion_creado` (`tenants/{id}/auditoria`: uid, instante y pedido; sin texto ni teléfono) en UNA transacción. Las reglas de `pedidos` (`create, update, delete: if false`) impiden que la consola escriba esos campos (`pedidos-reglas.test.ts`).
- **Texto (B4, D2).** Agotado, literal: «Hola. Lo sentimos: se agotó {lista} y su pedido todavía no está confirmado. Si quiere cambiarlo o tiene una consulta, responda a este mensaje.», con concordancia: «se agotaron» cuando son varios productos (Andres por botón, 01/12/2026). Los nombres salen de las líneas del PEDIDO por id (nunca de la respuesta de NovuTienda), saneados (sin controles, formato de WhatsApp, enlaces ni menciones; 40 caracteres), hasta 3 y «y N más». Anulación (aprobado por Andres por botón, 01/12/2026): «Hola. Su pedido fue anulado por el negocio. Si tiene una consulta o quiere hacer otro pedido, responda a este mensaje.» Ninguno dice «pago», «acreditado», «verificado» ni promete algo que el flujo no cumpla (prohibición 3 de CLAUDE.md y «solo se ofrece lo que se cumple»).
- **Fuera de la ventana de 24 h (D3).** Core no encola nada y la callable devuelve `{ok:false, motivo:'fuera_de_ventana', mensaje}`; la Consola muestra el motivo. La plantilla de Meta de D3 todavía no existe: PENDIENTE (la crea la sesión de WhatsApp-Modular con botón de Andres). Lo mismo para un contacto bloqueado o sin número activo.
- **Consola.** `Pedidos.tsx` muestra «Avisar al cliente» solo junto a un rechazo por stock y tras anular, deshabilitado mientras corre; muestra el resultado y, una vez hecho el aviso, el estado del mensaje leído de la conversación (pendiente, «Enviado a WhatsApp», no salió; mismos textos que Conversaciones). Un aviso ya hecho para ese rechazo no se vuelve a ofrecer salvo que su mensaje NO haya salido («Volver a avisar», ver «Reintento y tope»). Si el servidor responde que ya estaba avisado, la consola muestra el estado real del mensaje, nunca «en cola»; si no puede leerlo, dice «No se pudo leer el estado del aviso.». El «Qué hacer» del rechazo por stock ahora termina en «, o avise al cliente.».
- **Reintento y tope (seguimiento del #1204, 01/12/2026).** Si el mensaje del aviso anterior para el MISMO rechazo (o la misma anulación) terminó sin salir (`estadoEnvio: 'rechazado'`: `caducado`, no enviado o rechazado por WhatsApp), el operador puede volver a avisar: la clave nueva lleva el sufijo del intento (`aviso-agotado-{pedidoId}-{ms}-r2`, `-r3`; en la anulación `aviso-anulacion-{pedidoId}:r2`, con «:» para que `{id}-r2` no choque con el reintento de `{id}`) y sigue siendo idempotente ante doble clic (la misma clave da el mismo intento y Core crea el documento una sola vez). Si el anterior está pendiente, enviado/aceptado o incierto, o no se puede ubicar, NO se repite (`yaAvisado:true`): un incierto pudo llegar y repetirlo cobraría dos veces. Un `pendiente` que nadie reclamó sigue siendo `pendiente` hasta que Core lo caduque (2 min al reclamarlo); mientras tanto no se ofrece reintento. **Tope:** como máximo 3 avisos de agotado por pedido (sumando rechazos e intentos; contador `conteoAvisoAgotado`, o 1 si hay una marca de antes del contador) y 3 de anulación (`conteoAvisoAnulacion`); el cuarto devuelve `{ok:false, motivo:'tope_de_avisos', mensaje}` y no encola nada. Los contadores los escribe solo el servidor, en la misma transacción que la marca. Límite conocido: el tope se verifica antes de encolar y no dentro de la transacción de la marca, así que dos operadores distintos que reintenten a la vez podrían pasar de 3 por uno (mismo criterio aceptado que el tope de `rescates.ts`). Pantalla: «Volver a avisar» solo si el mensaje leído está `rechazado` y no se llegó al tope. Pruebas: `avisar-al-cliente.test.ts` («R1», «R2», «R4») y `avisar-pantalla.test.ts` («R3»). **Saneo de nombres:** además de los enlaces con esquema, se quitan los dominios sin esquema con terminación conocida (`ejemplo.com/x`, `algo.bo`) para que WhatsApp no los convierta en enlace; «Mesa 1.5 m», «Sr. Pérez» o «Tabla v2.0» quedan intactos.
- **Costo y registro.** **+1 mensaje por aviso enviado (0,0113 USD; en BYOC lo paga el comercio)**, solo si el operador lo pulsa y el mensaje sale. **El reintento es +1 solo si el operador lo pulsa tras un aviso que NO salió** (un mensaje `rechazado` no se cuenta; un aviso entregado, pendiente o incierto no se repite, así que no se cobra doble por un mismo aviso), con tope de 3 por pedido y tipo. Mensajes por conversación declarados en el registro: 0 (el +1 es condicional). `registro.ts` declara `mensajes: 0` (D8; precedente de `rescates.ts`: el +1 es condicional, por pedido avisado). Nube: 2 Functions nuevas; por aviso, unas 6 lecturas, 4 escrituras y el timbre. Prerrequisito en producción de cada comercio: flujo «Salida de persona» con el alias en `SALIDA_PERSONA_RUTAS`, `consolaConversaciones:'nueva'` y `personaPuedeEscribir:true` (D7: verificar en seco y habilitar con botón).
- **Pruebas:** `avisar-al-cliente.test.ts` (servidor, emulador), `avisar-pantalla.test.ts`, `pedidos-reglas.test.ts` y `anular-pantalla.test.ts` (el «Qué hacer» nuevo).

## Recibo por pedido confirmado: clave `venta` (29/12/2026; nace APAGADO)

- **Bandera.** `tenants/{t}/config/pedidos.ventaANovuTienda === true` (booleano estricto). Sin ella, o con cualquier otro valor, el cuerpo enviado, la respuesta a la consola y la pantalla de «Confirmar» son los de siempre (diferencias: ver «Con la bandera apagada»). La lee la transacción de `confirmarPedidoExterno` que ya lee `config/pedidos`.
- **Entrada.** Además de `{tenantId, pedidoId}`: `formaPago` (`qr`, `transferencia` o `efectivo`; obligatoria, sin valor marcado), `preciosAceptados: true` y `parecidas` (`{unirA}` con forma de UUID, o `{ninguna: true, vistasHasta}` en UTC; `vistasHasta` se reenvía sin modificar). Claves exactas.
- **Lo que sale** (`functions/src/modulos/pedidos/recibo.ts`) se arma desde el pedido guardado: `moneda` (BOB o ARS; nunca USD), `precios` y `totalCentavos` en centavos enteros (solo productos; el envío no se suma) y `cliente` desde `contacto` (nombre y celular de la entrega; el teléfono de la conversación no se envía; con `unirA` no se envía `cliente`). Las líneas repetidas de un producto se agrupan si el precio coincide; con precios distintos, o sin precio en centavos, no se llama y el pedido no cambia.
- **Preguntas.** 409 `venta-parecida` (hasta 3 y el total; decide la persona), `precio-fuera-de-rango` (enviado y lista por producto; se repite solo si lo acepta) y `venta-no-unible` (motivo y nueva elección). No escriben `ultimoRechazo`. Un 409 que no es JSON, o que no se puede leer entero, es `respuesta_ilegible`: no se pregunta a medias ni se guarda rechazo. La pantalla muestra la respuesta conservada («Se unirá al recibo N» o «Ninguna»), con «Cambiar». El estado de las preguntas vive en `Pedidos()`, por comercio y pedido; no sobrevive a recargar la página.
- **Errores.** 503 `sin_cotizacion`: se reintenta sin cambiar el pedido. 400 `moneda-no-admitida`: definitivo. Red caída, tiempo agotado, 5xx tras enviar, o 429 y 503 (salvo `sin_cotizacion`) agotados: resultado incierto; el pedido vuelve a `recibido` y el reintento usa el mismo `pedidoId` (NovuTienda responde `repetida`, que es éxito). Con la bandera, la respuesta se lee por partes hasta 16 KB.
- **Pedido incierto.** En la misma escritura que lo devuelve a `recibido` queda `confirmacionIncierta: true` y `cerrarPedidoWa` ya no lo cierra (ni por un carrito nuevo ni por `cobro_cancelado`); también al retomar un `confirmando` abandonado. Se borra al confirmar o ante un 409 legible que NovuTienda solo responde sin registro (`stock-insuficiente`, `venta-parecida`, `precio-fuera-de-rango`, `venta-no-unible`, `pedido-anulado`). El carrito nuevo se crea como pedido aparte: la persona ve los dos, el anterior con el aviso, y decide.
- **`confirmando` abandonado.** Con la bandera, «Confirmar» vuelve a ofrecerse a los 2 minutos sin recargar, y el último mensaje se ve mientras tanto.
- **Lo que se guarda** (solo el servidor; las reglas de `pedidos` niegan toda escritura del navegador): `recibo {numero, ventaId, unido, formaPago, moneda, totalCentavos}`, o `motivoSinRecibo` (`modulo-apagado`, `configuracion-no-soportada`, `confirmado-sin-venta`, o `respuesta-no-legible` si el 200 no se pudo leer), y `decisionesDeVenta {formaPago, preciosAceptados?, ninguna?}`, lo elegido en la llamada que confirmó. El recibo registra la venta; no prueba que el dinero haya entrado.
- **Anular.** El cuerpo no cambia. El texto de la confirmación depende del `recibo` guardado (aun con la bandera ya apagada): unido, solo se quita la unión; propio, se devuelve el stock y el recibo queda anulado.
- **Encender y apagar.** `scripts/fijar-venta-novutienda-comercio.sh` (seco por omisión; en producción exige `--novutienda-acepta-venta`), que llama a `admin/scripts/modulos/pedidos/fijar-venta-novutienda.mjs`. Orden: 1) NovuTienda en staging y en sus dos producciones; 2) Functions y consola de NovuChat; 3) encender comercio por comercio. Para volver atrás se apaga primero la bandera.
- **Con la bandera apagada**, frente a lo anterior: (1) la consola hace una lectura más de `config/pedidos` cuando hay pedidos externos; (2) un pedido a mano con claves del recibo bien formadas ya no se rechaza de entrada: pasa antes por los controles de rol, cuenta, comercio y catálogo (y responde lo que ellos digan: `permission-denied`, `failed-precondition` o `unavailable`) y recién entonces `invalid-argument`, sin escribir ni llamar; (3) un pedido que ya tenga `recibo` o `confirmacionIncierta` de cuando estuvo encendida conserva la línea del recibo, el texto de anular y el no cerrarse.
- **Límites conocidos.** `decisionesDeVenta` guarda lo de la llamada que confirmó: en una `repetida`, lo registrado en NovuTienda es lo del primer envío (está en `recibo`). Si en la caja se anula una venta unida, NovuChat no se entera.
- **Costo.** 0 mensajes por conversación; ningún flujo de n8n cambia. Pruebas: `recibo-novutienda.test.ts`, `recibo-pantalla.test.ts`, `venta-novutienda-script.test.ts`, `plataforma/envoltorio-venta-novutienda.test.ts` y `pedidos-reglas.test.ts`.

## El botón «Confirmar pedido» es el disparador del QR (`Flujos/src/modulos/pedidos/confirmar-pedido.js`, 23/11/2026)

Regla general de Andres para todo comercio con cobro por QR: «SIEMPRE se debe enviar el QR junto con el pedido confirmado, ESE es el disparador». Con el pedido listo (piezas y entrega completa, sin QR abierto) el mensaje del turno —el MISMO, 0 mensajes más— lleva el botón `pedido:confirmar:<huella del carrito>` («Confirmar pedido»); tocarlo emite el QR en el mismo turno y SIN modelo (el código decide). «pagar» o «confirmo mi pedido» siguen valiendo. El botón solo cierra el pedido que el cliente VIO: su id lleva una huella del carrito (`cfHuella`) y un botón de un mensaje con otro carrito, o el título escrito a mano, no cuentan. **Pendiente conocido (revisión de seguridad, MEDIUM, ya existía con «pagar»):** dos toques simultáneos podrían emitir dos QR porque el id del pedido (`bmIdPedido`) usa la hora; se corrige haciendo el id dependiente del contenido o con un cerrojo por teléfono, en un PR aparte. Q'Taco ya lo hacía con su propio plan; Casa Bermejo lo incluye desde aquí; Walisuma lo adopta por Auxiliar 2. Prueba: `pruebas/tenants/casa-bermejo/confirmar-pedido.test.ts` (invariante: confirmado ⇒ QR) y `pruebas/modulos/pedidos/confirmar-pedido.test.ts`.

## Rescate de 22 h (`reclamarRescates`)

**Qué es.** Una Function HTTP del módulo (`admin/functions/src/modulos/pedidos/rescates.ts`, declarada en el manifiesto) que **decide y marca** a quién se le escribe UN mensaje de texto libre cuando la conversación de venta lleva entre 22 h y 23 h 30 min sin un mensaje del cliente. **No envía**: el envío y la redacción son de un flujo de n8n por comercio (otro PR), que la llama con la credencial de ingesta de su número. Plan de diseño: `RUBENROCA_plan-rescate_2026-10-20`, paso 1.

**Contrato.** `POST` con `{ v: 1, soloTelefonos?, excluir?, tope? }` (`validarCuerpo`: clave extra, `v` distinto de 1, más de 20 teléfonos de prueba, más de 50 excluidos o un `tope` fuera de 1 a 20 son `400`). Responde `200 { phoneNumberId, rescates: [{ telefono, ultimoEntranteMs, textos }] }`, con `motivo` (`lista_vacia`, `servicio_no_operativo`, `sin_modulo`, `tope_diario`) cuando no hay nada que devolver. Errores: `405`, `401 'no autorizado'`, `409 { estado }` (ruta no activa) y `409 { estado: 'flujo_no_admitido' }` si la ruta no es de `venta`. La respuesta no lleva `nombreContacto` ni mensajes del asistente; solo hasta 6 textos entrantes de 300 caracteres.

**A quién nunca** (`motivoParaNoRescatar`, pura, en este orden): teléfono inválido, excluido (incluido el número de recepción), fuera de la lista de prueba, otra línea, ya rescatado (cualquier valor en `rescate`), `riesgoEn` (protección ante una crisis, ver abajo), `noContactar` (la enciende la ingesta con `evento: 'no_contactar'`; cualquier valor distinto de ausente o false, `null` incluido), contacto bloqueado por el comercio (`bloqueada` con cualquier valor distinto de ausente o false, `null` incluido), atención distinta de normal, sin ventana, turno de una persona (regla exacta: `tomadoEn >= último mensaje del cliente − 24 h`, borde inclusive, aunque ya se haya devuelto; o pausa vigente; o turno ilegible. Un turno tomado antes de esa ventana, p. ej. 30 h antes del último mensaje, y ya devuelto NO bloquea), compró (`agendada`, `en_revision`, `a_favor` o `cotejos` > 0), con un seguimiento de Agenda ya enviado (`solicitud.seguimientos` > 0 o `seguimientoEn`, para no duplicar con `seguimientosPendientes`), antes de 22 h, después de 23 h 30 min. Además, por los mensajes (`leerMensajesParaRescate`): de cada candidata se leen, con `ts >= último entrante − 24 h`, los **60 mensajes más nuevos** (`MENSAJES_A_LEER`; límite conocido: si la ventana tiene más de 60 mensajes, entrantes y salientes, los más antiguos no se leen y una imagen o un rechazo anterior a ellos no se vería). Entre ellos, cualquier imagen o documento entrante (posible comprobante) y cualquier `order` entrante (carrito web o carrito nativo de Meta: un pedido hecho es una compra aunque no haya `solicitud.etapa`; además, un documento de `pedidos` con ese `conversacionId` creado en las últimas 24 h, consulta de un solo campo con filtro de fecha en memoria; si se llena el tope de lectura de 30 pedidos, ante la duda no se rescata) y los rechazos explícitos en un texto o en la respuesta de un botón o lista (`interactive`): «no me interesa», «no, gracias», «stop»…; «lo voy a pensar» no cuenta. Las candidatas se leen por páginas de 100 (hasta 5 por corrida, `MAX_PAGINAS`), de la más antigua a la más nueva, para que las ya rescatadas o descartadas no dejen sin leer a las nuevas.

**Unicidad.** La marca `rescate { enviadoEn, phoneNumberId, anclaMs }` se escribe ANTES de enviar, con `merge`, dentro de una transacción que relee y vuelve a decidir; no se borra nunca: un rescate por contacto y por comercio, para siempre. Si el envío falla, ese rescate se pierde (mejor que dos). Toda escritura a `conversaciones` debe llevar `merge`: una sin él borraría la marca (verificado el 20/10/2026: no hay ninguna en `functions/src`).

**Módulo.** El comercio debe tener el módulo `pedidos` (`tieneModulo(ficha, 'pedidos')`, la ficha `tenants/{id}`, como `verComprobante.ts`); si no, responde `200` con `motivo: 'sin_modulo'` (misma forma que los otros motivos de esta función) y no lee conversaciones.

**Protección ante una crisis (`riesgoEn`, 05/11/2026).** `noContactar` no basta: una persona del negocio puede apagarlo desde la consola y el reporte del flujo puede fallar. Por eso la ingesta, cuando el reporte trae `evento: 'no_contactar'` **y** `riesgo: true` (campo nuevo, solo válido con ese evento), escribe además `riesgoEn` (marca de tiempo; cada señal la renueva) y `reclamarRescates` descarta toda conversación con cualquier valor en `riesgoEn` distinto de ausente, false o null. Las reglas de Firestore prohíben a la ingesta por SDK cliente y a la consola crearla, cambiarla o borrarla (prueba negativa en `reglas.test.ts`); solo la escribe el SDK Admin del servidor. **Pendiente fuera de esta Function:** el flujo de Rubén (y todo flujo con ruta de crisis) debe enviar `riesgo: true` junto a `no_contactar` en esa ruta; hasta entonces `riesgoEn` no se escribe y la única protección sigue siendo `noContactar`. Parte tocada en la ingesta (Core, otro dueño: `normalizar` y una línea del `set`): debe revisarla Rearquitectura.

**Topes de protección** (constantes del servidor, no comerciales): 20 por corrida y `TOPE_DIARIO_POR_COMERCIO = 150` marcas en 24 h (conteo `count()` sobre `rescate.enviadoEn`, índice de campo simple; **el tope es aproximado**: el conteo se lee antes de marcar, así que llamadas concurrentes pueden excederlo en hasta 20 por cada una; gasto máximo ~1,70 USD por día y comercio a 0,0113 USD). **Decisión aceptada explícitamente (05/11/2026):** el exceso por concurrencia (hasta 20 por llamada simultánea, acotado a ~200 por día y comercio) se acepta: no hay un contador transaccional y el costo del exceso es de centavos; el límite sigue siendo del servidor.

**Multi-tenant y privacidad.** El comercio y la línea salen de la credencial, nunca del cuerpo; solo se lee y marca `tenants/{ruta.tenantId}/conversaciones` con `phoneNumberId` igual al de la ruta. Se respeta el corte del prepago (`corteAplicable` y `estadoDeServicio`). Nunca se registra en el log un teléfono ni un texto; la bitácora recibe `seguimiento_enviado` con `codigo: 'rescate_reclamado'` (reclamado, no «enviado»: la marca va antes del envío y no hay camino de confirmación de n8n de vuelta) y el teléfono enmascarado también en `conversacionId`.

**Costo.** La Function agrega 0 mensajes; el flujo que la consume agrega +1 por conversación rescatada (`docs/base-comercial.md` §1). Pruebas: `admin/pruebas/modulos/pedidos/rescates-decision.test.ts` (pura) y `rescates.test.ts` (emulador). Pedidos no importa de `modulos/cobros`.

## Secciones movidas desde `admin/DISENO.md`

Texto original, sin cambios. Cada bloque dice de qué sección viene. La
subsección §4nonies.2 (Cobros, la pantalla de la plata) está en `cobros.md`.


<!-- movido de admin/DISENO.md §4sexies.3bis (25/09/2026, líneas 1413-1431) -->

### 4sexies.3bis El catálogo nativo de WhatsApp es una capacidad de VENTA

**Decidido el 2026-09-07.** El catálogo de productos de Meta —con carrito nativo—
se publica **solo para el flujo de venta**. Para agendamiento no se hace, y no es
una deuda: es una decisión.

**Por qué.** En agendamiento el catálogo es **referencial**: la lista que el
asistente usa para saber de qué hablar y cuánto cuesta, no una tienda. Nadie pone
un corte de pelo en un carrito de compras. Y aunque se quisiera, **Meta exige
precio en cada producto**, así que los servicios que se cotizan después de
evaluar —los que la consola modela con el precio opcional, §catálogo— no se
pueden listar: la mitad del catálogo de una clínica quedaría afuera.

**Cómo encaja.** Es una capacidad por flujo, como la agenda o el cobro. Cuando se
implemente, va con su línea en la tabla de capacidades y su publicación desde la
consola —una sola fuente de verdad—, con el SKU de Meta igual al identificador
del ítem para que un carrito llegue al asistente con productos que sabe nombrar.
Análisis completo en `Analisis/09-catalogo-nativo-de-whatsapp.md`.


<!-- movido de admin/DISENO.md §4nonies (25/09/2026, líneas 1810-1830) -->

## 4nonies. Pedidos y cobros: tres pantallas, no una

> **Estado (2026-09-12): las tres pantallas están construidas y en producción**
> (commit `45d130d`, PR #51). Se hicieron **antes** que los dos datos de
> §4nonies.3, por decisión de Andres del 09/09. Por eso cada una dice en
> pantalla lo que todavía no puede mostrar, en vez de aparecer vacía. **Los dos
> datos siguen pendientes**, y son lo próximo de esta sección.

**Pedido de Andres, 2026-09-09.** Hoy «Pedidos y cobro» es UNA pantalla que en
realidad configura el QR: no lista un solo pedido ni un solo cobro. El nombre
promete dos cosas que no están.

Se parte en tres, y la división no es de menú: **cada una la mira una persona
distinta, en un momento distinto, para decidir algo distinto.**

| Pantalla | Quién | Para qué |
|---|---|---|
| **Pedidos** | admin y **operador** | Preparar y entregar lo que se pidió |
| **Cobros** | admin | Ver la plata y confirmar contra el banco |
| **Configuración de QR** | admin | Lo que hoy existe, con su nombre real |


<!-- movido de admin/DISENO.md §4nonies.1 (25/09/2026, líneas 1831-1851) -->

### 4nonies.1 Pedidos — la pantalla del cocinero y del repartidor

**Es la única pantalla de la consola que se mira con las manos ocupadas.** Quien
la abre no está analizando el negocio: está por cocinar o por salir a repartir.
Eso manda sobre todo lo demás — poco texto, lo importante grande, y nada que
obligue a abrir un modal para saber qué hacer.

Listado de pedidos con **fecha y hora**, y por cada uno:

- **Todos los ítems** y sus cantidades.
- **El detalle de cada ítem tal como lo pidió el cliente** —«sin cebolla», «L»—.
  Es lo que más se equivoca y lo que más caro sale equivocar.
- **La modalidad de entrega**: si va a envío o se retira en el local, con la
  dirección cuando corresponde.
- **El monto**.
- **El comprobante de pago que subió el cliente.**

**El operador ve esta pantalla y NO ve Cobros.** No es jerarquía: el cocinero no
necesita saber cuánto facturó el negocio, y cada dato de más en una pantalla
operativa es un dato que hay que saltear para llegar al que importa.


<!-- movido de admin/DISENO.md §4nonies.3 (25/09/2026, líneas 1873-1911) -->

### 4nonies.3 Lo que falta para poder construirlas

No se puede empezar por la pantalla: **dos datos que las dos necesitan no
existen todavía**, y sin ellos saldría una pantalla que miente.

1. **EL COMPROBANTE NO SE GUARDA.** Del mensaje se guardan `tipo`, `texto` y el
   identificador de Meta, pero **no el `media id`**, así que no hay de dónde
   traer la imagen. Hacen falta tres cosas, en orden: guardarlo en la ingesta,
   una función que baje el archivo con el token y lo sirva desde nuestro propio
   origen —nunca un enlace a Meta, que caduca—, y el permiso de lectura. Es el
   mismo hueco que hoy hace que en «Conversaciones» solo se marque el adjunto.

2. **LOS PEDIDOS POR WHATSAPP NO SE GUARDAN COMO PEDIDOS.** La colección
   `pedidos` ya tiene ítems, total, entrega, dirección y nota —está completa—
   pero **solo la escribe el carrito web**. Un pedido tomado conversando registra
   un `cierre`, que es un número para facturar y no lleva ítems. Mientras siga
   así, la pantalla de Pedidos estaría vacía justo para el flujo que la
   necesita. Lo tiene que escribir el flujo al confirmar, con la misma forma que
   ya usa el carrito: una sola forma de pedido, no dos.

**El orden recomendado era ese**: primero los dos datos, después las pantallas,
porque al revés se construye contra datos que no llegan. Se invirtió el 09/09
para tener las pantallas a la vista, con esta condición: **mientras falten los
dos datos, cada pantalla lo dice.** Pedidos avisa que los pedidos de WhatsApp
todavía no se listan, y dónde verlos; Cobros avisa que el comprobante está en
la conversación. Esos avisos se quitan cuando llegue el dato, no antes.

> **Revisión del 17/09 (§4duodecies): el `media id` del comprobante YA NO HACE
> FALTA guardarlo.** La seña por QR resolvió el punto 1 por otro camino: el
> comprobante **no se guarda, se coteja**. El flujo lo baja de Meta con el
> token, un modelo lo lee, y al servidor llega solo el JSON leído (monto,
> cuenta, fecha, hora, banco); la imagen y el PDF no van a Storage ni a
> Firestore, y en el cierre queda `cotejo` con lo leído y el resultado. Cobros
> muestra eso, y sigue diciendo que la imagen está en la conversación: no
> como deuda, sino como decisión. Un comprobante guardado es un dato personal
> más que custodiar, y lo que la persona necesita para mirar su banco —monto,
> banco, hora— ya está en el cotejo. El punto 2 (los pedidos por WhatsApp
> como pedidos) sigue pendiente.


<!-- movido de admin/DISENO.md §4nonies.4 (25/09/2026, líneas 1912-1918) -->

### 4nonies.4 Lo que cambia en el registro de flujos — hecho

`web/src/central/lib/flujos.ts` declara para `venta` las pestañas Pedidos, Cobros,
Inventario y Configuración de QR. «Pedidos» es la primera con `oper` entre sus
roles, y la compuerta de la cabecera (`App.tsx`) ya filtra por `roles` en vez de
suponer que una pestaña de flujo implica administrador.

## El comprobante que no coincide (`Flujos/src/modulos/pedidos/comprobante-diferencias.js`, 24/11/2026)

Función pura `cdTextoComprobanteConDiferencias(dif, salio, usted)`: el texto al cliente cuando un comprobante LLEGÓ pero no coincide con el pedido. Nombra **todas** las diferencias (la lista de `cdDiferenciaParaElTexto`, destinatario primero), dice que ya pasó a recepción (aviso + botón, a lo más uno cada 30 minutos por teléfono) y **no pide otro comprobante**; nunca afirma un pago. Costo: +1 aviso a recepción por comprobante con diferencias, 0 mensajes más al cliente. Lo usa Casa Bermejo (decisión D3-a, Andres 24/11/2026). Prueba: `pruebas/modulos/pedidos/comprobante-diferencias.test.ts`.

## El pedido del carrito (`Flujos/src/modulos/pedidos/pedido-del-carrito.js`, 24/11/2026)

Funciones puras (prefijo `pc`, sin textos de cliente) que decide un flujo cuando el cliente confirma su carrito en la página del catálogo web, contra el contrato **K1** (`docs/arquitectura/modulos/catalogo-web.md`): `pcLineasDelCarrito` (las líneas salen del catálogo VIVO; el precio, el nombre y el total de la carga son informativos), `pcEntregaDelCarrito`, `pcMercadoCoincide` (moneda y mercado de la carga se COMPRUEBAN contra el país del teléfono; BO: BOB o sin moneda; AR: moneda ARS, mercado AR y `catalogo:'externo'`, los tres; y `pcDecision` solo emite `qr` con `mercadoCoincide === true`), `pcDecision` y `pcQrSoloAlCompletar`. La regla del 23/11/2026: todo entró + entrega completa + cobro real ⇒ `qr` en ese turno; falta la entrega ⇒ `pedir_faltante`; algo descartado, un precio o total distinto del vivo o sin cobro real ⇒ `listo_para_confirmar` con el total REAL y «Confirmar pedido»; sin piezas ⇒ `derivar`. El flujo nunca cobra de la carga. Costo: 0 mensajes. Prueba: `pruebas/modulos/pedidos/pedido-del-carrito.test.ts`. Lo usa Casa Bermejo (B4); Walisuma conserva su propia decisión hasta que su dueño la adopte. **Dependencia declarada:** se apoya en `Flujos/src/modulos/venta-digital/carrito.js` (`vcLineas`, `vcLimpiar`, `vcTotalCentavos`, `vcObjeto`), que se incluye ANTES en el armado del flujo; subir esa base a un módulo común (`Flujos/src/modulos/pedidos/`) es un PR aparte, de su dueño, que no cambia esta pieza. `pcMercadoCoincide(carrito, mercado, exigeExterno)`: con `exigeExterno === true` (Casa Bermejo) también en Bolivia la carga debe traer `catalogo:'externo'`; los tenants de Firestore no lo exigen. **`reemplaza: <pedidoId>` (K2) queda para la parte 2** (el flujo de Bermejo): esta pieza no emite el QR.

**Venta digital (Etapa 5 de Walisuma, 02/12/2026).** Suben al módulo, desde el código propio de un comercio de venta sin agente, `entrega.js`, `envio.js`, `tiendas.js`, `intencion-de-pedido.js`, `factura.js`, `pedido-de-venta.js`, `aviso-del-pedido.js` y el complemento `cdDiferenciaConOpciones` (`Flujos/src/modulos/pedidos/`; desde el 07/12/2026 vive en `comprobante-diferencias.js`). Son funciones puras que se pegan en los nodos Code; ninguna lleva texto ni nombre de un comercio (todo llega por parámetro desde el dato del tenant). Opciones apagadas por omisión, leídas del dato: `modoDeEnvioPorCiudad` (pedido del catálogo web) y `usted` (comprobante). El carrito del catálogo web de Walisuma adopta la regla de `pedido-del-carrito.js` (P2, declarado en `venta-digital.md`). Mensajes por conversación: 0. Pruebas: `admin/pruebas/modulos/pedidos/{entrega-envio-tiendas,pedido-de-venta}.test.ts` y `admin/pruebas/tenants/walisuma/etapa-5.test.ts`.

**Paso de pedido (`Flujos/src/modulos/pedidos/paso-de-pedido.js`, prefijo `pp`, 03/12/2026).** `ppAplica` (carrito vacío, un solo modelo, sin verbo de compra ni cantidad, una vez por conversación), `ppBotones` («Sí, hacer pedido» / «Ver otros modelos») y `ppPregunta` (tú o usted por dato). Cuesta +1 mensaje solo cuando sale el paso (0,0113 USD); no cambia el resto. Prueba: `pruebas/modulos/pedidos/paso-de-pedido.test.ts`.

## Escenas de campaña: fotos ambientadas, por dato (`Flujos/src/modulos/pedidos/leer-imagen.js`, `liPlanDeImagen`, 03/12/2026)

Una foto ambientada de un anuncio no trae texto y la descripción neutra del clasificador no nombra el catálogo, así que el cruce palabra por palabra (`liCoincidencias`) la deja sin coincidencia. `liPlanDeImagen(lectura, escenas, vendibles, { cobroAbierto, enlace })` cruza la lectura con las **escenas** del comercio ANTES de ese cruce; el módulo no trae nombres ni textos de cliente: la tabla es un dato (en Walisuma, `escenasDeCampana` de `config-base.json`).

- **La escena:** `{ id, tipo: 'piezas' | 'a_recepcion' | 'empaque', palabras: { todas, alguna, excluye }, piezas: [ids del catálogo], motivo (a_recepcion), texto (empaque) }`. `todas`: cada elemento debe aparecer (un elemento puede ser una lista de alternativas); `alguna`: al menos una; `excluye`: ninguna. Las palabras son raíces (`liRaiz`). Dos escenas empatadas no deciden: sigue el cruce de siempre.
- **`piezas`:** sale `imagen_piezas` con las piezas de la escena que SÍ están entre los vendibles; el nombre y el precio salen del catálogo vivo, nunca del dato, del anexo ni de la imagen. Una pieza que no está se ignora; si no queda ninguna, `derivar` con `imagen_sin_coincidencia` (aviso y botón) y NUNCA el cruce palabra por palabra (así la «Muñeca Tallada», que puede no estar en el catálogo, no se vuelve otra figura).
- **`a_recepcion`:** `derivar` con el motivo del dato; su texto sale de `derivacionIntros` (pieza única, origen, disponibilidad y cotización personalizada), con el aviso y el botón de siempre, sin precio ni teléfono.
- **`empaque`:** plan `catalogo_web` con un texto fijo del comercio (`textoFijo`, una clave de `textos`) y el botón del catálogo; sin enlace del catálogo la escena no se usa.
- **Dato no confiable:** `liLeer` agrega `escena` (las palabras de lo escrito y de la descripción libre, solo para comparar) y `sospechosa` (`liParece` sobre ambos). Una lectura sospechosa, que habla de un pago o con un cobro real abierto no usa escenas: el camino de siempre.
- **Costo:** 0 mensajes por conversación y 0 llamadas de modelo de más. Cómo se deshace: la tabla vacía (`[]`) devuelve la conducta anterior.
