# Monitor externo del n8n de producción

Política de Andres (11/10/2026): ningún monitoreo depende de su laptop, de la app
de escritorio ni de una sesión abierta. Decisiones del 12/11/2026 (por botón):
lo construye NovuChat; se reutilizan las cuentas de Healthchecks.io y Better
Stack; la alerta llega por correo; el latido del monitor es semanal. Decisión
del 17/11/2026 (por botón): la sonda regular pasa a **cron-job.org**, y la de
GitHub queda como segunda red.

Origen: el 11/11/2026 dos sesiones vieron «HTTP 000» al leer n8n desde la
oficina. Era un cortafuegos en el camino, no una caída, y la única forma de
saberlo fue escribirle a un demo desde un celular.

## Las tres fuentes

| Fuente | Qué prueba | Dónde vive | Cómo avisa |
|---|---|---|---|
| **Latido** (flujo `Flujos/latido-n8n.json`, cada 5 min) | n8n PROCESA: planificador, motor y salida a internet | Sale de n8n hacia un chequeo de Healthchecks.io | Correo de Healthchecks si calla 15 min |
| **Sonda regular** (cron-job.org, cada 5 min) | n8n RESPONDE en `/healthz/readiness`, con frecuencia regular y desde una red que no es GitHub ni la oficina | cron-job.org (cuenta gratuita de NovuChat) | Correo de cron-job.org al fallar, al recuperarse y si desactiva el chequeo |
| **Sonda de GitHub** (`.github/workflows/monitor-n8n.yml`, programada cada 10 min; **segunda red**) | n8n RESPONDE en `/healthz/readiness` (base conectada), el dominio resuelve y el certificado es válido | GitHub Actions | Correo de GitHub al fallar dos rondas seguidas. Desde el 04/12/2026 no avisa a Healthchecks y nadie vigila que siga corriendo |
| **Sonda de tercero** (estado sin confirmar al 17/11/2026: no se verificó que esté configurada) | Lo mismo, desde otra red y con frecuencia regular | Better Stack | Correo de Better Stack |

Ninguna pasa por n8n, por la VM ni por la clave de correo que vive en la VM.
Ninguna consulta una ruta de webhook: son URL de capacidad y crearían
ejecuciones. `/metrics` sigue apagado.

## Por qué la sonda regular es cron-job.org (17/11/2026)

La sonda de GitHub está programada cada 10 minutos (144 corridas al día) y del
14 al 17/11/2026 corrió entre 2 y 4 veces por día: GitHub retrasa o descarta
los `schedule` con carga alta. Sirve como segunda red, no para medir cuánto
duró un corte. cron-job.org consulta la misma ruta cada 5 minutos.

Configuración del chequeo (se hace en su página, no hay nada en el repositorio):

- URL: la ruta de salud, `https://<host de n8n>/healthz/readiness`. Método GET,
  sin cabeceras, sin cuerpo y sin credenciales. No es una URL de capacidad ni
  crea ejecuciones; **nunca** una ruta de webhook.
- Cada 5 minutos, zona horaria `America/La_Paz`.
- Avisos por correo encendidos los cuatro: al fallar (tras 2 fallas seguidas),
  al recuperarse, **al desactivarse el chequeo** y cuando al certificado le
  quedan 14 días.
- Cuenta a nombre de NovuChat, con un buzón de NovuChat que tenga su propio
  segundo factor; la contraseña la tiene solo Andres, es única y vive en su
  gestor de contraseñas. Si el servicio ofrece verificación en dos pasos, se
  activa.
- El chequeo nunca lleva cabeceras, credenciales ni cuerpo, ni hoy ni después.
- En cada revisión del monitor se mira que la URL del chequeo siga siendo la de
  salud y que el chequeo siga activo: una URL cambiada o un chequeo apagado sin
  correo es señal de que alguien tomó la cuenta.

Dos cosas a saber de este servicio:

- **Se desactiva solo tras más de 25 fallas seguidas**: a 5 minutos, un corte
  de unas dos horas lo apaga. Llega un correo; después de un incidente largo
  hay que **volver a activarlo** en su página.
- cron-job.org no tiene un latido propio: si el servicio deja de consultar,
  nadie lo detecta. n8n sigue vigilado por el latido y, con menos frecuencia,
  por la sonda de GitHub.

**Qué se hace con la sonda de GitHub (decisión del 04/12/2026, Andres):** deja
de avisar a su chequeo de latido de Healthchecks. Medición: GitHub ejecutó el
`schedule` 61 veces del 14/11 al 04/12/2026 (una vez cada 14 a 24 horas, no
cada 10 minutos), así que el chequeo mandaba correos de «cayó» y «volvió» que no
decían nada sobre n8n. La sonda sigue corriendo como segunda red y su corrida
sigue fallando (correo de GitHub) si n8n no responde en dos rondas. Quién
vigila que la sonda de GitHub siga viva: nadie, y se acepta, porque la vigilancia
regular es cron-job.org y n8n tiene su latido. Lo que sigue describe el estado
del 17/11/2026.

**Qué se hacía con la sonda de GitHub (17/11/2026):** queda encendida y sin cambios, como
segunda red. Sigue siendo la única que nombra la causa (`estado`) y la que mide
el certificado. Su **reporte diario se apagó el 17/11/2026** (decisión de
Andres): fallaba si la sonda corría menos de una vez por hora, y con la
frecuencia observada eso pasaba casi todos los días; ese correo hablaba de
GitHub, no de n8n. Por lo mismo, el chequeo de Healthchecks de la sonda de
GitHub avisaba seguido y no decía nada sobre n8n: el 04/12/2026 se quitó el
aviso.

## Qué deja el latido cuando falla (17/11/2026)

El 16/11/2026 el latido calló 7 h 44 min y no se pudo saber por qué: el flujo
no guardaba sus ejecuciones fallidas. Desde el 17/11 las guarda
(`saveDataErrorExecution: all`); las que salen bien siguen sin guardarse (288
al día). Un silencio se lee así en las ejecuciones del flujo en n8n:

| Durante el silencio | Qué fue |
|---|---|
| Hay ejecuciones en error cada 5 minutos | n8n procesaba y no pudo llegar al chequeo externo (salida a internet o el servicio de ping) |
| No hay ninguna ejecución en error | n8n **probablemente** no procesaba (detenido, reiniciándose, planificador parado). No es prueba: las que salen bien no se guardan, así que también puede ser un flujo desactivado, un ping que salió bien y Healthchecks no contó, o la base de n8n caída. Se confirma con el registro del contenedor, sus reinicios y con que el flujo siga activo |

Para diagnosticar se leen solo el estado, el inicio y el fin de cada ejecución
(sin `includeData`): los datos del nodo llevan la URL de ping, que es una URL
de capacidad, y no se copian al chat, a un registro, a un informe ni a una
captura. Un día entero de corte deja 288 ejecuciones, más que el tope de 250
por consulta de `auditar-ejecuciones-n8n.mjs`.

Costo: hasta 288 ejecuciones fallidas guardadas por día mientras dure un corte
de salida, de tres nodos y sin datos de clientes; las borra la poda de
ejecuciones de n8n. Un corte de salida de varios días puede ocupar una parte
grande del máximo de ejecuciones guardadas de la instancia y desplazar las
fallidas de otros flujos que se usan para auditar.

## Cómo leer una alerta

| Lo que se observa | Qué es |
|---|---|
| Una sola fuente falla una vez | Nada (parpadeo) |
| Una sola fuente falla y las demás están bien | **Sospecha**: un corte en el camino de esa red |
| Latido en silencio **y** una sonda externa fallando | **Incidente: n8n o la VM caídos** |
| Latido en silencio y las sondas externas dan 200 | **Incidente: n8n responde pero no procesa** |
| Latido al día y dos sondas externas fallan (cron-job.org y GitHub, o Better Stack si está configurada) | **Incidente de entrada**: dominio, certificado o proxy |
| Certificado con menos de 14 días | La renovación automática no está corriendo. Desde el 17/11/2026 lo avisa cron-job.org por correo; el reporte de GitHub solo lo dice si se corre a pedido |
| Certificado `sin_datos` en el reporte | No se pudo medir. Un certificado vencido o inválido corta la conexión de la medición, así que lo ve la sonda (estado `tls`), no el reporte |

**Un correo es sospecha; dos correos de fuentes distintas en 15 minutos son
incidente.**

La sonda de GitHub nombra la causa en `estado`:

| `estado` | Significa |
|---|---|
| `no_resuelve` | El nombre no resuelve (DNS dinámico caído) |
| `sin_conexion` | Nadie escucha: proxy o VM caídos |
| `tiempo_agotado` | No respondió en 10 s |
| `tls` | Certificado vencido o inválido |
| `http_5xx` | El proxy vive y n8n no (502/504), o la base está caída (503) |
| `http_otro` | Respuesta inesperada (redirección, 404) |

Desde el 04/12/2026 la sonda ya no avisa a Healthchecks; el código de salida
del paso (1 = n8n no responde, 2 = monitor mal configurado) se lee en el
registro de la corrida en GitHub.

## Número de los demos en Meta

Flujo `Flujos/vigilancia-numero-demos.json` (decisión de Andres, 14/11/2026): cada 6 horas lee
`GET /{phone-number-id}?fields=status` del **Demo A** con su credencial de WhatsApp propia (la misma con
que ya envía) y avisa a un chequeo de Healthchecks. No envía nada.

**Solo el Demo A (decisión de Andres por botón, 21/12/2026; cambio en el repositorio, pendiente de publicar).**
El Demo B salió de la vigilancia: Meta responde `no_existe_o_sin_acceso` para su número desde al menos el 17/12,
el Demo B está fuera de servicio por decisión de Andres, y el chequeo quedaba en rojo permanente y tapaba una
falla real del Demo A. El flujo ya no tiene nodo, credencial ni id del Demo B (5 nodos). Si el Demo B vuelve,
se agrega de nuevo con su prueba; no se reactiva sin decisión.

| Resultado del Demo A | Qué es |
|---|---|
| `ok` | HTTP 200, `status` = `CONNECTED` (el único valor que la documentación de Meta garantiza) y el `id` de la respuesta es el del número consultado |
| `id_no_coincide` | `CONNECTED` pero con el `id` de otro número: una respuesta prestada, no un «bien» |
| `estado_<VALOR>` | 200 y otro estado, por ejemplo `estado_DISCONNECTED` |
| `no_existe_o_sin_acceso` | Error 100 de Meta. **Meta usa el mismo código si el número no existe y si el token no puede leerlo**: hay que mirar las dos cosas |
| `token` / `permiso` | Error 190 (token vencido o inválido) / error 10 o 200 a 299 |
| `respuesta_sin_estado`, `error_de_meta` | 200 sin `status` / error que no se reconoce |
| `error_del_nodo` | n8n no pudo armar la consulta (credencial borrada o sin asignar) o dejó pasar su entrada sin respuesta ni error: falla con palabra fija, sin copiar el mensaje. El error de n8n se lee como texto o como objeto |
| temporal | Red o tiempo agotado, 5xx, 429, errores de Meta 1, 2, 4, 17, 32, 341, 613, 80007 o con `is_transient`: **sin veredicto**, no se manda nada. Un 401 o 403 sin código de Meta cuenta como `token` |

Si el Demo A falla, el ping va a `/fail` con el texto `Demo A: <causa>` (solo
palabras de esa lista; nada de lo que dice Meta pasa al aviso). Si todo está bien, ping normal. Si solo
hubo errores temporales, **silencio**, y el chequeo lo avisa si dura un día entero.

Por qué se comprueba solo `CONNECTED`: las páginas de Meta que se leyeron el 14/11/2026 solo muestran ese
valor y remiten a la referencia de la API para el resto, y el error 100 con subcódigo 33 no está documentado
allí (se conoce por experiencia). Una cuenta de prueba no deja leer la WABA con el token de usuario de
sistema, pero el número sí.

Un «ok» exige además que el `id` de la respuesta sea el del número consultado (`id_no_coincide` si no): un nodo que falla por dentro puede dejar pasar su entrada, y eso nunca cuenta como «bien». La credencial se leyó del flujo vivo del Demo A el 14/11/2026 con `credenciales-flujo.sh`: «WhatsApp account».

Chequeo de Healthchecks: período 12 horas y gracia 12 horas (silencio de un día = aviso).

## Sondas del modelo: Claude y Gemini (18/12/2026; Claude y lista cerrada, 01/01/2027)

Flujos `Flujos/sonda-modelo-anthropic.json` y `Flujos/sonda-modelo-gemini.json`. Origen: el 18/12/2026 la credencial prepaga de
Gemini se quedó sin saldo y los asistentes fallaron horas sin aviso técnico (decisión de Andres por botón ese día: opción B de
FinOps, una sonda con aviso a Healthchecks). Son dos flujos para que la falla de un proveedor no tape la del otro.

**Estado al 01/01/2027**
- **Claude: sin publicar.** Hoy nada vigila la clave de Anthropic.
- **Gemini: publicada y activa** (10 nodos, comprobado en n8n en solo lectura). Lo vivo es la versión del 18/12/2026: avisa la palabra tal
  cual la manda Google y todavía no lleva `SALDO_AGOTADO`. El estado de su chequeo externo no se miró ese día y **su alerta de falla
  nunca se probó**.

Cada 30 minutos llaman al modelo con la credencial de producción y un «ok». Si no contesta, esperan 60 s y reintentan **una sola
vez**. Solo si fallan las dos avisan a `/fail` de su propio chequeo. El cuerpo es `ok` o `http=<número> status=<PALABRA>`, de una
lista cerrada, y el correo de Healthchecks lo muestra («Last Ping Body»):

| Qué pasó | Claude | Gemini | Qué hacer |
|---|---|---|---|
| Saldo, facturación o tope de gasto | `SALDO_AGOTADO` | `SALDO_AGOTADO` | Revisar saldo y límite de gasto del proveedor |
| Clave vencida, revocada o sin permiso | `AUTHENTICATION_ERROR`, `PERMISSION_ERROR` | `UNAUTHENTICATED`, `PERMISSION_DENIED` | Revisar la clave y la credencial de n8n |
| Límite de uso | `RATE_LIMIT_ERROR` | `RESOURCE_EXHAUSTED` | En Gemini, mirar PRIMERO el saldo: Google usa esa palabra también con la cuota agotada |
| Sobrecarga o caída | `OVERLOADED_ERROR`, `API_ERROR`, `TIMEOUT_ERROR` | `UNAVAILABLE`, `INTERNAL`, `DEADLINE_EXCEEDED` | Página de estado del proveedor |
| Modelo retirado | `NOT_FOUND_ERROR` | `NOT_FOUND` | Revisar el modelo de «Config base» y el de los asistentes |
| Sin respuesta | `SIN_RESPUESTA` | `SIN_RESPUESTA` | Red, tiempo agotado o credencial sin asignar en n8n |
| Otra cosa | `SIN_MENSAJE`, `OTRO_ERROR`, las demás | igual | Probar un asistente con un mensaje real |

- El mensaje del proveedor se compara y nunca se copia; tampoco salen la clave, las cabeceras ni la URL del ping.
- **Cuándo llega un correo:** uno al caer y uno al volver. Healthchecks avisa solo cuando el chequeo cambia de estado (`Check.ping()` de
  su código, leído el 01/01/2027), así que 48 fallas seguidas son un correo.
- **Demora:** hasta unos 32 minutos desde que empieza la falla, si el aviso a `/fail` llega. Si no llega (n8n caído, flujo apagado, sin salida a
  internet), el correo sale por silencio, cerca de una hora después del último ping.
- Chequeos: uno por sonda, distintos del latido, período 30 minutos y gracia 30 (el silencio también avisa). Marcadores
  `REEMPLAZAR_ID_PING_SONDA_ANTHROPIC` y `REEMPLAZAR_ID_PING_SONDA_GEMINI`, UUID en minúsculas, en la tabla local.
- Credenciales: Claude por nombre, «Anthropic NovuChat»; Gemini por TIPO desde el flujo de referencia.
- Ninguna ejecución se guarda, ni su avance, tampoco las que terminan en error: sus datos llevan la URL del ping. Si n8n no tiene salida a
  internet, el latido deja la ejecución fallida que sirve para el diagnóstico. **No dejan rastro en n8n** una URL de ping equivocada ni un
  Code roto de la sonda: solo se ve el silencio del chequeo, y se busca corriendo la sonda a mano. (La de Gemini viva aún guarda las fallidas.)
- 0 mensajes de WhatsApp. Quedan a mano, sin manifiesto, como el latido.

**Al publicar: confirmar el primer verde.** Un chequeo que nunca recibió una señal queda como nuevo y podría no avisar nunca, ni por
silencio. La publicación termina cuando el chequeo de esa sonda muestra su primer ping correcto, no cuando n8n dice «activo».

**Ensayo de falla** (cada paso que escribe en n8n va con el botón de Andres)
1. Una sonda a la vez, con su chequeo en verde. La segunda no empieza sin la primera otra vez en verde.
2. Se cambia **el nombre del modelo** de «Config base» por uno inexistente, en una copia `.local.json` de la sonda preparada, y se
   publica con `publicar-flujo.sh`. **Nunca se toca la credencial.**
3. Tiene que llegar el correo de falla con `http=404` y `status=NOT_FOUND` en Gemini, o `status=NOT_FOUND_ERROR` en Claude.
4. Se restaura publicando la sonda con su modelo correcto y se espera el correo de recuperación.
5. Dura **60 minutos como máximo**: se restaura en la misma sesión aunque el correo no llegue. Se anotan las horas de publicación, del
   `/fail` y de los dos correos. Durante el ensayo esa clave queda sin vigilancia.

**Cómo volver atrás**
- Claude (flujo nuevo): desactivar el flujo y pausar su chequeo, que si no avisa por silencio.
- Gemini: **no se apaga**, porque quedaría sin vigilancia. Se vuelve a la versión anterior con el respaldo que `publicar-flujo.sh` guarda en la
  carpeta principal antes de escribir (`Flujos/respaldo-<id>-<fecha>.local.json`): `publicar-flujo.sh --env .env.sonda-modelo-gemini
  --flujo <respaldo>`, primero en seco y después con `--aplicar`. Termina con el chequeo en verde en la ronda siguiente. El respaldo lleva la
  URL del ping: no se copia ni se muestra.

**Costo** (1.461 rondas al mes, una llamada cada una; los tokens de entrada son supuestos). Claude, 20 de entrada y hasta 16 de
salida: 1.461 × (20 × 0,10 + 16 × 0,50) / 1.000.000 = **0,015 USD al mes**. Gemini, 5 de entrada y hasta 8 de salida, a 0,30 y 2,50 USD por
millón (página de precios de Google, 01/01/2027): **0,03 USD al mes**.

**Por qué no se leen los fallos reales de los flujos.** Sería gratis en tokens, pero hoy no basta: los flujos toman el error y siguen (no llega al
`errorWorkflow`), no guardan ejecuciones (`saveDataErrorExecution: none`) y solo dejan «el modelo no contestó», sin el código. Habría que
cambiar y republicar cada asistente, y sin tráfico (de noche) no avisaría. Es un complemento posible.

**Lo que NO detectan**
- **La clave de Gemini de las Functions (consola, catálogo): sigue sin vigilancia.** Es otra clave.
- Un saldo por agotarse: avisan cuando ya se agotó. Eso va con las alertas de saldo y la recarga automática de cada proveedor.
- Cortes de menos de 30 minutos entre dos rondas, ni fallas intermitentes que pasan en el reintento.
- Un cambio de causa sin recuperación en medio (sobrecarga que termina en saldo agotado): no sale otro correo; la última palabra se ve en el chequeo.
- Respuestas lentas, malas, cortadas o rechazadas por el contenido, ni el límite de tokens por minuto que solo alcanza un pedido largo.
- La falla de un solo asistente (nodo, prompt, otro modelo u otra credencial), ni la caída de Healthchecks o de su correo.

## Pendientes de una persona (04/12/2026)

1. Pausar o borrar en Healthchecks el chequeo de la sonda de GitHub (dará un
   último aviso de silencio).
2. Borrar el secreto `MONITOR_N8N_PING_URL` del Environment `monitor-n8n`
   (`gh secret delete MONITOR_N8N_PING_URL --env monitor-n8n`, con la
   autorización de Andres).

## Reporte diario y latido del monitor

- **Diario: apagado desde el 17/11/2026.** `.github/workflows/monitor-n8n-reporte.yml`
  ya no corre solo; queda a pedido (`gh workflow run monitor-n8n-reporte.yml`)
  y entonces comenta en la Issue «Monitor n8n — reporte diario» cuántas sondas
  corrieron en 24 h y cuántos días le quedan al certificado. **Con el reporte
  apagado nadie avisa solo de un certificado por vencer**: un certificado ya
  vencido lo ven las sondas (fallan), pero el aviso anticipado de 14 días no
  sale de GitHub. **Lo da cron-job.org desde el 17/11/2026**: el chequeo tiene
  encendido el aviso «el certificado TLS del servidor está a punto de expirar»,
  con 14 días de anticipación (opción vista en el formulario del chequeo ese
  día; no figura en su página de preguntas frecuentes). Una corrida a pedido
  del reporte va a fallar por «la sonda casi no corrió» mientras GitHub corra
  la sonda 2 a 4 veces por día: se mira la línea del certificado.
- **Semanal**: el informe de los lunes de Healthchecks, con el estado de sus
  chequeos.
- **Si GitHub desactiva los workflows programados** (60 días sin actividad),
  nadie lo avisa desde el 04/12/2026 (se quitó el chequeo de latido de la
  sonda); la sonda regular es cron-job.org.

## Regla para las sesiones

Antes de afirmar «n8n está caído» por un error visto desde la laptop, se mira
la última corrida del monitor:

    gh run list --workflow monitor-n8n.yml --limit 3

Esa consulta va a GitHub: no pasa por el dominio de n8n ni por el cortafuegos
de la oficina.

## Configuración (nada de esto está en el repositorio)

- Variable de repositorio `MONITOR_N8N_ACTIVO = si`: enciende el job programado.
- Environment `monitor-n8n`, **limitado a la rama `main`, sin revisores ni
  espera** (con cualquiera de los dos el job programado no correría nunca), con
  el secreto `MONITOR_N8N_URL`. `MONITOR_N8N_PING_URL` ya no se usa (04/12/2026).
- El id del chequeo del latido: fila `REEMPLAZAR_ID_PING_LATIDO_N8N` de la tabla
  local de marcadores.
- El correo de falla de GitHub llega a **quien modificó por última vez la línea
  `cron`** del workflow.

## Los ids de los chequeos son URL de capacidad

Quien tenga el id de un chequeo puede simular latidos (y tapar una caída) o
forzar alertas falsas. No expone ningún dato. Por eso:

- viven solo en la tabla local de marcadores, en n8n y en el Environment de
  GitHub; nunca en el repositorio, el chat, un ticket o una captura. Desde el
  17/11/2026 la URL de ping del latido queda además en los datos de cada
  ejecución fallida guardada en n8n, hasta que la poda la borre: la pantalla de
  ejecuciones de ese flujo tampoco se captura;
- los secretos de GitHub se cargan con `scripts/monitor/cargar-secretos-monitor.sh`
  (seco por omisión; los valores viajan por la entrada estándar);
- **si un id se filtra**: crear un chequeo nuevo en Healthchecks, borrar el
  anterior y reponer el valor (`marcador-local.sh --reemplazar` y volver a
  publicar el flujo);
- el registro de pings de Healthchecks muestra la IP de origen: un latido desde
  una IP que no sea la de la VM es la señal de un id filtrado.

## Prueba sin tocar producción

Corrida manual con `simulacro = host_inexistente`: sondea un host `.invalid`,
no lee el secreto del host. Debe terminar en falla
con `estado=no_resuelve` y llegar el correo de GitHub.

## Límites (verificados el 12/11/2026 en la documentación oficial)

- GitHub Actions: intervalo mínimo 5 min; el `schedule` puede retrasarse o
  descartarse con carga alta; solo corre en la rama por defecto; se desactiva
  tras 60 días sin actividad en un repositorio público; runners estándar gratis
  en repositorios públicos. Por eso la sonda de GitHub es la segunda red y no la
  primaria.
- Healthchecks.io (plan gratuito): 20 chequeos. Better Stack (plan gratuito): 10
  monitores y latidos en total.
- cron-job.org (verificado el 17/11/2026 en https://cron-job.org/en/faq/): el
  servicio es gratuito; hasta una ejecución por minuto; corta la consulta a los
  30 segundos; desactiva el chequeo cuando falla más de 25 veces seguidas (con
  aviso por correo si se enciende); avisa por correo al fallar y al
  recuperarse; guarda cabeceras y cuerpo de la respuesta 2 días; no limita la
  cantidad de chequeos por cuenta, con uso razonable.

## Lo que no cubre

- La entrada de un mensaje de punta a punta (Meta → receptor de clientes → n8n):
  la vigila el dueño del receptor, no este monitor.
- Las Functions de Firebase, y el saldo del modelo antes de agotarse: otro frente.
