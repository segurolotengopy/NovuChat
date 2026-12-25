# Red de paridad del chat de NovuChat (etapa E0 de la migración a la nueva arquitectura)

Modelo: `../casa-bermejo/PARIDAD.md` y `../walisuma/PARIDAD.md`. Parte común (tipos, `canonico`, comparador y tabla de diferencias): `admin/pruebas/lib/paridad.ts`, sin modificarla.
Plan: `NOVUCHAT_migracion-chat-novuchat-plan_2026-12-18.md`, sección «E0».

**Para qué.** El chat de NovuChat (`Flujos/clientes/novuchat/`) está en vivo con código propio (`src/lib/chat.js` y `src/nodos/`). Las etapas siguientes (E1 a E3) lo parten, lo limpian y lo mudan al módulo «chat» de Captación. Cada una debe demostrar que el cliente recibe lo mismo, turno a turno. Esta red compara el flujo de ANTES (copia congelada) con el de AHORA (el `chat-novuchat.novuchat.json` del disco), con los mismos dobles y el mismo reloj, sobre el arnés de `mundo.ts`.

## Archivos

- `mundo.ts`: el arnés extraído de `admin/pruebas/chat-novuchat-flujo.test.ts` (`crear`, `jugar`, `rafaga`, `panel`, `respuestaDelModelo` y sus ayudantes), con el cuerpo de cada función igual al original. Esa suite **no se toca**: sigue con su propia copia. Lo único distinto: las constantes se exportan, `jugar` no evalúa `propiedades()` (esas expectativas son de la suite, no de la red), `rafaga` acepta las opciones del mundo y un gancho `alCrear`, y `reiniciarEjecuciones()` pone a cero el contador de ejecuciones y de ids entrantes para que dos corridas den los mismos ids.
- `paridad.ts`: los guiones, la huella y `correrGuion`.
- `paridad.test.ts`: las cinco secciones de la meta cerrada.
- `congelado.ts`: **el único lugar** con el nombre del fixture y su sha256.
- `recongelar.mjs`: recongela con un comando (abajo).
- `admin/pruebas/fixtures/chat-novuchat.vivo-congelado-<AAAA-MM-DD>.json`: la copia byte a byte.

## Estado de la copia congelada: PROVISIONAL

Hoy el fixture es el `chat-novuchat.novuchat.json` de `origin/main` 2ba1f76a (18/12/2026, PR 1357), **tomado antes** de que se fusionen el arreglo de QA del chat (rama `chat/arreglo-qa-silvana-18-12`, toca `src/lib/chat.js`) y el PR 1358 del miniCRM (`modulos/crm-fila-repetida`, toca el miniCRM que el chat incluye). `congelado.ts` lo dice con `provisional: true`.

La congelación definitiva exige: ambos PR fusionados **y publicados**, y `./scripts/estado-de-versiones.sh` en modo seco diciendo que el vivo del chat «coincide» con el versionado en `main`. Si no coincide, se congela el versionado y la diferencia se declara aquí (con `autorizadoPor`). Mientras tanto, si uno de esos PR llega antes, la sección 1 de `paridad.test.ts` (el disco es idéntico al congelado, byte a byte) falla a propósito: es la señal de que hay que recongelar.

### Cómo se recongela (un comando)

Con el árbol en el `main` que se quiere congelar (el JSON del disco es el que se copia):

```
node admin/pruebas/tenants/novuchat/recongelar.mjs 2026-12-19 --definitiva --origen "origin/main <sha corto> (19/12/2026)"
```

Hace tres cosas, sin consultar n8n ni leer `.env*`: copia `Flujos/clientes/novuchat/chat-novuchat.novuchat.json` a `admin/pruebas/fixtures/chat-novuchat.vivo-congelado-<fecha>.json`, borra el fixture anterior y reescribe `congelado.ts` (archivo, sha256, origen, número de nodos y la marca de provisional). Sin `--definitiva` deja la marca en `true`. Después se corre la red (`cd admin && pnpm exec vitest run pruebas/tenants/novuchat/paridad.test.ts`) y se commitea el fixture nuevo junto con `congelado.ts`. Nada más en el repositorio nombra el fixture ni su sha.

## Meta cerrada de este PR (lo que no está aquí no lo bloquea)

Estado al abrir el PR (18/12/2026), con evidencia en la descripción del PR:

1. **Cumplida.** El sha256 de la copia congelada está fijado en `congelado.ts` y la prueba lo compara con los bytes del fixture (y con el JSON del disco).
2. **Cumplida.** Cada guion envía al menos un mensaje por Graph (se comprueba sobre ANTES y sobre AHORA).
3. **Cumplida.** ANTES contra AHORA da 0 diferencias, `DIFERENCIAS_DECLARADAS` está vacía y la corrida es determinista (dos corridas del ANTES, iguales en huellas y en estado).
4. **Cumplida.** Dientes: tres mutaciones en una copia en memoria del AHORA hacen fallar la red: el literal de `CH_RESPALDO_PLANES` (guion `meta-rechaza-el-envio`), el título «Ver planes» (`toque-de-rubro`) y `CH_TOPE_AVISOS` 3→4 (`segundo-traspaso-y-tope`). Una mutación que no encuentra dónde caer hace fallar la prueba.
5. **Cumplida.** Aserción negada sobre todos los guiones: ningún texto saliente dice «acreditado», «verificado el pago» ni «recibimos tu pago», ninguno niega ser una IA (`NIEGA_IA`), y el número de mensajes y de avisos por turno es igual al de ANTES.
6. **Cumplida.** Las suites `chat-novuchat-flujo`, `chat-novuchat-lib` y `chat-novuchat-bateria` siguen en verde, y el PR no cambia nada bajo `Flujos/` ni ninguna prueba existente.

## La huella de cada turno

- `mensajes` y `avisos`: el cuerpo completo de cada envío a Graph (texto, interactivos, `cta_url`, imágenes, plantillas a recepción con su respaldo en texto).
- `ingesta`: lo reportado a la ingesta (entrante, saliente, eventos `no_contactar` y `campana_respuesta`).
- `modelo`: la cadena del modelo (llamar y reintentar, con Anthropic o Gemini); `modeloMedios`: transcribir audio y describir imagen o documento.
- `sesion`: los pedidos al servidor de sesión (`leer` en «Traer configuración» y los `comprometer` con su `estadoJson`).
- `hoja` (lecturas: buscar, releer, leer ids) y `crm` (escrituras: agregar y actualizar fila, con la fila).
- `esperas` (la espera de la ráfaga), `fallo` y `webhook` (la respuesta del disparador).
- `llamadas`: todas las llamadas a dobles del turno, en orden. `cotejo` y `guardarComprobante` van vacíos (el chat no cotiza ni guarda comprobantes).

Al final de cada guion, `estado`: `staticData` (`chatNovuchat`, `chatNovuchatCrm`, `chatNovuchatAvisoFalla`, `chatNovuchatSinEstado`), lo que recuerda «Descartar repetidos», el estado de cada teléfono en el servidor falso (con su versión y los ids de compromiso) y las filas de la hoja.

Normalizaciones, solo lo que no es determinista por construcción: el orden de las claves; los ids entrantes fijados por paso y el contador de ejecuciones en cero por guion; y se descartan las credenciales (cabeceras, autenticación, `Bearer …`, `access_token=…`). No se normaliza nada más.

## Guiones

38 de la lista del plan; 13 de ellos corren además con el reloj del 05/01/2027 (sufijo `-ene`, sin promo), y `planes-con-promo` y `planes-en-enero` fijan cada uno el suyo. Relojes: 15/12/2026 10:00 (con promo) y 05/01/2027 10:00 (sin promo), ambos en La Paz.

Los nombres (los del plan, en orden): `saludo-y-lista` (1), `toque-de-rubro` (2), `ver-planes-primera-respuesta` (3), `planes-con-promo` y `planes-en-enero` (4), `hablar-con-el-equipo` (5), `segundo-traspaso-y-tope` (6), `identidad` (7), `costo-de-meta` (8), `consumo-y-tope-de-plan` (9), `banco` (10), `horario` (11), `numero-actual-y-coexistencia` (12), `integracion` (13), `descuento` (14), `es-real-en-la-campana` (15), `quiero-contratar-ya` (16), `precio-sin-promo-al-modelo` (17), `promo-mas-precio-en-la-misma-pregunta` (18), `lista-pedida` (19), `mas-informacion-con-pitch` (20), `si-corto` (21), `soporte` (22), `medios` (23), `rafaga-de-tres-clics` (24), `baja-por-texto` (25), `campana-saliente` (26), `referral-de-anuncio` (27), `puertas` (28), `sin-estado` (29), `conflicto-de-version` (30), `falla-del-modelo` (31), `meta-rechaza-el-envio` (32), `negativa-sin-respaldo` (33), `sitio-web-anexado` (34), `minicrm` (35), `repetido-de-meta` (36), `olvido-a-las-48-horas` (37), `texto-con-marcas` (38).

Lo que no se simula (`GUIONES_PENDIENTES`, con su porqué): la variante de prueba con «Entrada de prueba» (otro JSON; la cubre `chat-novuchat-flujo.test.ts`), el guardado de medios encendido (la bandera por omisión del doble es «guardado_apagado»; lo cubre `core/guardado-de-medios`) y la ventana y las plantillas reales de Meta.

Límites conocidos de la red (no son defectos del flujo):
- Los modelos son dobles: se compara el pedido que el flujo les arma y lo que hace con la respuesta, no el texto que escribiría un modelo real.
- «Ráfaga» (`rafaga-de-tres-clics`) crea tres mundos con el estado compartido; por eso el guion es solo ese paso.
- `min` de un paso mueve el reloj del mundo: los guiones con relojes largos (`olvido-a-las-48-horas`, `sitio-web-anexado`) los usan al final.

## Costo

0 mensajes por conversación agregados o quitados (solo pruebas). 1 PR. 0 escrituras en la nube. Nada se publica y no se consulta n8n: la copia congelada sale de `origin/main`, no del vivo.

## Cómo se usa en las etapas siguientes

Cada PR de migración deja el AHORA regenerado y debe pasar esta red con 0 diferencias. Una diferencia intencional se declara en el PR y en `DIFERENCIAS_DECLARADAS` (guion, turno, campo, `porque` y `autorizadoPor`); nunca se relaja el comparador en silencio. En E1, la sección 1 de la prueba (disco idéntico al congelado, byte a byte) pasa a la forma «solo comentarios y líneas en blanco» del plan; en E2 y E3, la barrera es la sección 3.
