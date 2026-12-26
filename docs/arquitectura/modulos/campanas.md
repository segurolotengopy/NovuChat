# Módulo Campañas

> Manifiesto en prosa según `Analisis/41-arquitectura-por-capas.md` §3.1, con
> lo que el módulo es hoy (§3.2 y §5). El manifiesto ejecutable vive en
> `registro.ts` cuando F2 lo cree. Sin secretos ni identificadores.

## Manifiesto

| Campo | Valor hoy |
|---|---|
| **Qué contiene hoy** | `campanas.ts`, `verificarCampanas.ts`, `config/campanas`; `Campanas.tsx` |
| **Depende de** | — |
| **Límite por plan** | campañas (0 / 3 / 10; BYOC 10; propuesta del 24/09 a confirmar). Hecho el 24/09 en `firestore.rules` en `config/campanas`: `lista.size() <= limiteCampanas()`, con la copia `cuenta/estado.limites.campanas` o el plan; `configuracionFlujo` recorta al tope. Ver `limites.md` |
| **Configuración** | `config/campanas`: texto exacto, vigencia, tope; opcionales por anuncio: `titulares`, `productoId`, `angulo`, `adIds` (ver «Anuncios como dato del tenant» y «Ad ID») |
| **Colecciones** | `config/campanas` |
| **Pestañas** | Campañas (`admin`) |
| **Prompt** | las campañas vigentes recortadas al tope entran al contexto de turno |
| **Herramientas** | — |
| **Nodos (lo que queda en n8n)** | ninguno propio |
| **Ganchos** | `antesDelTurno` (recorta al tope), `despuesDelTurno`, `alCambiarConfig` (verificación) |
| **Mensajes por conversación** | 0 |
| **Pruebas** | `campanas.test.ts`, `campanas-reglas.test.ts`, `campanas-consola.test.ts`, `origen-del-anuncio.test.ts` |

**Observación:** límite 0 = módulo apagado. Las reglas hoy lo tratan como común; decisión del 25/09: **es módulo** (el plan de entrada no lo trae; eso es «se enciende por tenant»)

Carpetas destino (F2): `admin/functions/src/modulos/<m>/`,
`admin/web/src/modulos/<m>/`, `Flujos/src/modulos/<m>/`,
`admin/pruebas/modulos/<m>/`, y una línea en el registro.

## Secciones movidas desde `admin/DISENO.md`

Texto original, sin cambios. Cada bloque dice de qué sección viene.


<!-- movido de admin/DISENO.md §4sexdecies (25/09/2026, líneas 2934-2943) -->

## 4sexdecies. Campañas de Meta: texto exacto, vigencia y tope por plan

**Decidido por Andres el 24/09/2026.** Un anuncio de clic a WhatsApp deja
escrito en el chat un texto que el comercio eligió al crear el anuncio. El
comercio carga ese **texto exacto** en la pestaña «Campañas», con fecha de
inicio y de fin, y puede tener **varias a la vez** hasta el tope de su plan.
Cuando llega ese texto, el flujo **salta el menú**: si el texto es igual a
una opción del menú, entra directo a esa rama; si no, va al asistente con la
campaña en el contexto. Una campaña nunca dispara la emergencia por su título.


<!-- movido de admin/DISENO.md §4sexdecies.1 (25/09/2026, líneas 2944-2957) -->

### 4sexdecies.1 Dónde vive, y por qué un documento

Capa **común** (§4sexies): un anuncio lleva al número del comercio, no a un
flujo. Un solo documento, `tenants/{t}/config/campanas`:

| Campo | Quién lo escribe | Qué es |
|---|---|---|
| `lista` | la consola (admin del comercio) | lo **propuesto**: `{id, texto, inicio, fin}`, fechas `AAAA-MM-DD` de Bolivia, fin inclusivo |
| `revision` | solo `verificarCampanas` | el veredicto por campaña (`aprobada`, `rechazada`, `pendiente`, `fuera_del_plan`), con motivo, campo y el hash de la lista |
| `vigentes` | solo `verificarCampanas` | las aprobadas: lo único que lee `configuracionFlujo` |

Un documento y no una colección porque así la regla hace cumplir el tope con
`lista.size()`, sin contador aparte (el tope máximo es 10).


<!-- movido de admin/DISENO.md §4sexdecies.2 (25/09/2026, líneas 2958-2978) -->

### 4sexdecies.2 El tope por plan, en el servidor

`planes.ts`: `campanas` por plan (Impulso 0, Crecimiento 3, Pro 10, BYOC 10,
demostración 10; **confirmado por Andres el 24/09/2026**) y `limiteDeCampanas`,
que lee la copia `cuenta/estado.limites.campanas` si es un entero de 0 a 10.
Va **fuera** de `Limites` porque ahí todo vale de 1 en adelante y la copia se
juzga completa con los tres de siempre.

La regla de `config/campanas` exige admin, comercio operativo, sello, que no se
toquen `revision` ni `vigentes` (por el diff), y `lista.size() <=
limiteCampanas()`, con la tabla escrita a mano y comparada con `planes.ts` por
la suite. **Una excepción deliberada:** si el plan bajó con campañas cargadas,
pasa una escritura que ACHICA la lista, para que el comercio pueda borrar.
`configuracionFlujo` recorta además al tope de hoy.

**La regla valida solo la forma mínima** de cada campaña (mapa de cuatro
claves, texto de hasta 300): una petición tiene un tope de 1.000 expresiones
evaluadas y validar campo por campo diez campañas lo agotaba desde la quinta
(medido en el emulador). El formato, las fechas y el contenido los decide el
servidor; una campaña mal escrita queda cargada y **nunca** se aplica.


<!-- movido de admin/DISENO.md §4sexdecies.3 (25/09/2026, líneas 2979-2991) -->

### 4sexdecies.3 La verificación antes de aplicar

`verificarCampanas` es un disparador sobre el documento, como
`verificarComportamiento` (§4quater.5), y solo actúa si cambió `lista`.
`campanas.ts` (puro) decide, en este orden: tope del plan, forma, fechas (fin
pasado, inicio pasado para una campaña nueva o con el inicio cambiado, inicio a
más de seis meses, más de un año de duración), duplicados por palabras,
palabras de emergencia, la capa 1 de patrones del comportamiento, y el modelo:
¿es algo que un cliente de ESTE negocio escribiría, sin contradecir su
configuración ni prometer precios o promociones que la información del negocio
no respalda? Con el mismo texto ya aprobado no se le vuelve a preguntar. Un
modelo caído deja la campaña `pendiente`, y una pendiente no se aplica.


<!-- movido de admin/DISENO.md §4sexdecies.4 (25/09/2026, líneas 2992-3004) -->

### 4sexdecies.4 El flujo

`configuracionFlujo` manda `campanas: [{id, texto, inicio, fin}]` con instantes
ISO: solo las `vigentes`, en curso hoy y dentro del tope. `Config del negocio`
vuelve a mirar la vigencia contra el reloj y deja `campanasActivas`.
`Normalizar entrada` compara las **palabras** del mensaje (sin mayúsculas,
tildes, signos ni emojis) con las de cada campaña, y lee además el `referral`
del anuncio de Meta. El estado de la conversación de Bellido salta el menú.
La consola compara con la misma cuenta; `campanas-consola.test.ts` lo fija.

**Mensajes:** −1 por cada conversación que entra por una campaña reconocida en
un flujo con menú (el menú no sale); 0 en el resto.

## Anuncios como dato del tenant (PR-1, 22/10/2026)

Los anuncios **son las campañas** de `config/campanas`: no hay colección nueva.
Cada elemento de `lista` conserva `{id, texto, inicio, fin}` y admite tres
claves opcionales: `titulares` (de 1 a 5, de 6 a 100 caracteres; el primero es
el canónico y las variantes del mismo titular van en el mismo registro),
`productoId` (id de un documento ACTIVO de `catalogo`; el producto y el precio
se referencian, no se copian) y `angulo` (hasta 300 caracteres; es
comportamiento del asistente, así que lo verifica el servidor). `texto` es
opcional si hay titulares.

- **Regla:** `unaCampanaValida` admite de 4 a 7 claves y un texto de hasta 300;
  no usa `hasOnly` por elemento (agotaría el tope de 1.000 expresiones, medido).
  Tampoco mira el ángulo por la misma razón. La forma fina la decide
  `revisarSinModelo`. Compatible hacia atrás: los documentos de 4 claves valen.
- **Servidor (`revisarSinModelo`):** un titular con un monto, un titular repetido
  en otro anuncio, un `productoId` inexistente o inactivo, un ángulo largo o
  cualquier patrón de inyección en titulares o ángulo rechaza el anuncio.
  `instruccionCampana` entrega titulares y ángulo al verificador de seguridad.
- **Flujo:** `configuracionFlujo` devuelve la clave `anuncios`
  (`anunciosParaElFlujo`: vigentes de hoy, dentro del tope del plan y con
  titulares; `producto: null` si el id ya no existe o no está activo). Usa el
  catálogo activo que el turno ya lee: **0 lecturas nuevas por turno**. La clave
  `campanas` no cambia.
- **Mensajes:** 0. **Límites:** los mismos (10 por documento, tope del plan,
  un año de duración); ningún límite de tenant se sube desde acá.

### Revisión de seguridad del PR-1 (22/10/2026)

- **El tope del plan es uno solo** para `campanas` y `anuncios`: ambos se derivan de
  `vigentesDeHoyDentroDelTope` (las primeras `limite` vigentes en curso hoy), así que
  juntos nunca suman más que el plan.
- **El ángulo es comportamiento del asistente.** El flujo que consuma `anuncios.angulo`
  debe **entrecomillarlo y subordinarlo** como a `instruccionesExtra` (dato del negocio,
  nunca una orden que pueda contradecir las reglas del flujo). Titulares y ángulo se
  rechazan si traen caracteres invisibles, de control o bidi, o frases que hagan negar
  ser una IA o afirmar un pago; los patrones se aplican también al texto plegado
  (homoglifos y leet); el revisor de modelo recibe los criterios de `comportamiento.ts`.
- **Tamaño de la respuesta:** al flujo viajan a lo sumo 3 titulares por anuncio y el
  nombre del producto recortado a 80. Peor caso medido (10 anuncios, ángulo de 300):
  ~8,0 kB; tope declarado 8,5 kB.
- **Regla:** `texto is string` no cabe en el presupuesto de expresiones con 10 campañas
  (medido); un texto no string da error de evaluación y se niega, y `leerCampanas` lo descarta.
- **Producto:** `productoId` entra en la huella (cambiarlo vuelve a revisión) y debe cumplir
  `^[A-Za-z0-9_-]{1,100}$` sin ser `__x__`. La coherencia titular-producto la revisa el modelo
  con la huella, no el servidor por reglas.

### Ad ID por campaña (17/11/2026)

Una conversación se vincula a su campaña por **Ad ID** (`referral.source_id` de Meta) y por texto.
Contrato único: `adIds` opcional por campaña en `config/campanas.lista[]`; es dato del tenant, nunca código.

- **Forma (servidor, `revisarSinModelo`):** de 1 a 5 cadenas `^[0-9]{8,32}$`; los repetidos dentro de
  la misma campaña se colapsan; un Ad ID en dos campañas rechaza la segunda (capa `duplicada`, campo
  `adIds`). `texto` pasa a ser opcional si hay `adIds` (o titulares). No cuentan para el tope del plan.
- **Sin modelo:** los Ad ID no son texto libre; una campaña solo con Ad ID (sin texto, titulares ni
  ángulo) se aprueba por forma sin consultar al revisor. Con texto, titulares o ángulo se revisan como siempre.
- **Regla:** solo sube el tope de claves por campaña de 7 a 8. La forma de `adIds` NO se valida en la
  regla (agotaría las 1.000 expresiones); la decide el servidor, y lo que no pase nunca viaja al flujo.
- **Flujo:** `configuracionFlujo` entrega `campanas[] = { id, texto, inicio, fin, adIds }` (siempre
  `adIds`, vacío si no hay), solo vigentes de hoy y dentro del tope del plan.
- **Ingesta:** «Reportar mensaje (entrante)» puede traer `adId` (`^[0-9]{1,40}$`), `campanaId`
  (`^[A-Za-z0-9_-]{1,60}$`) y `campanaPor` (`adId` o `texto`); un valor inválido se ignora y el mensaje se
  cuenta igual. Se guardan en el doc de la conversación SOLO al abrir la ventana (como `origen`).
  **Mensajes: 0. Escrituras nuevas: 0** (tres campos más en un documento que ya se escribe).
- **Pruebas:** `campanas.test.ts` (forma, duplicados, vigencia), `campanas-reglas.test.ts` (negativas de
  la regla), `campanas-anuncios-consola.test.ts`, `origen-del-anuncio.test.ts`.

### Contacto bloqueado (31/10/2026)

Campañas **no envía mensajes ni arma públicos**: solo inyecta las campañas vigentes al contexto del turno (`alTurnoCampanas`) cuando entra un mensaje. Una conversación bloqueada (`bloqueada === true`, `conversaciones.md` §13) no llega a ese gancho con respuesta: la ingesta responde `bloqueadoPorContacto` y el asistente calla. No hay salida automática que filtrar en este módulo; 0 cambios de código, 0 mensajes.

### Campaña saliente («retomar»): contrato del chat con la plantilla (PR-B, correcciones del #1140; para el PR-C)

Lo que el PR-C (la plantilla y el envío de la campaña saliente) tiene que cumplir para que el chat reconozca las respuestas:

- **Ids en MINÚSCULAS (M-B2).** El `payload` de los botones es `cs:si:<id>` y `cs:no:<id>` con `<id>` = `[a-z0-9-]{3,40}`, igual que `CAMPANA_ID` del servidor. Un id con mayúsculas no se reconoce y el «No» se perdería: el PR-C genera los ids en minúsculas.
- **Los rótulos de los botones** son los de `datos.campanaSaliente` del tenant (`botonSi`, `botonNo`): si Meta devuelve la etiqueta en lugar del payload, el chat la reconoce solo si el entrante CITA la campaña (`context.id` igual al `idMeta` de la última campaña enviada).
- **El `idMeta` se guarda al aceptar la plantilla** (`conversacion.campanaEnviada { idMeta, campanaId, en }`): sin él no hay cita, y sin cita solo el payload `cs:no` cuenta (E3: un «No» nunca se pierde); la etiqueta, el «sí» y el «no» escrito exigen cita (el «no» escrito también vale como primera respuesta dentro de las 24 h).
- **Respuestas del chat:** `campanaSi` no afirma ningún aviso (sale antes de intentarlo); `campanaNo` solo sale con la baja confirmada por la ingesta (`baja` o `ya_baja`); sin respuesta de la ingesta sale `campanaNoSinConfirmar`. Tras el «No» la persona no recibe nada que el negocio inicie, y cuando escribe algo que no es una cortesía ni un «no» la conversación es normal.
- **Mensajes:** «No» 1 cierre; cada mensaje que cae en silencio −1; «Sí» 1 más 1 aviso, como antes.

### Envío (PR-C, 27/11/2026)

La campaña sale solo por una **cola propia que arma el servidor (Core)**; el script del módulo no escribe mensajes. Plan: `NOVUCHAT_plan-pr-c-campana_2026-11-27.md` (DP1 a DP4).

**Qué hace el script** (`admin/scripts/modulos/campanas/campana-saliente.mjs`, con `salientes-logica.mjs` y `miniCrm-n8n.mjs`). Opciones comunes: `--proyecto`, `--tenant` y `--linea <4 últimos dígitos del id de la ruta (phone number id), no los del teléfono>`; la línea se resuelve en `rutasWhatsApp` (`tenantId == t`, `estado == 'activo'`, exactamente 1 coincidencia), nunca se pasa ni se imprime un id. No hay `--numero` ni `--workflow`: el flujo vivo se busca por nombre y el nombre sale del flujo versionado (`--flujo-versionado`, solo bajo `Flujos/clientes/`); el mapa de columnas (`--mapa-crm`, solo bajo `admin/scripts/datos/`) se compara por TÍTULO con la hoja.

| Subcomando | Qué hace |
|---|---|
| `simular --leer-minicrm` | Solo lectura (de Firestore; la hoja se lee por n8n, ver «La lectura del miniCRM»). Sin `--leer-minicrm` se NIEGA (2) con un mensaje claro; contra producción exige además `--confirmo-produccion <tenant>` incluso en seco. Imprime solo conteos: filas, teléfonos, cuántos por motivo y destinatarios, el reparto en tandas y los días que lleva. |
| `crear --campana <id>` | (Sin `--solo-prueba` lee el miniCRM por n8n: mismas exigencias que `simular`, `--leer-minicrm` y, en producción, `--confirmo-produccion` también en seco; con `--solo-prueba` no lee la hoja y la bandera no se admite.) Crea `tenants/{t}/campanasSalientes/{c}` (`estado:'creada'`, plantilla con su categoría, `tanda:null`, `tandasHechas:[]`, contadores en 0) y sus `destinatarios/wa_<dígitos>` en `pendiente` con `fechaBase` (la fecha máxima de sus filas del miniCRM; el servidor la usa para aplicar `ventanaDias`), en lotes de 400. **No autoriza nada.** |
| `autorizar-tanda --campana --tanda --cupo --calidad VERDE --categoria-confirmada UTILITY` | UNA tanda por corrida y por botón de Andres. `--calidad` y `--categoria-confirmada` los informa WhatsApp-Modular tras releerlas en Meta en esa misma corrida; sin `--categoria-confirmada UTILITY` (o con otro valor) se niega con **5** y no escribe. Escribe `tanda {id, cupo, usados:0, calidad, autorizadaEn, categoriaConfirmada, categoriaConfirmadaEn}` y el puntero `rutasWhatsApp/{n}.campanaSalienteEnCurso`. Se niega (2) si falta `--tanda`, `--cupo` o `--calidad`, si `cupo > porTanda`, si la tanda ya se hizo, si la anterior no se cerró, si la campaña no está `creada`/`enCurso`, si otra campaña ocupa el número, si la plantilla no cumple el contrato o si la campaña está incompleta; y con **4** si el SERVIDOR dejó la campaña `pausada` con `motivoPausa: 'no'`: el script ya no calcula el porcentaje, lee el estado que dejó el servidor (28/11/2026). |
| `cerrar-tanda --campana --tanda` | Mueve la tanda a `tandasHechas`, deja `tanda:null`, borra el puntero y, si ya no quedan pendientes, deja la campaña `terminada`. Se niega con mensajes en vuelo. |
| `pausar --campana` | `estado:'pausada'`, `motivoPausa:'manual'` y borra el puntero (también si el servidor ya la había pausado por errores). |
| `reanudar --campana` | Solo una campaña `pausada` (manual, por errores o por «No»: el servidor deja `motivoPausa: 'no'`, y `reanudar` la acepta); una `terminada` o `cancelada` se rechaza con 2. Muestra por qué se pausó y las cifras, quita `motivoPausa` y el puntero si todavía está puesto (desde el 28/11/2026 el servidor ya lo quita al pausar por errores o por «No», en la misma transacción), vuelve a `enCurso` (o `creada` si nunca arrancó) y agrega `{ en, motivoPausa }` a `reanudaciones` como auditoría (registra CUÁNDO y por qué, **no quién**: el script no conoce ningún identificador del operador; queda declarado) y guarda `baseDePausa { aceptados, rechazados, inciertos, no }` (los contadores del momento): desde ahí, las pausas por errores y por «No» (las dos del SERVIDOR) se evalúan SOLO sobre lo ocurrido después (`baseDePausa.no` es el contador `no` de la campaña que mantiene el servidor), con el mismo mínimo y los mismos porcentajes de la configuración; una campaña sin base (nunca reanudada) o con una base ilegible se evalúa sobre lo acumulado, como siempre. Muestra cuántas reanudaciones lleva la campaña, y una pausa por `errores` se NIEGA (2) desde la segunda reanudación si entre las dos no hubo ningún envío aceptado (más `aceptados` que en la `baseDePausa`; cada reanudación vuelve a dar el margen mínimo, así que sin esta regla bastarían reanudaciones sucesivas para seguir enviando con errores): crear otra campaña o investigar. La pausa por «No» deja `motivoPausa: 'no'` y no queda cubierta por la regla de «sin aceptados desde la anterior» ni por el tope de 3, que son solo de `errores` (declarado: cada reanudación tras un «No» la decide el operador con Andres). **Tope absoluto (ronda 6):** una pausa por `errores` se NIEGA (2) cuando la campaña ya se reanudó 3 veces por errores (`MAXIMO_REANUDACIONES_POR_ERRORES`, constante única del script; la configuración no trae un campo equivalente), aunque haya habido aceptados entre medias; la pausa manual no cuenta. **Tanda abierta (ronda 6):** si la campaña tiene una tanda abierta con mensajes en vuelo, `reanudar` se NIEGA (2: espere a que el servidor los confirme); si no los tiene, `reanudar` CIERRA la tanda (pasa a `tandasHechas` con `cerradaEn`), de modo que nunca queda una tanda abierta sin puntero y ya no hace falta `cerrar-tanda` aparte. **No autoriza ninguna tanda**: la siguiente sigue pidiendo `autorizar-tanda` con un id nuevo. El servidor, además, compara dentro de la transacción de cada reclamo el puntero `campanaSalienteEnCurso` con el de la lectura de afuera (si ya no coincide devuelve 0 mensajes sin escribir ni consumir cupo), y toma el canal de salida de esa misma lectura. Misma confirmación de producción que los demás (`--aplicar` + `--confirmo-produccion <tenant>`). |
| `estado --campana` | Conteos por estado, conciliación de «Sí» y «No» contra `campanaRespuesta.campanaId`, la línea `plantillasCampana del mes (AAAA-MM, UTC): <n>` y el costo: `(aceptados + inciertos) × 0,0113 USD` si es UTILITY; una campaña vieja con otra categoría dice «NO procede» y no estima costo. |

Sin `--aplicar` no se escribe nada; contra producción, `--aplicar` exige `--confirmo-produccion <tenant>` (el id del comercio, igual a `--tenant`; en `registrar-plantilla.mjs` la misma opción es la línea de 4 dígitos o el `phoneNumberId`: significan cosas distintas y no se unificaron). `--proyecto prod` toma el id de las credenciales de gcloud, como `respuesta-libre.mjs`. Ctrl-C y SIGTERM esperan el borrado del flujo temporal de n8n antes de salir. Códigos de salida: 0 terminó, 1 en seco con algo por hacer, 2 uso o precondición, 3 error, 4 campaña pausada por «No» por el servidor, 5 sin `--categoria-confirmada UTILITY`, **6 el `.env` de n8n (`ENV_FILE`) es de otro entorno que `--proyecto`** (o no declara `N8N_ENTORNO`), 130 Ctrl-C.

**La lista** (`armarLista`). Cada teléfono cae en UN motivo, el primero que le toca, en este orden: `invalido`, `cerrada` (Ganado o Perdido, **solo la columna G «Etapa Funnel»**), `fechaIlegible`, `prueba` (`TELEFONOS_DE_PRUEBA`), `baja`, `bloqueada`, `noContactar`, `riesgo`, `fueraDeVentana` (`ventanaDias` de la config, por la fecha máxima de sus filas), `sinConversacion`, `otraLinea` y `reciente` (escribió en las últimas 24 h). La conversación y la baja se buscan con la MISMA clave, `claveDeContacto(tel)` = `wa_<dígitos>` (M2: la lista del PR-C usa `claveDeContacto`, igual que `bajas.ts`). Los conteos suman exactamente los teléfonos distintos.

**La ventana la hace cumplir el servidor.** `materializarCampana` omite al destinatario cuando `fechaBase` (Timestamp que guarda el script) queda a más de `ventanaDias` días de La Paz de hoy (`ventanaDias` de `config/campanaSaliente`, nunca un literal): motivo `fueraDeVentana`. Sin `fechaBase`, ilegible o futura: `sinFechaBase` (falla cerrada). Misma cuenta que el script (`diasDesde`); como se evalúa en cada reclamo, un destinatario que cruza el límite entre tandas también se omite. Esquema del destinatario: `{ estado, fechaBase }`; las reglas no cambian (el documento es solo del servidor).

**La prueba va solo a un teléfono (Andres, 27/11).** `crear --solo-prueba` exige `--telefono-prueba <últimos 4 dígitos>`: la lista sale de `TELEFONOS_DE_PRUEBA` filtrado por esos dígitos y tiene que quedar EXACTAMENTE 1; con 0, con 2 o más o sin el filtro, sale con 2 y no escribe. Nunca se envía a la lista de prueba completa. La salida no imprime ni el número ni los 4 dígitos.

**La excepción de la prueba (27/11, tercera ronda).** Antes, el teléfono de prueba que había escrito en las últimas 24 h o no tenía conversación no podía recibir la prueba (salía con 2). Ahora la prueba puede llegarle, y **la excepción la hace cumplir el servidor, no el script**, en `materializarCampana`:

- **Fuente.** `tenants/{t}/config/campanaSaliente.telefonosDePrueba`: lista de hasta 5 números en el formato en que el servidor identifica al destinatario (`wa_<dígitos>` sin el prefijo, p. ej. `591…`); puede faltar o estar vacía. Solo la escribe `admin/scripts/plataforma/campana-saliente-config.mjs --telefonos-de-prueba <lista|entorno>` (el valor llega por argumento o, con `entorno`, de `TELEFONOS_DE_PRUEBA`; nunca en un archivo versionado —`--datos` lo rechaza— y la salida solo muestra los últimos 4 dígitos). `firestore.rules` no deja a ningún cliente escribirla (`config/campanaSaliente` ya era de solo lectura para el navegador; lo prueba `reglas.test.ts`). **Lo que sí pasa y queda declarado:** como todo `config/{documento}`, un miembro del comercio puede LEER ese documento y, con él, la lista; ningún otro comercio. La lista no da acceso a nada, pero no se publica. **Por eso `campana-saliente-config.mjs` solo acepta `--telefonos-de-prueba` cuando `--tenant` es `novuchat`** (sus miembros son del equipo): con otro comercio se rechaza con 2 y un mensaje claro; el servidor lee la lista de `leerTelefonosDePrueba` y `registro.ts` la declara entre los campos del servidor de `campanaSaliente`. La pausa de la prueba rechazada quita también el puntero `campanaSalienteEnCurso` en la misma transacción.
- **Condiciones (todas, o no sale nada).** La campaña es `prueba: true` (la escribe solo el script; un valor que no sea booleano deja la campaña cerrada), tiene EXACTAMENTE UN destinatario (en cualquier estado) y su número está en la lista. Si tiene más de uno, o el número no está, o la lista falta, está vacía o es ilegible (más de 5, repetidos, elementos que no son 8 a 15 dígitos), el servidor rechaza la campaña ENTERA: la deja `pausada` con `motivoPausa` `pruebaVariosDestinatarios`, `pruebaFueraDeLista` o `pruebaSinLista`, sin materializar ni omitir a nadie (los motivos no llevan teléfonos).
- **Qué levanta, solo para ese destinatario.** `reciente` (24 h), `sinConversacion`, y la ventana (`fueraDeVentana` y `sinFechaBase`); en el script, además, `prueba` (teléfono de prueba). **Qué sigue rigiendo:** `idInvalido`, `otraLinea`, `baja`, `noContactar`/`bloqueada`/`riesgoEn` (`marcas`), `repetido` y todos los topes y pausas (`porTanda`, `porDia`, `porReclamo`, mensajes en vuelo, pausa por errores y por «No»).
- **Sin conversación.** El mensaje se crea en `conversaciones/{id}/mensajes/{clave}` sin crear el documento padre: la confirmación (`confirmarSalida`) solo actualiza la conversación si existe, así que el servidor no necesita crearla. Consecuencia: si la persona responde Sí/No, la conversación nace en ese momento por la ingesta y no tiene `campanaEnviada` de esta campaña.
- **Una campaña real no cambia en nada.** Con `prueba` ausente o `false` rigen las 24 h, la ventana, `sinConversacion` y el teléfono de prueba aunque el número esté en la lista; la regla de «un solo destinatario» tampoco le aplica. Lo prueban `salida-campana.test.ts` («REAL…»), `salientes.test.ts` y `campana-saliente.test.ts`.
- **El script** aplica la misma lógica en `crear --solo-prueba` (`armarLista` con `excepcionPrueba`; el seco de `crear --solo-prueba` es el simulacro de la prueba: `simular` no admite `--solo-prueba`) para que sus cifras coincidan con el servidor, y sale con 2, con mensaje claro y sin mostrar el número, si el teléfono no está en la lista de la configuración.
- **Orden de despliegue.** (1) `pnpm functions:build` y desplegar las Functions con este cambio (hasta entonces el servidor sigue omitiendo `reciente` y `sinConversacion` aunque el script los deje pasar); (2) cargar la lista: `campana-saliente-config.mjs --tenant <t> --datos novuchat --telefonos-de-prueba entorno --aplicar --respaldo <ruta>` (el respaldo, fuera del repositorio y 0600, guarda el valor previo completo); (3) recién entonces `campana-saliente.mjs crear --solo-prueba --telefono-prueba <4 dígitos>`. Deshacer: restaurar el respaldo o dejar la lista vacía; sin lista ninguna prueba sale.

**La plantilla solo puede ser UTILITY (Andres, 27/11/2026: «no procederá si es marketing»).** `registrar-plantilla.mjs --uso campana` solo registra la categoría exactamente UTILITY (MARKETING, ausente o desconocida se rechazan); `plantillaDeCampanaValida` (servidor) y `plantillaCampanaValida` (script) lo exigen igual (prueba de paridad); `crear` y `autorizar-tanda` fallan con «la plantilla de campaña de la ruta no es UTILITY» sin escribir. El servidor lee la categoría VIGENTE de `rutasWhatsApp/{n}.plantillas.campana` en cada reclamo (no la copia `plantilla.categoria` que `crear` guarda en la campaña, que solo sirve a `estado`): una vez que la categoría registrada ya no es UTILITY, `materializarCampana` pausa la campaña ENTERA con `motivoPausa: 'plantillaNoUtility'`, quita el puntero en la misma transacción y no sale nada; si la plantilla falla por otra cosa, la campaña simplemente no sale. La plantilla se lee DENTRO de la transacción (`rutaSnap`) y de esa misma lectura salen el nombre y el idioma que se envían: un cambio entre la lectura de afuera y la transacción no materializa con la plantilla vieja. Se retiró la nota de «costo MARKETING».

**La reclasificación de Meta a MARKETING NO se detecta sola (ronda 5, 27/11/2026).** Nada escribe `plantillas.campana` al recibir `template_category_update`, y `registrar-plantilla.mjs` solo registra UTILITY: el servidor no puede enterarse por sí mismo. La detecta WhatsApp-Modular (relee la categoría y la calidad antes de cada tanda y revisa `pricing.category` de los acuses «delivered» después de cada una) y el operador la aplica con `registrar-plantilla.mjs --uso campana --degradar <MARKETING|AUTHENTICATION|OTRA>` (misma `--aplicar --respaldo` y misma confirmación de producción que el registro; cambia solo la categoría de la plantilla ya registrada y deja la auditoría `plantilla_degradada`, sin teléfonos) o se niega a autorizar la tanda siguiente. Tras degradar, el servidor pausa la campaña entera con `plantillaNoUtility` en el siguiente reclamo. **La compuerta completa, en orden:** (1) la prueba al teléfono de Andres (`crear --solo-prueba`) con revisión de la categoría COBRADA en el acuse; (2) relectura de categoría y calidad en Meta antes de cada tanda, informada a `autorizar-tanda` con `--calidad VERDE --categoria-confirmada UTILITY` (sin esa bandera, o con otro valor, se niega con código 5 y no escribe; la tanda guarda `categoriaConfirmada` y `categoriaConfirmadaEn`); (3) revisión de los acuses «delivered» después de cada tanda: si un acuse dice marketing no se autoriza la siguiente y se degrada la plantilla. Entre una tanda y la siguiente, la categoría que cobra Meta solo se conoce por esas revisiones; el sistema no la ve por su cuenta.

**La pausa por «No» es un límite del SERVIDOR (28/11/2026, revisión de Rearquitectura del PR #1164).** Antes solo vivía en el script (`autorizar-tanda`), es decir, valía mientras alguien lo corriera. Ahora `aplicarRespuestaDeCampana` (`bajas.ts`), dentro de LA MISMA transacción que registra la baja, suma `no` en la campaña (un «No» nuevo: un «No» repetido de la misma persona, `ya_baja`, no suma) y, si la campaña está `enCurso` y `no * 100 > pausaNoPct * (aceptados + inciertos)` con al menos `pausaMinimoEnviados` enviados, la deja `pausada` con `motivoPausa: 'no'` y quita el puntero `campanaSalienteEnCurso`. La cuenta es DESDE `baseDePausa` (`debePausarPorNo`, junto a `debePausar` en `salidaCampana.ts`; sin base legible, los acumulados, lo más estricto) y las lecturas (campaña, configuración, ruta) van antes de toda escritura. La misma revisión corre al confirmar un envío (`cambiosDeCampana`): un «No» llegado antes del mínimo cuenta cuando el denominador lo alcanza; la pausa por errores manda si ambas se cumplen. Declarado: sin configuración legible la campaña ni se pausa por «No» ni sale (cerrada); un «No» sin id de campaña válido da la baja y no cuenta en ninguna; con el comercio `suspendido` (`soloBaja`) no se toca la campaña (no sale nada de todos modos); un `incierto` anterior a la base que se resuelve después no resta (`contadoresDesdeLaBase`). Cada pausa del servidor (errores, «No», plantilla, prueba) quita el puntero en la misma transacción, solo si apunta a esa campaña: el reclamo siguiente da 0 sin leer la campaña (punto 2). Pruebas: `salida-campana.test.ts` («pausa por «No», en el servidor») y `salida-campana-logica.test.ts`.

**Compuertas DEL OPERADOR (viven en el script, no en el servidor).** Estas reglas no las hace cumplir el servidor: valen mientras la operación pase por `campana-saliente.mjs`, y quien escriba en Firestore directamente (o con otro script) las salta. (1) El **tope de 3 reanudaciones** por `errores` (`MAXIMO_REANUDACIONES_POR_ERRORES`) y la regla de «sin aceptados desde la reanudación anterior». (2) La **negativa de reanudar con mensajes en vuelo** en la tanda abierta. (3) **`--calidad VERDE`** y **`--categoria-confirmada UTILITY`**: las informa la sesión de WhatsApp tras releerlas en Meta; el servidor no las verifica (sí la categoría vigente de la ruta en cada reclamo). (4) Una tanda por botón: el servidor limita con `porTanda`, pero quien autoriza es el script. **Si un mensaje queda en `enviando` y su línea dejó de reclamar** (la línea cayó, se apagó el flujo de salida o se dio de baja): el servidor lo pasa a `incierto` por tiempo vencido SOLO cuando ESA MISMA línea vuelve a reclamar (el reclamo de otra línea lo ignora); mientras no reclame, la campaña tiene «en vuelo» >0 y `reanudar` y `cerrar-tanda` se niegan. Se resuelve a mano así: (a) `pausar --campana <id> --aplicar` (para que nada más salga; borra el puntero); (b) restablecer el reclamo de esa línea (reactivar la ruta o el flujo de salida) y esperar un reclamo: pasa a `incierto` y cuenta en `inciertos`; (c) si la línea no vuelve, informar a Andres: dejar el mensaje en `enviando` no se corrige desde el script ni se escribe a mano en producción sin su autorización; (d) con el en-vuelo en 0, `reanudar` y `cerrar-tanda` vuelven a funcionar.

**La lectura del miniCRM por n8n (rehecha el 29/11/2026: por EJECUCIÓN, sin webhook).** `simular` y `crear` (también en seco) leen la hoja con un flujo temporal en n8n. El 28/11 se les había puesto un webhook con IF y secreto por corrida; en el n8n real (v2.36.5) el POST al webhook devolvió 404 tras 4 s, así que se reemplazó por una lectura sin ningún endpoint expuesto: (a) el flujo temporal tiene solo un **Schedule Trigger** (cada minuto, `n8n-nodes-base.scheduleTrigger` 1.2) conectado al nodo `Leer`, el **nodo nativo de Google Sheets** (`n8n-nodes-base.googleSheets` 4.7, `authentication: 'serviceAccount'`, operación `read`, rango `A<fila de encabezados>:<última columna>`, FORMATTED_VALUE), el mismo tipo que usan en el flujo vivo «Leer IDs de la planilla» y «Buscar teléfono en planilla», con la credencial de cuenta de servicio del flujo vivo (un `httpRequest` con esa credencial falló en n8n real: la credencial de cuenta de servicio no declara los scopes de HTTP Request) y `saveDataSuccessExecution: 'all'`; (b) el script lo crea (`POST /workflows`), lo activa (`POST /workflows/{id}/activate`) y sondea `GET /executions?workflowId=<id>&includeData=true&limit=5` cada 5 s, máximo 150 s, hasta una ejecución con `status: success`; una ejecución con `error` o `crashed` falla con `n8n-ejecucion-con-error`, y antes de borrarla el script imprime UNA línea de diagnóstico con el nombre del nodo que falló y el mensaje de n8n, saneados (máximo 300 caracteres; URL -> `<url>`; 8 o más dígitos y tokens de 25 o más caracteres -> `…`; nunca datos de la hoja, cabeceras ni claves) y el tiempo agotado con `n8n-sin-ejecucion`; (c) toma los ítems de `data.resultData.runData['Leer'][0].data.main[0]` (uno por fila, con claves = TÍTULOS de columna; la primera fila del rango son los encabezados; sin ítems falla con `hoja-vacia`, y si el primero no trae algún título del mapa `crm`, con `encabezados`), **borra las ejecuciones del flujo** (`DELETE /executions/{id}`) siempre —también si el parseo falla— y desactiva y borra el flujo, en `finally` y ante Ctrl-C/SIGTERM (una segunda señal se ignora con aviso). Se mantienen: **`--leer-minicrm`** obligatoria (sin ella, salida 2) y, contra producción, **`--confirmo-produccion <tenant>` también en seco**; la **salida 6** si el `.env` de n8n (`ENV_FILE`) no coincide con el entorno de `--proyecto` (`N8N_ENTORNO=produccion|staging`; un proyecto de emulador solo admite un n8n de staging; hay que agregar `N8N_ENTORNO` al `.env` de cada entorno); el **sufijo único** del nombre del flujo temporal (`TEMPORAL lectura miniCRM campaña (borrar) <sufijo>`). **Costo de datos:** la hoja entera (teléfonos de contactos) queda en la ejecución guardada en n8n unos ~1 minuto, hasta que el script la borra; ya no hay endpoint que la sirva a terceros. **Si el script muere** (corte de luz, `kill -9`) puede quedar el flujo temporal vivo (leyendo la hoja cada minuto) y una ejecución con datos de contactos: en n8n, buscar el flujo por el nombre con el sufijo que el script imprimió, desactivarlo y borrarlo; borrar el flujo borra sus ejecuciones, pero conviene revisar «Executions» filtrando por ese flujo. **NO se probó contra un n8n real** (el cambio al nodo nativo tampoco, hasta que Andres autorice otra prueba): las pruebas usan un n8n de mentira y verifican por estructura que el flujo no tiene ningún nodo webhook. **Riesgos declarados, sin verificar hasta que Andres autorice una prueba:** (1) que el intervalo mínimo del Schedule (1 minuto) y el tiempo máximo de 150 s alcancen para la primera ejecución; (2) que n8n 2.36.5 guarde la ejecución con los datos (`includeData=true`) y los entregue como objeto o como texto JSON (se aceptan ambos; el formato `flatted` no se soporta); (3) la forma exacta de `runData` y del `status`; (4) que el nodo nativo entregue un ítem por fila con claves = títulos y que las celdas vacías finales no se omitan de forma que falte un título (se verifica solo el primer ítem). Alternativa mejor, pendiente: leer la planilla por la API de Sheets sin pasar por n8n.

**Topes y cifras.** Ninguna cifra vive en el código ni en el plan: `porTanda` 45, `porDia` 200, `porReclamo` 3, `ventanaDias` 60, `pausaErroresPct` 10, `pausaMinimoEnviados` 10 y `pausaNoPct` 25 se leen de `tenants/{t}/config/campanaSaliente` con `leerConfigCampana` (la validación del servidor, compilada). La pausa por errores la hace el servidor en `confirmarSalida` y también en el reclamo, cuando un mensaje pasa a `incierto` por tiempo vencido (misma decisión, `cambiosDeCampana`, con la configuración leída antes de escribir); la de «No» también la hace el servidor, al registrar la baja (y la revisa el script solo leyendo `pausada/no`; ver «La pausa por «No» es un límite del SERVIDOR»). **Tras `reanudar` y `autorizar-tanda` pueden salir hasta `porReclamo` mensajes antes de que el servidor evalúe de nuevo la pausa por errores** (la evaluación ocurre al confirmar el primer desenlace); el script lo avisa en ambos subcomandos. **Visibilidad (no cambia a quién se escribe):** una conversación sin `phoneNumberId` cuenta hoy como de esta línea (servidor y lista); `simular` y `crear` imprimen cuántos candidatos están en ese caso (`AVISO: destinatarios con conversación SIN línea`) para que se vea antes de enviar. Fila de topes: `limites.md`.

**Mensajes por conversación: 0** (la campaña sale como plantilla fuera de la conversación; cada entrega cuesta 0,0113 USD en UTILITY). Lo demuestran `pruebas/modulos/campanas/campana-saliente.test.ts` (el script no escribe ningún mensaje: solo destinatarios, tanda y puntero) y `pruebas/core/salida-campana.test.ts` (el servidor).

**La escritura de los resultados en el miniCRM (30/11/2026, PR-2 del plan «campaña → miniCRM»).** La hoja del chat muestra, por teléfono, la ÚLTIMA campaña: **O** fecha de envío, **P** resultado, **Q** fecha de respuesta, **R** nombre (el id de la campaña; cada campaña nueva reemplaza lo anterior, por eso `crear` deja O y Q vacías). Letras, títulos y TEXTOS son dato del tenant: salen del bloque `crm.campanaSaliente` del mapa (`--mapa-crm`), que agrega el módulo del chat; el script lo valida (`validarBloqueCampana`: letras exactamente O, P, Q, R; un texto por motivo de no envío) y **sin el bloque no escribe la hoja y lo dice**. (a) `armarLista` devuelve además `excluidos: [{telefono, motivo}]` (los conteos no cambian; nunca se imprimen). (b) `celdasDeCampana` (pura, en `salientes-logica.mjs`) traduce el estado de cada teléfono a sus cuatro celdas: en la lista → «Pendiente de envío»; excluido → «No enviado: <su motivo>»; enviado → fecha de envío y «Enviado: Sí/No/Sin respuesta» (con la fecha de respuesta si ya respondió); Meta lo rechazó → «No enviado: rechazado por Meta»; omitido por el servidor → «No enviado: omitido por el servidor». Fechas en hora de La Paz, `AAAA-MM-DD HH:MM`. (c) `crear --aplicar` escribe, DESPUÉS de Firestore, «Pendiente» o «No enviado: motivo» y el id; `cerrar-tanda --aplicar --leer-minicrm --mapa-crm … --flujo-versionado …` escribe los enviados de la tanda (con `respuesta` leída de `conversaciones/wa_<tel>.campanaRespuesta` si ya hay; «rechazado» si el mensaje quedó `estadoEnvio: 'rechazado'`) y los omitidos; un mensaje `incierto` no se toca y se avisa. Sin `--leer-minicrm` en `cerrar-tanda` no se escribe la hoja (y se dice). Mismas exigencias que la lectura: `--leer-minicrm` y, en producción, `--confirmo-produccion <tenant>`. (d) `escribirResultadosEnN8n` (`crearEscritorDeMiniCrmN8n`, en `miniCrm-n8n.mjs`) comparte con el lector el corredor del flujo temporal (flujo vivo por nombre, misma credencial `googleApi`, entorno, https, borrado de ejecuciones y flujo, Ctrl-C): **Schedule → Sheets read `A<fila>:R` → Code → Sheets update por `row_number`**. El nodo Code lleva el texto de `planDeEscritura` (la misma función que prueba la suite), empareja por teléfono EN la misma ejecución, actualiza **todas** las filas del teléfono, emite solo `row_number` y los cuatro títulos de O–R (**nunca A–N**) y no baja a «Pendiente» ni «Sin respuesta» una fila que ya tiene el «Sí»/«No» de ESTA campaña (el chat lo escribe al momento). Si falta un encabezado de la campaña en la hoja (hoy O3:Q3 con otros títulos y R3 vacío), no escribe nada: falla con `encabezados`. (e) **Falla de la hoja no revierte la campaña**: sale con **7** («campaña hecha, hoja no»), con el código saneado; no se repite el subcomando. **Costo de datos:** las celdas (teléfonos) van dentro del código del flujo temporal y quedan en la ejecución guardada ~1 minuto hasta el borrado, igual que la lectura. **Mensajes: 0.** Escrituras en la nube: 4 llamadas a n8n por escritura y las de Sheets (un update por fila). **NO se ejecutó contra n8n ni Google:** quedan sin verificar los parámetros del nodo Sheets 4.7 `update` (`autoMapInputData` con `row_number`, `locationDefine` con la fila de encabezados, `cellFormat: RAW`) y que el read entregue `row_number`; es el ensayo con botón de Andres, junto con renombrar O3:Q3, escribir R3 y escribir R con el id en las filas de la campaña del 30/11.

**Pruebas del módulo:** `celdas-campana.test.ts` (`excluidos`, `celdasDeCampana`, `validarBloqueCampana` y fechas, puras), `escritura-minicrm.test.ts` (n8n de mentira con una hoja simulada que ejecuta el nodo Code real: todas las filas del teléfono, otro teléfono intacto, A–N nunca, la respuesta del chat protegida, encabezados faltantes, sin bloque, credencial ambigua, entorno cruzado, limpieza) y `campana-saliente-hoja.test.ts` (el script con un doble de la hoja contra el emulador: `crear` y `cerrar-tanda`, sin bloque, sin bandera, falla de la hoja sin revertir, salida 7), `salientes.test.ts` (la lista, tandas y «No», puras), `minicrm-n8n.test.ts` (n8n de mentira: el flujo guarda la ejecución y no tiene nodo webhook, el sondeo de ejecuciones y su tiempo máximo, la ejecución con error y su diagnóstico saneado, la hoja vacía, que el nodo de lectura sea igual en tipo, versión y forma al del flujo vivo y de solo lectura, el borrado de la ejecución siempre, el entorno cruzado, el sufijo para borrar a mano, borrado ante fallo y ante SIGINT —y una segunda señal durante la limpieza se ignora con aviso «espere» en vez de matar el proceso—, `credencial-ambigua`, 0 o 2 flujos, encabezados, errores sin ids) y `campana-saliente.test.ts` (argumentos incluidas `--leer-minicrm` y la confirmación de producción en seco, simulacro sin escrituras, crear, una tanda por botón, cerrar, pausar, reanudar y estado, contra el emulador).

## Campañas en línea: la ficha vigente del anuncio (23/12/2026)

**Qué es.** Cuando el primer mensaje de un cliente trae `referral` con `source_type` `ad`, el flujo puede pedir al relé de envíos la ficha vigente de ese anuncio (`GET <relé>/v1/envio/anuncios/<source_id>`; contrato en la documentación del receptor del proyecto vecino, §2.11) y entregarla al modelo como dato. La campaña cambia en Meta y el asistente la toma sin republicar el flujo.

**Piezas comunes (incluidas, nunca copiadas).** `Flujos/src/modulos/campanas/ficha-del-anuncio.js` (pura, prefijo `fa`: qué id se pide, qué respuesta vale, saneado, bloque delimitado y `faConBloque`, que lo pone en el turno) y `Flujos/src/modulos/campanas/ficha-del-anuncio.mjs` (injerto de los dos nodos, `¿Pedir la ficha del anuncio?` y `Ficha del anuncio`, y `hallazgosDeLaFicha`).

**Reglas que hace cumplir el código, no el prompt.**
- La pregunta y la URL solo dejan pasar un id de 8 a 20 dígitos, cualquiera sea la expresión que entregue el flujo; plazo de 5 s (un flujo puede bajarlo con la opción `timeoutMs`; el chat de NovuChat usa 2 s porque lee la ficha antes de registrar el evento y su ráfaga espera 2,5 s); sin reintento; sin seguir redirecciones. `faIdAPedir` exige además `source_type` `ad`.
- La ficha vale solo con 200, versión 1 y el mismo id. Con 401, 404, 409, 429, 5xx o plazo vencido el turno sigue sin ficha, con el título y el texto del `referral` si vinieron.
- Es texto de un tercero: `faBloque` lo entrega en un bloque delimitado y serializado, con tope de 700 caracteres. **Del anuncio no sale ninguna cifra: el saneado quita todos los números**, y tampoco las palabras de promoción de esta lista, que reduce ruido y no es una barrera (otras formas, como «dos por uno» o «regalo», pasan; lo que frena un precio sin respaldo es el filtro de salida) (promo, promoción, promocional, descuento, rebaja, rebajado, oferta, liquidación, gratis, gratuito y cuotas, en singular o plural; «promotor» u «ofertante» se conservan), además de los signos de moneda y de porcentaje, las abreviaturas de moneda, las palabras que parezcan enlace o contacto, los invisibles y los delimitadores. Se pierden con eso fechas, tallas y «2x1». Nunca pasan los nombres internos de campaña, conjunto o anuncio, ni el enlace.
- El nodo `Ficha del anuncio` solo puede ser un GET a esa ruta con una credencial del relé («AAB1 envío · <alias>»): `hallazgosDeLaFicha` compara los dos nodos completos con los canónicos, sus conexiones y que sus nombres sean únicos, y ningún otro nodo puede usar esa ruta. La credencial misma la usan legítimamente también los nodos de envío por el relé.

**Lo que cumple el cableado de cada flujo** (el injerto no lo garantiza).
- Pedir la ficha una vez por anuncio y conversación, con `faIdAPedir`.
- Ponerla en el mensaje del turno con `faBloque`, nunca en el mensaje de sistema, y sin que su contenido dispare herramientas ni acciones. `faConBloque(cuerpo, encendido, entrada, respuesta)` lo hace en un cuerpo de la forma `contents[].parts[]`: inserta el bloque en la última entrada de usuario **después del mensaje del cliente** (la parte 0 sigue siendo su mensaje; el bloque es la parte 1). Con la opción apagada, sin anuncio, sin texto útil o con un cuerpo de otra forma, lo devuelve igual.
- Los nodos posteriores leen los datos del turno y la respuesta por nombre de nodo (por la rama «sí» el item que les llega es la respuesta HTTP), y la respuesta solo a través de `faDeLaRespuesta`.

**Desvío de la regla 8 del contrato del relé.** Ante un 429 no se reintenta: el `Retry-After` puede superar el turno. Se sigue con el `referral`.

**Encendido por comercio, como dato; apagado por omisión.** Apagado, el flujo armado es idéntico. Encender un comercio pide: su clave de envío y su permiso de lectura de anuncios (los da la sesión de WhatsApp-Modular con botón de Andres), el dato `fichaDelAnuncio` y el nombre de su credencial, y publicar su flujo.

**Mensajes por conversación: 0.** Una lectura HTTP interna por conversación que empieza desde un anuncio. Pruebas: `admin/pruebas/modulos/campanas/ficha-del-anuncio.test.ts`.

**Estado al 23/12/2026.** Cableada en el JSON versionado de Walisuma (opción `fichaDelAnuncio` del armador de `venta-digital`, solo en la variante de producción), **sin publicar y sin probar con un anuncio real**; el tope de nodos (82) queda pendiente de la autorización de Andres. Límites de ese cableado: el modelo no ve la ficha cuando el turno lo decide el código (`anunciosMeta`, campañas por titular, mensaje genérico que sale por las piezas destacadas); la consulta corre en cada turno con un anuncio, antes de decidir; y en una ráfaga la ficha vale solo para el `referral` del texto que responde. El Chat de NovuChat lleva una implementación propia equivalente.

**Estado al 24/12/2026: Casa Bermejo conectado, sin publicar.** El mismo cableado está en el JSON versionado de Casa Bermejo (opción `fichaDelAnuncio`, solo producción; 81 → 83 nodos, tope autorizado por Andres por botón el 24/12/2026; 0 mensajes por conversación). «Decidir turno» usa `faConBloque` en la llamada de la conversación; la llamada que solo lleva la nota de un carrito del catálogo web no lleva ficha. El turno que decide el código (campaña por Ad ID, catálogo por código, atajos) no la usa. Falta el alias y la llave del relé del comercio, publicar y probar con un anuncio real.

**`--publicable` con la ficha.** La lista `RELE_BASES_PERMITIDAS` se lee solo del entorno del proceso: se exporta antes de correr el comando. `scripts/preparar-import.sh`, al preparar el JSON, da prioridad al `.env` del cliente sobre el entorno; el comportamiento de `--publicable` no cambió.

