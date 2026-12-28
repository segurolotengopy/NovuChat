# Conversaciones: la búsqueda, los no leídos y la pantalla nueva (H1 en `main`; H2 en construcción)

Zona **Core** (ingesta, normalización, callable) y **Central** (pantalla y bandera),
con scripts de **Plataforma**. Este documento describe lo que **hay en `main`**,
con `archivo:línea` leído en `origin/main` (`dd3ab137`, 16/10/2026); no repite el
contrato de H2, al que apunta al final. Lo que no se pudo comprobar desde el
repositorio está en la sección «Lo que este documento no afirma».

La unidad es la **conversación**, nunca la «atención» (`CLAUDE.md`, vocabulario).
Costo de todo H1: **0 mensajes por conversación**, ni una lectura ni una
escritura de Firestore más por mensaje en la ingesta (los campos nuevos van en los
`create`/`set` que ya existían).

## 1. Qué es H1 y dónde llegó

H1 es la pantalla real de Conversaciones (lista y hilo al estilo de WhatsApp Web,
con búsqueda por teléfono, nombre y palabra, filtros y no leídos), **sin** Tomar,
Devolver ni campo para escribir: eso es H2. Se construyó en siete piezas y cada
una está en una etiqueta de producción:

| Pieza | PR (merge) | Qué trae | Etiqueta |
|---|---|---|---|
| H1-1 | #467 (`b7530103`) | `core/conversacion/normalizacion.ts` | `v0.15.0` |
| H1-2 | #469 (`ef61926c`) | reglas, los tres índices y las dos exenciones | `v0.15.0` |
| H1-3 | #477 (`51bc95dd`) | pantalla nueva detrás de la bandera `consolaConversaciones` | `v0.15.0` |
| H1-4 | #479 (`1b717f4b`) | `derivados.ts`, `acceso.ts` y `buscarConversaciones.ts` (todavía sin exportar) | `v0.15.0` |
| (aparte) | #485 (`09587bc7`) | el carrito web escribe los derivados (§3) | `v0.15.0` |
| H1-5 | #489 (`9f351f28`) | scripts de la bandera y del relleno | `v0.15.1` |
| H1-6 | #492 (`712bb490`) | la ingesta escribe los derivados y `index.ts` exporta `buscarConversaciones` | `v0.15.2` |

Las etiquetas apuntan a `fcd39fab` (`v0.15.0`, #490), `9f351f28` (`v0.15.1`) y
`712bb490` (`v0.15.2`). La pertenencia de cada PR a su etiqueta se comprobó con
`git merge-base --is-ancestor`. En GitHub Actions, el trabajo `desplegar-produccion`
de las tres corridas terminó en `success` el 12/10/2026 (UTC). **Hasta `v0.15.2` la
callable no existía en producción**: H1-4 la trajo sin exportarla y H1-6 la exportó
(`admin/functions/src/index.ts:97`).

## 2. Los campos derivados

Los escribe el Core para **todos** los comercios, inertes para el flujo del cliente
(decisión P1 de Andres, 09/10/2026: Bellido recibe los campos; no recibe ni el
relleno ni la bandera, §8).

**Documento de la conversación** (`tenants/{t}/conversaciones/wa_<teléfono>`),
calculado por `camposDeConversacionPorMensaje`
(`admin/functions/src/core/conversacion/derivados.ts:73`):

| Campo | Cuándo | Qué es |
|---|---|---|
| `telefonoTrozos` | siempre | todos los finales del teléfono de 4 dígitos o más (`trozosDeTelefono`, `normalizacion.ts:121`) |
| `nombrePalabras` | si el nombre del contacto deja palabras | hasta 6 raíces (`MAX_PALABRAS_CONSULTA`) |
| `ultimoEntranteEn`, `ventanaVenceEn` | **solo un entrante** | el instante y ese instante más 24 h (`VENTANA_HORAS`); los dos nacen del mismo `ahoraMs` |
| `noLeidos`, `sinLeer` | **solo un entrante** | `increment(1)` y `true` |

### `atencion.conversacionDesde` y `conversacionNueva` en la respuesta de la ingesta

Campos **aditivos** del objeto `atencion` de la respuesta 200 de `ingesta`. Los lee el miniCRM
(`Flujos/src/modulos/crm/`) para crear su fila cuando la conversación empieza. `estadoDeAtencion` mira lo
guardado ANTES del mensaje, así que en el que abre la conversación `ventanaVenceEn` sale `null`; estos
dos campos describen la conversación YA aplicado el mensaje (`conversacionDelMensaje`, `core/conteo/atencion.ts`,
sobre la decisión de `contadoresDelMensaje`, sin reglas nuevas).

- `conversacionDesde`: ISO UTC con `Z` y sin fracciones; el ancla de la ventana de 24 h después de contar el
  mensaje. `null` si no abre ni pertenece a una conversación cobrada (cortesía con ventana vencida, contacto
  bloqueado, corte aplicado, saliente que no abre bloque).
- `conversacionNueva`: `true` solo si el mensaje abrió la ventana o un bloque nuevo (respuesta 26, 51…, con el
  desde fijo de la ventana).
- En la apertura, `conversacionDesde` sale de `ahoraMs` y el ancla guardada (`atencionDesde`, `serverTimestamp()`) puede diferir en menos de 1 s: el CRM debe tolerarlo: crea la fila cuando `conversacionNueva` es `true` y reconoce la fila de la conversación comparando el ancla con tolerancia de 5 minutos (nunca por igualdad de instantes); una ráfaga con espera acepta además la fila mínima hasta 2 minutos después de la apertura (ver `docs/arquitectura/modulos/crm.md`).
- `ventanaVenceEn` no cambia, ni el cobro ni los conteos. Pruebas: `pruebas/conversacion-desde.test.ts` (puras),
  y las aserciones de bloqueado y corte en `bloquear-contacto-ingesta.test.ts` y `prepago-ingesta.test.ts` (emulador).

Reglas que hay detrás, cada una con prueba que la niega
(`admin/pruebas/core/conversacion-derivados.test.ts`,
`admin/pruebas/core/ingesta-conversaciones.test.ts`):

- **La ventana la mueve solo un mensaje del cliente** (D8). Lo que el negocio
  escribe no renueva la ventana de 24 h de Meta. Un reloj que no sea finito o se
  salga del rango de un `Timestamp` omite los dos campos de ventana y conserva el
  resto: no tira abajo la ingesta (`derivados.ts:73-89`).
- **Contestar no es leer** (D7). Un saliente nunca toca `noLeidos` ni `sinLeer`.
  La persona del negocio solo puede bajarlos a `0` y a `false` (reglas, §6).
- **La dirección rara cuenta como entrante en la ingesta.** `normalizar` ya
  convierte todo lo que no es exactamente `'saliente'` en `'entrante'`
  (comportamiento de siempre, que mueve la facturación); la protección de
  `derivados.ts` para direcciones raras no actúa por ese camino
  (`ingesta.ts:1079-1084`).

**Documento del mensaje** (`.../mensajes/{id}`), calculado por
`camposDeMensajeIndexado` (`derivados.ts:97`): `tenantId` (siempre, igual al
segmento de la ruta; es lo que acota la búsqueda entre comercios) y `palabras`
(hasta 30, omitido si el texto no deja ninguna). **No guarda el texto otra vez**:
el texto completo sigue siendo el de siempre.

## 3. La ingesta que los escribe

Todo en `admin/functions/src/ingesta.ts`, dentro de la transacción que ya existía:

- Import de las dos funciones: `ingesta.ts:30`.
- `derivadosDeConversacion` (`ingesta.ts:1098-1111`), usada en las dos ramas:
  el `tx.set` del **corte aplicado** (`ingesta.ts:1132-1141`, la persona del
  negocio tiene que ver quién le escribió aunque el asistente no atienda) y el
  `tx.set` **normal** (`ingesta.ts:1219`, `...derivadosDeConversacion()` en
  `ingesta.ts:1267`).
- `escribirMensaje` (`ingesta.ts:1113-1124`): `camposDeMensajeIndexado(mensaje.texto, tenantId)`,
  con `tenantId` de la **ruta autenticada**, nunca del cuerpo. El id del mensaje
  sigue siendo el automático de 20 caracteres, y la búsqueda lo exige.
- **El reloj no retrocede** (`ingesta.ts:1085-1107`). `ahoraMs` se toma antes de la
  transacción y no cambia al reintentarla; si ya hay un `ultimoEntranteEn` más
  nuevo (un choque entre mensajes simultáneos) se conserva el mayor. Solo cuenta
  un `Timestamp` de verdad y un previo que adelante al reloj **más de 5 minutos**
  se ignora como dato malo (`MARGEN_RELOJ_MS`).
- **Un nombre nuevo sin palabras borra el viejo** (`ingesta.ts:1108-1110`): con
  `merge: true`, un contacto que pasa de «María Pérez» a un emoji dejaría las
  palabras de antes y la búsqueda lo hallaría por un nombre que ya no tiene. El
  campo se borra con `FieldValue.delete()`. Va en la ingesta y no en
  `derivados.ts` para no romper la paridad con el relleno.
- **La respuesta a n8n no cambia**: tiene exactamente las mismas claves de siempre
  en entrante, saliente y cortado
  (`pruebas/core/ingesta-conversaciones.test.ts`, «lo que NO cambia»).

- **La línea del último entrante (H2-3b)**: la ingesta escribe `phoneNumberId` en la conversación SOLO con un
  entrante (se mueve junto con `ultimoEntranteEn`: la ventana de Meta es por par número-cliente); un saliente no
  lo toca ni lo borra ni lo crea. Va en el mismo `tx.set` de los derivados y sale de la ruta autenticada, nunca
  del cuerpo (dígitos de 6 a 25). Las reglas lo toleran en `conversacionValida` pero se lo prohíben al token de
  ingesta por SDK cliente. `enviarComoPersona` sale por esa ruta (del mismo comercio y activa); si no
  corresponde, o el valor está malformado, o cambió entre la lectura y la transacción, rechaza sin enviar. Las
  conversaciones anteriores no lo tienen y se ven con la regla de antes (exactamente una ruta activa).
  **Costo**: ingesta, 0 lecturas y 0 escrituras extra; envío, +1 lectura de la conversación.

**Segundo escritor: el carrito web.** `modulos/catalogo-web/catalogoWeb.ts:1217-1237` (#485) escribe en
el mensaje `order` los campos `tenantId` y `palabras`, y en la conversación
`noLeidos`, `sinLeer` y `telefonoTrozos`, pero **no** `ultimoEntranteEn` ni
`ventanaVenceEn`: un carrito web no abre ni renueva la ventana de 24 h de Meta.

**Las reglas de Firestore no ven estos campos.** `conversacionValida()` y
`mensajeValido()` (`admin/firestore.rules:1879` y `:1956`) listan con `hasOnly`
los campos permitidos y no nombran los derivados. No importa hoy porque la ingesta
y el carrito escriben con el SDK Admin, que no pasa por las reglas; sí importaría
si algún día un cliente con reglas tuviera que escribir esos documentos.

## 4. La normalización congelada

`admin/functions/src/core/conversacion/normalizacion.ts` es la **única** regla que
convierte un teléfono en trozos y un texto en palabras, y se usa en cuatro
lugares: la ingesta, la callable, la consola y los scripts de relleno. Por eso
vive en Core, **sin `import`, sin `enum` y sin `namespace`** (los `.mjs` la cargan
con `--experimental-strip-types`, sin empaquetador; la prueba
`pruebas/core/conversacion-normalizacion.test.ts` lo hace cumplir).

Constantes (`normalizacion.ts:38-52`): `VENTANA_HORAS = 24`, `POR_VENCER_HORAS = 6`,
`MINIMO_DIGITOS = 4`, `MAX_PALABRAS_POR_MENSAJE = 30`, `MAX_PALABRAS_CONSULTA = 6`,
`MAX_LARGO_PALABRA = 40`, `MAX_RESULTADOS_BUSQUEDA = 20`, prefijo de país por
defecto `591`.

**Regla congelada desde H1-6** (`normalizacion.ts:21-24`): cambiar `raizDe`
(`:79`), `normalizarTexto` (`:65`, NFKD, minúsculas y sin marcas) o `palabrasDe`
(`:99`) deja sin hallar todo lo ya indexado, y cambiarla **exige rellenar los
mensajes guardados**. La prueba de corpus fijo la congela.

- **`raizDe`** quita la «s» final y luego la «e» final, cada paso solo si la palabra
  queda con más de 3 letras: «alfajor»/«alfajores» y «chocolate»/«chocolates»
  coinciden; «mes», «pan» y «dos» no se acortan.
- **Tope de 40 caracteres por palabra** (`normalizacion.ts:47-48` y `:105`; se
  agregó en la ronda de seguridad de H1-6, `02df24b6`). La normalización NFKD puede
  engordar un carácter («ⅷ» pasa a «viii»); sin tope, un texto de 4.096 de esos
  daría una «palabra» de 16.384 caracteres que iría al documento del mensaje y
  chocaría con el límite de un valor indexado. Una palabra de más de 40 letras
  **no se indexa ni se busca**; como la búsqueda usa la misma función, tampoco
  halla nada.
- **Dos cambios a propósito frente al prototipo** (`normalizacion.ts:13-19`):
  `raizDe` también quita la «e», y `normalizarTexto` usa NFKD en vez de NFD.

## 5. La callable `buscarConversaciones`

`admin/functions/src/core/conversacion/buscarConversaciones.ts`, región `us-east1`.
Existe porque la **palabra** dentro de los mensajes obliga a un `collectionGroup`
sobre todas las conversaciones del comercio, y abrir una regla `{path=**}/mensajes`
dejaría a cualquier cuenta autenticada preguntar por los mensajes de otro comercio
(decisión D3). Esa regla **no existe**, y esta callable es la única puerta. Teléfono
y nombre se buscan desde la consola, directo a Firestore, bajo `/tenants/{t}`.

- **Entrada** `{tenantId, texto, cursor?}`; el servidor ignora cualquier otra clave
  (el envoltorio `onCall` está en `:288-298`; `atender`, en `:313`, solo lee las claves que usa). Texto de 1 a 100 caracteres con al menos una palabra de 3
  letras (`MAX_TEXTO`, `:135`).
- **Salida** `{palabras, resultados:[{conversacionId, telefono, mensajeId, ts,
  direccion, fragmento}], cursor}` (`:155-169`). Nunca el texto completo: un
  fragmento de hasta 100 caracteres (`ANCHO_FRAGMENTO`, `:137`).
- **La consulta** (`CONSULTA_PALABRAS`, `:126`; armada en `:379-383`):
  `collectionGroup('mensajes')` con `tenantId == el pedido`, `array-contains` de la
  palabra **más larga** (`palabraParaIndice`), orden `ts` descendente y 20 por
  lote. Con varias palabras hay una segunda pasada (`mensajeContiene`) y se leen
  hasta **3 lotes** por llamada (`MAX_LOTES`, `:139`; 60 lecturas como máximo).
- **Tope por usuario: 120 búsquedas por hora y 600 por día** (`TOPE_POR_HORA` y
  `TOPE_POR_DIA`, `:146-147`), contadas en el servidor en una transacción sobre
  `topesDeBusqueda/{uid}` (`consumirCupoDeBusqueda`, `:223`; hora y día de La Paz).
  Global por usuario, no por comercio. El cupo se consume **antes** de leer, a
  propósito; un rechazo por permiso, texto o cursor mal formado no cuenta. Un
  contador ilegible se trata como agotado (`tope_ilegible`). Son más altos que los
  30/100 del visor de comprobantes porque la consola llama a esta callable en cada
  búsqueda por texto (rebote de 350 ms). `topesDeBusqueda` queda cerrado al
  navegador por la **negación final** de las reglas (`firestore.rules:2575`), que
  prueba `buscar-conversaciones.test.ts`; no hay un `match` explícito.
- **App Check solo en producción**, concurrencia 10 solo fuera de staging, hasta 5
  instancias y ninguna mínima (`opcionesDeBuscarConversaciones`, `:198`).
- **Errores con mensajes fijos** (`MENSAJES`, `:116`), sin detalle: «Inicie
  sesión.», el de sin permiso, «Escriba al menos una palabra de 3 letras.», «La
  búsqueda cambió; vuelva a buscar.» (cursor), el del tope y «La búsqueda no está
  disponible en este momento. Intente de nuevo.» Una falla de infraestructura sale
  como `unavailable`, jamás como un permiso.
- **El cursor** tiene una forma cerrada (`wa_<teléfono>/<id de 20 caracteres>`,
  `:149`), la ruta se **arma** bajo el comercio pedido y el cursor que **sale**
  pasa por la misma guarda (`esDocumentoPropio`, `:305`). Un resultado vacío con
  `cursor !== null` significa «sin resultados en lo reciente; se puede buscar más
  atrás», no el final; el final es `cursor: null`.
- **El texto buscado nunca se registra** (`registrar`, `:261`): solo comercio, uid,
  rol, cuántas palabras, cuántos resultados y un código; tampoco teléfonos.

### Acceso por claims

`exigirLectorDeConversaciones` (`core/conversacion/acceso.ts:60`) comprueba el
permiso **sobre el comercio pedido**, nunca «el primero del token»:

1. La forma del `tenantId` (`ID_COMERCIO`, `acceso.ts:48`) se valida antes de armar
   ninguna ruta; una forma mala recibe el mismo «sin permiso» que quien no tiene rol.
2. El rol sale de los claims: `esAdminDe` o `esOperDe` (sesión de contraseña y
   correo verificado, `core/seguridad/autorizacion.ts:80`), o el propietario de
   NovuChat (sesión de Google) con una ventana de soporte vigente
   (`soporteVigenteDe`, `core/seguridad/vigencia.ts:53`, que lee
   `accesosSoporte/{uid}`).
3. El comercio debe estar `activo` o `suspendido` (`acceso.ts:77-80`). Un
   suspendido sí lee sus conversaciones; uno dado de baja o inexistente, no. Es
   **más estricto que las reglas** para el soporte, a propósito.
4. **Sin `cuentaVigenteDe`** (D13): la callable entrega fragmentos que la misma
   persona ya lee en la consola con ese token, y dos criterios de «quién lee una
   conversación» serían peor que un token vivo una hora más.

## 6. Reglas, índices y exenciones

- **Lectura** (`firestore.rules:324`, `puedeLeerConversaciones`): la persona del
  negocio (admin u oper) con el comercio legible, o el propietario con soporte vigente.
- **La persona solo marca leída** (`firestore.rules:1851-1877`, con
  `marcaLeidaValida`, `:1872`): puede tocar `etiquetas`, `notaInterna`,
  `noContactar`, `noLeidos` y `sinLeer`, y estos dos solo hacia `0` y `false`
  (borrar el campo o cualquier otro valor se niega). De `noContactarSinPedido`
  solo puede QUITARLO («El cliente lo pidió»; ver `modulos/crm-externo.md`). `atendidaPor` salió de lo que
  la persona escribe: nadie lo leía y era editable sin efecto. Tampoco puede
  escribir `turno`: no está en esa lista ni en `conversacionValida()`.
- **Los mensajes siguen inmutables** (`firestore.rules:1949`); ninguna regla de
  `collectionGroup` sobre ellos.
- **Tres índices** (`admin/firestore.indexes.json`):
  1. `mensajes`, `COLLECTION_GROUP`: `tenantId` ASC, `palabras` CONTAINS, `ts` DESC
     (`:123-139`), el de la callable.
  2. `conversaciones`, `COLLECTION`: `sinLeer` ASC, `ultimoEn` DESC (`:141-153`), el
     filtro «No leídas».
  3. `conversaciones`, `COLLECTION`: `atencionEstado` ASC, `ultimoEn` DESC
     (`:155-167`), el filtro «Necesita humano».
- **Dos exenciones de campo único** (`fieldOverrides`, `:200-209`): `mensajes.palabras`
  y `mensajes.tenantId` con `indexes: []`. Sin ellas Firestore indexaría cada
  palabra y cada comercio de cada mensaje con índices simples que nadie consulta.
- `pruebas/central/conversaciones-indices.test.ts` exige que cada forma de consulta
  de la pantalla (`FORMAS_CONSULTA`, `web/src/central/lib/conversaciones.ts:173`)
  tenga su índice declarado, y `buscar-conversaciones.test.ts` comprueba la forma del
  de la callable. **El emulador no exige índices**: una consulta sin índice falla
  solo en producción, y la callable usada antes de que el suyo esté `READY` responde
  `unavailable`.

## 6 bis. La pausa automática por persona (tanda 3 de Walisuma, 20/12/2026)

- **Qué es.** Con `tenants/{id}.pausaAutomaticaPorPersona === true` (booleano exacto), quien puede escribir como
  persona ya no necesita «Tomar» primero. «Enviar» sin turno toma la conversación y envía en la MISMA transacción de
  `enviarComoPersona`, y queda auditado como `conversacion_tomada` con `automatica: true`. La consola muestra el campo
  de escribir aunque nadie tenga el turno.
- **Qué no cambia.**
  - El turno vigente de OTRA persona sigue rechazando (`ocupada`).
  - El bloqueo de 45 s después de un entrante sin responder sigue igual.
  - También siguen igual la ventana de 24 h, el contacto bloqueado y las banderas `personaPuedeEscribir` y la consola nueva.
- **Cuánto dura.** Igual que «Tomar»: la inactividad de la persona, el fin de la ventana o «Devolver».
  - La inactividad es `pausaPorPersonaMin` de la ficha: un entero entre 5 y 1.440.
  - Sin dato, o con un valor fuera de rango, son 30 min (`inactividadMsDeFicha`, `core/conversacion/turno.ts`).
- **Quién la enciende.** Solo `admin/scripts/plataforma/aplicar-pausa-automatica.mjs`. Es seco por omisión, guarda respaldo y audita. Sale APAGADA para todos.
- **Qué no ve.** Lo que la encargada conteste FUERA de la consola (desde el número de recepción o la app) no pausa nada: el sistema no lo recibe (prohibiciones 5 y 7).
- **Mensajes.** 0 por conversación: el asistente manda menos. Cuando toma automáticamente, hay +1 escritura de turno y +1 auditoría, en la misma transacción.

## 7. La pantalla nueva y la bandera `consolaConversaciones`

- **La bandera** es `tenants/{id}.consolaConversaciones`, con dos valores:
  `'clasica'` y `'nueva'` (`admin/functions/src/central/consola-conversaciones.ts:28`).
  **Desde el 24/10/2026 la nueva es la de por defecto** (`PANTALLA_POR_DEFECTO`):
  ausente, desconocida, de otro tipo, ficha ausente o error de lectura es `'nueva'`;
  solo un `'clasica'` explícito (válvula de emergencia, escrito por el script) da la
  de siempre. Tomar y escribir como persona NO siguen al default: exigen `'nueva'`
  explícito y excluyen a Bellido (`accesoPersona.ts`). El script ya no excluye a
  Bellido para la bandera (sí el relleno, y lo que agregue `NOVUCHAT_TENANTS_EXCLUIDOS`).
- **Es solo presentación.** Elige qué se pinta; lo que el servidor permite no cambia
  con ella. La escribe NovuChat, nunca el comercio: `firestore.rules` no deja a
  ningún navegador escribir `tenants/{id}`; el único camino es el script (§8).
- **El selector** (`web/src/central/paginas/Conversaciones.tsx:25-29`) lee la
  bandera en vivo con `useConsolaConversaciones`
  (`web/src/central/componentes/ConsolaConversaciones.tsx:22`): mientras carga no
  pinta ninguna de las dos, y un error de lectura es el default (`'nueva'`). La pantalla de
  siempre sigue intacta en `ConversacionesClasica.tsx`. La ruta es
  `/negocio/:tenantId/conversaciones/:conversacionId?` (`web/src/App.tsx:258`), con
  `?m=<mensaje>` si se llega desde una búsqueda.
- **Qué lee `ConversacionesNueva.tsx`** (todo bajo `/tenants/{t}`; no hay un
  `where('tenantId', …)` que el usuario pudiera cambiar): la primera página de 50 en
  vivo y las siguientes con «Cargar más» (sin vivo); contadores con
  `getCountFromServer`; teléfono (≥ 4 dígitos) por `telefonoTrozos` y rango por
  prefijo; nombre por `nombrePalabras`; **la palabra, solo con la callable**; el
  hilo se suscribe a su propio documento, así que un enlace profundo funciona aunque
  la conversación no esté en las 50 primeras.
- **Filtros**: Todas, Necesita humano, No leídas y Ventana por vencer
  (`lib/conversaciones.ts:103-110`). Sin «El asistente atiende»: en H1 nadie toma
  conversaciones y sería idéntico a «Todas». «Necesita humano» sale solo de
  `atencionEstado` ∈ {`operador`, `bloqueado`} con actividad en las últimas 24 h
  (decisión P2), o de `necesitaHumano === true`, que H1 no escribe.
- **Qué escribe** (`ConversacionesNueva.tsx:35-46`): solo «No contactar» y la marca
  de leída `{noLeidos: 0, sinLeer: false}`, y solo si quien mira es admin u oper del
  negocio, el comercio está `activo`, la pestaña está visible y hay algo por marcar
  (`puedeGestionarConversaciones`, `lib/conversaciones.ts:460`). El propietario
  **nunca** escribe. Una marca que falla no se reintenta mientras `noLeidos` siga
  valiendo lo mismo (`marcaBloqueada`).
- **Todo texto de un cliente pasa por `TextoSeguro`**, nunca como HTML; el
  fragmento resaltado se parte en tramos y cada uno se pinta como texto.
- **Errores de la búsqueda** por el **código** del error, nunca por su mensaje
  (`textoErrorBusqueda`, `lib/conversaciones.ts:597`). Un `not-found` o `internal`
  (callable sin desplegar) dice que la búsqueda por palabra todavía no está
  disponible y deja el teléfono y el nombre.

## 8. Los scripts de la bandera y del relleno

Los dos están en `admin/scripts/plataforma/`, **secos por omisión**, con la misma
cadena de salvaguardas:

- **Bellido no se toca** (decisión P1): los dos se niegan con salida 2, sin abrir
  Firebase, si el id es de Bellido o está en `TENANTS_EXCLUIDOS`
  (`aplicar-consola-conversaciones.mjs:86`, más la variable
  `NOVUCHAT_TENANTS_EXCLUIDOS`, que solo agrega), y una segunda vez si el **nombre**
  de la ficha lo nombra.
- **Un solo comercio por corrida** (`--tenant`, sin comas).
- **Lista blanca de proyectos** (staging y producción por variable); contra
  producción, `--aplicar` exige `--confirmo-produccion <tenant>` igual a `--tenant`.
  El id de un proyecto real **nunca** se imprime: se imprime `staging` o `produccion`.
- **Respaldo obligatorio con `--aplicar`**, ruta absoluta, carpeta 0700 y archivo
  0600, nunca se pisa; solo en `/tmp` o `/var/tmp` o en una carpeta ignorada por git
  de la **copia principal** del proyecto (nunca un worktree ni `~/`). Se vuelve a
  leer con la forma que `--revertir` exige y, justo antes de escribir, se revalida
  que la ruta real sea la misma.
- **Salidas**: 0 sin diferencias o escrito y comprobado; 1 el seco encontró
  diferencias; 2 uso o salvaguarda (nada escrito); 3 error de ejecución; 130 Ctrl-C.

**`aplicar-consola-conversaciones.mjs`**: `--pantalla nueva|clasica` (un valor
desconocido se rechaza, a diferencia de la lectura de la consola). El seco lee solo
el campo; `--aplicar` escribe **solo** `consolaConversaciones`, con la precondición
de la hora de actualización leída, relee y compara (una escritura). Idempotente.
`--revertir --aplicar` restaura el valor previo o **elimina** el campo si no existía,
y no pisa un cambio ajeno.

**`rellenar-conversaciones.mjs`**: agrega **solo** `telefonoTrozos` y
`nombrePalabras` (`CAMPOS_DERIVADOS`, `:89`) a las conversaciones antiguas del
comercio, calculados con las mismas funciones de Core (importadas, no copiadas;
`derivarDe` es una copia mínima de `derivados.ts` y una prueba de paridad falla si
divergen). Páginas de 300 por id, lotes de hasta 400 con `update` y la precondición
`lastUpdateTime`: una conversación que cambió entre la lectura y la escritura **se
salta y se cuenta**, no se reintenta a ciegas. Solo agrega un campo que **no existe**.
Nunca imprime un teléfono ni un nombre. `--revertir` borra solo lo que el script
agregó y que siga valiendo lo mismo; si la ingesta lo reescribió **idéntico**, el
campo se borra igual y esa conversación queda sin buscador por teléfono (o por
nombre) hasta su próximo mensaje, y la salida lo avisa.

## 9. Qué NO se rellena, y por qué

- **Los mensajes antiguos no se tocan** (D9). Quedan sin `palabras`, y la consulta de
  la callable pasa por ese índice: **la búsqueda por palabra solo halla los mensajes
  que entraron después de `v0.15.2`**. Teléfono y nombre sí funcionan sobre las
  conversaciones rellenadas.
- **El relleno no escribe `ultimoEntranteEn`, `ventanaVenceEn`, `noLeidos` ni
  `sinLeer`.** Salen de un mensaje entrante y no se derivan de lo que la
  conversación ya tiene. Las antiguas quedan **sin pastilla de ventana y como
  leídas** (la consola lee un documento viejo así: `fichaDeDocumento`) hasta su
  próximo mensaje entrante. (El plan del 09/10, D15, preveía escribir la ventana de
  las últimas 24 h; el script que llegó a `main` no lo hace, y vale el script.)
  Consecuencia operativa, escrita en el encabezado del script: la bandera `nueva`
  se enciende **al menos 24 h después** de desplegar la ingesta con H1-6, para que
  toda ventana abierta tenga su ancla escrita por la ingesta.

## 10. Orden de puesta en producción y reversión

**Orden**: índices (esperar `READY` los tres), Functions (etiqueta), invocador de la
callable, ensayo y, **al final, la bandera**. El invocador lo concede
`scripts/nube-visor.sh --servicio buscarconversaciones` (lista cerrada de doce
servicios (`LISTA_SERVICIOS` del script), entre ellos: también `vercomprobante`, `tomarconversacion`, `devolverconversacion`, `enviarcomopersona`, `reclamarsalidapersona`, `confirmarsalidapersona` y `reclamarrescates`, esta última del módulo Pedidos): una Function nueva puede quedar sin `roles/run.invoker` para `allUsers`
y responder un 403 de Google en HTML antes de correr el código. Sale en seco por
omisión y con el «sí» de Andres, a cualquier hora (Andres, 22–23/10/2026: sin ventana)
(`.github/DESPLIEGUE-FIREBASE.md`, sección del invocador).

**Reversión hacia adelante, no hacia atrás.** Redesplegar una etiqueta anterior
**falla** si la nueva agregó una Function: el despliegue de producción corre
`firebase deploy --non-interactive` sin `--force` salvo que
`vars.FIREBASE_DEPLOY_FORCE` lo active (`.github/workflows/ci-node-firebase.yml:2046-2048`
y `:2093`), y firebase-tools se niega a borrar una Function que está en la nube y
no en el código. Para H1-6 la reversión es la rama **`core/h1-6-reversion`**
(`07adc3d9`, existe en `origin`, **no está fusionada**): quita los tres `...spread`
de la ingesta (la ingesta deja de escribir derivados) y conserva el export de la
callable; trae `pruebas/core/ingesta-reversion.test.ts`, que dice lo contrario de
`ingesta-conversaciones.test.ts`. La bandera se apaga con
`aplicar-consola-conversaciones.mjs --revertir`, y el relleno con `--revertir`. Una
reversión **completa** (borrar la Function) exigiría un script revisado de
`functions:delete` con lista cerrada, que **no existe**.

Cada etiqueta futura que agregue Functions necesita su rama de reversión hacia
adelante lista y probada **antes** de etiquetar (contrato de H2, §5b).

## 11. Pruebas

Suites de H1 y dónde corren (`admin/vitest.config.ts`): **sin emulador**
(`pnpm pruebas:puras`) `conversaciones-logica`, `conversaciones-indices`,
`consola-conversaciones`, `conversacion-normalizacion`, `conversacion-derivados`,
`aplicar-consola-conversaciones` y `rellenar-conversaciones`; **con emulador**
(`pnpm pruebas:emulador`) `buscar-conversaciones`, `ingesta-conversaciones`,
`conversaciones-ids-reglas`, `conversaciones-scripts-emulador` y las de reglas. La
prueba de navegador es `admin/pruebas-navegador/conversaciones-nueva.spec.ts`.

## 12. H2 en construcción

H2 es la intervención de una persona: **tomar** una conversación, **devolverla**,
la **pausa del asistente decidida por el servidor** y **enviar texto** dentro de la
ventana de 24 h. El **contrato único de H2** (16/10/2026, entregado como
`NOVUCHAT_contrato-H2-intervencion_2026-10-16.md` en `~/CLAUDE_DESCARGAS/`, **fuera
del repositorio**) es la fuente de verdad de los nombres entre piezas y este
documento no lo duplica. En una línea por tema:

- **Datos**: campo `turno` en la conversación, `autor` y `autorUid` en el mensaje y
  `tenants/{t}/salida/{claveIdempotencia}`; los escribe solo el servidor.
- **Callables** (Core, `us-east1`): `tomarConversacion`, `devolverConversacion` y
  `enviarComoPersona`; las tres exigen en el servidor que el comercio tenga
  `consolaConversaciones === 'nueva'` y que no sea Bellido.
- **Tomar la que tiene otra persona (08/12/2026, decisión de Andres: el operador ve
  quién la atiende y puede tomarla)**: `tomarConversacion` acepta el campo opcional
  `reemplazarA` (uid de quien la pantalla vio que la tiene; forma de uid de persona o
  `invalid-argument`). La transacción compara y cambia: si el turno vigente es de otra
  persona y `tomadoPor === reemplazarA`, escribe el turno nuevo a nombre de quien llama y
  audita `conversacion_tomada` con `{previo: 'tomado', tomadoPorAnterior}`. Si no coincide
  (otra persona la tomó entre tanto) o no viene el campo, sigue el `ocupada` de siempre,
  sin escribir ni auditar. Valen igual: administrador u operador del comercio (el soporte
  y el propietario siguen fuera), comercio activo y habilitado, salida publicada, ventana
  de 24 h, contacto no bloqueado y topes. `devolverConversacion` no cambia. Quien la tenía
  recibe `ocupada` al enviar. Cero mensajes de WhatsApp.
- **Salida publicada (25/10/2026)**: además, **tomar** y **escribir como persona**
  exigen `tenants/{id}.personaPuedeEscribir === true` (booleano exacto; ausente,
  `false` o `'true'` = denegado, con el mensaje fijo «Esta función todavía no está
  activa para su negocio.»). Motivo: lo escrito sale por el flujo n8n «Salida de
  persona» de cada número y no todo comercio con la pantalla nueva lo tiene
  publicado; sin él, «Tomar» silenciaba al asistente y lo escrito caducaba. La
  comprobación va antes de cualquier escritura (también del tope por usuario) y se
  repite dentro de la transacción. **Devolver no la exige**: devolver es la
  dirección segura y un comercio que ya tenía una conversación tomada no puede
  quedar con el asistente callado (sigue exigiendo activo, `nueva` y no Bellido; el
  turno, además, vence solo a los 30 minutos). La consola oculta «Tomar» y el campo
  sin la bandera y falla cerrada. La enciende NovuChat comercio por comercio con
  `scripts/plataforma/aplicar-persona-puede-escribir.mjs` (seco por omisión,
  respaldo, solo si `consolaConversaciones === 'nueva'`, nunca Bellido); ningún
  navegador la escribe (`firestore.rules` no admite escribir `tenants/{id}`).
- **`personaPuedeEnviarMedios`** (`=== true` exacto): la segunda bandera, para enviar ADJUNTOS como
  persona (`enviarAdjuntoComoPersona`, `leerAdjuntoPersona`). **Exige la primera**: el servidor pide las dos
  (`turno.ts`) y el script solo la enciende si `personaPuedeEscribir === true`, la consola es `nueva` y el
  comercio está activo; apagarla no exige nada. La escribe NovuChat con
  `scripts/plataforma/aplicar-persona-puede-enviar-medios.mjs` (seco por omisión, respaldo, auditoría
  `persona_puede_enviar_medios_cambiada` en el mismo lote); antes de encenderla, el flujo «Salida de persona»
  del número debe llevar la rama de adjuntos (`verificar-salida-persona.mjs --medios`, comprobación 4f).
  **Retención en n8n (decisión D-B3-1 de Andres, 13/11/2026):** `Flujos/salida-de-persona.json` no guarda
  ninguna ejecución (`saveDataSuccessExecution` y `saveDataErrorExecution` «none», `saveExecutionProgress`
  false), igual que los medios entrantes: una fallida dejaría en n8n el binario y la leyenda. Se pierde
  diagnóstico: la comprobación 5a del verificador ya no ve las fallas (dirá que no hay ejecuciones); una
  falla se busca en el registro del contenedor de n8n y en el estado del mensaje en Firestore; el aviso sale
  por `settings.errorWorkflow` (flujo de alertas, resuelto por nombre al cargar). En el verificador, ese 5a
  (sin ejecuciones y los dos ajustes en «none») se muestra como NO SE PUDO pero es **informativo**: no entra
  en el veredicto. Una ejecución reciente en error sigue siendo FALLA, y cualquier otro NO SE PUDO corta.
- **Canal de salida (4h)**: `rutasWhatsApp/{n}.canalSalida` (`rele` o `graph`; ausente es `graph`) lo escribe
  `scripts/plataforma/aplicar-canal-salida.mjs` (seco por omisión, respaldo, auditoría `canal_salida_cambiado`,
  solo con las banderas de persona apagadas). La comprobación **4h** de `verificar-salida-persona.mjs`, obligatoria,
  exige que la ruta, el flujo «Salida de persona» y el asistente activo de ese número digan el mismo canal; si no
  hay un asistente que lo decida, avisa. Origen: un 401 de Meta (código 190) al enviar por Graph con la credencial
  del relé.
- **Línea que solo envía por el relé: adjuntos y notas de voz por el relé** (sin probar en producción). El flujo
  se carga con `cargar-timbre-n8n.sh --solo-rele`, sin los tres nodos de Graph y con la cadena `Leer adjunto` →
  `Subir al relé` → `Enviar adjunto por el relé` (envío por `id`; la subida y el envío usan claves de idempotencia
  distintas). El servidor ya no rechaza el adjunto de una ruta `rele`: la barrera es la bandera
  `personaPuedeEnviarMedios` más la cabecera `X-NovuChat-Adjuntos-Rele: 1`, que solo manda el flujo nuevo (además de
  `X-NovuChat-Adjuntos: 1`). Sin ella el reclamo retiene el adjunto, que caduca a los 2 minutos (rechazado,
  reintentable) y ya gastó cupo de envío. Para encender la bandera en una ruta `rele`, su script corre
  `verificar-salida-persona.mjs --medios` en cada alias por relé y no escribe si falla; apagar nunca lo exige. En
  una ruta `rele`, 4b y 4c no exigen `Enviar por Graph`, y 4f con `--medios` exige las dos cabeceras, la cadena por
  el relé y la credencial de `Enviar por el relé` en los dos nodos nuevos. Orden y reversión:
  `docs/produccion/timbre-salida-de-persona-clientes-reales.md`, «Línea que solo envía por el relé».
- **Pausa**: con `turno.responde === 'persona'`, la ingesta y `configuracionFlujo`
  devuelven `atencion: { estado: 'bloqueado' }` y aviso vacío, sin escribir
  `bloqueado` en `atencionEstado`.
- **Envío**: callable + «timbre» + reclamo atómico en un flujo de n8n; secretos solo
  en n8n.
- **Medios y plantilla fuera de ventana**: H3, no se diseñan aquí.

**Hoy nada de eso existe en `main`.** En `admin/functions/src/` no hay el campo `turno` de la
conversación (la carpeta `core/turno/` es otra cosa: el turno del coordinador),
tampoco `tomarConversacion`, `devolverConversacion` ni `enviarComoPersona`; la pantalla
nueva no tiene Tomar, Devolver ni campo de escritura, y lo único que llama es
`buscarConversaciones`. Cuando H2 llegue a `main`, este documento se actualiza con
lo que haya, no con lo que prometa el contrato.

## 13. Bloquear contacto (31/10/2026, Andres, opción A)

El asistente deja de responderle del todo a un contacto, y se puede revertir. Código:
`admin/functions/src/core/conversacion/bloquearContacto.ts`; compuerta en `ingesta.ts` y
`configuracionFlujo`; pruebas `pruebas/core/bloquear-contacto.test.ts` y
`pruebas/core/bloquear-contacto-ingesta.test.ts`.

- **Dato**: `bloqueada: true`, `bloqueadaPor` (uid) y `bloqueadaEn` en la conversación. Solo el
  servidor los escribe; `firestore.rules` se los niega a la persona del negocio y al token de ingesta.
  Solo vale `true` exacto (texto, `1` o un mapa no bloquean).
- **Callables** (Core, `us-east1`): `bloquearContacto` y `desbloquearContacto`, `{tenantId,
  conversacionId}` -> `{bloqueada}`. Mismo camino que tomar y devolver (`atenderTurno`: sesión, rol
  del comercio pedido, comercio activo, `consolaConversaciones === 'nueva'`, no Bellido, tope por
  usuario), con dos diferencias: **no exigen `personaPuedeEscribir`** (no envían nada) y **solo el
  administrador** bloquea o desbloquea. Auditoría atómica `bloquear_contacto` /
  `desbloquear_contacto` (solo `telefono4`); idempotentes (repetir no escribe ni audita).
- **Compuerta**: igual que la pausa por persona, la ingesta y `configuracionFlujo` devuelven
  `atencion.estado = 'bloqueado'`, `avisarRecepcion: ''` y la clave `bloqueadoPorContacto: true`
  (solo con bloqueo). **Silencio total**: ni al contacto ni a recepción. Los flujos n8n actuales ya
  obedecen `bloqueado` con aviso vacío (es lo que usa la pausa), así que no se tocó ninguno.
- **Alcance exacto del conteo.** Un entrante de una conversación bloqueada se descarta **antes de
  contar**: no abre conversación del plan (ni al vencer la ventana de 24 h), no suma al bloque de 25,
  y no mueve `mensajesVentana`, `atencionDesde`, `periodoContado`, `atencionEstado`,
  `mensajesTotal`, `personasAtendidas`, `entrantes`/`mensajes` de métricas, bolsa, corte ni aviso
  de consumo. Sí se guarda el mensaje y lo mínimo para listarlo (último mensaje, no leídos, búsqueda),
  para que el comercio vea que le escribieron. **No cambia** el conteo de un contacto no bloqueado,
  ni los salientes de la misma conversación (el bloqueo es del entrante), ni `registrarCierre`.
- **Convivencia con tomar y escribir** (revisión de seguridad): `tomarConversacion` y
  `enviarComoPersona` rechazan una conversación bloqueada dentro de su transacción
  (`failed-precondition`, «Este contacto está bloqueado. Desbloquéelo para atenderlo.», sin
  escribir nada, aunque el turno siga tomado). `bloquearContacto` rechaza si hay un turno de persona
  vigente («Devuelva la conversación antes de bloquear el contacto.»); devolver sigue permitido
  siempre.
- **Entrante bloqueado y servicio**: la rama bloqueada no evalúa el servicio (no lee métricas). Por
  eso no escribe ni borra la marca `incoherencia` de la cuenta, no cuenta pérdidas de un corte, y
  **omite `servicio`/`servicioMotivo`** del cuerpo de la respuesta (aunque haya modalidad) y del
  registro, en vez de afirmar «operativo». Ningún flujo n8n lo exige: solo miran
  `servicio.estado === 'cortado'`. La bitácora del comercio registra el entrante con
  `resultado: 'rechazado'` y `codigo: 'bloqueado'` (no «ok»).
- **Recordatorios de cita (Demo A)**: `demo-a-recordatorios.json` consulta `configuracionFlujo` con el teléfono («Estado del contacto») y «Omitir bloqueados» (`Flujos/src/modulos/agenda/omitir-contactos-bloqueados.js`) quita el envío solo con `statusCode 200` y `bloqueadoPorContacto === true`; ante error, espera agotada, respuesta ilegible o longitudes distintas se envía igual con el motivo «bloqueo sin verificar». 0 mensajes agregados. Bellido queda fuera. El motivo «bloqueo sin verificar» (y «sin conversación» cuando no existe `conversaciones/wa_<tel>`, que se envía igual) queda **solo en los datos de la ejecución** de n8n: el `console.log` del nodo no llega al registro del servidor salvo `CODE_ENABLE_STDOUT`, y ningún motivo lleva teléfono.
- **Bloqueo y pausa por persona**: manda el bloqueo. En la rama bloqueada **no** se decide la pausa
  ni se persiste el vencimiento de un turno (`persistirVencimientoDeIngesta` no corre: esa rama solo
  escribe el mensaje y lo mínimo para listarlo, sin auditoría). La respuesta lleva solo
  `bloqueadoPorContacto` (sin `pausadoPorPersona`), tanto en la ingesta como en
  `configuracionFlujo`. El turno vencido se persiste con el primer entrante después de desbloquear.
- **Despliegue**: `scripts/nube-visor.sh` atiende `bloquearcontacto` y `desbloquearcontacto` (callables,
  misma sonda que tomar y devolver). `verificar-salida-persona.mjs` no las cubre a propósito: esa
  verificación es de la salida de persona (timbre y flujo) y bloquear no depende de ella.
- **Lo que no hace**: no enciende `noContactar` (seguimientos y campañas siguen su propio
  filtro) y no oculta la conversación de la consola. La pantalla (botón, marca, «Desbloquear») es la de
  Central (`web/src/central/lib/bloqueo.ts`, `componentes/BloqueoContacto.tsx` y `PanelBloqueados.tsx`;
  prueba `pruebas/central/bloqueo-pantalla.test.ts`): solo el administrador ve «Bloquear contacto»
  (con confirmación) y no se ofrece con un turno vigente; bloqueada, la conversación muestra el
  marcador y «Desbloquear contacto», y no ofrece Tomar ni escribir; «Bloqueados (N)» lista teléfono y
  fecha con «Desbloquear» por fila, consulta `bloqueada == true` de un campo, ordenada en el cliente,
  sin índice nuevo. Costo en mensajes por conversación: 0 (solo quita).

## 14. Retomar (plan del 23/11/2026; R0 a R4 y D-R1)

Pasadas las 24 h del último mensaje del cliente, Meta solo deja escribirle con una plantilla aprobada.
«Retomar» deja que una persona del comercio (administrador u operador, nunca el soporte) reabra la
conversación con la plantilla de UTILIDAD registrada para su número. Cada envío cuesta 0,0113 USD
(`docs/base-comercial.md`).

- **Core** (`core/conversacion/retomarConversacion.ts`, R1): valida, toma el turno a nombre de la persona
  (`turno.retomadoEn`) y deja un mensaje `pendiente` de tipo `plantilla`; lo envía el flujo «Salida de
  persona» del número, por el mismo camino que el texto. No envía a Meta ni crea plantillas: la plantilla
  la crea y aprueba la sesión de WAM, y se registra por número en `rutasWhatsApp/{n}.plantillas.retomar`.
- **Central** (`central/cuenta/enviarComoPersona.ts`): inyecta los topes de `limitesDeRetomar` del plan
  (7 días entre retomadas por conversación, 20 por día, 100 por mes; por minuto, el de la persona) y la
  tarifa. `index.ts` la exporta (R0).
- **Consola** (R3): el modal exige marcar la casilla del costo antes de llamar a la callable.
- **Plataforma** (R4): `aplicar-persona-puede-retomar.mjs` enciende la bandera por comercio y
  `registrar-plantilla.mjs` registra la plantilla aprobada; los dos, en seco por omisión.
- **Ingesta** (D-R1): el primer entrante después de Retomar renueva `turno.actividadPersonaEn` una sola
  vez, así la persona tiene sus 30 minutos desde la respuesta del cliente y no desde la retomada.
- **Banderas**: hacen falta `personaPuedeEscribir === true` y `personaPuedeRetomar === true` (booleano
  exacto). Sin la segunda, la callable responde «no habilitado» sin escribir nada ni tocar el timbre.
- **Puesta en producción**: la Function queda desplegada pero **apagada**, porque ningún comercio
  tiene la bandera. El orden es: ensayo en staging, republicar «Salida de persona» por número,
  registrar la plantilla cuando WAM la informe aprobada, invocador público (`scripts/nube-visor.sh`
  todavía no lista esta Function: se agrega en un PR aparte; sin invocador, Cloud Run responde 403) y, por último, encender la bandera por comercio con el botón de Andres.
- **Pruebas**: `pruebas/core/retomar-conversacion.test.ts` (incluida la de la Function que exporta
  `index.ts`, que nace apagada), `retomar-reglas.test.ts`, `pausa-ingesta.test.ts` (D-R1),
  `pruebas/central/retomar-costo.test.ts` y `pruebas/central/turno-pantalla.test.ts`.

## Lo que este documento no afirma

No se puede comprobar desde el repositorio y por eso no se dice:

- Si los tres índices están en estado `READY` en producción y si las dos
  exenciones se aplicaron.
- Si el invocador público de `buscarConversaciones` ya se concedió en producción
  (`nube-visor.sh`).
- Si la bandera `consolaConversaciones` está encendida en algún comercio y si el
  relleno se corrió: esa operación es de Cartera y no deja rastro versionado.
- Que no haya `5xx` ni `TypeError` en la ingesta tras `v0.15.2`: lo prueba la suite
  contra el emulador, no se leyeron los registros de producción.
- Las `v0.15.x` se comprobaron por Git y por los trabajos de GitHub Actions
  (`desplegar-produccion` en `success`), no leyendo las Functions desplegadas.

**Ventana aceptada de un mensaje en curso (seguridad, 31/10/2026):** un mensaje de persona que ya estaba `pendiente` cuando se devolvió la conversación y se bloqueó el contacto puede ser reclamado por el timbre y entregarse, dentro del tope de 2 minutos de `PENDIENTE_MAXIMO_MS`. Lo inicia el propio comercio, es saliente (no cuenta conversación) y es el mismo comportamiento de «devolver». Cerrarlo (rechazar el reclamo si `bloqueada`) queda como mejora opcional.
