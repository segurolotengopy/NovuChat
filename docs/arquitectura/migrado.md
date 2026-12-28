# Qué significa «migrado» (etapa 0 de la migración de flujos, 12/11/2026)

Un flujo está **migrado** cuando vive en `Flujos/clientes/<t>/` y cumple los siete puntos de abajo. El tablero con una fila por
flujo es `docs/arquitectura/migracion.md`; lo ejecuta `admin/pruebas/core/migrado.test.ts` (módulo
`admin/pruebas/core/migracion/migrado.ts`). Decisiones de Andres del 12/11/2026: se migra ya y se unifica después («camino
corto»); la comparación «byte a byte» es contra el JSON versionado en `main`, con la diferencia frente al flujo vivo declarada en
la fila del flujo; **la mudanza nunca publica**; los flujos sin agente de n8n entran como excepción con vencimiento (máximo 90
días); doctoras, `bellido-agendamiento.json` y `novuchat-onboarding.json` quedan **congelados**, sin mudarse.

**La etapa 0 no arregla ningún flujo.** Lo que hoy no cumple un punto entra como excepción declarada, con dueño y fecha, en la lista
cerrada `admin/pruebas/core/migracion/excepciones.ts`, que solo puede bajar (tope medido, vencimiento a no más de 90 días). Las que quedaban se renovaron
una sola vez el 28/12/2026, por tandas, y avisan antes de vencer: `excepciones-con-fecha.md`.

| Punto | Qué exige | Quién lo comprueba |
|---|---|---|
| **M1** | Existe `Flujos/clientes/<t>/` con `PROPIO.md`, y el JSON vive ahí. | `migrado.test.ts` (`problemasDeMigrado`) |
| **M2** | El constructor sale 0 con `construir.mjs --verificar` (o el ensamblador, `admin/scripts/ensamblar-flujo.mjs verificar`, dice «idéntico»). Sin constructor no hay mudanza. | `migrado.test.ts`; los constructores y `ensamblador.test.ts` |
| **M3** | El sha256 del JSON es igual a la `huella` de su fila en el tablero: una mudanza no cambia un byte ni publica cambios pendientes. | `migrado.test.ts` |
| **M4** | Cada nodo común del flujo —los cinco (Normalizar entrada, Config del negocio, Procesar respuesta, Uso extendido, Comercio no operativo) y los dos de la capa común experimental (Carga de entrada, Puerta del turno)— INCLUYE una variante declarada de `Flujos/src/core` (la lista cerrada de `VARIANTES.md`: igual a ella, o terminado en ella), o tiene excepción. «Carga de entrada» y «Puerta del turno» tienen UNA variante cada una en core (`Flujos/src/core/sin-agente/turno/`, 13/11/2026): el flujo que lleva otra versión es excepción hasta que se unifique. Un nodo Set de DATOS (tipo `n8n-nodes-base.set`, sin `jsCode` ni ninguna expresión `=`/`{{ }}`) no tiene lógica que unificar y cumple (07/12/2026); una sola expresión de lógica lo hace fallar. | `core/nucleo-comun.test.ts` sobre todos los flujos de producción; `migrado.test.ts` sobre los mudados |
| **M5** | La red `NIEGA_IA` viene de una fuente declarada, o tiene excepción. Core declara DOS (decisión de Andres, 13/11/2026; unificarlas queda para después): la de `core/procesar-respuesta.js` (idéntica en sus tres variantes, sobre texto tal cual) y la de `core/texto/niega-ia-normalizado.js` (sobre texto normalizado). El flujo lleva el literal EXACTO de una de ellas, con cualquier nombre de constante. **Tercera fuente (07/12/2026):** la lista «negar ser una IA» de `core/texto/filtro-redaccion.js`, derivada al armar por `Flujos/clientes/agenda-minima/regla-identidad.mjs`: cumple el flujo que lleva EXACTA la línea `const NIEGA_IA_CORE = new RegExp(…)` que esa derivación produce hoy y la usa (`if (algun(NIEGA_IA_CORE)) return false;`) en el mismo nodo. **Vía de «modelo sin salida al cliente» (07/12/2026, ronda 1 de seguridad): lista cerrada POR ARCHIVO, solo las dos venta mínima de Q'Taco, con la huella sha256 de su contenido (`HUELLAS_SIN_SALIDA_AL_CLIENTE`), más una forma necesaria (sin agente; `generationConfig` solo en código que arma el cuerpo, con `responseSchema` de campos de una lista cerrada; ningún modelo conectado directo a un envío ni leído por nombre desde un envío en ninguna forma de n8n). No es una regla general porque el recorrido completo SÍ alcanza un envío desde el modelo de venta mínima (pasa por código): que ese código no copie prosa lo prueba «texto fijo de identidad». Si un JSON de la lista cambia, su huella cambia y la vía se cierra hasta que `seguridad` revise y se actualice. Una copia propia distinta de la red nunca se rescata por estas vías. | `core/niega-ia.test.ts` (estático); `migrado.test.ts` |
| **M6** | Las siete pruebas comunes de invariantes lo recorren, descubriéndolo del disco con la lista única (`admin/pruebas/lib/flujos-de-cliente.ts`): `entregas`, `ux-derivacion`, `capacidades-comunes`, `flujos-origen`, `niega-ia`, `error-workflow-por-nombre` y `guardado-obligatorio`. | Cada una de las siete; `migrado.test.ts` verifica que usan la lista única |
| **M7** | Tiene fila en la tabla de clientes de `docs/versiones-por-cliente.md` (cabecera «Cliente \| `--env` \| Flujo versionado»), con su ruta completa entre comillas invertidas (`Flujos/<carpeta>/<json>`, en `experimental/` o `clientes/`). | `migrado.test.ts` |

**B4 (08/12/2026): variantes declaradas de esqueleto.** M4 reconoce además las 11 variantes de `Flujos/src/core/sin-agente/{agenda,venta-minima,chat}/` (`VARIANTES_DE_ESQUELETO` en `comprobaciones.ts`; `Flujos/src/core/VARIANTES.md`). Se cerraron las
16 excepciones `nucleo-comun` de agenda mínima (5), venta mínima Q'Taco y qtaco-3727 (4 y 4) y el chat (3): el tope de `nucleo-comun` pasa de 20 a 4 y `TOPE` de 37 a 21 (quedan solo las de captación mínima, congelada). Cambiar el tope exige revisión de `seguridad`.
La huella de los dos JSON de venta mínima no cambió (la vía de `HUELLAS_SIN_SALIDA_AL_CLIENTE` sigue intacta); cambiaron las de agenda mínima y del chat (sin publicar).

## La lista única

`flujosVersionados()` descubre del disco todo `*.json` de `Flujos/` con `nodes` y `connections` (no plantillas ni copias locales), esté
en la raíz, en `experimental/` o en `clientes/`. `flujosDeProduccion()` le quita las copias `.prueba` y `.ensayo-demo-a`. Un flujo
nuevo, o uno que se muda de `experimental/` a `clientes/`, entra solo a las siete pruebas; nadie edita una lista a mano.

## Las excepciones

Clave `<json>#<regla>#<nodo>`, con `dueno`, `vence` (AAAA-MM-DD, a no más de 90 días de `ALTA`, 2026-11-12), `motivo` y `desde`. Reglas:
`nucleo-comun` (M4), `niega-ia` (M5), `error-workflow-por-nombre`, `ux-derivacion`, `capacidades-comunes`, `flujos-origen` y `entregas`.
Cada prueba común exige tres cosas: que toda violación de hoy tenga su excepción, que ninguna excepción **sobre** (si el flujo ya cumple,
hay que borrarla) y que la clave nombre un flujo que existe. `TOPE` y `TOPE_POR_REGLA` fijan cuántas hay (21 el 28/12/2026; llegaron a 70 y eran 114: se cerró la del armador de la redirección; la etapa 1 bajó 13 de `flujos-origen`, que ya no tiene ninguna, y 3 de `capacidades-comunes`, que quedan en 10, porque los flujos sin agente tienen su propio contrato: `faltantesDeMediosSinAgente` y `cumpleElOrigenSinAgente`; y bajaron 9 de `niega-ia`, que quedan en 4, pues core declara dos expresiones; y bajaron 16 de `nucleo-comun`, que quedan en 38 (4 por declarar las dos variantes de venta digital, «Normalizar entrada» y «Config del negocio», que incluyen Walisuma y Casa Bermejo desde `core/sin-agente/venta-digital/`; y 12 porque «Carga de entrada» (8 flujos: Antonio, Rubén, Emma, Evy, Walisuma, Casa Bermejo y las dos doctoras) y «Puerta del turno» (4: Antonio, Rubén, Walisuma y Casa Bermejo) pasaron a archivo único de core; la «Puerta del turno» de Emma, Evy, las doctoras y el chat propio, y la «Carga de entrada» de agenda mínima, captación mínima (congelada), el chat propio y venta mínima se comportan distinto y conservan su excepción)).
El techo está además en `tope-fijado.ts` (`ALTA_FIJADA`, `TOPE_MAXIMO`), literal y aparte: subir el tope obliga a tocar DOS archivos.
Cambiar `ALTA`, `TOPE`, `ALTA_FIJADA`, `TOPE_MAXIMO`, una tanda de `renovacion.ts` o un `vence` exige pasar por el agente `seguridad`. Límite conocido de M4:
`incluyeVariante` rechaza un `return` de nivel superior (columna 0) antes de la variante, pero no un `return` indentado dentro de un bloque que
corra siempre ni un `throw` previo. La identidad de un flujo no depende de su carpeta: una excepción o una fila del tablero
sobrevive a `git mv` de `experimental/<x>/` a `clientes/<x>/`.

## Excepción permanente: `latido-n8n.json` queda a mano

Por decisión de Andres (botón del 07/12/2026), `latido-n8n.json` conserva el armador `ninguno` **a propósito y para siempre**: su JSON a mano es la fuente y no se le extrae manifiesto. Motivo: un monitor no depende de lo que vigila; si el latido se armara con el ensamblador, un fallo de `Flujos/src/` o del ensamblador lo dejaría ciego justo cuando hace falta. Los otros barridos (`agendamiento-seguimientos`, `agendamiento-senas-vencidas`, `error-envio-incierto`) sí tienen manifiesto. Ninguna prueba exige manifiesto a todo barrido: el ensamblador lo trata como «sin manifiesto, idéntico por definición».

## Cómo se muda un flujo

El procedimiento (`docs/arquitectura/mudanza.md`) llega con la primera mudanza. Lo que fija esta etapa: la fila del tablero pasa a `mudado`
con la huella del JSON versionado; el JSON no cambia un byte; **no se corre `publicar-flujo.sh` ni `flujo-de-prueba.mjs`** en un PR
de mudanza; y las excepciones de M4 y M5 del flujo se conservan hasta que se cierren en la etapa 1.
