# Textos B3 en positivo y apoyo a Casa Bermejo: relevo (20/12/2026)

> **Instancia:** Casa Bermejo (tenant `casa-bermejo`) para el análisis de
> conversaciones. Los textos B3 son comunes a todos los clientes; nada del
> trabajo se nombra por un cliente.

Eres la sesión que continúa el encargo «Textos B3 en positivo» de la sesión
anterior, «Novuchat Casa Bermejo», que se renueva por pedido de Andres del
20/12/2026. El encargo está en
`~/CLAUDE_DESCARGAS/NOVUCHAT_encargo-auxiliar-textos-B3_2026-12-07.md` y la
revisión de la lista C, en
`~/CLAUDE_DESCARGAS/NOVUCHAT_textos-B3-lista-C-revisada_2026-12-16.md`. No se
rediscute lo ya decidido (sección 3).

Lee primero, en este orden: `CLAUDE.md` entero, `ESTADO.md`, la bitácora
`bitacora/2026-12.md` (asientos de Casa Bermejo del 14 al 19/12) y los dos
archivos de arriba.

## 1. Estado real, con evidencia

Fusionado y publicado:
- **B3 bloques 4 y 5:** PR #1315, fusionado y publicado. CEAMI fue republicada y
  probada por WhatsApp real.
- **miniCRM de Casa Bermejo:** PR #1305, fusionado y publicado, con fila
  LEAD-1001 escrita en la hoja real.

Fusionado y NO publicado por esta sesión:
- **Lista C, grupo 1** (13 textos de módulos: agenda, cotejo, QR no enviado,
  menú): PR #1344, fusionado el 16/12 (`a28822eb`). JSON regenerados: Demo A,
  Demo B, CEAMI y el histórico de Bellido. El atraso está declarado en
  `docs/versiones-por-cliente.md`.
  - La republicación de CEAMI desde `main` la tomó la Sesión Principal, con el
    botón de Andres. No está verificado aquí si ya se hizo.
  - Demo A está apagada y Demo B espera el receptor; las dos tienen excepción
    declarada.

Hecho por la sesión del sitio comercial, informado y no verificado aquí:
- **Lista C, grupo 3** (captación y sitio): publicado como novuchat.site v0.5.10
  y luego v0.5.11. Su índice ya está en `main`; ver
  `Flujos/src/modulos/captacion/`.

Migración de Casa Bermejo (dueña: sesión de migración de Bermejo):
- E0 a E4 están fusionados (PR #1306, #1309, #1324, #1345 y #1350).
- E3 se publicó el 16/12, 16:36 La Paz.
- **E5/E6:** PR #1371, fusionado el 19/12. Reemplazó al #1369, que se cerró sin
  fusionar.
- Según `docs/versiones-por-cliente.md`, el texto libre de Claude Haiku
  responde solo a los teléfonos de prueba (PR #1374, botón de Andres «Solo
  números de prueba»).
- La publicación completa de E6 a clientes reales no está registrada en `main`
  a la fecha de este relevo (no verificado).

Análisis de conversaciones junto con E6: hecho el 18/12.
- **Informe:** `~/CLAUDE_DESCARGAS/NOVUCHAT_bermejo-analisis-conversaciones-E6_2026-12-18.md`.
- **Alcance:** solo teléfonos de prueba, por botón de Andres; 668 mensajes.
- **Respuesta de la sesión de migración:**
  - Incorporó dos casos a la variante de prueba («Busco aire acondicionado
    portátil» y «¿Cómo va mi pedido?»).
  - Dejó para el **22/12/2026**, con ella como dueña y anotado en la bitácora,
    porque ya estaban en producción y no son regresiones:
    - N1: la foto del comprobante con el QR abierto recibe «no puedo verla»;
    - N2: un pedido con QR emitido o anulado vuelve a «confirmar»;
    - N4: un carrito igual emite un QR nuevo;
    - el texto «va a recoger» en un envío;
    - la validación de departamento y ciudad;
    - «agotado» para un producto inexistente.
  - N3 («Tuve un inconveniente…» del 18/12 16:46) fue la caída de Gemini por
    falta de saldo.

## 2. Pendientes, con dueño y fecha

| Pendiente | Dueño | Fecha |
|---|---|---|
| **Lista C, grupo 2:** 17 textos (ítems 31–42, 47, 48, 49) que tocan los JSON de Casa Bermejo y Walisuma. Ya se puede, porque E6 se fusionó el 19/12. Ítem 48 en `venta-digital/catalogo-externo.js`. Ítem 49: el centinela de la línea 31 y la comparación de la línea 45 de `venta-digital/diferencias.js` cambian juntos. Antes de escribir, confirmar con la sesión de migración que Bermejo ya no está congelado, porque es la única que escribe `Flujos/clientes/casa-bermejo/`. | sesión sucesora | desde el 20/12 |
| Los defectos N1, N2, N4 y los tres de texto y validación del análisis | sesión de migración de Bermejo | 22/12/2026 |
| Republicar CEAMI con los textos del grupo 1 | Sesión Principal | sin fecha |
| Cerrar el encargo B3: asiento en la bitácora, ninguna marca PEND sin decisión y la fila del Tablero de proyectos (con botón de Andres) | sesión sucesora | al terminar el grupo 2 |
| Borrar el respaldo del reinicio de Emil (14/12), en `/tmp/tmp.e8bZAgyu8T/respaldo.json`, cuando cierre su prueba. Lleva datos de una persona; pedir botón a Andres. | sesión sucesora | al cerrar su prueba |

## 3. Decisiones de Andres, con sus palabras

- **Bermejo congelado durante la migración** (14/12): solo entran arreglos de
  reclamos, y solo la sesión de migración escribe `Flujos/clientes/casa-bermejo/`.
- **Haiku para Bermejo:** «Después de E6 (Recomendado)». Ya está en el PR #1371,
  limitado a teléfonos de prueba.
- **Lista C:**
  - grupo 1: «Sí, en un PR (Recomendado)»;
  - grupo 2: «Después de E6 (Recomendado)»;
  - grupo 3: «Sí, a la sesión del sitio (Recomendado)»;
  - ítem 27: «En positivo (Recomendado)».
- **Análisis:** «Junto con E6 realiza un análisis de las conversaciones hasta
  ese momento para detectar errores y proponer ajustes». Alcance por botón:
  «Solo las de prueba (Recomendado)».
- **Agentes:** «Avanza con multiples agentes en paralelo.»
- **PR #1344:** «Sí, con CI verde (Recomendado)», por sha (`1a247f9f` y después
  `c5f66b5f`).

## 4. PR abiertos y trabajo sin versionar

- Esta sesión no tiene PR abiertos, salvo el de este relevo.
- `git status` está limpio y la punta está en `main` en los 11 worktrees de
  esta sesión (`.claude/worktrees/b3-*`, `bermejo-*`, `enviar-sin-espera` y
  `salida-guardar-ejecuciones`, dentro del worktree
  `novuchat-chat-tone-prospect-scoring-599418`). Se pueden quitar: sus ramas ya
  están fusionadas.
- En el scratchpad de la sesión hay copias temporales que no van al
  repositorio: JSON del flujo vivo de Bermejo (`vivo.json` y
  `casa-bermejo*.old.json`) y `respaldo-enlace/casa-bermejo-minicrm.json`.
  Pueden llevar el enlace del grupo o los datos de la hoja. Borrarlas pide
  botón de Andres.

## 5. Mensajes de otras sesiones sin responder

- Ninguno dirigido a esta sesión.
- En el puente Claude–Antigravity hay una solicitud para «NovuChat»
  (SOL-20261220-b0b83e, webhook firmado hacia CRM_Novuchat). No es de este
  frente: le corresponde a la Sesión Principal.

## 6. Monitoreos, reintentos y tareas programadas

Ninguno activo. La espera en segundo plano del PR #1346 terminó el 16/12.
Esta sesión no creó tareas programadas ni cron.

## 7. Reclamos abiertos de Andres que tocan a este frente

Ninguno abierto a nombre de esta sesión en `~/.claude/reclamos-abiertos.md`
al 20/12/2026.

## Cómo trabajar

- Worktree y rama propios desde `origin/main`; un PR por bloque; nunca `git add -A`.
- Textos del asistente en positivo, sin «no». Solo ofrecer lo que el flujo
  cumple, y pasar con recepción con botón.
- Nunca «pago acreditado/verificado/recibimos tu pago».
- Cada cambio declara su costo en mensajes por conversación.
- Fusionar: botón de Andres por sha, aprobación con la segunda cuenta
  (`GH_CONFIG_DIR` del proyecto) y `--match-head-commit`.
- Publicar: solo desde `main`, con seco y botón por flujo.
- Pruebas puras y de emulador, como se describe en los asientos de la bitácora
  del 16/12. La suite pura completa se deja al CI.

## Entregables al cerrar

- PR del grupo 2 con su lista cerrada, costo, pruebas y JSON regenerados.
- Asiento en la bitácora y fila del Tablero (con botón).
