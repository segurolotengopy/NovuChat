> **Nota (23/12/2026):** análisis del 14/09/2026, anterior a la rearquitectura por capas; rescatado de la carpeta principal, donde estaba sin subir como «28». Cita a `Analisis/26`, que no está en `main`. Sirve como antecedente, no como estado vigente.

# 51 — Chat de agendamiento sobre NovuChat: integración con AgendaPro y canales Messenger / Instagram

**14-sep-2026.** Análisis técnico de dos extensiones al flujo `demo-a-agendamiento.json`
(30 nodos, Google Calendar como agenda, WhatsApp Cloud API como canal):

1. **Leer y escribir en AgendaPro** (clientes y citas) en lugar de —o además de— Google Calendar.
2. **Usar Messenger e Instagram** (las otras redes de Meta con API de mensajería) como
   canal en lugar de WhatsApp.

Fuentes: documentación oficial de AgendaPro Connect v3 (`developers.agendapro.com`),
documentación y política vigente de la Messenger Platform e Instagram Messaging API
(`developers.facebook.com`), código fuente del nodo `Facebook Trigger` de n8n
(`master`, 14/09/2026) y los documentos del proyecto (`CLAUDE.md`, `Analisis/02`,
`Analisis/24`, `Analisis/26`, `Flujos/demo-a-agendamiento.json`). Lo que no pude
verificar contra una fuente primaria está marcado **[VERIFICAR]**.

---

## 0. Respuesta corta

| Pregunta | Veredicto | Condición que manda |
|---|---|---|
| ¿Se puede agendar contra AgendaPro desde NovuChat? | **Sí, y es más simple que con Google Calendar.** AgendaPro expone una API REST v3 con `available_slots` (devuelve los huecos LIBRES ya calculados por servicio y profesional), CRUD de reservas y de clientes, y webhooks firmados con HMAC-SHA256. | El comercio necesita **plan Pro de AgendaPro** (único plan con "API Access"). Sin ese plan no hay API. |
| ¿Se puede usar Messenger en lugar de WhatsApp? | **Sí. Técnicamente es el cambio más barato de los dos** (mismo modelo de webhook + Graph API, mismo agente, mismo `Config del negocio`). El canal es **gratuito** y los recordatorios 24 h antes son posibles con **Utility Messages** (plantillas). | Para atender Páginas de terceros (los clientes de NovuChat) hace falta **App Review** con Advanced Access de `pages_messaging`, que a su vez depende de la **Business Verification de AAB1** (pendiente desde el 27/08). Para pilotos, alcanza con que el dueño de la Página dé rol de administrador a quien tiene rol en la app. |
| ¿Y Instagram? | **Sí para la conversación; NO para recordatorios automáticos.** Instagram no tiene Utility Messages ni message tags; fuera de la ventana de 24 h solo puede escribir un humano (HUMAN_AGENT, 7 días). | El flujo `demo-a-recordatorios` **no puede existir en Instagram**. El recordatorio tiene que salir por WhatsApp (pidiendo número y consentimiento), por AgendaPro (si sus recordatorios aplican a citas creadas por API — **[VERIFICAR]**) o por correo. |
| ¿Qué cambia en la arquitectura? | Se agrega una **capa "proveedor de agenda"** (Google Calendar \| AgendaPro) y una **capa "canal"** (WhatsApp \| Messenger \| Instagram). El agente, el prompt, la memoria, la consola y la ingesta quedan iguales. | Dos decisiones de diseño (§3.4 y §4.5) que conviene tomar antes de escribir el primer nodo. |

**Orden recomendado:** primero AgendaPro sobre WhatsApp (cambia solo las 4 herramientas
del agente, no toca canal ni cumplimiento), después Messenger (canal nuevo, sin
cambiar la agenda), Instagram al final (es Messenger con menos capacidades).

---

## 1. Punto de partida: qué hace hoy el flujo A

Para dimensionar el cambio, lo que el flujo de agendamiento hace hoy y que **no se toca**:

- `WhatsApp Trigger` → `¿Es un mensaje?` (descarta `statuses`) → `Traer configuración`
  (Cloud Function `configuracionFlujo`, HMAC por número) → `Config del negocio` →
  `Normalizar entrada` → `AI Agent (Sofía)` con memoria por teléfono → `Procesar
  respuesta` → `Responder al cliente` / `Avisar a recepción` → `Reportar mensaje` /
  `Registrar cierre`.
- El agente tiene **4 herramientas**, las cuatro son nodos `googleCalendarTool`:
  `consultar_disponibilidad` (Get Many: devuelve eventos OCUPADOS y el modelo deduce
  los libres), `agendar_cita` (Create, duración fija 1 h), `buscar_mi_cita` (Get Many
  con `query = teléfono`), `cancelar_cita` (Delete por `eventId`).
- La elección de calendario es una expresión JS repetida en las 4 herramientas:
  funcionario → área (`calendariosPorServicio`) → `calendarioId` del negocio.
- El **candado contra doble reserva** (`¿Afirma que agendó?` → `Calendarios a revisar`
  → `Verificar en el calendario` → `Comprobar reserva` → `Deshacer cita solapada`) hace
  una llamada a Google **por cada agenda configurada** (`Analisis/24` §2.4).
- La identidad del cliente es el **número de WhatsApp** (`messages[0].from`): es la clave
  de memoria, el `query` de `buscar_mi_cita` y el tenant sale de la firma HMAC, nunca
  del cuerpo.

Lo que cambia en cada extensión se mide contra esta lista.

---

## 2. AgendaPro: qué ofrece realmente la API

### 2.1 Ficha técnica de AgendaPro Connect v3 (verificada en la documentación oficial)

| Aspecto | Valor |
|---|---|
| URL base | `https://connect.agendapro.com/v3/` |
| Autenticación | `Authorization: Bearer apk_live_…` (API key). Máximo **2 keys activas** por empresa; la key se muestra **una sola vez** al crearla; revocar es inmediato e irreversible. Se genera en *Configuraciones > Integraciones*. |
| Requisito comercial | **Plan Pro activo.** La página de planes lista "API Access" solo en Pro. Precio no publicado en la web (cotización por país) **[VERIFICAR con el cliente qué plan tiene]**. |
| Límites | **70 peticiones/minuto** (burst) y **10.000 peticiones/día** por empresa. Al exceder: `429` con `Retry-After`. Cabeceras `X-RateLimit-*` y `X-RateLimit-Burst-*`. Sin cobro por excedente: bloquea hasta el reinicio diario. |
| Scopes | `bookings:read/write`, `clients:read/write`, `locations:read`, `services:read`, `providers:read`, `categories:read`, `custom_attributes:read`, `sales:read`, `carts:read/write`, `payment_requests:write`. Un error `403 scope_denied` indica que las keys llevan scopes; **[VERIFICAR]** si se eligen al crear la key. |
| Paginación | `page` (≥1) y `per_page` (1–100, defecto 30). |
| Errores | `{"error": "...", "detail": "..."}`. Relevantes: `401 api_config_inactive`, `422 restricted` (viola política del comercio), `429 burst_limit_exceeded` / `daily_quota_exceeded`, `502 upstream_unavailable`. |
| Ambiente de pruebas | **No documentado.** Solo existe el prefijo `apk_live_`. Las pruebas se hacen contra una cuenta real (trial o cuenta del cliente). |
| Webhooks | Eventos `booking.created`, `booking.updated`, `client.created`, `client.updated`, `payment_request.paid`, `payment_request.expired`; comodines `booking.*`, `client.*`, `*`. Se registran por UI. Firma **HMAC-SHA256 del cuerpo** en `X-Webhook-Signature`, secreto mostrado una vez. Reintentos con backoff exponencial; se desactivan solos tras fallos repetidos. |
| Países | El selector del sitio lista México, Chile, Argentina, Colombia, Perú, Ecuador, Uruguay, Panamá, España, Brasil y EE. UU. **Bolivia no figura.** La API no tiene restricción geográfica documentada, pero conviene confirmar soporte y facturación para un comercio boliviano **[VERIFICAR]**. |

> Nota sobre versiones. El centro de ayuda de AgendaPro todavía describe una API
> anterior con **Basic Auth** y una cuota de "1.000 consultas/día + USD 0,004 por
> consulta". La documentación de desarrolladores vigente es **v3 con Bearer y 10.000/día
> sin excedente**. Todo lo que sigue asume v3; si el cliente tiene credenciales viejas
> (usuario/contraseña), hay que pedirle que genere una API key v3.

### 2.2 Los endpoints que necesita el flujo de agendamiento

| Necesidad del flujo | Hoy (Google Calendar) | Con AgendaPro Connect v3 |
|---|---|---|
| Saber qué horarios ofrecer | `events.list` → eventos ocupados; el modelo deduce los libres | `GET /v3/available_slots?location_id&start_date=YYYY-MM-DD[&service_id][&provider_id]` → **huecos libres ya calculados**, por profesional, con la duración del servicio (`metadata.duration`). Respuesta: `slots[{start_time:"09:00", end_time:"09:30", provider_id, provider_name}]`. Horas en `HH:MM` local del local. **Un día por llamada.** |
| Identificar al cliente | El teléfono va en la descripción del evento | `GET /v3/clients/quick-search?q=<teléfono E.164>&limit=5` → busca por nombre, email, teléfono, CI y número de ficha. Si no existe: `POST /v3/clients` con `first_name` (obligatorio) y al menos uno de `last_name`, `email`, `phone` (E.164). **No documenta validación de unicidad**: el flujo debe buscar antes de crear, siempre. |
| Crear la cita | `events.insert`, 1 h fija | `POST /v3/bookings` con `start_time` (ISO 8601 **con offset**, p. ej. `2026-09-20T10:00:00-04:00`), `service_id`, `provider_id`, `client_id`, `location_id`, `status_id` (obligatorio; `1 = Confirmed` en el ejemplo, **[VERIFICAR] el id real en la cuenta del cliente**), `end_time` opcional (se calcula con la duración del servicio), `notes`. Responde `201` con el objeto completo. "Notifications (email, SMS, WhatsApp) are **disabled** for bookings created via the public API"; `creative_source = connect`. |
| Encontrar la cita del cliente | `events.list` con `query = teléfono` | `GET /v3/bookings?client_id=<id>&start_date&end_date` (exige al menos un filtro de entidad: `client_id`, `location_id`, `service_id` o `service_provider_id`). Devuelve `status`, `service`, `service_provider`, `location`, `scheduled`. |
| Cancelar / mover | `events.delete` / delete + insert | `PATCH /v3/bookings/{id}/cancel` → `204` (el índice `llms.txt` lo lista como `DELETE /v3/bookings/{id}` — **[VERIFICAR] cuál acepta el servidor**). `PATCH /v3/bookings/{id}` para mover (`start_time`, `provider_id`, …). Ambos respetan la **política del comercio**: `422 restricted` con `can_cancel` / `can_edit` (deshabilitado por el comercio), `before_edit_booking` (dentro de la ventana de bloqueo previa) o `max_changes`. |
| Catálogo y equipo | Se cargan a mano en la consola | `GET /v3/services`, `/v3/providers`, `/v3/locations`, `/v3/categories` → **se pueden importar a la consola** en el alta del comercio. |

### 2.3 Lo que mejora respecto de Google Calendar

1. **Menos razonamiento en el modelo.** Hoy el prompt dedica párrafos a "deduce los
   libres a partir de los ocupados", "cada persona tiene su agenda", "no agendes dos a
   la misma hora con la misma persona". Con `available_slots` la herramienta devuelve
   los libres, por persona, con la duración correcta. Se simplifican las reglas 3 y 4 del
   prompt y baja la probabilidad del error más caro del negocio (ofrecer un horario
   ocupado). El resultado de la herramienta también es más corto: ~22 slots × ~15 tokens
   ≈ 330 tokens, contra el JSON de eventos de Google (`id`, `htmlLink`, `iCalUID`,
   `organizer`, …) que hoy viaja completo.
2. **Duración real por servicio** en lugar de "1 hora" fija (`end_time` se calcula solo).
3. **Cliente como entidad.** Hoy el cliente es un teléfono en la descripción de un
   evento; en AgendaPro es una ficha con historial de reservas y pagos. `buscar_mi_cita`
   pasa de un `query` de texto a un filtro por `client_id`.
4. **El candado se vuelve barato.** `Analisis/24` §2.4 mostró que la verificación hace N
   llamadas (una por agenda). Con AgendaPro basta `GET /v3/bookings?service_provider_id=X&start_date=D&end_date=D`
   sobre el profesional que recibió la cita: **una llamada**, independiente de cuántas
   agendas tenga el negocio. Desbloquea las "20 agendas" del plan Pro sin el arreglo
   pendiente del §4 de ese documento.
5. **Alta del comercio en minutos.** Servicios, precios, profesionales y sucursales se
   importan por API en vez de teclearlos en la consola. Es exactamente la promesa de
   "despliegue en 48 h" (`02-criterios` B-8).
6. **Eventos de vuelta.** Con `booking.updated` el sistema se entera si recepción
   canceló o movió la cita en AgendaPro, y puede avisar al cliente (por WhatsApp con
   plantilla, por Messenger con Utility Message).

### 2.4 Lo que empeora o hay que resolver

| Riesgo | Detalle | Mitigación |
|---|---|---|
| **Sin control de solapamiento documentado** en `POST /bookings` | La documentación no describe un `422` por hueco ocupado. No se puede asumir que AgendaPro rechace dos citas a la misma hora con el mismo profesional. | Mantener el patrón actual: `available_slots` inmediatamente antes de crear + candado posterior (§2.3 punto 4) + `Deshacer cita solapada` con `PATCH …/cancel`. **Probar en Fase 0** creando dos citas iguales por API y observar la respuesta. |
| **Sin idempotencia** | No hay `Idempotency-Key`. Un reintento del nodo HTTP tras timeout puede crear dos citas. | Reintentos solo en `429`/`502` y **nunca** en `POST /bookings` sin antes consultar `GET /bookings?client_id`. Conservar la regla "agendar_cita UNA VEZ POR CADA CITA" del prompt. |
| **Notificaciones deshabilitadas** para citas creadas por API | La confirmación por email/SMS/WhatsApp de AgendaPro no sale. **[VERIFICAR]** si eso incluye los **recordatorios automáticos** de AgendaPro (si no los incluye, NovuChat no necesita su propio flujo de recordatorios para estos comercios). | NovuChat ya confirma por el chat. Recordatorio: según canal (§4.4). |
| **Cuota compartida** | 10.000/día y 70/min son **por empresa**, compartidos con cualquier otra integración que el cliente tenga. Una atención consume ~5 llamadas (buscar cliente, slots ×1–2, crear, verificar) → ~2.000 atenciones/día de techo teórico; sobra. Lo que sí puede morder es el **burst de 70/min** en horas pico con varias conversaciones simultáneas. | Respetar `Retry-After`; **cachear** servicios/profesionales/locales en la consola (cambian poco) para que el flujo no los consulte en cada turno. |
| **Zona horaria** | `available_slots` devuelve `HH:MM` sin zona (hora local del `location`); `bookings` usa ISO con offset. Bolivia es `-04:00` fijo (`02-criterios` B-5). | Componer `start_time` en el nodo, no en el modelo: `${fecha}T${slot.start_time}:00-04:00`. El modelo elige el slot; el código arma el timestamp. |
| **`status_id` obligatorio y no enumerado** | No hay endpoint de estados. | Obtener el id leyendo una cita existente (`GET /bookings/{id}` → `status.internal_name = "confirmed"`) en el alta del comercio y guardarlo en la configuración del tenant. |
| **Sin ambiente de prueba** | Todo se prueba contra una cuenta viva. | Cuenta trial de AgendaPro (plan Pro) para desarrollo; nunca desarrollar sobre la cuenta del cliente. |
| **Política del comercio** | Cancelar/mover puede fallar por `can_cancel`, `before_edit_booking`, `max_changes`. | Es una **ventaja**: la política vive en AgendaPro y el bot la respeta sola. El prompt debe explicar al cliente el motivo y derivar con `[TRANSFERIR]`, no insistir. |
| **Datos personales y clínicos** | Las keys pueden tocar fichas clínicas (`clinical charts` en v1) y datos de pago. | Pedir keys **solo con** `bookings:*`, `clients:*`, `services/providers/locations:read`. Nunca `sales`, `carts`, `payment_requests`. Documentarlo en `admin/SEGURIDAD.md`. |
| **Dependencia comercial** | Si el cliente baja de plan Pro, la API se apaga (`401 api_config_inactive`). | El flujo debe detectar `api_config_inactive` y caer a `[TRANSFERIR]` con aviso a recepción y a NovuChat (bitácora), no a inventar disponibilidad (regla "SI UNA HERRAMIENTA FALLA" del prompt ya lo cubre). |

---

## 3. Diseño de la integración con AgendaPro

### 3.1 Principio: el agente no cambia, cambian sus herramientas

Las 4 herramientas `googleCalendarTool` se reemplazan por 4 herramientas equivalentes
con el **mismo nombre, la misma descripción funcional y los mismos parámetros
`$fromAI`**, de modo que el `systemMessage` cambie lo mínimo. Es el mismo principio que
B-7 (modelo intercambiable): la herramienta es un sub-nodo, el agente no sabe qué hay
detrás.

| Herramienta | Parámetros `$fromAI` (sin cambios) | Detrás (AgendaPro) |
|---|---|---|
| `consultar_disponibilidad` | `fecha`, `servicio`, `funcionario?` | `service_id` y `provider_id` se resuelven **por código** desde el mapa del tenant (nombre → id, mismo `norm()` que hoy) → `GET /available_slots` → se devuelven al modelo solo `start_time`, `provider_name` (≤ 3 opciones las elige el modelo, como hoy). |
| `agendar_cita` | `fecha`, `hora`, `servicio`, `funcionario`, `nombreCliente` | 1) `quick-search` por teléfono; 2) si no existe, `POST /clients`; 3) `POST /bookings` con `status_id` del tenant. Devuelve `booking.id`, hora y profesional. |
| `buscar_mi_cita` | `funcionario?` / `servicio?` (hoy obligatorio para elegir agenda) → **deja de ser necesario** | `quick-search` por teléfono → `GET /bookings?client_id&start_date=hoy&end_date=+90d` filtrando `status.internal_name != cancelled`. Simplifica el paso 1 de la regla 4b del prompt ("si no sabes con quién era, pregunta"): ya no hace falta. |
| `cancelar_cita` | `citaId` | `PATCH /bookings/{id}/cancel`; en `422 restricted` devolver el motivo legible (`can_cancel`, `before_edit_booking`, `max_changes`) para que el modelo lo explique. |

El **candado** (`Calendarios a revisar` → `Verificar en el calendario` → `Comprobar
reserva`) se reduce a: `GET /bookings?service_provider_id=<el que recibió la cita>&start_date=D&end_date=D`
y comparar solapamientos por `service_provider_id`. `Deshacer cita solapada` → `PATCH …/cancel`
sobre la más nueva. `Registrar cierre` recibe `referencia = booking.id` (ya es
idempotente por referencia).

### 3.2 Cambios en la configuración del tenant (consola)

Siguiendo la política de capas de `admin/DISENO.md` §4sexies ("nunca una consola que
solo sirve a un flujo"): un documento `/tenants/{t}/config/agendamiento` con un campo
`proveedorAgenda: "google" | "agendapro"` y, para AgendaPro:

```json
{
  "proveedorAgenda": "agendapro",
  "agendapro": {
    "locationId": 3257,
    "statusIdConfirmada": 1,
    "servicios":     [ { "nombre": "Corte", "serviceId": 3698, "duracionMin": 30, "precioBs": 60 } ],
    "funcionarios":  [ { "nombre": "María", "providerId": 12964, "servicios": ["Corte", "Manicure"] } ],
    "secretoAlias":  "AGENDAPRO_CLIENTE01"
  }
}
```

- `servicios` y `funcionarios` se **importan** con `GET /services` y `GET /providers` en
  el alta (botón "Importar desde AgendaPro" en la pestaña Agenda) y se pueden refrescar.
  El catálogo con precio del prompt (`catalogoConPrecio`) sale de ahí.
- La API key **no va en Firestore** (D-15): va a Secret Manager con alias, igual que
  `INGESTA_*`. Ver §3.4 para quién la usa.
- La pestaña "Agenda" de la consola muestra un selector de proveedor; con AgendaPro,
  el campo "calendario de Google" de cada funcionario se reemplaza por `providerId`.
- Regla en `firestore.rules`: si `proveedorAgenda = agendapro`, `locationId` y
  `statusIdConfirmada` son obligatorios ("La prueba se escribe negando").

### 3.3 Identidad del cliente y datos mínimos

- En WhatsApp la identidad es el teléfono E.164 (`+591…`): coincide con lo que
  `quick-search` indexa. **Cero mensajes extra.**
- `POST /clients` se hace con `first_name` = primer token del nombre que el cliente ya
  da hoy para agendar, `last_name` = resto, `phone` = número de origen. No pedir email,
  CI ni fecha de nacimiento: no los necesita el flujo y son datos que después hay que
  cuidar.
- En el `notes` de la reserva: `Agendado por NovuChat (WhatsApp)` — el equivalente del
  texto que hoy va en la descripción del evento de Google.

### 3.4 Decisión de diseño: ¿quién llama a AgendaPro, n8n o la consola?

| Opción | Cómo | A favor | En contra |
|---|---|---|---|
| **A. n8n directo** | Las 4 herramientas son nodos `HTTP Request Tool` contra `connect.agendapro.com`, con una credencial *Header Auth* por comercio en n8n. | Se construye en días; sin código nuevo en la consola; encaja con el modelo actual de **un flujo por cliente** aplicado con `publicar-flujo.sh`. | Una credencial de n8n por comercio (escala mal; D-17 obliga a que las cree la cuenta propietaria); la lógica de mapeo nombre→id y el candado quedan repetidos en cada copia del flujo; el secreto vive en n8n, no en Secret Manager. |
| **B. Consola como adaptador** | Cloud Functions `agenda/disponibilidad`, `agenda/crear`, `agenda/misCitas`, `agenda/cancelar`, autenticadas con el **mismo HMAC por número** que `configuracionFlujo`; la consola resuelve el proveedor (Google o AgendaPro) y guarda la key en Secret Manager. Las 4 herramientas del agente son `HTTP Request Tool` contra la consola. | Un solo lugar para secretos, mapeos, caché de servicios/profesionales, candado y bitácora; **el flujo de n8n queda idéntico para Google y AgendaPro** (cambia la configuración, no el JSON); se puede añadir un tercer proveedor sin tocar n8n; el candado corre en el servidor ("todo límite se hace cumplir en el SERVIDOR"). | Más trabajo inicial (4 funciones + pruebas + reglas); una llamada de red adicional por herramienta (consola → AgendaPro), estimo +150–300 ms por herramienta, dentro del criterio p50 ≤ 6 s. |

**Recomendación: B para producción, A solo para la prueba de concepto de la Fase 0.** La
razón de fondo es la misma que llevó a `configuracionFlujo`: "la consola manda; el flujo
cae a un respaldo solo si el panel no contesta". Además B convierte a Google Calendar en
*un* proveedor más detrás de la misma interfaz, lo que ordena también a los comercios
actuales.

### 3.5 Costo por atención con AgendaPro

Sobre el modelo de `costo-por-atencion.md` (13 llamadas al LLM, USD 0,053 con Gemini
3.5 Flash, IA = 93 %):

- **Llamadas al LLM: iguales** (los turnos con herramienta siguen costando doble). No hay
  ahorro ni sobrecosto de IA por cambiar de proveedor de agenda; el resultado de
  `consultar_disponibilidad` es algo más corto (slots vs. eventos completos), ahorro
  marginal.
- **Llamadas a AgendaPro: ~5 por atención**, sin costo (dentro de las 10.000/día).
- **Nube:** +4 invocaciones de Cloud Functions por atención (opción B), dentro de la
  capa gratuita.
- **Costo nuevo real: la licencia Pro de AgendaPro la paga el comercio**, no NovuChat.
  Comercialmente es un argumento: "si ya pagás AgendaPro Pro, NovuChat te lo conecta al
  chat sin que cargues nada dos veces".

---

## 4. Messenger e Instagram como canal

### 4.1 Qué redes de Meta tienen API de mensajería

| Red | API | Estado para un bot de negocio |
|---|---|---|
| WhatsApp | Cloud API | Lo que usa NovuChat hoy. |
| **Messenger** (Páginas de Facebook) | Messenger Platform (`graph.facebook.com/v26.0/{page-id}/messages`) | Viable. Gratuito. |
| **Instagram** (cuentas profesionales) | Instagram Messaging API. Dos vías: *Instagram API with Instagram Login* (`graph.instagram.com/{ig-id}/messages`, **sin Página de Facebook**, permisos `instagram_business_basic` + `instagram_business_manage_messages`) o vía Facebook Login (`instagram_basic` + `instagram_manage_messages`, exige Página vinculada). | Viable con limitaciones (§4.4). Gratuito. |
| Threads | Sin API de mensajes directos. | No aplica. |

### 4.2 Hechos verificados que condicionan el diseño (política vigente 2026)

1. **Costo:** "The Messenger Platform is free for you to use." No hay cobro por
   conversación ni por mensaje en Messenger ni en Instagram dentro de la ventana. Esto
   cambia el modelo de `Analisis/14-15` (unidad de cobro = bloque de 25 respuestas): el
   costo de Meta baja a **cero** y solo queda la IA. El precio de venta puede ser el mismo;
   el margen sube.
2. **Ventana de 24 h** desde el último mensaje del usuario, igual que WhatsApp; se
   renueva con cada interacción (DM, comentario, respuesta a historia).
3. **Message tags retirados.** Meta dejó de aceptar `CONFIRMED_EVENT_UPDATE`,
   `POST_PURCHASE_UPDATE` y `ACCOUNT_UPDATE` en Messenger el **9 de febrero de 2026**
   (queda solo `HUMAN_AGENT`). Cualquier tutorial o plantilla comunitaria que use tags
   para "recordatorio de cita" está obsoleto.
4. **Fuera de ventana en Messenger:** (a) **Utility Messages** — plantillas
   no promocionales aprobadas por Meta ("appointment or event reminders" es un caso
   listado), permiso `page_utility_messaging`, envío por `POST /{page-id}/messages` con
   `message.template`; costo **no documentado [VERIFICAR]**; (b) *Marketing Messages*
   con opt-in explícito (reemplazaron a Recurring Notifications el 7/01/2026), sin costo
   incremental documentado, no sirven para transaccional; (c) `HUMAN_AGENT`, 7 días,
   **solo humanos**, requiere aprobación aparte y Business Verification.
5. **Fuera de ventana en Instagram:** solo `HUMAN_AGENT` (humano, 7 días). **No hay
   Utility Messages ni One-Time Notifications en Instagram.** Marketing Messages en IG
   con disponibilidad restringida a cuentas ya aprobadas.
6. **Transparencia:** la política exige informar que se habla con un sistema automatizado
   "al inicio de la conversación, tras una pausa significativa y al pasar de humano a
   bot". NovuChat ya cumple parcialmente (A-5: no niega ser IA); en Messenger/IG hay que
   **decirlo proactivamente** en el primer mensaje. Los bots automatizados tienen además
   una expectativa de respuesta de **30 segundos** (fuente secundaria, **[VERIFICAR]** en
   la política).
7. **Acceso:** *Standard Access* "limita datos a usuarios con un rol en tu app o
   Página"; *Advanced Access* (App Review) es necesario para servir cuentas "que no
   posees ni administras". Traducido a NovuChat: **para atender la Página o el Instagram
   de un cliente hace falta App Review**, salvo que el cliente dé a alguien con rol en la
   app un rol de administrador en su Página/cuenta.
8. **Identidad:** el usuario llega como **PSID** (Page-scoped ID) en Messenger o **IGSID**
   en Instagram. **No trae teléfono ni email.** Es la diferencia más importante con
   WhatsApp para un flujo de agendamiento (§4.5).
9. **Límites:** Messenger Send API 300 llamadas/s (texto). Instagram: fuente secundaria
   indica **200 mensajes/hora por cuenta** para DMs automatizados **[VERIFICAR contra la
   documentación de Meta]**; para una PyME no es restricción, para una campaña sí.
10. **Webhooks:** una app de Meta tiene **una URL de callback por objeto** (`whatsapp_business_account`,
    `page`, `instagram`), no una por app. La app `NovuChat-Demo-A` puede sumar los
    productos Messenger e Instagram y apuntar cada objeto a un webhook distinto de n8n
    **[VERIFICAR en el panel: la limitación "un webhook por app" de A-2 se refiere a un
    objeto]**. Firma: `X-Hub-Signature-256` (HMAC-SHA256 con el App Secret).

### 4.3 Soporte real en n8n 2.36.5 (verificado en el código fuente, `master` 14/09/2026)

- El nodo **`Facebook Trigger`** (`n8n-nodes-base.facebookTrigger`) suscribe la app con
  `POST /{app-id}/subscriptions`, valida `hub.verify_token` con el id del nodo y verifica
  la firma **`X-Hub-Signature` (SHA-1)** con el App Secret.
- Para el objeto **`page`** el nodo ofrece **41 campos y ninguno es de mensajería**
  (`feed`, `ratings`, `leadgen`, `mention`, …; **no existe `messages` ni
  `messaging_postbacks`**). Conclusión: **el Facebook Trigger no sirve para Messenger.**
- Para el objeto **`instagram`** sí lista `messages`, `messaging_seen`,
  `messaging_handover`, `comments`, `mentions`, `standby`, `story_insights`. Pero el nodo
  solo hace la suscripción a nivel de app; **no suscribe la cuenta de Instagram a la app**
  (`POST /{ig-id}/subscribed_apps`), que Meta exige. Hay un issue cerrado sin resolución
  documentada (n8n #12456, ene-2025: "no llegan los mensajes de Instagram").
- No hay nodo `Messenger` ni `Instagram` de envío; existe `Facebook Graph API`
  (genérico) y `HTTP Request`.

**Conclusión práctica: para ambos canales usar el nodo `Webhook` genérico** (un nodo
para `GET` de verificación que devuelve `hub.challenge`, otro para `POST`) más un nodo
`Code` que valide `X-Hub-Signature-256` con `crypto.createHmac('sha256', appSecret)` y
compare en tiempo constante (`timingSafeEqual`). El App Secret entra por variable de
entorno del contenedor (D-15), leída con `$env`. Es el mismo patrón que `otp-service`
aplica hoy en WhatsApp-Modular ("validación HMAC X-Hub-Signature-256"). La suscripción
de la Página / cuenta IG se hace **una vez** en el alta (`POST /{page-id}/subscribed_apps?subscribed_fields=messages,messaging_postbacks`),
desde la consola o un script, no desde n8n. El envío es un `HTTP Request`:

```http
POST https://graph.facebook.com/v26.0/{PAGE_ID}/messages
Authorization: Bearer {PAGE_ACCESS_TOKEN}
{ "recipient": { "id": "{PSID}" }, "messaging_type": "RESPONSE", "message": { "text": "…" } }
```

y para Instagram con Instagram Login, `https://graph.instagram.com/v26.0/{IG_ID}/messages`
con el mismo cuerpo (sin `messaging_type`).

### 4.4 Qué se pierde y qué se gana por canal

| Capacidad del flujo A | WhatsApp (hoy) | Messenger | Instagram |
|---|---|---|---|
| Conversación iniciada por el cliente, texto libre | ✔ gratis en ventana | ✔ gratis | ✔ gratis |
| Identidad = teléfono (memoria, `buscar_mi_cita`, cliente en AgendaPro) | ✔ | ✘ PSID, sin teléfono | ✘ IGSID, sin teléfono |
| Botones / listas (`interactive`) | ✔ | ✔ quick replies (≤ 13), botones, generic template | ✔ quick replies, botones, generic template (menos plantillas que Messenger) |
| Imagen entrante (comprobante) | ✔ | ✔ | ✔ |
| Aviso a recepción (`Avisar a recepción`) | ✔ al número del negocio | ✘ no se puede iniciar chat con el dueño por Messenger → **seguir usando WhatsApp** para recepción, o correo | ídem |
| **Recordatorio 24 h antes** (`demo-a-recordatorios`) | ✔ plantilla utility (~USD 0,01) | ✔ Utility Message (plantilla aprobada, permiso `page_utility_messaging`, costo **[VERIFICAR]**) | **✘ imposible automatizado** |
| Reabrir conversación fría (reactivación) | plantilla marketing | Marketing Message con opt-in | muy restringido |
| Costo Meta por conversación | 0 en ventana; plantillas pagas | **0** | **0** |
| Descubrimiento del negocio | QR / enlace `wa.me` | botón "Enviar mensaje" de la Página, anuncios click-to-Messenger, m.me | botón de DM del perfil, **respuestas a comentarios y a historias** (`private replies`), anuncios click-to-Instagram |
| Multi-tenant sin App Review | número de prueba (5 destinatarios) / Tech Provider | admin con rol en la app en cada Página (piloto) / App Review | ídem |

Para el segmento de NovuChat (belleza, salud, restaurantes) Instagram es probablemente
**el canal de captación más fuerte** —un comentario en una historia puede abrir la
conversación de agendamiento— y a la vez el peor para retención (sin recordatorios).
La combinación natural es **agendar por Instagram, recordar por WhatsApp**: el bot pide
el número al confirmar ("¿a qué WhatsApp te mando el recordatorio?"), lo guarda con
consentimiento explícito (A-6, BAJA) y el flujo de recordatorios sigue igual. Cuesta un
mensaje más por cita; en Messenger/IG ese mensaje es gratis.

### 4.5 Decisión de diseño: identidad y seguridad sin teléfono

En WhatsApp el teléfono es a la vez identidad, clave de memoria y llave para cancelar.
En Messenger/Instagram el PSID/IGSID sirve como **clave de memoria y de sesión**
(`pageId:psid`, nunca el PSID solo: el mismo usuario tiene PSID distinto por Página), pero
**no identifica al cliente en AgendaPro ni en Google Calendar**.

Propuesta:

1. **Para agendar:** el bot ya pide nombre; en estos canales pide además el teléfono en
   el mismo mensaje ("PIDE DE UNA VEZ TODO LO QUE TE FALTE"). Con nombre + teléfono hace
   `quick-search` / `POST /clients`. Se guarda el vínculo `tenants/{t}/identidades/{canal}:{psid} → { clientId, telefono }`.
2. **Para cancelar o mover:** **solo citas creadas desde la misma identidad de canal**
   (mismo `psid`) o, si el cliente da un teléfono, exigir que coincida con el de la
   reserva **y** que confirme servicio/día/hora antes de cancelar (ya está en la regla
   4b). Sin esto, cualquiera que sepa el teléfono de otra persona podría cancelarle la
   cita desde un perfil de Facebook anónimo. Es una amenaza nueva (no existe en WhatsApp,
   donde el número está verificado por Meta) y debe entrar en `admin/SEGURIDAD.md`.
3. **Tenant routing:** hoy `/rutasWhatsApp/{phoneNumberId}` resuelve el tenant y el
   alias del secreto; se agrega `/rutasMeta/{pageId | igId}` con la misma estructura. El
   tenant sale de la Página/cuenta que recibió el mensaje (campo `recipient.id` del
   evento) y de la firma HMAC del App Secret, "nunca del cuerpo".
4. **Ingesta y bloques:** `ingesta.ts` cuenta respuestas por teléfono en ventana de 24 h.
   Hay que generalizar la clave a `canal + id` sin cambiar la unidad de cobro: un bloque
   sigue siendo 25 respuestas a una misma identidad en 24 h.

### 4.6 Normalización de entrada por canal

`Normalizar entrada` hoy conoce `text`, `interactive`, `order`, `image`, "otro". Los
eventos de Messenger/Instagram llegan como `entry[].messaging[]` con:

| Meta (Messenger/IG) | Se normaliza a | Nota |
|---|---|---|
| `message.text` | `text` | igual |
| `message.quick_reply.payload` / `postback.payload` | `interactive` | equivalente a botones y listas |
| `message.attachments[type=image]` | `image` | igual |
| `message.attachments[type=audio/video/file/share]`, `message.is_echo`, `reaction`, `message_edit` | "otro" / **descartar** | `is_echo` son los mensajes que el propio negocio envió: hay que descartarlos o el bot se responde a sí mismo (equivalente a `statuses` en WhatsApp, B-2) |
| `read`, `delivery`, `messaging_seen` | descartar | ídem |
| IG: `message.referral` de una historia o anuncio | `text` + contexto | útil para "vi tu historia del corte, quiero turno" |

El resto del flujo (agente, memoria, `Procesar respuesta`, candado, ingesta, cierre) es
el mismo. Solo `Responder al cliente` y `Avisar a recepción` cambian de nodo
`whatsApp` a `HTTP Request` contra Graph API. Por eso el orden de trabajo del §0:
**el canal se cambia una vez y sirve para Google Calendar y para AgendaPro.**

### 4.7 Ruta de cumplimiento (Meta)

| Etapa | Alcance | Qué requiere | Quién |
|---|---|---|---|
| **Piloto** | La Página / IG de 1–2 comercios amigos | App en modo Live con Standard Access; el dueño del comercio da rol de **administrador** de su Página (o de su cuenta IG profesional, con "Permitir acceso a mensajes" activado en la app de Instagram) a la cuenta de Andres, que tiene rol en la app. Sin App Review. | **Andres** (aceptar el rol) — el resto lo configuro yo. |
| **Producción multi-cliente** | Cualquier comercio autoriza desde la consola | **App Review** de `pages_messaging`, `pages_manage_metadata`, `instagram_business_manage_messages` (Advanced Access) + `page_utility_messaging` para recordatorios; **Business Verification** de AAB1 (pendiente desde 27/08); política de privacidad pública (existe); screencast del flujo; declarar el bot como "automatizado". Después, un botón "Conectar Facebook / Instagram" en la consola con *Facebook Login for Business* / *Business Login for Instagram* que guarde el token de Página (largo, sin expiración para Páginas) en Secret Manager. | **Andres** (enviar App Review y responder a Meta) — yo preparo el paquete: screencast, textos, lista de permisos y justificación. |
| **Tech Provider** | Ya previsto para WhatsApp (`Analisis/26`) | Es la misma app y el mismo Business Manager: conviene **presentar Messenger e Instagram en la misma solicitud** que WhatsApp para pasar una sola vez por App Review. | — |

Tiempos de referencia de App Review: días a semanas, con rechazos frecuentes por
screencast incompleto o por uso de tags retirados. La Business Verification es el
**camino crítico** de las dos extensiones: sin ella no hay Advanced Access ni
`HUMAN_AGENT` ni Utility Messages.

---

## 5. Plan de trabajo propuesto

| Fase | Qué | Entrega | Esfuerzo estimado | Intervención de Andres |
|---|---|---|---|---|
| **0. Verificación** | Conseguir API key de una cuenta AgendaPro Pro (trial o del cliente) y ejecutar 8 llamadas de prueba (`locations`, `services`, `providers`, `available_slots`, `clients/quick-search`, `POST clients`, `POST bookings` ×2 iguales, `cancel`). Cerrar todos los **[VERIFICAR]** del §2. En Meta: agregar producto Messenger a `NovuChat-Demo-A`, webhook `page` → n8n, prueba con la Página de NovuChat. | `Analisis/29-verificacion-agendapro.md` con las respuestas reales; decisión sobre `cancel` y solapamiento. | 1–2 días | **Sí:** crear la cuenta/trial de AgendaPro y pegar la API key en la credencial que le indique; aceptar el rol en la Página de prueba. |
| **1. AgendaPro sobre WhatsApp** | Opción B (§3.4): 4 Cloud Functions `agenda/*` con interfaz de proveedor; Google Calendar reimplementado detrás de la misma interfaz; `demo-a-agendamiento.json` con 4 `HTTP Request Tool` en lugar de `googleCalendarTool`; candado de una llamada; importación de servicios/profesionales en la consola; reglas y pruebas (negando). | Flujo `agendamiento-v2.json` + consola `v0.3.x` | 4–6 días | Solo autorizaciones de despliegue (CI ya existe). |
| **2. Messenger** | Webhook + HMAC-256 + normalizador + `HTTP Request` de envío + `/rutasMeta` + clave de sesión `pageId:psid` + identidad sin teléfono (§4.5) + ingesta por `canal+id`. Utility Message template para el recordatorio. | Flujo `agendamiento-messenger.json`; `admin/SEGURIDAD.md` con la amenaza nueva | 3–4 días | Rol de administrador en la Página piloto; después, App Review. |
| **3. Instagram** | Instagram Login, `graph.instagram.com`, mismo normalizador; recordatorio derivado a WhatsApp (pide número + consentimiento). | Flujo `agendamiento-instagram.json` | 2–3 días (sobre la Fase 2) | "Permitir acceso a mensajes" en la cuenta IG piloto; App Review. |
| **4. Cumplimiento** | Paquete de App Review (permisos, screencast, textos), conexión desde la consola (Login for Business), tokens de Página en Secret Manager. | Solicitud enviada | 2 días de preparación + espera de Meta | **Sí:** enviar la solicitud y atender las respuestas de Meta. |

Cada fase declara, como exige `CLAUDE.md`, cuántos mensajes agrega o quita por
conversación: Fase 1 **0** (o −1 si desaparece la pregunta "¿con quién era tu cita?");
Fases 2–3 **+1** por cita (pedir teléfono), a costo Meta cero.

---

## 6. Lo que hay que verificar antes de comprometer nada con un cliente

1. **AgendaPro y Bolivia:** que un comercio boliviano pueda contratar plan Pro y que la
   API esté activa para su país.
2. **Comportamiento de `POST /bookings` con hueco ocupado** (¿`422`? ¿crea igual?).
3. **Ruta real de cancelación** (`PATCH …/cancel` vs `DELETE`).
4. **Si los recordatorios automáticos de AgendaPro aplican a citas con
   `creative_source = connect`.** Si aplican, para comercios con AgendaPro sobra el flujo
   de recordatorios y su costo de plantilla.
5. **Scopes por API key** (si se pueden restringir al crearla).
6. **Costo de las Utility Messages de Messenger** y su disponibilidad para Páginas de
   Bolivia.
7. **Límite de 200 mensajes/hora en Instagram** contra la documentación oficial.
8. **Que la limitación "un webhook por app" (A-2) sea por objeto** y no impida sumar
   Messenger/Instagram a `NovuChat-Demo-A` sin tocar el webhook de WhatsApp.

Los puntos 1–5 se cierran en la Fase 0 con una cuenta de AgendaPro; los 6–8 en el panel
de Meta, en la misma sesión en que se agregue el producto Messenger.

---

## Fuentes

- AgendaPro — [Primeros pasos API v3](https://developers.agendapro.com/docs/getting-started), [Índice de endpoints (llms.txt)](https://developers.agendapro.com/llms.txt), [Available Slots](https://developers.agendapro.com/reference/listavailableslots), [Create Booking](https://developers.agendapro.com/reference/createbooking), [List Bookings](https://developers.agendapro.com/reference/listbookings), [Update Booking](https://developers.agendapro.com/reference/updatebooking), [Cancel Booking](https://developers.agendapro.com/reference/cancelbooking), [Quick Search Clients](https://developers.agendapro.com/reference/quicksearchclients), [Create Client](https://developers.agendapro.com/reference/createclient), [Webhooks](https://developers.agendapro.com/docs/webhooks), [Autenticación](https://developers.agendapro.com/docs/authentication), [Planes](https://agendapro.com/en/planes), [Integraciones / API](https://agendapro.com/en/api-integrations), [Ayuda: API pública](https://ayuda.agendapro.com/es/articles/6541935-api-publica-para-que-y-como-usarla), [Ayuda: API AgendaPro](https://ayuda.agendapro.com/es/articles/13869525-api-agendapro), [Ayuda: credenciales](https://ayuda.agendapro.com/es/articles/5803135-como-obtengo-mis-credenciales-para-el-uso-de-la-api).
- Meta — [Messenger Platform Overview](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview), [Política Messenger e Instagram](https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy), [Utility Messages](https://developers.facebook.com/docs/messenger-platform/send-messages/utility-messages), [Instagram Messaging API (Instagram Login)](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api), [Changelog Messenger Platform](https://developers.facebook.com/docs/messenger-platform/changelog/).
- Retiro de message tags y alternativas — [Manychat: deprecación de Message Tags (9/02/2026)](https://community.manychat.com/product-updates/meta-s-deprecation-of-the-message-tags-feature-on-messenger-9010), [Manychat: mensajes fuera de ventana](https://help.manychat.com/hc/en-us/articles/14281199732892-How-to-send-messages-outside-the-24-hour-and-7-day-windows-in-Messenger-and-Instagram), [Manychat: Utility Messages](https://help.manychat.com/hc/en-us/articles/25928347005596-Utility-Messages-on-Messenger), [ChatbotX: Marketing Messages 2026](https://chatbotx.io/blog/facebook-recurring-notifications-meta-marketing-messages-the-complete-2026-guide-for-businesses/), [KeyAPI: ventana de 24 h en Instagram](https://www.keyapi.ai/blog/instagram-messaging-api-policy/), [App Review para chatbots SaaS](https://singhamandeep.com/facebook-messenger-bot-app-review-chatbot-saas/).
- n8n — [Facebook Trigger](https://docs.n8n.io/integrations/builtin/trigger-nodes/n8n-nodes-base.facebooktrigger), [Objeto Instagram](https://docs.n8n.io/integrations/builtin/trigger-nodes/n8n-nodes-base.facebooktrigger/instagram), [Objeto Page](https://docs.n8n.io/integrations/builtin/trigger-nodes/n8n-nodes-base.facebooktrigger/page/), [código fuente `FacebookTrigger.node.ts`](https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/Facebook/FacebookTrigger.node.ts), [issue #12456](https://github.com/n8n-io/n8n/issues/12456).
