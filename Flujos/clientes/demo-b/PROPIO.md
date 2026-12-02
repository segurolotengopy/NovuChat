# Flujo del Demo B (`Flujos/clientes/demo-b/`)

> **Mudado el 25/11/2026** (`docs/arquitectura/mudanza.md`; decisión D2 de Andres): el JSON salió de la raíz de `Flujos/` con `git mv`, sin cambiar un byte, y no se publicó nada. Esta carpeta solo contiene el JSON; el resto del Demo B vive donde ya estaba.

El Demo B es el número de ensayo de venta: el vertical de venta con cobro por QR (simulado o real, nunca los dos) y alerta al dueño.

## Qué hay aquí

| Archivo | Qué es | Cómo se arma |
|---|---|---|
| `demo-b-venta-cobro.json` | El vertical de venta con cobro por QR | Ensamblador: `admin/scripts/ensamblar-flujo.mjs verificar --exigir-manifiesto clientes/demo-b/demo-b-venta-cobro.json` |

## Dónde vive el resto (no se movió)

- **Manifiesto:** `Flujos/manifiestos/clientes/demo-b/demo-b-venta-cobro.json`. El ensamblador lo busca en `manifiestos/<ruta relativa a Flujos/>`; su campo `flujo` lleva esa ruta (`clientes/demo-b/…`).
- **Código de los nodos:** módulos comunes de `Flujos/src/` (`core/` y módulos). Aquí no hay `src/` propio: el Demo B es la base común de venta, no un cliente con piezas propias.
- **Publicación y ensayos:** `scripts/publicar-flujo.sh --flujo Flujos/clientes/demo-b/demo-b-venta-cobro.json` (entorno `.env.demo-b`), `scripts/ensayo-flujo.sh --demo b` y `docs/ensayo/LEEME.md`.
- **Fila de versiones:** `docs/versiones-por-cliente.md` («Demo B (venta y cobro)»).
- **Vigilancia del número de los demos, sin mudar (decisión D1):** `Flujos/vigilancia-numero-demos.json` es un barrido común y sigue en la raíz.
- **Excepciones declaradas:** `admin/pruebas/core/migracion/excepciones.ts`, por el nombre del JSON (la identidad no depende de la carpeta).

## Lo propio y lo común

No hay piezas propias de un cliente en `src/`: el flujo es el núcleo común (`Flujos/src/core/` y módulos) inyectado por el ensamblador. Los datos del negocio (nombre, catálogo, cobro) son del tenant, no de esta carpeta. Lo que el Demo B sí declara como propio es **el cableado** (abajo): dos nodos, un ajuste de «Responder con botón» y el prompt del agente.

## Estándar de venta (28/11/2026): lo propio del Demo B

> **Desde el 28/11/2026 las listas reemplazan la decisión de «solo texto» del 07/09/2026 para el Demo B (decisión de Andres).**

El Demo B cumple los puntos 1.1, 1.2, 2.2, 2.3, 3.1 y 4.2 del Estándar de venta (`docs/estandar-asistente-de-venta.md`). Versionado y **sin publicar** (106 nodos: 105 desde la entrada por el receptor más el «Menú por código», 29/11/2026; antes 99; el vivo no cambia hasta publicar con ensayo en el número del Demo A y botón de Andres).

| Pieza propia | Qué es | Dónde vive |
|---|---|---|
| «Catálogo por código» | Nodo Code (+1): antes del agente, el código responde el saludo, el listado, una o varias categorías, «no figura» y el toque de una fila (lista tocable; sin llamar al modelo). Pedido o cobro en curso, medios, catálogo vacío o incompleto y más de una moneda van al agente. | Módulo `modulos/productos/catalogo-antes-del-agente.js` (con `mensajes.js`, `lista-de-catalogo.js`, `parrafos.js`, `intencion-de-catalogo.js`); cableado en el manifiesto. |
| «¿Responde el código?» | Nodo IF (+1): verdadero → «Pedir enlace del catálogo» (el botón «Ver catálogo», UNA vez por conversación) y «Recordar pedido» (el agente se entera por su memoria de lo que mostró el código); falso → «AI Agent NovuChat». | Solo el lienzo. |
| «Responder con botón» | `batching` de 1 en 1 (1,5 s) para que la lista salga antes que el botón «Ver catálogo» aparte. | Solo el lienzo. |
| «Memoria del carrito» | La clave de sesión sirve en los dos caminos (el carrito del catálogo y el código). | Solo el lienzo. |
| Prompt del agente | Ya no arma las áreas con la marca ni dice «No existe ninguna lista tocable ni botón»; «nunca digas "no tenemos" ni "no encuentro": el sistema muestra las categorías». **No es una barrera**: lo garantizan el código y la red de «Procesar respuesta». | `systemMessage` del nodo «AI Agent NovuChat», en el JSON. |

`[ENVIAR_CATALOGO]` del agente **convive** con el código: en los turnos que responde el código el agente no corre; si el agente lo marca, el enlace sale como botón en el mismo mensaje.

**El botón «Ver catálogo» (decisión de Andres, 28/11/2026):** sale como SEGUNDO mensaje (`cta_url` con la URL de la conversación) junto al SALUDO, porque WhatsApp no admite botones de respuesta y un botón de enlace en un mismo mensaje; orden: saludo y después botón. UNA vez por conversación (`staticData`, 24 h por número): la primera lista, «Ver más», el toque y un «no figura» posterior ya no lo llevan. Si la conversación no empieza por saludo (p. ej. «catálogo»), el botón sale con esa primera respuesta y no se repite. Sin enlace no hay botón ni «http»; con transferencia sale «Escribir a recepción».

**Cuando responde el agente, su texto sale como en main** (decisión de Andres del 29/11/2026: «confiar en el modelo», como en Casa Bermejo): sin lista ni botón pegados a sus negaciones. «Catálogo por código» solo responde si el cliente pide el catálogo o una categoría o producto, usa un verbo de pedido (quiero, necesito, busco, dame, ver, mostrar…), pide el listado general, toca una lista o un botón, o saluda; un objeto que no es producto ni categoría conocida («hay descuento?», «tienen wifi?») solo se contesta por código con verbo de pedido y si no, va al agente (decidido por estructura, sin listas de frases de servicio).

**Seguimiento (fuera de esta rama):** A (`[ENVIAR_CATALOGO]` del agente respeta «una vez»), B («menú» y la errata «catalgo» por código) y R3 (negaciones de producto sin verbo de pedido, p. ej. «pizza» → «No tenemos pizza.», salen como en main). **S1 (compuerta independiente del 29/11/2026):** «quiero saber si hay descuento» lo responde el código con «"saber descuento" no figura en nuestro catálogo» en vez del agente (hay verbo de pedir y la intención `sin_categoria`; solo sin cobro pendiente). No se corrige en esta rama.

**Diferencia con Casa Bermejo y seguimiento (Estándar 1.2):** con un pedido o un QR/cobro pendiente, «catálogo» SIGUE yendo al agente (el botón solo sale si el agente marca `[ENVIAR_CATALOGO]`); en Casa Bermejo el botón sale también con pedido o QR en curso. No se toca el camino del cobro simulado. Queda como seguimiento.

**Costo:** +1 mensaje en cada conversación (el botón aparte, 0,0113 USD; decisión de Andres), el resto 0; en los turnos que responde el código no se llama al modelo y se escribe 1 ficha en la nube (`enlaceCatalogo`). El cobro sigue **SIMULADO** y sus rótulos no cambian (`demo-b-estandar-equivalencia.test.ts`).

### Textos provisionales (provisional: guion de Silvana)

Textos fijos del módulo `catalogo-antes-del-agente.js`, marcados `// PROVISIONAL (guion de Silvana)`; Silvana los revisa y, si cambian, cambian en el módulo (llegan a todo flujo que lo incluya):

- **Saludo** (`cpcSaludo`, provisional: guion de Silvana): `¡Hola! Soy el asistente virtual con IA de <negocio>.` / `Te muestro lo que tenemos y te tomo el pedido.` / `¿Quieres ver los productos?`
- **Botón del saludo** (`CPC_SALUDO_BOTON`, provisional: guion de Silvana): `Ver productos`.
- **Respaldo del saludo, sin botón** (`cpcSaludoRespaldo`, provisional: guion de Silvana): el saludo sin la pregunta, más `Escribe «productos» y te muestro lo que tenemos.`
- **Detalle de un producto** (`cpcDetalle`, provisional: guion de Silvana): `<nombre>: <precio>.` / `¿Cuántas unidades quieres?`
- **Remisión al chat** (`CPC_REMISION_CHAT`, provisional: guion de Silvana): `Dime cuál buscas y te lo muestro.`
- **Encabezado de varias categorías** (provisional: guion de Silvana): `Estos son los productos de esas categorías.`

## Entrada por el receptor (29/11/2026): 99 → 105 nodos, sin publicar

El Demo B ya no tiene el WhatsApp Trigger (la línea «NovuChat Demo B» está en AAB1 y un Trigger con sus credenciales reescribiría el webhook de toda la app: CLAUDE.md, prohibición 7). Entra por la **entrada verificada del receptor**, incluida por la clave `receptor` del manifiesto (`quitar: WhatsApp Trigger`, `destino: ¿Es un mensaje?`, `marcadorRuta: REEMPLAZAR_RUTA_RECEPTOR_DEMO_B`, `wabaIdEsperado: REEMPLAZAR_WABA_ID_DEMO_B`, `adaptador: Evento del receptor`). Cuenta de nodos: 99 − 1 (el Trigger) + 6 (la entrada) + 1 (el adaptador «Evento del receptor», pieza común `core/receptor/evento-como-trigger.js`, que entrega `body.value` como `$json` con la forma del Trigger). `core/venta/normalizar-entrada.js` y «Config base» no cambian. Sigue sin haber código propio en esta carpeta. 0 mensajes por conversación agregados. Para publicar: alta de la línea en el receptor, credencial «WhatsApp account 2» repuntada y phone number ID (todo con botón de Andres); la URL de entrada la deja `scripts/url-de-entrada.sh` en un archivo 0600.
