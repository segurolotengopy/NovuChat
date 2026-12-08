# Los cinco nodos comunes: inventario de variantes (31/10/2026)

Condición 2 del cierre: un solo archivo por nodo común. Hoy hay tres variantes
(reservas en `core/`, `venta/`, `captacion/`). El inventario muestra que **no
son diferencias de parámetros sino de comportamiento**: cada esqueleto tiene
aguas abajo nodos distintos que leen los campos que el nodo emite. Unificarlas
cambia lo que hoy corre y rompe `ensamblar-flujo.mjs verificar` (8 JSON byte a
byte), así que **no se fuerza**: queda para consulta.

**Decisión de Andres (31/10/2026):** la condición 2 se cierra por **lista cerrada
declarada**: las variantes quedan listadas y `pruebas/core/nucleo-comun.test.ts`
falla si la lista crece sin declararse. **No se unifica ahora**; unificar por
rebanadas queda para después del traslado de Q'Taco (~07/11).

| Nodo | Líneas (reservas / venta / captación) | Diferencia de comportamiento |
|---|---|---|
| Comercio no operativo | 17 / 24 / 14 | Distinto contrato de salida: reservas emite `transferir:false`; venta agrega `phoneNumberId`; captación hace `...it.json` y `pairedItem`. Es el más cercano a unificarse (la salida sería la unión), pero cada rama aguas abajo lee campos distintos. |
| Uso extendido | 51 / 58 / 33 | Reservas: `transferir`+`motivoTransferencia` (reutiliza `Avisar a recepción`). Venta: `avisar`+`textoAviso`+`numeroDueno` (reutiliza `Avisar al dueño`). Captación: `avisar`+`estadoAviso`+`estadoLead`+`guardarLead`, **tuteo** y texto fijo propio. Tres contratos de aviso. |
| Normalizar entrada | 205 / 240 / 186 | Captación calcula `eleccion`, `pideSoporte` y lo propio del guion; venta y reservas arrastran la config y manejan `order`/carrito de otro modo. |
| Config del negocio | 403 / 469 / 294 | Cada una arma sus rótulos de cobro, agendas o planes propios; el conjunto de claves que emite es distinto. Lo que es parámetro por negocio ya vive en `Config base`; lo que queda es lógica. |
| Procesar respuesta | 2049 / 447 / 921 | Marcas distintas (`[TRANSFERIR]`; `[ENVIAR_QR]`/`[PEDIDO_CONFIRMADO]`/`[ENVIAR_CATALOGO]`; planes, áreas y ficha de captación) y candados distintos (cita, cobro, NIEGA_IA). Sin base común extraída. |

## Camino propuesto (rebanadas siguientes, cada una con `verificar` en verde y la suite de su flujo)

1. Extraer lo literalmente común (`hasta()`, `FIJO`, texto neutro de suspensión) a un módulo incluido, sin cambiar la salida.
2. Comercio no operativo y Uso extendido: unir contratos con la unión de campos, adaptando los nodos aguas abajo en el mismo PR (toca manifiestos y JSON de los 3 flujos: requiere regenerar y ensayo).
3. Normalizar entrada y Config del negocio: núcleo + extensiones por módulo.
4. Procesar respuesta: partir en núcleo (NIEGA_IA, promesas sin respaldo) y marcas por módulo.

`admin/pruebas/core/nucleo-comun.test.ts` fija hoy la lista cerrada de variantes
(no puede crecer sin declararse) y compara byte a byte cualquier copia incluida
en `Flujos/clientes/<tenant>/` contra core (condición 3).

## Piezas incluidas (no son variantes de un nodo común)

Una pieza que se INCLUYE delante del código de un nodo, sin copiarse, no es una
variante: es un solo archivo que cada flujo adopta con una marca del armador.

| Pieza | Archivo | Quién la adopta | Marca | Estado |
|---|---|---|---|---|
| Respuesta coherente (acuse, seguimiento y respuesta por intención: el modelo solo clasifica y el código escribe el texto; prefijo `rc`, sin dependencias) | `Flujos/src/core/conversacion/respuesta-coherente.js` | Q'Taco (`venta-minima`: «Decidir turno» y «Plan del turno») | `+coherente` en `construir.mjs` | Adopta Q'Taco (12/11/2026, `activo=false` por defecto; se enciende con el dato `respuestaLibre` del tenant). Los demás flujos no la adoptan hoy: lo decide Andres flujo por flujo. |
| Indicador de escritura («escribiendo…», los tres puntos: `POST /messages` con `status: read` y `typing_indicator`; dos nodos, `¿Indicador de escritura activo?` e `Indicador de escritura`, en rama lateral antes del modelo; credencial del envío por Graph, Continue on Fail y 3000 ms solo en el HTTP) | `Flujos/src/core/indicador/indicador-escritura.mjs` | Todo flujo con agente: Antonio, Rubén, Emma, Evy, Walisuma, Casa Bermejo, chat de NovuChat, Q'Taco (`venta-minima`), Agenda mínima y los demos A y B | `injertarIndicador()` en cada `construir.mjs`; en los demos, la clave `indicador` del manifiesto (`ensamblar-flujo.mjs`) | Obligatorio (21/11/2026): `nucleo-comun.test.ts` rechaza un flujo con agente sin él o con él alterado. Quedan fuera los congelados (doctoras, `bellido-agendamiento.json`, onboarding, captación mínima) y los flujos sin modelo. Interruptor por tenant: `indicadorEscritura` en «Config base» (verdadero si falta). 0 mensajes por conversación. |

## Las dos variantes de la capa común de los flujos sin agente (13/11/2026, etapa 1 PR 2)

«Carga de entrada» y «Puerta del turno» ya no son copias: son **un archivo único cada uno** en `Flujos/src/core/sin-agente/turno/`
(`carga-de-entrada.js`, `puerta-del-turno.js`), declarados como variante de su nodo en `admin/pruebas/core/migracion/comprobaciones.ts`
(`variantesDeNodo`). Los constructores los **incluyen** con la marca `@@comun>turno-carga` / `@@comun>turno-puerta` (los comunes del flujo y el
archivo de core, sin copia). Se unificaron solo las copias idénticas byte a byte; los JSON no cambian un byte.

| Nodo | Lo incluyen | Conservan su versión propia (excepción M4) |
|---|---|---|
| Carga de entrada | Antonio, Rubén, Emma, Evy, doctoras, Walisuma, Casa Bermejo | agenda mínima, captación mínima (congelada), chat propio, venta mínima |
| Puerta del turno | Antonio, Rubén, Walisuma, Casa Bermejo | Emma, Evy, doctoras (modo prueba), chat propio (baja por texto) |

Rutas históricas: el contenido de los archivos no se retoca; si lleva un comentario con una ruta o nombre, termina igual en el JSON.
Las copias de `src/nodos/` de esos flujos (y de `venta-digital`) se conservan porque pruebas de huella las leen (`tenants/*/huecos.test.ts`, `neutros.test.ts`); ya no las lee ningún constructor y son idénticas a core.

## Las dos expresiones declaradas de `NIEGA_IA` (13/11/2026)

Decisión de Andres: «sí, dos declaradas». Core declara DOS fuentes de la red «nunca negar ser una IA» (prohibición 4) y unificarlas queda para después:

| Fuente | Entrada | Quién la lleva hoy |
|---|---|---|
| `core/procesar-respuesta.js` (y sus variantes de venta y captación), insensible a mayúsculas, ~248 caracteres | texto de la respuesta tal cual | los flujos de las tres variantes del core |
| `core/texto/niega-ia-normalizado.js`, 911 caracteres, sin bandera `i` | texto NORMALIZADO (minúsculas, sin tildes) | 9 flujos sin agente, cada uno con su prefijo de constante (el literal es idéntico) |

`niega-ia-normalizado.js` **no lo incluye todavía ningún flujo** (incluirlo cambiaría bytes por el prefijo): es la fuente contra la que `fuenteDeNiegaIa` compara el literal. Un flujo cumple si lleva EXACTO el literal de una de las dos.

## Las dos variantes de venta digital (13/11/2026, etapa 1 PR 3)

Decisión de Andres (13/11, «Sí, agregarlas»): la lista cerrada crece con **dos variantes**, un archivo único cada una en `Flujos/src/core/sin-agente/venta-digital/`
(`normalizar-entrada.js`, `config-del-negocio.js`), para «Normalizar entrada» y «Config del negocio» de los flujos de venta digital (sin textos ni nombres de cliente: todo entra por `CN_TENANT`).
Ahora esos dos nodos tienen cuatro variantes declaradas (reservas, venta, captación y venta digital).

| Nodo | Lo incluyen | Conservan su versión propia (excepción M4) |
|---|---|---|
| Normalizar entrada | Walisuma, Casa Bermejo | agenda mínima, Antonio, Rubén, Emma, Evy, doctoras (copias distintas) |
| Config del negocio | Walisuma, Casa Bermejo | el resto de los flujos sin agente (copias distintas) |

Los constructores de Walisuma y Casa Bermejo apuntan el paquete `vd-normalizar-entrada` / `vd-config-del-negocio` al archivo de core; los JSON no cambian un byte.
La copia de `experimental/venta-digital/src/nodos/` se borró en la Etapa 1a (29/11/2026): core es la única fuente de esos cuatro nodos.

## Las 11 variantes declaradas de esqueleto (B4, 08/12/2026)

Decisión de Andres (botón del 07/12/2026): agenda mínima, venta mínima y el chat de NovuChat dejan de tener «versiones propias» de sus nodos comunes: cada una pasa a **variante declarada de esqueleto**, un archivo único en
`Flujos/src/core/sin-agente/<esqueleto>/`, sin nombres de cliente (todo lo del cliente entra por «Config base» o por el archivo de datos del tenant). Se cerraron las **16 excepciones `nucleo-comun`** de esos cuatro JSON
(agenda mínima 5, Q'Taco 4, qtaco-3727 4 y el chat 3); el tope de `nucleo-comun` bajó de 20 a 4 (las de captación mínima, congelada) y el `TOPE` general de 37 a 21. Una variante es una forma alternativa de una pieza común, está
en la lista cerrada `VARIANTES_DE_ESQUELETO` (`admin/pruebas/core/migracion/comprobaciones.ts`) y en `nucleo-comun.test.ts`, y el nodo armado TERMINA en ella (lo reconoce M4). Ninguna es una copia alterada.

| Nodo | Agenda mínima (`sin-agente/agenda/`) | Venta mínima (`sin-agente/venta-minima/`) | Chat (`sin-agente/chat/`) |
|---|---|---|---|
| Normalizar entrada | variante (adaptador de 18 líneas) | n/a | n/a |
| Config del negocio | variante: sin los comentarios que nombran al cliente, y sin las listas `palabrasClaveDoctor` y `palabrasClaveClinicas` en su respaldo (son un dato del cliente: viven en «Config base») | variante, sin cambiar un byte | variante de captación; la línea del dato `const CH_DATOS = null; // @@datos` va en un archivo aparte (`Flujos/clientes/novuchat/src/nodos/_datos.js`, paquete `chat-datos`), delante de la variante |
| Uso extendido | variante, sin el comentario con el nombre del cliente | variante, sin cambiar un byte | n/a (lo hace «Puerta del turno») |
| Comercio no operativo | variante, sin el comentario con el nombre del cliente | variante, sin cambiar un byte | n/a (lo hace «Puerta del turno») |
| Carga de entrada | variante: corre antes de «Config base» y no filtra eventos; igualarla a la de turno cambiaría la conducta y no se hace | variante, sin cambiar un byte | **no es variante: incluye la pieza común `sin-agente/turno/carga-de-entrada.js`** |
| Puerta del turno | n/a | n/a | variante (baja por texto) |

**La marca del armador.** Los constructores incluyen una pieza de core con `@@<modo><+paquetes>><paquete>` (`codigoDe` de `Flujos/src/core/sin-agente/construir.mjs`): librerías (solo en `todo`), comunes (salvo en `solo`), los paquetes
pedidos con `+` y, al final, el archivo de core declarado como paquete. `@@comun>paquete` es el caso sin paquetes pedidos (lo de «Carga de entrada» y «Puerta del turno» de antes). Agenda mínima y venta mínima tienen su propio
`codigoDe` y resuelven los nombres `nodos/<archivo>.js` de la plantilla hacia core (`NODOS_EN_CORE`).

**Equivalencia de la «Carga de entrada» del chat con la de turno.** La del chat descartaba con `if (corrioPrueba && !prueba) return [];` lo que llegara a «Entrada de prueba» sin `modoPrueba: true`; la de turno solo lee el `body`
cuando ese nodo trae `modoPrueba: true`, y sin esa marca el ítem no tiene evento y el filtro lo descarta (sale la misma lista vacía). Sin «Entrega del receptor» en el chat, el resto es igual. La suite del chat lo prueba con los cuatro
cuerpos falsos (0 mensajes, 0 llamadas).

**Limitación:** los `.js` que ya se incluyen en otros flujos (Walisuma, los demos A y B, CEAMI, Casa Bermejo y Q'Taco) NO se tocan en B4 (decisión D1): sus nombres de cliente en comentarios se limpian en un PR aparte. Tampoco el texto
de respaldo de «comercio suspendido» (C1) ni el carrito de venta mínima (C2).
