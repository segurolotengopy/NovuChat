# errorWorkflow de «envío incierto» (decisión I4, 03/11/2026)

Los flujos con relé terminan la ejecución en error (nodo «Detener por envío
incierto») cuando un envío queda `incierto` o `agotado`. Esas ejecuciones no se
guardan (`saveDataErrorExecution: none`) y **no deben empezar a guardarse**: por
eso el error se hace visible con un workflow de errores de n8n.

## Qué es

`Flujos/error-envio-incierto.json`: `Error del flujo` (Error Trigger) →
`Registrar flujo y hora` (Code, salida `{ flujo, hora }` con el nombre saneado) →
`Armar alerta` (Code) → `Firmar alerta (HMAC)` (Crypto, credencial «NovuChat alertas
(HMAC)») → `Enviar alerta operativa` (HTTP Request). Todo lo demás de la entrada del
Error Trigger (ids, url, mensaje, datos) se descarta: «Armar alerta» usa textos
constantes y para el nivel solo compara dos cosas, sin copiarlas: el nombre del último
nodo ejecutado, «Detener por envío incierto» = `urgente` (`envio_incierto`), y el mensaje
de error contra un código fijo, `ENTREGA_URGENTE_FALLIDA` = `urgente` (`entrega_urgente`).
Cualquier otro error = `aviso` (`error_de_flujo`). El cuerpo sale en ASCII puro (`\uXXXX`) y se firma con
HMAC SHA256 sobre `marca.cuerpo`; el POST va a la Function `alertaOperativa` con las
cabeceras `X-NovuChat-Alerta-Timestamp` y `X-NovuChat-Alerta-Signature`. Si la Function
responde 401/422/5xx o hay timeout tras 2 intentos, la ejecución queda en ERROR
(sin `onError`). **0 mensajes de WhatsApp por conversación.** Ajustes: `saveDataSuccessExecution`
`none` y `saveDataErrorExecution` `all` (decisión de Andres).
Pruebas: `admin/pruebas/core/error-envio-incierto.test.ts` y
`admin/pruebas/plataforma/alerta-errorworkflow.test.ts`.

**Límite del `id_unico`:** es `<tipo>-<fecha hasta el segundo>-<6 letras del flujo>`. Dos
fallas del mismo flujo y tipo en el mismo segundo comparten id (la Function las trata como
una) y el tope de la Function es de 1 por hora por tipo. `entrega_urgente` agrega 10 letras al azar, que no salen de ningún dato:
dos fallas en el mismo segundo son dos alertas, y el reintento del mismo envío conserva su id.

## Entrega fallida en un turno urgente (28/12/2026)

`cnExigirEntrega` (`Flujos/src/core/sin-agente/agenda/exigir-entrega.js`) lanza SOLO el código
`ENTREGA_URGENTE_FALLIDA` cuando el flujo le dice que el turno es urgente (hoy, la emergencia de
Agenda mínima). La coincidencia es exacta; lo único que se quita es el sufijo ` [line N]` que el
nodo Code de n8n 2.36.5 agrega a todo error. Por eso el código no lleva dos puntos (n8n parte el
mensaje ahí) ni conteos. Otros errores del mismo turno siguen saliendo como `aviso`.

**Cupo (`alertaOperativa.ts`).**
- El último correo inmediato del día queda para `nivel: urgente`: un `aviso` nunca lo gasta (mismo umbral que
  `contenido_bloqueado`). Con el tope por defecto, 5: hasta 3 inmediatos para avisos, 4 en total y 1 del resumen.
- `entrega_urgente` espera **1 minuto** entre correos, no 1 hora: dos fallas de la misma hora son dos personas. Es la
  ventana más corta que no se pisa con un envío en curso (hasta 35 s con sus reintentos), y frena un flujo en bucle.
- Lo que excede queda guardado y sale en el resumen de las 08:00.
- Con `topeDiario: 1` igual sale una urgente al día, además del resumen (2 correos).

**Peor caso por día (UTC).** Con el tope por defecto, 5 correos, igual que antes; con el máximo configurable, 8, igual que antes.
Solo cambia `topeDiario: 1`: de 1 a 2. Aparte, y sin cambio: 1 del control de vencimientos y, solo con la base caída, los avisos
de contenido bloqueado (1 por instancia, hasta 3). Total máximo 12, dentro de los 50 compartidos y de los 100 diarios de Resend
Free que anota `alertaOperativa.ts`.

**Límites que quedan.** Agotados los inmediatos del día, por un bucle o por otras urgentes, la siguiente va al resumen; si los avisos
ya gastaron los suyos, queda uno solo para todas las urgentes. Y dos entregas urgentes en el mismo minuto, aunque sean de
comercios distintos, dan un solo correo inmediato: al recibirlo se revisa el chat, donde están las dos.

## Cómo se carga (ya NO se importa con `publicar-flujo.sh`)

El JSON lleva un marcador de URL (dentro del código de «Armar alerta») y una credencial por
nombre, y `publicar-flujo.sh` aborta ante cualquier `REEMPLAZAR_`. Se carga con
`scripts/cargar-alerta-n8n.sh`, siempre seco primero y con `--aplicar --confirmo produccion`:
1. `--credencial`: crea o actualiza «NovuChat alertas (HMAC)» con `ALERTAS_HMAC` por tubería.
2. `--flujo` (con la Function ya desplegada): resuelve la URL con gcloud, la repone en memoria
   y crea el flujo INACTIVO con la credencial asignada por nombre y tipo.
Lo vivo difiere del JSON en esos dos valores (fila en `docs/versiones-por-cliente.md`).

## Decisión (Andres, 10/11/2026): `saveDataSuccessExecution: none`, cero residuo

El errorWorkflow se dispara con **cualquier** error de un flujo con relé, no solo
con el «Detener». Con `all`, n8n guardaría en la ejecución del errorWorkflow la
entrada completa del Error Trigger: `execution.error` (de un NodeApiError, su
descripción y el cuerpo HTTP de la respuesta), el stack, el nodo que falló con sus
parámetros y la URL de la ejecución. Con el «Detener» de #757 el mensaje es fijo y
no hay datos del paciente, pero el riesgo depende de los demás nodos que puedan
fallar (bajo, no cero) y nadie auditó esos nodos.

**Decidido: `none`.** La ejecución exitosa del flujo de alertas no se guarda: cero
residuo de datos del paciente. El costo es que no queda una fila en Ejecuciones con
flujo y hora; la evidencia de que la alerta salió es la propia alerta (la Function
`alertaOperativa` y el aviso que recibe Andres). `Flujos/error-envio-incierto.json`
ya lleva `saveDataSuccessExecution: none` (verificado el 10/11/2026; la nota anterior
que lo daba por `all` estaba desactualizada). `saveDataErrorExecution` sigue en `all`
a propósito: si la alerta misma falla (401/422/5xx), esa ejecución tiene que ser
visible. Fila en `docs/versiones-por-cliente.md`: el flujo no cambia de versión, solo
se aclara que el ajuste vivo debe ser `none`.

## Cómo se crea y asigna (lo hace Claude, con el botón de Andres)

1. Cargar el flujo con `scripts/cargar-alerta-n8n.sh` (ver arriba; no `publicar-flujo.sh`). **Después hay que
   encenderlo:** `publicar-flujo.sh --env .env.alerta-envio --encender --aplicar` (con botón). En n8n 2.36.5 un flujo de errores
   sin publicar NO se dispara, aunque esté asignado en `settings.errorWorkflow` (comprobado el 28/12/2026: apagado, un error
   forzado no dejó evento ni correo; encendido, el correo llegó en segundos).
2. El id lo asigna n8n y nunca se versiona; no hay que anotarlo ni asignarlo a mano: el publicador lo resuelve por nombre (sección siguiente).

## Prueba de error forzado (`scripts/probar-alerta-n8n.sh`)

Comprueba de punta a punta que la alerta real llega a Andres sin tocar ningún flujo de cliente: crea un flujo
temporal INACTIVO «NovuChat — PRUEBA alerta (temporal)» (Webhook de ruta aleatoria → nodo «Detener por envío
incierto», el nombre exacto que «Armar alerta» exige para marcar `urgente`), con `settings.errorWorkflow` = la
alerta; lo activa, lo dispara una vez, informa las ejecuciones nuevas de la alerta y SIEMPRE lo desactiva y lo
borra (lo desactiva en el acto tras el disparo y comprueba `active=false`). Seco por omisión; `--aplicar --confirmo
produccion` para correrlo. Ningún flujo de cliente se escribe ni se ejecuta (el listado de flujos de n8n los incluye,
pero solo se guardan id, nombre y archivado). Costo: 1 aviso de prueba a Andres (tope de 5 al día) y **consume el único
aviso inmediato por hora del tipo `envio_incierto`** (`alertaOperativa.ts`): un envío incierto real en esa hora quedaría
diferido. Córrase sin tráfico; con `--aplicar` el script aborta (salida 2) si la alerta corrió en la última hora, salvo
`--acepto-sin-aviso-inmediato`. Con `saveDataSuccessExecution: none` un éxito no deja ejecución: la prueba de que salió es el
aviso recibido. Si no llega,
lo primero es comprobar que el flujo de alertas esté encendido. Prueba en verde el 28/12/2026 a las 21:00 (La Paz): evento
registrado y correo recibido.

## Cómo llega el id a cada flujo con relé (implementado)

En el JSON de cada flujo con relé: `"settings": { "errorWorkflow": "REEMPLAZAR_ID_ERROR_WORKFLOW" }`.
Hoy lo llevan `rroca-emma` (producción y prueba) y `rroca-evy` cuando su canal de envío es
`rele` (con `graph` no lleva nada: no hay relé ni «Detener»). Los armadores
(`construir.mjs`) lo escriben y su guardia exige el marcador o un id ya resuelto.
Desde el 28/12/2026 también Casa Bermejo y Walisuma (producción), con la opción `errorWorkflow` de `construir-venta.mjs`.

`scripts/preparar-import.sh` y `scripts/publicar-flujo.sh` lo resuelven por NOMBRE con
`scripts/lib/resolver-error-workflow.py`: buscan «NovuChat — Error de envío incierto» en
el n8n destino (solo `GET /workflows`) y escriben su id. **Fallan** (código 1, sin escribir
la salida ni publicar) si el flujo no existe, si hay más de uno con ese nombre, si la lista
llegó partida o no llegó, o si el marcador aparece fuera de `settings.errorWorkflow`. El
id no se imprime ni se versiona. El resto de `settings` no cambia, y
`saveDataErrorExecution` de los flujos de cliente sigue en `none`.

El comparador de `settings` de `publicar-flujo.sh` (solo nombres de clave, nunca valores)
sabe que `errorWorkflow` puede diferir en el valor entre el origen y el vivo: si los dos lo
tienen, no cuenta; si solo lo tiene uno, sí.

Costo: 0 mensajes por conversación, 0 nodos. Falta, fuera de este cambio: cargar el flujo
de alertas en cada n8n destino antes de publicar un flujo con relé, o el publicador falla
(es lo buscado).
