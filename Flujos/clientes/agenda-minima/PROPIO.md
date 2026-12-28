# Agenda mínima (Bellido): lo propio y lo incluido del miniCRM

Zona: `Flujos/clientes/agenda-minima/`. La carpeta conserva el nombre del flujo (identidad del flujo, no del tenant: la mudanza no renombra). Mudada desde `Flujos/experimental/agenda-minima/` (mudanza, `docs/arquitectura/mudanza.md`, 21/11/2026, cuando Andres derogó el «Bellido no se toca»): 0 bytes cambiados en los JSON, sin publicar. **No verificado en vivo, por decisión de Andres (modo seco: huella igual + CI, 16/11/2026).**

Salidas: `agenda-minima.v0.json` (producción; es lo que corre en Bellido; 77 nodos con la ráfaga, 25/11/2026) y `agenda-minima.prueba.json` (variante de prueba). Armado: `node Flujos/clientes/agenda-minima/construir.mjs` las escribe; con `--verificar` no escribe y sale 1 si difieren. Datos del tenant: `admin/scripts/datos/bellido/` (no se tocan en una mudanza). Se publica con `herramientas/flujo-de-prueba.mjs --sobre-bellido`, no con `publicar-flujo.sh`. `bellido-agendamiento.json` (congelado por D3) y `recordatorio-bellido.v1.json` no se mueven. Las diferencias frente al núcleo común (M4 «Normalizar entrada», «Config del negocio», «Uso extendido», «Comercio no operativo» y «Carga de entrada»; M5 `NIEGA_IA`) están declaradas como excepciones en `admin/pruebas/core/migracion/excepciones.ts`, con dueño y vencimiento.

Código de Bellido **descongelado por orden expresa de Andres el 04/11/2026 solo para el miniCRM**: no se tocan la plantilla de recordatorios, el prompt, el candado ni nada que el miniCRM no necesite.

## miniCRM (módulo `crm`)

- **Incluido desde su fuente (nunca copiado):** `Flujos/src/modulos/crm/` (`crm.js`, `nodo-prospecto.js`, `nodo-decidir-fila.js`, `adaptador-senales.js`), con los paquetes `crm-prospecto` y `crm-decidir-senales` (marcas `@@medio:` de la plantilla), y la rama de 8 nodos que genera `ramaCrm` (`Flujos/src/modulos/crm/construir-crm.mjs`), colgada de «Armar mensajes» además de sus conexiones previas, por debajo del envío (y = 640). Va en las dos variantes (producción y prueba). `injertarCrm` pone el mapa y los rangos; `hallazgosCrm` es la guardia del constructor (ningún rango llega a la letra U, retención de ejecuciones en `none`).
- **Credencial:** `Google Sheets miniCRM (crm-bellido)`, calculada por el constructor (`CREDENCIAL_CRM`); nunca sale de datos.
- **Datos (zona Tenants):** `admin/scripts/datos/bellido/crm.json` con el mapa de columnas (el mismo de Evy: hoja `Leads_CRM`, encabezados en la fila 3, `LEAD-` desde 1001). El id de la planilla es el marcador `REEMPLAZAR_PLANILLA_PROSPECTOS_ID_BELLIDO` en `Config base` (lo repone la publicación; nunca un id real en el repositorio) y la hoja es `Leads_CRM`. La variante de prueba lleva el id vacío: no escribe en ninguna planilla. `Config del negocio` trata un marcador como vacío.
- **Propio de Bellido:** `agmProspectoCrm` en `src/lib/agenda.js` (función pura, vocabulario cerrado) y su armado en `Armar mensajes` (`guardarPlanilla` / `prospectoPlanilla` en el primer ítem de salida). Reglas duras:
  - El texto libre del cliente no pasa; nada de salud (consultorio pediátrico): ni motivo clínico, ni síntomas, ni nombre del paciente. El nombre del contacto es el del perfil de WhatsApp, saneado.
  - Los hechos son los del código: «Agendar cita» solo si el calendario creó el evento (`base.creada`), «Reprogramar» si además había una cita que mover, «Cancelar» solo si el borrado del calendario salió bien. Lo que diga el modelo no cuenta.
  - Nunca deja prospecto la emergencia, los medios que el canal no lee, los errores, el uso extendido, la suspensión ni un turno sin respuesta; tampoco en modo prueba ni sin id y hoja válidos.
  - El resumen nunca dice que alguien pagó; la columna U (diagnóstico del equipo) no se lee ni se escribe.
  - El cálculo va en `try/catch`: si falla, `prospectoPlanilla = null` y el turno sigue; la planilla nunca tumba la atención.
  - «Contacto nuevo» = sin mensajes en 24 h (una fila por ventana de conversación de 24 h): el estado de agenda vence a los 30 minutos, así que se lleva un mapa propio `agendaMinimaCrm` (teléfono a último mensaje) en los datos estáticos del flujo, podado a las 24 h.
- **Mensajes por conversación: 0.** La rama no envía nada; no se agrega ni se quita ningún mensaje al paciente.
- **Nodos:** 62 -> 70 (producción y prueba); 71 con «Expandir citas» (hermanos, 07/11/2026). Bellido no tiene tope en su constructor; la declaración está en `docs/versiones-por-cliente.md`.
- **Ajuste de `settings`:** la plantilla fija `saveManualExecutions: false` (lo exige `hallazgosCrm`; el guardado ya fijaba el resto).
- **Pruebas:** `admin/pruebas/tenants/bellido/crm.test.ts` (rama, mapa, rangos, credencial) y el bloque «miniCRM» de `admin/pruebas/agenda-minima-flujo.test.ts`.

## Phone id para la atadura del timbre (10/11/2026)

- «Config base» lleva `phoneNumberIdAtadura` (marcador `REEMPLAZAR_PHONE_NUMBER_ID_BELLIDO`) solo para que `scripts/cargar-timbre-n8n.sh` lea el phone id de Bellido (el flujo lo obtiene dinámicamente); ningún nodo lo lee. No se llama `phoneNumberId` porque «Config base» deja pasar los demás campos y lo pisaría. Lo siembra `flujo-de-prueba.mjs --sobre-bellido` desde `WA_PHONE_ID`; 0 nodos, 0 mensajes.

## Hermanos: dos citas seguidas (07/11/2026)

- **Decisión de Andres:** con dos pacientes se crean DOS eventos seguidos (uno por hermano, con su propio título) y solo se ofrecen horarios con el doble de `duracionPorDefectoMin` libre y contiguo. Cada cita es independiente: cancelar o mover una no toca la otra.
- **Nodo propio nuevo:** «Expandir citas» (`src/nodos/expandir-citas.js`), entre «¿Crear cita?» y «Crear evento»: un ítem por cita. «Crear evento» corre una vez por ítem; «Releer el hueco» y «¿Registrar cierre?» van con `executeOnce` (un cierre por par).
- **Candado por hecho:** `candado.js` verifica cada evento creado; si no se crearon todos, o hay cruce, o la relectura falla, o no son contiguos, se deshacen todos («Deshacer cita» corre por ítem).
- **Mensajes por conversación: 0** (un solo mensaje de confirmación). Nodos: +1.

## Ráfaga de textos (25/11/2026; pieza común `Flujos/src/core/rafaga/`, `docs/arquitectura/rafagas.md`)

- **Qué hace:** 2 o 3 textos seguidos del mismo teléfono se contestan UNA vez, con los textos juntos (`textoDelTurno`). **Mensajes por conversación: 0 agregados; una ráfaga de n textos quita n-1.** Lecturas: hasta 9 entradas del hilo por consulta, 0 escrituras.
- **Nodos: +4 (73 -> 77), autorizado por Andres el 25/11/2026 («Sí, +4 nodos por flujo»).** El tope vive en `construir.mjs` (`TOPE_DE_NODOS = 77`) y en las pruebas que cuentan nodos. Se injerta en las DOS variantes (producción y prueba: salen del mismo `construir.mjs`; en el Webhook de prueba con `modoPrueba` no se reporta y por eso la ráfaga no corre). El `bellido-agendamiento.json` congelado NO la lleva (no sale de este constructor y Andres ordenó no tocarlo).
- **Ancla:** `¿Atención normal?` (salida 0) → ráfaga → `¿Bajar medio?`, o sea DESPUÉS de «Reportar mensaje (entrante)», `¿Comercio operativo?` y `¿Atención normal?`. El item del ancla es la respuesta del reporte (un HTTP en línea), no trae los campos del mensaje: se leen de «Interpretar entrada» (`fuente`, el que emite el mensaje; `campos.texto = 'texto'`). Lo que se reporta y guarda sigue siendo `textoReporte` de «Interpretar entrada», sin cambios.
- **Cableado:** «Decidir turno» usa `textoDelTurno` (de «Agrupar ráfaga», solo para `tipo` text, tope 3.000 caracteres) en lugar del texto crudo; la baja se evalúa línea por línea sobre el texto agrupado (un «no me escriban más» previo no se pierde). «Config del negocio» propaga `rafagaApagada` (solo con `true`) desde la respuesta de `configuracionFlujo`.
- **Desvíos (mensajes que se responden por otra rama o no llegan al agente) y qué pasa:** (1) «Comercio no operativo» y (2) «Uso extendido» van ANTES del ancla: un mensaje desviado ni espera ni consulta; si cambian a mitad de una ráfaga, el texto anterior (callado por él) queda sin respuesta propia, pero la persona recibe el aviso de cortesía o el aviso fijo (fijado en `agenda-minima-rafaga.test.ts`). (3) Número extranjero (filtro de «Interpretar entrada»): se descarta toda la ráfaga, nadie queda huérfano. (4) Reenvío de Meta (mismo id): no se contesta dos veces. (5) Modo prueba: sin reporte no hay ráfaga. (6) Medios, listas y botones: no esperan y son separadores. Los desvíos que ocurren DESPUÉS del ancla (emergencia, recepción, doctor, baja, menú, cita) los responde la ejecución agrupada, UNA vez.
- **Limitación declarada (core):** «Procesar respuesta» y los detectores comunes miran solo el último texto; en Bellido la decisión (emergencia, recepción, baja, cita) sale de «Decidir turno» con el texto agrupado.
- **Riesgos residuales (documentados en `rafagas.md`, fijados por la suite):** 7 o más textos seguidos a menos de 1,5 s dejan el más viejo sin respuesta; la consulta caída de una ejecución duplica un texto (lado seguro) o, si era la que debía responder, pierde los callados.
- **Pruebas:** `admin/pruebas/agenda-minima-rafaga.test.ts` (ejecuta el JSON versionado).

- **Ventana de recepción duplicada a propósito (22/11/2026):** «Armar mensajes» anota el último mensaje entrante del número de recepción en `sd.av.ventana` (`apAnotarEntrante`, core `conversacion/aviso-recepcion.js`, 23 h 30 min) para elegir texto o plantilla ANTES de enviar el aviso a recepción. «Preparar guardado» anota lo mismo en `guardadoDeMedios.recepcionMs`, pero esa rama corre DESPUÉS de la respuesta (el aviso vería la ventana atrasada un mensaje) y puede estar apagada; por eso no se reutiliza. Si algún día el guardado se mueve antes de «Armar mensajes», se unifican.

## El trato de los textos fijos: tuteo o usted (04/12/2026; sin publicar)

- **Decisión de Andres (04/12/2026):** solo dos tratos, tuteo y usted; el texto fijo NUNCA vosea. El aviso de uso extendido se corrige solo en Bellido (el servidor no se toca).
- **Cómo:** los textos fijos al paciente siguen escritos en tuteo y cada literal pasa por `agmT(x)` (`Flujos/src/core/sin-agente/agenda/utilidades-de-nodo.js` desde la tanda 1; antes, `src/nodos/_comun.js`), que con `voz.tratamientoClave === 'usted'` devuelve `utAUsted(x)`. Se convierte el literal, nunca el mensaje ya armado (nombres, direcciones y textos del panel quedan intactos). Quedan fuera los saludos prellenados que escribe el paciente y los avisos a recepción.
- **Incluido desde el core (nunca copiado):** `Flujos/src/core/texto/utilidades-de-texto.js` (`utAUsted`), delante del código propio de «Config del negocio», «Comercio no operativo» y «Armar mensajes» (`construir.mjs`, `NODOS_CON_TRATO`).
- **«Config del negocio»:** `voz.tratamientoClave` (solo `tu` o `usted`; otro valor o ausente, `tu`). Con usted, los textos que conservan el valor de `RESPALDO` pasan por `utAUsted`, y la instrucción «Tutea…» del prompt (la del respaldo o la de «Config base») sale «Trata siempre de usted…». Lo que el comercio escribió en el panel no se toca.
- **«Uso extendido»:** texto propio por trato (tuteo «Gracias por tu paciencia. Para atenderte mejor…», usted «Gracias por su paciencia. Para atenderle mejor…»); ya no usa `mensajeFijo` del servidor ni `atencionMensajeFijo`.
- **Sin botón:** las expresiones de «Armar mensajes» que quitan el texto que nombra un botón inexistente (sin número de recepción) entienden también «toque/tóquele».
- **Mensajes por conversación: 0.** Nodos: sin cambio. Pruebas: bloques «el trato…» y «con usted…» de `admin/pruebas/agenda-minima-flujo.test.ts`, con la referencia de tuteo `admin/pruebas/referencias/agenda-minima-textos-tuteo.json`.
- **Tabla del core:** los huecos que tenía `UT_USTED` («Respóndeme», «me repites», «atenderte», «Disculpa,») ya están cerrados (04/12/2026, `core/ut-usted-frases-agenda`); el usted se puede encender sin más cambios aquí. Solo los campos `mensaje*` del respaldo pasan por `utAUsted` (no las palabras clave ni el nombre del negocio).

## B4 (08/12/2026): variantes declaradas

«Normalizar entrada», «Config del negocio», «Uso extendido», «Comercio no operativo» y «Carga de entrada» ya no viven en `src/nodos/`: son las variantes declaradas de `Flujos/src/core/sin-agente/agenda/` (sin nombres de cliente) y `construir.mjs` las incluye al final del nodo. Las listas de palabras clave del cliente (`palabrasClaveDoctor`, `palabrasClaveClinicas`) son dato de su «Config base» (`flujo.plantilla.json`). Ver `Flujos/src/core/VARIANTES.md`.

## Negativa sin respaldo (10/12/2026; pieza común `Flujos/src/core/texto/negativa-sin-respaldo.js`)

- **Incluida desde su fuente, nunca copiada:** `construir.mjs` (`conNegativa`) la pega byte a byte delante del código propio de «Armar mensajes».
- **Propio de Bellido (11 líneas en `src/nodos/armar-mensajes.js`, tope `codigo-propio.json` sin subir):** `niegaSinRespaldo(texto)` y su enganche en `ofrecer` / `responder`: si la redacción válida del modelo niega algo que ningún dato respalda, el turno transfiere (aviso a recepción + botón, derivación en positivo) y la oferta de ese turno no se muestra. Una consulta de disponibilidad respondida con horarios NO deriva y conserva sus botones.
- **Datos (en «Config base»):** `negativaSinRespaldo` (`si` la enciende), `negativaSinRespaldoTemas` y `negativaSinRespaldoRespaldos` (listas `a|b|c`); la lectura de los tres campos vive en core (`CAMPOS_BASE` de `Flujos/src/core/sin-agente/agenda/config-del-negocio.js`).
- **Mensajes por conversación: 0 al paciente; un aviso a recepción por cada derivación.** Pruebas: `admin/pruebas/tenants/bellido/negativa-sin-respaldo.test.ts`.

## Tanda 1: utilidades de nodo y atención pasan a core (23/12/2026; sin publicar)

- **Qué se movió, sin reescribir nada (partición por líneas de `src/nodos/_comun.js`, 149 líneas):**
  - A core, `Flujos/src/core/sin-agente/agenda/utilidades-de-nodo.js` (82 líneas): `cnNodo`, `cnPrimero`, `cnTodos`, `cnCfg`, `agmT`, `cnNorm`, `cnDigitos`, `cnRecorte`, `cnRegexDeLista`, `cnTextoDeGemini`, `cnJsonDeGemini`.
  - A core, `Flujos/src/core/sin-agente/agenda/atencion-del-telefono.js` (20 líneas): `cnAtencion`.
  - Queda propio: `src/nodos/_comun.js` (16 líneas: encabezado y constantes) y `src/nodos/_estado.js` (28 líneas: estado por teléfono).
- **Armado:** `construir.mjs` (`COMUN`) une las cuatro partes en el orden `_comun.js`, `utilidades-de-nodo.js`, `_estado.js`, `atencion-del-telefono.js`.
- **Líneas de código propio:** 2957 medidas antes y 2852 después: la tanda quita 105. El tope declarado era 3246 (289 líneas de holgura sin usar) y baja a 2852 (`docs/arquitectura/codigo-propio.json`).
- **Mensajes por conversación: 0.** Los dos JSON son idénticos byte a byte a los de `main`: no hay nada que publicar.
