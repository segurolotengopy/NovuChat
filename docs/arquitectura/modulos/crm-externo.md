# Módulo `crm-externo`: aviso firmado de NovuChat hacia el CRM propio

Versión 1 (PR 1, 21/12/2026) con el emisor desplegable y la réplica del miniCRM (26/12/2026). Interruptor: `crm-externo`
en `tenants/{t}.modulos`. Sin dependencias (`dependeDe: []`), Function propia `emitirEventoCrm`, 0 mensajes de WhatsApp
por conversación. **Apagado por omisión:** sin el módulo y sin destino no cambia nada en ningún comercio.

> **Orden para encender.** (1) secreto `CRM_SALIDA_CLAVES` creado ANTES de fusionar (staging) y antes de la etiqueta
> (producción); (2) despliegue; (3) `--url-base`, clave del comercio en el secreto y REDESPLIEGUE; (4) alta del destino
> y de la planilla; (5) recién entonces `aplicar-modulos-tenant.mjs --acepto-diferencias crm-externo`.

## Qué hace

Cuando el comercio tiene el módulo, la ingesta anota en `tenants/{t}/salidaCrm/{eventId}`, DENTRO de su
transacción (`tx.set(..., { merge: true })`, sin lecturas ni red nuevas), los eventos que el turno produjo. Un
emisor (`emisor.ts`, `procesarEventoCrm`) los firma y los envía al CRM. Lo invoca `emitirEventoCrm`
(`disparador.ts`, `onDocumentCreated`).

## Contrato de eventos (`alTurno.ts`, puro)

| Tipo | Condición | Ancla del `eventId` | Campos |
|---|---|---|---|
| `contact.seen` | turno contado, entrante, conversación nueva | inicio de la conversación | `fuente` (`meta_ad` si viene de anuncio, si no `whatsapp`), `adId` si es anuncio |
| `consent.updated` (no contactar) | turno contado y evento `no_contactar` | `nc:` + id de Meta | `noContactar: true` |
| `consent.updated` (baja) | CUALQUIER rama, respuesta «no» de campaña con resultado `baja` | `no:` + envío de campaña | `optInMarketing: false` |
| `consent.updated` (permiso) | SOLO turno contado, respuesta «sí» con resultado `respuesta` | `si:` + envío de campaña | `optInMarketing: true` |
| `handoff.requested` | turno contado con aviso de uso extendido | `op:` + inicio de la conversación | `motivo: uso_extendido` |

El `eventId` es el SHA-256 de `tenant|tipo|teléfono|ancla`: determinista (un reintento de Meta no duplica). Es un
seudónimo del teléfono, no una protección. Sin `idMeta` ni campaña, el ancla es el inicio de la conversación; si tampoco hay, no se emite. Todo evento lleva `nombre` (nombre de perfil de WhatsApp, saneado, hasta 160) si existe. La baja
protege a la persona y viaja en toda rama; el permiso no se anota para un contacto bloqueado ni en un turno no
atendido. La marca de crisis y el texto del cliente nunca entran.

## Cuerpo y firma (`contrato.ts`)

Cuerpo JSON con claves en orden fijo: `event_id`, `event_type`, `occurred_at` (ISO), `contact` (`phone_e164`,
`full_name`, `source`, `referral_data`, `opt_in_marketing`, `no_contactar`) y `metadata` (`motivo`). Firma
HMAC-SHA256 hexadecimal con prefijo `sha256=` sobre `${timestamp}.${cuerpo}`. Cabeceras `X-NovuChat-Key-Id`,
`X-NovuChat-Timestamp` (segundos) y `X-NovuChat-Signature`. Tiempo máximo de 5 s; no se siguen redirecciones.

## Dónde vive cada dato

- `tenants/{t}/salidaCrm/{eventId}`: la bandeja (teléfono y nombre; TTL de 7 días en `vence`). La escribe la ingesta, en su transacción. No lleva `estado` al nacer: lo agrega el emisor al procesarla. Cerrada a todo cliente.
- `tenants/{t}/crmExterno/destino`: `{ keyId, alias, activo }`. Fuera de `config/` (que lee todo miembro). Cerrado. Lo escribe el script de alta.
- `crmClaves/{keyId}`: quién es dueño de cada clave. Cerrada. La escribe el script de alta.
- `plataforma/crmExterno`: `{ urlBase }`, la dirección del CRM. Nunca en el repositorio. La escribe el script de alta (`--url-base`; contra producción exige `--confirmo-produccion crm-externo-url`).
- `tenants/{t}/crmExterno/destino` admite además `telefonosExcluidos` (teléfonos de prueba: nunca salen).
- `tenants/{t}/crmExterno/planilla`: el mapa de columnas para la réplica. Sin la columna `equipo.diagnostico`.
- `tenants/{t}/crmExterno/replica`: `{ datos, fallasSeguidas, ultimoCodigo }`. `datos` es un texto JSON `ref -> [rev, huella]` (sin datos personales). Cerrados como el resto.
- El script es `scripts/modulos/crm-externo/alta-crm-externo.mjs` (seco por omisión; modos destino, `--planilla`, `--url-base`, `--revertir`). CEAMI se rechaza. Nunca escribe `salidaCrm`. Al cambiar la `keyId` de un comercio borra, en la misma transacción, la clave anterior de ESE comercio.
- Secreto único `CRM_SALIDA_CLAVES`: JSON `alias -> clave de webhook`. Lo carga `scripts/nube-crm-claves.sh` (la clave se pide por entrada estándar o sin eco; nunca como argumento). No es la clave del ticket «Abrir CRM».

## Estados del evento

`enviado` (2xx), `duplicado` (200 `duplicate_ignored`), `rechazado` (3xx, 401 con su motivo, otro 4xx, destino
privado), `caducado` (más de 24 h), `sin_destino`, `clave_ajena`, `sin_secreto`, `superado` (permiso de marketing
cuando ya hay una baja), `excluido` (teléfono de prueba). 429, 5xx, error de red o tiempo agotado suman `intentos`,
dejan `porReintentar` y los toma la pasada horaria. El disparador NO usa `retry: true`: el despliegue no interactivo
exigiría `--force`. Antes de enviar, una transacción reserva el evento (`reservadoHasta`, 60 s). Un estado final no se
vuelve a procesar. La demora de un reintento es, por eso, de hasta una hora.

## Réplica del miniCRM (`replicar.ts`, `planilla.ts`, `hoja.ts`)

Cuelga de `reconciliarEditoresCrm` (cada hora, minuto 17; la une `ganchos.ts`), después de la reconciliación de editores.
Lee la hoja con la cuenta `crm-<tenant>` y el alcance `spreadsheets.readonly`: primero la fila de encabezados y, solo si
coincide letra por letra, las filas. Envía `lead.synced` por cada fila nueva o cambiada.

| Campo | Contenido |
|---|---|
| `event_id` | sha256(tenant, `lead.synced`, `external_ref`, rev, huella) |
| `contact` | `phone_e164`, `full_name`, `company`, `source`, `no_contactar`. Nunca un permiso de marketing |
| `row` | `external_ref` (sha256 de tenant, ID y teléfono), `stage`, `amount` y `currency` (solo con `config/crm.moneda`; si no, `fields.valor` como texto), `created_at`, `last_interaction_at`, `fields.*` |
| `summary` | el resumen de la hoja |

- **No salen:** `equipo.diagnostico` (ni se pide a la hoja), teléfonos de `telefonosExcluidos`, contactos con `riesgoEn` en
  su conversación, filas con marca de riesgo (la frase de campaña del mapa, o «riesgo» en etapa, estado, clasificación,
  calificación, derivación o notas del equipo) y filas sin ID o sin teléfono con código de país. El motivo no se registra.
- **Límites:** 150 envíos por comercio y pasada, 400 ms entre envíos, 300 s de pasada (la Function tiene 540), repartidos
  entre los comercios que faltan; el primero rota cada hora. Con seis comercios y 0,7 s por envío entran unas 70 filas por
  comercio y pasada en la carga inicial; en el peor caso (5 s por envío), unas 9. Lo demás sigue en la pasada siguiente.
- **Errores:** 429, 5xx, red, 401, 403 y 3xx detienen a ese comercio sin marcar la fila; otro 4xx marca la fila y la
  insiste a las 24 h; cinco rechazos seguidos detienen al comercio. A la tercera pasada seguida sin avanzar se registra
  `replica_fallando` (solo en los registros: no hay aviso a una persona).
- **Límite conocido:** borrar una fila de la hoja (o marcarla en riesgo después de enviada) no borra la tarjeta en el CRM.

## Costo

Mensajes de WhatsApp: 0. Comercios sin el módulo: 0; la pasada horaria suma **una consulta** (`tenants` con el módulo),
vacía = 1 lectura. Con el módulo, en la ingesta: 0 lecturas nuevas y +1 escritura por evento. Emisor, por evento: 1
transacción (1 lectura, 1 escritura), 3 lecturas (4 si es un permiso), 1 escritura final y 1 invocación. Pasada, por comercio y
hora: unas 10 lecturas de documentos más las conversaciones con `riesgoEn`, 2 lecturas de Sheets y 1 token; escribe solo si
envió algo o cambió la cuenta de fallas. Trabajos programados nuevos: 0.

## Lo que no hace

`lead.captured` (devolvería la tarjeta a la etapa inicial), `conversation.summary`, el evento `transferido` (PR 2; hoy el único origen de
`handoff.requested` es el uso extendido), el sentido CRM → WhatsApp y la consola.

## Exigencias del PR del disparador (PR 1b): estado

- Hecho: `onDocumentCreated` con reserva transaccional.
- Hecho: la dirección se valida al conectar (`lookup` propio, `envio.ts`), con prueba de DNS que cambia.
- Hecho, con cambio: un secreto único `CRM_SALIDA_CLAVES`; lo declaran `emitirEventoCrm` y `reconciliarEditoresCrm`. Las
  Functions comparten `sa-functions`, así que el `secretAccessor` es de esa cuenta, no de una sola Function.
- Hecho: rangos reservados adicionales (`esDestinoDelCrm`, sobre `esDestinoPublico`, sin tocar Central).
- Evaluado: TTL de la bandeja. 48 h alcanzan (un evento caduca a las 24 h) y reducirían la retención del teléfono y el
  nombre; no se cambió en este PR.
- Contrato del receptor (CRM): aceptar `lead.synced` (202, o 200 `duplicate_ignored`), firma en tiempo constante, ventana de
  ±300 s, duplicados por `event_id`, no pisar lo editado en el CRM, orden por `occurred_at` en el consentimiento y escape
  de fórmulas al exportar.
