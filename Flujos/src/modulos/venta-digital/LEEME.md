# Venta digital: base común

Módulos que comparten los flujos de venta digital de productos por WhatsApp. Aquí no hay textos, nombres, productos ni montos de ningún negocio: todo eso entra por parámetro. Origen: `rr.js`, `cobro.js` y `avisos.js` de la primera venta digital, en el commit `fb3b8994` (Entrega 2: la conversación antes de las opciones). Esa primera venta digital migra a esta base en un PR propio, después de #618.

**`diferencias.js`**: todas las diferencias de un comprobante (prefijo `cd`): arma, desde el `motivos[]` del cotejo del servidor, las frases fijas para el cliente con el destinatario primero. Va después de `cobro.js`.

**`gmail.js`**: el Gmail del cliente tras una venta confirmada (prefijo `vg`): `vgExtraerGmail(texto)` devuelve `{resultado, correo}` (`recibido`, `no_gmail`, `mal_formado`, `varios`; solo `@gmail.com`, sin `+`) y `vgEsGmail(correo)` revalida uno ya guardado. Lo usa solo el código sobre el texto literal del cliente; el modelo nunca produce el correo. Sin dependencias; va antes de la librería del tenant. Prueba: `admin/pruebas/venta-digital-gmail.test.ts`.

Los archivos se pegan delante del código de un nodo Code de n8n (`librerias` del armador): sin `import`/`export`, `require`, `URL`, `Buffer` ni `crypto`. Los nombres globales llevan prefijo (`cb`, `av`, `vd`). Orden: `cobro.js`, `avisos.js`, `conversacion.js`; `carrito.js` no depende de ninguno y va donde haga falta.

## `detalle-del-modelo.js` (prefijo `dd`)
El `detalle` de una línea que propone el modelo es texto libre que el cliente lee junto al producto: **solo variantes** (lista positiva). Pasan las etiquetas neutras (color, talla, medida…; solas no bastan), los colores y matices de una lista cerrada, los números con etiqueta o unidad, las tallas XS a XXXL y las unidades, siempre que los haya escrito el cliente (este turno o los que el modelo recuerda, nunca lo del asistente) o estén en el detalle que la línea ya tenía, y las palabras del nombre de ese producto (la descripción no cuenta). El detalle se corta en la primera palabra que no vale; con una negación o sin ningún valor queda vacío. El detalle que la línea ya tenía no se toca. Depende de `vcNorm` (`carrito.js`); los recuerdos se los pasa el armador (`kxRecientes`).

## `respaldo-en-el-turno.js` (prefijo `re`)
Envuelve `vdResolverModelo` cuando el flujo lleva el control de respaldo (va después de `motor.js`; sin el control, o con la respuesta aprobada, no cambia nada). Con `respaldo: 'fija'` resuelve el pedido, la entrega y la ficha igual y responde con el pase a recepción (botón y aviso) en lugar del texto del modelo. **No toca el `detalle` de las líneas:** la revisión mira el mensaje al cliente y no ese campo, que queda como lo propone el modelo.

## `ofrecimiento-de-pase.js` (prefijo `op`)
«Pasar solo si acepta» (botón de Andres, 28/12/2026), con el dato `ofrecimientoSinPase: "true"` del comercio. **En la duda, pasa.** Un ofrecimiento («si buscas por mayor, te paso con recepción») sale completo, sin pase ni aviso, solo si se cumple todo; en cualquier otro caso pasa y avisa como sin la pieza:

- **el ofrecimiento** es de una de cuatro clases (por mayor; ciudad del envío, sola o con el producto; monto exacto del envío; capacidad del equipo), no trae en su oración antes de la condición nada más que de qué depende el costo («el costo exacto depende del tamaño y tu localidad; si me dices…»), y detrás del pase no queda nada o queda solo para qué es («para cotizarte precios mayoristas», `opFinalidad`);
- **la respuesta** no declara un dato que falta, no trae otra promesa ni otra pregunta de sí o no;
- **el mensaje del cliente** es, entero, una consulta de compra de la lista `OP_CONSULTAS`: precio, disponibilidad, modelos, capacidad o envío antes de comprar. Una palabra de más, una falta de ortografía, un «gracias» o una pregunta por el pago o la garantía bastan para que pase;
- **no hay** un pedido, un QR ni un alias en curso (`opPedidoEnCurso`). En el turno en que nace un pedido el texto lo arma el código, sin ofrecimiento.

Pasan también, aunque el asistente solo pregunte «¿quieres que te pase…?»: un daño, una urgencia, una falla, un pago hecho o un pedido no recibido, una respuesta que lamenta o nombra un problema, y la marca `quiereHablar` del modelo.

El código guarda en la ficha (`ofrecePase`) lo que ofreció, solo para el turno siguiente y por 30 minutos, y pasa si el cliente acepta o cumple la condición. Si mientras tanto aparece un pedido, un QR o un alias, ya no se acepta: el «sí» es del pedido. Confirmar, pagar o elegir un producto no acepta, salvo que repita lo ofrecido. Lo ofrecido va en el motivo del aviso, no en el mensaje del cliente.

Si la condición ya está en el mensaje del cliente (preguntó cuánto cuesta el envío, o dijo su provincia y solo faltaba la ciudad), pasa en el turno. Tras un ofrecimiento del envío, el turno siguiente PASA, salvo que el mensaje sea, entero, un rechazo, un saludo, una consulta de compra (`opClienteCompra`) o solo el producto (`opSoloProducto`): en la duda, pasa (botón de Andres, 29/12/2026). Mientras no pase, el ofrecimiento sigue vigente 30 minutos (`opSigue`); un «sí» de esos turnos ya no lo acepta. Con dos ofrecimientos en el mensaje y uno de las clases nuevas, pasa.

Tras un pase, `opEsperaPersona` («¿ya me van a atender?», «nadie me responde»; «ya me atendieron» no es esperar) pasa por código, y `opMarcaHeredada` descarta la marca `quiereHablar` cuando el mensaje es solo un saludo o una consulta de compra (un «sí» o un «dale» valen): la marca habla del turno, no del historial. El historial que ve el modelo lo limpia `kxSinPases` (`contexto-del-modelo.js`): la ficha guarda todo. La nota del pase dice solo que se pasó, no que esté atendido; va al modelo y no a la revisión, y falta si el aviso no salió. El pedido de una persona se retira solo si es el mensaje entero (`opSoloPidePersona`): un reclamo que venga con él se queda.

`ofrecimiento-equivalencia.test.ts` compara encendido contra apagado y fija la lista cerrada de los casos en que el primero no avisa. Una consulta nueva entra primero ahí.

## `cobro.js` y `avisos.js`
Cabecera neutra + el cuerpo de las copias actuales, idéntico byte a byte desde la primera línea en blanco. `admin/pruebas/venta-digital-base.test.ts` exige que cada copia sea «su cabecera + este cuerpo». Si el cuerpo cambia aquí, las copias migran.

## `conversacion.js` (prefijo `vd`)
Depende de `cbLinea` y `cbMonto` (`cobro.js`). Todas son puras.

| Función | Contrato |
|---|---|
| `vdFichaCharla(f, ahoraMs?)` | `{ charlaN (0..1000), pidioOpciones, opcionesVistas }`, booleanos estrictos. Con `ahoraMs`, una charla sin mensajes hace más de 48 h (`f.ultimoMs`) se reinicia. |
| `vdHabilitado(ctx)` | La compuerta: `true` con `charlaN >= 2`, o `qrAbierto`, `producto`, `pedidos > 0`, `comprobanteMs > 0` o `enRevision`. Un campo ausente o de otro tipo no abre. |
| `vdCuentaComoCharla(tipo, saludadoAntes)` | `true` para los tipos de conversación (`modelo`, `audio_modelo`, `imagen_modelo`, `puente`, `puente_fijo`, `charla_fija`, `opciones`, `opciones_fijo`); `saludo` solo si el teléfono no estaba saludado. |
| `vdLineaModo(modo)` | `'[MODO_TURNO: X]\n'` para `charla`, `antes`, `puente`, `opciones`; `''` para cualquier otro. |
| `vdSinPreguntaFinal(texto)` | Quita toda oración interrogativa; `''` si no queda nada. |
| `vdQuitarPromesaDeOpciones(texto, debiles?)` | Quita las oraciones que prometen precios u opciones (`vdPrometeOpciones`). `debiles`: nombres de producto que solo prometen junto a un verbo de mostrar. |
| `vdEtiquetaConPrecio(nombre, monto)` | `«<nombre> <precio>Bs»`, a lo más 20 caracteres, conserva el «Bs». |
| `vdAhorro(cat, pack, componentes)` | Suma de los componentes menos el paquete, redondeada a centavos; `null` si falta un precio o no ahorra. |
| `vdTextoPuente({ variantes, cierre }, hashUltimo)` | Primera variante cuyo texto, solo o con el cierre, no sea idéntico a lo último enviado (`vdHashTexto`). |
| `vdPrecioPedido(norm, sinonimos)` | `{ producto: id }` si pregunta el precio y nombra un solo producto; `{ producto: '' }` si pregunta en general; `null` si no pregunta. «precio» suelto no cuenta. |

Aparte de la lista del plan, se exponen los ayudantes `vdNorm`, `vdHashTexto`, `vdOraciones`, `vdEsPregunta` y `vdPrometeOpciones`.

## `carrito.js` (prefijo `vc`)
El carrito que propone el modelo y valida el código. Sin dependencias (ni de `cobro.js`). Todas son puras y nunca lanzan con entradas raras. Prueba: la suite `carrito.test.ts` de los tenants que usan el carrito.

| Función | Contrato |
|---|---|
| `vcVendibles(catalogo, { max = 200, moneda })` | `{ id, nombre, precioCentavos, area, descripcion }` solo de ítems con `activo === true`, `precio` finito > 0 (≥ 1 centavo), `moneda` `'BOB'` o ausente (con `opciones.moneda: 'ARS'` el ítem DEBE traer `'ARS'`; nunca se mezclan monedas) e `id` de un solo segmento (`/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/`) que no se repite en el catálogo (un id repetido no se vende en ninguna aparición), con nombre no vacío tras limpiarlo. Precio en centavos enteros. Campos de una fuente externa, que solo se leen con `opciones.externa: true` (un catálogo de la consola con `stock` no cambia): `disponible` debe faltar o ser `true`; `precioCentavos`, si viene (`null` = ausente), debe ser precio × 100; `stock` entero > 0 o `null` (sin control), otro valor o 0 no se vende; `foto` solo https con nombre de dominio (`vcFotoValida`). Su origen es la fuente externa, no el campo `imagenUrl` de la consola. Con `opciones.moneda` explícita cada vendible lleva `moneda`; `stock` y `foto` solo cuando existen. Sin esos campos, el resultado es el de siempre. |
| `vcIndice(vendibles)` | Una línea por ítem, `id\|nombre\|precio` (dos decimales solo si hacen falta), para el prompt. |
| `vcSeleccion(vendibles, texto, ficha, { max = 15, palabras = {} })` | Ids cuyas descripciones van al prompt, sin repetir y en este orden: carrito de la ficha, `ficha.mostrados`, área nombrada en `texto` (también por segmento: «Familia · Subfamilia» cuenta por «Familia» o por «Subfamilia»), palabra de material de `palabras` (`{ palabra: [fragmentos] }`, dato del negocio). |
| `vcLineas(crudas, vendibles, { maxLineas = 30, maxCantidad = 50, maxDetalle = 120 })` | `{ lineas, descartadas }`. Del modelo solo se lee `id`, `cantidad` y `detalle`; precio, total, subtotal y descuento se ignoran. `cantidad` es un entero > 0 o un texto de solo dígitos. Se procesan a lo más 100 elementos. Descartes `{ id, motivo }` (el id se limpia): `desconocido`, `cantidad`, `exceso`, `monto` (subtotal que no es entero seguro). Si el vendible trae `stock`, la cantidad no lo supera y el aviso es `stock`. El tope de cantidad es POR PRODUCTO (suma de todas las líneas del mismo id, con cualquier detalle); el motivo `tope` avisa que se recortó y la línea se conserva si algo cupo. Mismo id y mismo detalle (sin tildes ni mayúsculas) se suman; otro detalle, otra línea. El detalle pierde invisibles, saltos, enlaces (con esquema, `www.`, forma de dominio con cualquier letra o IPv4), los caracteres de formato de WhatsApp (`* _ ~` y comilla invertida), «Bs» y «total»; si habla de cobro (acreditado, verificado, pagado, recibimos, confirmado) se descarta entero. Todo texto se recorta antes de filtrarlo (costo lineal). Límite conocido: «Sr.Lopez» o «Av.Banzer», sin espacio tras el punto, parecen un dominio y se borran. |
| `vcTotalCentavos(lineas)` | Suma de `cantidad × precioCentavos` de cada línea (NO cree `subtotalCentavos`). Nunca suma envío ni descuentos. `null` si algún producto o la suma no es un entero seguro; sin líneas, `0`. |
| `vcMonto(centavos)` | `«Bs 1.234,50»` / `«Bs 450»`. **Recibe CENTAVOS** (`cbMonto` de `cobro.js` recibe bolivianos). Si no es un entero seguro devuelve `''`. |
| `vcResumen(lineas, moneda?)` | Escribe en la moneda de las líneas (las que arma `vcLineas` desde un vendible con moneda); `''` si las monedas se mezclan o el argumento las contradice; `vcTotalCentavos` da `null` en ese caso y `vcMismoCarrito` compara la moneda: la persistencia del carrito DEBE conservar `moneda` por línea. `vcIndice(vendibles, moneda?)` agrega « ARS» al precio en pesos. Resto: `cantidad × nombre (detalle) — subtotal` por línea (el paréntesis solo si hay detalle) y `Total: …` al final (subtotales recalculados). Sin emojis. Carrito vacío: `''`, no «Total: Bs 0». |
| `vcLineaAviso(lineas, { max = 4 })` | `cantidad × nombre, …` y `y N más`; sin saltos ni espacios repetidos (variable de plantilla), a lo más 200 caracteres; sin líneas, `sin ítems` (la variable no puede ir vacía). |
| `vcMismoCarrito(a, b)` | `true` si coinciden en id, cantidad, precio y detalle, sin importar el orden. Lo que no es arreglo, o trae elementos sin forma, nunca es igual. |

## `catalogo-externo.js` (prefijo `ce`)
Para un comercio cuyo catálogo, precio final y stock sirve otra plataforma por HTTP (contrato v1). Va DESPUÉS de `carrito.js` (usa `vcVendibles`). Sin red, reloj, credenciales ni textos de un negocio: el nodo HTTP del flujo llama con su credencial de n8n y entrega `{ status, body }`; el reloj entra como `ahoraMs`. Puras; nunca lanzan. Prueba: `admin/pruebas/venta-digital-catalogo-externo.test.ts`.

| Función | Contrato |
|---|---|
| `ceMercadoDePrefijo(telefono)` | `'BO'` (prefijo 591), `'AR'` (54) o `null` (otro país, número corto/largo o basura). |
| `ceVendibles({ status, body }, { mercado, ahoraMs, max })` | `{ ok: true, mercado, moneda, vendibles, cotizacion }` o `{ ok: false, pase: true, motivo, alerta }`. Solo 200 con `version: 1`; la moneda de la respuesta debe ser la del mercado (BO→BOB, AR→ARS); solo se vende con la cotización `vigente` y `generadoEn` de no más de 24 horas; sin `ahoraMs` no se vende. Los ítems pasan por `vcVendibles(..., { moneda, externa: true })` (una fuente externa DEBE declarar la moneda de cada ítem); luego los textos se recortan (nombre 80, área 60, descripción 300), se descarta el ítem cuyo texto parezca una instrucción, un pago o una promesa, y la foto solo queda si su dominio está en `opciones.hostsFoto` (coincidencia exacta, sin puerto; sin lista, ninguna foto; la foto se envía como enlace a Meta, n8n nunca la descarga). Más de 1000 ítems = respuesta inválida; `max` no pasa de 200. Solo se ofrece precio con `cotizacion.estado === 'vigente'` (la plataforma envejece la cotización en días hábiles; `ultimo_verificado` = pase, nunca «fecha + 24 h», que haría pasar a vendedor todos los fines de semana); `generadoEn` (ISO 8601 con zona) no puede ser más viejo que 24 horas ni futuro. Cero vendibles = pase. Contrato estricto: sin `disponible: true`, sin `precioCentavos` entero (en ARS, múltiplo de 100) o con `stock` que no es null ni entero, el ítem no se ofrece; el `estado` de la cotización debe ser `vigente` o `ultimo_verificado` (ausente o desconocido → `respuesta_invalida`, con alerta); un id repetido en la respuesta no se ofrece en ninguna de sus apariciones. El flujo NO envía `If-None-Match`: un 304 es un pase `interno`. Motivos: `mercado_desconocido`, `credencial` (401), `limite` (429), `mercado_invalido` (400), `sin_cotizacion` (503), `interno` (otro estado), `respuesta_invalida`, `version_no_soportada`, `moneda_distinta`, `cotizacion_vencida`, `sin_catalogo`. `alerta: true` en los que son defecto o incidente (credencial, mercado inválido, respuesta inválida, versión, moneda). |
| `ceTextoPase()` | La frase fija del pase a vendedor (una sola para todos los motivos): no promete aviso ni llamada y no habla de pagos. El flujo la envía junto al aviso a la tienda y al botón. |
| `ceRespuestaConfirmar({ status, body })` | 200 con cuerpo JSON → `{ ok: true, estado: 'aplicado' }` (interno; un 200 sin JSON es un pase); 409 con `faltantes` → pase `stock_insuficiente` con los ids válidos (a lo más 20); todo lo demás → pase. Nunca produce un texto para el cliente: «pedido confirmado» no lo dice este flujo. La llamada firmada la hace el servidor, no n8n. |

## `nodos/` (nodos Code neutros)

Los nodos comunes de la entrada y la salida de un flujo de venta digital: `resumen-del-turno.js` y `_comun.js` (prefijo `cn`) viven aquí; `carga-de-entrada.js`, `config-del-negocio.js`, `normalizar-entrada.js` y `puerta-del-turno.js` viven solo en `Flujos/src/core/sin-agente/` (`turno/` y `venta-digital/`), desde que la Etapa 1a borró su copia idéntica. Subidos desde la versión del primer flujo de venta digital con estas diferencias (cada una probada en `admin/pruebas/tenants/*/neutros.test.ts`): la clave de la ficha y las funciones propias del tenant entran por el objeto `CN_TENANT`, que la librería del tenant declara ANTES de `_comun.js` y que trae `claveFicha`, `ventanaFueraDePaisMs`, `fichaVigente`, `yaVisto`, `lineaCliente`, `norm` y `esRiesgo`; y `resumen-del-turno.js` revierte la ficha con `revertirFicha` / `revertirSiFalloElPrincipal` en vez de la lógica de un negocio. Orden de pegado: `cobro.js`, `avisos.js`, `conversacion.js`, la librería del tenant, `_comun.js` y el nodo. Sin texto ni nombre de cliente.

## Opciones por dato del comercio (tanda 2, 19/12/2026)
Cada opción es un DATO del tenant y está APAGADA por omisión: si la clave falta, la conducta es la de siempre (los flujos que incluyen estas piezas sin el dato siguen igual). Cada comercio las enciende con su propio dato; qué comercios lo hacen consta en la documentación de su tenant.

| Dato (en `config-base.json` o en la configuración del tenant) | Qué hace | Pieza |
|---|---|---|
| `opcionesComunes.entrega.pinReemplazaDireccion` | El pin de WhatsApp cuenta como dirección de envío y «¿Dónde pago?» pide el QR (solo con la entrega completa). | `pedidos/entrega.js`, `pedidos/pedido-de-venta.js`, `venta-digital/motor.js`, `piezas-de-venta.js` |
| `redaccion.negativaSinRespaldo.formasAdicionales` | Formas de negativa propias del comercio (p. ej. «no disponemos»), por parámetro de la pieza común. | `core/texto/negativa-sin-respaldo.js`, `texto-de-venta.js` |
| `redaccion.negativaSinRespaldo.temasAdicionales` | Temas que el comercio no negocia por el modelo («precio», «descuento»…): la negativa que los toca se quita y el turno pasa con la encargada (tanda 5). | `texto-de-venta.js` |
| `redaccion.promesaAPase` | La promesa del modelo de una acción futura de la encargada o del equipo («se lo confirma en breve») se quita y el turno pasa con recepción: frase `consultaSinDato`, botón y 1 aviso; el pedido del turno se conserva. Requiere `core/texto/promesa-diferida.js`. | `texto-de-venta.js` (`vdPromesaDelModelo`), `motor.js` |
| `redaccion.sinCantidadesEnPalabras` (sentido ampliado, tanda 5) | Toda forma de hablar de existencias (cifras, «pocas unidades», «la única que queda»…) se rechaza y responde `existencias` por código; con ese dato, «¿cuántas quedan?» elige la pieza: nombrada, la última de la charla o la mostrada fuera del pedido. | `texto-de-venta.js` (`vdHablaDeExistencias`, `vdRespuestaExistencias`) |
| `textos.pidaComprobante` | «Ya pagué» / «ya les transferí» (`ipDiceQuePago`) recibe ese texto, que pide la foto del comprobante, sin modelo, sin aviso y sin tocar la ficha (plan `pedir_comprobante`); sin el texto, apagado. | `pedidos/intencion-de-pedido.js`, `nodos/decidir-turno.js`, `nodos/armar-mensajes.js` |
| `redaccion.piezaNegada` + `textos.piezaNegadaIntro` | Si el modelo niega una pieza que existe, se la lista con su precio vivo y pasa con recepción (1 aviso). | `texto-de-venta.js`, `motor.js` (`vdPiezasNombradas`) |
| `imagenesDeProducto.tresNiveles` y `frenoMinutos` | Foto en tres niveles (coincidencia débil pasa con la encargada, con aviso y botón) y freno a la ráfaga de imágenes. | `pedidos/leer-imagen.js`, `nodos/decidir-turno.js` |
| `piezasDestacadas` + `textos.piezasDestacadas` | «Precio» o «Más información» sin pieza concreta muestran hasta 3 piezas destacadas con su precio leído en vivo (tipo de plan `piezas_destacadas`). | `nodos/decidir-turno.js`, `nodos/armar-mensajes.js`, `crm/prospecto-de-venta.js` |
| `envioExterior.destinos` + `textos`/`motivosAviso` `envio_exterior` | Un envío al exterior (p. ej. Estados Unidos) pasa con la encargada, con botón y aviso. | `nodos/decidir-turno.js` |
| `horarioCierresPorTienda` («día:ClaveTienda:HH:MM», separados por coma) | El cierre de un día por tienda; sin el dato rige el cierre general. | `pedidos/envio.js` (`pvFueraDeHorario`, 3.er parámetro opcional) |

Sin opción y común a todos los que incluyen `pedidos/tiendas.js`: `tdPreguntaUbicacion` también reconoce una pregunta por la «dirección» que no sea la del propio cliente (P6, por texto y por audio).

## Qué de `rr.js` no se portó
`rrQuitarEcoDeMarcador`, `rrQuitarDelimitadores`, `rrMenu`, `rrMenuDeComplemento`, `rrTextoOpciones`, `rrSaludo`, `rrTexto*`, `RR_PRODUCTOS`, `RR_PROMPT`, `rrCatalogo` y la ficha completa: llevan textos, productos o nombres de un negocio, o salen del alcance de la base. Cada flujo los define con sus datos.

## Rutas históricas
Hasta la Etapa 1a (29/11/2026) esta base vivía en `Flujos/experimental/venta-digital/` (con sus archivos en `src/` y `src/nodos/`). Las librerías del módulo ya no la nombran en su cabecera; la ruta vieja `venta-digital/src/` sobrevive solo en comentarios de `bm.js`, `wl.js`, `ra.js` y `rr.js` (código de cliente que se pega en los nodos): cambiarlos cambiaría el JSON de cada flujo. La ruta vigente es `Flujos/src/modulos/venta-digital/`.
