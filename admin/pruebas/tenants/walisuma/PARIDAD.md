# Red de paridad de Walisuma (Etapa 0 de la migración a la nueva arquitectura)

Aprobada por Andres por botón el 29/11/2026 («Sí, Etapa 0»). Plan: `WALISUMA_plan-migracion-a-la-nueva-arquitectura_2026-11-29.md`.

**Para qué.** Walisuma está en vivo. Cada etapa de la migración (código propio → piezas comunes de `Flujos/src` más datos del tenant) debe demostrar que el cliente recibe lo mismo, turno a turno. Esta red compara el flujo de ANTES (copia congelada) con el de AHORA (el JSON versionado).

## Meta cerrada de este PR (lo que no está aquí no lo bloquea)

1. Existe `admin/pruebas/fixtures/walisuma.main-congelado-2026-11-29.json`, copia byte a byte de `Flujos/clientes/walisuma/walisuma.json` en `origin/main` 58806f6c, y una prueba fija su sha256.
2. Existe un comparador (`paridad.ts`) que corre el MISMO guion contra ANTES y AHORA con los mismos dobles y el mismo reloj, y compara por turno: los mensajes al cliente y los avisos al comercio (nodo, destinatario, si salió por el respaldo, si Meta lo aceptó y el cuerpo completo enviado a Meta); lo reportado a la ingesta (entrante, saliente y «Avisar al servidor»); los cuerpos de «Conversar con el modelo», «Cotejar en el servidor» y «Guardar comprobante»; las escrituras del miniCRM (Agregar fila y Actualizar fila); las esperas; el fallo; las respuestas del webhook; y TODAS las llamadas a dobles del turno, en orden (nodo, método, URL, parámetros y cuerpo: indicador de escritura, configuración, ráfaga, verificación de firma, guardado de medios, prompts de Gemini, etc.). Al final de cada guion compara el estado guardado (datos estáticos `sd` y `sdNodos`, y lo que recuerda «Descartar repetidos»). Nunca incluye credenciales: se descartan las cabeceras y los campos de autenticación, y todo `Bearer …` o `access_token=…` se oculta. Solo se normaliza el orden de las claves de los objetos (el de las listas cuenta) y los ids entrantes, que se fijan por paso.
3. `main` contra sí mismo da 0 diferencias en todos los guiones.
4. El comparador tiene dientes: una mutación sembrada en el AHORA (un texto fijo, un aviso y un monto del QR) lo hace fallar, cada una en su prueba.
5. Están los guiones encadenados: venta completa por texto; envío bajo el umbral con ubicación; carrito del catálogo web; cobro con el pedido cambiado y QR abierto (cierra el cobro; y el caso en que el servidor no lo cierra); comprobante (válido, aproximado, monto distinto 1.º, 2.º y 3.er intento, ilegible, ya visto, sin cotejo); avisos (plantilla principal, respaldo, texto libre, rechazo de Meta); derivación por cada motivo de la tabla; baja (sola, en ráfaga y al volver); identidad; medios (audio, imagen de anuncio, documento, sticker); puerta (suspendido, uso extendido, pausa por Tomar); fallas (el modelo cae, no devuelve JSON, promete sin respaldo; el envío falla).
6. Las pruebas existentes de Walisuma siguen en verde y este PR no cambia ningún archivo bajo `Flujos/`.

## Costo

0 mensajes por conversación agregados o quitados (solo pruebas). 1 PR. 0 escrituras en la nube. Nada se publica.

## Cómo se usa en las etapas siguientes

Cada PR de migración deja el AHORA regenerado y debe pasar esta red con 0 diferencias. Una diferencia intencional se declara en el PR y en la tabla `DIFERENCIAS_DECLARADAS` del comparador, con su porqué y quién la autorizó; nunca se relaja el comparador en silencio. La copia congelada no se actualiza durante la migración.

**Cambios en piezas comunes que Walisuma embebe (30/11/2026).** El PR 1195 cambió el código común del miniCRM (`Flujos/src/modulos/crm/`), que va embebido en los dos nodos del crm de Walisuma, y obligó a regenerar su JSON. La afirmación «idéntica byte a byte» pasa a ser «difiere de la copia congelada SOLO en el `jsCode` de los nodos que incluyen el módulo crm (cabecera `// MODULO miniCRM (\`crm\`)`)». Fuera de eso, todo sigue igual: nodos, orden, nombres, parámetros, conexiones y ajustes. La afirmación trae su contraprueba: falla si cambia el código de otro nodo, una conexión o un parámetro. La conducta sigue cubierta por la sección 4 (ANTES contra AHORA, 0 diferencias). El comparador no se tocó.

## Etapa 2 (30/11/2026): la sección 1 deja de ser temporal

La afirmación «idéntica byte a byte mientras no haya migración» se cambió por «el AHORA difiere de la copia congelada solo en lo que la etapa declara» (`diferenciasConLaCopia` en `paridad.test.ts`): mismos nodos y conexiones, solo cambia el código de los 9 nodos que llevan `wl.js` y se agregan a «Config base» las 9 asignaciones `dt-*` de los datos del comercio, con el valor exacto de `config-base.json`. Cualquier otra diferencia la delata, y una prueba negada lo demuestra. El sha256 de la copia congelada, el comparador (`paridad.ts`) y `DIFERENCIAS_DECLARADAS` no se tocaron. Se conserva la excepción del PR 1195: sigue pudiendo cambiar el `jsCode` de los dos nodos del módulo crm, y solo mientras lleven su cabecera (contraprueba negada en la misma prueba).

## Etapa 4 (02/12/2026): el primer cambio de conducta declarado

`DIFERENCIAS_DECLARADAS` trae por primera vez doce filas, todas del guion `qr-abierto-pide-envio` (el hallazgo de la batería del 01/12/2026): con el QR ya enviado y el pedido pasando a envío, el flujo de antes devolvía DOS veces el texto de respaldo «Cuéntenos un poco más…» y el de ahora devuelve el texto del modelo, porque el filtro de la redacción deja de rechazar la palabra suelta «QR» (opción `nombrarElQr` de `Flujos/src/core/texto/filtro-redaccion-opciones.js`). Autorizó Andres, por botón, el 02/12/2026. Cada fila nombra un campo de texto; si alguna dejara de ocurrir, la prueba 6 la cantaría como sin uso. En los demás guiones la paridad sigue en 0. `diferenciasConLaCopia` declara además el dato `marcaParaNegacion` y la única diferencia admitida en el cuerpo de «Reportar mensaje (entrante)»: la flecha del enmascarado de core con el prefijo del código de pedido (`soloCambiaElEnmascarado`, con su prueba negada). El comparador y la copia congelada no se tocaron.
