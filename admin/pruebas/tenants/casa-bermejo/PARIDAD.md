# Red de paridad de Casa Bermejo (etapa E0b de la migración a la nueva arquitectura)

Modelo: `../walisuma/PARIDAD.md`. Parte común (tipos, `canonico`, comparador y tabla de diferencias): `admin/pruebas/lib/paridad.ts` (E0a).

**Para qué.** Casa Bermejo está en vivo con código propio (`Flujos/clientes/casa-bermejo/src/`). Cada etapa siguiente lo reemplaza por piezas comunes de `Flujos/src` más datos del tenant y debe demostrar que el cliente recibe lo mismo, turno a turno. Esta red compara el flujo de ANTES (copia congelada) con el de AHORA (el `casa-bermejo.json` del disco), con los mismos dobles y el mismo reloj, sobre el arnés de `mundo.ts` de esta carpeta.

## Meta cerrada de este PR (lo que no está aquí no lo bloquea)

1. Existe `admin/pruebas/fixtures/casa-bermejo.main-congelado-2026-12-14.json`, copia byte a byte de `Flujos/clientes/casa-bermejo/casa-bermejo.json` en `origin/main` dc756498 (72 nodos, con la rama crm del miniCRM), y la prueba fija su sha256.
2. `paridad.ts` corre cada guion y de cada turno saca una huella: mensajes al cliente y avisos al comercio (cuerpo completo enviado a Meta, texto, botones, listas y medios), lo reportado a la ingesta, los cuerpos de «Conversar con el modelo», «Cotejar en el servidor» y «Guardar comprobante», las escrituras del miniCRM (Agregar fila y Actualizar fila), las esperas, el fallo, las respuestas del webhook y TODAS las llamadas a dobles del turno (catálogo, eventos de la ingesta, `pedirAliasArs`, `cotejarAliasArs`, medios), sin credenciales. Al final de cada guion compara la ficha por teléfono. Solo se normaliza el orden de las claves y los ids entrantes.
3. ANTES contra AHORA da 0 diferencias en los 24 guiones; la corrida es determinista.
4. Tiene dientes: tres mutaciones en una copia en memoria del AHORA (un texto fijo, el botón «Corregir datos», la moneda «Bs» de los montos) la hacen fallar.
5. Guiones: venta por texto en Bolivia hasta el QR; comprobantes (válido, monto distinto 1.º, 2.º y 3.er intento, tres diferencias, ilegible, repetido, aproximado, sin pedido, sin cotejo); carrito del catálogo web (nota, total y precio distintos, envío, descartados, piezas que no se venden, Argentina) y mensaje «COMPRAR» del sitio («… y N productos más»); entrega por pasos (envío BO, envío AR, recojo, «Corregir datos», toque viejo, «Confirmo»); Argentina (pedido sin cobro, alias abierto, cotejos, cerrado, caída, vencido, en revisión); catálogo caído por cada motivo alcanzable, la alerta cada 6 h y el agotado; coincidencias ambiguas y su asiento; ubicación y horario; grupo de WhatsApp; derivación por los motivos alcanzables; baja e identidad; medios; puerta (suspendido, uso extendido, Tomar); fallas del modelo y del envío; miniCRM.
6. Ningún texto saliente (ni de un mensaje ni de un aviso) dice «acreditado», «verificado el pago» ni «recibimos tu pago»: aserción negada sobre todos los guiones.
7. Las pruebas existentes de Bermejo y de Walisuma siguen en verde; este PR no cambia nada fuera de `admin/pruebas/`.

Lo que no se simula (`GUIONES_PENDIENTES`, con su porqué): `stock_insuficiente` y `pedido_rechazado` (el flujo no crea pedidos en el servidor de la tienda), `mercado_desconocido` (un número de otro país se atiende como Bolivia) y la ventana y las plantillas reales de Meta.

## Costo

0 mensajes por conversación agregados o quitados (solo pruebas). 1 PR. 0 escrituras en la nube. Nada se publica.

## Cómo se usa en las etapas siguientes

Cada PR de migración deja el AHORA regenerado y debe pasar esta red con 0 diferencias. Una diferencia intencional se declara en el PR y en `DIFERENCIAS_DECLARADAS` (guion, turno, campo, `porque` y `autorizadoPor`); nunca se relaja el comparador en silencio. La copia congelada no se actualiza durante la migración. Mientras el flujo del disco sea el de `main`, la afirmación «idéntico byte a byte» de la sección 1 de la prueba vale; cuando una etapa lo cambie, esa prueba pasa a declarar qué cambia (como `diferenciasConLaCopia` en Walisuma).

## Cambio de la etapa E2 (15/12/2026): la sección 1 ya no exige bytes idénticos

E2 mueve los textos y datos del comercio del código propio al archivo de datos (`admin/scripts/datos/casa-bermejo/config-base.json`): cambia el código embebido de los nodos y las asignaciones de «Config base», así que el `casa-bermejo.json` del disco ya no es byte a byte el de la copia congelada. La sección 1 de `paridad.test.ts` queda así, sin tocar la copia congelada ni el comparador:

- **Mientras el código de Casa Bermejo embebido no cambie**, el disco es idéntico, byte a byte, a la copia congelada (se sigue comprobando su sha256).
- **Cuando cambia** (E2 en adelante), solo se exige que el cambio sea ese y no otro: mismos nodos, mismas conexiones y mismos parámetros, salvo el `jsCode` y las asignaciones de «Config base».
- **La barrera de que el cliente recibe lo mismo es la sección 3**: ANTES contra AHORA, 24 guiones, `DIFERENCIAS_DECLARADAS` vacía, 0 diferencias. E2 no declara ninguna diferencia.

De dónde sale cada valor movido lo prueba `datos.test.ts` (ningún texto movido queda como literal en `Flujos/clientes/casa-bermejo/src/` y todos están en `config-base.json`).

## Etapa E3: meta cerrada (16/12/2026)

Qué hace E3: reemplaza en `Flujos/clientes/casa-bermejo/src/` cada pieza `bm*` que tiene un equivalente común EXACTO (o exacto con parámetros), e incluye la pieza común desde su fuente. Decisión de Andres (16/12/2026, por botón): «E3 solo lo idéntico», y los topes 30/50 del carrito no se tocan.

1. La paridad (sección 3) da 0 diferencias y `DIFERENCIAS_DECLARADAS` no suma filas (las 84 de etapas anteriores siguen igual). Una sustitución que da diferencias se revierte y pasa a E4/E5; el comparador no se cambia.
2. 0 mensajes y 0 nodos agregados o quitados; todos los JSON de flujos que no son de Casa Bermejo quedan idénticos.
3. En `Flujos/src` solo se agrega `modulos/pedidos/pedido-de-venta-opciones.js` (con su prueba); ninguna otra pieza común se edita.
4. `lineasMax` de Casa Bermejo baja al valor medido.
5. Lo que NO es equivalente (ficha vigente y base, carrito, entrega base, intenciones, prompt, cuerpo del modelo, memoria, comprobante, líneas del pedido y topes, `bmDerivar`) queda en `PROPIO.md` con su etapa de destino (E4/E5/E6).

## Etapa E4: meta cerrada (16/12/2026)

Qué hace E4: integra en el flujo de Casa Bermejo las nueve piezas comunes nuevas, una por paso y en este orden (D `tienda-del-catalogo.js`, E `alias-ars.js`, C `coincidencias.js` e `intencion-de-catalogo-externa.js`, B1 `catalogo-externo-complemento.js`, B2 `nota-del-sitio.js`, A2 `nombre-y-documento.js`, A1 `entrega-por-pasos.js`, F `detectores-de-venta.js`), y reemplaza las `bm*` cubiertas por envolturas de una línea.

1. La paridad (sección 3) da 0 diferencias en cada paso y `DIFERENCIAS_DECLARADAS` no suma filas. No se cambió el comparador. Solo se tocó `paridad.test.ts` en dos lugares que NO son el comparador: la lista de claves de `datosDelTenant` (ganó `catalogoExterno`, `nombreYDocumento` y `entregaPorPasos`) y el texto que busca la mutación «quitar el botón Corregir datos» (el código ahora dice `EP_ID_CORREGIR` y el título sale del dato).
2. 0 mensajes y 0 nodos agregados o quitados (72 y 66); los JSON de los demás flujos quedan idénticos.
3. En `Flujos/src` solo se AGREGAN las nueve piezas (más sus pruebas); ninguna pieza existente se edita (no se tocó `texto-de-venta.js` ni `comprobante-diferencias.js`).
4. Cada pieza tiene su prueba de equivalencia contra un golden grabado con las `bm*` de `origin/main` 8ef54c7ba (`e4/*.golden.json`): en CI solo se LEE. Como las `bm*` originales ya no existen, el golden de A1 y A2 no se puede regrabar desde el código vivo (la prueba lo dice en voz alta); el de B1 y B2 tampoco.
5. `lineasMax` de Casa Bermejo baja de 3.423 a 2.092 (medido con la definición de `codigo-propio.test.ts`).
6. Los datos de las piezas viven en `admin/scripts/datos/casa-bermejo/config-base.json` (los fragmentos `e4/*.datos.json` se borraron al unirlos).

## Auditoría de la comercial (23/12/2026)

`DIFERENCIAS_AUDITORIA_2312` declara, campo por campo, las diferencias intencionales de la tanda: el `pase` en el reporte saliente (punto 7), «$» en lugar de «ARS» para el «+54» y su marca en la ficha (2a), el tema recordado en la ficha (decisión 3) y la despedida ante «gracias» (6c, guion `carrito-catalogo-web`). La prueba de bytes quita además la única sentencia nueva del reporte (`if (m.pase) r.pase = m.pase;`). Mensajes por conversación: 0.
