# Casa Bermejo: diseño del flujo del asistente, Bolivia primero (B3, 05/11/2026)

**Qué es.** El asistente de WhatsApp de un comercio con tienda (tenant `casa-bermejo`). El catálogo, el precio final y el stock los sirve NovuTienda por HTTP (contrato v1: `docs/integracion-novuchat.md` del repositorio de NovuTienda); este flujo no guarda catálogo. El código calcula (carrito, montos, cobro, estados); el modelo conversa. Alcance de este bloque: **Bolivia** (+591, QR del comercio sin monto, comprobante). Argentina (alias en ARS) entra en B4, cuando exista el servidor de alias; confirmar pedido y descuento de stock es del servidor (B5). **Apagado y no publicable**: el flujo se arma, no se importa ni se enciende.

**Regla «basado en» (01/10/2026).** No se copia el flujo de Walisuma. Se parte de esta lista de funcionalidades y se reutilizan los módulos comunes (`Flujos/src/modulos/venta-digital/`, `Flujos/src/core/sin-agente/`, `Flujos/src/core/medios/`), incluidos desde su fuente, nunca copiados.

## Funcionalidades (lista corta, confirmada en el alcance cerrado del 31/10)
1. Entrar solo por la entrega firmada del receptor; sesión por `messages[0].from`; filtro de eventos; normalización de todos los tipos de entrada.
2. Separar por país del remitente (`ceMercadoDePrefijo`): +591 atendido en B3; +54 con texto fijo hasta B4; otro país, texto fijo.
3. Leer el catálogo de NovuTienda (HTTP, credencial de n8n) y adaptarlo con `ceVendibles` (B2): precio exacto, `disponible`, `stock`, cotización `vigente`. Cualquier falla = pase a vendedor (aviso + botón, `ceTextoPase`).
4. Asesorar (una llamada al modelo por turno de conversación libre) y armar el carrito por código (`vcVendibles` → `vcLineas`; el stock recorta la cantidad).
5. Datos de entrega. **Vale la decisión de Andres del 01/12/2026** (reemplaza a la del 20/11 y a la del 26/11/2026 «Intermedio»; la del 20/11 había reemplazado a la del 05/11, «no toma CI ni DNI»): el RETIRO y el ENVÍO piden nombre completo, CI (DNI en Argentina) y celular de quien recoge, juntos en una sola pregunta en viñetas; el envío pide antes, por pasos, departamento (Bolivia) o región y provincia (Argentina) por lista y la ciudad con una aclaración opcional (ver `PROPIO.md`, «B2 bis» y «PR-1»). El documento y el celular se guardan en la entrega: viajan al pedido, el celular va también al aviso al comercio (el documento no), ninguno viaja en la memoria de la charla (el texto que se reporta los lleva enmascarados) y **nunca se pide ni se guarda un NIT**. La captura la hace el código (`bmEntregaDeTurno`: CI, ciudad y flota por código; nombre del modelo validado por código) y el cliente ve los datos con «Corregir datos» antes del QR. El asistente tampoco calcula ni cobra el envío.
6. Cobro real Bolivia: QR del comercio SIN monto (imagen de la consola) + lectura del comprobante y cotejo en el servidor. Nunca «pago acreditado»: «tu comprobante llegó y los datos coinciden».
7. Pedido: aviso al comercio (plantilla de pedido, una vez cuando llega el comprobante) y registro en la consola de NovuChat (PR-4, de Clínicas). Nada se escribe en NovuTienda desde este flujo.
8. Derivación a un vendedor (aviso Y botón), Tomar, comercio no operativo, uso extendido, guardado de medios (obligatorio), identidad (nunca niega ser una IA).
9. Recibo: no automático (decisión de Andres, 05/11): lo envía el comercio desde su consola.

## Qué es común (se incluye) y qué es propio (se escribe)
| Pieza | Origen |
|---|---|
| Entrada verificada del receptor, Descartar repetidos | `venta-minima/flujo.plantilla.json`, por nombre |
| Carga de entrada, Config del negocio, Normalizar entrada, Puerta del turno, Resumen del turno | `Flujos/src/core/sin-agente/` (cuatro; los incluye el constructor) y `Flujos/src/modulos/venta-digital/nodos/` (Resumen del turno y `_comun.js`) (neutros, parámetro `CN_TENANT`) |
| Cobro (`cb*`), avisos (`av*`), conversación (`vd*`), carrito (`vc*`) | `Flujos/src/modulos/venta-digital/` |
| Catálogo externo (`ce*`) | `Flujos/src/modulos/venta-digital/catalogo-externo.js` (B2) |
| Medios (voz, imagen, PDF, comprobante guardado) y guardado de medios (11 nodos) | `Flujos/src/core/medios/`, `Flujos/src/core/sin-agente/guardado.mjs` |
| Cadena de envío y reporte saliente | `Flujos/src/core/sin-agente/envio.mjs` |
| **Propio:** `Decidir turno`, `Interpretar lectura`, `Armar avisos`, `Armar mensajes`, la librería `bm*` (venta de este comercio: textos, entrega por país, intenciones por código) y el nodo `Traer catálogo` | `Flujos/clientes/casa-bermejo/` |

## Nodos y tope
Referencia: Walisuma tiene 56 (47 + 9 del guardado). Este flujo agrega UN nodo HTTP, `Traer catálogo` (después de `Puerta del turno`, con «Continue on Fail» solo en ese nodo; la entrada verificada del receptor no lo lleva) → **57 en producción y 52 en prueba al armarlo (B3)**; hoy el armador da 90 y 82 (83 y 75 sin los 7 del control de respaldo, encendido desde el 27/12/2026; +1 «Traer catálogo del otro mercado», excepción autorizada por Andres el 19/12/2026; +4 de la ráfaga y +2 por variante de la llamada a Claude Haiku 5.5, 18/12/2026), porque desde entonces se sumaron nodos comunes del core (guardado de medios, indicador de escritura) y, solo en producción, el webhook del carrito del catálogo (B4): el conteo vigente lo imprime `node construir.mjs`. Desde el 14/12/2026 suma la rama del miniCRM (`ramaCrm`, 8 nodos del módulo `crm`, generada y no copiada; el reclamo de Andres: todos los comercios llevan miniCRM), con la planilla `Leads_CRM` y el id como marcador `REEMPLAZAR_PLANILLA_PROSPECTOS_ID_CASA_BERMEJO` (vacío en la prueba); la decisión de guardar es la pieza común `crm/planilla-de-venta.js`. No se plegó `Interpretar lectura`: el armado y la suite ya lo conectan igual que en la base. El +1 sobre el tope de 56 es una excepción que decide Andres (el catálogo no vive en la consola); `construir.mjs` fijaba entonces `TOPE_DE_NODOS = 57`; hoy el tope es 83, más los 7 del control de respaldo (el desglose de cada aumento está en `TOPE_DE_NODOS` de `construir.mjs`; era 64 hasta el 14/12/2026) y `armado.test.ts` lo exige exacto.

## Cómo se decide un turno (por código)
Puerta cerrada → nada. País: BO y AR siguen; otro país se atiende como Bolivia y la tienda recibe un aviso (decisión del 20/11/2026: ya no hay texto de «fuera de país»). Medios: voz = texto; comprobante → cotejo; imagen/archivo → texto fijo. Sobre el texto, por código: identidad, factura, hablar con una persona → pase. Sin catálogo (`ceVendibles` ok:false) → pase con recepción (aviso + botón, la frase de `sin_configuracion`). Si el catálogo falla por un DEFECTO (401, versión, formato, moneda, país), el mismo aviso de derivación lleva la causa y qué hacer, a lo más una vez por causa cada 6 h (`catalogoAlerta` lo consume «Armar avisos»; 0 nodos y 0 mensajes agregados). Solo la conversación libre llama al modelo (1 llamada: conversa Y propone `{texto, lineas, entrega}`); precios, totales y descuentos del modelo se ignoran; el QR se emite con el pedido, la entrega completa y la confirmación del cliente (detectada por código). Un QR abierto cuyo carrito cambia cierra el cobro (`cobro_cancelado`) antes de emitir otro. **PR-3 (03/12/2026):** la campaña de aires (anuncio o texto exacto, comparado con el dato `campanaTexto`) sale por código en el plan `campana` (0 llamadas al modelo, 0 nodos nuevos: 64 y 58) y, con el carrito vacío, al nombrar un modelo sin verbo de compra ni cantidad sale una sola vez «¿Quieres hacer el pedido de…?» con «Sí, hacer pedido» / «Ver otros modelos» (+1 mensaje solo cuando sale). Detalle en `PROPIO.md`.

## Costo (unidad: conversación)
Como la base de venta: 1 mensaje al cliente por turno (o ninguno), 2 en el turno del QR (resumen + imagen), 1 al comercio por pedido, +1 por derivación (a lo más una cada 30 min por teléfono). Argentina no lleva imagen (alias en texto). Llamadas al modelo: 0 o 1 por turno. El guardado de medios no manda mensajes. **Cero mensajes agregados respecto de la base**; la suite del flujo lo cuenta (compuerta pendiente desde B2).

## Pruebas (negando)
Armado (nodos, conexiones, receptor, inclusiones byte a byte, no publicable); sesión (dos teléfonos nunca comparten ficha); catálogo (cada código de error → pase con aviso y botón; moneda/mercado; cotización; stock); cobro (nunca «acreditado/verificado/recibimos»; QR sin monto; comprobante repetido; carrito cambiado); voz (NIEGA_IA, sin promesas ni presión); mensajes por conversación; Tomar y comercio no operativo; regresión de Walisuma.

## Etapas (un PR cada una)
- **B3a (este PR):** este diseño. Solo documentos.
- **B3b:** `bm*` (librería pura de la venta de Bolivia) + sus nodos de código + pruebas puras.
- **B3c:** plantilla, `construir.mjs`, datos con marcadores `REEMPLAZAR_*`, JSON armado y suite del flujo (mundo de mentira).

## Condiciones antes de publicar (no de este bloque)
Escritura anónima de Wegic cerrada y verificada (o sitio nuevo en producción); WABA con método de pago; plantilla de pedido aprobada; QR, titular, lista de envío y WhatsApp de la tienda entregados; credencial del catálogo cargada en n8n por quien opera; ensayo con teléfono real y el «sí» de Andres por acción.
