# Módulo Venta digital

> Manifiesto en prosa. El manifiesto ejecutable vive en `admin/functions/src/registro.ts` (`venta-digital`).
> Sin secretos ni identificadores.

**Qué es.** La venta **sin agente**: el código decide el turno (catálogo, pedido, entrega, cobro con el QR del
comercio, cotejo del comprobante, avisos, derivación) y el modelo solo conversa. Reúne el armador y el motor
que comparten los comercios de venta digital. Decisión de la dueña del core del 29/11/2026: va en un módulo y
no en core, porque necesita piezas de otros módulos y core no puede importarlas.

## Manifiesto

| Campo | Valor hoy |
|---|---|
| **Qué contiene hoy** | Desde la Etapa 1a (29/11/2026), las librerías de la base común de venta digital (`cobro`, `avisos`, `conversacion`, `carrito`, `catalogo-externo`, `diferencias`, `gmail`) y los nodos `_comun` y `resumen-del-turno`, mudados sin cambiar un byte desde `Flujos/experimental/venta-digital/`. Desde la Etapa 1 (29/11/2026), el armador común `construir-venta.mjs` (`crearArmadorDeVenta(manifiesto)`): arma, verifica y guarda las dos variantes del flujo de un comercio desde su manifiesto; hoy lo usa Walisuma |
| **Depende de** | Productos, Cobros, Pedidos, Catálogo web, miniCRM |
| **Límite por plan** | — |
| **Configuración** | ninguna propia (los datos del comercio viven en su tenant) |
| **Colecciones** | ninguna |
| **Pestañas** | ninguna |
| **Functions** | ninguna: es un módulo solo de flujos |
| **Nodos (lo que queda en n8n)** | `Flujos/src/modulos/venta-digital/` (prefijo `vd`) |
| **Ganchos** | ninguno |
| **Mensajes por conversación** | 0 agregados por el módulo |
| **Se enciende por tenant** | No se enciende para ningún tenant con este alta |

## Metas cerradas de la migración, por PR

### 1a-0: alta del módulo en el registro (29/11/2026)

Lo que no está en esta lista no bloquea ese PR.

1. `venta-digital` está al final de `IDS_MODULOS` y tiene un manifiesto con `dependeDe: productos, cobros, pedidos, catalogo-web, crm` y todo lo demás vacío (sin documentos, colecciones, pestañas, límites, Functions ni ganchos).
2. `registro.test.ts`, `fronteras.test.ts`, `consola-registro.test.ts` y `modulos-del-turno.test.ts` en verde.
3. `functions:build` y `web:build` compilan.
4. El id no se enciende para ningún tenant: ningún dato, regla, flujo ni script lo activa. `aplicar-modulos-tenant.mjs` pasa a aceptarlo como módulo conocido y nada más.
5. Ningún JSON de `Flujos/` cambia.
6. 0 mensajes por conversación agregados o quitados; 0 cambios de conducta.

### 1a: mudanza pura (29/11/2026)

Lo que no está en esta lista no bloquea ese PR.

1. El diff de huellas (`sha256sum` de todos los JSON de `Flujos/`, antes y después) sale vacío.
2. Los 14 verificadores salen en 0: `construir.mjs --verificar` de agenda-minima, casa-bermejo, novuchat, qtaco-redireccion, rroca-antonio, rroca-emma, rroca-evy, rroca-ruben, venta-minima, walisuma, `experimental/captacion-minima`, `experimental/doctoras`, `experimental/rescate-22h --todos`, y `admin/scripts/ensamblar-flujo.mjs verificar`.
3. `git diff -M --stat`: 10 renombres (7 librerías y 2 nodos sin cambio de contenido; `LEEME.md` con sus rutas ajustadas y la sección «Rutas históricas») y 4 borrados (`carga-de-entrada`, `puerta-del-turno`, `normalizar-entrada`, `config-del-negocio`, copias idénticas a core).
4. El grep de `experimental/venta-digital|venta-digital/src` solo devuelve los comentarios que se pegan en los nodos (cambiarlos cambiaría los JSON) y la narrativa fechada.
5. Pruebas puras completas, más `registro.test.ts` y `consola-registro.test.ts`, en verde.
6. `functions:build` y `web:build` compilan.
7. La red de paridad de Walisuma sale en 0, y los JSON de `Flujos/` están al día con su fuente.
8. 0 mensajes por conversación agregados o quitados; 0 cambios de conducta.

### 1: armador común (29/11/2026)

Lo que no está en esta lista no bloquea ese PR. La Etapa 1 va encima de la 1b (`construir-crm.mjs` ya en `Flujos/src/modulos/crm/`).

1. Nace `Flujos/src/modulos/venta-digital/construir-venta.mjs` con `crearArmadorDeVenta(manifiesto)`, que devuelve `{cargarDatos, reemplazarTextos, leerReceptorDeOrigen, hallazgosDelReceptor, anfitrionPermitido, guardias, guardiaDePublicacion, armar, construir, lineaDeComandos}`. Sube lo que hoy es idéntico en Walisuma y Casa Bermejo; lo distinto entra por manifiesto (dato) u opción (`null` = apagada: `crm`, `rafaga`, `enmascarado`). Ningún nombre de cliente, texto de cliente ni monto en el armador.
2. `Flujos/clientes/walisuma/construir.mjs` solo declara el manifiesto y reexporta los 23 nombres de hoy (los importan `armado.test.ts`, `crm.test.ts` y `carrito-catalogo.test.ts`); sin ninguna `function`. `--verificar` y `--publicable` conservan sus textos y códigos de salida (`--publicable` sale 1 con los mismos textos).
3. El sha256 de todos los JSON de `Flujos/` es idéntico antes y después, en particular `walisuma.json` y `walisuma.prueba.json`; los verificadores de walisuma, casa-bermejo, agenda-minima, novuchat y venta-minima salen en 0.
4. `Flujos/clientes/casa-bermejo/` no cambia ni un byte (su adopción es otra etapa) y los `rroca-*` no se tocan.
5. `armado.test.ts`, `crm.test.ts` y `carrito-catalogo.test.ts` de Walisuma, sin cambios de sus aserciones y en verde; la red de paridad sale en 0 diferencias.
6. `expresiones-n8n.test.ts` reconoce el armador común (un `construir.mjs` que lo importa y lo usa hereda su guardia; aprobado por la dueña del core); `nombres-unicos`, `nucleo-comun`, `codigo-propio` y `venta-digital-base` en verde; `fronteras.test.ts` sin cruces nuevos (con el PR 1184 y la 1b fusionados, en verde).
7. Pruebas nuevas: `admin/pruebas/modulos/venta-digital/construir-venta.test.ts` (manifiesto incompleto lanza; cada opción y cada dato del manifiesto con su prueba negada). Pedido de la dueña del core tras la compuerta del #1179: «sin nombres de cliente ni montos» y la búsqueda de `subscriptions` se extienden a los 4 gemelos de core (`core/sin-agente/turno/{carga-de-entrada,puerta-del-turno}.js` y `core/sin-agente/venta-digital/{config-del-negocio,normalizar-entrada}.js`), cada una con su contraprueba sobre una copia temporal.
7b. `admin/pruebas/core/ensamblador.test.ts` («6. Ningún módulo…»): `/modulos/venta-digital/construir-venta.mjs` entra en las excepciones de extensión, igual que `construir-crm.mjs` en la 1b, con su línea de comentario; sigue revisándose en busca de valores reales.
7c. `admin/pruebas/core/referencias-de-nodos.test.ts`: para Walisuma, la guardia exige que `construir-venta.mjs` importe `core/sin-agente/referencias.mjs` y que `walisuma/construir.mjs` importe el armador, sin copiar la función ni su expresión. Casa Bermejo sigue importándola directo. La contraprueba es negada (pedido de la dueña del core, revisión del #1196, ronda 1).
8. La plantilla del flujo sigue siendo por cliente (12 de 36 nodos difieren y las conexiones también); la plantilla BASE común es la meta de la Etapa 7.
9. 0 mensajes por conversación agregados o quitados; 0 cambios de conducta.

### 2: datos del comercio (30/11/2026)

Lo que no está en esta lista no bloquea ese PR. La Etapa 2 va sobre el armador común (Etapa 1) y reusa la pieza B0 (`Flujos/src/core/datos/datos-del-tenant.mjs`): no hay lector propio.

1. Salen del código de Walisuma a `admin/scripts/datos/walisuma/config-base.json` (formato B0), y se escriben en «Config base» por el lector común: `promptVoz` (la guía de voz y el prompt), `palabrasCatalogo`, `textos` (los textos fijos de usted, el saludo mínimo y el fuera de horario), `derivacionIntros` (las intros por motivo), `motivosAviso`, `frasesProhibidasVoz`, `palabrasNoNombre`, `palabraSinPrecio` y `botonDerivacion` (el rótulo del botón y sus frases de respaldo). Lo que ya vive en `walisuma.json` (horario, tiendas, coordenadas, modos de entrega, umbral) no se duplica: sigue allí.
2. El manifiesto de `Flujos/clientes/walisuma/construir.mjs` declara `datosDelTenant` con esas claves; el armador común acepta la opción (opcional: los demás clientes no la declaran y su armado no cambia).
3. La red de paridad sale en 0 diferencias, sin tocar el sha256 de la copia congelada ni el comparador. La afirmación temporal de la sección 1 de `paridad.test.ts` pasa a «el AHORA difiere de la copia congelada solo en lo que esta etapa declara» (estricta y con contraprueba negada).
4. Ningún bloque de texto fijo del comercio queda como constante en `Flujos/clientes/walisuma/src`: una prueba nueva (`datos.test.ts`) comprueba, negando, que cada valor movido ya no aparece en `src/`. Lo que sigue en código y por qué se declara en el informe del PR (frases que se arman con interpolación de montos, nombres o códigos, y las regexp de lógica de ciudades, que son comportamiento y no dato).
4b. **Decisión de Andres por botón (30/11/2026): «Pasar el resto a la Etapa 3».** Esta etapa saca 75 de las ~137 líneas de datos (el tope baja de 2036 a 1961, y sube a 1973 por las 12 líneas de `wlIntro`, `wlCampo` y la guardia de vacío del punto 7b, que hacen fallar en voz alta un dato faltante). Las frases que se arman con montos, nombres o códigos («Pedido confirmado WAL-…», los pies del QR, «No incluimos en el pedido: …», la política de envío con umbral y las plantillas de aviso y comprobante de `wlTextoDerivacion` y `wlTextoComprobante`) quedan como **punto obligatorio de la meta de la Etapa 3**, que arma las plantillas con marcadores. No se descarta ninguna.
5. El tope de `walisuma` en `docs/arquitectura/codigo-propio.json` baja al valor que mide `codigo-propio.test.ts`.
6. El sha256 de los demás JSON de `Flujos/` no cambia: solo cambian `walisuma.json` y `walisuma.prueba.json`. `Flujos/clientes/casa-bermejo/` no cambia ni un byte; los verificadores de casa-bermejo, agenda-minima, novuchat y venta-minima salen en 0.
7. Pruebas de Walisuma, `venta-digital`, `codigo-propio`, `nucleo-comun`, `nombres-unicos`, `expresiones-n8n`, `frontera`, `ensamblador`, `referencias-de-nodos` y `registro` en verde, y las pruebas puras completas.
7b. Un dato que falte nunca llega al cliente como «undefined»: `wlTextoFijo` (rechaza vacío y solo espacios), `wlIntro` y `wlCampo` lanzan un error si falta el dato o está vacío, y el código del flujo no lee las intros ni el botón por otro camino. `datos.test.ts` extrae de `src/` cada `wlTextoFijo('x')`, `wlIntro('x')`, `wlCampo('c', 's')` y `wlDato('c').x` y exige que existan y no estén vacíos en `config-base.json` (con contraprueba negada), y carga `wl.js` sin «Config base», con una clave vacía o con un texto en blanco y espera el error. La paridad sigue en 0.
8. 0 mensajes por conversación agregados o quitados; 0 cambios de conducta (ningún texto que vea el cliente cambia). No requiere etiqueta (solo cambian flujos, datos y documentación).
