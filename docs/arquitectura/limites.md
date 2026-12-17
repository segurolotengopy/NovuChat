# Límites comerciales: dónde se hace cumplir cada uno

> Copia del §7 de `docs/base-comercial.md` (antes `CLAUDE.md` «Base comercial»
> §7), puesta junto a los manifiestos porque cada módulo declara sus límites y
> esta tabla dice en qué zona se hacen cumplir y en qué estado están. **La
> fuente es `docs/base-comercial.md`**; si las dos difieren, manda aquélla y se
> corrige ésta. Con el registro de módulos (F2), cada fila de la tabla pasa a
> ser la clave `limites` del manifiesto del módulo dueño, o de Central cuando
> el límite no es de ningún módulo (`conversaciones`, `cambiosIncluidos`).

| Límite | Zona dueña |
|---|---|
| Agendas por plan | módulo Agenda |
| Conversaciones incluidas | Central (cuenta), lo cuenta el Core |
| Bloque de 25 respuestas por conversación | Core (conteo) |
| Umbrales de operador y bloqueo | Core (conteo), parametrizables por empresa desde Plataforma |
| Ítems del catálogo que van al prompt | módulo Productos |
| Productos del catálogo por plan | módulo Productos |
| Campañas simultáneas por plan | módulo Campañas |
| Aviso de consumo al 80 % | Central (cuenta) |
| Cambios de configuración incluidos al mes (`cambiosIncluidos`, F1) | Central (cuenta) |
| Medios guardados o anotados (aprobado por Andres el 30/10/2026, contrato de medios v2 §7.4): por comercio y día 3.000 medios y 3 GiB (bajó de 15 GiB); por teléfono y día 100 medios y 500 MiB (`429 cupo_telefono_lleno`), en la misma transacción del cupo; constancia de tope superado a lo sumo 50 por día; topes por tipo: imagen 5 MB, audio 16 MB, video 16 MB, documento de cualquier tipo 16 MB. **Constantes de seguridad y de costo de almacenamiento, no de plan:** no se venden ni cambian por plan, frenan un token filtrado o un cliente que manda archivos sin parar; por eso viven como constantes en un solo bloque de `guardarMedio.ts` y no en el plan ni en `docs/base-comercial.md` | Core (`guardarMedio`, contador `cuposDeMedios`) |
| Visor de medios: 60 vistas por hora y 300 por día por usuario (global, propio de los medios, no comparte cupo con el de comprobantes; cifras del integrador del 30/10/2026, ajustables, en `TOPE_POR_HORA`/`TOPE_POR_DIA` de `verMedio.ts`). Freno contra abuso, no límite de plan | Core (`verMedio`, contador `topesDeMedios/{uid}`) |
| Adjuntos enviados como persona: 50 archivos y 500 MiB por comercio y día de La Paz (`TOPE_DIARIO_DE_ADJUNTOS`, `TOPE_DIARIO_DE_BYTES_ENVIADOS` en `enviarAdjuntoComoPersona.ts`). Constantes de seguridad, no de plan; cada adjunto cuenta además como 1 mensaje de persona en los topes del plan | Core (`enviarAdjuntoComoPersona`, contador `topesDeEnvio`) |
| Rescate de 22 h: uno por conversación y comercio, para siempre (marca `rescate`, no se borra). Regla de negocio, no de plan | módulo Pedidos (`reclamarRescates`, transacción que vuelve a leer y decidir; `rescates.test.ts` «uno solo, siempre») |
| Comparación de la foto del cliente con las fotos de referencia (foto exacta; Andres, 07/12/2026): 300 por comercio y día de La Paz y 20 por teléfono y día (`TOPE_DIARIO_POR_COMERCIO`, `TOPE_DIARIO_POR_TELEFONO_DE_COMPARACION` en `fotoDeReferencia.ts`; el teléfono se guarda como seudónimo), contados en una transacción ANTES de llamar al modelo; pasado el tope, `429` sin llamada. Foto del cliente de hasta 5 MB. Constantes de seguridad y de costo, no de plan | módulo Pedidos (`compararFotoDeReferencia`, contador `cuposDeComparacion`; `foto-de-referencia.test.ts`) |
| Rescate de 22 h: 20 por corrida y 150 por comercio en 24 h (`TOPE_POR_CORRIDA`, `TOPE_DIARIO_POR_COMERCIO`), aproximado: llamadas concurrentes pueden pasarse en hasta 20 cada una (aceptado el 05/11/2026). Constantes de seguridad y de costo, no de plan | módulo Pedidos (`count()` sobre `rescate.enviadoEn`; `rescates.test.ts` «topes») |
| Rescate de 22 h: franja horaria de 08:00 a 21:00, hora de La Paz (UTC-4 fijo). Fuera de la franja el servidor responde `fuera_de_franja` y no lee ni marca nada; al abrirse (08:00) salen las conversaciones con 22 h a 23 h 30 min de silencio, y las que ya pasaron de `MS_HASTA` (ventana de 24 h por cerrar) no se mandan nunca. Decisión de Andres del 06/11/2026. Regla de negocio y de seguridad, no de plan | módulo Pedidos (`dentroDeFranja` en `reclamarRescates`; `rescates.test.ts` «franja horaria», `rescates-decision.test.ts`) |

### 7. Todo límite comercial se hace cumplir en el SERVIDOR

**Un límite que solo existe en la pantalla no existe.** La consola arma la
petición desde el navegador: esconder un campo, deshabilitar un botón o no
dibujar una fila **no impide nada**. Es el mismo criterio que `admin/DISENO.md`
§4sexies.2 ya aplica a la política de capas, ahora extendido a lo comercial.

**Dónde va cada límite:**

| Límite | Se hace cumplir en | Estado |
|---|---|---|
| **Agendas por plan** (1 / 5 / hasta 10) | `firestore.rules`, al crear un funcionario: contar los activos y leer el plan de `cuenta/estado` | **Hecho (H2b-9).** `contadores/agendas` cuenta los calendarios distintos de funcionarios activos; la regla lee `cuenta/estado.limites.agendas` y niega la agenda N+1. Conteo inicial: `contar-agendas.mjs` (seco por defecto). `pruebas/modulos/agenda/limite-agendas.test.ts` |
| **Conversaciones incluidas** (BYOC 200 / 500 / 1.000; Meta incluido 100 / 220 / 500; en producción hoy el servidor corta en 100 / 220 / 500; en `main` el tope sale de la tarifa de la cuenta y sale con la etiqueta del Bloque 1, `docs/base-comercial.md` §3) | `ingesta.ts`, dentro de la transacción que ya cuenta: `estadoDeServicio` (`prepago.ts`, puro) decide `sin_conversaciones` con la copia `cuenta.limites.conversaciones`, descuenta la bolsa y anota `cuenta.corte`; `configuracionFlujo` corta con el 409 que los flujos ya obedecen | **En `main` en modo observación** desde el 20/09 (`prepago/modulo-y-cortes`, `DISENO.md` §4undecies): el corte se calcula, se anota con `aplicado: false` y se cuenta lo perdido, pero **no corta** hasta que Andres encienda `plataforma/prepago.corteActivo` con `fijarCortePrepago`. Solo con `modalidad`; una demostración no se corta nunca. `pruebas/plataforma/prepago-ingesta.test.ts`, `prepago-configuracion.test.ts` |
| **Bloque de 25 respuestas por conversación** (la 26 factura otra) | `ingesta.ts`, en la misma transacción que cuenta (`mensajesVentana`, `bloquesAdicionales`) | **Hecho el 13/09** en `cobro/bloques-de-25`, con `pruebas/conteo-bloques.test.ts` |
| **Umbrales de operador y bloqueo** (50 / 100, por empresa) | `atencion.ts` decide; la ingesta anota `atencionEstado` y cuenta; `configuracionFlujo` devuelve `atencion.estado` si el flujo manda `telefono` | **Servidor en `main` desde el 13/09** (`pruebas/umbrales-atencion.test.ts`). **Flujos A y B obedecen en el JSON versionado** (`flujos/umbrales-atencion`, `pruebas/flujos-umbrales.test.ts`): `Traer configuración` manda `telefono` y `¿Atención normal?` bifurca antes del agente. **Falta publicarlos**, después de `v0.2.0`, y probarlos contra un teléfono real |
| **Ítems del catálogo** que van al prompt | `configuracionFlujo`, al armar la respuesta | Hoy hay `limit(200)`, sin corte por plan |
| **Productos del catálogo por plan** (20 / 100 / 500) | `firestore.rules` al crear o borrar un producto, en el mismo lote que el contador `contadores/catalogo`; la importación en lote por la callable `importarCatalogo` (`limiteCatalogo.ts`). El número es `limitesDeCuenta` de `planes.ts`: la copia `cuenta/estado.limites.productos` y, sin copia, el plan | **Hecho el 15/09** en `consolidado/planes-catalogo-storage`, con `pruebas/reglas.test.ts` («Límite de productos por plan») y `pruebas/modulos/productos/limite-catalogo.test.ts`. **Falta desplegarlo**, y el contador va ANTES que las reglas: `docs/seguridad/reglas-storage.md` §Despliegue |
| **Campañas simultáneas por plan** (0 / 3 / 10; el plan `byoc` de 2.000, 10; confirmado por Andres el 24/09) | `firestore.rules` en `config/campanas`: `lista.size() <= limiteCampanas()`, con la copia `cuenta/estado.limites.campanas` (0 a 10) o el plan; `configuracionFlujo` recorta al tope de hoy | **Hecho el 24/09** en `claude/bellido-eleccion-del-menu`, con `pruebas/campanas-reglas.test.ts` y `pruebas/campanas.test.ts` (`DISENO.md` §4sexdecies). **Falta desplegar** reglas y Functions |
| **Mensajes de seguimiento fuera de 48 h y extensión de 48 h** (`Analisis/50` §3) | `ingesta.ts`: hora del último entrante, evento «seguimiento» con reserva antes del envío, contador y corte propios; bolsa de 300 por 10 en Pagar | **No existe todavía.** Bloque 2 (decisión de Andres, 17/10/2026). Lo que sí está en `main` es la venta y el saldo de la bolsa: `bolsaPermitida` (`prepago.ts`) la rechaza mientras `VENTA_BOLSA_SALIENTES` sea `false`, y `pagos.ts` acredita `bolsaSalientes*`; `corteSalientes` lo escribe el Bloque 2 |
| **Aviso de consumo al 80 %** de las conversaciones del plan | `ingesta.ts`, en la transacción que ya cuenta: marca `cuenta/estado.avisoConsumo` una vez por mes. La consola lo muestra (tablero, estado de cuenta, cartera) y no lo calcula | **Hecho el 15/09** en `consolidado/planes-catalogo-storage`, con `pruebas/aviso-consumo.test.ts` (la ingesta real) y `pruebas/central/planes.test.ts`. Falta desplegar Functions. Desde el Bloque 1 (en `main`, sale con su etiqueta) el aviso ofrece la bolsa de la tarifa de la cuenta |
| **Adjuntos enviados como persona: 50 archivos y 500 MiB por comercio y día de La Paz** (constantes `TOPE_DIARIO_DE_ADJUNTOS` y `TOPE_DIARIO_DE_BYTES_ENVIADOS`; topes de SEGURIDAD, no del plan: frenan un token filtrado o una consola desbocada). Aparte, **cada adjunto cuenta como UN mensaje de persona** en los topes del plan (por conversación, por minuto, por día) | `enviarAdjuntoComoPersona.ts`, dentro de la transacción (contador `topesDeEnvio/a_{comercio}`), después de los del plan; un rechazo no consume cupo. Detrás de la bandera `personaPuedeEnviarMedios` | **En `main`** (B2). `pruebas/core/enviar-adjunto-como-persona.test.ts`: «los topes del PLAN» y «los topes de SEGURIDAD» (el 51.º y los bytes) |
| **Campaña saliente del chat: topes por tanda, por día y por reclamo** (`porTanda` 45, `porDia` 200, `porReclamo` 3, `ventanaDias` 60, `pausaErroresPct` 10, `pausaMinimoEnviados` 10, `pausaNoPct` 25; decisión de Andres del 27/11/2026). Un solo mensaje por contacto y campaña (`camp_<campana>_<dígitos>`, `tx.create`), una sola campaña en curso por número (puntero `campanaSalienteEnCurso`) y nunca más de `porReclamo` mensajes en vuelo. **Las cifras no están en el código ni en el plan:** se leen de `tenants/{t}/config/campanaSaliente` (documento de Core que solo escribe el servidor; sin él o ilegible, la campaña queda cerrada), porque dependen de la calidad del número y no de lo que se vende | Core (`salidaCampana.ts`: la transacción de materialización en el reclamo y la pausa por errores en `confirmarSalida`; contador `topesDeEnvio/c_{t}`). La pausa por «No» (`pausaNoPct`, desde `baseDePausa` y con `pausaMinimoEnviados`) también es límite del SERVIDOR (28/11/2026): `aplicarRespuestaDeCampana` en `bajas.ts` la decide en la transacción de la baja y deja `pausada/no` sin puntero. Módulo Campañas: `campana-saliente.mjs` autoriza UNA tanda por botón (rechaza `cupo > porTanda`, tanda repetida, tanda anterior abierta y una campaña `pausada/no`, código 4; el tope de 3 reanudaciones, `--calidad VERDE` y la negativa de reanudar con mensajes en vuelo son compuertas DEL OPERADOR, solo del script). `pruebas/core/salida-campana.test.ts` y `pruebas/modulos/campanas/campana-saliente.test.ts` |
| **Retomar: 7 días entre retomadas por conversación, 20 por día y 100 por mes por comercio**; por minuto, el mismo tope de la persona. Cada plantilla cuesta 0,0113 USD | `retomarConversacion.ts`, dentro de la transacción; las cifras las inyecta Central desde `limitesDeRetomar` (`planes.ts`) y Core no las escribe. Detrás de `personaPuedeRetomar === true` | **En `main`** (R1 a R4, R0 exporta la Function). Desplegada **apagada**: ningún comercio tiene la bandera. `pruebas/core/retomar-conversacion.test.ts` |

**La regla al agregar cualquier límite nuevo:**

1. **La regla del servidor es la que manda**, y es la que se prueba. Una prueba
   que solo verifica que el botón está deshabilitado no prueba nada.
2. **La pantalla acompaña**, para que el comercio no descubra el límite con un
   error rojo: avisa antes, explica por qué, y ofrece subir de plan.
3. **La prueba se escribe negando**: el negocio con el plan chico **no puede**
   crear la agenda número 2, ni construyendo la petición a mano. Es el patrón
   que `pruebas/reglas.test.ts` ya usa para el aislamiento entre comercios.
4. **Y el límite se lee del plan, no se escribe en el código.** Los números de
   esta sección cambian; la regla que los aplica, no.
