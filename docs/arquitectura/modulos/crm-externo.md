# Módulo `crm-externo`: aviso firmado de NovuChat hacia el CRM propio

Versión 1 (PR 1, 21/12/2026) con el emisor desplegable y la réplica del miniCRM (26/12/2026). Interruptor: `crm-externo`
en `tenants/{t}.modulos`. Sin dependencias (`dependeDe: []`), Functions propias `emitirEventoCrm` y `abrirCrmExterno`, 0 mensajes de WhatsApp
por conversación. **Apagado por omisión:** sin el módulo y sin destino no cambia nada en ningún comercio.

> **Orden para encender.** (1) secreto `CRM_SALIDA_CLAVES` creado ANTES de fusionar (staging) y antes de la etiqueta
> (producción); (2) despliegue; (3) `--url-base`, clave del comercio en el secreto y REDESPLIEGUE; (4) alta del destino
> y de la planilla; (5) recién entonces `aplicar-modulos-tenant.mjs --acepto-diferencias crm-externo`.

## Qué hace

Cuando el comercio tiene el módulo, la ingesta anota en `tenants/{t}/salidaCrm/{eventId}`, DENTRO de su
transacción (`tx.set(..., { merge: true })`, sin red nueva), los eventos que el turno produjo. Un
emisor (`emisor.ts`, `procesarEventoCrm`) los firma y los envía al CRM. Lo invoca `emitirEventoCrm`
(`disparador.ts`, `onDocumentCreated`).

## Contrato de eventos (`alTurno.ts`, puro)

| Tipo | Condición | Ancla del `eventId` | Campos |
|---|---|---|---|
| `contact.seen` | turno contado, entrante, conversación nueva | inicio de la conversación | `fuente` (`meta_ad` si viene de anuncio, si no `whatsapp`), `adId` si es anuncio |
| `consent.updated` (no contactar) | turno contado, evento `no_contactar` y **pedido del cliente** (o no se puede saber; ver abajo) | `nc:` + id de Meta | `noContactar: true` |
| `consent.updated` (permiso) | SOLO turno contado, respuesta «sí» con resultado `respuesta` | `si:` + envío de campaña | `optInMarketing: true` |
| `consent.updated` (baja) | CUALQUIER rama, respuesta «no» de campaña con resultado `baja` | `no:` + envío de campaña | `optInMarketing: false` |
| `handoff.requested` | turno contado con aviso de uso extendido | `op:` + inicio de la conversación | `motivo: uso_extendido` |

El `eventId` es el SHA-256 de `tenant|tipo|teléfono|ancla`: determinista (un reintento de Meta no duplica). Es un
seudónimo del teléfono, no una protección, así que solo nombra el documento: el `event_id` que viaja es `idEnvio`, al azar,
guardado al reservar y repetido en todo reintento (lo intentado antes del 28/12/2026 conserva el del documento). Sin `idMeta` ni campaña, el ancla es el inicio de la conversación; si tampoco hay, no se emite.

**Permiso de marketing (decisión de Andres, 27/12/2026).** Un «sí» de campaña en un turno contado genera
`consent.updated` con `opt_in_marketing: true`; `lead.synced` nunca lo lleva. Justo antes de enviarlo se releen
`bajas/wa_<tel>` y la conversación: con baja, «no contactar» o `riesgoEn` vigentes no sale (`superado`, no cuenta como
consentimiento perdido). Caduca a las 24 h; las bajas insisten hasta 6 días. Los `retenido` antiguos no se reviven.

Todo evento lleva `nombre` (nombre de perfil de WhatsApp, saneado, hasta 160) si existe. La baja
protege a la persona y viaja en toda rama. La protección de la conversación y el texto del cliente nunca entran.

## «No contactar»: pedido del cliente o pase a una persona (`pedidoDeBaja.ts`, `noContactar.ts`; decisión de Andres, 28/12/2026)

`conversaciones/{id}.noContactar` se enciende por las dos cosas y frena seguimientos, campañas, rescates y «Retomar». **Eso
no cambió.** El CRM lee `no_contactar` como un pedido del cliente, así que solo lo recibe si lo fue. Cuando consta que NO
hubo pedido, la ingesta escribe al lado `noContactarSinPedido: true`; sin esa marca se entiende que sí. **La duda conserva.**

Ningún flujo manda el motivo; lo deduce el servidor, sin republicar nada:

| Reporte con `no_contactar` | Qué se decide |
|---|---|
| Entrante de texto | Es un pedido si el texto coincide con la expresión de baja de los flujos (copia literal, igualdad exigida por prueba) o con la amplia de los flujos anteriores. Si el texto no lo trae, no sale nada |
| Entrante de otro tipo (su contenido no se reporta) | No se puede saber: se conserva |
| Saliente | Es un pase a una persona solo si en los últimos 10 minutos se ve algún mensaje del cliente, todos traen su contenido (texto o una opción elegida), ninguno de los últimos 20 mensajes pudo ser un pedido (la red amplia) y el saliente no confirma una baja. En otro caso se conserva |

- Un pase nunca tapa un pedido anterior ni una marca puesta a mano. Un pedido posterior quita `noContactarSinPedido`.
- **La red amplia (`pudoPedirBaja`)** reconoce pedidos con otras palabras y se usa solo para conservar. Se mide con
  `corpus-de-pedidos.ts`: ve los 127 pedidos inventados, con y sin tildes, y de 80 mensajes corrientes conserva 6 de más.
  Antes de ajustarla, de frases que no conocía vio 68 de 70, 21 de 30 y 14 de 20: una redacción nueva puede escaparse.
- Con la marca ya puesta, un texto del cliente que la red reconoce la quita, aunque el flujo no lo haya marcado.
- **La persona del comercio** ve en Conversaciones que la casilla se encendió por un pase a recepción y tiene el botón «El
  cliente lo pidió». Ese botón, y todo cambio de la casilla, quitan `noContactarSinPedido` en la misma escritura. Las reglas
  solo le dejan quitarla: no puede crearla ni ponerla en `true`. El CRM se entera en la pasada horaria, si tiene fila.
- **Límites conocidos:** la red amplia no es exhaustiva; un pedido hecho en un contenido que no se reporta DESPUÉS del pase no
  se ve (la persona que lo atiende tiene el botón); y un entrante de texto que ya llega marcado se decide solo con la
  expresión de baja, sin la red amplia.
- **Lo que pasó a una persona ANTES de separar las causas (28/12/2026), o antes de encender el módulo, se ve como baja en el
  CRM.** Con el módulo apagado la ingesta no anota la causa, y la duda conserva: al encenderlo, la primera pasada manda
  `no_contactar: true` de todas las conversaciones ya marcadas. Antes de encenderlo conviene correr `contar-no-contactar.mjs`
  (solo lectura, solo números, la misma red amplia), que dice cuántas caen en cada caso, y avisarlo al comercio. Al separar una
  que ya se envió, la réplica manda UN `no_contactar: false` por fila y nada más; las que no tienen fila no se desdicen.

## Cuerpo y firma (`contrato.ts`)

Cuerpo JSON con claves en orden fijo: `event_id`, `event_type`, `occurred_at` (ISO), `contact` (`phone_e164`,
`full_name`, `source`, `referral_data`, `opt_in_marketing`, `no_contactar`) y `metadata` (`motivo`). Firma
HMAC-SHA256 hexadecimal con prefijo `sha256=` sobre `${timestamp}.${cuerpo}`. Cabeceras `X-NovuChat-Key-Id`,
`X-NovuChat-Timestamp` (segundos) y `X-NovuChat-Signature`. Tiempo máximo de 5 s; no se siguen redirecciones.

## Dónde vive cada dato

- `tenants/{t}/salidaCrm/{eventId}`: la bandeja (teléfono y nombre; TTL de 7 días en `vence`). La escribe la ingesta, en su transacción. No lleva `estado` al nacer: lo agrega el emisor al procesarla. Cerrada a todo cliente.
- `tenants/{t}/crmExterno/destino`: `{ keyId, activo }`. Fuera de `config/` (que lee todo miembro). Cerrado. Lo escribe el script de alta.
- `crmClaves/{keyId}`: quién es dueño de cada clave. Cerrada. La escribe el script de alta.
- `plataforma/crmExterno`: `{ urlBase, urlWeb?, retiroActivo, retiroDia?, retiroHora?, conteosDeRetiro? }`, la dirección del CRM, el interruptor y el horario del retiro, y sus totales. La lee solo el propietario; ningún cliente la escribe. Nunca en el repositorio. La escribe el script de alta (`--url-base`; contra producción exige `--confirmo-produccion crm-externo-url`).
- `tenants/{t}/crmExterno/destino` admite además `telefonosExcluidos` (teléfonos de prueba: nunca salen).
- `tenants/{t}/retirosCrm/{huella}`: un pedido de retiro, `{ eventId, estado, pedidoEn, saleEn, telefono?, intentos?, ultimoCodigo? }`. El teléfono está solo mientras sigue pendiente; el resto queda para siempre: es lo que impide volver a copiarlo. Cerrada a todo cliente, también al propietario.
- `tenants/{t}/crmExterno/copiados`: `{ datos, hasta, enVuelo? }`, huellas cortas de los contactos que pudieron llegar al CRM. Cerrado.
- `tenants/{t}/crmExterno/planilla`: el mapa de columnas para la réplica. Sin la columna `equipo.diagnostico`.
- `tenants/{t}/crmExterno/replica`: `{ datos, revBase, falsoEn, conteos, fallasSeguidas, ultimoCodigo, consentimientosSinEntregar }`. `datos` es un texto JSON `ref -> { r, h, n?, p?, i?, e?, x?, f?, k?, s? }` (revisión, huella, cuándo se envió «no contactar», huella del teléfono, envío incierto, alguna vez enviada, rechazada, falló, fallas seguidas, el CRM ya no la guarda); `conteos` son solo números (`sin_id`, `sin_telefono`, `excluidas`, `riesgo`, `repetidas`, `tope_de_filas`). Sin teléfonos ni nombres a la vista, pero las huellas (aquí, en `copiados` y en `retirosCrm`) son seudónimos: quien conozca un teléfono puede recalcularlas, así que se tratan como datos personales. Cerrados como el resto.
- El script es `scripts/modulos/crm-externo/alta-crm-externo.mjs` (seco por omisión; modos destino, `--planilla`, `--url-base`, `--retiro`, `--lote`, `--revertir`). CEAMI se rechaza en el alta y también al resolver el destino. `--revertir` borra destino, clave, planilla y `replica`, de la que solo conserva `revBase`. Nunca escribe `salidaCrm`. Al cambiar la `keyId` de un comercio borra, en la misma transacción, la clave anterior de ESE comercio.
- Secreto único `CRM_SALIDA_CLAVES`: JSON `keyId -> clave de webhook` (la misma `keyId` del alta: no hay alias que pueda cruzar las claves de dos comercios) y `acceso:<tenant> -> { keyId, clave, portal }` para «Abrir CRM», con otra clave. Lo carga `scripts/nube-crm-claves.sh` (la clave se pide por entrada estándar o sin eco; nunca como argumento).

## Estados del evento

`enviado` (2xx), `duplicado` (200 `duplicate_ignored`), `rechazado` (3xx, 401 con su motivo, otro 4xx, destino
privado), `caducado` (más de 24 h; un `consent.updated`, más de 6 días), `sin_destino`, `clave_ajena`, `sin_secreto`,
`superado` (permiso con una baja o marca de riesgo vigentes), `excluido` (teléfono de prueba, o conversación con `riesgoEn` salvo
la baja, que sale sin motivo). 429, 5xx, DNS que no resuelve, error de red o tiempo agotado suman `intentos`, dejan
`porReintentar` y los toma la pasada horaria; en un `consent.updated` también 401, 403 y la falta de secreto. Un
consentimiento que termina sin entregarse suma `consentimientosSinEntregar` y registra `consentimiento_sin_entregar`.
La pasada toma además los eventos sin `estado` de entre 5 minutos y 26 horas de creados (por `vence`). Un 5xx de un evento
no frena a los de atrás (se detiene tras cinco seguidos); 429 y red sí. El disparador NO usa `retry: true`: el despliegue
no interactivo exigiría `--force`. Antes de enviar, una transacción reserva el evento (`reservadoHasta`, 60 s). La demora de
un reintento es de hasta una hora.

## Réplica del miniCRM (`replicar.ts`, `planilla.ts`, `hoja.ts`)

Cuelga de `reconciliarEditoresCrm` (cada hora, minuto 17; la une `ganchos.ts`), después de la reconciliación de editores.
Lee la hoja con la cuenta `crm-<tenant>` y el alcance `spreadsheets.readonly`: primero la fila de encabezados y, solo si
coincide letra por letra, las filas. Envía `lead.synced` por cada fila nueva o cambiada.

| Campo | Contenido |
|---|---|
| `event_id` | sha256(tenant, `lead.synced`, `external_ref`, rev, huella) |
| `contact` | `phone_e164`, `full_name`, `company`, `source` (cerrado, ver abajo), `no_contactar` (`true`; `false` una sola vez si se quitó la marca después de enviada). Nunca un permiso de marketing (ese viaja solo en `consent.updated`) |
| `row` | `external_ref` (sha256 de tenant, ID y teléfono), `stage`, `amount` y `currency` (solo `BOB` o `USD`; si no, `fields.valor` como texto), `created_at`, `last_interaction_at`, `fields.*` (claves en `snake_case`) |
| `summary` | el resumen de la hoja |

### Reglas que exige el receptor (27/12/2026)

La prueba `contrato-receptor.test.ts` valida los eventos armados desde los seis mapas versionados contra una copia mínima del
esquema del receptor (`esquema-receptor.ts`).

- **Origen:** el receptor solo admite `whatsapp`, `meta_ad`, `referral`, `manual` o `import`. NovuChat manda `meta_ad` si el
  texto de la hoja habla de un anuncio de Meta, `whatsapp` si habla de WhatsApp o del chatbot, y **ningún `source`** en otro
  caso. El texto original va siempre en `fields.origen`.
- **Claves de `fields`:** el nombre interno pasa a `snake_case` solo al armar el evento (`quePidio` es `que_pidio`,
  `campana_fechaEnvio` es `campana_fecha_envio`). La configuración guardada no cambia; dos columnas que darían la misma
  clave invalidan la planilla.
- **Fecha ilegible:** la celda no se pierde; viaja como `fields.fecha` o `fields.ultima_interaccion`. Son claves de reserva:
  el alta del CRM no las declara, así que se guardan sin rótulo.
- **Etapa vigente en otra columna:** el archivo de datos puede declarar, FUERA del bloque `crm` (que se inyecta en el flujo),
  `crmExterno.campoDeEtapa` con el nombre de una columna del mapa. `row.stage` sale de ella (vacía: no se manda etapa), la de
  ingreso va en `fields.etapa_inicial` y la columna elegida no se repite en `fields`.
  Un nombre que no es una columna, o una clave desconocida en `crmExterno`, hace fallar el alta. Cambiar la declaración exige
  volver a correr el alta con `--planilla`.
- **Moneda:** `Bs` o `BOB` viajan como `BOB`; `$us`, `US$` o `USD`, como `USD`. Con cualquier otra declarada, el valor va en
  `fields.valor` como texto seguido de la moneda, sin convertir.
- **Valor del comercio interno de NovuChat:** la columna se titula «Valor Estimado ($)» y no hay moneda declarada, así que el
  valor viaja como texto en `fields.valor`. El signo `$` del título no dice si son dólares o bolivianos: no se declara
  `config/crm.moneda` mientras el equipo no lo confirme.
- **Longitudes:** el receptor cuenta unidades UTF-16. El recorte, sin partir un emoji, se aplica solo a lo que viaja en el evento.
- **Celdas vaciadas:** un campo vacío se omite del evento, y el CRM conserva el valor anterior.

- **Bajas:** `no_contactar` sale si lo dice la hoja, `tenants/{t}/bajas` o `conversaciones.noContactar == true` sin
  `noContactarSinPedido` (se leen solo esos documentos). Va dentro de la huella: una baja posterior reenvía la fila.
- **Riesgo, por teléfono:** si cualquier fila de un teléfono está marcada, o su conversación lo está, ninguna fila suya sale
  y nunca sale un `false`. Antes de cada envío se releen la conversación y la baja.
- **Cuándo el CRM «ya sabe» de una baja:** antes de todo `no_contactar: false` se guarda `falsoEn[huella del teléfono]`
  con el instante del envío. El CRM «ya sabe» solo por un evento `enviado` o `duplicado`, o por un `true` de fila
  confirmado y no descartado por repetido, posteriores a ese instante; ante la duda se vuelve a decir `true`.
- **Bajas que la fila no puede llevar:** si el CRM pudo recibir el contacto y todavía no sabe de la baja, sale un
  `consent.updated` común, por la bandeja. Si ese evento termina rechazado o caducado, o se abandona, se suma a
  `consentimientosSinEntregar` cuando corresponde y la pasada siguiente lo vuelve a decir con otro evento.
- **Fila repetida** (mismo ID y teléfono): vale solo la última.
- **Orden:** delante las filas cuyo «no contactar» cambió, que conservan la prioridad en sus dos primeras fallas; al final
  las demás que fallaron (5xx, corte o espera agotada). En la bandeja, primero las bajas con menos de tres intentos y
  después todo por intentos: una baja que siempre falla pasa atrás y no deja sin salir a los demás eventos.
- **Marca puesta y quitada entre dos pasadas:** si salió por un evento de la bandeja, la pasada manda el `false` y anota
  `desdicho` en el evento. Antes de todo `false` se releen la baja y la conversación.
- **Nombre de la hoja:** el alta exige `--hoja` si el mapa no lo declara o trae un marcador.
- **No salen:** `equipo.diagnostico` (ni se pide a la hoja), teléfonos de `telefonosExcluidos`, contactos con `riesgoEn` en
  su conversación, filas con marca de riesgo (la frase de campaña del mapa, o «riesgo» en etapa, estado, clasificación,
  calificación, derivación, próxima acción o notas del equipo) y filas sin ID o sin teléfono con código de país. El motivo no se registra.
- **Límites:** 150 envíos por comercio y pasada, 400 ms entre envíos, 300 s de pasada (la Function tiene 540), repartidos
  entre los comercios que faltan; el primero rota cada hora. Con seis comercios y 0,7 s por envío entran unas 70 filas por
  comercio y pasada en la carga inicial; en el peor caso (5 s por envío), unas 9. Lo demás sigue en la pasada siguiente.
- **Errores:** 429, red, DNS, 401, 403 y 3xx detienen a ese comercio. Un 5xx salta la fila y sigue (se detiene tras cinco
  seguidos; las que fallaron van al final). Otro 4xx marca la fila y la insiste a las 24 h; cinco rechazos seguidos detienen
  al comercio. Cuenta como falla toda pasada sin avanzar o con alguna fila atascada; a la tercera se registra
  `replica_fallando` (solo en los registros: no hay aviso a una persona).
- **Envío incierto:** tras un 5xx, un corte o una espera agotada la fila se reenvía con otra revisión aunque haya vuelto al
  contenido anterior (A, B perdida, A).
- **Tamaño:** cada respuesta de Google se mide mientras llega, hasta 8 MiB (`hoja_demasiado_grande`); 5000 filas, y al
  llegar se registra `tope_de_filas`.
- **Depuración:** tras una lectura completa sin errores se olvidan las marcas de filas que ya no están (salvo las que tienen
  un «no contactar» enviado). `revBase` hace que una fila que vuelve no repita `event_id`; la tarjeta es la misma porque
  `external_ref` no cambia.
- **Límites conocidos:** si el proceso muere antes de guardar las marcas, el CRM puede quedar con un valor intermedio hasta
  el cambio siguiente de esa fila; el evento de la bandeja vive 7 días, así que un `false` que no pueda salir en ese plazo
  se pierde; tras `--revertir` no se sabe qué filas tenía el CRM; un teléfono sin fila en la hoja con la marca puesta y
  quitada entre dos pasadas no se desdice; borrar una fila de la hoja (o marcarla en riesgo después de enviada) no borra la tarjeta en el CRM;
  una fila excluida no lleva su baja en la réplica (solo por el evento `consent.updated`); si la pasada se corta
  a mitad se pueden repetir o perder las marcas de las últimas diez filas; un evento sin `estado` de más de 26 horas no se
  retoma; una fila quitada de la hoja (y por eso olvidada) que vuelve y ya no puede salir antes de reenviarse no lleva
  la baja.

## Retiro de contactos (`retiros.ts`, 28/12/2026)

**Apagado por omisión** (`plataforma/crmExterno.retiroActivo`). **Orden de encendido: (1) el CRM completo y publicado; (2)
`simular-retiros.mjs`; (3) este interruptor** (`alta-crm-externo.mjs --retiro encender`; contra producción, `--confirmo-produccion
crm-externo-retiro`). Apagado no se envía, no se anota y no se junta nada; lo ya retirado se sigue respetando.

Evento `contact.withdrawn` por el mismo webhook y la misma firma: `{ event_id, event_type, occurred_at, contact: { phone_e164 } }`,
sin motivo ni nombre. El CRM borra el contacto y desde entonces ignora lo que llegue de él.

- **De dónde sale un retiro:** de las reglas de protección de datos o de un pedido.
- **El contacto deja de copiarse de inmediato** y no vuelve a salir, ni por filas ni por eventos. No hay vuelta atrás.
- **Lote semanal, para agrupar envíos.** El retiro queda pendiente hasta el próximo lote: martes a las 04:00 de La Paz por omisión
  (`retiroDia`, 0 es domingo, y `retiroHora` en `plataforma/crmExterno`; `alta-crm-externo.mjs --lote <dia>-<HH>`). Sale en la
  primera pasada desde esa hora, en orden mezclado y con el mismo `occurred_at`, que es la hora del lote. Lo que falla sigue en la
  pasada de la hora siguiente. Cada pedido guarda su `saleEn`: cambiar el horario vale para los nuevos.
- **Una baja no espera al lote:** si consta que el contacto está copiado y su retiro espera, sale como cualquier otra, una vez y
  con la forma del teléfono que el CRM ya tiene. Es lo único que sale. Desde la hora del lote no sale nada más.
- **Si no consta que se haya copiado, no se envía nada**, tampoco su baja: se cuenta en `conteosDeRetiro.bajasSinConstancia`, sin
  decir de quién.
- **Qué cuenta como copiado:** una fila o un evento que llegó o pudo llegar. Las huellas se guardan en `crmExterno/copiados`,
  porque la bandeja vence a los 7 días. Antes de enviar la primera fila de un contacto se anota en `enVuelo`; y un evento con una
  reserva vencida se marca `pudoLlegar`: si el proceso muere entre enviar y guardar, no se pierde la constancia.
  Un 401, 403 o 429 no cuenta (`noLlego`), salvo un envío previo de resultado incierto.
- **El teléfono es el mismo que se copió.** En un móvil de Argentina la hoja puede traerlo sin el 9 y la conversación con él: se
  retira cada forma que se haya copiado, y ninguna de las dos vuelve a salir.
- **`event_id`:** al azar, se guarda antes de enviar y todo reintento lo repite.
- **Hecho** es solo un 200 con `withdrawn` o `duplicate_ignored`; ahí se borra el teléfono del pedido. Todo lo demás, también un
  400 (el CRM aún no entiende el evento), lo deja pendiente.
- Van delante de la bandeja y de la hoja, hasta 40 por comercio y pasada, primero los que menos fallaron. Un fallo no frena a los
  demás ni a las filas; tras cinco seguidos, o un 401, 403, 429 o 3xx, esperan a la pasada siguiente. Un pendiente malformado se
  salta y se cuenta (`pendiente_malformado`).
- **`suppressed_ignored`** (200 a una fila o un evento de un contacto que el CRM ya no guarda): atendido, no se reintenta.
- **Los conteos son de toda la plataforma**, nunca de un comercio: una línea del registro por pasada y
  `plataforma/crmExterno.conteosDeRetiro` (`enviados`, `sinBorrar`, `porCodigo`, `bajasSinConstancia`, `fallasSeguidas`). Con tres
  pasadas seguidas con fallas se registra `retiros_fallando`.
- **Pendientes de más de 10 días:** cada pasada mira los de todos los comercios, también los desconectados, sin el módulo o con el
  interruptor apagado. Registra `retiros_viejos` y deja un aviso por día en el resumen diario por correo, con la cantidad. No borra
  el teléfono: es lo único que permite completar el retiro.

**A pedido:** `scripts/modulos/crm-externo/retirar-contacto.mjs --proyecto <id> --tenant <id> --cuando <proxima|lote>`. Simula por
omisión; escribir exige `--aplicar --confirmo-comercio <tenant>`. `proxima` sale en la próxima pasada horaria (y adelanta uno que
esperaba su lote); `lote`, con los demás. El teléfono nunca es un argumento: se pide dos veces sin eco, o se da con
`--archivo-telefono` (archivo propio, permisos 600, fuera del repositorio). No lo imprime, y responde lo mismo conste o no un
retiro anterior. No llama al CRM: «pedido» no es «retirado».

**Antes de encender:** `scripts/modulos/crm-externo/simular-retiros.mjs --proyecto <id> [--tenant <id>]`, solo lectura y solo
cantidades. Dice cuántos retiraría el lote y cuántos, a lo sumo, habría que pedir con el script. No lee la hoja: los que todavía
tengan su fila también los retira el lote.

**Desconectar:** `--revertir` se niega si quedan retiros pendientes, salvo `--confirmo-pendientes <cuántos>`. Conserva siempre los
retiros y `copiados`. No toca «Abrir CRM». La baja completa de un comercio, en este orden:
1. `acceso-consola.mjs --tenant <tenant> --acceso apagar`: deja `accesoConsola: false`, en el acto.
2. `alta-crm-externo.mjs --revertir --tenant <tenant>`.
3. Revocar en el CRM las claves del comercio, la de webhook y la de tickets.
4. `nube-crm-claves.sh --quitar-acceso <tenant>` y `--quitar-key-id <keyId>`, y desplegar.

**Límites:** entre el pedido y el lote (hasta 7 días) el CRM conserva el contacto; solo le llega su baja, si la hay. Si el lote ya
venció y el CRM no responde, la baja tampoco sale: la reemplaza el retiro, que se repite cada hora. Un contacto copiado antes de encender el interruptor se reconoce por su fila en la hoja o por la bandeja de los
últimos 7 días; si no está en ninguna, se retira con el script. `copiados` admite 50 000 contactos por comercio (al tope registra
`copiados_al_tope`); la bandeja se junta de a 1000 eventos por pasada (`cosecha_al_tope`). La hoja no cambia: el retiro es
solo del CRM. `external_ref` y el `event_id` de `lead.synced` siguen siendo huellas sin clave.

## «Abrir CRM» desde la consola (`acceso.ts`, `abrirCrm.ts`, 28/12/2026)

**Apagado por omisión, por comercio.** `abrirCrmExterno({ tenantId })` devuelve `{ direccion }`: la web del CRM con un permiso de
un solo uso que dura 60 s, `/p/<portal>#ticket=<keyId>.<claims>.<firma>`. El contrato es del CRM; `verificador-de-tickets.ts`
(pruebas) transcribe su validación. No depende de que el módulo esté en `tenants.modulos`: tiene su propio interruptor.

| Qué exige | De dónde sale |
|---|---|
| Administrador de ESE comercio, con contraseña y correo verificado. Operador, otro comercio, propietario y soporte: no. Una cuenta propietaria que además es administradora de ese comercio entra si inició sesión con contraseña; con Google, no | token, y otra vez la cuenta en Auth (rol, habilitada, sesiones vigentes, correo) |
| Comercio `activo` y no excluido | `tenants/{t}` |
| `accesoConsola === true` | `tenants/{t}/enlaces/crm-externo`: lo lee solo su administrador, no lo escribe ningún cliente |
| Dirección web, solo https | `plataforma/crmExterno.urlWeb` (no es `urlBase`, la de los avisos) |
| Clave de tickets, `keyId` y portal | `CRM_SALIDA_CLAVES`, entrada `acceso:<tenant>` |
| Hasta 20 por hora del reloj, persona y comercio | `tenants/{t}/crmExterno/apertura_{uid}` |

- **Errores:** `unauthenticated`, `invalid-argument`, `permission-denied`, `failed-precondition` (apagado o comercio no activo),
  `unavailable` (falta la clave, el portal o la dirección, o un servicio no respondió) y `resource-exhausted`. El mensaje no dice qué
  falta; el registro sí, con un código (`sin_acceso`, `sin_direccion`…).
- **El ticket, el portal y la dirección** van solo en la respuesta: nunca a registros, Firestore ni parámetros de consulta. La
  auditoría (`crm_externo_abierto`) lleva uid, rol y hora, en la misma transacción que el contador.
- **Por qué no hay un secreto nuevo.** Declarar un `defineSecret` que no existe hace fallar el despliegue de TODAS las Functions, en
  staging y en producción. La entrada va en el secreto que ya existe, con los permisos que ya tiene. El objeto y los dos puntos de
  `acceso:` la hacen invisible para el lector de claves de webhook. La clave sigue siendo PROPIA: el script y el servidor rechazan
  una que sea de un webhook o de otro comercio. Costo de la decisión: las tres Functions del módulo pueden leer las dos claves; ya
  compartían la cuenta `sa-functions`.
- **Orden para encender un comercio:** (1) el CRM genera la clave de tickets y el enlace privado; (2) `nube-crm-claves.sh
  --agregar-acceso <tenant> --key-id-ticket <keyId>`; (3) desplegar: las Functions fijan la versión del secreto al desplegarse, así que
  cargar la clave antes de la etiqueta evita un segundo despliegue; (4) `acceso-consola.mjs --url-web <url>`, una sola vez; (5)
  `acceso-consola.mjs --tenant <tenant> --acceso encender`. Si Google responde 403, `nube-visor.sh --servicio abrircrmexterno`.
- **Apagar:** `acceso-consola.mjs --tenant <tenant> --acceso apagar`. Vale en el acto, sin desplegar, pero no cierra una sesión ya
  abierta en el CRM (hasta 1 hora). `alta-crm-externo.mjs --revertir` no lo apaga: es el primer paso de la baja (arriba, «Desconectar»).
- **Rotar la clave o el enlace, en este orden:** (1) revocar en el CRM la clave o el enlace anterior y generar el nuevo; (2)
  `nube-crm-claves.sh --quitar-acceso <tenant>`; (3) `--agregar-acceso <tenant> --key-id-ticket <keyId nueva>`; (4) desplegar; (5)
  comprobar que el botón abre el CRM; (6) deshabilitar en Secret Manager las versiones anteriores de `CRM_SALIDA_CLAVES`, que todavía
  tienen la clave vieja. Entre (1) y (4) el botón no abre: el CRM rechaza la clave anterior.
- **Varios comercios en una corrida:** `cargar-accesos-crm.sh --mapa <archivo.json>` (paso 2 para todos), con un mapa local que solo
  lleva alias y rutas. En seco por omisión; se detiene si un dato no tiene la forma esperada o si los conteos no cuadran.
- **Las claves se cargan desde una sola máquina.** El cerrojo de `nube-crm-claves.sh` es local: dos corridas a la vez en máquinas
  distintas pueden pisarse el mapa.
- **Staging:** `nube-crm-claves.sh` es solo de producción. En staging la función se despliega y responde `unavailable`.
- **Costo por apertura:** 1 lectura de Auth, 4 lecturas y 2 escrituras. 0 mensajes.

## Costo

Mensajes de WhatsApp: 0. Comercios sin el módulo: 0; la pasada horaria suma **una consulta** (`tenants` con el módulo),
vacía = 1 lectura. Con el módulo, en la ingesta: +1 escritura por evento y 0 lecturas nuevas, salvo
en un saliente con `no_contactar`, que lee hasta 20 mensajes del hilo. Emisor, por evento: 1
transacción (1 lectura, 1 escritura), 3 lecturas (una más, la conversación, salvo en una baja), 1 escritura final y 1 invocación. Pasada, por comercio y
hora: unas 10 lecturas de documentos, más las conversaciones con `riesgoEn` o con `noContactar` escrito (`true` o `false`), las bajas y los eventos de la
bandeja de las últimas 26 horas y marcados (hasta 500 y 200), 2 lecturas de Sheets y 1 token; escribe solo si envió algo o
cambiaron los conteos o la cuenta de fallas. Trabajos programados nuevos: 0.

El retiro, apagado: +2 lecturas por pasada (el interruptor y los pendientes de todos los comercios; más 1 por pendiente), +1 por
comercio y pasada (contactos retirados, vacía) y +1 por evento (+2 en un móvil de Argentina). Encendido, además, por comercio y
pasada: 1 lectura por contacto ya retirado, 1 de `copiados`, 1 por evento procesado desde la pasada anterior (y se relee el
último) y, si había baja, la conversación (1 por evento de baja; con protección, además `copiados` y los eventos de ese teléfono);
1 escritura por la primera fila de cada contacto nuevo y 1 de `copiados` si cambió. Por retiro: 2 escrituras (1 más por intento
fallido) y, por comercio con vencidos, 3 lecturas del destino. 1 escritura de los totales por pasada que envió o falló, y 1
intento de escritura por hora mientras haya pendientes de más de 10 días. Índices: 1 campo con alcance de grupo.

## Lo que no hace

`lead.captured` (devolvería la tarjeta a la etapa inicial), `conversation.summary`, el evento `transferido` (PR 2; hoy el único origen de
`handoff.requested` es el uso extendido), y el sentido CRM → WhatsApp.

## Exigencias del PR del disparador (PR 1b): estado

- Hecho: `onDocumentCreated` con reserva transaccional.
- Hecho: la dirección se valida al conectar (`lookup` propio, `envio.ts`), con prueba de DNS que cambia.
- Hecho, con cambio: un secreto único `CRM_SALIDA_CLAVES`; lo declaran `emitirEventoCrm`, `reconciliarEditoresCrm` y `abrirCrmExterno`. Las
  Functions comparten `sa-functions`, así que el `secretAccessor` es de esa cuenta, no de una sola Function.
- Hecho: rangos reservados adicionales (`esDestinoDelCrm`, sobre `esDestinoPublico`, sin tocar Central).
- Evaluado: TTL de la bandeja. 48 h alcanzan (un evento caduca a las 24 h) y reducirían la retención del teléfono y el
  nombre; no se cambió en este PR.
- Contrato del receptor (CRM): aceptar `lead.synced` (202, o 200 `duplicate_ignored`), firma en tiempo constante, ventana de
  ±300 s, duplicados por `event_id`, no pisar lo editado en el CRM, orden por `occurred_at` en el consentimiento y escape
  de fórmulas al exportar.
