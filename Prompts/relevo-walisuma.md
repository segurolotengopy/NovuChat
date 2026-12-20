# Walisuma — relevo de la sesión dueña de los ajustes de Silvana

> **Tenant:** `walisuma`. Su configuración vive en `admin/scripts/datos/walisuma/`
> y su armado en `Flujos/clientes/walisuma/` (`construir.mjs` sobre
> `flujo.plantilla.json`). Escrito el 20/12/2026 por pedido de Andres (vía FinOps
> y la Principal), por renovación de sesiones. Sin secretos ni identificadores:
> los teléfonos van solo por sus últimos dígitos.

Eres la sesión dedicada a terminar los ajustes que Silvana definió para el
asistente de Walisuma. Eres la **dueña única** de Walisuma (orden de Andres del
19/12): no tocas nada de Casa Bermejo y reportas cada tanda a la Principal, que
revisa por sha. El encargo original está en las notas compartidas de la
Principal (`walisuma-encargo-duena-unica-19-12.md`), junto con el plan y el
alcance de la tanda 2 (`walisuma-tanda2-plan-19-12.md` y
`walisuma-tanda2-alcance-19-12.md`). Lo ya decidido no se rediscute.

Lee primero, en este orden: `CLAUDE.md` entero, `ESTADO.md`, la bitácora del
mes, `Flujos/clientes/walisuma/DISENO.md` y `Flujos/clientes/walisuma/LEEME.md`.

## 1. Estado real (20/12/2026, 06:45)

| Tanda | Qué | Fusionado | Publicado | Verificado con teléfono real |
|---|---|---|---|---|
| 0 | Lecturas de producción | — | — | Sí (solo lectura) |
| 1 | Datos (PR #1377) | Sí | Sí, 19/12 | Sí |
| 2 | Código común: P1 a P8 (PR #1380, main `4c975da1`) | Sí | Sí, 19/12 23:12 desde main `4c975da1` | Parcial; detalle abajo |
| 3 | Pausa automática | — | — | Sin empezar |
| 4 | Haiku | — | — | Sin empezar |

**Tanda 2, verificado:**
- Al publicar, la relectura del flujo vivo dijo «El flujo vivo coincide con el origen»: activo, 76 nodos. El aviso y el número de recepción siguen en …0114.
- **P1** («Precio» → las piezas destacadas con su precio): probado con el WhatsApp de Andres el 19/12 a las 23:18, con la respuesta correcta (Diora Bs 1.250, Lou Bs 1.150, Carolina Bs 890).
  - El primer «Precio», a las 23:13, Meta lo entregó con el tipo `unsupported` y el flujo respondió con el texto general. No fue un defecto del flujo: se leyó en Firestore.
- **P4** (foto sin coincidencia → pasa con la encargada, con botón y sin precio): probado el 20/12 a las 06:35, con la respuesta correcta y el botón «Atención al Cliente».
  - Un sticker recibe el texto general. Es correcto.
  - Desde WhatsApp Web, una imagen sale como foto si se pega en el cuadro del mensaje. Si se carga por la entrada de archivo del menú, sale como sticker.
- Las evidencias están en `~/CLAUDE_DESCARGAS/WALISUMA_tanda2-*`.

**Tanda 2, sin verificar con teléfono real:**
- **P3** (el pin de GPS como dirección, más «¿Dónde pago?» → QR). WhatsApp Web no puede mandar una ubicación, así que hace falta el celular de Andres. Andres eligió «Dejarlo para después». Por ahora solo lo cubren las pruebas automáticas.
- P2, P5, P6, P7 y P8: los cubre la suite (1809 pruebas en verde con el arreglo de la ronda 1), sin prueba real dirigida.
- El aviso a la encargada en P4 no se comprobó del lado de ella.

**Respaldos del flujo vivo antes de cada publicación:** están en `Flujos/` de la carpeta principal, ignorados por git, como `respaldo-<flujo>-20261219-095240.local.json` (antes de la tanda 1) y `respaldo-<flujo>-20261219-231241.local.json` (antes de la tanda 2).

**Cómo se publica Walisuma** (receta usada en las tandas 1 y 2):
1. En un worktree en `origin/main`, ejecutar `./scripts/preparar-import.sh --valores-del-vivo Flujos/clientes/walisuma/walisuma.json .env.walisuma`, con `CONFIG_LOCAL_MD` apuntando al de la carpeta principal y un enlace a su `.env.walisuma`.
2. Ensayar con `./scripts/publicar-flujo.sh --env .env.walisuma --flujo Flujos/clientes/walisuma/walisuma.local.json`.
3. Con el botón de Andres, repetir con `--aplicar`.
4. Releer y esperar «coincide con el origen».
5. Borrar el `.local.json` y el enlace.

Walisuma no guarda ejecuciones. El diagnóstico se hace leyendo Firestore en solo lectura (las conversaciones del tenant y sus mensajes), con el botón de Andres.

## 2. Pendientes, con dueño y fecha

| Pendiente | Dueño | Fecha |
|---|---|---|
| Prueba real de P3 (pin y QR) con el celular de Andres | Esta sesión; Andres manda el pin | Cuando Andres lo pida (dijo «para después») |
| Tanda 3: pausa automática (Core y Central, sale apagada, se enciende por dato para Walisuma, pide etiqueta) | Esta sesión | Siguiente, sin fecha fijada |
| Tanda 4: Haiku. Primero medir el costo real con botón; después la opción común «modelo por teléfonos de prueba», el reintento y el bloque de voz adaptado. Antes de publicar ese bloque, un documento en `~/CLAUDE_DESCARGAS` que lo compare con el XML literal de Silvana, sin datos de clientes | Esta sesión | Después de la tanda 3 |
| «Área» en minúscula en la consola: resuelto en el PR #1375, publicado con v0.39.1 el 20/12. Los 6 ítems de Walisuma se corrigieron el 19/12. Queda por verificar el guardado en la consola de producción (solo se probó en staging) y el catálogo público | Sesión «Novuchat consola» | Verificación pendiente, suya |
| Marca común de Bermejo | Principal | Suya |
| Planilla de anuncios por confirmar (`~/CLAUDE_DESCARGAS/WALISUMA_anuncios-por-confirmar_2026-12-19.xlsx`) | Principal, con Walisuma | Suya |
| Si el aviso a recepción se cobra: falta verificarlo en `docs/base-comercial.md` (en el PR #1380 se declaró hasta +1 mensaje saliente por derivación) | Principal | Sin fecha |

## 3. Decisiones de Andres (sus palabras, en los botones)

- Encargo, 19/12: Walisuma pasa a una sesión dueña única, distinta de la de Bermejo.
- Número de recepción: «Los dos (Recomendado)».
- Campaña Diora: «Sí, hasta el 31/12 (Recomendado)».
- Tanda 1: «Sí, publica (Recomendado)».
- Decisiones de la tanda 2:
  - P1: «Diora, Lou y Carolina (Recomendado)».
  - P2: «Mostrarla y pasar a la encargada (Recomendado)».
  - P4: «Pasar a la encargada (Recomendado)».
  - P7: «La encargada coordina (Recomendado)».
  - Diferencias de paridad: «Andres, botones del 19/12 (Recomendado)».
- Publicar la tanda 2: «Sí, publica (Recomendado)».
- Tras el «Precio» fallido: «Diagnosticar sin volver atrás (Recomendado)».
- 20/12: «realiza las dos pruebas ahora». Para el pin: «Dejarlo para después».

## 4. PR abiertos y trabajo sin versionar

- Esta sesión no tiene PR abiertos. Los #1377 y #1380 están fusionados.
- **PR #1362** («Walisuma: quiere_hablar solo con pedido real») sigue abierto, desde un worktree de agente. No es de esta sesión. La Principal debe decir de quién es y si se cierra o se retoma.
- Ningún worktree de esta sesión tiene cambios sin versionar ni sin subir:
  - `walisuma-t1`, `walisuma-t2`, `promo-fuga` y `reinicio-run` están limpios y al día.
  - El worktree de la sesión quedó en la rama `docs/relevo-walisuma-20-12`, la de este archivo.
  - Las ramas locales `tenants/walisuma-t2-tarea1` a `tarea4` nunca se subieron a GitHub. Su contenido entró en el PR #1380 como los commits T1 a T6, así que se pueden borrar al limpiar, con el botón de Andres.
- Scratchpad de la sesión: solo hay scripts de lectura desechables y un borrador del cuerpo del PR #1380, que ya está en GitHub. No hay nada que guardar.
  - Dos JSON tienen datos del cliente leídos de producción. No se suben al repositorio y se borran al cerrar.
- `reinicio-chat` debe quedarse: su `admin/node_modules` lo usan otros worktrees por enlace.

## 5. Mensajes sin responder

- Ninguno dirigido a esta sesión.
- El puente con Antigravity tiene pendiente la solicitud SOL-20261220-b0b83e (webhook firmado hacia CRM_Novuchat). No es de esta sesión; la tiene la Principal.

## 6. Monitoreos y tareas programadas

- Ninguno activo. Esta sesión no creó cron, wakeups ni monitores.
- El auto-fix de PR no se pudo encender: la cuenta de gh no es la autora.

## 7. Reclamos abiertos que tocan a Walisuma

Fuente: el índice `~/.claude/reclamos-abiertos.md`.
- L1671 (19/12): Walisuma estaba encargada a la misma sesión que Bermejo. Se atendió con la sesión dueña única; Andres no lo ha cerrado.
- L1548 y L1557 (18/12): se mezclaron clientes (una regla de Bermejo se extendió a Walisuma). El control es que cada cliente es independiente.
- L1457, L1390 y L1321 (07 al 10/12): fotos de Walisuma y envío al exterior. La tanda 2 los cubre con P4 (real) y P7 (solo en la suite).
- L1351 (08/12): respondió «no» a envíos a USA. Lo cubre P7, sin prueba real.
- L1357 (08/12): el operador de Walisuma no podía tomar la conversación ni enviar voz o imágenes. No es de estas tandas: confirmarlo con la Principal.
- L1327 y L1333 (07/12): pidió el estado de los ajustes y reclamó la distracción con otros clientes. La respuesta es este relevo con su estado.
