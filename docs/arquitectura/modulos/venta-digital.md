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

1. `venta-digital` está al final de `IDS_MODULOS` y tiene un manifiesto con `dependeDe: productos, cobros, pedidos, catalogo-web, crm` y todo lo demás vacío (sin documentos, colecciones, pestañas, límites, Functions ni ganchos). Desde el 23/12/2026 `dependeDe` suma `campanas` (opción `fichaDelAnuncio` del armador: la ficha vigente del anuncio).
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

### 3: piezas que ya existen y frases con marcadores (01/12/2026)

Lo que no está en esta lista no bloquea ese PR. Son dos PR en serie, 3a y 3b, sobre la Etapa 2.

**Regla de la etapa.** No se edita ningún archivo de `Flujos/src` que incluya otro flujo. Toda opción nueva vive en un complemento nuevo junto a la pieza: el complemento la llama y, con las opciones apagadas, devuelve lo mismo que ella. Walisuma enciende las opciones por dato.

**3a: piezas existentes y deudas**

1. `WL_NIEGA_IA` (wl.js:23-24) se reemplaza por `NIEGA_IA_NORMALIZADO`, de `core/texto/niega-ia-normalizado.js`, que se agrega a `librerias`. `wlSeguro` lo aplica sobre `wlNorm(t)`.
   - `niega-ia.test.ts` y las comprobaciones de migración siguen clasificando a Walisuma como «core».
   - La cabecera del archivo de core la actualiza la dueña del core.
2. `wlUbicacion` (wl.js:170-177) se reemplaza por `_pqrUbicacion`, de `modulos/pedidos/qr-del-pedido.js`.
   - Ese archivo pasa del paquete `pedidos-qr` a `librerias`.
   - La marca de «Armar mensajes» deja `+pedidos-qr` y el paquete sale del manifiesto, porque incluirlo dos veces redeclara constantes.
3. `wlEnlaceCatalogo` (wl-venta.js:25-30) se reemplaza por `cwEnlaceCatalogo`.
   - Diferencia declarada: el común rechaza un anfitrión mal formado. El enlace lo emite el servidor, así que en la práctica no cambia nada.
   - Una prueba comprueba que el enlace de los guiones pasa por las dos funciones.
4. `wlConBotonCatalogo` (wl-venta.js:31-38) se reemplaza por `cwConBotonCatalogoConOpciones(m, enlace, opciones)`, en el complemento nuevo `modulos/catalogo-web/boton-del-catalogo-opciones.js`.
   - `soloTexto` (`false` por omisión): un mensaje que no es de texto queda sin botón y sin tocar.
   - `sinAcortar` (`false` por omisión): un texto de más de 1.000 caracteres sale sin botón y nunca se acorta.
   - Con las dos apagadas, el resultado es igual al de `cwConBotonCatalogo`.
5. `wlPideCatalogo` (wl-venta.js:39-49) se reemplaza por `icPideCatalogoConOpciones(n, opciones)`, en el complemento nuevo `modulos/productos/intencion-de-catalogo-opciones.js`.
   - `estrecha` (`false` por omisión, igual a `icPideListado(n)`).
   - Con `estrecha` encendida aplica la regla actual de Walisuma, sin cambios.
6. Clave nueva `opcionesComunes` en `config-base.json`, declarada en `datosDelTenant`: `{"botonDelCatalogo":{"soloTexto":true,"sinAcortar":true},"intencionDeCatalogo":{"estrecha":true}}`.
   - Se lee con `wlOpciones(pieza)`, que lanza un error si falta.
   - Una opción ausente nunca vuelve en silencio a la conducta común.
7. `wlAvisoConsulta` (wl-venta.js:574) lee el motivo con `wlCampo('motivosAviso', clave)`, con su prueba negada.
8. H4: `publicacion.planillaId` es obligatorio solo si `crm` no es `null`, y queda prohibido si es `null`. `guardiaDePublicacion` revisa la planilla solo con el miniCRM encendido.
9. H5: `armar` lanza un error si encuentra `@@cred:crm` con `crm: null`. H4 y H5 llevan pruebas negadas en `construir-venta.test.ts`, y el sha de `walisuma.json` no cambia por ellas.
10. En `paridad.test.ts` se borran `cambiosFueraDelModuloCrm`, `sinCodigo`, `FUERA_DEL_CODIGO` y la prueba «…y esa afirmación tiene dientes».
    - La excepción del crm sigue cubierta, con su prueba negada, dentro de `diferenciasConLaCopia`.
    - Esa función declara la clave nueva y los mismos 9 nodos.
11. `piezas-de-catalogo.ts` agrega los dos complementos a `ARCHIVOS_DE_PIEZAS`. El motivo de la excepción de Walisuma se actualiza; vence con su tanda (`../excepciones-con-fecha.md`).
12. La paridad da 0 diferencias.
    - Ningún otro JSON de `Flujos/` cambia su sha256, y `Flujos/clientes/casa-bermejo/` no cambia ni un byte.
    - Los verificadores de casa-bermejo, venta-minima, agenda-minima, novuchat y `ensamblar-flujo.mjs verificar` salen en 0.
13. El tope de `walisuma` en `codigo-propio.json` baja a lo que mida la prueba (unas 1942 líneas).
14. El PR lista lo que no se reutilizó (sección 5 del plan).
15. 0 mensajes por conversación agregados o quitados; no requiere etiqueta.
16. Condiciones de la dueña del core («Novuchat rearquitectura»), aprobadas el 01/12/2026. Son obligatorias:
    - (a) Cada complemento INCLUYE la pieza base desde `librerias` y la llama; no la copia ni la reimplementa.
      - Una prueba de equivalencia muestra que, con las opciones apagadas, su salida es igual a la de la pieza en TODOS los casos de la suite de esa pieza.
      - Una contraprueba muestra que, con la opción encendida, la salida cambia.
      - Su cabecera declara que se fusiona con la pieza base cuando sus usuarios se regeneren, con dueño («Novuchat rearquitectura») y fecha (2027-01-31).
    - (b) `qr-del-pedido.js` se incluye en Walisuma una sola vez, sin doble inclusión con el paquete `pedidos-qr`.
      - Una prueba fija el contrato de `_pqrUbicacion`: entrada, salida y casos negados de ubicación inválida.
      - Donde se use, un comentario dice que la función es interna y pasa a pública en la próxima regeneración.
    - (c) En `core/texto/niega-ia-normalizado.js` se actualiza solo la cabecera.
      - La línea `const NIEGA_IA_NORMALIZADO = ...;` NO se toca: `fuenteDeNiegaIa` la compara carácter a carácter.
      - Las pruebas `core/migracion*` siguen en verde.
    - (d) Bermejo, Q'Taco y Demo B no se regeneran ni se republican.

**3b: frases con marcadores (decisión de Andres del 30/11, punto 4b)**

Lo que no está en esta lista no bloquea ese PR. Va sobre la 3a ya fusionada.

1. Pieza nueva de core `core/texto/frase.js`, con `ctFrase(plantilla, valores)`. Entra en `librerias`.
   - Reemplaza los `{CLAVE}` en una sola pasada y pone cada valor literal.
   - Lanza un error si falta un valor, si sobra uno, si un valor no es texto ni número, o si la plantilla no es texto.
2. Clave nueva `frases` en `config-base.json`, con las plantillas. El texto es exactamente el que hoy arma el código (se saca del código de `src/`, no de la lista del plan).
3. El código las lee con `wlFrase(clave, valores)`. `datos.test.ts` comprueba, cada cosa con su contraprueba negada:
   - que cada trozo literal estaba en el código congelado y ya no está en `src/`;
   - que cada `wlFrase('x'` existe y se usa;
   - que cada plantilla lleva sus marcadores.
4. El permiso de «Pedido confirmado» se arma desde `frases.pedidoConfirmado`.
   - Debe tener exactamente un `{CODIGO}`, que se traduce a `(?: WAL-\d{6}-\d{3})?`.
   - Con el dato de hoy da la misma expresión que `WL_FRASE_CONFIRMADO`.
   - El prefijo vuelve a pasar por `CB_PROHIBIDAS`: un dato como «Pago acreditado{CODIGO}.» cae al saludo mínimo, con su prueba negada. Prohibición dura: en cobro real nunca «pago acreditado», «pago verificado» ni «recibimos tu pago».
5. El recorte de «carrito_listo» (armar-mensajes:161) ubica la entrega por el prefijo de `entregaDelPedido`.
6. Se borra `wlEntregaAviso` (wl-venta.js:273-280), que es código muerto.
7. `paridad.ts` suma tres guiones, todos con 0 diferencias. El comparador y la copia congelada no se tocan.
   - `textos-del-pedido`;
   - `qr-y-pedido`;
   - `carrito-listo-largo`.
8. Lo que sigue en código se declara con su etapa:
   - el marco del prompt: Etapa 6;
   - los textos al comercio en la voz de NovuChat, el vocabulario del miniCRM y `'consulta'`: Etapa 5;
   - `WAL-` y `wlEnmascarar`: Etapa 4;
   - las ciudades y coordenadas: Etapa 5;
   - los separadores de puro signo, como `'\n\n'`, `' · '` y `'• '`.
9. Valen igual los puntos 12 a 15 de 3a. El agente `seguridad` da su conformidad sobre el permiso del cobro.
10. 0 mensajes por conversación, y ningún texto que ve el cliente cambia.
11. (Seguimiento de la revisión del #1207.) La prueba de motivos de aviso cubre también las llamadas con motivo variable (p. ej. `wlDerivar(c, variable)` en `wl-venta.js`, cerca de la línea 867): o se resuelve el conjunto de valores posibles y se exige cada uno en `motivosAviso`, o se declara y prueba que ese camino solo recibe motivos de la lista; con contraprueba negada.
12. (Nota de la compuerta de 3a.) `wlOpciones` rechaza claves de opciones que no estén en `WL_OPCIONES_DE`, con prueba negada.
13. Condiciones de la dueña del core para `ctFrase` (consulta P0, obligatorias):
    - marcadores `{[A-Z][A-Z0-9_]*}`; reemplazo con callback que no interprete `$`; una sola pasada (un valor que contiene `{X}` no se vuelve a reemplazar);
    - lanza si falta un valor, si sobra, si un valor no es texto ni número, si la plantilla no es texto;
    - negados para falta, sobra, no texto, `$` en el valor, anidado y llaves sueltas;
    - `CB_PROHIBIDAS` y `NIEGA_IA` se aplican en el llamador, no dentro de `ctFrase`;
    - `frase.js` va en `Flujos/src/core/texto/` sin ningún nombre de cliente, texto de cliente ni monto, con su `frase.test.ts` en `admin/pruebas/core/`.

### 4: texto y seguridad (02/12/2026)

Lo que no está en esta lista no bloquea ese PR. Etapa 4 de la migración de Walisuma, en paralelo con las etapas 5 y 6 (plan `WALISUMA_plan-etapas-4-5-6-en-paralelo_2026-12-02.md`); sale sobre `main` `47bde7e0`. Piezas 2, 3, 4 y 10 del plan madre.

**Regla de la etapa.** Igual que en la 3: no se edita ningún archivo de `Flujos/src` que incluya otro flujo (`filtro-redaccion.js` es común con Casa Bermejo: su sha256 queda fijada por prueba). Toda opción nueva vive en un complemento o en una pieza nueva, apagada por omisión.

1. Piezas nuevas de core, todas sin un nombre ni un texto de cliente, con su prueba en `admin/pruebas/core/`:
   - `texto/niega-ia-implicita.js` (`ctNiegaIaImplicitaExpresion(marca)`, `ctNiegaConNombre(texto, palabrasNoNombre)`, `ctPideIdentidad(texto, norm)`): la negación implícita de ser una IA y la pregunta por la identidad. La marca y las palabras que no son un nombre son datos del tenant (`marcaParaNegacion`, `palabrasNoNombre`).
   - `texto/seguro.js` (`ctSeguro`, `ctSinRiesgo`): el texto que el flujo escribe por su cuenta pasa por la red de negación de IA y la de pagos, con la excepción acotada («Pedido confirmado») como lista cerrada que decide quien llama.
   - `texto/enmascarar.js` (`ctEnmascarar(texto, conservarCelular, prefijoDeCodigo)`): el enmascarado de NIT y CI. Una sola flecha, sin llamadas a otras funciones: la llama el flujo antes del modelo y el armador la inyecta en el cuerpo de «Reportar mensaje (entrante)». El prefijo del código de pedido es un tercer argumento validado (2 a 6 letras); sin él no se aparta ningún código.
   - `texto/filtro-redaccion-opciones.js` (`cmRedaccionConOpciones`): complemento de `filtro-redaccion.js`, que LLAMA y no copia. Opciones, todas apagadas por omisión: `montosPermitidos`, `maxExclamaciones`, `sinCostoDeEnvio`, `promesasEnUsted`, `maxEmojis`, `prohibidosNormalizados` y `prepararRevision`; más `cmDecodificarEntidades`.
   - `conversacion/derivacion-texto.js` (`cvTextoDerivacion`): el texto de pasar con recepción según haya salido o no el aviso, con las intros y las frases como datos del tenant. La guarda de 30 minutos queda en el flujo (Etapa 5).
2. Cada opción tiene su prueba negada. Con todo apagado, `cmRedaccionConOpciones` devuelve lo mismo que la pieza base en las 271 entradas del banco compartido de frases (`admin/pruebas/fixtures/redaccion-pago-banco.json`).
3. **Hallazgo del 01/12/2026: defecto que YA EXISTÍA, NO se corrige en esta etapa (decisión de Andres por botón, «Recortar: QR aparte»).** Con el QR ya enviado, pedir envío devuelve dos veces el texto de respaldo porque el filtro de datos de pago (`datos_de_pago`) rechaza la palabra «QR» que el modelo nombra. Tres rondas de revisión de seguridad mostraron que una perilla para permitir «QR» tenía huecos (la forma permitida se encadenaba con «pasó», «a nombre de», un banco…), así que la opción `nombrarElQr` se QUITÓ por completo: no existe ni apagada. Queda el guion `qr-abierto-pide-envio` en la red de paridad con la conducta de hoy y, para un PR aparte con otro método (el modelo nunca nombra el QR y, con el QR abierto, el código antepone una frase fija), las frases adversariales como pruebas negadas.
4. Walisuma: `opcionesComunes.filtroDeRedaccion` (cinco opciones booleanas, todas obligatorias: una ausente, o que no sea verdadera o falsa, lanza un error) y `marcaParaNegacion` en `config-base.json`. Las funciones `wl*` de esta etapa quedan como envoltorios delgados que leen sus datos y llaman a la pieza común; `wlRedaccion` conserva su firma.
5. El armador común del módulo acepta la flecha del enmascarado con el tercer argumento (`construir-venta.mjs`): ningún otro JSON cambia.
6. La red de paridad suma el guion `qr-abierto-pide-envio`, que fija la conducta de hoy (el respaldo dos veces); `DIFERENCIAS_DECLARADAS` queda VACÍA: paridad en 0. `diferenciasConLaCopia` declara el nuevo dato y la única diferencia admitida en el cuerpo de «Reportar mensaje (entrante)» (la flecha), con su prueba negada.
7. Pruebas nuevas: `texto-niega-ia-implicita`, `texto-enmascarar`, `texto-seguro` (con `cvTextoDerivacion`) y `texto-filtro-redaccion-opciones` en `admin/pruebas/core/`, y `etapa-4.test.ts` en `admin/pruebas/tenants/walisuma/` (el NIT etiquetado no llega al reporte, con la prueba negando; las frases del comercio frente a `CB_PROHIBIDAS` y `NIEGA_IA_NORMALIZADO`, incluida «Pago acredi{TOTAL}tado.»; un valor que falta lanza en lugar de decir «undefined»; la plantilla mal formada de «Pedido confirmado» dentro de `wlSeguro`).
8. El tope de `walisuma` en `codigo-propio.json` baja a las líneas medidas (de 1950 a 1849).
9. Los JSON de los demás clientes quedan idénticos (`--verificar` de todos y `ensamblar-flujo.mjs verificar`). La dueña del core avisa a Casa Bermejo del complemento: lo hace la sesión integradora, no este PR.
10. 0 mensajes por conversación agregados o quitados; no requiere etiqueta. Condición de la 3 (a): este complemento se fusiona con la pieza base cuando los demás flujos que la incluyen se regeneren. Dueño: «Novuchat rearquitectura». Fecha límite: 2027-01-31.
11. Reportado, no tocado (de otra etapa): el texto de respaldo que elige `wlResolverModelo` (Etapa 6) es el genérico del catálogo aunque haya un QR abierto; y la ampliación de `CM_PREGUNTA_DE_BOT` del plan madre queda como `ctPideIdentidad`, porque esa constante es parte de `filtro-redaccion.js`.

### 5: pedido y cobro (02/12/2026)

Lo que no está en esta lista no bloquea ese PR. Va sobre la Etapa 3 (fusionada), en paralelo con las Etapas 4 y 6 (reparto en `~/CLAUDE_DESCARGAS/WALISUMA_plan-etapas-4-5-6-en-paralelo_2026-12-02.md`); el orden de integración es 4, 5, 6.

**Regla de la etapa.** Las piezas nuevas viven en los módulos `pedidos`, `cobros` y `crm`, con opciones apagadas por omisión y leídas del dato del tenant. Ninguna edita un archivo de `Flujos/src` que incluya otro flujo: las opciones de una pieza existente van en un complemento nuevo junto a ella. Cada pieza recibe lo del comercio (frases, textos, ciudades, prefijos, palabras de pieza) por parámetro; el código común no lleva ningún nombre ni texto de un cliente.

1. **Pedidos** (`Flujos/src/modulos/pedidos/`): `entrega.js` (`pe*`: modos, teléfono, mezcla de la entrega, lo que falta), `envio.js` (`pv*`: umbral de envío gratis, costo, política, horario), `tiendas.js` (`td*`: dirección, mapa y ciudad de cada tienda; las ciudades, las coordenadas y el radio son el dato `tiendas`), `intencion-de-pedido.js` (`ip*`), `factura.js` (`pf*`: NIT y razón social tras el pago; el prefijo del código y las palabras de pieza son dato), `pedido-de-venta.js` (`ped*`: cerrar el pedido, el catálogo web, «Confirmar pedido» y el pin), `aviso-del-pedido.js` (`pap*`: los textos del aviso a la encargada) y `comprobante-diferencias.js` (`cdDiferenciaConOpciones`, opción `usted`; unida a su pieza base el 07/12/2026).
2. **Cobros** (`Flujos/src/modulos/cobros/`; la carpeta `cobros/venta/` es transitoria de FL2 y no admite archivos nuevos): `panel-de-cobro-y-comprobante.js` (`pnl*`: el cobro real del panel y la decisión y el texto del comprobante) y el nodo común `interpretar-lectura-de-venta.js` (se pide con `@@vd:interpretar-lectura`).
3. **miniCRM** (`Flujos/src/modulos/crm/prospecto-de-venta.js`): `crmProspectoDeVenta`, el prospecto de la venta sin agente (vocabulario cerrado).
4. **Datos nuevos de Walisuma** (`config-base.json`, declarados en `datosDelTenant`): `tiendas`, `codigosDelPedido` (prefijo del código y de la referencia interna), `piezasDelPedidoNuevo`, `unidadesCorporativas`, y las opciones `pedidoDelCarrito.modoDeEnvioPorCiudad` y `comprobanteDiferencias.usted` dentro de `opcionesComunes`.
5. **P1 (Andres, 02/12/2026):** el comprobante que no coincide sigue IGUAL que hoy: se pide otro y, al tercer intento, el servidor lo pasa a revisión y se pasa con la encargada. Solo el texto es dato (opción `usted`).
6. **P2 (Andres, 02/12/2026), cambio de conducta DECLARADO:** el carrito del catálogo web adopta la regla común de `pedido-del-carrito.js`: (a) el nombre de lo que no entró sale del catálogo («una pieza» si el id no existe), (b) topes de 50 renglones y 99 unidades por pieza (antes 30 y 50), (c) con un precio o un total distinto del vivo, «listo para confirmar» con el total real y el botón, en vez del QR. El detalle de cada línea de la carga NO se adopta (esta pieza lo ignoraba) y la elección del modo de envío por ciudad se conserva como opción. La diferencia visible en los guiones es solo (a) y está declarada en `DIFERENCIAS_DECLARADAS`; (b) y (c) se prueban en `etapa-5.test.ts` y en `pedido-de-venta.test.ts`, cada una con su contraprueba negada.
7. La paridad da 0 diferencias salvo la declarada; `entrega`, `cobro`, `fase1`, `revision`, `recuento` y `crm` de Walisuma en verde; los montos del QR son idénticos en todos los guiones.
8. Los JSON de los demás clientes no cambian un byte (`construir.mjs --verificar` de casa-bermejo, venta-minima, agenda-minima, novuchat y los `rroca-*`; `ensamblar-flujo.mjs verificar`). `Flujos/clientes/casa-bermejo/` no cambia.
9. El tope de `walisuma` en `codigo-propio.json` baja de 1.950 a 1.293 líneas (lo que mide la barrera).
10. **Pendiente declarado (no se hizo en esta etapa):** el renombre de `apPlantillaAviso` (módulo `pedidos`) y de las 19 funciones `av*` de `venta-digital/avisos.js` que pedía el plan madre (§4.2, puntos 5 y 9) exige regenerar `casa-bermejo.json` y tocar su `armar-avisos.js`, que ambos incluyen. Casa Bermejo no se toca: queda para la sesión que lo autorice. Las excepciones de `nombres-unicos.test.ts` siguen vigentes (renovadas el 28/12/2026; vencen con su tanda: `../excepciones-con-fecha.md`).
11. **Pendiente declarado para la Etapa 6 (ficha):** `wlCarritoDeFicha` (en `wl.js`, ficha) guarda a lo más 30 renglones y 50 unidades por renglón; los topes nuevos del carrito del catálogo web (50 y 99) deben alinearse allí, o un pedido de más de 50 unidades de una pieza cambia de cantidad al volver a leerse la ficha.
12. 0 mensajes por conversación agregados o quitados; no requiere etiqueta (solo cambian flujos, datos, pruebas y documentación).

### 6: motor, librería (02/12/2026)

Lo que no está en esta lista no bloquea ese PR. Se fusiona después de las Etapas 4 y 5.

1. Sube a core `Flujos/src/core/sin-agente/ficha-venta.js` (prefijo `fv`) solo lo genérico, sin llamar a ningún módulo: normalizar y sanear texto, el texto agrupado de una ráfaga, barrer el mapa de fichas, recordar ids, la fecha de La Paz, el esquema de respuesta del modelo y `fvCrearTenant`.
2. Sube a este módulo `ficha.js` (los datos del comercio `vdDato`…`vdFrase`, la ficha por teléfono, el `CN_TENANT` desde el dato `ficha`) y `motor.js` (contexto del turno, prompt, cuerpo de la llamada al modelo, memoria, derivar y el resolver del turno).
3. Lo que era del tenant pasa a datos de su `config-base.json`: el dato `ficha` (la clave de su ficha y si lee el pin de ubicación), y el prefijo del código de pedido y las ciudades con tienda se leen de los datos que ya existían (`codigosDelPedido.prefijo`, `tiendas.ciudades`). Sin el dato, el flujo falla en voz alta.
4. Las funciones de las Etapas 4 y 5 y los nodos se siguen llamando por su nombre de siempre (`wl*`): el tenant deja una línea de nombre de transición por cada función movida, que la Etapa 7 borra.
5. La paridad da 0 diferencias; el cuerpo de la llamada al modelo es idéntico byte a byte en todos los guiones; `--verificar` de los demás flujos no cambia.
6. 0 mensajes por conversación agregados o quitados. **Un solo cambio de conducta, DECLARADO: cierra el pendiente 11 de la Etapa 5 (P2, decidido por Andres por botón el 02/12/2026).** El carrito de la ficha (`vdCarritoDeFicha`) y las líneas que propone el modelo (`vdPromptTurno` y `vdResolverModelo`, vía `vcLineas`) usan los topes del pedido `PED_TOPES` (50 renglones y 99 unidades por pieza; antes 30 y 50), los mismos que el carrito del catálogo web. Sin esto, un pedido de más de 50 unidades de una pieza cambiaba de cantidad (y de monto del QR) según entrara por el catálogo o por la conversación. Lo prueba `tenants/walisuma/carrito-flujo.test.ts` («más de 50 líneas distintas y más de 99 unidades por producto se recortan»): 60 piezas y 999 unidades quedan en ≤ 50 y 99. Ningún guion de la red de paridad pide más de 30 renglones ni más de 50 unidades, por eso la paridad sigue en 0. No requiere etiqueta.

### QR con el cobro abierto (03/12/2026)

Cierra el hallazgo del 01/12/2026 (Etapa 4, punto 3), decidido por Andres por botón el 02/12/2026 («Recortar: QR aparte»). Lo que no está en esta lista no bloquea ese PR. Va sobre `main` con las Etapas 4, 5 y 6.

**Causa exacta.** Con el cobro real abierto, el modelo nombraba el QR en su respuesta («su QR sigue abierto…»). `wlRedaccion` llama a `cmRedaccionConOpciones`, cuya regla `datos_de_pago` (`sinDatosDePago`) rechaza la palabra «QR»: el texto del modelo cae y sale `textos.modeloSinRedaccion` («Cuéntenos un poco más…»), que no pide ningún dato. Por eso el cliente que daba su nombre y teléfono recibía el respaldo, y el pedido de datos se repetía. Lo de «Prueba NovuChat» es el MISMO defecto, no otro: con un texto del modelo sin la palabra «QR», el nombre «Prueba NovuChat» se toma bien (dos palabras, pasa `faltaEntrega`); `palabrasNoNombre` no interviene (es la lista de la red de negación de IA, `ctNiegaConNombre`, y no valida el nombre del cliente).

**Meta cerrada.**
1. Con el cobro real abierto, el modelo NUNCA nombra el QR: el prompt suma una instrucción del comercio (`textos.promptCobroAbierto`), solo mientras el cobro está abierto (`vdQrAbierto`).
2. Con el cobro abierto, si la entrega cambió en el turno o el texto del modelo cayó en el filtro, el CÓDIGO antepone la frase fija del comercio (`textos.cobroSigueAbierto`) en el MISMO mensaje. La memoria de la charla guarda el texto SIN la frase (`textoMemoria`), para que el modelo no la imite.
3. El filtro común NO se afloja para «QR»: `filtro-redaccion.js` y `filtro-redaccion-opciones.js` no cambian. Las frases adversariales (`texto-filtro-redaccion-opciones.test.ts`, `etapa-4.test.ts`) siguen rechazadas, y `qr-cobro-abierto.test.ts` las prueba de punta a punta, negadas.
4. La frase y la instrucción son DATO de Walisuma (`config-base.json`, `textos`); el código común (`motor.js`) no lleva ningún texto ni nombre de cliente. Sin el dato, el flujo falla en voz alta.
5. Los JSON de los demás clientes no cambian un byte (`construir.mjs --verificar` de todos y `ensamblar-flujo.mjs verificar`).

**Cambio de conducta DECLARADO** (`DIFERENCIAS_DECLARADAS`, guion `qr-abierto-pide-envio`, ahora con cinco turnos: envío, nombre y teléfono, y el modelo que desobedece): con el cobro abierto (a) el prompt trae una instrucción más (también en los turnos con cobro abierto de otros cinco guiones: solo el campo del prompt) y (b) la respuesta empieza con «Su QR sigue abierto por el mismo monto de las piezas.» cuando la entrega cambió. El guion pasa de «respaldo dos veces» a «frase fija más la petición de datos», y con nombre y teléfono se toman los datos sin el respaldo.

**Límite conocido (reportado, no tocado).** Si el modelo desobedece y nombra el QR, el filtro lo rechaza y sale la frase más el respaldo genérico, que sigue sin pedir la dato que falta (el texto de respaldo que elige `wlResolverModelo` es el genérico del catálogo; ya anotado en la Etapa 4, punto 11).

**0 mensajes por conversación agregados o quitados:** la frase va en el mismo mensaje (lo prueba `qr-cobro-abierto.test.ts` y el comparador de paridad). El tope de `walisuma` en `codigo-propio.json` queda en 841 (las líneas medidas no cambian). **No requiere etiqueta** (solo cambian flujos, datos, pruebas y documentación).

### 7a: librería y fin de los nombres de transición (03/12/2026)

Primera de tres partes de la Etapa 7 (7a librería, 7b nodos al módulo y cierre, 7c plantilla base común). Lo que no está en esta lista no bloquea este PR: los nodos NO se mudan, el dato `identidad` NO entra y la plantilla NO se mueve.

**Meta cerrada.**
1. Se borran `wl.js` y `wl-venta.js` del tenant. Nacen `texto-de-venta.js` (el texto seguro, la derivación, el enmascarado y la revisión de la redacción del modelo) y `piezas-de-venta.js` (las fábricas `VD_TIENDAS`, `VD_ENTREGA`, `VD_ENVIO`, `VD_PEDIDO`, `VD_FACTURA` y `VD_COMPROBANTE`, y lo que enciende cada pieza común con los datos del comercio), con los cuerpos de las funciones idénticos a los originales.
2. Se borran los 22 nombres de transición y los 45 alias: quien los llamaba (`motor.js`, `ficha.js` y los tres nodos) llama directo a la pieza común (`pe*`, `pnl*`, `ped*`, `pv*`, `ip*`, `pf*`, `td*`, `crm*`, `ct*`, `cm*`) o a un método de `VD_*`.
3. Ningún `\bwl[A-Z]`, `WL_` ni `@@wl-` en el código ni en los JSON de `Flujos/` (`etapa-7.test.ts`, con su negada). La marca del enmascarado pasa a `@@vd-enmascarar@@` y el manifiesto apunta a `vdResolver`.
4. Lo que era del tenant pasa a dato: el modelo se lee de `base.modelo` («Decidir turno» lanza `Falta «modelo» en «Config base»` si falta); el prefijo del código de pedido (enmascarado y frase «Pedido confirmado») sale de `codigosDelPedido.prefijo`; y el dato nuevo `redaccion` (700 caracteres, 4 oraciones y la palabra «billetera») va al final de `datosDelTenant`, se valida y falla en voz alta (`vdRedaccionDelComercio`). La detección de riesgo es la de core (`ctSinRiesgo`).
5. La paridad da 0 diferencias nuevas: `DIFERENCIAS_DECLARADAS` no cambia (solo `redaccion` se suma a `CLAVES_DE_LA_ETAPA`) y el cuerpo de la llamada al modelo es idéntico byte a byte.
6. Solo cambian `walisuma.json` (75 nodos) y `walisuma.prueba.json` (69). Casa Bermejo y `Flujos/src/core` no cambian (`git diff` vacío); los demás `construir.mjs --verificar` y `ensamblar-flujo.mjs verificar` siguen limpios.
7. El tope de `walisuma` en `codigo-propio.json` baja de 841 a 589 líneas (quedan solo los tres nodos); conserva su `declaracion` hasta la 7b.

**Pendientes reportados, no tocados.** Enmascarar «billetera» sería de `filtro-redaccion-opciones.js` (core): se reporta a su dueña. Casa Bermejo tiene sus equivalentes en `bm-venta.js` y no migra aquí. Sigue pendiente el renombre de `apPlantillaAviso`. El `'wal'` literal de la plantilla queda hasta la 7c.

**0 cambios de conducta y 0 mensajes por conversación agregados o quitados.** Pasa por el agente `seguridad`, porque mueve el enmascarado de NIT/CI y la identidad. **No requiere etiqueta** (solo cambian flujos, datos, pruebas y documentación).

### 7b: nodos al módulo y cierre (05/12/2026)

Segunda de tres partes de la Etapa 7. Mudanza pura: lo que no está en esta lista no bloquea este PR (la plantilla base común es la 7c).

**Meta cerrada.**
1. `armar-avisos.js`, `armar-mensajes.js` y `decidir-turno.js` pasan (`git mv`) de `Flujos/clientes/walisuma/src/nodos/` a `Flujos/src/modulos/venta-digital/nodos/`. La lógica no cambia; solo los comentarios que nombraban al cliente o a otro comercio pasan a neutro.
2. `Flujos/clientes/walisuma/src` deja de existir. En `docs/arquitectura/codigo-propio.json`, `walisuma` queda con `lineasMax: 0`, sin `declaracion` ni `autorizadoPor`, y sale de `EXCEPCIONES_DE_HECHO` (la lista cerrada pasa de diez a nueve).
3. La marca `@@vd+<paquetes>:<nodo>` (antes `@@todo+<paquetes>:nodos/<nodo>.js`) la resuelve `construir-venta.mjs`: librerías, comunes, los paquetes pedidos y el nodo de `venta-digital/nodos/`, con el mismo orden y los mismos bytes. Un paquete sin declarar o un nodo que el módulo no trae lanza nombrando el nodo del flujo.
4. Dato obligatorio `identidad: { saludoConIA: false }` en `config-base.json` (decisión D2 de Andres, 03/12/2026): el saludo de este módulo no dice «con IA». Con `true`, sin el dato o sin declararlo en `datosDelTenant`, el armado falla en voz alta (`verificarIdentidad`). El dato viaja a «Config base» como una asignación más, que ningún nodo lee.
5. El armador valida `base.modelo` (falta o identificador inválido: falla en voz alta), además de la forma propia de cada comercio.
6. Pruebas: `etapa-7.test.ts` (que `src` no existe, la guardia de `identidad` con su negada y el campo `noEs` de las escenas de campaña, que hoy tenía solo cobertura por comportamiento) y `construir-venta.test.ts` (la marca del nodo). Se ajustan las suites que leían rutas de `walisuma/src`.
7. La paridad da 0 diferencias nuevas y `DIFERENCIAS_DECLARADAS` no cambia (`identidad` se suma a `CLAVES_DE_LA_ETAPA`). Solo cambian `walisuma.json` (75 nodos) y `walisuma.prueba.json` (69): la asignación `identidad` y comentarios de código; sin cambios de conducta. Casa Bermejo y `Flujos/src/core` no cambian.

**0 cambios de conducta y 0 mensajes por conversación agregados o quitados.** No requiere etiqueta (solo cambian flujos, datos, pruebas y documentación). Los JSON no se publican con este PR: ver el atraso declarado en `docs/versiones-por-cliente.md`.

### Reclamo de Silvana: envío, producto fuera de catálogo y pedidos de catálogo (04/12/2026)

Dos fallas reales que la batería con teléfono encontró sobre `ab49fa7f`; Silvana las reclamó y Andres ordenó arreglarlas. Lo que no está en esta lista no bloquea ese PR.

**Meta cerrada.**
1. **Política de envío solo si preguntan.** `pvPreguntaEnvio` (`Flujos/src/modulos/pedidos/envio.js`) deja de disparar con cualquier mención de «envío». Dispara cuando hay una palabra de costo o gratuidad junto a una de envío («¿cuánto cuesta el envío?», «¿cobran envío?», «¿el delivery es gratis?», «¿cuánto sale mandarlo?»), cuando preguntan si el comercio lo ofrece («¿hacen envíos a Cochabamba?») o si llega a un lugar («¿envían al interior?»). **Alcance recortado (Andres, «Recortar el envío», ronda 3):** las preguntas de condiciones del envío sin palabra de costo («¿cómo es el envío?», «¿por dónde envían?») NO muestran la política. Una declaración («Envío en La Paz», «quiero envío», «sí, con envío») no dispara. Elegir el modo de entrega («envío en La Paz», «quiero envío», «sí, con envío», «mejor envíenmelo a Santa Cruz») ya no agrega la política. El resumen del pedido nunca la repite: solo la agrega `vdResolverModelo` cuando `pvPreguntaEnvio` da verdadero (lo prueba `reclamo-silvana.test.ts`). Casa Bermejo no incluye `envio.js` y no cambia.
2. **Producto fuera de catálogo pasa con recepción, por código: el modelo EXTRAE y el código VERIFICA (compuerta, ronda 2).** El modelo devuelve un campo nuevo, `productoBuscado` (instrucción en el dato `promptVoz`; campo obligatorio del esquema de respuesta que arma `motor.js`, sin tocar el del core): el tipo de producto que el cliente pregunta si existe o que busca, o `""` si no pregunta por un producto concreto (envío, pago, factura, promociones, servicios, cosas genéricas). `vdFueraDeCatalogo(n, productoBuscado, vendibles)` (`motor.js`, sin textos de cliente, sin lista negra de palabras) exige TODO a la vez: el texto del cliente trae un verbo de existencia o búsqueda (tienen, tendrán, venden, hay, habrá, manejan, ofrecen, busco, estoy buscando); no es una pregunta de envío, pago ni factura (cortan antes `pvPreguntaEnvio`, `ipPreguntaPago` y `pfPideFactura`); y `productoBuscado`, saneado (solo letras, 1 a 3 palabras, hasta 40 caracteres, sin parecer una instrucción ni un pago; si no, se descarta), no coincide con ninguna palabra de los nombres, áreas y descripciones de los vendibles vivos (misma normalización `fvNorm` y tolerancia de `productos/palabra-tolerante.js`, incluida en el armado de Walisuma). Un `productoBuscado` vacío NUNCA pasa. El resolver agrega la frase fija del comercio (`frases.fueraDeCatalogo`), marca `recepcion` y arma el aviso con el motivo `fuera_de_catalogo` (`motivosAviso`); «Armar mensajes» saca el MISMO mensaje con el botón de recepción (`conRecepcion`), con la guarda de 30 minutos de las consultas. En el resumen del turno el plan figura como `derivar`. La memoria de la charla guarda el texto del modelo SIN la frase. «Decidir turno» ya no interviene. Cambio en la llamada al modelo declarado en la paridad (`DIFERENCIAS_DECLARADAS`: prompt y esquema suman `productoBuscado`). 0 llamadas de modelo agregadas.
3. **Pedidos de catálogo.** `icPideCatalogoConOpciones` (modo `estrecha`) entiende ahora «la lista de precios», «qué productos tienen» (solo la pregunta corta entera) y, para la lista de precios, las formas de usted de pedir/mandar/pasar/mostrar («mándeme»); «mándeme fotos de la estola» nombra una pieza y sigue al modelo. Antes de este PR, «mándeme la lista de precios» y «qué productos tienen» iban al modelo.
4. **Las fotos no cambian:** `imagen_piezas` y `derivar` por pieza única conservan su plan (`reclamo-silvana.test.ts`, bloque d, además de `fotos-de-campana.test.ts`).

**Límites conocidos.** Si el modelo no extrae bien `productoBuscado` (lo deja vacío ante un producto real), no pasa con recepción: el lado seguro, como antes. La tolerancia de erratas de `palabra-tolerante.js` (una sustitución en palabras de 7 o más letras) puede tomar una palabra por otra del catálogo («ponchos» ~ «pinchos»). Una palabra del catálogo usada como color o material («café») cuenta como nombrada. Un producto sin precio (tapiz) sigue por `sin_precio`.

**Costo.** 0 mensajes por conversación agregados o quitados (el botón va en el mismo mensaje). Avisos a recepción: +1 por turno fuera de catálogo, por el mecanismo de consultas que ya existe (guarda de 30 minutos por teléfono). 0 nodos nuevos; `lineasMax` de walisuma sigue en 589. **No requiere etiqueta.**
