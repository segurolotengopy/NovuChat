# Casa Bermejo — relevo de la sesión «Migración Bermejo» (20/12/2026)

> **Tenant:** `casa-bermejo`. Su configuración vive en `admin/scripts/datos/casa-bermejo/`
> (`config-base.json`, `casa-bermejo.json`) y su armado en `Flujos/clientes/casa-bermejo/`.

Eres la sesión que retoma Casa Bermejo tras el relevo por renovación de sesiones (pedido de Andres
vía FinOps, 20/12/2026). **El trabajo está PARADO por decisión de Andres** (ver «Decisiones»): no se
corre ninguna batería, ninguna ronda de revisión, ningún agente y no se abre ningún PR hasta que él lo ordene.

Lee primero, en este orden:
1. `CLAUDE.md` entero.
2. `ESTADO.md`.
3. `bitacora/2026-12.md`: asiento del 20/12, 07:01.
4. La fila de Casa Bermejo en `docs/versiones-por-cliente.md`.
5. Para el detalle de los casos: `~/CLAUDE_DESCARGAS/NOVUCHAT_bermejo-60-casos-haiku-ronda2_2026-12-20.md`.

Este archivo, la fila y el asiento están en la rama `tenants/bermejo-filtro-pago-exacto`, **no en
`main`**. Llegan a `main` con un PR, cuando Andres lo ordene.

## 1. Estado real
- **PR #1379: FUSIONADO.** Está en `main` 71b35124 (sha 42173c67), con el botón de Andres en la sesión Principal: «Sí, fusionar tal como está». Trae Haiku para todos, las correcciones de Silvana del 19/12, el nodo de la otra moneda y la regla 6 (nunca USD).
- **Producción: PUBLICADO** el 20/12 a las 07:01 La Paz, desde `main` 71b35124, con el botón «Publicar ahora». El flujo tiene 79 nodos, está activo y la relectura «coincide».
  - El respaldo del vivo anterior quedó en `Flujos/respaldo-…-20261220-070114.local.json`, en la carpeta principal.
  - Para volver atrás se republica ese respaldo, que es la versión del 19/12 13:50 (`main` cfbeb1b5).
- **Prueba real por WhatsApp: VERIFICADO** a las 07:02, desde el número de Andres. Pregunta por el PartyBox 330. Respuesta de Haiku: «Bs 5.100», ficha, «en Bolivia únicamente QR en Bolivianos», trato de «tú».
- **Silvana:** reiniciada en Bermejo después de publicar (estado limpio, releído). **NO es para que pruebe.**
- **Batería de 60 casos de Silvana con Haiku real ×3:** verificado solo en el banco de pruebas, no en producción. 31 casos pasan siempre, 19 a veces y 10 nunca: **29 de 60 fallan.**

## 2. Pendientes con dueño y fecha
1. **Filtro de pago (regla 1, prohibición dura 3).** Dueño: la sesión de Bermejo. Fecha: cuando Andres lo ordene.
   - El defecto: `vxPagoPorRegex` (`Flujos/src/modulos/venta-digital/texto-libre-del-modelo.js`) salva la oración entera cuando trae «en revisión» o «pago total confirmado antes del despacho». Así pasa, por ejemplo, «Tu pago fue acreditado, lo verifican en recepción».
   - El arreglo está hecho y probado en `tenants/bermejo-filtro-pago-exacto` (sha 159c7605c): solo se salva el fragmento exacto, «acredit» se bloquea siempre y las 7 frases van como pruebas negadas.
   - El PR #1381 se abrió y se **cerró sin fusionar** por «Publicar y parar». Se reabre solo con orden de Andres.
2. **Los 29 casos que fallan.** Dueño: la sesión de Bermejo. Fecha: cuando Andres lo ordene.
   - Carril código: CB-23, 26, 31, 46 y 58.
   - Carril modelo: sobre todo cosas que Haiku omite (stock, listados completos, «no trabajamos Lidimi»).
   - CB-04: un número +54 pide bolivianos; el dato le llega a Haiku, pero no lo da en 5 de 6 corridas.
   - «querés» en 2 de 240 respuestas.
3. **Rango de precios con la moneda delante y punto final** («de Bs N a M.»): no se valida en `redaccion-ampliada.js`. Dueño: la sesión de Bermejo. Fecha: 22/12/2026.
4. **PR #1378** (memoria de 24 h y atributos contra la ficha, rama `tenants/bermejo-calidad-memoria-atributos`): abierto y en pausa, con el CI fallando. Dueño: la sesión de Bermejo.
5. **`scripts/lib/valores-del-vivo.py`** falla cerrado con un nodo nuevo que comparte marcadores con uno existente. Al publicar se rodeó con una copia del flujo sin ese nodo; la receta está en la memoria del proyecto. Dueño: la sesión de Bermejo. Fecha: 22/12/2026.
6. **Horario «Lunes a sábado de 6:00 a 18:00. Domingos cerrado»** (lo pide CB-38): no se cargó en la consola. Dueño: la sesión de Bermejo, con botón de Andres.
7. **Grupo de WhatsApp:** el enlace y la imagen se cargan en cada publicación desde el archivo `.local` de datos de producción en `~/CLAUDE_DESCARGAS/` (no versionado). Si se omite, el publicador los vacía.

## 3. Decisiones de Andres (con sus palabras)
- 19/12: «Cambiamos a Haiku porque es mejor para responder a los clientes».
- 19/12: «Sigue el guión de Silvana. No adivineeees».
- 19/12, moneda: «si viene de un teléfono arg, se le da precios en ars. Si viene de otro lado se le da en Bs. Si el cliente pide cambiar la moneda se debe dar en la otra moneda. NUNCA en USD.»
- 19/12, envíos: la misma regla. Manda el país del teléfono, y si el cliente pregunta por el otro país, se le da esa información.
- 19/12, botones: «Agregar el nodo» (Traer catálogo del otro mercado) y «Sí, 6.ª regla» (nunca USD).
- 19/12 noche: las correcciones de Silvana mandan sobre su instructivo y su batería. Están en `~/CLAUDE_DESCARGAS/CASA-BERMEJO_correcciones-silvana-sobre-implementacion_2026-12-19.md`.
- 20/12, botón: «Pasar con recepción» también para quien dice que ya tiene pasero.
- 20/12, botón en la Principal: «Sí, fusionar tal como está», aceptando como límite el filtro de pago.
- 20/12, botón: «Publicar ahora».
- 20/12, botón en la Principal (reclamo de costo, con la cuota semanal en 55 %): «Publicar y parar». Su texto: «no se gasta nada más en Bermejo hasta que usted lo ordene… Silvana no prueba todavía.»

## 4. PR abiertos y trabajo sin versionar
- **Abierto:** solo el #1378, en pausa.
- **Ramas subidas sin PR:**
  - `tenants/bermejo-filtro-pago-exacto`: arreglo del filtro, docs y este relevo.
  - `tenants/bermejo-bateria-60`: arnés de la batería de 60 (sha 6bcbb644f). No va a producción.
  - `tenants/bermejo-calidad-catalogo` (sha 1f1c314a7): agotados, pulgadas, nota de ARS y «ya no quiero nada». No integrado.
  - `core/homoglifos-filtro-pago` (sha d4a2f9273): común a todos los comercios, con APTO de seguridad con observaciones. No integrado.
- **Ramas de agentes ya fusionadas por el #1379:** `tenants/bermejo-silvana-metodo`, `-codigo` y `-prompt`.
- **Sin versionar:** solo copias de los archivos del arnés en dos worktrees de prueba, que ya están en la rama del arnés. No queda nada importante en `/tmp` ni en el scratchpad.

## 5. Mensajes sin responder
Ninguno de Bermejo. Fuera de Bermejo y sin tomar: la solicitud de Antigravity SOL-20261220-b0b83e (webhook firmado hacia el CRM).

## 6. Monitoreos y tareas programadas
- No hay tareas programadas ni monitores propios.
- El Auto-fix de la app quedó sobre el PR #1379, que ya está fusionado, y se apaga solo.
- En el PR #1381 el Auto-fix no se pudo encender.

## 7. Reclamos abiertos
Están en el índice `~/.claude/reclamos-abiertos.md`, proyecto NovuChat. Los de Bermejo del 18 al 20/12 siguen ABIERTOS hasta que Silvana pruebe y la batería pase sobre lo publicado:
- «Arregla Bermejo ya».
- «Sigue el guión de Silvana».
- «Estás poniendo cosas de tu propio parecer».
- «NO ESTÁS HACIENDO NADA» (19/12, 19:41).
- «puede probar» dicho sin estar todo bien (19/12, 14:20).
- 40 % de la cuota sin resultado (19/12).
- Costo de la noche frente al resultado (20/12, ~08:30).
- Producción a medias por corregir en partes (20/12, ~09:00).

Ninguno se cierra sin evidencia.

## Cómo trabajar al retomar
- Primero, la orden de Andres. Sin ella, no se toca Bermejo.
- Worktree propio y rama desde `origin/main`. Andres autoriza; la sesión opera.
- Cada publicación lleva el botón de Andres y sigue la receta «publicar Bermejo sin vaciar el grupo» de la memoria del proyecto.
- Antes de decir «puede probar»: la batería de Silvana pasa sobre la versión publicada y hay una prueba real por WhatsApp.
