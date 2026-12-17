#!/usr/bin/env bash
# Los pasos de NUBE de PRODUCCIÓN que necesita «Reiniciar un teléfono» de la consola de Plataforma (Function
# `reiniciarTelefono`), EN SECO por omisión, sin que el valor de la llave pase por la pantalla, el historial, un
# archivo del repositorio ni el modelo. Calcado de `nube-novutienda.sh`.
#
# POR QUÉ EXISTE. `reiniciarTelefono.ts` declara `defineSecret('REINICIO_N8N_API_KEY')`: la llave NUEVA de la API de n8n,
# solo para este reinicio (no es la de los demás procesos). `firebase deploy` lee los metadatos de cada secreto que una
# Function declara; la condición del rol `desplegadorSecretos` es por PREFIJO y el secreto debe caer en uno: `REINICIO_`
# (`admin/pruebas/plataforma/secretos-iam-prefijos.test.ts` lo exige). El mismo arreglo para staging:
# `preparar-staging.sh cuentas`. Andres autoriza; Claude opera.
#
#   ./scripts/nube-reinicio.sh
#       SECO: diagnóstico de los pasos 1 a 3; no escribe.
#   ./scripts/nube-reinicio.sh --aplicar --confirmo produccion
#       1. amplía en su lugar la condición «secretos-de-las-functions» de la cuenta de despliegue con el prefijo
#          EXACTO REINICIO_ (una cláusula `startsWith`, sin comodines; la cuenta sigue sin poder leer valores),
#          con set-iam-policy y el etag leído (si alguien cambió la política entretanto, falla en vez de pisarla);
#       2. crea REINICIO_N8N_API_KEY y le agrega una versión con el valor de la variable REINICIO_N8N_API_KEY de
#          `.env` (ignorado por git) del repositorio, pasado por `--data-file=-` SIN mostrarlo. Sin esa variable en
#          `.env`, el paso 2 no se hace y el script lo dice (nada se escribe con un valor vacío);
#       3. da roles/secretmanager.secretAccessor sobre el secreto a sa-functions.
#   ./scripts/nube-reinicio.sh --revertir-iam [--aplicar --confirmo produccion]
#       La vuelta atrás del paso 1: quita la cláusula REINICIO_ de la condición.
#       OJO: sin ella, el despliegue de la Function que declara el secreto vuelve a fallar.
#
# PENDIENTE (no lo hace este script): una callable nueva no nace invocable. Falta el servicio `reiniciartelefono` en la
# lista cerrada de `nube-visor.sh` (roles/run.invoker a allUsers solo sobre ese servicio). Y la regla de ciclo de vida
# del bucket que borra `respaldos-reinicio/` a los 7 días (`admin/storage-ciclo-de-vida-respaldos-reinicio.json`).
#
# UN DETALLE QUE IMPORTA. firebase-tools FIJA el número de versión del secreto al desplegar: una versión agregada
# después NO la ven las instancias hasta el próximo despliegue. Orden: pasos 1 a 3 -> desplegar la etiqueta.
#
# El proyecto: el quota_project_id de las credenciales de gcloud (CLOUDSDK_CONFIG, por omisión
# ~/.config/gcloud-novuchat-prod; cualquier otra CLOUDSDK_* se descarta), que es el de producción. Con --aplicar
# GCP_PROJECT_ID_PROD tiene que estar SIEMPRE y ser igual. El id NUNCA se imprime.
#
# RESPALDO Y TEMPORALES. Todo temporal vive en un directorio de modo 700 que se borra al salir; con --aplicar y un
# cambio de IAM queda el respaldo de la política anterior (se imprime la ruta).
#
# Salida: 0 nada que hacer, o escrito y comprobado · 1 el seco encontró algo pendiente · 2 uso o salvaguarda
# (nada escrito) · 3 error de ejecución.
#
# Contra producción: con el «sí» de Andres, seco primero (.github/DESPLIEGUE-FIREBASE.md).
set -euo pipefail
case "$-" in *x*) echo "✗ xtrace activo (bash -x o SHELLOPTS=xtrace): imprimiría el valor del secreto. No se escribió nada." >&2; exit 2 ;; esac
[[ "${SHELLOPTS:-}" != *xtrace* ]] || { echo "✗ SHELLOPTS=xtrace en el entorno: imprimiría el valor del secreto. No se escribió nada." >&2; exit 2; }
set +x
ESTE="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$ESTE")/.." || exit 1
RAIZ="$(pwd)"

ayuda() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$ESTE"; }

readonly PREFIJO="REINICIO_"
readonly SECRETO="REINICIO_N8N_API_KEY"

APLICAR=0; CONFIRMO=""; MODO="preparar"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --aplicar)        APLICAR=1; shift ;;
    --confirmo)       [[ $# -ge 2 ]] || { echo "✗ --confirmo necesita produccion" >&2; exit 2; }; CONFIRMO="$2"; shift 2 ;;
    --confirmo=*)     CONFIRMO="${1#*=}"; shift ;;
    --revertir-iam)   MODO="revertir"; shift ;;
    -h|--help)        ayuda; exit 0 ;;
    *) echo "✗ Opción desconocida (ver --help)" >&2; exit 2 ;;
  esac
done
if (( APLICAR )) && [[ "$CONFIRMO" != "produccion" ]]; then
  echo "✗ --aplicar exige --confirmo produccion (escrito a mano). No se escribió nada." >&2; exit 2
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

BASE_TMP="${TMPDIR:-/tmp}"
if [[ -n "${XDG_RUNTIME_DIR:-}" && -d "$XDG_RUNTIME_DIR" && -O "$XDG_RUNTIME_DIR" && "$(stat -c '%a' "$XDG_RUNTIME_DIR" 2>/dev/null)" == "700" ]]; then
  BASE_TMP="$XDG_RUNTIME_DIR"
fi
WORK="$(mktemp -d "$BASE_TMP/nube-reinicio.XXXXXX")"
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

secreto_existe() { gc secrets describe "$1" >/dev/null 2>"$ERR"; }
versiones_habilitadas() { gc secrets versions list "$1" --filter='state=ENABLED' --format='value(name)' 2>/dev/null | wc -l; }

tiene_accessor() { # <secreto>
  gc secrets get-iam-policy "$1" --format=json 2>/dev/null | python3 -I -c '
import json, sys
d = json.load(sys.stdin)
sys.exit(0 if any(b["role"] == "roles/secretmanager.secretAccessor" and "serviceAccount:" + sys.argv[1] in b["members"] for b in d.get("bindings", [])) else 1)' "$SA_FN"
}

# El valor de la llave sale de `.env` (ignorado por git) y NUNCA se imprime: va a una variable y de ahí a `--data-file=-`.
# Devuelve 0 con el valor en LLAVE; 1 si falta o no tiene forma de llave (16 a 400 caracteres, sin espacios ni comillas).
leer_llave() {
  LLAVE=""
  [[ -f "$RAIZ/.env" && ! -L "$RAIZ/.env" ]] || return 1
  local linea; linea="$(grep -m1 "^${SECRETO}=" "$RAIZ/.env" 2>/dev/null || true)"
  [[ -n "$linea" ]] || return 1
  LLAVE="${linea#*=}"
  LLAVE="${LLAVE%\"}"; LLAVE="${LLAVE#\"}"; LLAVE="${LLAVE%\'}"; LLAVE="${LLAVE#\'}"
  [[ "${#LLAVE}" -ge 16 && "${#LLAVE}" -le 400 && "$LLAVE" != *[[:space:]]* ]] || { LLAVE=""; return 1; }
}

mensaje_final() {
  if (( APLICAR )); then echo; echo "Hecho y comprobado por relectura. Si quiere, corra el diagnóstico de nuevo (sin --aplicar): todo tiene que salir en ✓."
  elif (( PENDIENTES )); then echo; echo "Diagnóstico: ${PENDIENTES} paso(s) pendiente(s); no se escribió nada. Con --aplicar --confirmo produccion se hace lo marcado «(haría)»."; exit 1
  else echo; echo "Diagnóstico: no falta nada."; fi
}

if [[ "$MODO" == preparar ]]; then
  echo "1. Condición de IAM de la cuenta de despliegue"
  paso_iam ampliar
  echo "2. El secreto"
  if secreto_existe "$SECRETO"; then
    ok "${SECRETO} existe ($(versiones_habilitadas "$SECRETO") versión habilitada)"
  else
    nota "${SECRETO} no existe"; PENDIENTES=$((PENDIENTES + 1))
    if leer_llave; then
      ok "la llave está en .env (no se muestra)"
      hacer "crear ${SECRETO} con una versión con ese valor (--data-file=-)"
      if (( APLICAR )); then
        gc secrets create "$SECRETO" --replication-policy=automatic >/dev/null 2>"$ERR" || { falla "no pude crear ${SECRETO}:"; sanear; exit 3; }
        printf '%s' "$LLAVE" | gc secrets versions add "$SECRETO" --data-file=- >/dev/null 2>"$ERR" \
          || { falla "no pude agregar la versión de ${SECRETO}:"; sanear; exit 3; }
        LLAVE=""
        ok "${SECRETO} creado con su versión"
      fi
    else
      falla "no hay en .env una variable ${SECRETO} con forma de llave: el paso 2 NO se hace (nada se escribe con un valor vacío)"
    fi
  fi
  echo "3. Acceso de sa-functions"
  if { (( APLICAR )) || secreto_existe "$SECRETO"; } && tiene_accessor "$SECRETO"; then
    ok "sa-functions puede leer ${SECRETO}"
  else
    nota "sa-functions no puede leer ${SECRETO}"; hacer "dar secretAccessor sobre ${SECRETO} a sa-functions"; PENDIENTES=$((PENDIENTES + 1))
    if (( APLICAR )); then
      gc secrets add-iam-policy-binding "$SECRETO" --member="serviceAccount:$SA_FN" --role=roles/secretmanager.secretAccessor >/dev/null 2>"$ERR" \
        || { falla "no pude dar el acceso a ${SECRETO}:"; sanear; exit 3; }
      ok "acceso a ${SECRETO} concedido"
    fi
  fi
  if (( APLICAR )); then
    echo "Comprobación (relectura)"
    comprobar_iam ampliar
    secreto_existe "$SECRETO" || { falla "al releer, ${SECRETO} no existe"; exit 3; }
    tiene_accessor "$SECRETO" || { falla "al releer, sa-functions NO puede leer ${SECRETO}"; exit 3; }
    ok "el secreto existe y sa-functions puede leerlo: escrito y comprobado"
  fi
  mensaje_final
  exit 0
fi

echo "Vuelta atrás del paso 1"
paso_iam quitar
if (( APLICAR )); then comprobar_iam quitar; fi
mensaje_final
exit 0
