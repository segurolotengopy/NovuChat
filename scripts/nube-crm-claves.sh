#!/usr/bin/env bash
# Los pasos de NUBE de PRODUCCIÓN de las claves del CRM externo (módulo `crm-externo`), EN SECO por
# omisión, sin que ningún valor pase por la pantalla, el historial, un argumento, un archivo del repositorio ni el modelo.
#
# El secreto es UNO: `CRM_SALIDA_CLAVES`, un JSON `{ "<keyId>": "<clave>" }`. La clave es la de WEBHOOK que el CRM
# generó para ESE comercio (firma HMAC de NovuChat hacia el CRM).
# El acceso del botón «Abrir CRM» va en el MISMO secreto, en `"acceso:<tenant>": { keyId, clave, portal }`, con su clave PROPIA de
# tickets. No es un secreto aparte a propósito: declarar uno que no existe hace fallar el despliegue de TODAS las Functions.
# `emitirEventoCrm`, `reconciliarEditoresCrm` y `abrirCrmExterno` declaran el secreto: sin él, el despliegue falla.
#
#   ./scripts/nube-crm-claves.sh [--aplicar --confirmo produccion]
#       ANTES de desplegar. 1) amplía la condición «secretos-de-las-functions» de la cuenta de despliegue con el
#       prefijo EXACTO CRM_SALIDA_; 2) crea el secreto con `{}` si falta; 3) secretAccessor para sa-functions.
#   ./scripts/nube-crm-claves.sh --agregar-key-id <keyId> [--aplicar --confirmo produccion] < archivo-con-la-clave
#       Agrega la entrada de un comercio, con la MISMA `keyId` que se le da al alta. La clave se PIDE: se lee de la entrada estándar si viene redirigida o por
#       tubería, o se pregunta sin eco si es una terminal. Nunca es un argumento. Si la `keyId` ya está, se niega.
#   ./scripts/nube-crm-claves.sh --quitar-key-id <keyId> [--aplicar --confirmo produccion]
#   cat archivo-con-la-clave-de-tickets archivo-con-el-enlace | \
#     ./scripts/nube-crm-claves.sh --agregar-acceso <tenant> --key-id-ticket <keyId> [--aplicar --confirmo produccion]
#       Agrega el acceso «Abrir CRM» de un comercio. Por la entrada estándar (o sin eco), en este orden: la clave de TICKETS que
#       generó el CRM (key_purpose «ticket», 32 caracteres o más) y el enlace privado completo (https://…/p/…). Se niega si la
#       clave o la keyId son de un webhook o de otro comercio, o si el comercio ya tiene acceso.
#   ./scripts/nube-crm-claves.sh --quitar-acceso <tenant> [--aplicar --confirmo produccion]
#
# Las Functions fijan la VERSIÓN del secreto al desplegarse: tras agregar o quitar una clave hay que REDESPLEGAR.
# Quitar una clave no destruye las versiones anteriores del secreto.
#
# El proyecto: el quota_project_id de las credenciales de gcloud (CLOUDSDK_CONFIG, por omisión
# ~/.config/gcloud-novuchat-prod). Con --aplicar, GCP_PROJECT_ID_PROD tiene que estar y coincidir. No se imprime.
#
# Salida: 0 nada que hacer, o escrito y comprobado · 1 el seco encontró algo pendiente · 2 uso o salvaguarda
# (nada escrito) · 3 error de ejecución · 4 otra corrida tiene el mapa tomado.
set +x   # nunca trazar, aunque se lo llame con `bash -x`: por aquí pasa la clave
set -euo pipefail
ESTE="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$ESTE")/.." || exit 1

ayuda() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$ESTE"; }

readonly SECRETO="CRM_SALIDA_CLAVES"
readonly PREFIJO="CRM_SALIDA_"

# ENTRADA: el nombre de la entrada del mapa, una keyId de webhook o `acceso:<tenant>`.
APLICAR=0; CONFIRMO=""; MODO="preparar"; ENTRADA=""; KEY_ID_TICKET=""
fijar_modo() { [[ "$MODO" == preparar ]] || { echo "✗ Un solo modo a la vez (agregar o quitar una keyId, o un acceso)" >&2; exit 2; }; MODO="$1"; }
while [[ $# -gt 0 ]]; do
  case "$1" in
    --aplicar)       APLICAR=1; shift ;;
    --confirmo)      [[ $# -ge 2 ]] || { echo "✗ --confirmo necesita produccion" >&2; exit 2; }; CONFIRMO="$2"; shift 2 ;;
    --agregar-key-id) fijar_modo agregar; [[ $# -ge 2 ]] || { echo "✗ --agregar-key-id necesita la keyId" >&2; exit 2; }; ENTRADA="$2"; shift 2 ;;
    --quitar-key-id)  fijar_modo quitar;  [[ $# -ge 2 ]] || { echo "✗ --quitar-key-id necesita la keyId" >&2; exit 2; }; ENTRADA="$2"; shift 2 ;;
    --agregar-acceso) fijar_modo agregar-acceso; [[ $# -ge 2 ]] || { echo "✗ --agregar-acceso necesita el comercio" >&2; exit 2; }; ENTRADA="$2"; shift 2 ;;
    --quitar-acceso)  fijar_modo quitar-acceso;  [[ $# -ge 2 ]] || { echo "✗ --quitar-acceso necesita el comercio" >&2; exit 2; }; ENTRADA="$2"; shift 2 ;;
    --key-id-ticket)  [[ $# -ge 2 ]] || { echo "✗ --key-id-ticket necesita la keyId de tickets" >&2; exit 2; }; KEY_ID_TICKET="$2"; shift 2 ;;
    -h|--help)       ayuda; exit 0 ;;
    *) echo "✗ Opción desconocida (ver --help). La clave NUNCA va como argumento." >&2; exit 2 ;;
  esac
done
if (( APLICAR )) && [[ "$CONFIRMO" != "produccion" ]]; then
  echo "✗ --aplicar exige --confirmo produccion (escrito a mano). No se escribió nada." >&2; exit 2
fi
case "$MODO" in
  agregar|quitar)
    [[ "$ENTRADA" =~ ^[A-Za-z0-9_-]{8,64}$ ]] || { echo "✗ keyId inválida (8 a 64 letras, dígitos, guion o guion bajo)" >&2; exit 2; } ;;
  agregar-acceso|quitar-acceso)
    [[ "$ENTRADA" =~ ^[a-z0-9][a-z0-9-]{2,59}$ ]] || { echo "✗ comercio inválido (minúsculas, dígitos y guiones, de 3 a 60)" >&2; exit 2; }
    [[ "$MODO" == quitar-acceso || ! "$ENTRADA" =~ ^ceami(-|$) ]] || { echo "✗ ese comercio está excluido del CRM" >&2; exit 2; }
    ENTRADA="acceso:$ENTRADA" ;;
esac
if [[ "$MODO" == agregar-acceso ]]; then
  [[ "$KEY_ID_TICKET" =~ ^[A-Za-z0-9_-]{3,80}$ ]] || { echo "✗ --agregar-acceso exige --key-id-ticket (3 a 80 letras, dígitos, guion o guion bajo)" >&2; exit 2; }
elif [[ -n "$KEY_ID_TICKET" ]]; then echo "✗ --key-id-ticket solo va con --agregar-acceso" >&2; exit 2; fi
if (( APLICAR )) && [[ "$MODO" != preparar ]]; then
  command -v flock >/dev/null 2>&1 || { echo "✗ Falta flock: no se escribió nada." >&2; exit 2; }
  if [[ -z "${XDG_RUNTIME_DIR:-}" || ! -d "$XDG_RUNTIME_DIR" || ! -O "$XDG_RUNTIME_DIR" || "$(stat -c '%a' "$XDG_RUNTIME_DIR" 2>/dev/null)" != "700" ]]; then
    echo "✗ El cerrojo del mapa exige un \$XDG_RUNTIME_DIR válido (del usuario y de modo 700). No se escribió nada." >&2; exit 2
  fi
  exec 9>"$XDG_RUNTIME_DIR/nube-crm-claves.cerrojo"
  flock -n 9 || { echo "✗ Otra corrida tiene el mapa tomado: no se espera ni se escribe (salida 4)." >&2; exit 4; }
fi

# --- El proyecto, sin imprimirlo ----------------------------------------------
if [[ -z "${CLOUDSDK_CONFIG:-}" && -z "${HOME:-}" ]]; then
  echo "✗ Sin CLOUDSDK_CONFIG ni HOME no sé dónde están las credenciales de gcloud" >&2; exit 2
fi
export CLOUDSDK_CONFIG="${CLOUDSDK_CONFIG:-$HOME/.config/gcloud-novuchat-prod}"
for v in "${!CLOUDSDK_@}"; do [[ $v == CLOUDSDK_CONFIG ]] || unset "$v"; done
ADC="$CLOUDSDK_CONFIG/application_default_credentials.json"
P=""
if [[ -r "$ADC" ]]; then
  P="$(grep -o '"quota_project_id": *"[^"]*"' "$ADC" 2>/dev/null | sed 's/.*"\([^"]*\)"$/\1/' | head -n 1 || true)"
fi
[[ -n "$P" ]] || { echo "✗ No encuentro el proyecto en las credenciales de gcloud (quota_project_id)" >&2; exit 2; }
[[ "$P" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || { echo "✗ El proyecto de las credenciales no tiene la forma de un id de Google Cloud" >&2; exit 2; }
if (( APLICAR )) && [[ -z "${GCP_PROJECT_ID_PROD:-}" ]]; then
  echo "✗ --aplicar exige GCP_PROJECT_ID_PROD en el entorno, igual al proyecto de las credenciales (doble llave). No se escribió nada." >&2; exit 2
fi
if [[ -n "${GCP_PROJECT_ID_PROD:-}" && "$GCP_PROJECT_ID_PROD" != "$P" ]]; then
  echo "✗ GCP_PROJECT_ID_PROD no coincide con el proyecto de las credenciales: no se sigue" >&2; exit 2
fi
if [[ -n "${GCP_PROJECT_ID_STAGING:-}" && "$GCP_PROJECT_ID_STAGING" == "$P" ]]; then
  echo "✗ GCP_PROJECT_ID_STAGING coincide con el proyecto de las credenciales (producción): no se sigue" >&2; exit 2
fi

V=$'\e[32m'; A=$'\e[33m'; R=$'\e[31m'; F=$'\e[0m'
ok()    { echo "  ${V}✓${F} $*"; }
nota()  { echo "  ${A}·${F} $*"; }
falla() { echo "  ${R}✗${F} $*" >&2; }
hacer() { if (( APLICAR )); then echo "  → $*"; else echo "  (haría) $*"; fi; }

# Directorio de trabajo de modo 700 (mktemp -d lo crea así): ahí van la política leída,
# los errores de gcloud y el respaldo. Se borra al salir; solo con --aplicar y un
# cambio de IAM se conserva el respaldo (CONSERVAR=1).
BASE_TMP="${TMPDIR:-/tmp}"
if [[ -n "${XDG_RUNTIME_DIR:-}" && -d "$XDG_RUNTIME_DIR" && -O "$XDG_RUNTIME_DIR" && "$(stat -c '%a' "$XDG_RUNTIME_DIR" 2>/dev/null)" == "700" ]]; then
  BASE_TMP="$XDG_RUNTIME_DIR"
fi
WORK="$(mktemp -d "$BASE_TMP/nube-crm-claves.XXXXXX")"
chmod 700 "$WORK"
ERR="$WORK/err"; TMP="$WORK/politica.json"; RESPALDO="$WORK/respaldo-politica.json"
: >"$ERR"; CONSERVAR=0
limpiar() {
  if (( CONSERVAR )); then find "$WORK" -mindepth 1 ! -name 'respaldo-politica.json' -delete 2>/dev/null || true
  else rm -rf "$WORK"; fi
}
trap limpiar EXIT

# Lo que gcloud dice al fallar puede traer el id, el número o una cuenta: se tapan.
sanear() {
  local t; t="$(cat "$ERR")"
  t="${t//"$P"/<proyecto>}"
  printf '%s\n' "$t" | sed -E 's/[0-9]{6,}/<número>/g; s/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/<cuenta>/g' \
    | head -c 2000 | head -n 4 | sed 's/^/      /' >&2 || true
}
gc() { gcloud --project "$P" --quiet "$@"; }

N="$(gc projects describe "$P" --format='value(projectNumber)' 2>"$ERR")" || { falla "no pude leer el número del proyecto:"; sanear; exit 3; }
[[ "$N" =~ ^[0-9]+$ ]] || { falla "el número del proyecto no tiene la forma esperada"; exit 3; }
SA_FN="sa-functions@${P}.iam.gserviceaccount.com"
SA_DEP="sa-deploy-prod@${P}.iam.gserviceaccount.com"

if (( APLICAR )); then ESTADO="APLICANDO"; else ESTADO="seco (no escribe)"; fi
echo "Entorno: produccion  ·  secreto ${SECRETO}  ·  modo ${MODO}  ·  ${ESTADO}"
(( ! APLICAR )) || nota "producción: solo con el «sí» de Andres, a cualquier hora, y después del seco"
echo

PENDIENTES=0

# --- La condición del rol desplegadorSecretos ----------------------------------
# <ampliar|quitar>: edita EN SU LUGAR la expresión del binding y la escribe con
# set-iam-policy con el etag leído (si alguien cambió la política entretanto, falla
# en vez de pisarla). El binding no se quita ni se vuelve a poner: no hay un instante
# sin permiso. Respaldo de la política anterior en un archivo de modo 600.
PY_IAM='
import json, sys
modo, ruta, n, sa, prefijo = sys.argv[1:6]
d = json.load(open(ruta)); miembro = "serviceAccount:" + sa
clausula = "resource.name.startsWith(\"projects/%s/secrets/%s\")" % (n, prefijo)
marca = "secrets/%s\"" % prefijo
for b in d.get("bindings", []):
    c = b.get("condition") or {}
    if b.get("role", "").endswith("/desplegadorSecretos") and miembro in b.get("members", []) and c.get("title") == "secretos-de-las-functions":
        if len(b["members"]) != 1:
            print("el binding con condición tiene más de un miembro"); sys.exit(3)
        e = c["expression"]
        if modo == "ampliar":
            if marca in e: sys.exit(0)
            c["expression"] = e + " || " + clausula
        else:
            if marca not in e: sys.exit(0)
            c["expression"] = e.replace(" || " + clausula, "")
            if marca in c["expression"]:
                print("la cláusula no tiene la forma esperada: no toco nada"); sys.exit(3)
        d["version"] = 3
        json.dump(d, open(ruta, "w"))
        sys.exit(10)
print("no encuentro el binding con condición de la cuenta de despliegue"); sys.exit(3)
'
paso_iam() { # <ampliar|quitar>
  local modo="$1" rc
  if ! gc projects get-iam-policy "$P" --format=json >"$TMP" 2>"$ERR"; then falla "no pude leer la política del proyecto:"; sanear; exit 3; fi
  if python3 -I -c "$PY_IAM" "$modo" "$TMP" "$N" "$SA_DEP" "$PREFIJO" >"$WORK/py" 2>&1; then rc=0; else rc=$?; fi
  if [[ -s "$WORK/py" ]]; then falla "$(cat "$WORK/py")"; fi
  case "$rc" in
    0) if [[ "$modo" == ampliar ]]; then ok "la condición de la cuenta de despliegue ya cubre ${PREFIJO}"
       else ok "la condición no tiene la cláusula ${PREFIJO}: nada que quitar"; fi ;;
    10) PENDIENTES=$((PENDIENTES + 1))
        if [[ "$modo" == ampliar ]]; then nota "la condición no cubre ${PREFIJO}"; hacer "agregar a la condición: || startsWith(\"projects/<número>/secrets/${PREFIJO}\")"
        else nota "la condición cubre ${PREFIJO}"; hacer "quitar de la condición la cláusula de ${PREFIJO}"; fi
        if (( APLICAR )); then
          # El respaldo es la política LEÍDA (TMP ya trae la edición): se vuelve a leer sin tocar.
          gc projects get-iam-policy "$P" --format=json >"$RESPALDO" 2>"$ERR" || { falla "no pude guardar el respaldo:"; sanear; exit 3; }
          chmod 600 "$RESPALDO"
          gc projects set-iam-policy "$P" "$TMP" >/dev/null 2>"$ERR" || { falla "set-iam-policy falló (¿cambió la política entretanto? el etag lo impide):"; sanear; exit 3; }
          CONSERVAR=1   # solo tras el éxito: si set-iam-policy falla, nada cambió y no se deja respaldo
          ok "política del proyecto actualizada"
          nota "respaldo de la política anterior (identidades y roles, sin secretos; modo 600): ${RESPALDO}"
          nota "bórrelo (rm -rf del directorio que lo contiene) cuando la comprobación final salga en ✓"
        fi ;;
    *) exit 3 ;;
  esac
}

# Relee y confirma lo escrito. <ampliar|quitar>: el estado final que debe tener la condición.
comprobar_iam() {
  local modo="$1" rc
  gc projects get-iam-policy "$P" --format=json >"$WORK/relectura.json" 2>"$ERR" || { falla "no pude releer la política:"; sanear; exit 3; }
  if python3 -I -c "$PY_IAM" "$modo" "$WORK/relectura.json" "$N" "$SA_DEP" "$PREFIJO" >/dev/null 2>&1; then rc=0; else rc=$?; fi
  (( rc == 0 )) || { falla "al releer, la condición NO quedó como se pidió"; exit 3; }
  ok "relectura: la condición quedó como se pidió"
}

secreto_existe() { gc secrets describe "$SECRETO" >/dev/null 2>"$ERR"; }
versiones_habilitadas() { gc secrets versions list "$SECRETO" --filter='state=ENABLED' --format='value(name)' 2>/dev/null | wc -l; }

tiene_accessor() {
  gc secrets get-iam-policy "$SECRETO" --format=json 2>/dev/null | python3 -I -c '
import json, sys
d = json.load(sys.stdin)
sys.exit(0 if any(b["role"] == "roles/secretmanager.secretAccessor" and "serviceAccount:" + sys.argv[1] in b["members"] for b in d.get("bindings", [])) else 1)' "$SA_FN"
}

mensaje_final() {
  if (( APLICAR )); then echo; echo "Hecho y comprobado por relectura. Si quiere, corra el diagnóstico de nuevo (sin --aplicar): todo tiene que salir en ✓."
  elif (( PENDIENTES )); then echo; echo "Diagnóstico: ${PENDIENTES} paso(s) pendiente(s); no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."; exit 1
  else echo; echo "Diagnóstico: no falta nada."; fi
}

# --- Preparar ------------------------------------------------------------------
if [[ "$MODO" == preparar ]]; then
  echo "1. Condición de IAM de la cuenta de despliegue"
  paso_iam ampliar
  echo "2. El secreto ${SECRETO}"
  if secreto_existe; then
    ok "existe (${SECRETO}: $(versiones_habilitadas) versión habilitada)"
  else
    nota "no existe"; hacer "crear ${SECRETO} con el valor {} (ninguna clave = no se envía nada)"; PENDIENTES=$((PENDIENTES + 1))
    if (( APLICAR )); then
      printf '{}' | gc secrets create "$SECRETO" --replication-policy=automatic --data-file=- >/dev/null 2>"$ERR" \
        || { falla "no pude crear el secreto:"; sanear; exit 3; }
      ok "creado"
    fi
  fi
  echo "3. Acceso de sa-functions"
  if { (( APLICAR )) || secreto_existe; } && tiene_accessor; then
    ok "sa-functions puede leer ${SECRETO}"
  else
    nota "sa-functions no puede leer ${SECRETO}"; hacer "dar secretAccessor sobre ${SECRETO} a sa-functions"; PENDIENTES=$((PENDIENTES + 1))
    if (( APLICAR )); then
      gc secrets add-iam-policy-binding "$SECRETO" --member="serviceAccount:$SA_FN" --role=roles/secretmanager.secretAccessor >/dev/null 2>"$ERR" \
        || { falla "no pude dar el acceso:"; sanear; exit 3; }
      ok "acceso concedido"
    fi
  fi
  if (( APLICAR )); then
    comprobar_iam ampliar
    secreto_existe || { falla "al releer, ${SECRETO} no existe"; exit 3; }
    tiene_accessor || { falla "al releer, sa-functions NO puede leer ${SECRETO}"; exit 3; }
    ok "escrito y comprobado"
  fi
  mensaje_final
  exit 0
fi

# --- Agregar o quitar la clave o el acceso de un comercio --------------------------
secreto_existe || { falla "${SECRETO} no existe: corra primero sin opciones"; exit 3; }
leer_mapa() { gc secrets versions access latest --secret "$SECRETO" 2>"$ERR"; }

# El mapa entra por la entrada estándar; lo secreto, por el descriptor 3. Nunca por argumentos.
PY_MAPA='
import json, os, re, sys
modo, entrada, kid_ticket = sys.argv[1:4]
try:
    mapa = json.loads(sys.stdin.read())
except Exception:
    sys.exit(5)
if not isinstance(mapa, dict):
    sys.exit(5)
accesos = [v for v in mapa.values() if isinstance(v, dict)]
if modo == "ver":
    print(("presente" if entrada in mapa else "ausente") + " " + str(len(mapa) - len(accesos)) + " " + str(len(accesos))); sys.exit(0)
usadas = [v for v in mapa.values() if isinstance(v, str)] + [a.get("clave") for a in accesos]
if modo == "agregar":
    clave = os.fdopen(3).read().strip()
    if not re.fullmatch(r"[\x21-\x7e]{16,256}", clave):
        sys.exit(7)
    if entrada in mapa:
        sys.exit(4)
    if clave == entrada:
        sys.exit(9)
    if clave in usadas or entrada in [a.get("keyId") for a in accesos]:
        sys.exit(8)
    mapa[entrada] = clave
elif modo == "agregar-acceso":
    lineas = [l.strip() for l in os.fdopen(3).read().split("\n") if l.strip()]
    if len(lineas) != 2:
        sys.exit(10)
    clave, enlace = lineas
    if not re.fullmatch(r"[\x21-\x7e]{32,256}", clave) or "://" in clave:
        sys.exit(7)
    m = re.fullmatch(r"https://[A-Za-z0-9.-]+/p/([A-Za-z0-9_-]{24,128})/?", enlace)
    if not m:
        sys.exit(10)
    if entrada in mapa:
        sys.exit(4)
    if clave == kid_ticket:
        sys.exit(9)
    if clave in usadas or kid_ticket in mapa or any(a.get("keyId") == kid_ticket or a.get("portal") == m.group(1) for a in accesos):
        sys.exit(8)
    mapa[entrada] = {"keyId": kid_ticket, "clave": clave, "portal": m.group(1)}
else:
    if entrada not in mapa:
        sys.exit(6)
    del mapa[entrada]
sys.stdout.write(json.dumps(mapa, separators=(",", ":")))
'

if ! VISTO="$(leer_mapa | python3 -I -c "$PY_MAPA" ver "$ENTRADA" "")"; then
  falla "no pude leer o entender la versión vigente de ${SECRETO} (tiene que ser un objeto JSON)"; sanear; exit 3
fi
read -r ESTA CUANTOS ACCESOS <<<"$VISTO"
echo "El mapa vigente tiene ${CUANTOS} clave(s) de webhook y ${ACCESOS} acceso(s) «Abrir CRM»; lo pedido está ${ESTA}."

if [[ "$MODO" == agregar* && "$ESTA" == presente ]]; then
  falla "eso ya está: no se cambia en silencio. Quítelo primero (--quitar-key-id o --quitar-acceso) si es lo que quiere."; exit 3
fi
if [[ "$MODO" == quitar* && "$ESTA" == ausente ]]; then ok "no está en el mapa: nada que quitar"; exit 0; fi

case "$MODO" in
  agregar)        hacer "pedir la clave de webhook del comercio y escribir una versión nueva de ${SECRETO} con esa keyId" ;;
  agregar-acceso) hacer "pedir la clave de tickets y el enlace privado del comercio, y escribir una versión nueva de ${SECRETO} con su acceso" ;;
  *)              hacer "escribir una versión nueva de ${SECRETO} sin esa entrada" ;;
esac
PENDIENTES=$((PENDIENTES + 1))
if (( ! APLICAR )); then mensaje_final; exit 0; fi

# <mensaje>: lee una línea a DATO, sin eco si es una terminal.
DATO=""
pedir_dato() {
  if [[ -t 0 ]]; then IFS= read -r -s -p "$1: " DATO; echo
  else IFS= read -r DATO || true; fi
}
CLAVE=""
if [[ "$MODO" == agregar ]]; then
  pedir_dato "Clave de WEBHOOK del comercio (no la del ticket «Abrir CRM»)"; CLAVE="$DATO"
elif [[ "$MODO" == agregar-acceso ]]; then
  pedir_dato "Clave de TICKETS del comercio (no la de webhook)"; CLAVE="$DATO"
  pedir_dato "Enlace privado completo del comercio (https://…/p/…)"; CLAVE="$CLAVE"$'\n'"$DATO"
fi
DATO=""
if NUEVO="$(leer_mapa | python3 -I -c "$PY_MAPA" "$MODO" "$ENTRADA" "$KEY_ID_TICKET" 3< <(printf '%s' "$CLAVE"))"; then rc=0; else rc=$?; fi
CLAVE=""
case "$rc" in
  0) ;;
  7) falla "la clave no tiene la forma esperada (caracteres visibles, sin espacios; de 16 a 256 la de webhook y de 32 a 256 la de tickets): no se escribió nada"; exit 2 ;;
  8) falla "esa clave, esa keyId o ese enlace ya se usa (cada comercio tiene los suyos, y la clave de webhook no sirve para tickets): no se escribió nada"; exit 2 ;;
  9) falla "la clave no puede ser igual a la keyId (la keyId no es secreta): no se escribió nada"; exit 2 ;;
  10) falla "se esperan dos líneas: la clave de tickets y el enlace privado completo (https://…/p/…): no se escribió nada"; exit 2 ;;
  *) falla "no se pudo preparar el mapa nuevo: no se escribió nada"; exit 3 ;;
esac
if ! printf '%s' "$NUEVO" | gc secrets versions add "$SECRETO" --data-file=- >/dev/null 2>"$ERR"; then
  NUEVO=""; falla "gcloud no pudo agregar la versión:"; sanear; exit 3
fi
NUEVO=""
ESPERADO=presente; [[ "$MODO" == agregar* ]] || ESPERADO=ausente
leer_mapa | python3 -I -c "$PY_MAPA" ver "$ENTRADA" "" | grep -q "^${ESPERADO} " || { falla "al releer, el mapa no quedó como se pidió"; exit 3; }
ok "versión nueva de ${SECRETO}; relectura confirmada"
nota "hay que REDESPLEGAR las Functions que declaran el secreto: hasta entonces ven la versión anterior"
