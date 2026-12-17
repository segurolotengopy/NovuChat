# Flujo de cliente: chat NovuChat (`Flujos/clientes/novuchat/`)

> **Mudado el 15/11/2026** (`docs/arquitectura/mudanza.md`): el flujo vive en esta carpeta. Su `PROPIO.md` detallado, nodo por nodo, se conservó sin cambios como `PROPIO-chat.md` (este nombre ya lo ocupaba este mapa). Lo que abajo está en futuro describe el camino ya recorrido.

Condición 4 del cierre de la rearquitectura (17/10/2026) y regla de zonas de `CLAUDE.md`
(«Flujo de cliente»): **flujo propio = piezas propias + núcleo común obligatorio**. Lo propio se
declara aquí; el núcleo se **incluye** desde core y módulos y **nunca se copia**.

Este archivo es el **mapa de la mudanza**, no la mudanza. Hoy el flujo vivo se construye y se
publica desde `Flujos/experimental/chat-novuchat/` (`construir.mjs`, `flujo.plantilla.json`,
`src/`, los dos JSON). Su `PROPIO.md` detallado (nodo por nodo) sigue siendo la referencia mientras
no se mueva el código.

## Núcleo común obligatorio y de dónde sale

| Pieza del núcleo | Fuente | Estado hoy en el chat |
|---|---|---|
| Entrada verificada (filtro de eventos de Meta; sesión por `messages[0].from`) | `Flujos/src/core/` (`normalizar-entrada.js` y compañeros) | «Carga de entrada» INCLUYE la pieza común `core/sin-agente/turno/carga-de-entrada.js` (B4, 08/12/2026); **copia adaptada** en `src/nodos/interpretar-entrada.js` (hueco declarado: el contrato del core es el del agente) |
| Normalización de entrada (`text`, `interactive`, `order`, `image`, audio, documento) | `core/normalizar-entrada.js`, `core/medios/*` | Copia adaptada (mismo hueco) |
| Comercio no operativo y uso extendido (puerta del turno) | `core/comercio-no-operativo.js`, `core/uso-extendido.js` | **Variante declarada** `core/sin-agente/chat/puerta-del-turno.js` (B4, 08/12/2026) |
| Config del negocio | `core/config-del-negocio.js` | **Variante declarada** `core/sin-agente/chat/config-del-negocio.js` (B4, 08/12/2026); el dato `CH_DATOS` va en `src/nodos/_datos.js` |
| Mensajes de WhatsApp, botón de contacto, cadena de envío y rótulos | `Flujos/src/core/sin-agente/*` | **Incluido** desde su fuente (byte a byte, lo prueba `chat-novuchat-lib.test.ts`) |
| Miniatura de hoja de prospectos (miniCRM) | módulo `crm` (`Flujos/src/modulos/crm/`) y adaptador `Flujos/src/modulos/captacion/crm-captacion.js` | **Incluido** |
| `NIEGA_IA`, aviso con botón a recepción, candado de promesas | `Flujos/src/core/texto/filtro-redaccion.js`, `mensajes.js` | Incluido |
| Estado de la conversación y mensajes vistos en el servidor (`sesion`) | `docs/arquitectura/estado-de-conversacion.md` | **No adoptado** (ver «Camino de PR-4c») |

Los «huecos» son la deuda de la condición 2 (una sola variante de cada nodo común), que cierra la
lista cerrada declarada en `Flujos/src/core/VARIANTES.md`, no este archivo.

## Propio de NovuChat (no sube al core)

Es todo lo que `Flujos/clientes/novuchat/PROPIO-chat.md` llama «Propio de NovuChat»:

- el cerebro conversacional (historial y ficha por teléfono, coalescencia de clics: `Registrar evento`,
  `Esperar ráfaga`, `Armar turno`), el contexto y la validación del mensaje del modelo, las rutas
  deterministas (planes, equipo, consumo, tope, banco, integración, costos de Meta, descuento, lista)
  y los botones de cada turno;
- la puerta de la entrega `¿Meta aceptó?` y `Confirmar envío` (restaura la ficha si Meta rechaza);
- la calificación por hechos y el mapa de columnas de la hoja (dato del tenant, clave `crm`);
- el sitio web anexado en rutas específicas;
- la biblioteca `src/lib/chat.js` (prefijo `ch`) y sus datos: `admin/scripts/datos/chat-novuchat/novuchat.json`
  (instrucciones, rubros, cierres, respaldos, textos, precios y `modelo`). **Los datos del tenant nunca
  son código**: ningún texto de NovuChat entra en core.

## Camino de la mudanza (sin cambiar lo publicado)

1. **Ahora (este PR):** solo este archivo. Nada se mueve ni se borra en `Flujos/experimental/chat-novuchat/`;
   el JSON publicado no cambia, y `estado-de-versiones.sh` sigue comparando contra
   `chat-novuchat.novuchat.json`.
2. **Mudar** (PR propio, tras fusionar las variantes únicas de los nodos comunes): `git mv` de
   `construir.mjs`, `flujo.plantilla.json`, `src/`, `herramientas/` y los dos JSON a esta carpeta, con las rutas
   de `construir.mjs`, de `publicar-flujo.sh` y de `chat-novuchat-*.test.ts` actualizadas **en el mismo
   PR**. Prueba de aceptación: `construir.mjs --verificar` reproduce los dos JSON **byte a byte** (si un solo
   byte cambia, no es una mudanza). Después, el JSON se reaplica con `publicar-flujo.sh` solo si la huella
   de `parameters` cambió, que no debe ocurrir.
3. **Quitar las copias** de los huecos a medida que el core ofrezca una variante única utilizable por un flujo
   sin agente, siempre con la suite del chat sin quitar un caso y 0 mensajes por conversación agregados.
4. **`Flujos/experimental/chat-novuchat/`** desaparece al terminar el paso 2; hasta entonces es la única
   copia y es la que se publica.

## Camino de PR-4c (estado y vistos al servidor)

Construido (PR-4c1: servidor falso y ayudantes; PR-4c2: nodos y plantilla; sin publicar). La ficha entera es el bloque opaco `estadoJson` (espacio `chat-novuchat`), la cola (≤6) va dentro del estado
versionado, `comprometer` va ANTES de enviar y la compensación está en «Confirmar envío». Detalle y decisiones: `Flujos/clientes/novuchat/DISENO.md`, sección «El estado de la conversación vive en el servidor».
Pendiente: ensayo en el Demo A, reseteo de fichas por `comprometer` y `chatNovuchatCrm`.

## Mensajes por conversación

0 agregados y 0 quitados por este archivo (documentación).

## Negativa sin respaldo (10/12/2026; pieza común `Flujos/src/core/texto/negativa-sin-respaldo.js`)

- **Incluida desde su fuente, nunca copiada:** el paquete `negativa` de `construir.mjs` (marca `+negativa`) la pega byte a byte en «Armar mensajes» y en «Replanificar mensajes».
- **Propio del chat (5 líneas en `src/nodos/armar-mensajes.js`, tope `codigo-propio.json` sin subir):** si el modelo (`origen` `modelo`) niega algo que ningún dato respalda, la ruta pasa a `equipo` (aviso y botón al equipo), sin marcar `pidioEquipo`. El `origen` `respaldo` no se evalúa.
- **Dato opcional** `datos.negativaSinRespaldo` en `admin/scripts/datos/chat-novuchat/novuchat.json` (`{ temas, respaldos }`, listas de expresiones; `construir.mjs` las valida). Los ensayos heredan `datos` de `novuchat.json`.
- **Mensajes por conversación: 0 al cliente; un aviso a recepción (plantilla) por cada derivación.** Pruebas: bloque «negativa sin respaldo en el chat de NovuChat» de `admin/pruebas/chat-novuchat-flujo.test.ts` y la validación en `chat-novuchat-lib.test.ts`.
