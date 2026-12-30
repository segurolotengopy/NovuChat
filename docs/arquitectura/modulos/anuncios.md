# Módulo `anuncios`: reporte de anuncios de clic a WhatsApp

Versión 1, primera parte (30/12/2026): **solo la captura del clic y las reglas**. Interruptor: `anuncios` en
`tenants/{t}.modulos`. Sin dependencias (`dependeDe: []`), sin Functions propias, sin pestaña todavía y 0 mensajes
de WhatsApp por conversación. **Apagado por omisión:** sin el módulo, la ingesta lee y escribe exactamente lo de antes.

## Qué hace hoy

Cuando el comercio tiene el módulo y llega un mensaje **entrante** con `idMeta` y `adId` (8 a 32 dígitos), la
ingesta guarda, dentro de su transacción, un documento por clic (`alTurno.ts`). No guardan: un saliente, un contacto
bloqueado, un `adId` inválido, un mensaje sin `idMeta`, un comercio que no está activo. Un `idMeta` repetido deja un
solo documento y conserva la hora del primero. Un servicio cortado por el prepago o una conversación tomada por una
persona sí guardan: el clic ocurrió y la venta puede cerrarse a mano.

## Dónde vive cada dato

| Documento, bajo `tenants/{t}/` | Contenido | Lo lee |
|---|---|---|
| `clicsDeAnuncio/{sha256(idMeta)}` | `conversacionId`, `adId`, `campanaId` (si hay), `idMeta`, `hora`, `vence` (15 días, TTL) | nadie desde un cliente |
| `anunciosDiarios/{fecha}` | agregado por día (todavía no lo escribe nadie) | el administrador del comercio |

Los dos los escribe solo el servidor. El clic no lleva texto, nombre, campo de teléfono ni detalle clínico;
`conversacionId` es `wa_<teléfono>`, el mismo identificador de la conversación.

El clic no viaja al CRM externo por este módulo. El módulo `crm-externo` ya enviaba el `adId` en `contact.seen`
al abrir una conversación, y eso no cambia.

## Lo que falta (no construido)

El barrido de ventas confirmadas (`ventasDeAnuncio`), la página «Anuncios», el gasto de Meta (`anunciosPrivado`) y
el aviso de ventas a Meta (`avisosDeVenta`, con `ctwa_clid`). Cada uno llega en su PR.

## Pruebas

`admin/pruebas/modulos/anuncios/`: `clic.test.ts` (pura), `anuncios-ingesta.test.ts` y `anuncios-reglas.test.ts`
(emulador).
