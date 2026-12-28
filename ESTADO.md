# ESTADO — dónde está NovuChat, en una pantalla

> **Se reescribe entero en cada cierre de jornada; nunca crece.** Lo que se
> decide y se descubre va a **`bitacora/<aaaa-mm>.md`** (solo para agregar,
> lo más nuevo arriba); lo que se puede derivar de git, GitHub, la nube y n8n
> lo imprime **`./scripts/estado-generado.sh`** (`--proyecto <id>` para la
> nube, `--sin-nube` para lo demás). Al retomar, leer esto primero, después la
> bitácora del mes. **Nunca contiene secretos**: solo estado, decisiones y
> próximos pasos. (`Analisis/41` §5.5 y §9.4.)

**Última actualización:** 2026-12-28 (Walisuma; servidor v0.47.0 y CRM; Casa Bermejo, CEAMI y chat de NovuChat, del 25/12; cierre de la rearquitectura, del 2026-12-08; el resto, del 2026-11-07), armada desde git, `docs/versiones-por-cliente.md`
y la bitácora; `./scripts/estado-generado.sh` **no se corrió** (necesita nube, n8n
y Firestore). Lo que no se pudo verificar dice «sin verificar». El detalle del día
está en `bitacora/2026-12.md`.

## En producción

- **Rearquitectura cerrada (08/12/2026):** los cinco puntos del cierre están en `main` (#1258, #1260, #1261, #1264, #1266, #1267). Bellido y el chat de NovuChat se republicaron desde `main` `27a5e025` (seco posterior: coinciden) y respondieron en una prueba real por WhatsApp. Fuera del cierre: B6/B7 (Principal, antes del 10/02/2027), D1 de los `.js`, C1 y C2.

- **Casa Bermejo (27/12/2026):** EN PRODUCCIÓN, vivo = `main` `820d273c` (PR #1471), 90 nodos, con el control de respaldo encendido: sin respaldo en los datos, la respuesta no sale y pasa con recepción. Recorrido de compra
  probado desde Bolivia. Faltan un teléfono +54, el QR vencido y la entrada desde un anuncio. Silvana todavía no prueba.

- **Chat de NovuChat (25/12/2026):** vivo = `main` `d3124dbf`, 84 nodos; conoce el anuncio de origen (sin probar con uno real).

- **CEAMI, demostración (26/12/2026):** vivo = `main` `c847e7a1`, 106 nodos, en la línea del Demo B. **No se toca hasta nueva orden de Andres: la van a reformular.**

- **Datos del asistente sin PR (26/12/2026):** probado en real en Centurion (cambiar, activar y volver atrás). **Encendido en Casa Bermejo desde las 20:05:** su nombre y su guion se leen de la base (versión 1), así que publicar el flujo ya no los cambia. Apagado en los demás.

- **Walisuma (28/12/2026): EN PRODUCCIÓN**, vivo = `main` `0cfcdda5` (PR #1477), 89 nodos, publicado a las 08:53, con el control de
  respaldo encendido (no revisa el detalle de cada línea del pedido). Sin probar en esta versión: un pedido completo con QR, el QR
  vencido y la entrada desde un anuncio.

- **Shady Curi, demo «Centurion» (24/12/2026):** flujo activo en la línea boliviana de demostración (alias `cliente13`), publicado
  desde `main` `10c06345` (70 nodos, Haiku, envío por el relé); comercio `shady-curi` en la consola (plan Pro, demostración) y miniCRM
  propio. Probado en real: saludo, ficha en PDF, fila en el miniCRM, aviso a quien atiende (aceptado por Meta; falta que recepción
  confirme que lo recibió) y «Tomar» por el relé con texto, imagen, PDF, nota de voz y archivo de texto (25/12, servidor `v0.45.0`,
  flujo de salida del alias recargado, 21 nodos). Sin encender: «Retomar» (falta la plantilla). Sin probar: medios entrantes y la nota
  de voz grabada desde el micrófono de la consola. Detalle en la bitácora.

- **Consola y Functions:** `v0.47.0`, en producción desde el 28/12/2026 (`8fb7b669`), con la copia hacia el CRM
  propio (módulo `crm-externo`) apagada por omisión y encendida el 28/12 en NovuChat, Centurion, Q'Taco, Walisuma, Casa Bermejo y Bellido. Antes, `v0.46.0`, del 26/12/2026 (10:50), con los datos del asistente
  sin PR apagados. Sin probar por WhatsApp después de esa versión. Antes, `v0.45.0` (25/12); `v0.40.0`, del 20/12/2026 (tarde): «Quitar» de
  Contactos pide confirmación, «Guardar» dice por qué está deshabilitado, textos sin «acá» ni
  recortes, y el servidor rechaza que un administrador se quite a sí mismo (PR #1388; verificado
  en staging, y en producción la versión desplegada). Antes, `v0.39.1` (20/12) y `v0.39.0` (18/12): en
  Productos, «Agregar» va arriba con un botón que abre los campos y deja subir la foto; primera
  etiqueta con las Functions por tandas (3 tandas, sin error de cuota). `v0.39.1`: el área de un
  producto se guarda con la forma que el comercio ya usa (verificado en Ensayo el 20/12: alta con foto, edición
  en la fila e importación por planilla). Sin verificar: la página pública del catálogo de
  Walisuma, que solo se abre desde un chat real. Antes, `v0.38.0` (16/12): Configuración
  muestra solo los campos que el asistente de cada comercio usa (los 8 comercios tienen anotado su
  tipo), guarda aunque falte el número de recepción, el menú va agrupado y las explicaciones van
  detrás de un «?». Probado por WhatsApp en CEAMI (16/12): la dirección y el horario
  cambiados en la consola llegan al asistente. Detalle en `bitacora/2026-12.md`.
- **miniCRM:** no cambia nada para los 12 comercios existentes (ninguno tiene
  `config/crm` ni `enlaces/minicrm`). La edición por Gmail sigue apagada sin
  `GOOGLE_OAUTH_CLIENT_ID`; encenderla toca el `.env`, la compuerta `diff` y su
  prueba (`docs/arquitectura/modulos/crm.md`).
- **Flujos de n8n:** la tabla viva es `docs/versiones-por-cliente.md`. Q'Taco corre
  «Venta mínima v0»; PR-4a y PR-4b (#814, con el Auxiliar 3) están versionados y
  sin publicar. El Demo A está apagado desde el 01/12/2026 (ver más abajo).
- **CEAMI, Demo A y Demo B (03/12/2026):** CEAMI (`ceami-demo`, 106 nodos) está
  publicado desde `main` `45f030d1` (02/12, 16:18) y entra por el receptor en la
  línea que era del Demo B; falta probar comprobante como foto, «Otra consulta» y
  Baby Gym/Talleres. El Demo A está **apagado desde el 01/12** (excepción declarada;
  pendiente un PR con la entrada del receptor para mudarlo a una línea nueva). El
  Demo B vivo está atrasado respecto del versionado y no se republica hasta tener
  entrada del receptor y línea (excepción declarada). Detalle en
  `docs/versiones-por-cliente.md` y `bitacora/2026-12.md`.
- **Clínica Platinum:** dada de baja el 11/11/2026 (reclamo 58). No es cliente ni
  demo; sus tres flujos de n8n quedaron apagados (lo informó la sesión Principal,
  sin verificar desde acá). Quitar su nombre del código va en un PR aparte.
- **Copia base `~/NovuChat`:** atrasada 2.694 commits; da falsos atrasos en
  `estado-de-versiones.sh`. Desde un worktree al día, el Demo A solo difiere
  en «Preparar imagen» y los settings del flujo, y así lo declara
  `docs/versiones-por-cliente.md` (comprobado el 06/11).

## Obra

- **Chat de captación:** #813 (guarda de construcción) fusionado; un PR en marcha la
  reemplaza por un parser (número y estado: sin verificar). La publicación del chat
  con la ficha espera confirmar que la credencial del Trigger no es la de
  AAB1-WA-Prod.
- **Q'Taco PR-4b (#814):** fusionado; falta publicar el flujo (ensayo en el Demo A
  y «sí» de Andres).
- **Planes y bolsas, H2/H3, bloque 2 de Core:** su último estado conocido es el del
  17/10 en `bitacora/2026-10.md`; no se revalidó en este cierre (sin verificar).

## Lo próximo

1. PR con la entrada del receptor para el Demo A (mudarlo a una línea nueva) y publicar Q'Taco PR-4a/4b con ensayo previo.
2. 20/11/2026: una persona renueva la llave de la API de n8n «NovuChat» (vence el
   27/11; la «Principal» no vence).
3. `migrar-ejes` ya no es pendiente: se aplicó el 07/11/2026 con el «sí» de
   Andres (solo pone `modelo = gemini-3.5-flash-lite` en 6 fichas que decían
   «ninguno»; no toca plan, modalidad ni titularidad ni crea `cuenta/estado`).
   El segundo seco dio 0 cambios. Ver la bitácora del 07/11.

## Requiere a Andres (cada una con su «sí»; las corre Claude)

1. Cada etiqueta, publicación de flujo y operación en producción.
2. Confirmar la credencial del Trigger del chat antes de publicarlo.

## Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Invariantes del proyecto | `CLAUDE.md` |
| El dinero de cada decisión técnica | `docs/base-comercial.md`; límites: `docs/arquitectura/limites.md` |
| Arquitectura por zona y módulo, con el índice de `admin/DISENO.md` | `docs/arquitectura/indice.md` |
| Estado derivable (etiqueta, Functions, flujos, tenants) | `./scripts/estado-generado.sh` |
| Decisiones y hallazgos | `bitacora/2026-11.md`, `bitacora/2026-10.md`, `bitacora/2026-09.md`, `bitacora/2026-08.md` |
| Versión publicada por cliente | `docs/versiones-por-cliente.md` |
| El plano de la rearquitectura y el tablero | `Analisis/41-arquitectura-por-capas.md`; `Prompts/COORDINACION.md` |
| Ciclo de vida del cliente | `docs/clientes/CICLO-DE-VIDA.md`; runbooks en `docs/alta-cliente/` y `docs/pase-a-produccion/` |
| Parámetros e identificadores | `CONFIGURACION.md` (y `CONFIGURACION.local.md`, ignorado) |
