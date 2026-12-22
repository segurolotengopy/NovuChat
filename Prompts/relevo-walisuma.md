# Relevo — frente Walisuma (ajustes de Silvana al asistente)

Escrito el 22/12/2026 por la sesión de Walisuma, dueña única de los ajustes de Silvana desde el 19/12/2026.
Lo escribió por orden de Andres, transmitida por FinOps: Andres va a rehacer el enfoque de desarrollo.

## Dónde está Walisuma

- **En producción:** publicado el 21/12/2026 a las 23:11 (La Paz) desde `main` `1de4cc98`. Es el PR #1409, el reclamo de Silvana del 21/12.
- **Relectura:** el flujo vivo coincide con el origen.
- **Antes:** el mismo día a las 20:08 se publicó la tanda 5 (PR #1405, desde `c95f595a`).
- **Prueba real de las 23:20–23:47, desde el teléfono de Andres reiniciado:**
  1. Se envió la foto de una pieza y el asistente la reconoció.
  2. «0quiero 1 unidad del Walnut» quedó anotado en el pedido.
  3. «Envio a cochabamba» ya no pasa a la encargada: pide los datos que faltan.
  4. Con los datos de entrega, el asistente pidió la ubicación.
  5. Con la ubicación, salió el QR.
  6. Una queja pasó a la encargada, con el botón.
- **Batería real con Haiku sobre la tanda 5:** 21 conversaciones, 0 prohibiciones. El informe está en `~/CLAUDE_DESCARGAS/NOVUCHAT_walisuma-bateria-haiku-tanda5_2026-12-21.md`.
- **Historia de cada publicación:** fila de Walisuma en `docs/versiones-por-cliente.md` y `bitacora/2026-12.md`.

## PR abiertos

- **#1411 (docs):** registra las publicaciones del 21/12 y trae este relevo. Para fusionar necesita la revisión de la Principal y el botón de Andres.
- **#1362 «quiere_hablar solo con pedido real»:** abierto el 18/12, con conflictos frente a main. Es anterior a que esta sesión fuera dueña del frente. Su objetivo quedó cubierto por las tandas 2 a 5 y por el PR #1409. **Decide Andres:** cerrarlo sin fusionar (recomendado) o rescatarlo.

## Pendientes

1. **Frase repetida en el resumen del pedido.** Con envío nacional, «El costo del envío se lo indicará y cobrará nuestra encargada» sale dos veces seguidas. Es un defecto anterior al PR #1409.
   - Dueño: frente Walisuma. Anotado el 22/12. Va en un PR posterior.
   - Está en `Flujos/src/modulos/venta-digital/` (resumen del cierre con entrega nacional).
2. **La Principal le confirma a Silvana que el QR sale.** Ya la reinició y le avisa ella.
3. **Lista de flujos de n8n (dueña: la Principal, script común).** `scripts/resolver-error-workflow.py` usa `curl --max-time 30`, y con la lista grande puede recibirla cortada y aun así informar 200. Propuesta: filtrar con `?name=`, revisar el código de salida y subir el tiempo a 120 s. No está aplicado.
4. **Arrastrados, sin empezar:**
   - script de `pausaPorPersonaMin`;
   - prueba real del pin (P3);
   - limpieza de los worktrees viejos de Walisuma bajo `.claude/worktrees/` (`walisuma-t1`, `-t2*`, `-qr`, `-pub2`, `-docs6`). Ninguno tiene cambios sin versionar. Las ramas `walisuma-t2-tarea1..4` solo están locales, pero su contenido entró a main con el PR #1380. Borrarlos pide el botón de Andres.

## Decisiones que esperan a Andres

- Cerrar el PR #1362 (ver arriba).
- Botón de fusión del PR #1411.
- Cuándo se corrige la frase repetida (pendiente 1).

## Cómo se trabajó (para quien retome)

- **Vara vigente (21/12):** solo bloquea una prohibición dura o una regresión frente a lo publicado. Todo lo demás se declara como límite conocido. La batería de Haiku informa, no bloquea.
- **Publicar:**
  1. Worktree separado en `origin/main`.
  2. `scripts/preparar-import.sh … --valores-del-vivo`.
  3. `scripts/publicar-flujo.sh` en seco, leído entero.
  4. `--aplicar`, con el botón de Andres.
  5. Releer y probar por WhatsApp, siempre en el chat «Asistente Walisuma».
  6. Nunca en el grupo «Walisuma -Novuchat»: tiene gente real de Walisuma.
- **Reiniciar el teléfono de prueba:** `./scripts/resetear-telefono.sh --tenant walisuma --quien andres`, primero en seco y después con `--aplicar --confirmo walisuma`. El respaldo que deja se borra al cerrar la prueba.
- **Conversaciones:** Walisuma no guarda ejecuciones en n8n. Se leen en la consola, en solo lectura (`/negocio/walisuma/conversaciones`).
- **Notas de trabajo** (análisis, planes y reclamo del 21/12) en la carpeta de notas de la sesión Principal: `~/.config/Claude/side-session-notes/<sesión principal>/walisuma-*.md`. Lo que pasó a decisiones ya está en este relevo, en la bitácora y en los PR.
