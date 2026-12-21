# Módulo `crm-externo`: aviso firmado de NovuChat hacia el CRM propio

Versión 1 (PR 1, 21/12/2026). Interruptor: `crm-externo` en `tenants/{t}.modulos`. Sin dependencias
(`dependeDe: []`), sin Functions propias en este PR (`functions: []`), 0 mensajes de WhatsApp por conversación.

> **No encender el módulo en ningún comercio antes de desplegar el PR 1b** (el disparador `emitirEventoCrm` y su
> secreto). Sin emisor, la bandeja `salidaCrm` acumula documentos `pendiente` que solo borra el TTL de 7 días.
> Se enciende con `scripts/plataforma/aplicar-modulos-tenant.mjs --acepto-diferencias crm-externo`.

## Qué hace

Cuando el comercio tiene el módulo, la ingesta anota en `tenants/{t}/salidaCrm/{eventId}`, DENTRO de su
transacción (`tx.set(..., { merge: true })`, sin lecturas ni red nuevas), los eventos que el turno produjo. Un
emisor (`emisor.ts`, `procesarEventoCrm`) los firma y los envía al CRM. La lógica del emisor está escrita y
probada, pero no desplegada: sin `defineSecret` ni `defineString`.

## Contrato de eventos (`alTurno.ts`, puro)

| Tipo | Condición | Ancla del `eventId` | Campos |
|---|---|---|---|
| `contact.seen` | turno contado, entrante, conversación nueva | inicio de la conversación | `fuente` (`meta_ad` si viene de anuncio, si no `whatsapp`), `adId` si es anuncio |
| `consent.updated` (no contactar) | turno contado y evento `no_contactar` | `nc:` + id de Meta | `noContactar: true` |
| `consent.updated` (baja) | CUALQUIER rama, respuesta «no» de campaña con resultado `baja` | `no:` + envío de campaña | `optInMarketing: false` |
| `consent.updated` (permiso) | SOLO turno contado, respuesta «sí» con resultado `respuesta` | `si:` + envío de campaña | `optInMarketing: true` |
| `handoff.requested` | turno contado con aviso de uso extendido | `op:` + inicio de la conversación | `motivo: uso_extendido` |

El `eventId` es el SHA-256 de `tenant|tipo|teléfono|ancla`: determinista (un reintento de Meta no duplica) y sin el
teléfono en claro. Todo evento lleva `nombre` (nombre de perfil de WhatsApp, saneado, hasta 160) si existe. La baja
protege a la persona y viaja en toda rama; el permiso no se anota para un contacto bloqueado ni en un turno no
atendido. La marca de crisis y el texto del cliente nunca entran.

## Cuerpo y firma (`contrato.ts`)

Cuerpo JSON con claves en orden fijo: `event_id`, `event_type`, `occurred_at` (ISO), `contact` (`phone_e164`,
`full_name`, `source`, `referral_data`, `opt_in_marketing`, `no_contactar`) y `metadata` (`motivo`). Firma
HMAC-SHA256 hexadecimal con prefijo `sha256=` sobre `${timestamp}.${cuerpo}`. Cabeceras `X-NovuChat-Key-Id`,
`X-NovuChat-Timestamp` (segundos) y `X-NovuChat-Signature`. Tiempo máximo de 5 s; no se siguen redirecciones.

## Dónde vive cada dato

- `tenants/{t}/salidaCrm/{eventId}`: la bandeja (teléfono y nombre; TTL de 7 días en `vence`). Cerrada a todo cliente.
- `tenants/{t}/crmExterno/destino`: `{ keyId, alias, activo }`. Fuera de `config/` (que lee todo miembro). Cerrado.
- `crmClaves/{keyId}`: quién es dueño de cada clave. Cerrada.
- `plataforma/crmExterno`: `{ urlBase }`, la dirección del CRM. Nunca en el repositorio.
- Los tres primeros los escribe solo el script `scripts/modulos/crm-externo/alta-crm-externo.mjs` (seco por omisión).

## Estados del evento

`enviado` (2xx), `duplicado` (200 `duplicate_ignored`), `rechazado` (3xx, 401 con su motivo, otro 4xx, destino
privado), `caducado` (más de 24 h), `sin_destino`, `clave_ajena`, `sin_secreto`, `superado` (permiso de marketing
cuando ya hay una baja). 429, 5xx, error de red o tiempo agotado suman `intentos` y lanzan el error para que la
plataforma reintente (PR 1b). Un estado final no se vuelve a procesar.

## Costo

Mensajes de WhatsApp: 0. Comercios sin el módulo: 0 lecturas y 0 escrituras. Con el módulo, en la ingesta: 0
lecturas nuevas y +1 escritura por evento, en la misma confirmación. Emisor (PR 1b), por intento: 4 lecturas (5 si
es un permiso), 1 escritura y 1 invocación. Trabajos programados: 0.

## Lo que no hace

`lead.captured`, `conversation.summary`, el evento `transferido` (PR 2; hoy el único origen de
`handoff.requested` es el uso extendido), el sentido CRM → WhatsApp y la consola.
