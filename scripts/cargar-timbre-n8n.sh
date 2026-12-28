#!/usr/bin/env bash
# Carga en n8n, por la API, el TIMBRE de la salida de persona de UN número (alias):
# la credencial Header Auth del webhook y el flujo «NovuChat — Salida de persona»
# con sus marcadores repuestos. SECO por omisión; sin imprimir la clave ni la ruta.
#
# POR QUÉ EXISTE. `scripts/nube-salida-persona.sh --agregar-alias <alias>` genera la
# ruta y la clave del timbre y las deja en un archivo de modo 600 en $XDG_RUNTIME_DIR;
# este es el CONSUMIDOR revisado de ese archivo. Ni `publicar-flujo.sh` ni
# `preparar-import.sh` sirven para este flujo: llenan desde UNA tabla sin sufijo por
# número, abortan con marcadores sin reponer y completan las credenciales por TIPO
# (la trampa del 15/09: un nodo que manda a Meta con la credencial de ingesta). Acá
# cada nodo recibe su credencial POR NOMBRE EXACTO y TIPO; si falta una, se aborta.
#
#   ./scripts/cargar-timbre-n8n.sh --alias <alias> [--env .env] [--aplicar --confirmo produccion]
#       CARGAR (modo por omisión). Seco: lee n8n (solo GET), valida la entrega, la
#       tabla y las credenciales, y dice qué haría. Con --aplicar:
#         1. respalda el estado vivo del alias (modo 600, directorio 700);
#         2. crea o actualiza la credencial Header Auth «Salida de persona (timbre
#            <alias>)» con `Authorization: Bearer <clave>`;
#         3. crea o actualiza el flujo «NovuChat — Salida de persona (<alias>)» con
#            path del webhook = el de la entrega, phoneNumberId y URL interna del relé de
#            la tabla y un `webhookId` estable por alias; lo deja INACTIVO si lo crea (si ya
#            existía y estaba activo, conserva ese estado Y publica la última versión: n8n 2.x
#            separa borrador y publicada, y sin eso seguiría corriendo la vieja);
#         4. relee lo escrito y, solo si todo coincide, BORRA el archivo de entrega.
#       Si algo falla, el archivo de entrega se CONSERVA y se dice cómo seguir.
#   ./scripts/cargar-timbre-n8n.sh --alias <alias> --activar [--aplicar --confirmo produccion]
#       ACTIVAR, paso aparte: el flujo debe existir con credenciales completas. Al
#       activarlo empieza el barrido de cada minuto (llama a reclamarSalidaPersona).
#   ./scripts/cargar-timbre-n8n.sh --alias <alias> --recargar [--cred-... | --credenciales-del-vivo] [--rele-inerte --canal-graph] [--aplicar --confirmo produccion]
#       RECARGAR: actualiza el flujo VIVO «NovuChat — Salida de persona (<alias>)» con la versión nueva de
#       Flujos/salida-de-persona.json, SIN archivo de entrega, SIN Secret Manager y SIN tocar credenciales ni claves (nunca
#       POST/PATCH a /credentials). NUNCA elige una ruta: copia el path del Timbre del flujo vivo y la relectura debe conservarlo.
#       Seco por omisión: sale 1 si hay algo que hacer, 0 si no («nada que hacer»), 2 si se niega. Repone phoneNumberId y credenciales
#       por la misma tabla y atadura al alias que cargar (un alias real exige el mapa --cred-*; con relé inerte, repita
#       --rele-inerte --canal-graph), resuelve errorWorkflow por nombre, conserva activo/inactivo, respalda el flujo vivo antes de
#       escribir (el path va como sha256), relee y compara. ABORTA con 2 sin escribir nada si:
#         · no hay flujo vivo, o falta la credencial del timbre o está repetida;
#         · el flujo vivo no se llama exactamente así, su id no es el de la lista, o hay duplicados por nombre;
#         · no hay exactamente un nodo «Timbre» de tipo webhook, o su path no tiene forma de capacidad o es un marcador;
#         · el Timbre no exige headerAuth, no lleva EXACTAMENTE la credencial del timbre de este alias o su webhookId no es el estable;
#         · otro flujo usa el mismo path o cita la credencial del timbre;
#         · falta el mapa (alias real), las credenciales no están atadas al número, hay cruce relé/envío o falta/repite la alerta;
#         · el flujo vivo está ACTIVO y su borrador difiere de la versión publicada (cambios sin publicar que se pisarían).
#       Idempotente: con el flujo ya igual a la versión nueva (nodo por nodo, conexiones y ajustes) dice «nada que hacer» y sale 0.
#       --guardar-ejecuciones <hasta> (solo con --recargar): enciende el guardado de ejecuciones DEL FLUJO DE ESE ALIAS para poder ver la
#       causa de un fallo: el flujo que se escribe lleva settings.saveDataSuccessExecution='all' y saveDataErrorExecution='all' (el resto
#       de settings, igual). <hasta> es una fecha-hora ISO CON zona (p. ej. 2026-12-17T12:00-04:00 o ...Z), en el futuro y a no más de
#       7 días; si no, rechaza con 2 sin tocar n8n. El script imprime hasta cuándo debe quedar encendido; NO lo apaga solo: para apagarlo
#       se corre --recargar SIN la opción (vuelve a 'none', que es lo que trae Flujos/salida-de-persona.json). La relectura y el
#       «nada que hacer» comparan contra los ajustes esperados de cada caso (con o sin la opción).
#       --credenciales-del-vivo (solo con --recargar; no se combina con --cred-*): en lugar de los tres nombres, toma de ESE flujo vivo
#       (ya validado como propio) el nombre y el tipo de la credencial de cada rol (ingesta: Reclamar, Leer adjunto, Confirmar; envío:
#       Enviar por Graph, Subir a Meta, Enviar adjunto por Graph; relé: Enviar por el relé, Subir al relé, Enviar adjunto por el relé), por id contra la lista viva, e imprime los
#       NOMBRES tomados (no son secretos). Después aplica la misma validación y atadura al alias que --cred-*, sin relajar nada. Aborta
#       con 2 sin escribir si un rol no tiene credencial o si dos nodos del mismo rol citan credenciales distintas. Con el relé del vivo
#       en `http://relay-inerte.invalid` exige repetir --rele-inerte --canal-graph y acepta la credencial que el vivo ya cita en el relé.
#   ./scripts/cargar-timbre-n8n.sh --alias <alias> --quitar [--aplicar --confirmo produccion]
#       RESTAURACIÓN: desactiva y borra el flujo del alias y borra la credencial del
#       timbre de ese alias (nunca las de ingesta, AAB1 ni WhatsApp). Respalda antes.
#   ./scripts/cargar-timbre-n8n.sh --alias <alias> --crear-rele-inerte [--aplicar --confirmo produccion]
#       CREAR SOLO la credencial del relé de un cliente REAL que aún no tiene una (decisión de Principal,
#       21/11/2026; «Decisión pendiente», opción b, de docs/produccion/timbre-salida-de-persona-clientes-reales.md):
#       «Relé inerte (<alias>)», httpHeaderAuth, `Authorization: Bearer INERTE-NO-ENVIAR` (valor fijo, ningún
#       secreto). Es lo que `--cred-rele` nombra junto con `--rele-inerte --canal-graph` antes del traslado al relé.
#       Seco: solo lee (GET) y dice si existe; sale 1 si hay que crearla, 0 si ya está. Con --aplicar la crea, la anota
#       en el registro de lo creado por este script ($XDG_RUNTIME_DIR) y relee. No pisa ni toca ninguna otra
#       credencial: si el nombre ya existe con otro tipo, o hay duplicados, aborta sin escribir. No lee gcloud ni
#       WA_TOKEN: de --env solo lee N8N_BASE_URL y N8N_API_KEY. Sirve para cualquier alias que no sea de ensayo.
#   ./scripts/cargar-timbre-n8n.sh --alias <alias> --crear-credenciales [--aplicar --confirmo produccion]
#       CREAR LAS TRES CREDENCIALES PREVIAS que el flujo exige por nombre exacto y tipo y que
#       ningún otro script crea (paso 0 del ensayo, antes de cargar el timbre):
#         · «NovuChat ingesta (<alias>)»  httpHeaderAuth  `Authorization: Bearer <INGESTA_<ALIAS>,
#           versión latest>`: el valor sale de Secret Manager por TUBERÍA hasta el cuerpo del pedido
#           a n8n (patrón de rotar-ingesta.sh); no se imprime, no va a argumentos ni a un archivo;
#         · «AAB1 envío · <alias>»  httpHeaderAuth  con un valor INERTE (`Bearer INERTE-NO-ENVIAR`):
#           decisión D2 de Andres (17/10): la rama del relé NO se prueba en el Demo A y su canal es
#           `graph`; nunca se escribe el token ni la URL reales del relé;
#         · «WhatsApp <alias> (envío)»  whatsAppApi  con accessToken = WA_TOKEN y businessAccountId
#           = WABA_ID de --env (leídas por nombre, sin ejecutar el archivo).
#       Idempotente: si una ya existe con ese nombre y tipo NO se toca (se avisa); si hay
#       duplicados, o el nombre existe con otro tipo, se aborta sin escribir. Una existente se
#       REUTILIZA y NO se marca como creada por este script. SOLO para alias de ensayo (demoA, demoB):
#       un alias de cliente real tiene credenciales vivas con esos nombres. Con --aplicar lee el
#       secreto de ingesta con gcloud (CLOUDSDK_CONFIG aislado; --proyecto <id> es OBLIGATORIO con
#       --aplicar y no se hereda de ninguna variable; --version <N> o latest, por omisión latest, que
#       puede no ser la versión desplegada: corra rotar-ingesta.sh probar antes de cargar el timbre).
#       Antes de crear la de WhatsApp cierra el paso a una app o WABA ajenas (huellas de
#       scripts/lib/apps-ajenas.sh, sin red; con --aplicar, además, Graph dice de qué app es el
#       token). Anota en $XDG_RUNTIME_DIR el id de cada credencial que CREÓ.
#   ./scripts/cargar-timbre-n8n.sh --alias <alias> --quitar-credenciales [--aplicar --confirmo produccion]
#       RESTAURACIÓN: borra SOLO las que CREÓ este script (registro de ids), por nombre y tipo exactos;
#       las que ya existían antes no se borran (se dice). Se niega si el flujo del alias sigue cargado
#       (primero --quitar) o si CUALQUIER flujo vivo de n8n cita (por id o nombre) alguna de las tres.
#       Alias de ensayo solamente. Respalda antes.
#
# CLIENTES REALES (credenciales EXISTENTES: `--cred-ingesta`, `--cred-envio`, `--cred-rele`). Un alias de
# cliente real (p. ej. cliente04, cliente05; el comercio de cada alias vive en CLIENTES/) NO usa los nombres
# `NovuChat ingesta (<alias>)`, `WhatsApp <alias> (envío)` ni `AAB1 envío · <alias>`: sus credenciales ya
# existen en n8n con otros nombres. Estas tres opciones dicen el NOMBRE REAL de cada rol, y el flujo se
# carga con ellas en lugar de las de ensayo (cargar, --activar y --quitar; el timbre sigue siendo
# `Salida de persona (timbre <alias>)`, que crea este script):
#     --cred-ingesta <nombre>  rol ingesta, httpHeaderAuth (Reclamar, Leer adjunto y Confirmar)
#     --cred-envio   <nombre>  rol envío por Graph, whatsAppApi o httpHeaderAuth (Enviar por Graph, Subir a Meta y Enviar adjunto por Graph; el script ajusta el nodo al tipo hallado)
#     --cred-rele    <nombre>  rol relé, httpHeaderAuth (Enviar por el relé, Subir al relé y Enviar adjunto por el relé)
# Van LAS TRES o ninguna. El nombre se busca por nombre Y tipo exactos y tiene que haber exactamente una;
# si falta o está repetida se aborta sin escribir. No se crea ni se modifica ninguna de las tres (no hay
# valores de por medio) y no se combinan con --crear-credenciales ni --quitar-credenciales. Los tres nombres
# tienen que ser distintos entre sí y del timbre, sin caracteres de control, y ninguno puede ser de
# AAB1-WA-Prod ni de WhatsApp-Modular (se compara normalizado: NFKC, minúsculas plegadas, sin caracteres de formato Unicode y solo a-z0-9;
# si el chequeo falla por un error, se aborta: falla cerrado. Un homoglifo que NFKC no vuelve ASCII no coincide: límite conocido).
# ATADURA AL ALIAS: antes de escribir, la credencial de ingesta y la de envío (citadas por id, o por nombre Y tipo)
# tienen que ser usadas por al menos un flujo ACTIVO (distinto del propio del alias) cuyo número —el de sus nodos Set
# `phoneNumberId*`/`phone_number_id`, o una URL de Graph— sea el de la tabla local (`REEMPLAZAR_PHONE_NUMBER_ID_<ALIAS>`),
# y ningún flujo, activo o no, que las cite puede tener otro número, aunque también tenga el del alias; un flujo que las
# cita y del que no se lee NINGÚN número es indeterminado y también aborta; si no, se aborta sin escribir. --activar con
# el mapa repite la misma atadura con el estado vivo de ese momento. Un alias que no es de ensayo exige las tres opciones al cargar y al activar. El seco imprime
# «vinculada al alias: sí/no» por rol. No se combina con --tabla-demo-a.
# Nombres con apóstrofo o espacios son válidos (el alias, no: ^[A-Za-z][A-Za-z0-9]{1,29}$).
# VALOR INERTE DEL RELÉ ANTES DEL TRASLADO: use `--rele-inerte --canal-graph` (válido para cualquier alias):
# la URL del relé del flujo es `http://relay-inerte.invalid` y el rol relé debe nombrar una credencial
# httpHeaderAuth EXISTENTE con valor inerte (no se lee ni se toca: la clave real la emite la sesión de
# WhatsApp-Modular). El canal es `graph` mientras `rutasWhatsApp/{numero}.canalSalida` no sea `rele`.
#
# LÍNEA QUE SOLO ENVÍA POR EL RELÉ: `--solo-rele` (con cargar, --recargar y --activar; NO con un alias de ensayo).
# Arma EN MEMORIA, a partir del mismo Flujos/salida-de-persona.json, una variante SIN los tres nodos de Graph
# («Enviar por Graph», «Subir a Meta» y «Enviar adjunto por Graph»). La cadena del adjunto se conserva y sale por el
# relé, así que la línea admite ADJUNTOS; lo que llegue marcado `graph` pasa por «Canal no disponible» (o «Subida no
# disponible») y sale RECHAZADO con NV-CANAL (reintentable, nunca incierto). Pide solo DOS credenciales,
# `--cred-ingesta` y `--cred-rele` (o --credenciales-del-vivo al recargar); no admite --cred-envio, --rele-inerte,
# --canal-graph ni --tabla-demo-a, y rechaza un relé «Relé inerte…». La URL del relé de la tabla es http://<host>[:puerto],
# sin ruta. La credencial del relé la tiene que atar el flujo ACTIVO del asistente de ese número (ninguno de salida de
# persona cuenta), y solo por un nodo HTTP activo que envíe a `/v1/envio/`; si un nodo que va a graph.facebook.com la cita,
# se niega. La base (esquema, host y puerto) del relé de la tabla tiene que ser LA MISMA que escriben esos nodos del
# asistente; si difiere o no se puede leer, se niega (sin imprimir la URL). Al recargar, el relé puede pasar de http://relay-inerte.invalid al real (y ningún otro cambio de
# URL). Un flujo cargado así se recarga y se activa SIEMPRE con --solo-rele.
#
# OPCIONES. --env <archivo>: de él SOLO se leen N8N_BASE_URL y N8N_API_KEY (no se
# ejecuta; con --aplicar exige que sea del usuario y de modo 600). --flujo <json>: otro
# JSON de flujo (para pruebas). --tabla-demo-a: usa las filas SIN sufijo
# (REEMPLAZAR_PHONE_NUMBER_ID, REEMPLAZAR_URL_INTERNA_DEL_RELE) en vez de las del alias.
# --rele-inerte --canal-graph (solo al CARGAR): repone REEMPLAZAR_URL_INTERNA_DEL_RELE con
# `http://relay-inerte.invalid` (dominio reservado .invalid: no resuelve nunca) y NO exige ni usa la
# fila del relé de la tabla; es para el Demo A y para un cliente real antes del traslado: salen por `graph`. El script no puede leer la ruta
# del alias (vive en Firestore): por eso exige que se AFIRME con --canal-graph que
# `rutasWhatsApp/{numero}.canalSalida` no es `rele` (sin valor = graph), y lo comprueba quien opera.
# Si fuera `rele`, el nodo del relé fallaría a propósito (el dominio .invalid no se resuelve).
# --proyecto <id>: proyecto de Secret Manager para --crear-credenciales.
#
# LA CLAVE DE LA API DE N8N. Sale de `--env` (el mismo `.env` ignorado, chmod 600, que
# usan publicar-flujo.sh y rotar-ingesta.sh) y viaja a curl por la entrada estándar
# (`-H @-`), nunca por argumentos ni por pantalla. No se pide por el chat ni se pasa
# en una variable del comando. N8N_API_KEY es de administración de TODA la instancia.
#
# LA TABLA (CONFIGURACION.local.md, o la de CONFIG_LOCAL_MD): filas
#   | `REEMPLAZAR_PHONE_NUMBER_ID_<ALIAS>` | valor |
#   | `REEMPLAZAR_URL_INTERNA_DEL_RELE_<ALIAS>` | valor |
# con <ALIAS> en mayúsculas. Coincidencia exacta; "pendiente" o vacío cuentan como falta.
#
# LA ENTREGA: $XDG_RUNTIME_DIR/novuchat-salida-persona-<alias>.json (la deja
# nube-salida-persona.sh). Se abre sin seguir enlaces, y debe ser un archivo propio de
# modo 600. NINGÚN agente ni persona la lee: este script la consume y la borra.
#
# QUÉ NUNCA HACE: activar un WhatsApp Trigger, tocar credenciales de AAB1-WA-Prod,
# asignar una credencial por TIPO, imprimir la clave, la ruta, el phoneNumberId, la
# URL del relé o un id, ni escribir sin --aplicar --confirmo produccion.
#
# A VERIFICAR EN EL ENSAYO (no se puede saber sin n8n real; ver docs/ensayo/LEEME.md §8):
#   - que n8n acepte PATCH /credentials/{id} (rotar-ingesta.sh lo usa) y DELETE;
#   - que el webhook con `path` explícito se registre en /webhook/<path> al activar;
#   - que la API acepte el cuerpo {name,nodes,connections,settings} tal cual;
#   - que el Header Auth con `Bearer <clave>` autentique de verdad el timbre;
#   - que n8n acepte POST /credentials con {name,type,data} para httpHeaderAuth y whatsAppApi (el
#     esquema de whatsAppApi, accessToken + businessAccountId, es el que ya usan
#     importar-flujo-cliente.sh y credenciales-cliente.sh) y que valide el cuerpo de whatsAppApi;
#   - que el valor de la ingesta lo acepte el servidor (se prueba con rotar-ingesta.sh probar).
#
# Salida: 0 hecho y comprobado, o nada que hacer · 1 el seco encontró pasos pendientes
# · 2 uso, salvaguarda o validación previa (entrega, tabla, plan; nada escrito) · 3 error de
# ejecución (n8n, relectura; puede haber escrito). Con --aplicar exige $XDG_RUNTIME_DIR válido
# y no admite --flujo. El respaldo no lleva la ruta ni la clave del timbre (el path va como
# <capacidad> con su sha256); sí lleva ids, nombres, phoneNumberId y URL del relé.
set -euo pipefail
# Las variables TIMBRE_CRED_* y TIMBRE_GUARDAR_EJECUCIONES las FIJA este script (mapa --cred-* y --guardar-ejecuciones); una heredada del entorno no vale.
unset TIMBRE_CRED_INGESTA TIMBRE_CRED_ENVIO TIMBRE_CRED_RELE TIMBRE_GUARDAR_EJECUCIONES TIMBRE_SOLO_RELE
ESTE="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$ESTE")/.." || exit 1

# El candado común contra las apps/WABAs de WhatsApp-Modular (CLAUDE.md, prohibiciones 5 y 7). Se carga
# ANTES de leer nada del --env (que aquí nunca se ejecuta).
# shellcheck source=scripts/lib/apps-ajenas.sh
source scripts/lib/apps-ajenas.sh

ayuda() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$ESTE"; }

APLICAR=0; CONFIRMO=""; MODO="cargar"; ALIAS=""; ENV_FILE=".env"; FLUJO="Flujos/salida-de-persona.json"; SINSUFIJO=0
RELE_INERTE=0; CANAL_GRAPH=0; PROYECTO="novuchat-demo"; PROYECTO_EXPLICITO=0; VERSION_SECRETO="latest"
# Alias de ENSAYO: los únicos para los que existen estos modos. Un alias de cliente real (p. ej. Bellido) tiene
# credenciales VIVAS con estos mismos nombres: este script no las crea ni las toca.
ALIAS_ENSAYO="demoA demoB"
# Lista negra de nombres de credencial del otro sistema, ya normalizados: la usan este shell y lib.py.
export TIMBRE_RE_AJENO='segurolotengo|aab1wa|waprod|whatsappmodular|receptor|otp'
# Nombres REALES de las credenciales existentes de un cliente (vacíos = los de ensayo, derivados del alias).
CRED_INGESTA=""; CRED_ENVIO=""; CRED_RELE=""; CRED_DADAS=0; CRED_DEL_VIVO=0
SOLO_RELE=0; CRED_ENVIO_PEDIDA=0
GUARDAR_HASTA=""
fijar_modo() { [[ "$MODO" == cargar ]] || { echo "✗ Un solo modo a la vez (--activar, --recargar, --quitar, --crear-credenciales, --crear-rele-inerte o --quitar-credenciales)" >&2; exit 2; }; MODO="$1"; }
while [[ $# -gt 0 ]]; do
  case "$1" in
    --alias)       [[ $# -ge 2 ]] || { echo "✗ --alias necesita el alias" >&2; exit 2; }; ALIAS="$2"; shift 2 ;;
    --env)         [[ $# -ge 2 ]] || { echo "✗ --env necesita un archivo" >&2; exit 2; }; ENV_FILE="$2"; shift 2 ;;
    --flujo)       [[ $# -ge 2 ]] || { echo "✗ --flujo necesita un archivo" >&2; exit 2; }; FLUJO="$2"; shift 2 ;;
    --tabla-demo-a) SINSUFIJO=1; shift ;;
    --activar)     fijar_modo activar; shift ;;
    --recargar)    fijar_modo recargar; shift ;;
    --quitar)      fijar_modo quitar; shift ;;
    --crear-credenciales)   fijar_modo crear-cred; shift ;;
    --crear-rele-inerte)    fijar_modo crear-rele; shift ;;
    --quitar-credenciales)  fijar_modo quitar-cred; shift ;;
    --cred-ingesta) [[ $# -ge 2 ]] || { echo "✗ --cred-ingesta necesita el nombre de la credencial" >&2; exit 2; }; CRED_INGESTA="$2"; CRED_DADAS=$((CRED_DADAS + 1)); shift 2 ;;
    --cred-envio)  [[ $# -ge 2 ]] || { echo "✗ --cred-envio necesita el nombre de la credencial" >&2; exit 2; }; CRED_ENVIO="$2"; CRED_ENVIO_PEDIDA=1; CRED_DADAS=$((CRED_DADAS + 1)); shift 2 ;;
    --cred-rele)   [[ $# -ge 2 ]] || { echo "✗ --cred-rele necesita el nombre de la credencial" >&2; exit 2; }; CRED_RELE="$2"; CRED_DADAS=$((CRED_DADAS + 1)); shift 2 ;;
    --credenciales-del-vivo) CRED_DEL_VIVO=1; shift ;;
    --guardar-ejecuciones) [[ $# -ge 2 ]] || { echo "✗ --guardar-ejecuciones necesita la fecha-hora límite (ISO con zona)" >&2; exit 2; }; GUARDAR_HASTA="$2"; shift 2 ;;
    --solo-rele)   SOLO_RELE=1; shift ;;
    --rele-inerte) RELE_INERTE=1; shift ;;
    --canal-graph) CANAL_GRAPH=1; shift ;;
    --proyecto)    [[ $# -ge 2 ]] || { echo "✗ --proyecto necesita un id" >&2; exit 2; }; PROYECTO="$2"; PROYECTO_EXPLICITO=1; shift 2 ;;
    --version)     [[ $# -ge 2 ]] || { echo "✗ --version necesita latest o un número" >&2; exit 2; }; VERSION_SECRETO="$2"; shift 2 ;;
    --aplicar)     APLICAR=1; shift ;;
    --confirmo)    [[ $# -ge 2 ]] || { echo "✗ --confirmo necesita produccion" >&2; exit 2; }; CONFIRMO="$2"; shift 2 ;;
    --confirmo=*)  CONFIRMO="${1#*=}"; shift ;;
    -h|--help)     ayuda; exit 0 ;;
    *) echo "✗ Opción desconocida (ver --help)" >&2; exit 2 ;;
  esac
done
[[ "$ALIAS" =~ ^[A-Za-z][A-Za-z0-9]{1,29}$ ]] || { echo "✗ --alias inválido o ausente (letras y dígitos, de 2 a 30, empieza con letra)" >&2; exit 2; }
[[ "$PROYECTO" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || { echo "✗ --proyecto no tiene la forma de un id de proyecto de GCP" >&2; exit 2; }
[[ "$VERSION_SECRETO" =~ ^(latest|[0-9]{1,6})$ ]] || { echo "✗ --version tiene que ser latest o un número" >&2; exit 2; }
if [[ "$MODO" == crear-cred || "$MODO" == quitar-cred ]]; then
  case " $ALIAS_ENSAYO " in
    *" $ALIAS "*) ;;
    *) echo "✗ El alias «${ALIAS}» no es un alias de ensayo (${ALIAS_ENSAYO}): --crear-credenciales y --quitar-credenciales son solo para el ensayo. Un alias de cliente real tiene credenciales vivas y usa --cred-ingesta, --cred-envio y --cred-rele. No se tocó n8n." >&2; exit 2 ;;
  esac
fi
if [[ "$MODO" == crear-rele ]]; then
  case " $ALIAS_ENSAYO " in
    *" $ALIAS "*) echo "✗ El alias «${ALIAS}» es de ensayo: ahí --crear-credenciales ya crea «AAB1 envío · ${ALIAS}» con valor inerte. --crear-rele-inerte es para un cliente real. No se tocó n8n." >&2; exit 2 ;;
  esac
  if (( CRED_DADAS > 0 || RELE_INERTE || CANAL_GRAPH || SINSUFIJO )); then
    echo "✗ --crear-rele-inerte va solo (con --alias, --env y, para escribir, --aplicar --confirmo produccion): no se combina con --cred-*, --rele-inerte, --canal-graph ni --tabla-demo-a. No se tocó n8n." >&2; exit 2
  fi
fi
# --solo-rele: línea que solo envía por el relé. Todo se niega aquí, antes de cualquier llamada a n8n.
if (( SOLO_RELE )); then
  if [[ "$MODO" != cargar && "$MODO" != recargar && "$MODO" != activar ]]; then echo "✗ --solo-rele solo se usa al cargar, recargar o activar el flujo. No se tocó n8n." >&2; exit 2; fi
  if (( RELE_INERTE || CANAL_GRAPH || SINSUFIJO || CRED_ENVIO_PEDIDA )); then
    echo "✗ --solo-rele no se combina con --rele-inerte, --canal-graph, --cred-envio ni --tabla-demo-a: esa línea no envía por Graph y su relé es el real. No se tocó n8n." >&2; exit 2
  fi
  case " $ALIAS_ENSAYO " in
    *" $ALIAS "*) echo "✗ El alias «${ALIAS}» es de ensayo: --solo-rele es para un cliente real. No se tocó n8n." >&2; exit 2 ;;
  esac
  if (( ! CRED_DEL_VIVO )) && { (( CRED_DADAS != 2 )) || [[ -z "$CRED_INGESTA" || -z "$CRED_RELE" ]]; }; then
    echo "✗ --solo-rele exige --cred-ingesta y --cred-rele (exactamente esas dos, una vez cada una y con nombre), o --credenciales-del-vivo al recargar. No se tocó n8n." >&2; exit 2
  fi
  export TIMBRE_SOLO_RELE=1
fi
# Validación del mapa de nombres (la misma para --cred-* y para --credenciales-del-vivo): tres, o dos con --solo-rele.
validar_mapa() {
  local _nom _mapa=("$CRED_INGESTA" "$CRED_ENVIO" "$CRED_RELE")
  (( ! SOLO_RELE )) || _mapa=("$CRED_INGESTA" "$CRED_RELE")
  for _nom in "${_mapa[@]}"; do
    if [[ ${#_nom} -gt 100 || "$_nom" =~ [[:cntrl:]] || "$_nom" =~ ^[[:space:]] || "$_nom" =~ [[:space:]]$ ]]; then
      echo "✗ Un nombre de credencial no es válido (hasta 100 caracteres, sin caracteres de control ni espacios en los extremos). No se tocó n8n." >&2; exit 2
    fi
    if [[ "$_nom" == "Salida de persona (timbre ${ALIAS})" ]]; then
      echo "✗ Un rol no puede nombrar la credencial del timbre del alias. No se tocó n8n." >&2; exit 2
    fi
  done
  if (( SOLO_RELE )); then
    if [[ "$CRED_INGESTA" == "$CRED_RELE" ]]; then
      echo "✗ La ingesta y el relé tienen que nombrar credenciales DISTINTAS: el nodo que manda al relé nunca lleva la de ingesta. No se tocó n8n." >&2; exit 2
    fi
    if [[ "$CRED_RELE" == "Relé inerte"* ]]; then
      echo "✗ --solo-rele no admite una credencial «Relé inerte…»: esa línea envía solo por el relé real. No se tocó n8n." >&2; exit 2
    fi
    return 0
  fi
  if [[ "$CRED_INGESTA" == "$CRED_ENVIO" || "$CRED_INGESTA" == "$CRED_RELE" || "$CRED_ENVIO" == "$CRED_RELE" ]]; then
    echo "✗ Los tres roles (ingesta, envío y relé) tienen que nombrar credenciales DISTINTAS: el nodo que manda a Meta o al relé nunca lleva la de ingesta. No se tocó n8n." >&2; exit 2
  fi
}
# --guardar-ejecuciones: solo con --recargar, fecha-hora ISO con zona, futura y a no más de 7 días. Antes de cualquier llamada a n8n.
if [[ -n "$GUARDAR_HASTA" ]]; then
  if [[ "$MODO" != recargar ]]; then echo "✗ --guardar-ejecuciones solo acompaña a --recargar. No se tocó n8n." >&2; exit 2; fi
  if ! [[ "$GUARDAR_HASTA" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?(Z|[+-][0-9]{2}:[0-9]{2})$ ]]; then
    echo "✗ --guardar-ejecuciones necesita una fecha-hora ISO CON zona (p. ej. 2026-12-17T12:00-04:00). No se tocó n8n." >&2; exit 2
  fi
  _ahora="$(date +%s)"
  if ! _hasta_s="$(date -d "$GUARDAR_HASTA" +%s 2>/dev/null)" || [[ ! "$_hasta_s" =~ ^[0-9]+$ ]]; then
    echo "✗ --guardar-ejecuciones: la fecha-hora no es válida. No se tocó n8n." >&2; exit 2
  fi
  if (( _hasta_s <= _ahora )); then echo "✗ --guardar-ejecuciones: la fecha-hora ya pasó (tiene que estar en el futuro). No se tocó n8n." >&2; exit 2; fi
  if (( _hasta_s - _ahora > 7 * 86400 )); then echo "✗ --guardar-ejecuciones: no puede pasar de 7 días desde ahora. No se tocó n8n." >&2; exit 2; fi
  export TIMBRE_GUARDAR_EJECUCIONES=1
fi
if (( CRED_DEL_VIVO )); then
  if [[ "$MODO" != recargar ]]; then echo "✗ --credenciales-del-vivo solo acompaña a --recargar. No se tocó n8n." >&2; exit 2; fi
  if (( CRED_DADAS > 0 )); then echo "✗ --credenciales-del-vivo no se combina con --cred-ingesta, --cred-envio ni --cred-rele: o los nombres salen del flujo vivo o los da usted. No se tocó n8n." >&2; exit 2; fi
  if (( SINSUFIJO )); then echo "✗ --tabla-demo-a no se combina con las credenciales existentes: la atadura al alias exige la fila del teléfono de ESE alias. No se tocó n8n." >&2; exit 2; fi
fi
# Credenciales existentes por nombre real: las tres o ninguna, nombres válidos y distintos.
if (( CRED_DADAS > 0 )); then
  if (( ! SOLO_RELE )) && { (( CRED_DADAS != 3 )) || [[ -z "$CRED_INGESTA" || -z "$CRED_ENVIO" || -z "$CRED_RELE" ]]; }; then
    echo "✗ Las credenciales existentes se indican las TRES (--cred-ingesta, --cred-envio y --cred-rele), una vez cada una y con nombre: falta un rol, está repetido o vacío. No se tocó n8n." >&2; exit 2
  fi
  if [[ "$MODO" == crear-cred || "$MODO" == quitar-cred ]]; then
    echo "✗ --cred-ingesta, --cred-envio y --cred-rele usan credenciales EXISTENTES: no se combinan con --crear-credenciales ni --quitar-credenciales. No se tocó n8n." >&2; exit 2
  fi
  validar_mapa
  if (( SINSUFIJO )); then
    echo "✗ --tabla-demo-a no se combina con las credenciales existentes: la atadura al alias exige la fila del teléfono de ESE alias. No se tocó n8n." >&2; exit 2
  fi
  export TIMBRE_CRED_INGESTA="$CRED_INGESTA" TIMBRE_CRED_ENVIO="$CRED_ENVIO" TIMBRE_CRED_RELE="$CRED_RELE"
fi
# Un alias que no es de ensayo (cliente real) carga y activa SOLO con el mapa de credenciales existentes: sin él se
# buscarían las de ensayo por el alias, que no están atadas a su número, y la atadura (vincular_al_alias) no correría.
if (( CRED_DADAS == 0 && ! CRED_DEL_VIVO )) && [[ "$MODO" == cargar || "$MODO" == activar || "$MODO" == recargar ]]; then
  case " $ALIAS_ENSAYO " in
    *" $ALIAS "*) ;;
    *) echo "✗ El alias «${ALIAS}» no es un alias de ensayo (${ALIAS_ENSAYO}): un cliente real se carga y se activa con --cred-ingesta, --cred-envio y --cred-rele (credenciales existentes, atadas a su número). No se tocó n8n." >&2; exit 2 ;;
  esac
fi
if (( RELE_INERTE )) && [[ "$MODO" != cargar && "$MODO" != recargar ]]; then echo "✗ --rele-inerte solo se usa al cargar o recargar el flujo" >&2; exit 2; fi
if (( RELE_INERTE && ! CANAL_GRAPH )); then
  echo "✗ --rele-inerte exige --canal-graph: afirme que rutasWhatsApp/{numero}.canalSalida del alias NO es «rele» (el script no puede leerla). No se escribió nada." >&2; exit 2
fi
if (( CANAL_GRAPH && ! RELE_INERTE )); then echo "✗ --canal-graph solo acompaña a --rele-inerte" >&2; exit 2; fi
if (( APLICAR )) && [[ "$FLUJO" != "Flujos/salida-de-persona.json" ]]; then
  echo "✗ --flujo (otro JSON) solo se permite en seco: con --aplicar se carga únicamente Flujos/salida-de-persona.json. No se escribió nada." >&2; exit 2
fi
if (( APLICAR )) && [[ "$CONFIRMO" != "produccion" ]]; then
  echo "✗ --aplicar exige --confirmo produccion (escrito a mano). No se escribió nada." >&2; exit 2
fi

# --- El entorno de n8n: solo dos claves, por nombre, sin ejecutar el archivo ------
[[ -f "$ENV_FILE" ]] || { echo "✗ No existe el archivo de entorno indicado en --env" >&2; exit 2; }
if (( APLICAR )); then
  [[ -O "$ENV_FILE" ]] || { echo "✗ El archivo de --env no es del usuario: con --aplicar se niega" >&2; exit 2; }
  MODO_ENV="$(stat -c '%a' "$ENV_FILE")"
  (( (8#$MODO_ENV & 8#077) == 0 )) || { echo "✗ El archivo de --env tiene permisos de más (debe ser modo 600): con --aplicar se niega" >&2; exit 2; }
fi
valor_env() { grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true; }
N8N_BASE_URL="$(valor_env N8N_BASE_URL)"; N8N_API_KEY="$(valor_env N8N_API_KEY)"
[[ "$N8N_BASE_URL" =~ ^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{2,5})?$ ]] \
  || { echo "✗ N8N_BASE_URL (en --env) tiene que ser https://<host> sin ruta, sin barra final ni usuario" >&2; exit 2; }
N8N_API_KEY="$N8N_API_KEY" python3 -I -c 'import os, re, sys; sys.exit(0 if re.fullmatch(r"[A-Za-z0-9._-]+", os.environ.get("N8N_API_KEY", "")) else 1)' || { echo "✗ Falta N8N_API_KEY en --env, o tiene caracteres no esperados" >&2; exit 2; }
API="${N8N_BASE_URL}/api/v1"

V=$'\e[32m'; A=$'\e[33m'; R=$'\e[31m'; F=$'\e[0m'
ok()    { echo "  ${V}✓${F} $*"; }
nota()  { echo "  ${A}·${F} $*"; }
falla() { echo "  ${R}✗${F} $*" >&2; }
hacer() { if (( APLICAR )); then echo "  → $*"; else echo "  (haría) $*"; fi; }

# --- Directorio de trabajo de modo 700 ---------------------------------------------
BASE_TMP="${TMPDIR:-/tmp}"
# Con escritura (--aplicar) el directorio de trabajo, el respaldo y la entrega viven SOLO en
# $XDG_RUNTIME_DIR (memoria, modo 700, del usuario): no hay plan B en /tmp.
if (( APLICAR )) && [[ -z "${XDG_RUNTIME_DIR:-}" || ! -d "$XDG_RUNTIME_DIR" || ! -O "$XDG_RUNTIME_DIR" || "$(stat -c '%a' "$XDG_RUNTIME_DIR" 2>/dev/null)" != "700" ]]; then
  echo "✗ --aplicar exige un \$XDG_RUNTIME_DIR válido (del usuario y de modo 700): ahí van el respaldo y la entrega, nunca a /tmp. No se escribió nada." >&2; exit 2
fi
if [[ -n "${XDG_RUNTIME_DIR:-}" && -d "$XDG_RUNTIME_DIR" && -O "$XDG_RUNTIME_DIR" && "$(stat -c '%a' "$XDG_RUNTIME_DIR" 2>/dev/null)" == "700" ]]; then
  BASE_TMP="$XDG_RUNTIME_DIR"
fi
umask 077
WORK="$(mktemp -d "$BASE_TMP/cargar-timbre-n8n.XXXXXX")"
chmod 700 "$WORK"
ERR="$WORK/err"; : >"$ERR"; CONSERVAR=0
# shellcheck disable=SC2329  # se invoca por el trap EXIT
limpiar() {
  if (( CONSERVAR )); then find "$WORK" -mindepth 1 ! -name 'respaldo-vivo.json' -delete 2>/dev/null || true
  else rm -rf "$WORK"; fi
}
trap limpiar EXIT

# --- La parte en python: todo lo que toca valores vive acá, y no los imprime ----------
cat >"$WORK/lib.py" <<'PY'
import hashlib, json, os, re, stat, sys, unicodedata

NOMBRE_BASE = "NovuChat — Salida de persona"
RE_TOKEN = re.compile(r"REEMPLAZAR_[A-Z][A-Z0-9_]*")
RE_CAP = re.compile(r"^[A-Za-z0-9_-]{16,100}$")
RE_PHONE = re.compile(r"^[0-9]{8,20}$")
RE_RELE = re.compile(r"^https?://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{2,5})?(/[A-Za-z0-9._~/-]*)?$")


def normalizar(s):
    """La MISMA normalización para toda comparación contra la lista negra: NFKC y casefold, sin caracteres de
    formato Unicode (categoría Cf: ancho cero, U+2060, guion blando…) y solo [a-z0-9]. Así los espacios (NBSP incluido),
    los guiones (U+2011, U+2013), los puntos y el punto medio no esconden un nombre ajeno. Una letra de otro alfabeto
    que no se vuelve ASCII con NFKC (omicron griega, e cirílica) no coincide: es un límite conocido, no se transliteran."""
    t = unicodedata.normalize("NFKC", s).casefold()
    t = "".join(c for c in t if unicodedata.category(c) != "Cf")
    return re.sub(r"[^a-z0-9]", "", t)


def salir(cod, msg=""):
    if msg:
        print(msg)
    sys.exit(cod)


def escribir_600(ruta, texto):
    fd = os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(texto)


def cargar(ruta):
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def nombres_de_ensayo(alias):
    return {
        "timbre": "Salida de persona (timbre %s)" % alias,
        "ingesta": "NovuChat ingesta (%s)" % alias,
        "rele": "AAB1 envío · %s" % alias,
        "graph": "WhatsApp %s (envío)" % alias,
        "releInerte": "Relé inerte (%s)" % alias,
        "flujo": "%s (%s)" % (NOMBRE_BASE, alias),
    }


def solo_rele():
    """--solo-rele (la fija el shell; una heredada del entorno se borra al empezar)."""
    return os.environ.get("TIMBRE_SOLO_RELE") == "1"


def nombres(alias):
    """Los de ensayo, salvo que el shell (ya validado) haya dado los nombres REALES de las credenciales existentes.
    Con --solo-rele no hay rol de envío: n["graph"] es None."""
    n = nombres_de_ensayo(alias)
    dados = {k: os.environ.get(v, "") for k, v in (("ingesta", "TIMBRE_CRED_INGESTA"), ("graph", "TIMBRE_CRED_ENVIO"), ("rele", "TIMBRE_CRED_RELE"))}
    if solo_rele():
        # Sin ninguno: los primeros pasos de --credenciales-del-vivo, antes de tomar el mapa (solo miran flujo y timbre).
        if any(dados.values()):
            if not (dados["ingesta"] and dados["rele"]) or dados["graph"]:
                salir(4, "los nombres de credenciales existentes llegaron incompletos")
            n.update(ingesta=dados["ingesta"], rele=dados["rele"])
        n["graph"] = None
        return n
    if any(dados.values()):
        if not all(dados.values()):
            salir(4, "los nombres de credenciales existentes llegaron incompletos")
        n.update(dados)
    return n


def cmd_lista(archivo):
    """La lista de n8n llegó entera: data es una lista y no hay nextCursor."""
    try:
        d = cargar(archivo)
    except Exception:
        salir(3, "la respuesta de n8n no es JSON")
    if not isinstance(d, dict) or not isinstance(d.get("data"), list):
        salir(3, "n8n no entregó una lista")
    if d.get("nextCursor"):
        salir(3, "la lista de n8n llegó partida (más de 250): no se decide con una lista parcial")


def cmd_id(archivo):
    try:
        d = cargar(archivo)
        i = str(d.get("id", ""))
    except Exception:
        i = ""
    if not re.match(r"^[A-Za-z0-9_-]{1,64}$", i):
        salir(3, "la respuesta de n8n no trajo un id válido")
    print(i)


def cmd_campo(archivo, campo):
    d = cargar(archivo)
    v = d.get(campo, "")
    print("true" if v is True else "false" if v is False else v)


def cmd_entrega(archivo, alias, base, cuerpo_out, path_out):
    try:
        fd = os.open(archivo, os.O_RDONLY | os.O_NOFOLLOW)
    except OSError:
        salir(4, "no hay archivo de entrega para este alias (o es un enlace, o no se puede abrir)")
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or (st.st_mode & 0o077):
            salir(4, "el archivo de entrega no es un archivo propio de modo 600")
        with os.fdopen(fd, "r", encoding="utf-8") as f:
            d = json.load(f)
    except SystemExit:
        raise
    except Exception:
        salir(4, "el archivo de entrega no es JSON legible")
    if not isinstance(d, dict) or d.get("alias") != alias:
        salir(4, "la entrega no es de este alias")
    path, clave, ruta = d.get("path"), d.get("clave"), d.get("ruta")
    if not (isinstance(path, str) and RE_CAP.match(path) and isinstance(clave, str) and RE_CAP.match(clave)):
        salir(4, "la entrega no trae un path y una clave con la forma esperada")
    if ruta != base + "/webhook/" + path:
        salir(4, "la ruta de la entrega no corresponde a N8N_BASE_URL de --env (¿otra instancia?)")
    escribir_600(cuerpo_out, json.dumps({
        "name": nombres(alias)["timbre"], "type": "httpHeaderAuth",
        "data": {"name": "Authorization", "value": "Bearer " + clave}}))
    escribir_600(path_out, path)


RELE_INERTE = "http://relay-inerte.invalid"
# Nombres de credencial del otro sistema (WhatsApp-Modular), ya normalizados con normalizar(): solo [a-z0-9].
RE_AJENO = re.compile(os.environ["TIMBRE_RE_AJENO"])  # la fija el shell: una sola lista


def cmd_ajeno(nombre):
    """Falla cerrado: 0 = limpio, 3 = nombre del otro sistema; cualquier otro código (un fallo de Python) lo trata el shell como error."""
    sys.exit(3 if RE_AJENO.search(normalizar(nombre)) else 0)


def cmd_tabla(local, alias, sinsufijo, salida, inerte="0"):
    suf = "" if sinsufijo == "1" else "_" + alias.upper()
    kp, kr = "REEMPLAZAR_PHONE_NUMBER_ID" + suf, "REEMPLAZAR_URL_INTERNA_DEL_RELE" + suf
    try:
        lineas = open(local, encoding="utf-8").read().splitlines()
    except Exception:
        salir(4, "no puedo leer la tabla de marcadores (CONFIGURACION.local.md o CONFIG_LOCAL_MD)")
    fila = re.compile(r"^\|\s*`(REEMPLAZAR_[^`]*)`\s*\|([^|]*)\|")
    tabla = {}
    for l in lineas:
        m = fila.match(l)
        if m and "pendiente" not in l.lower() and m.group(2).strip().strip("`").strip():
            tabla[m.group(1)] = m.group(2).strip().strip("`").strip()
    requeridas = (kp,) if inerte == "1" else (kp, kr)
    faltan = [k for k in requeridas if k not in tabla]
    if faltan:
        salir(4, "faltan en la tabla (o están pendientes): " + ", ".join(faltan))
    # Con --rele-inerte la fila real del relé se IGNORA aunque exista: su URL no viaja al flujo.
    phone, rele = tabla[kp], (RELE_INERTE if inerte == "1" else tabla[kr].rstrip("/"))
    if not RE_PHONE.match(phone):
        salir(4, "el valor de %s no tiene la forma de un phone number id" % kp)
    if not RE_RELE.match(rele):
        salir(4, "el valor de %s no es una URL http(s) de host y ruta simples" % kr)
    escribir_600(salida, json.dumps({"phone": phone, "rele": rele}))


def recorrer(x, f, clave=None):
    if isinstance(x, str):
        return f(x, clave)
    if isinstance(x, list):
        return [recorrer(i, f, clave) for i in x]
    if isinstance(x, dict):
        return {k: recorrer(v, f, k) for k, v in x.items()}
    return x


TIPOS_ENVIO = ("whatsAppApi", "httpHeaderAuth")  # los dos tipos que puede tener la credencial del rol envío


def tipo_envio(indice, n):
    """Tipo de la credencial del rol envío: el de la ÚNICA que lleva ese nombre entre TIPOS_ENVIO.
    Sin ninguna (o con una de otro tipo) devuelve whatsAppApi: el plan falla después con «0 credenciales».
    Con el mismo nombre en los dos tipos aborta: no se elige."""
    hay = [t for t in TIPOS_ENVIO if indice.get((t, n["graph"]))]
    if len(hay) > 1:
        salir(4, "hay credenciales de envío con el mismo nombre en más de un tipo: no se elige una")
    return hay[0] if hay else "whatsAppApi"


def ajustar_envio(nodo, tipo):
    """El nodo «Enviar por Graph» de la plantilla viene en whatsAppApi (forma vigente). Con una credencial
    httpHeaderAuth (Authorization: Bearer) pasa a autenticación genérica; el resto del nodo no cambia."""
    ps = nodo.setdefault("parameters", {})
    refs = nodo.get("credentials") or {}
    ref = next(iter(refs.values()), {})
    if tipo == "httpHeaderAuth":
        ps["authentication"] = "genericCredentialType"
        ps["genericAuthType"] = "httpHeaderAuth"
        ps.pop("nodeCredentialType", None)
    else:
        ps["authentication"] = "predefinedCredentialType"
        ps["nodeCredentialType"] = "whatsAppApi"
        ps.pop("genericAuthType", None)
    nodo["credentials"] = {tipo: ref}


URL_GRAPH = "=https://graph.facebook.com/"
URL_RELE = "={{ $('Config base').first().json.releBaseUrl }}"
# Nodos que hablan con Graph (mensaje de texto, subida del adjunto y envío del adjunto): mismo rol, misma credencial.
NODOS_GRAPH = ("Enviar por Graph", "Subir a Meta", "Enviar adjunto por Graph")
# La URL EXACTA de cada uno (revisión de `seguridad` de B3): con el prefijo solo, el token de negocio podía ir a otro
# extremo de Graph (`/settings`, `/phone_numbers`). Solo `/messages` y `/media` del número de `Config base`.
_BASE_GRAPH = "=https://graph.facebook.com/{{ $('Config base').first().json.waGraphVersion }}/{{ $('Config base').first().json.phoneNumberId }}"
URL_EXACTA_GRAPH = {"Enviar por Graph": _BASE_GRAPH + "/messages", "Subir a Meta": _BASE_GRAPH + "/media", "Enviar adjunto por Graph": _BASE_GRAPH + "/messages"}


# --- --solo-rele: la línea que solo envía por el relé -------------------------------------------
# La variante quita SOLO los nodos de Graph: la cadena del adjunto se queda y sale por el relé.
NODOS_SIN_GRAPH = NODOS_GRAPH
# Nodos que hablan con el relé (texto, subida del adjunto y envío del adjunto): mismo rol, misma credencial.
NODOS_RELE = ("Enviar por el relé", "Subir al relé", "Enviar adjunto por el relé")
CANAL_NO_DISPONIBLE = "Canal no disponible"
SUBIDA_NO_DISPONIBLE = "Subida no disponible"
# La URL EXACTA de cada nodo del relé, en todos los modos: solo `/mensajes/` y `/medios/` del número de `Config base`.
_DEL_NUMERO = "{{ $('Config base').first().json.phoneNumberId }}"
URL_EXACTA_RELE = {"Enviar por el relé": URL_RELE + "/v1/envio/mensajes/" + _DEL_NUMERO,
                   "Subir al relé": URL_RELE + "/v1/envio/medios/" + _DEL_NUMERO,
                   "Enviar adjunto por el relé": URL_RELE + "/v1/envio/mensajes/" + _DEL_NUMERO}
RE_RELE_INTERNO = re.compile(r"http://[A-Za-z0-9._-]+(:[0-9]{2,5})?")  # la regla de planificar-lote.js; con fullmatch


def a_juntar(indice):
    return {"node": "Juntar salidas", "type": "main", "index": indice}


def nodo_no_disponible(ident, nombre, asignacion, posicion):
    """Un Set que deja el ítem como «sin envío» con NV-CANAL (rechazado reintentable en «Resultado del envío»)."""
    return {"parameters": {"assignments": {"assignments": [{"id": asignacion, "name": "adjuntoSinEnvio", "type": "string", "value": "NV-CANAL"}]}, "options": {}},
            "id": ident, "name": nombre, "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": posicion}


def variante_solo_rele(flujo):
    """Arma EN MEMORIA la variante sin Graph a partir del mismo JSON; la cadena del adjunto se queda y sale por el relé.
    FALLA CERRADO (4) si la plantilla no es la que se conoce: falta un nodo, las salidas o reglas de los tres Switch no
    son las actuales, «Reclamar» no pide los adjuntos como se espera o queda una conexión a un nodo quitado."""
    def abortar(que):
        salir(4, "    --solo-rele: la plantilla no es la esperada (%s): no se arma la variante" % que)
    nodos = flujo.get("nodes") or []
    presentes = [x.get("name") for x in nodos]
    exigidos = NODOS_SIN_GRAPH + NODOS_RELE + ("Config base", "Reclamar", "Por canal", "Leer adjunto", "Preparar subida",
                                               "¿Se sube?", "Preparar envío del adjunto", "¿Se envía el adjunto?", "Juntar salidas")
    faltan = [e for e in exigidos if presentes.count(e) != 1]
    if faltan:
        abortar("falta o está repetido: " + ", ".join(faltan))
    for nombre in (CANAL_NO_DISPONIBLE, SUBIDA_NO_DISPONIBLE):
        if nombre in presentes:
            abortar("ya trae un nodo «%s»" % nombre)
    por_nombre = {x.get("name"): x for x in nodos}
    conexiones = flujo.get("connections") or {}
    esperados = (  # Switch, destinos (nodo, entrada) por salida, y el valor de `ruta` de cada regla
        ("Por canal", [[("Enviar por el relé", 0)], [("Enviar por Graph", 0)], [("Leer adjunto", 0)], [("Juntar salidas", 2)]], ["rele", "graph", "adjunto"]),
        ("¿Se sube?", [[("Subir a Meta", 0)], [("Subir al relé", 0)], [("Juntar salidas", 4)]], ["subir", "subir-rele"]),
        ("¿Se envía el adjunto?", [[("Enviar adjunto por Graph", 0)], [("Enviar adjunto por el relé", 0)], [("Juntar salidas", 5)]], ["enviar", "enviar-rele"]))
    for nombre, destinos, rutas in esperados:
        salidas = (conexiones.get(nombre) or {}).get("main") or []
        if [[(c.get("node"), c.get("index")) for c in (s or [])] for s in salidas] != destinos:
            abortar("las salidas de «%s» no son las actuales" % nombre)
        reglas = ((por_nombre[nombre].get("parameters") or {}).get("rules") or {}).get("values") or []
        if [((r.get("conditions") or {}).get("conditions") or [{}])[0].get("rightValue") for r in reglas] != rutas:
            abortar("las reglas de «%s» no son %s" % (nombre, " y ".join(rutas)))
    cabeceras = ((por_nombre["Reclamar"].get("parameters") or {}).get("headerParameters") or {}).get("parameters") or []
    for cabecera in ("X-NovuChat-Adjuntos", "X-NovuChat-Adjuntos-Rele"):
        if [c.get("value") for c in cabeceras if str(c.get("name", "")).lower() == cabecera.lower()] != ["1"]:
            abortar("«Reclamar» no trae una sola cabecera %s en 1" % cabecera)
    if (por_nombre["Juntar salidas"].get("parameters") or {}).get("numberInputs") != 7:
        abortar("«Juntar salidas» no tiene 7 entradas")
    flujo["nodes"] = [x for x in nodos if x.get("name") not in NODOS_SIN_GRAPH] + [
        nodo_no_disponible("sp-canal-no-disponible", CANAL_NO_DISPONIBLE, "cnd1", [1140, 400]),
        nodo_no_disponible("sp-subida-no-disponible", SUBIDA_NO_DISPONIBLE, "snd1", [1800, 640])]
    for nombre in NODOS_SIN_GRAPH:
        conexiones.pop(nombre, None)

    def a(nombre):
        return [{"node": nombre, "type": "main", "index": 0}]
    # Una entrada de «Juntar salidas» por fuente, como en el flujo completo: los Set ocupan las de los nodos de Graph.
    conexiones["Por canal"] = {"main": [a("Enviar por el relé"), a(CANAL_NO_DISPONIBLE), a("Leer adjunto"), [a_juntar(2)]]}
    conexiones[CANAL_NO_DISPONIBLE] = {"main": [[a_juntar(1)]]}
    conexiones["¿Se sube?"] = {"main": [a(SUBIDA_NO_DISPONIBLE), a("Subir al relé"), [a_juntar(4)]]}
    conexiones[SUBIDA_NO_DISPONIBLE] = {"main": [[a_juntar(3)]]}
    conexiones["¿Se envía el adjunto?"] = {"main": [[], a("Enviar adjunto por el relé"), [a_juntar(5)]]}  # «enviar» no lo produce nada aquí
    for origen, tipos in conexiones.items():
        for grupos in (tipos or {}).values():
            for grupo in grupos or []:
                if any(c.get("node") in NODOS_SIN_GRAPH for c in grupo or []):
                    abortar("«%s» sigue conectado a un nodo quitado" % origen)
    flujo["connections"] = conexiones
    return flujo


def es_variante_solo_rele(flujo):
    """True = el flujo es una variante --solo-rele (trae «Canal no disponible» o no trae «Enviar por Graph»)."""
    nombres_nodo = {x.get("name") for x in flujo.get("nodes") or []}
    return CANAL_NO_DISPONIBLE in nombres_nodo or "Enviar por Graph" not in nombres_nodo


def cmd_vivo_solo_rele(vivo_f):
    print("si" if es_variante_solo_rele(cargar(vivo_f)) else "no")


def cmd_lista_solo_rele(wfs_f, alias):
    """Lo mismo al CARGAR, sobre la lista ya descargada: el flujo del alias (si existe) es una variante solo relé."""
    n = nombres(alias)
    print("si" if any(es_variante_solo_rele(w) for w in cargar(wfs_f)["data"] if w.get("name") == n["flujo"]) else "no")


def cmd_rele_vivo_inerte(vivo_f):
    """si = el relé del flujo vivo es EXACTAMENTE el inerte. No imprime ninguna URL."""
    print("si" if _rele_de(cargar(vivo_f)) == RELE_INERTE else "no")


def sin_tildes(s):
    t = unicodedata.normalize("NFKD", str(s)).casefold()
    return "".join(c for c in t if not unicodedata.combining(c) and unicodedata.category(c) != "Cf")


def revisar_cruce_rele_envio(wfs, indice, n, propio):
    """Con httpHeaderAuth el relé y el envío no se distinguen por tipo: un Bearer de Graph no puede viajar al relé
    ni al revés. El relé no puede llamarse «Graph»/«Bearer» ni estar citado por un nodo «Enviar por Graph»;
    el envío no puede estar citado por ningún nodo del relé (en ningún flujo, salvo el propio del alias)."""
    errores = []
    nom = sin_tildes(n["rele"])
    if "graph" in nom or "bearer" in nom:
        errores.append("la credencial del rol relé tiene nombre de Graph o de Bearer: no se usa como relé")
    cruces = (
        ("rele", ("httpHeaderAuth",), NODOS_GRAPH, "la credencial del rol relé la cita un nodo de Graph («Enviar por Graph», «Subir a Meta» o «Enviar adjunto por Graph»)"),
        ("graph", TIPOS_ENVIO, NODOS_RELE, "la credencial del rol envío la cita un nodo del relé («Enviar por el relé», «Subir al relé» o «Enviar adjunto por el relé»)"))
    for rol, tipos, nodo_ajeno, msg in (cruces[:1] if solo_rele() else cruces):  # con --solo-rele no hay rol de envío
        ids = {c.get("id") for t in tipos for c in indice.get((t, n[rol]), [])}
        for w in wfs:
            if w.get("name") == propio:
                continue
            for nodo in w.get("nodes") or []:
                if nodo.get("name") not in nodo_ajeno:
                    continue
                for ctipo, ref in (nodo.get("credentials") or {}).items():
                    if isinstance(ref, dict) and ((ref.get("id") and ref.get("id") in ids) or (ctipo in tipos and ref.get("name") == n[rol])):
                        errores.append(msg)
    return sorted(set(errores))


NODOS_DEL_ADJUNTO_POR_RELE = ("Subir al relé", "Enviar adjunto por el relé")


def revisar_roles(nodos, alias, activando=False):
    """El nodo que manda a Meta o al relé nunca lleva la credencial de ingesta.
    `activando` (solo --activar): un flujo COMPLETO de la versión anterior, sin ninguno de los dos nodos del adjunto por
    relé y cuyo «Reclamar» no pide esos adjuntos, sigue siendo activable. Nunca con --solo-rele."""
    n = nombres(alias)
    errores = []
    esperado = {  # nodo -> (tipo de credencial, nombre exacto)
        "Timbre": ("httpHeaderAuth", n["timbre"]),
        "Reclamar": ("httpHeaderAuth", n["ingesta"]),
        "Confirmar": ("httpHeaderAuth", n["ingesta"]),
        "Enviar por el relé": ("httpHeaderAuth", n["rele"]),
        "Subir al relé": ("httpHeaderAuth", n["rele"]),
        "Enviar adjunto por el relé": ("httpHeaderAuth", n["rele"]),
        "Leer adjunto": ("httpHeaderAuth", n["ingesta"]),
        "Enviar por Graph": (None, n["graph"]),  # whatsAppApi o httpHeaderAuth (TIPOS_ENVIO)
        "Subir a Meta": (None, n["graph"]),
        "Enviar adjunto por Graph": (None, n["graph"]),
    }
    por_nombre = {x.get("name"): x for x in nodos}
    if solo_rele():
        esperado = {k: esperado[k] for k in ("Timbre", "Reclamar", "Confirmar", "Leer adjunto") + NODOS_RELE}
        if n["ingesta"] == n["rele"]:
            errores.append("ingesta y relé tienen que ser credenciales distintas")
        for nodo in nodos:
            if nodo.get("name") in NODOS_SIN_GRAPH:
                errores.append("%s no puede estar en una línea que solo envía por el relé" % nodo.get("name"))
            if "graph.facebook.com" in json.dumps(nodo.get("parameters") or {}).lower():
                errores.append("%s va a graph.facebook.com: una línea solo relé no llama a Graph" % nodo.get("name"))
            if "whatsAppApi" in (nodo.get("credentials") or {}):
                errores.append("%s lleva una credencial whatsAppApi: una línea solo relé no la usa" % nodo.get("name"))
        rele = _rele_de({"nodes": nodos})
        if rele is None or "relay-inerte.invalid" in rele.lower():
            errores.append("releBaseUrl falta o es el inerte: una línea solo relé necesita el relé real")
    elif len({n["ingesta"], n["rele"], n["graph"]}) != 3:
        errores.append("ingesta, relé y envío tienen que ser tres credenciales distintas")
    pide_adjuntos_por_rele = any("x-novuchat-adjuntos-rele" in json.dumps(x.get("parameters") or {}).lower()
                                 for x in nodos if x.get("name") == "Reclamar")
    if activando and not solo_rele() and not pide_adjuntos_por_rele and not any(k in por_nombre for k in NODOS_DEL_ADJUNTO_POR_RELE):
        for k in NODOS_DEL_ADJUNTO_POR_RELE:
            del esperado[k]
    for nom, (tipo, cred) in esperado.items():
        x = por_nombre.get(nom)
        if x is None:
            errores.append("falta el nodo %s" % nom)
            continue
        c = x.get("credentials") or {}
        if tipo is None:
            tipo = next(iter(c), "")
            ps = x.get("parameters") or {}
            coherente = (tipo == "whatsAppApi" and ps.get("authentication") == "predefinedCredentialType" and ps.get("nodeCredentialType") == "whatsAppApi") \
                or (tipo == "httpHeaderAuth" and ps.get("authentication") == "genericCredentialType" and ps.get("genericAuthType") == "httpHeaderAuth")
            if tipo not in TIPOS_ENVIO or not coherente:
                errores.append("%s debe llevar una credencial whatsAppApi o httpHeaderAuth con su autenticación coherente" % nom)
                continue
        if set(c) != {tipo} or (c[tipo] or {}).get("name") != cred:
            errores.append("%s debe llevar exactamente la credencial %s «%s»" % (nom, tipo, cred))
    for nom in NODOS_GRAPH:
        x = por_nombre.get(nom)
        if x is not None and str((x.get("parameters") or {}).get("url", "")) != URL_EXACTA_GRAPH[nom]:
            errores.append("%s tiene una URL que no es la de la plantilla: el Bearer podría ir a otro host o a otro extremo de Graph" % nom)
    for nom in NODOS_RELE:
        x = por_nombre.get(nom)
        if x is not None and str((x.get("parameters") or {}).get("url", "")) != URL_EXACTA_RELE[nom]:
            errores.append("%s tiene una URL que no es EXACTAMENTE la de la plantilla: el Bearer podría ir a otro host o a otra ruta" % nom)
    t = por_nombre.get("Timbre")
    if t is not None and (t.get("parameters") or {}).get("authentication") != "headerAuth":
        errores.append("el nodo Timbre no exige authentication=headerAuth: quedaría abierto")
    ids_ingesta = set()
    for nodo in nodos:
        for tp, ref in (nodo.get("credentials") or {}).items():
            if (ref or {}).get("name") == n["ingesta"]:
                ids_ingesta.add(ref.get("id"))
    for nodo in nodos:
        tipo = nodo.get("type", "").lower()
        if "whatsapptrigger" in tipo:
            errores.append("el flujo trae un WhatsApp Trigger (%s): no se carga" % nodo.get("name"))
        p = json.dumps(nodo.get("parameters") or {})
        if "httprequest" in tipo and re.search(r"subscriptions|subscribed_apps|/register|message_templates", p, re.I):
            errores.append("%s llama a subscriptions/subscribed_apps/register/message_templates: eso es de otra sesión" % nodo.get("name"))
        manda = nodo.get("name") in NODOS_RELE + NODOS_GRAPH or "graph.facebook.com" in p or "releBaseUrl" in p
        for tp, ref in (nodo.get("credentials") or {}).items():
            nom = (ref or {}).get("name", "")
            if RE_AJENO.search(normalizar(nom)):
                errores.append("%s usa una credencial de AAB1-WA-Prod o de otro sistema: prohibido" % nodo.get("name"))
            if manda and (nom == n["ingesta"] or (ref or {}).get("id") in ids_ingesta):
                errores.append("%s manda a Meta o al relé y llevaría la credencial de ingesta" % nodo.get("name"))
    return errores


RE_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def id_valido(x):
    return isinstance(x, str) and RE_ID.match(x) is not None


def webhook_id(alias):
    import uuid
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "novuchat-salida-persona/" + alias))


def buscar(wfs, creds, alias):
    n = nombres(alias)
    w = [x for x in wfs if x.get("name") == n["flujo"]]
    c = [x for x in creds if x.get("name") == n["timbre"] and x.get("type") == "httpHeaderAuth"]
    return w, c


def cmd_buscar(wfs_f, creds_f, alias, plan_out):
    wfs, creds = cargar(wfs_f)["data"], cargar(creds_f)["data"]
    w, c = buscar(wfs, creds, alias)
    if len(w) > 1:
        salir(4, "hay %d flujos llamados «%s»: no se elige uno" % (len(w), nombres(alias)["flujo"]))
    if len(c) > 1:
        salir(4, "hay %d credenciales «%s»: no se elige una" % (len(c), nombres(alias)["timbre"]))
    for x in w + c:
        if not id_valido(x.get("id")):
            salir(4, "n8n devolvió un id con forma inesperada: no se sigue")
    escribir_600(plan_out, json.dumps({
        "wfId": w[0]["id"] if w else "", "wfActivo": bool(w[0].get("active")) if w else False,
        "timbreId": c[0]["id"] if c else ""}))
    print("flujo del alias: %s · credencial del timbre: %s · estado activo: %s" % (
        "existe" if w else "no existe", "existe" if c else "no existe", "sí" if (w and w[0].get("active")) else "no"))


def cmd_respaldar(wfs_f, creds_f, alias, salida):
    wfs, creds = cargar(wfs_f)["data"], cargar(creds_f)["data"]
    n = nombres(alias)
    propios = [x for x in wfs if str(x.get("name", "")).startswith(NOMBRE_BASE)]
    vivo = [x for x in wfs if x.get("name") == n["flujo"]]
    cred = [{"id": x.get("id"), "name": x.get("name"), "type": x.get("type")}
            for x in creds if x.get("name") in (n["timbre"], n["ingesta"], n["rele"], n["graph"])]
    completo = None
    if vivo:
        completo = json.loads(json.dumps(vivo[0]))
        for k in ("pinData", "staticData"):  # pueden traer cabeceras con el Bearer de una prueba del editor
            completo.pop(k, None)
        for nodo in completo.get("nodes", []):
            ps = nodo.get("parameters") or {}
            if "path" in ps:  # la ruta del timbre es una URL de capacidad: no se respalda
                antes = str(ps["path"])
                ps["path"] = "<capacidad>"
                ps["path_sha256"] = hashlib.sha256(antes.encode("utf-8")).hexdigest()
    escribir_600(salida, json.dumps({
        "alias": alias,
        "nota": "sin la ruta ni la clave del timbre; lleva ids, nombres, phoneNumberId y URL interna del rele",
        "workflows_salida_de_persona": [{"id": x.get("id"), "name": x.get("name"), "active": x.get("active")} for x in propios],
        "workflow_del_alias_completo": completo,
        "credenciales_del_alias_sin_ninguna_clave": cred}, ensure_ascii=False))
    print("respaldo: %d flujo(s) de salida de persona, %s del alias, %d credencial(es) del alias (sin la ruta ni la clave del timbre)" % (
        len(propios), "con el flujo completo" if vivo else "sin flujo", len(cred)))


def credenciales_existentes():
    return any(os.environ.get(v) for v in ("TIMBRE_CRED_INGESTA", "TIMBRE_CRED_ENVIO", "TIMBRE_CRED_RELE"))


RE_URL_NUMERO = re.compile(r"graph\.facebook\.com/v[0-9]+\.[0-9]+/([0-9]{8,20})/")
RE_DIGITOS = re.compile(r"[0-9]{8,20}")


def _es_campo_de_telefono(nombre):
    if not isinstance(nombre, str):
        return False
    m = nombre.strip().lower()  # sin distinguir mayúsculas; solo los nombres ya aceptados
    return m.startswith("phonenumberid") or m == "phone_number_id"


def _digitos(valor):
    """El valor literal de un número (quitando espacios y un `=` inicial de n8n), o None si no son solo dígitos.
    Un Set de tipo number entrega un entero (o un decimal entero): se toma su texto."""
    if isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        v = str(valor)
    elif isinstance(valor, float):
        if not valor.is_integer():
            return None
        v = str(int(valor))
    elif isinstance(valor, str):
        v = valor.strip()
        v = v[1:].strip() if v.startswith("=") else v
    else:
        return None
    return v if RE_DIGITOS.fullmatch(v) else None


def numeros_de_telefono(nodos):
    """Los phoneNumberId literales que cita un flujo. La forma real vive en un nodo Set (assignments.assignments[*]
    o, en versiones viejas, values.string[*]) con `name` phoneNumberId* / phone_number_id y `value` de dígitos; los
    nodos de envío lo toman por expresión. Se reconocen además una clave phoneNumberId literal y las URL de Graph."""
    hallados = set()

    def ver(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if _es_campo_de_telefono(k) and _digitos(v):
                    hallados.add(_digitos(v))
                ver(v)
        elif isinstance(x, list):
            for i in x:
                ver(i)
        elif isinstance(x, str):
            hallados.update(RE_URL_NUMERO.findall(x))

    def asignaciones(ps):
        lista = []
        a = ps.get("assignments")
        if isinstance(a, dict) and isinstance(a.get("assignments"), list):
            lista += a["assignments"]
        v = ps.get("values")
        if isinstance(v, dict) and isinstance(v.get("string"), list):
            lista += v["string"]
        return lista

    for nodo in nodos:
        ps = nodo.get("parameters") or {}
        ver(ps)
        if str(nodo.get("type", "")).lower().endswith(".set"):
            for it in asignaciones(ps):
                if isinstance(it, dict) and _es_campo_de_telefono(it.get("name")) and _digitos(it.get("value")):
                    hallados.add(_digitos(it.get("value")))
    return hallados


class Indeterminado(Exception):
    """Un flujo cita la credencial y no se le puede leer ningún número: no se sabe de quién es."""


MSG_INDETERMINADO = "una credencial la cita un flujo cuyo número no se puede leer"


# --solo-rele: solo un nodo HTTP activo que envía al relé ata su credencial, y su base es la que se compara.
RUTA_RELE = "/v1/envio/"
RE_BASE_RELE = re.compile(r"(https?://[A-Za-z0-9._-]+(?::[0-9]{1,5})?)" + RUTA_RELE)


def _url(nodo):
    u = (nodo.get("parameters") or {}).get("url")
    return u if isinstance(u, str) else ""


def _usa_el_rele(nodo):
    return str(nodo.get("type", "")).lower().endswith(".httprequest") and not nodo.get("disabled") and RUTA_RELE in _url(nodo)


def _cita_credencial(nodo, ids, tipo, nom, por_nombre):
    return any(isinstance(ref, dict) and ((ref.get("id") and ref.get("id") in ids)
                                           or (por_nombre and ctipo == tipo and ref.get("name") == nom))
               for ctipo, ref in (nodo.get("credentials") or {}).items())


def _base_normal(u):
    u = u.lower()
    for esquema, puerto in (("http://", ":80"), ("https://", ":443")):
        if u.startswith(esquema) and u.endswith(puerto):
            return u[:-len(puerto)]
    return u


def exigir_misma_base(wfs, phone, propia):
    """--solo-rele: la base del relé de la tabla es LA MISMA que usa el asistente activo de ese número en sus nodos
    /v1/envio/. Falla cerrado (4) si difiere o no se puede leer alguna; nunca imprime una URL."""
    bases, ilegible = set(), False
    for w in wfs:
        nodos = w.get("nodes") or []
        if str(w.get("name", "")).startswith(NOMBRE_BASE) or not w.get("active") or numeros_de_telefono(nodos) != {phone}:
            continue
        for nodo in nodos:
            if _usa_el_rele(nodo):
                halladas = RE_BASE_RELE.findall(_url(nodo))
                ilegible = ilegible or len(halladas) != _url(nodo).count(RUTA_RELE)
                bases.update(_base_normal(x) for x in halladas)
    if ilegible or not bases:
        salir(4, "    --solo-rele: no se puede determinar la base del relé que usa el asistente activo de este número: no se escribe nada")
    if bases != {_base_normal(propia)}:
        salir(4, "    --solo-rele: el relé de la tabla NO es la misma base (esquema, host y puerto) que usa el asistente activo de este número (no se imprime ninguna): no se escribe nada")


def vincular_al_alias(wfs, indice, n, phone, propio_vivo=False):
    """Ata las credenciales de ingesta y de envío al número del alias, sin otra llamada a n8n.
    Cada una tiene que estar citada (por id, o por nombre Y tipo) por al menos un flujo ACTIVO, distinto del propio
    del alias, cuyo número (el que dicen sus nodos Set) sea el de la tabla local; y ningún flujo (activo o no) que
    la cite puede tener un número distinto del alias, aunque también tenga el del alias. Un flujo (activo o no) que
    la cita y en el que no se encuentra NINGÚN número es INDETERMINADO (Indeterminado): no se adivina de quién es.
    `propio_vivo` (SOLO al recargar): el flujo vivo del propio alias cuenta como un citante MÁS si ya cita esa credencial, está
    activo y su único número es el del alias. Al recargar no se estrena ninguna credencial: se repite la que ese flujo ya usa
    (una credencial distinta de la viva no la cita ningún flujo, así que la atadura sigue exigiendo otro flujo que la corrobore).
    Devuelve [(rol, vinculada)] sin nombres ni valores."""
    resultado = []
    # Con --solo-rele se atan la ingesta y el RELÉ (no hay envío). El relé lo ata el flujo activo del asistente:
    # el flujo propio nunca corrobora esa credencial, ni al recargar.
    if solo_rele():
        roles = (("ingesta", "httpHeaderAuth", "ingesta"), ("rele", "httpHeaderAuth", "relé"))
    else:
        roles = (("ingesta", "httpHeaderAuth", "ingesta"), ("graph", tipo_envio(indice, n), "envío"))
    for rol, tipo, etiqueta in roles:
        nom = n[rol]
        ids = {c.get("id") for c in indice.get((tipo, nom), [])}
        propios, ajenos = 0, 0
        for w in wfs:
            if w.get("name") == n["flujo"] and (not propio_vivo or rol == "rele"):
                continue
            nodos = w.get("nodes") or []
            propio = w.get("name") == n["flujo"]
            # El flujo propio cita SOLO por id: el `name` guardado en un nodo queda viejo si la credencial se renombra, y no debe
            # servir para corroborar otra credencial que hoy lleva ese nombre (se estrenaría una credencial).
            cita = any(isinstance(ref, dict) and ((ref.get("id") and ref.get("id") in ids)
                                                   or (not propio and ctipo == tipo and ref.get("name") == nom))
                       for nodo in nodos for ctipo, ref in (nodo.get("credentials") or {}).items())
            if not cita:
                continue
            # El relé (solo --solo-rele): cualquier cita cuenta para descartar (ajeno, indeterminado), pero ata
            # únicamente la de un nodo HTTP activo del asistente que envía a /v1/envio/.
            ata = rol != "rele" or (not str(w.get("name", "")).startswith(NOMBRE_BASE) and any(
                _usa_el_rele(nodo) and _cita_credencial(nodo, ids, tipo, nom, True) for nodo in nodos))
            numeros = numeros_de_telefono(nodos)
            if not numeros:
                raise Indeterminado(MSG_INDETERMINADO)
            if numeros - {phone}:
                ajenos += 1
            elif phone in numeros and w.get("active") and ata:
                propios += 1
        resultado.append((etiqueta, propios >= 1 and ajenos == 0))
    return resultado


def exigir_atadura(wfs, indice, n, phone, propio_vivo=False):
    """vincular_al_alias que ABORTA (sin escribir) si algún rol da «no» o si un flujo es indeterminado."""
    if solo_rele():
        ids = {c.get("id") for c in indice.get(("httpHeaderAuth", n["rele"]), [])}
        if any("graph.facebook.com" in _url(nodo).lower() and _cita_credencial(nodo, ids, "httpHeaderAuth", n["rele"], True)
               for w in wfs if not (propio_vivo and w.get("name") == n["flujo"])  # al recargar, el propio se reemplaza entero
               for nodo in w.get("nodes") or []):
            salir(4, "    la credencial del rol relé la cita un nodo que va a graph.facebook.com: no se escribe nada")
    try:
        vinculos = vincular_al_alias(wfs, indice, n, phone, propio_vivo)
    except Indeterminado as e:
        salir(4, "    " + str(e) + ": no se escribe nada")
    if any(not ok for _, ok in vinculos):
        salir(4, "\n".join("    credencial de %s vinculada al alias: %s" % (r, "sí" if ok else "no") for r, ok in vinculos)
              + "\n    las credenciales del mapa no están atadas al número de este alias (sin nombres ni valores): no se escribe nada")
    return vinculos


def cmd_atar(wfs_f, creds_f, tabla_f, alias):
    """Al activar con el mapa de credenciales: la misma atadura que al cargar, sobre el estado vivo de AHORA."""
    n = nombres(alias)
    wfs, creds = cargar(wfs_f)["data"], cargar(creds_f)["data"]
    indice = {}
    for c in creds:
        indice.setdefault((c.get("type"), c.get("name")), []).append(c)
    for r, ok in exigir_atadura(wfs, indice, n, cargar(tabla_f)["phone"]):
        print("    credencial de %s vinculada al alias: %s" % (r, "sí" if ok else "no"))


MARCADOR_EW = "REEMPLAZAR_ID_ERROR_WORKFLOW"


def resolver_alerta(flujo, wfs_f):
    """settings.errorWorkflow: el id del flujo de alertas, resuelto POR NOMBRE con la misma pieza que usan publicar-flujo.sh
    y preparar-import.sh (scripts/lib/resolver-error-workflow.py), contra la lista de flujos que ya se descargó entera.
    Si el flujo de alertas no existe, está repetido o el marcador aparece fuera de settings, aborta sin escribir en n8n.
    El id resuelto no se imprime: solo vive en el cuerpo que se envía."""
    import subprocess, tempfile
    with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(wfs_f))) as t:
        entrada, salida = os.path.join(t, "entrada.json"), os.path.join(t, "salida.json")
        with open(entrada, "w", encoding="utf-8") as f:
            json.dump(flujo, f, ensure_ascii=False)
        h = subprocess.run([sys.executable or "python3", "-I", os.path.join("scripts", "lib", "resolver-error-workflow.py"), entrada, wfs_f, salida],
                           capture_output=True, text=True)
        if h.returncode != 0:
            salir(4, (h.stderr or h.stdout).strip())
        print(h.stdout.rstrip())  # «+ resuelto por nombre» o «= coincide»: nunca el id
        return cargar(salida)


def cmd_plan(flujo_f, wfs_f, creds_f, tabla_f, path_f, alias, timbre_id, cuerpo_out, plan_out, modo="cargar"):
    n = nombres(alias)
    flujo = cargar(flujo_f)
    # Se resuelve (marcador) o se comprueba (id concreto) y se aborta antes de escribir si no es el de la alerta; el marcador
    # fuera de settings también pasa por el helper, que lo rechaza. El segundo plan (tras escribir la credencial) reutiliza el id ya
    # resuelto, guardado en el directorio de trabajo (modo 600, se borra al salir), en vez de resolver otra vez.
    ajustes = flujo.get("settings") if isinstance(flujo.get("settings"), dict) else {}
    ew = ajustes.get("errorWorkflow")
    if MARCADOR_EW in json.dumps(flujo, ensure_ascii=False) or (isinstance(ew, str) and ew):
        cache = os.path.join(os.path.dirname(os.path.abspath(wfs_f)), "alerta-resuelta")
        if ew == MARCADOR_EW and os.path.exists(cache) and MARCADOR_EW not in json.dumps({k: v for k, v in flujo.items() if k != "settings"}):
            flujo["settings"]["errorWorkflow"] = open(cache, encoding="utf-8").read().strip()
        else:
            flujo = resolver_alerta(flujo, wfs_f)
            if ew == MARCADOR_EW:
                escribir_600(cache, flujo["settings"]["errorWorkflow"])
    t = cargar(tabla_f)
    if solo_rele():
        if not RE_RELE_INTERNO.fullmatch(t["rele"]):
            salir(4, "    --solo-rele: la URL del relé de la tabla tiene que ser http://<host>[:puerto], interna y sin ruta")
        flujo = variante_solo_rele(flujo)
    path = open(path_f, encoding="utf-8").read()
    reemplazos = {"REEMPLAZAR_ALIAS": alias, "REEMPLAZAR_RUTA_TIMBRE": path,
                  "REEMPLAZAR_PHONE_NUMBER_ID": t["phone"], "REEMPLAZAR_URL_INTERNA_DEL_RELE": t["rele"]}

    def sustituir(s, clave):
        if clave in ("notes", "content"):  # notas y stickyNote no llevan valores: la ruta es una URL de capacidad
            return RE_TOKEN.sub("<marcador>", s)
        return RE_TOKEN.sub(lambda m: reemplazos.get(m.group(0), m.group(0)), s)

    flujo = recorrer(flujo, sustituir)
    # Credenciales existentes con otro nombre: el JSON trae los de ensayo (ya con el alias repuesto) y cada
    # rol se reasigna al nombre REAL dado por el shell; el resto del plan sigue buscando por nombre y tipo.
    ensayo = nombres_de_ensayo(alias)
    for nodo in flujo["nodes"]:
        for tipo, ref in (nodo.get("credentials") or {}).items():
            for rol in ("ingesta", "rele", "graph"):
                if n[rol] is not None and (ref or {}).get("name") == ensayo[rol]:
                    ref["name"] = n[rol]
    sobran = sorted(set(RE_TOKEN.findall(json.dumps(flujo, ensure_ascii=False))))
    if sobran:
        salir(4, "quedan marcadores sin reponer: " + ", ".join(sobran))
    wfs, creds = cargar(wfs_f)["data"], cargar(creds_f)["data"]
    indice = {}
    for c in creds:
        indice.setdefault((c.get("type"), c.get("name")), []).append(c)
    # El rol envío acepta whatsAppApi (forma de la plantilla) o httpHeaderAuth; el tipo lo dice la credencial
    # que existe con ese nombre. Solo con credenciales EXISTENTES (mapa): en ensayo la crea este script, whatsAppApi.
    if credenciales_existentes():
        for nodo in flujo["nodes"]:
            if nodo.get("name") in NODOS_GRAPH:
                ajustar_envio(nodo, tipo_envio(indice, n))
    errores = []
    for nodo in flujo["nodes"]:
        for tipo, ref in list((nodo.get("credentials") or {}).items()):
            nom = (ref or {}).get("name") or ""
            if not nom:
                errores.append("%s: credencial %s sin nombre (no se asigna por TIPO)" % (nodo["name"], tipo))
                continue
            if tipo == "httpHeaderAuth" and nom == n["timbre"]:
                ident = timbre_id or "PENDIENTE-DEL-TIMBRE"
            else:
                h = indice.get((tipo, nom), [])
                if len(h) != 1:
                    errores.append("%s: hay %d credenciales %s llamadas «%s» (tiene que haber exactamente una)" % (nodo["name"], len(h), tipo, nom))
                    continue
                ident = h[0]["id"]
                if not id_valido(ident):
                    errores.append("%s: id de credencial con forma inesperada" % nodo["name"])
                    continue
            nodo["credentials"][tipo] = {"id": ident, "name": nom}
    errores += revisar_roles(flujo["nodes"], alias)
    for nodo in flujo["nodes"]:
        if nodo.get("name") == "Timbre" and (nodo.get("parameters") or {}).get("path") != path:
            errores.append("el nodo Timbre no quedó con el path de la entrega")
    if errores:
        salir(4, "\n".join("    " + e for e in errores))
    if credenciales_existentes():
        cruce = revisar_cruce_rele_envio(wfs, indice, n, n["flujo"])
        if cruce:
            salir(4, "\n".join("    " + e for e in cruce) + "\n    no se escribe nada")
    vinculos = exigir_atadura(wfs, indice, n, t["phone"], propio_vivo=(modo == "recargar")) if credenciales_existentes() else []
    if solo_rele():
        exigir_misma_base(wfs, t["phone"], t["rele"])
    w, c = buscar(wfs, creds, alias)
    if len(w) > 1 or len(c) > 1:
        salir(4, "hay duplicados del flujo o de la credencial del timbre: no se elige uno")
    for x in w + c:
        if not id_valido(x.get("id")):
            salir(4, "n8n devolvió un id con forma inesperada: no se sigue")
    for nodo in flujo["nodes"]:
        if nodo.get("name") == "Timbre":
            nodo["webhookId"] = webhook_id(alias)  # estable por alias: no depende de guardar desde el editor
    ajustes_out = dict(flujo.get("settings") or {})
    if modo == "recargar" and os.environ.get("TIMBRE_GUARDAR_EJECUCIONES") == "1":
        # --guardar-ejecuciones: solo estas dos claves; el resto de settings no cambia. Sin la opción vale lo que trae el JSON ('none').
        ajustes_out["saveDataSuccessExecution"] = "all"
        ajustes_out["saveDataErrorExecution"] = "all"
    cuerpo = {"name": n["flujo"], "nodes": flujo["nodes"], "connections": flujo["connections"],
              "settings": ajustes_out}
    escribir_600(cuerpo_out, json.dumps(cuerpo, ensure_ascii=False))
    escribir_600(plan_out, json.dumps({
        "wfId": w[0]["id"] if w else "", "wfActivo": bool(w[0].get("active")) if w else False,
        "timbreId": c[0]["id"] if c else ""}))
    print("flujo «%s»: %s · credencial del timbre: %s" % (n["flujo"], "se actualiza" if w else "se crea",
          "se conserva (no se toca)" if modo == "recargar" else ("se actualiza" if c else "se crea")))
    for nodo in flujo["nodes"]:
        for tipo, ref in (nodo.get("credentials") or {}).items():
            print("    %s <- «%s» (por nombre y tipo %s)" % (nodo["name"], ref["name"], tipo))
    for r, ok in vinculos:
        print("    credencial de %s vinculada al alias: %s" % (r, "sí" if ok else "no"))


def publicada(wf):
    """None si el flujo está activo y n8n no manda versionId/activeVersionId válidos (no se compara None con None)."""
    if not wf.get("active"):
        return False
    if not (id_valido(wf.get("versionId")) and id_valido(wf.get("activeVersionId"))):
        return None
    return wf["versionId"] == wf["activeVersionId"]


def cmd_publicada(wf_f):
    """n8n 2.x separa borrador y publicada: tras un PUT de un flujo activo la activa sigue siendo la vieja."""
    r = publicada(cargar(wf_f))
    if r is None:
        salir(4, "n8n no devolvió versionId y activeVersionId válidos de un flujo activo: no se puede saber qué versión corre")
    print("si" if r else "no")


def cmd_verificar(wf_f, path_f, alias, activo_esperado, creds_f="-", modo=""):
    """Relectura (o previa a activar): sin marcadores, ids vivos, roles, path y webhookId correctos.
    `modo` = «activar» solo desde --activar (la previa y su relectura): ver `revisar_roles`."""
    wf = cargar(wf_f)
    n = nombres(alias)
    path = open(path_f, encoding="utf-8").read() if path_f != "-" else None
    vivas = None
    if creds_f != "-":
        vivas = {(c.get("id"), c.get("name"), c.get("type")) for c in cargar(creds_f)["data"]}
    errores = []
    if wf.get("name") != n["flujo"]:
        errores.append("el nombre del flujo no es el esperado")
    if RE_TOKEN.search(json.dumps(wf, ensure_ascii=False)):
        errores.append("el flujo vivo todavía tiene marcadores sin reponer")
    for nodo in wf.get("nodes", []):
        for t, ref in (nodo.get("credentials") or {}).items():
            i = (ref or {}).get("id")
            if not id_valido(i) or i == "PENDIENTE-DEL-TIMBRE":
                errores.append("%s: credencial sin id válido" % nodo.get("name"))
            elif vivas is not None and (i, ref.get("name"), t) not in vivas:
                errores.append("%s: la credencial «%s» no está en la lista viva de n8n" % (nodo.get("name"), ref.get("name")))
        if nodo.get("name") == "Timbre":
            if path and (nodo.get("parameters") or {}).get("path") != path:
                errores.append("el path del Timbre vivo no es el de la entrega")
            if nodo.get("webhookId") != webhook_id(alias):
                errores.append("el webhookId del Timbre no es el estable del alias")
    errores += revisar_roles(wf.get("nodes", []), alias, activando=(modo == "activar"))
    if activo_esperado in ("true", "false", "true-borrador") and bool(wf.get("active")) != (activo_esperado != "false"):
        errores.append("el estado activo vivo no es el esperado (%s)" % activo_esperado)
    if activo_esperado == "true":
        pub = publicada(wf)
        if pub is None:
            errores.append("n8n no devolvió versionId y activeVersionId válidos: no se puede comprobar la versión publicada")
        elif not pub:
            errores.append("la versión PUBLICADA no es la última guardada (versionId distinto de activeVersionId): corre la vieja")
    if errores:
        salir(4, "\n".join("    " + e for e in errores))
    print("coincide con lo esperado (%d nodos)" % len(wf.get("nodes", [])))


def cmd_vivo_timbre(vivo_f, creds_f, wfs_f, alias, timbre_id, path_out):
    """--recargar: la ruta del Timbre se COPIA del flujo vivo, nunca se elige. Cerrojos (cada uno aborta con 4 sin escribir;
    la falta o repetición de la credencial del timbre y los duplicados por nombre los dispara antes el `buscar` genérico, «estado
    ambiguo»; aquí solo se confirma que la credencial viva sea la del timbre de este alias):
    el flujo vivo es exactamente «Salida de persona (<alias>)» y su id es el de la lista; hay UN nodo
    Timbre de tipo webhook; su path tiene la forma de una capacidad y no es un marcador; exige headerAuth; su credencial es
    exactamente la del timbre de ESTE alias; su webhookId es el estable del alias; y ningún otro flujo usa ese path ni cita la
    credencial del timbre. El path va solo al archivo de salida (modo 600): no se imprime."""
    vivo, wfs, creds = cargar(vivo_f), cargar(wfs_f)["data"], cargar(creds_f)["data"]
    n = nombres(alias)
    if not isinstance(vivo, dict) or vivo.get("name") != n["flujo"]:
        salir(4, "el flujo vivo no es «%s» (el nombre no es exacto): no se recarga" % n["flujo"])
    mismos = [w for w in wfs if w.get("name") == n["flujo"]]
    if len(mismos) != 1 or mismos[0].get("id") != vivo.get("id"):
        salir(4, "el flujo vivo no es el único con el nombre «%s» en la lista de n8n (id o duplicados): no se recarga" % n["flujo"])
    if not [c for c in creds if c.get("id") == timbre_id and c.get("name") == n["timbre"] and c.get("type") == "httpHeaderAuth"]:
        salir(4, "la credencial del timbre de este alias no está en la lista viva de n8n")
    timbres = [x for x in (vivo.get("nodes") or []) if x.get("name") == "Timbre"]
    if len(timbres) != 1 or timbres[0].get("type") != "n8n-nodes-base.webhook":
        salir(4, "el flujo vivo no tiene exactamente un nodo «Timbre» de tipo webhook: no se recarga")
    t = timbres[0]
    ps = t.get("parameters") or {}
    path = ps.get("path")
    if not (isinstance(path, str) and RE_CAP.match(path)) or "REEMPLAZAR" in path:
        salir(4, "el path del Timbre vivo no tiene la forma de una capacidad (o es un marcador sin reponer): no se recarga")
    if ps.get("authentication") != "headerAuth":
        salir(4, "el Timbre vivo no exige authentication=headerAuth: quedaría abierto; no se recarga")
    if t.get("credentials") != {"httpHeaderAuth": {"id": timbre_id, "name": n["timbre"]}}:
        salir(4, "el Timbre vivo no lleva exactamente la credencial del timbre de este alias: no se recarga")
    if t.get("webhookId") != webhook_id(alias):
        salir(4, "el webhookId del Timbre vivo no es el estable del alias: no se recarga")
    for w in wfs:
        if w.get("id") == vivo.get("id"):
            continue
        for nodo in w.get("nodes") or []:
            if isinstance(nodo.get("parameters"), dict) and nodo["parameters"].get("path") == path:
                salir(4, "otro flujo usa la misma ruta del timbre: no se recarga")
            for ctipo, ref in (nodo.get("credentials") or {}).items():
                if isinstance(ref, dict) and (ref.get("id") == timbre_id or (ctipo == "httpHeaderAuth" and ref.get("name") == n["timbre"])):
                    salir(4, "otro flujo cita la credencial del timbre de este alias: no se recarga")
    escribir_600(path_out, path)
    print("flujo vivo del alias: es el de este alias, su Timbre cumple los cerrojos y su ruta se CONSERVA (no se imprime)")


def cmd_del_vivo(vivo_f, creds_f, rele_inerte, mapa_out):
    """--recargar --credenciales-del-vivo: el NOMBRE y el TIPO de la credencial que usa cada rol en el flujo VIVO (ya validado como
    propio por vivo_timbre): ingesta (Reclamar, Leer adjunto, Confirmar), envío (Enviar por Graph, Subir a Meta, Enviar adjunto
    por Graph) y relé (Enviar por el relé, Subir al relé, Enviar adjunto por el relé). El nombre sale de la lista viva de credenciales POR ID (el `name` guardado en el nodo
    puede estar viejo). Aborta sin escribir si un rol no tiene credencial, si dos nodos del rol citan credenciales distintas o si
    la credencial no existe una sola vez con ese tipo. Con el relé del vivo inerte exige --rele-inerte --canal-graph. Imprime
    los nombres (no son secretos); nunca ids, rutas ni claves. Los nombres van a `mapa_out` (JSON, modo 600) para el shell."""
    vivo, creds = cargar(vivo_f), cargar(creds_f)["data"]
    por_nodo = {}
    for x in vivo.get("nodes") or []:
        por_nodo.setdefault(x.get("name"), []).append(x)
    roles = (("ingesta", "ingesta", ("Reclamar", "Leer adjunto", "Confirmar"), ("httpHeaderAuth",)),
             ("graph", "envío", NODOS_GRAPH, TIPOS_ENVIO),
             ("rele", "relé", NODOS_RELE, ("httpHeaderAuth",)))
    if solo_rele():
        roles = tuple(r for r in roles if r[0] != "graph")
    mapa, errores = {}, []
    for clave, etiqueta, nombres_nodo, tipos in roles:
        citadas, hubo = set(), False
        for nom in nombres_nodo:
            for nodo in por_nodo.get(nom, []):
                hubo = True
                c = nodo.get("credentials") or {}
                if len(c) != 1:
                    errores.append("el nodo «%s» (rol %s) no cita exactamente una credencial" % (nom, etiqueta))
                    continue
                tipo, ref = next(iter(c.items()))
                if tipo not in tipos or not isinstance(ref, dict) or not (ref.get("id") or ref.get("name")):
                    errores.append("el nodo «%s» (rol %s) cita una credencial de tipo o forma que ese rol no admite" % (nom, etiqueta))
                    continue
                if ref.get("id"):
                    hay = [x for x in creds if x.get("id") == ref["id"] and x.get("type") == tipo]
                else:
                    hay = [x for x in creds if x.get("name") == ref.get("name") and x.get("type") == tipo]
                if len(hay) != 1:
                    errores.append("el nodo «%s» (rol %s) cita una credencial que no existe una sola vez en la lista viva de n8n" % (nom, etiqueta))
                    continue
                citadas.add((hay[0]["id"], hay[0]["name"], tipo))
        if not hubo:
            errores.append("el flujo vivo no tiene ningún nodo del rol %s (%s): no hay credencial que tomar" % (etiqueta, ", ".join(nombres_nodo)))
        elif len(citadas) > 1:
            errores.append("el rol %s cita credenciales DISTINTAS en sus nodos (%s): no se elige una" % (etiqueta, ", ".join(nombres_nodo)))
        elif len(citadas) == 1:
            mapa[clave] = next(iter(citadas))
    if errores:
        salir(4, "\n".join("    " + e for e in errores) + "\n    no se escribe nada")
    if solo_rele() and _rele_de(vivo) == RELE_INERTE:
        salir(4, "    el relé del flujo vivo es el INERTE: su credencial no sirve para el relé real; repita con --cred-ingesta y --cred-rele\n    no se escribe nada")
    if _rele_de(vivo) == RELE_INERTE and rele_inerte != "1":
        salir(4, "    el relé del flujo vivo es el INERTE (http://relay-inerte.invalid): repita con --rele-inerte --canal-graph\n    no se escribe nada")
    escribir_600(mapa_out, json.dumps({k: v[1] for k, v in mapa.items()}, ensure_ascii=False))
    print("credenciales tomadas del flujo vivo (solo nombres; ni ids, ni rutas ni claves):")
    for clave, etiqueta, _nodos, _tipos in roles:
        print("    %s: «%s» (%s)" % (etiqueta, mapa[clave][1], mapa[clave][2]))


def cmd_igual(cuerpo_f, vivo_f):
    """Imprime «igual» o «distinto»: nodo por nodo y por nombre (type, typeVersion, parameters, credentials, webhookId), más
    connections y SOLO las claves de settings que trae el cuerpo (n8n añade las suyas). Posiciones e ids de nodo no cuentan."""
    c, v = cargar(cuerpo_f), cargar(vivo_f)
    campos = ("type", "typeVersion", "parameters", "credentials", "webhookId")
    nc = {x.get("name"): x for x in c.get("nodes") or []}
    nv = {x.get("name"): x for x in v.get("nodes") or []}
    ig = set(nc) == set(nv) and len(nc) == len(c.get("nodes") or []) and len(nv) == len(v.get("nodes") or [])
    if ig:
        ig = all(all(nc[k].get(f) == nv[k].get(f) for f in campos) for k in nc)
    if ig:
        ig = (c.get("connections") or {}) == (v.get("connections") or {})
    if ig:
        sc, sv = c.get("settings") or {}, v.get("settings") or {}
        ig = all(k in sv and sv[k] == val for k, val in sc.items())
        # En el otro sentido: una clave que el vivo trae y el cuerpo ya NO (p. ej. errorWorkflow, saveDataErrorExecution o
        # saveExecutionProgress quitadas del JSON) es una diferencia y hay que escribirla. Solo se ignoran estos valores POR
        # DEFECTO de n8n (clave y valor exactos); NO verificado contra n8n real cuáles añade al guardar: lista mínima a ajustar.
        ig = ig and all(k in sc or (k, val) in DEFECTOS_N8N for k, val in sv.items())
    print("igual" if ig else "distinto")


DEFECTOS_N8N = {("availableInMCP", False), ("binaryMode", "separate")}


def _rele_de(flujo):
    """El valor de `releBaseUrl` del nodo Set «Config base» (assignments o values.string), o None si no hay exactamente uno."""
    hallados = []
    for nodo in flujo.get("nodes") or []:
        if nodo.get("name") != "Config base":
            continue
        ps = nodo.get("parameters") or {}
        a = ps.get("assignments")
        lista = (a.get("assignments") if isinstance(a, dict) else None) or []
        v = ps.get("values")
        lista = list(lista) + ((v.get("string") if isinstance(v, dict) else None) or [])
        hallados += [i.get("value") for i in lista if isinstance(i, dict) and i.get("name") == "releBaseUrl"]
    return hallados[0] if len(hallados) == 1 and isinstance(hallados[0], str) else None


def cmd_rele_igual(cuerpo_f, vivo_f):
    """--recargar: la URL del relé que se va a escribir tiene que ser la del flujo vivo (nunca cambia el relé de pasada).
    Imprime «igual» o «distinto» (también si falta en alguno: falla cerrado); no imprime ninguna URL."""
    a, b = _rele_de(cargar(cuerpo_f)), _rele_de(cargar(vivo_f))
    print("igual" if a is not None and a == b else "distinto")


# --- Las tres credenciales previas (--crear-credenciales / --quitar-credenciales) -------------
VALOR_RELE_INERTE = "Bearer INERTE-NO-ENVIAR"
CRED_TIPOS = (("ingesta", "httpHeaderAuth"), ("rele", "httpHeaderAuth"), ("graph", "whatsAppApi"))
RE_INGESTA = re.compile(r"[0-9a-f]{64}")  # fullmatch: con $ un salto de línea final pasaría
RE_WA_TOKEN = re.compile(r"^[A-Za-z0-9_|.-]{20,600}$")
RE_WABA = re.compile(r"^[0-9]{8,20}$")


def valor_de_env(archivo, nombre):
    """Lo mismo que valor_env del shell: última asignación NOMBRE=..., sin comillas; el archivo no se ejecuta."""
    val = ""
    try:
        with open(archivo, encoding="utf-8") as f:
            for linea in f:
                if linea.startswith(nombre + "="):
                    val = linea.rstrip("\n").split("=", 1)[1].replace('"', "").replace("'", "")
    except OSError:
        return ""
    return val


def leer_registro(ruta, alias):
    """Lo que ESTE script creó para el alias: {clave: id}. Sin archivo, o si no es un archivo propio de modo 600,
    el registro está vacío (y entonces no se borra nada)."""
    try:
        fd = os.open(ruta, os.O_RDONLY | os.O_NOFOLLOW)
    except OSError:
        return {}
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or (st.st_mode & 0o077):
            os.close(fd)
            return {}
        with os.fdopen(fd, "r", encoding="utf-8") as f:
            d = json.load(f)
    except Exception:
        return {}
    c = d.get("creadas") if isinstance(d, dict) and d.get("alias") == alias else None
    return {k: v for k, v in c.items() if isinstance(v, str) and id_valido(v)} if isinstance(c, dict) else {}


def cmd_cred_registrar(ruta, alias, clave, ident):
    """Anota que este script creó la credencial `clave` del alias con ese id (el registro vive en $XDG_RUNTIME_DIR)."""
    if (clave not in dict(CRED_TIPOS) and clave != "releInerte") or not id_valido(ident):
        salir(4, "registro con clave o id inválidos")
    c = leer_registro(ruta, alias)
    c[clave] = ident
    escribir_600(ruta, json.dumps({"alias": alias, "creadas": c}))


def cmd_cred_estado(creds_f, alias, modo, plan_out, registro):
    """Por cada una de las tres: cuántas hay con ese nombre Y tipo exactos. Duplicados -> aborta;
    al crear, el mismo nombre con otro tipo también aborta (no se pisa ni se adivina).
    Dice además si la creó este script (id en el registro) o si es una EXISTENTE ajena a él."""
    creds = cargar(creds_f)["data"]
    n = nombres(alias)
    reg = leer_registro(registro, alias)
    plan, errores = {}, []
    for clave, tipo in CRED_TIPOS:
        nom = n[clave]
        mismas = [c for c in creds if c.get("name") == nom and c.get("type") == tipo]
        otras = [c for c in creds if c.get("name") == nom and c.get("type") != tipo]
        if len(mismas) > 1:
            errores.append("hay %d credenciales %s llamadas «%s» (tiene que haber a lo sumo una)" % (len(mismas), tipo, nom))
        if otras and modo == "crear":
            errores.append("«%s» ya existe pero de OTRO tipo (se esperaba %s): no se pisa" % (nom, tipo))
        if mismas and not id_valido(mismas[0].get("id")):
            errores.append("n8n devolvió un id con forma inesperada para «%s»" % nom)
        plan[clave] = mismas[0]["id"] if len(mismas) == 1 and id_valido(mismas[0].get("id")) else ""
        plan["c_" + clave] = bool(plan[clave]) and reg.get(clave) == plan[clave]
    if errores:
        salir(4, "\n".join("    " + e for e in errores))
    escribir_600(plan_out, json.dumps(plan))
    for clave, tipo in CRED_TIPOS:
        est = "no existe" if not plan[clave] else ("existe (la creó este script)" if plan["c_" + clave] else "existe (NO la creó este script)")
        print("    «%s» (%s): %s" % (n[clave], tipo, est))


def cmd_cred_en_uso(flujos_f, creds_f, alias):
    """Aborta (4) si CUALQUIER flujo vivo cita, por id o por nombre, alguna de las tres credenciales del alias.
    La lista de flujos de n8n ya trae los nodos."""
    wfs, creds = cargar(flujos_f)["data"], cargar(creds_f)["data"]
    n = nombres(alias)
    nom = {n[k] for k, _ in CRED_TIPOS}
    ids = {c.get("id") for c in creds for k, t in CRED_TIPOS if c.get("name") == n[k] and c.get("type") == t}
    citan = []
    for w in wfs:
        for nodo in w.get("nodes") or []:
            for ref in (nodo.get("credentials") or {}).values():
                if isinstance(ref, dict) and ((ref.get("id") and ref.get("id") in ids) or ref.get("name") in nom):
                    citan.append(str(w.get("name")))
    if citan:
        salir(4, "\n".join("    el flujo «%s» cita una de ellas" % x for x in sorted(set(citan))))


def cmd_cred_entorno(archivo):
    """El token y la cuenta de WhatsApp de --env tienen forma válida. Dice cuál falla, nunca su valor."""
    mal = []
    if not RE_WA_TOKEN.match(valor_de_env(archivo, "WA_TOKEN")):
        mal.append("WA_TOKEN (falta o no tiene la forma de un token)")
    if not RE_WABA.match(valor_de_env(archivo, "WABA_ID")):
        mal.append("WABA_ID (falta o no son 8 a 20 dígitos)")
    if mal:
        salir(4, "en --env: " + "; ".join(mal))


def cmd_cred_valida_ingesta():
    """stdin = el secreto: 64 hexadecimales, sin salto de línea (la forma que fija rotar-ingesta.sh)."""
    v = sys.stdin.buffer.read()
    ok = RE_INGESTA.fullmatch(v.decode("ascii", "replace")) is not None
    del v
    sys.exit(0 if ok else 1)


def cmd_cred_cuerpo(clave, archivo_env, alias):
    """Imprime el cuerpo POST /credentials de UNA de las tres, para una sustitución de procesos: nada pasa
    por argumentos ni por un archivo. Si el valor no tiene la forma esperada no imprime nada (n8n rechazará)."""
    n = nombres(alias)
    if clave == "ingesta":
        v = sys.stdin.buffer.read().decode("ascii", "replace")
        if not RE_INGESTA.fullmatch(v):
            sys.exit(1)
        cuerpo = {"name": n["ingesta"], "type": "httpHeaderAuth", "data": {"name": "Authorization", "value": "Bearer " + v}}
    elif clave == "rele":
        cuerpo = {"name": n["rele"], "type": "httpHeaderAuth", "data": {"name": "Authorization", "value": VALOR_RELE_INERTE}}
    elif clave == "releInerte":
        cuerpo = {"name": n["releInerte"], "type": "httpHeaderAuth", "data": {"name": "Authorization", "value": VALOR_RELE_INERTE}}
    elif clave == "graph":
        tok, waba = valor_de_env(archivo_env, "WA_TOKEN"), valor_de_env(archivo_env, "WABA_ID")
        if not (RE_WA_TOKEN.match(tok) and RE_WABA.match(waba)):
            sys.exit(1)
        cuerpo = {"name": n["graph"], "type": "whatsAppApi", "data": {"accessToken": tok, "businessAccountId": waba}}
    else:
        sys.exit(1)
    sys.stdout.write(json.dumps(cuerpo))


def cmd_rele_inerte_estado(creds_f, alias, plan_out, registro):
    """Solo la credencial «Relé inerte (alias)»: cuántas hay con ese nombre Y tipo. Duplicados u otro tipo con el mismo nombre -> aborta."""
    creds = cargar(creds_f)["data"]
    nom = nombres_de_ensayo(alias)["releInerte"]
    mismas = [c for c in creds if c.get("name") == nom and c.get("type") == "httpHeaderAuth"]
    otras = [c for c in creds if c.get("name") == nom and c.get("type") != "httpHeaderAuth"]
    if len(mismas) > 1:
        salir(4, "hay %d credenciales httpHeaderAuth llamadas «%s» (tiene que haber a lo sumo una)" % (len(mismas), nom))
    if otras:
        salir(4, "«%s» ya existe pero de OTRO tipo (se esperaba httpHeaderAuth): no se pisa" % nom)
    if mismas and not id_valido(mismas[0].get("id")):
        salir(4, "n8n devolvió un id con forma inesperada para «%s»" % nom)
    ident = mismas[0]["id"] if mismas else ""
    escribir_600(plan_out, json.dumps({"releInerte": ident}))
    propia = ident != "" and leer_registro(registro, alias).get("releInerte") == ident
    print("  «%s»: %s" % (nom, ("existe (la creó este script)" if propia else "existe (no consta que la creara este script)") if mismas else "no existe"))


def cmd_cred_verificar(creds_f, alias, esperado):
    """Relectura: cada una de las tres existe exactamente una vez (esperado=presentes) o ninguna (ausentes)."""
    creds = cargar(creds_f)["data"]
    n = nombres(alias)
    malas = []
    for clave, tipo in CRED_TIPOS:
        cuantas = len([c for c in creds if c.get("name") == n[clave] and c.get("type") == tipo])
        if cuantas != (1 if esperado == "presentes" else 0):
            malas.append("«%s» (%s): hay %d" % (n[clave], tipo, cuantas))
    if malas:
        salir(4, "\n".join("    " + m for m in malas))


if __name__ == "__main__":
    globals()["cmd_" + sys.argv[1]](*sys.argv[2:])
PY
py() { python3 -I "$WORK/lib.py" "$@"; }
# Lista negra de nombres de credencial (CLAUDE.md, prohibiciones 5 y 7), con la MISMA normalización y la MISMA lista que usa el cerrojo
# de roles de Python (normalizar() de lib.py). FALLA CERRADO: 0 = limpio, 3 = ajeno; cualquier otro código (un fallo de Python) aborta.
revisar_ajenos() { # <nombres...>: lista negra, falla cerrado
  local _nom _cod
  for _nom in "$@"; do
    _cod=0; py ajeno "$_nom" >/dev/null 2>&1 || _cod=$?
    case "$_cod" in
      0) ;;
      3) echo "✗ Un nombre de credencial parece de AAB1-WA-Prod o de otro sistema: NovuChat no la usa (CLAUDE.md, prohibiciones 5 y 7). No se tocó n8n." >&2; exit 2 ;;
      *) echo "✗ Error al revisar los nombres de las credenciales (no se pudo comprobar la lista negra): se aborta. No se tocó n8n." >&2; exit 2 ;;
    esac
  done
}
revisar_mapa_ajeno() { # solo los nombres dados: con --solo-rele no hay envío (nunca un nombre vacío)
  if (( SOLO_RELE )); then revisar_ajenos "$CRED_INGESTA" "$CRED_RELE"; else revisar_ajenos "$CRED_INGESTA" "$CRED_ENVIO" "$CRED_RELE"; fi
}
if (( CRED_DADAS > 0 )); then revisar_mapa_ajeno; fi
if [[ "$MODO" == crear-rele ]]; then revisar_ajenos "Relé inerte (${ALIAS})"; fi

# --- n8n por la API: la clave va por stdin (-H @-), nunca por argumentos ---------------
CODIGO=000
LISTA_VIGENTE=0 # 1 si flujos.json se descargó y desde entonces no se escribió nada en n8n
api() { # <método> <ruta> [archivo-cuerpo]
  local m="$1" r="$2" b="${3:-}" cod rc intento=0 espera=60 lista=0
  if [[ "$m" != GET ]] && (( ! APLICAR )); then falla "BUG: escritura (${m}) sin --aplicar; se detiene"; exit 3; fi
  # La lista de flujos pesa decenas de MB y tarda hasta minutos: solo ese pedido (GET) espera 300 s,
  # con conexión corta y UN reintento ante fallo de red (curl 28, 7, 52, 56). Nada más se reintenta.
  if [[ "$m" == GET && "$r" == /workflows\?* ]]; then lista=1; espera=300; fi
  [[ "$m" == GET ]] || LISTA_VIGENTE=0
  local args=(-sS --max-time "$espera" --proto '=https' -o "$WORK/rta.json" -w '%{http_code}' -X "$m" -H @-)
  (( ! lista )) || args+=(--connect-timeout 10)
  [[ -z "$b" ]] || args+=(-H "Content-Type: application/json" --data-binary "@$b")
  while :; do
    rc=0
    cod="$(curl "${args[@]}" "${API}${r}" 2>"$ERR" <<<"X-N8N-API-KEY: ${N8N_API_KEY}")" || rc=$?
    (( rc )) || break
    cod=000
    if (( lista && intento == 0 )) && [[ "$rc" =~ ^(28|7|52|56)$ ]]; then intento=1; continue; fi
    break
  done
  CODIGO="$cod"
}
exigir() { # <códigos aceptados separados por |> <qué se hacía>
  [[ "$CODIGO" =~ ^($1)$ ]] && return 0
  case "$CODIGO" in
    401) falla "$2: n8n respondió 401 (la clave de la API no sirve o caducó)" ;;
    000) falla "$2: sin respuesta de n8n (revise N8N_BASE_URL y la conectividad)" ;;
    *)   falla "$2: n8n respondió HTTP ${CODIGO}" ;;
  esac
  return 1
}
leer_estado() { # deja credenciales.json y flujos.json, enteros
  api GET "/credentials?limit=250"; exigir 200 "no pude leer las credenciales" || exit 3
  cp "$WORK/rta.json" "$WORK/credenciales.json"; py lista "$WORK/credenciales.json" || { falla "lista de credenciales incompleta"; exit 3; }
  # La lista se descarga una vez y se reutiliza mientras no se haya escrito nada en n8n (api() la invalida).
  if (( ! LISTA_VIGENTE )); then
    api GET "/workflows?limit=250"; exigir 200 "no pude leer los flujos" || exit 3
    cp "$WORK/rta.json" "$WORK/flujos.json"; py lista "$WORK/flujos.json" || { falla "lista de flujos incompleta"; exit 3; }
    LISTA_VIGENTE=1
  fi
}

if (( APLICAR )); then ESTADO="APLICANDO"; else ESTADO="seco (no escribe)"; fi
echo "n8n del alias ${ALIAS}  ·  modo ${MODO}  ·  ${ESTADO}"
(( ! APLICAR )) || nota "producción: solo con el «sí» de Andres y después del seco"
echo

leer_estado
echo "Estado vivo"
py buscar "$WORK/flujos.json" "$WORK/credenciales.json" "$ALIAS" "$WORK/plan.json" || { falla "n8n tiene un estado ambiguo para este alias, o un id con forma inesperada (nada escrito)"; exit 2; }
WF_ID="$(py campo "$WORK/plan.json" wfId)"; WF_ACTIVO="$(py campo "$WORK/plan.json" wfActivo)"; TIMBRE_ID="$(py campo "$WORK/plan.json" timbreId)"
if py respaldar "$WORK/flujos.json" "$WORK/credenciales.json" "$ALIAS" "$WORK/respaldo-vivo.json"; then :; else falla "no pude armar el respaldo"; exit 3; fi
(( ! APLICAR )) || CONSERVAR=1

# ======================================================================== RELÉ INERTE DE UN CLIENTE REAL
if [[ "$MODO" == crear-rele ]]; then
  REGISTRO="/nonexistent/sin-registro"
  if [[ "$BASE_TMP" == "${XDG_RUNTIME_DIR:-}" ]]; then REGISTRO="${XDG_RUNTIME_DIR}/novuchat-credenciales-creadas-${ALIAS}.json"; fi
  echo "Relé inerte del alias"
  if ! SAL="$(py rele_inerte_estado "$WORK/credenciales.json" "$ALIAS" "$WORK/rele-plan.json" "$REGISTRO")"; then
    falla "el estado de la credencial impide seguir (nada escrito):"; echo "$SAL" >&2; exit 2
  fi
  echo "$SAL"
  ID_REL="$(py campo "$WORK/rele-plan.json" releInerte)"
  if [[ -n "$ID_REL" ]]; then echo; ok "la credencial del relé ya existe: nada que hacer (no se sobrescribe)"; exit 0; fi
  hacer "crear «Relé inerte (${ALIAS})» (Header Auth con valor INERTE fijo; sin ningún secreto)"
  if (( ! APLICAR )); then echo; echo "Diagnóstico: 1 paso pendiente; no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."; exit 1; fi
  echo "Escritura"
  CUERPO="$(py cred_cuerpo releInerte "$ENV_FILE" "$ALIAS" </dev/null || true)"
  [[ -n "$CUERPO" ]] || { falla "el cuerpo de la credencial salió vacío: no se envía nada"; exit 3; }
  api POST "/credentials" <(printf '%s' "$CUERPO"); CUERPO=""
  exigir '200|201' "no pude crear la credencial del relé inerte" || exit 3
  NUEVO="$(py id "$WORK/rta.json")" || { falla "n8n creó la credencial pero no devolvió su id"; exit 3; }
  py cred_registrar "$REGISTRO" "$ALIAS" releInerte "$NUEVO" || nota "no pude anotarla en el registro (la credencial YA se creó): consta solo en n8n"
  ok "«Relé inerte (${ALIAS})» creada con valor INERTE"
  leer_estado
  SAL="$(py rele_inerte_estado "$WORK/credenciales.json" "$ALIAS" "$WORK/rele-plan.json" "$REGISTRO")" || { falla "al releer no quedó exactamente una: ${SAL}"; exit 3; }
  [[ -n "$(py campo "$WORK/rele-plan.json" releInerte)" ]] || { falla "al releer, la credencial no aparece"; exit 3; }
  ok "relectura: existe una vez, con su tipo"
  nota "el valor no se puede leer por la API; es el fijo Bearer INERTE-NO-ENVIAR. Úsela como --cred-rele junto con --rele-inerte --canal-graph"
  exit 0
fi

# ======================================================================== CREDENCIALES PREVIAS
if [[ "$MODO" == crear-cred || "$MODO" == quitar-cred ]]; then
  fallar_c() { falla "$1"; nota "respaldo previo (modo 600): ${WORK}/respaldo-vivo.json"; exit 3; }
  # Registro de lo que ESTE script creó (ids), en la memoria del usuario: solo eso puede borrar --quitar-credenciales.
  REGISTRO="/nonexistent/sin-registro"
  if [[ "$BASE_TMP" == "${XDG_RUNTIME_DIR:-}" ]]; then REGISTRO="${XDG_RUNTIME_DIR}/novuchat-credenciales-creadas-${ALIAS}.json"; fi
  # El valor de la ingesta viaja de gcloud a python por una tubería; el cuerpo queda un instante en una variable
  # del shell (memoria) y curl lo lee por una sustitución de procesos: no pasa por argumentos, pantalla ni archivo.
  leer_valor() { gcloud secrets versions access "$VERSION_SECRETO" --secret="INGESTA_${ALIAS^^}" --project "$PROYECTO"; }
  post_cred() { # <cuerpo>: se niega a enviar un cuerpo vacío (p. ej. si la segunda lectura del secreto falló)
    [[ -n "$1" ]] || { falla "el cuerpo de la credencial salió vacío (¿falló la lectura del valor?): no se envía nada"; return 1; }
    api POST "/credentials" <(printf '%s' "$1")
  }
  # Candado contra tokens ajenos: la credencial de WhatsApp lleva WA_TOKEN, y una app o WABA del otro sistema
  # (prohibiciones 5 y 7 de CLAUDE.md) no puede quedar cargada en n8n por un .env equivocado.
  candado_meta() {
    local app waba ver
    app="$(valor_env WA_APP_ID)"; waba="$(valor_env WABA_ID)"; ver="$(valor_env WA_GRAPH_VERSION)"; ver="${ver:-v26.0}"
    es_id "$app" || { falla "WA_APP_ID (en --env) falta o no tiene forma de id de app: sin saber de qué app es el token no se crea la credencial de WhatsApp"; return 1; }
    es_id "$waba" || { falla "WABA_ID (en --env) no tiene forma de id"; return 1; }
    [[ "$ver" =~ ^v[0-9]+\.[0-9]+$ ]] || { falla "WA_GRAPH_VERSION (en --env) no tiene la forma vNN.N"; return 1; }
    if huella_ajena "$app"; then falla "la app …${app: -4} de --env está entre las huellas de apps ajenas: NovuChat no carga su token (CLAUDE.md, prohibiciones 5 y 7)"; return 1; fi
    if waba_ajena "$waba"; then falla "la WABA …${waba: -4} de --env figura entre las huellas de WABAs ajenas: no se carga su token sin una decisión expresa de Andres (CLAUDE.md, prohibiciones 5 y 7)"; return 1; fi
    ok "WA_APP_ID y WABA_ID de --env: ninguno figura entre las huellas de apps o WABAs ajenas (sin red)"
    if (( APLICAR )); then
      # shellcheck disable=SC2034  # las lee negar_app_ajena (subshell: el token no sale de acá)
      if ! ( WA_TOKEN="$(valor_env WA_TOKEN)"; WA_APP_ID="$app"; WABA_ID="$waba"; G="https://graph.facebook.com/${ver}"; negar_app_ajena "$app" token ); then
        falla "no se pudo comprobar que el token de --env sea de una app propia (o es ajena): sin eso no se carga"; return 1
      fi
      ok "Graph confirma que el token es de una app propia (verificado antes de escribir)"
    else
      nota "el seco no consulta a Graph: con --aplicar se comprueba de qué app es el token antes de escribir"
    fi
  }
  if [[ "$MODO" == crear-cred ]]; then
    echo "Credenciales previas del alias"
    if ! SAL="$(py cred_estado "$WORK/credenciales.json" "$ALIAS" crear "$WORK/cred-plan.json" "$REGISTRO")"; then
      falla "el estado de las credenciales impide seguir (nada escrito):"; echo "$SAL" >&2; exit 2
    fi
    echo "$SAL"
    ID_ING="$(py campo "$WORK/cred-plan.json" ingesta)"; ID_REL="$(py campo "$WORK/cred-plan.json" rele)"; ID_GRA="$(py campo "$WORK/cred-plan.json" graph)"
    PEND=0
    # la de WhatsApp primero: si el .env trae una app ajena, no se llega ni a leer el secreto de ingesta
    if [[ -n "$ID_GRA" ]]; then nota "«WhatsApp ${ALIAS} (envío)» ya existe: se REUTILIZA una existente (no se marca como creada por este script); NO se sobrescribe"
    else
      PEND=$((PEND + 1))
      if ! SAL="$(py cred_entorno "$ENV_FILE")"; then falla "${SAL} (nada escrito)"; exit 2; fi
      candado_meta || { echo "  (nada escrito)" >&2; exit 2; }
      hacer "crear «WhatsApp ${ALIAS} (envío)» (whatsAppApi con WA_TOKEN y WABA_ID de --env; no se imprimen)"
    fi
    if [[ -n "$ID_ING" ]]; then nota "«NovuChat ingesta (${ALIAS})» ya existe: se REUTILIZA una existente (si no la creó este script, no es suya); NO se sobrescribe (para cambiar su valor: rotar-ingesta.sh n8n)"
    else
      PEND=$((PEND + 1))
      export CLOUDSDK_CONFIG="${CLOUDSDK_CONFIG:-$HOME/.config/gcloud-novuchat-prod}"; unset CLOUDSDK_ACTIVE_CONFIG_NAME
      if (( APLICAR )); then
        (( PROYECTO_EXPLICITO )) || { falla "con --aplicar el proyecto de Secret Manager se indica con --proyecto <id>: no se hereda de ninguna variable del entorno. Nada escrito."; exit 2; }
        command -v gcloud >/dev/null 2>&1 || { falla "falta gcloud para leer el secreto INGESTA_${ALIAS^^}"; exit 2; }
      fi
      CUENTA="(sin gcloud)"
      if command -v gcloud >/dev/null 2>&1; then CUENTA="$(gcloud config get-value account 2>/dev/null | sed -E 's/[0-9]{6,}/…/g' || true)"; [[ -n "$CUENTA" ]] || CUENTA="(sin cuenta activa)"; fi
      nota "Secret Manager: proyecto ${PROYECTO}$( (( PROYECTO_EXPLICITO )) || echo ' (por omisión)'), cuenta de gcloud ${CUENTA}, versión ${VERSION_SECRETO}"
      if [[ "$VERSION_SECRETO" == latest ]]; then nota "«latest» puede no ser la versión desplegada de la Function: corra rotar-ingesta.sh probar (o fije --version <N>) ANTES de cargar el timbre"; fi
      if (( APLICAR )); then
        if ! leer_valor 2>"$ERR" | py cred_valida_ingesta; then
          falla "no pude leer INGESTA_${ALIAS^^} (versión ${VERSION_SECRETO}) de Secret Manager, o no tiene la forma esperada (64 hexadecimales sin salto). Nada escrito."; exit 2
        fi
        ok "el secreto INGESTA_${ALIAS^^} (${VERSION_SECRETO}) se lee y tiene la forma esperada (no se imprime)"
      else
        nota "el seco no lee el secreto INGESTA_${ALIAS^^}: se lee solo con --aplicar, y antes de escribir nada"
      fi
      hacer "crear «NovuChat ingesta (${ALIAS})» (Header Auth, Bearer del secreto INGESTA_${ALIAS^^})"
    fi
    if [[ -n "$ID_REL" ]]; then nota "«AAB1 envío · ${ALIAS}» ya existe: se REUTILIZA una existente (no se marca como creada por este script); NO se sobrescribe"
    else PEND=$((PEND + 1)); hacer "crear «AAB1 envío · ${ALIAS}» (Header Auth con valor INERTE; el relé no se prueba en el Demo A)"; fi
    if (( ! PEND )); then echo; ok "las tres credenciales ya existen: nada que hacer"; exit 0; fi
    if (( ! APLICAR )); then echo; echo "Diagnóstico: ${PEND} paso(s) pendiente(s); no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."; exit 1; fi
    echo "Escritura"
    crear_post() { post_cred "$1" && exigir '200|201' "$2"; } # <cuerpo> <qué se hacía>
    registrar() { # <clave>: anota el id que n8n acaba de devolver
      local nuevo
      nuevo="$(py id "$WORK/rta.json")" || fallar_c "n8n creó la credencial «$1» pero no devolvió su id"
      py cred_registrar "$REGISTRO" "$ALIAS" "$1" "$nuevo" || fallar_c "no pude anotar en el registro la credencial «$1» que acabo de crear"
    }
    if [[ -z "$ID_ING" ]]; then
      CUERPO="$(leer_valor 2>/dev/null | py cred_cuerpo ingesta "$ENV_FILE" "$ALIAS" || true)"
      crear_post "$CUERPO" "no pude crear la credencial de ingesta" || { CUERPO=""; fallar_c "falló la credencial de ingesta"; }
      CUERPO=""
      registrar ingesta; ok "«NovuChat ingesta (${ALIAS})» creada"
    fi
    if [[ -z "$ID_REL" ]]; then
      CUERPO="$(py cred_cuerpo rele "$ENV_FILE" "$ALIAS" </dev/null || true)"
      crear_post "$CUERPO" "no pude crear la credencial del relé" || { CUERPO=""; fallar_c "falló la credencial del relé"; }
      CUERPO=""
      registrar rele; ok "«AAB1 envío · ${ALIAS}» creada con valor INERTE"
    fi
    if [[ -z "$ID_GRA" ]]; then
      CUERPO="$(py cred_cuerpo graph "$ENV_FILE" "$ALIAS" </dev/null || true)"
      crear_post "$CUERPO" "no pude crear la credencial de WhatsApp" || { CUERPO=""; fallar_c "falló la credencial de WhatsApp"; }
      CUERPO=""
      registrar graph; ok "«WhatsApp ${ALIAS} (envío)» creada"
    fi
    leer_estado
    SAL="$(py cred_verificar "$WORK/credenciales.json" "$ALIAS" presentes)" || fallar_c "al releer, las tres credenciales no quedaron una vez cada una:
${SAL}"
    ok "relectura: las tres existen, una vez cada una, con su tipo"
    nota "los valores no se pueden leer por la API: la de ingesta se prueba con rotar-ingesta.sh probar; la de WhatsApp y el timbre, en el ensayo"
    nota "respaldo previo (sin valores; modo 600): ${WORK}/respaldo-vivo.json (bórrelo cuando el ensayo termine)"
    exit 0
  fi
  # --- quitar-cred: SOLO las que CREÓ este script (registro), por nombre y tipo exactos, y que ningún flujo cite ---
  echo "Credenciales previas del alias"
  if ! SAL="$(py cred_estado "$WORK/credenciales.json" "$ALIAS" quitar "$WORK/cred-plan.json" "$REGISTRO")"; then
    falla "hay duplicados entre las credenciales del alias (nada escrito):"; echo "$SAL" >&2; exit 2
  fi
  echo "$SAL"
  if [[ -n "$WF_ID" ]]; then
    falla "el flujo «NovuChat — Salida de persona (${ALIAS})» sigue cargado y usa estas credenciales: quítelo primero (--quitar). Nada escrito."; exit 2
  fi
  if ! SAL="$(py cred_en_uso "$WORK/flujos.json" "$WORK/credenciales.json" "$ALIAS")"; then
    falla "hay flujos vivos en n8n que citan estas credenciales: no se borra ninguna (nada escrito):"; echo "$SAL" >&2; exit 2
  fi
  ok "ningún flujo vivo cita las credenciales del alias"
  PEND=0
  declare -A IDS=()
  for k in ingesta rele graph; do
    ID="$(py campo "$WORK/cred-plan.json" "$k")"; CREADA="$(py campo "$WORK/cred-plan.json" "c_$k")"
    if [[ -z "$ID" ]]; then continue; fi
    if [[ "$CREADA" == true ]]; then IDS[$k]="$ID"; PEND=$((PEND + 1)); hacer "borrar la credencial «${k}» del alias (la creó este script; solo esa, por nombre y tipo exactos)"
    else nota "la credencial «${k}» existe pero NO la creó este script (no hay registro, o ya existía antes): NO se borra; si corresponde, bórrela a mano en n8n"; fi
  done
  if (( ! PEND )); then ok "no hay nada que este script haya creado y deba borrar: nada que hacer"; exit 0; fi
  if (( ! APLICAR )); then echo; echo "Diagnóstico: ${PEND} paso(s) pendiente(s); no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."; exit 1; fi
  for k in ingesta rele graph; do
    [[ -n "${IDS[$k]:-}" ]] || continue
    api DELETE "/credentials/${IDS[$k]}"; exigir '200|204' "no pude borrar la credencial «${k}»" || fallar_c "falló el borrado"
    ok "credencial «${k}» borrada"
  done
  rm -f "$REGISTRO"
  leer_estado
  SAL="$(py cred_verificar "$WORK/credenciales.json" "$ALIAS" ausentes)" || nota "relectura: quedan las que este script no creó (no se tocaron):
${SAL}"
  ok "relectura hecha"
  nota "respaldo previo (sin valores; modo 600): ${WORK}/respaldo-vivo.json (bórrelo cuando el ensayo termine)"
  exit 0
fi

# ======================================================================== ACTIVAR
if [[ "$MODO" == activar ]]; then
  [[ -n "$WF_ID" ]] || { falla "el flujo del alias no existe: cárguelo primero (sin --activar)"; exit 2; }
  [[ -n "$TIMBRE_ID" ]] || { falla "la credencial del timbre no existe: cargue primero"; exit 2; }
  api GET "/workflows/${WF_ID}"; exigir 200 "no pude leer el flujo" || exit 3
  cp "$WORK/rta.json" "$WORK/vivo.json"
  if ! SAL="$(py verificar "$WORK/vivo.json" - "$ALIAS" any "$WORK/credenciales.json" activar)"; then falla "el flujo vivo no está completo; no se activa:"; echo "$SAL" >&2; exit 2; fi
  if (( CRED_DADAS > 0 )); then
    # La atadura al número del alias se vuelve a comprobar con el estado vivo de AHORA (entre cargar y activar pudo aparecer
    # un flujo ajeno que cite la credencial). Solo hace falta el phoneNumberId de la tabla (la URL del relé no se usa).
    LOCAL="${CONFIG_LOCAL_MD:-CONFIGURACION.local.md}"
    if ! SAL="$(py tabla "$LOCAL" "$ALIAS" "$SINSUFIJO" "$WORK/tabla.json" 1)"; then falla "${SAL}"; exit 2; fi
    if ! SAL="$(py atar "$WORK/flujos.json" "$WORK/credenciales.json" "$WORK/tabla.json" "$ALIAS")"; then
      falla "las credenciales del mapa ya no están atadas al número de este alias; no se activa:"; echo "$SAL" >&2; exit 2
    fi
    echo "$SAL"
    ok "atadura al número del alias comprobada de nuevo"
  fi
  PUB="$(py publicada "$WORK/vivo.json")" || { falla "no puedo saber qué versión corre (n8n no mandó versionId/activeVersionId de un flujo activo)"; exit 3; }
  if [[ "$WF_ACTIVO" == true && "$PUB" == si ]]; then ok "ya está activo y la versión publicada es la última guardada: nada que hacer"; exit 0; fi
  if [[ "$WF_ACTIVO" == true ]]; then nota "está activo pero corre una versión ANTERIOR (borrador sin publicar): hay que publicar la última"; fi
  hacer "activar/publicar el flujo (empieza el barrido de cada minuto y el timbre responde)"
  if (( ! APLICAR )); then echo; echo "Diagnóstico: 1 paso pendiente; no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."; exit 1; fi
  api POST "/workflows/${WF_ID}/activate"; exigir '200|201' "no pude activar" || exit 3
  api GET "/workflows/${WF_ID}"; exigir 200 "no pude releer" || exit 3
  cp "$WORK/rta.json" "$WORK/vivo.json"
  py verificar "$WORK/vivo.json" - "$ALIAS" true "$WORK/credenciales.json" activar >/dev/null || { falla "al releer, el flujo NO quedó activo con su última versión publicada"; exit 3; }
  ok "activo y publicado (versionId = activeVersionId), comprobado por relectura"
  nota "respaldo previo (sin la ruta ni la clave del timbre; modo 600): ${WORK}/respaldo-vivo.json"
  exit 0
fi

# ======================================================================== QUITAR
if [[ "$MODO" == quitar ]]; then
  PEND=0
  if [[ -n "$WF_ID" ]]; then
    PEND=$((PEND + 1))
    [[ "$WF_ACTIVO" != true ]] || hacer "desactivar el flujo del alias"
    hacer "borrar el flujo del alias"
  else ok "el flujo del alias no existe"; fi
  if [[ -n "$TIMBRE_ID" ]]; then PEND=$((PEND + 1)); hacer "borrar la credencial «Salida de persona (timbre ${ALIAS})» (y solo esa)"
  else ok "la credencial del timbre no existe"; fi
  nota "la ruta y la clave siguen en SALIDA_PERSONA_RUTAS: se quitan con nube-salida-persona.sh --quitar-alias ${ALIAS}"
  if (( ! APLICAR )); then
    if (( PEND )); then echo; echo "Diagnóstico: ${PEND} paso(s) pendiente(s); no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."; exit 1; fi
    echo; echo "Diagnóstico: no falta nada."; exit 0
  fi
  if [[ -n "$WF_ID" ]]; then
    if [[ "$WF_ACTIVO" == true ]]; then api POST "/workflows/${WF_ID}/deactivate"; exigir '200|201' "no pude desactivar el flujo" || exit 3; ok "flujo desactivado"; fi
    api DELETE "/workflows/${WF_ID}"; exigir '200|204' "no pude borrar el flujo" || exit 3; ok "flujo borrado"
  fi
  if [[ -n "$TIMBRE_ID" ]]; then
    api DELETE "/credentials/${TIMBRE_ID}"; exigir '200|204' "no pude borrar la credencial del timbre" || exit 3; ok "credencial del timbre borrada"
  fi
  leer_estado
  py buscar "$WORK/flujos.json" "$WORK/credenciales.json" "$ALIAS" "$WORK/plan2.json" >/dev/null || exit 3
  [[ -z "$(py campo "$WORK/plan2.json" wfId)" && -z "$(py campo "$WORK/plan2.json" timbreId)" ]] \
    || { falla "al releer, algo del alias SIGUE en n8n"; exit 3; }
  ok "relectura: no queda flujo ni credencial del timbre de ${ALIAS}"
  nota "respaldo previo (sin la ruta ni la clave del timbre; modo 600): ${WORK}/respaldo-vivo.json"
  exit 0
fi

# ======================================================================== RECARGAR
# Actualiza el flujo VIVO con la versión nueva del JSON, SIN entrega, SIN Secret Manager y SIN tocar credenciales (ni POST ni
# PATCH a /credentials). NUNCA elige una ruta: copia el path del Timbre del flujo vivo y la relectura debe conservarlo.
if [[ "$MODO" == recargar ]]; then
  fallar_r() { falla "$1"; nota "respaldo previo (sin la ruta ni la clave del timbre; modo 600): ${WORK}/respaldo-vivo.json"; exit 3; }
  echo "Flujo vivo"
  [[ -n "$WF_ID" ]] || { falla "el flujo del alias no existe: no hay nada que recargar (se carga con la entrega, sin --recargar). No se escribió nada."; exit 2; }
  [[ -n "$TIMBRE_ID" ]] || { falla "la credencial del timbre no existe o está repetida: no se recarga. No se escribió nada."; exit 2; }
  api GET "/workflows/${WF_ID}"; exigir 200 "no pude leer el flujo vivo" || exit 3
  cp "$WORK/rta.json" "$WORK/vivo.json"
  if ! SAL="$(py vivo_timbre "$WORK/vivo.json" "$WORK/credenciales.json" "$WORK/flujos.json" "$ALIAS" "$TIMBRE_ID" "$WORK/path")"; then
    falla "el flujo vivo no se puede recargar (no se escribió nada):"; echo "$SAL" >&2; exit 2
  fi
  echo "$SAL"
  # Un flujo cargado con --solo-rele no se convierte de pasada en el completo (con nodos de Graph).
  if (( ! SOLO_RELE )) && [[ "$(py vivo_solo_rele "$WORK/vivo.json")" != no ]]; then
    falla "el flujo vivo es el de una línea que solo envía por el relé (sin «Enviar por Graph»): repita con --solo-rele. No se escribió nada."; exit 2
  fi
  if (( CRED_DEL_VIVO )); then
    echo "Credenciales del flujo vivo"
    if ! SAL="$(py del_vivo "$WORK/vivo.json" "$WORK/credenciales.json" "$RELE_INERTE" "$WORK/mapa-vivo.json")"; then
      falla "no se pueden tomar las credenciales del flujo vivo (no se escribió nada):"; echo "$SAL" >&2; exit 2
    fi
    echo "$SAL"
    CRED_INGESTA="$(py campo "$WORK/mapa-vivo.json" ingesta)"; CRED_ENVIO="$(py campo "$WORK/mapa-vivo.json" graph)"; CRED_RELE="$(py campo "$WORK/mapa-vivo.json" rele)"
    if [[ -z "$CRED_INGESTA" || -z "$CRED_RELE" ]] || { (( ! SOLO_RELE )) && [[ -z "$CRED_ENVIO" ]]; }; then
      falla "no pude leer el mapa tomado del flujo vivo: no se escribió nada"; exit 2
    fi
    validar_mapa
    revisar_mapa_ajeno
    export TIMBRE_CRED_INGESTA="$CRED_INGESTA" TIMBRE_CRED_ENVIO="$CRED_ENVIO" TIMBRE_CRED_RELE="$CRED_RELE"
  fi
  PUB="$(py publicada "$WORK/vivo.json")" || { falla "no puedo saber qué versión corre (n8n no mandó versionId/activeVersionId de un flujo activo): falla cerrado, no se escribió nada"; exit 2; }
  if [[ "$WF_ACTIVO" == true && "$PUB" != si ]]; then
    falla "el flujo vivo está ACTIVO y su borrador difiere de la versión publicada (versionId distinto de activeVersionId): hay cambios sin publicar que una recarga pisaría. Revíselos en n8n o use --activar. No se escribió nada."; exit 2
  fi
  echo "Tabla y plan"
  LOCAL="${CONFIG_LOCAL_MD:-CONFIGURACION.local.md}"
  if ! SAL="$(py tabla "$LOCAL" "$ALIAS" "$SINSUFIJO" "$WORK/tabla.json" "$RELE_INERTE")"; then falla "${SAL}"; exit 2; fi
  ok "tabla: phoneNumberId (y relé) presentes y con forma válida (no se imprimen)"
  if ! SAL="$(py plan "$FLUJO" "$WORK/flujos.json" "$WORK/credenciales.json" "$WORK/tabla.json" "$WORK/path" "$ALIAS" "$TIMBRE_ID" "$WORK/cuerpo-flujo.json" "$WORK/plan.json" recargar)"; then
    falla "el plan se aborta (no se escribió nada):"; echo "$SAL" >&2; exit 2
  fi
  echo "$SAL"
  if [[ -n "$GUARDAR_HASTA" ]]; then
    nota "guardado de ejecuciones: con --aplicar queda ENCENDIDO ('all') hasta ${GUARDAR_HASTA}; el flujo guardará todas sus ejecuciones (exitosas y con error)"
    nota "NO se apaga solo: pasada esa hora, corra --recargar con los mismos argumentos y SIN --guardar-ejecuciones (vuelve a 'none')"
  fi
  RELE_IGUAL="$(py rele_igual "$WORK/cuerpo-flujo.json" "$WORK/vivo.json")" || { falla "no pude comparar la URL del relé del flujo vivo con la que se escribiría"; exit 3; }
  if [[ "$RELE_IGUAL" == igual ]]; then
    ok "la URL del relé coincide con la del flujo vivo (no se imprime)"
  elif (( SOLO_RELE )) && [[ "$(py rele_vivo_inerte "$WORK/vivo.json")" == si ]]; then
    nota "el relé pasa de inerte a real (--solo-rele; la URL no se imprime)"
  else
    falla "la URL del relé que se escribiría NO es la del flujo vivo (¿falta o sobra --rele-inerte --canal-graph, o cambió la fila del relé de la tabla?): --recargar no cambia el relé de pasada. No se escribió nada."; exit 2
  fi
  IGUAL="$(py igual "$WORK/cuerpo-flujo.json" "$WORK/vivo.json")" || { falla "no pude comparar el flujo vivo con la versión nueva"; exit 3; }
  if [[ "$IGUAL" == igual ]]; then
    ok "el flujo vivo ya es igual a la versión nueva: nada que hacer"
    echo; echo "Diagnóstico: no falta nada."; exit 0
  fi
  hacer "actualizar el flujo vivo del alias con la versión nueva (PUT; la ruta del timbre se conserva; credenciales y claves no se tocan)"
  [[ "$WF_ACTIVO" != true ]] || hacer "publicar la última versión (el flujo está activo y conserva ese estado)"
  if (( ! APLICAR )); then
    echo; echo "Diagnóstico: 1 paso pendiente; no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."
    exit 1
  fi
  # Carrera: si alguien guardó el flujo en n8n desde la primera lectura, la recarga lo pisaría sin saberlo.
  VERSION_LEIDA="$(py campo "$WORK/vivo.json" versionId)"
  api GET "/workflows/${WF_ID}"; exigir 200 "no pude releer el flujo vivo antes de escribir" || exit 3
  if [[ "$(py campo "$WORK/rta.json" versionId)" != "$VERSION_LEIDA" ]]; then
    falla "el flujo vivo cambió en n8n mientras se preparaba la recarga (versionId distinto): no se escribió nada; vuelva a correr --recargar"; exit 2
  fi
  echo "Escritura"
  api PUT "/workflows/${WF_ID}" "$WORK/cuerpo-flujo.json"; exigir '200|201' "no pude actualizar el flujo" || fallar_r "falló la actualización del flujo"
  ok "flujo actualizado"
  echo "Comprobación (relectura)"
  api GET "/workflows/${WF_ID}"; exigir 200 "no pude releer el flujo" || fallar_r "falló la relectura"
  cp "$WORK/rta.json" "$WORK/vivo.json"
  ESPERADO="false"; [[ "$WF_ACTIVO" != true ]] || ESPERADO="true-borrador"
  leer_estado
  if ! SAL="$(py verificar "$WORK/vivo.json" "$WORK/path" "$ALIAS" "$ESPERADO" "$WORK/credenciales.json")"; then fallar_r "el borrador guardado NO coincide y NO se publicó, pero el cambio YA se subió a n8n: un Publish manual desde el editor lo publicaría roto; no lo publique, corrija y vuelva a correr --recargar (o restaure el respaldo):
${SAL}"; fi
  if [[ "$ESPERADO" == true-borrador ]]; then
    PUB="$(py publicada "$WORK/vivo.json")" || fallar_r "no puedo saber qué versión corre (n8n no mandó versionId/activeVersionId)"
    if [[ "$PUB" == no ]]; then
      nota "borrador verificado; la versión publicada va atrás: se publica la última"
      api POST "/workflows/${WF_ID}/activate"; exigir '200|201' "no pude publicar la última versión" || fallar_r "falló la publicación"
      api GET "/workflows/${WF_ID}"; exigir 200 "no pude releer el flujo" || fallar_r "falló la relectura"
      cp "$WORK/rta.json" "$WORK/vivo.json"
    fi
    if ! SAL="$(py verificar "$WORK/vivo.json" "$WORK/path" "$ALIAS" true "$WORK/credenciales.json")"; then fallar_r "tras publicar, la relectura NO coincide:
${SAL}"; fi
  fi
  ok "$SAL"
  [[ "$(py igual "$WORK/cuerpo-flujo.json" "$WORK/vivo.json")" == igual ]] || fallar_r "al releer, el flujo vivo NO es igual a la versión enviada"
  ok "relectura: el flujo vivo es igual a la versión nueva y conserva la ruta del timbre"
  nota "respaldo previo (sin la ruta ni la clave del timbre; modo 600): ${WORK}/respaldo-vivo.json (bórrelo cuando termine)"
  exit 0
fi

# ======================================================================== CARGAR
# Igual que al recargar: una entrega nueva SIN --solo-rele no reemplaza un flujo solo relé por el completo.
if (( ! SOLO_RELE )) && [[ -n "$WF_ID" && "$(py lista_solo_rele "$WORK/flujos.json" "$ALIAS")" != no ]]; then
  falla "el flujo vivo es el de una línea que solo envía por el relé (sin «Enviar por Graph»): repita con --solo-rele. No se escribió nada."; exit 2
fi
echo "Entrega y tabla"
DESTINO=""
DIR="${XDG_RUNTIME_DIR:-}"
if [[ -z "$DIR" || ! -d "$DIR" || ! -O "$DIR" || "$(stat -c '%a' "$DIR" 2>/dev/null)" != "700" ]]; then
  falla "no hay un \$XDG_RUNTIME_DIR válido (del usuario y de modo 700) donde estaría la entrega"; exit 2
fi
DESTINO="$DIR/novuchat-salida-persona-${ALIAS}.json"
if ! SAL="$(py entrega "$DESTINO" "$ALIAS" "$N8N_BASE_URL" "$WORK/cuerpo-cred.json" "$WORK/path")"; then
  falla "${SAL:-entrega inválida}"; nota "la entrega la deja nube-salida-persona.sh --agregar-alias ${ALIAS} --aplicar"; exit 2
fi
ok "entrega válida (archivo propio de modo 600, alias y ruta coinciden; no se imprime nada)"
LOCAL="${CONFIG_LOCAL_MD:-CONFIGURACION.local.md}"
if ! SAL="$(py tabla "$LOCAL" "$ALIAS" "$SINSUFIJO" "$WORK/tabla.json" "$RELE_INERTE")"; then falla "${SAL}"; exit 2; fi
if (( RELE_INERTE )); then ok "tabla: phoneNumberId presente; el relé va INERTE (http://relay-inerte.invalid), canal graph afirmado por quien opera"
else ok "tabla: phoneNumberId y URL interna del relé presentes y con forma válida (no se imprimen)"; fi
echo "Plan"
if ! SAL="$(py plan "$FLUJO" "$WORK/flujos.json" "$WORK/credenciales.json" "$WORK/tabla.json" "$WORK/path" "$ALIAS" "$TIMBRE_ID" "$WORK/cuerpo-flujo.json" "$WORK/plan.json")"; then
  falla "el plan se aborta (no se escribió nada):"; echo "$SAL" >&2; exit 2
fi
echo "$SAL"
if [[ -n "$WF_ID" && "$WF_ACTIVO" == true ]]; then nota "el flujo ya está ACTIVO: se actualiza y conserva ese estado (n8n lo vuelve a registrar)"; fi
if (( ! APLICAR )); then
  hacer "crear o actualizar la credencial del timbre y el flujo del alias (inactivo si es nuevo)"
  hacer "borrar la entrega al terminar bien"
  echo; echo "Diagnóstico: 2 paso(s) pendiente(s); no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."
  exit 1
fi

FALLO_ENTREGA="la entrega se CONSERVÓ en ${DESTINO}: corrija la causa y vuelva a correr (es idempotente), o deshaga con --quitar --alias ${ALIAS}"
fallar() { falla "$1"; nota "$FALLO_ENTREGA"; nota "respaldo previo (sin la ruta ni la clave del timbre; modo 600): ${WORK}/respaldo-vivo.json"; exit 3; }

echo "Escritura"
if [[ -n "$TIMBRE_ID" ]]; then
  api PATCH "/credentials/${TIMBRE_ID}" "$WORK/cuerpo-cred.json"; exigir '200|201' "no pude actualizar la credencial del timbre" || fallar "falló la credencial"
  ok "credencial del timbre actualizada"
else
  api POST "/credentials" "$WORK/cuerpo-cred.json"; exigir '200|201' "no pude crear la credencial del timbre" || fallar "falló la credencial"
  py id "$WORK/rta.json" >/dev/null || fallar "n8n creó la credencial pero no devolvió su id"
  ok "credencial del timbre creada"
fi
leer_estado
if ! SAL="$(py buscar "$WORK/flujos.json" "$WORK/credenciales.json" "$ALIAS" "$WORK/plan.json")"; then fallar "estado ambiguo tras escribir la credencial"; fi
TIMBRE_ID="$(py campo "$WORK/plan.json" timbreId)"; WF_ID="$(py campo "$WORK/plan.json" wfId)"
[[ -n "$TIMBRE_ID" ]] || fallar "la credencial del timbre no aparece al releer"
if ! SAL="$(py plan "$FLUJO" "$WORK/flujos.json" "$WORK/credenciales.json" "$WORK/tabla.json" "$WORK/path" "$ALIAS" "$TIMBRE_ID" "$WORK/cuerpo-flujo.json" "$WORK/plan.json")"; then fallar "el plan final se aborta: ${SAL}"; fi
if [[ -n "$WF_ID" ]]; then
  api PUT "/workflows/${WF_ID}" "$WORK/cuerpo-flujo.json"; exigir '200|201' "no pude actualizar el flujo" || fallar "falló el flujo"
  ok "flujo actualizado"
else
  api POST "/workflows" "$WORK/cuerpo-flujo.json"; exigir '200|201' "no pude crear el flujo" || fallar "falló el flujo"
  WF_ID="$(py id "$WORK/rta.json")" || fallar "n8n creó el flujo pero no devolvió su id"
  ok "flujo creado (inactivo)"
fi
echo "Comprobación (relectura)"
api GET "/workflows/${WF_ID}"; exigir 200 "no pude releer el flujo" || fallar "falló la relectura"
cp "$WORK/rta.json" "$WORK/vivo.json"
ESPERADO="false"; [[ "$WF_ACTIVO" != true ]] || ESPERADO="true-borrador"
leer_estado
# Primero se verifica el BORRADOR recién guardado; solo si es correcto se publica (n8n 2.x separa
# borrador y publicada: el PUT de un flujo activo deja corriendo la versión vieja).
if ! SAL="$(py verificar "$WORK/vivo.json" "$WORK/path" "$ALIAS" "$ESPERADO" "$WORK/credenciales.json")"; then fallar "el borrador guardado NO coincide y NO se publicó, pero el cambio YA se subió a n8n: un Publish manual desde el editor lo publicaría roto; no lo publique, corrija y vuelva a correr (o use --quitar):
${SAL}"; fi
if [[ "$ESPERADO" == true-borrador ]]; then
  PUB="$(py publicada "$WORK/vivo.json")" || fallar "no puedo saber qué versión corre (n8n no mandó versionId/activeVersionId)"
  if [[ "$PUB" == no ]]; then
    nota "borrador verificado; la versión publicada va atrás: se publica la última"
    api POST "/workflows/${WF_ID}/activate"; exigir '200|201' "no pude publicar la última versión" || fallar "falló la publicación"
    api GET "/workflows/${WF_ID}"; exigir 200 "no pude releer el flujo" || fallar "falló la relectura"
    cp "$WORK/rta.json" "$WORK/vivo.json"
  fi
  if ! SAL="$(py verificar "$WORK/vivo.json" "$WORK/path" "$ALIAS" true "$WORK/credenciales.json")"; then fallar "tras publicar, la relectura NO coincide:
${SAL}"; fi
fi
ok "$SAL"
py buscar "$WORK/flujos.json" "$WORK/credenciales.json" "$ALIAS" "$WORK/plan3.json" >/dev/null || fallar "estado ambiguo al releer"
[[ -n "$(py campo "$WORK/plan3.json" timbreId)" ]] || fallar "la credencial del timbre no aparece al releer"
ok "la credencial del timbre existe (su valor no se puede leer por la API: se prueba en el ensayo)"

# Todo salió bien: la entrega ya cumplió su función. Se destruye.
if command -v shred >/dev/null 2>&1; then shred -u "$DESTINO" 2>/dev/null || rm -f "$DESTINO"; else rm -f "$DESTINO"; fi
if [[ -e "$DESTINO" ]]; then falla "no pude borrar la entrega: bórrela a mano (rm) antes de seguir"; exit 3; fi
ok "archivo de entrega destruido"
nota "el flujo queda como se describe arriba; activarlo es un paso aparte: --alias ${ALIAS} --activar --aplicar --confirmo produccion"
nota "respaldo previo (sin la ruta ni la clave del timbre; modo 600): ${WORK}/respaldo-vivo.json (bórrelo cuando el ensayo termine)"
exit 0
