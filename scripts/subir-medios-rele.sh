#!/usr/bin/env bash
# Sube los PDF de una carpeta a Meta POR EL RELÉ, pasando por n8n. SECO por omisión.
#
# POR QUÉ EXISTE. El relé del receptor solo responde dentro de la red de Docker de la VM de
# n8n: ni esta máquina ni internet llegan, y los PDF no se versionan ni se hospedan en
# público. Este script crea en n8n, por la API, un flujo TEMPORAL (Flujos/subir-medios-rele.json)
# con su credencial de webhook, le manda los PDF de a uno y SIEMPRE los desactiva y borra al
# terminar, también si algo falla. No envía mensajes (0 por conversación).
#
#   ./scripts/subir-medios-rele.sh --env <archivo .env del cliente> --alias <alias> --carpeta <dir> [--numero-de-tabla] [--termina-en <4 dígitos>] [--aplicar]
#
# --numero-de-tabla: ignora WA_PHONE_ID de --env y toma el phone_number_id de la fila del alias en la tabla.
# --termina-en: se niega si el phone_number_id no termina en esos 4 dígitos (cotejo de la línea sin mostrarla).
# RELE_URL_INTERNA y RELE_BASES_PERMITIDAS pueden venir también del entorno del proceso; si están en --env, manda --env.
#
# Seco: no toca la red. Valida los PDF (firma %PDF-, hasta 16 MiB, nombre simple) y los datos,
# y dice qué subiría y qué crearía. Con --aplicar:
#   1. exige que exista UNA credencial «AAB1 envío · <alias>» (Header Auth) en n8n: no la crea ni la toca;
#   2. crea la credencial «Subida de medios (temporal <alias>)» con una clave aleatoria que no se
#      imprime, crea el flujo temporal con una ruta aleatoria que tampoco se imprime y lo activa;
#      si quedaron restos de una corrida anterior con esos nombres exactos, los borra antes;
#   3. sube los PDF de a uno, con `Idempotency-Key` propia de la corrida y del sha256 (repetir la corrida
#      SUBE DE NUEVO y gasta cupo: 100 subidas por día);
#   4. anota nombre → id de medio y fecha en <carpeta>/subida-medios-<alias>.local.json (ignorado por git);
#   5. desactiva y borra el flujo y la credencial temporales.
# Los ids de medio de Meta vencen a los 30 días: no hay renovación automática.
#
# DE --env SOLO SE LEEN (no se ejecuta el archivo): N8N_BASE_URL, N8N_API_KEY, WA_PHONE_ID,
# RELE_URL_INTERNA y RELE_BASES_PERMITIDAS (obligatoria: la base exacta del relé). Si falta
# WA_PHONE_ID o RELE_URL_INTERNA se toman de la tabla (CONFIGURACION.local.md o CONFIG_LOCAL_MD):
# `REEMPLAZAR_PHONE_NUMBER_ID_<ALIAS>` y `REEMPLAZAR_URL_INTERNA_DEL_RELE_<ALIAS>` (o sin sufijo).
#
# QUÉ NUNCA HACE: imprimir la clave de la API, la clave o la ruta del webhook, la URL del relé,
# el phone_number_id ni un id de n8n; crear o modificar la credencial del relé; enviar mensajes.
#
# Salida: 0 hecho (o seco correcto) · 2 uso o validación previa (nada escrito) · 3 error de
# ejecución (puede haber subidas hechas: ver el archivo de salida) o limpieza incompleta.
set -euo pipefail
ESTE="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
RAIZ="$(dirname "$(dirname "$ESTE")")"
ORIGEN="$PWD"

ayuda() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$ESTE"; }
morir() { echo "✗ $*" >&2; exit 2; }

APLICAR=0; ALIAS=""; ENV_FILE=""; CARPETA=""; TERMINA=""; TERMINA_DADA=0; NUMERO_DE_TABLA=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --alias)   [[ $# -ge 2 ]] || morir "--alias necesita el alias"; ALIAS="$2"; shift 2 ;;
    --env)     [[ $# -ge 2 ]] || morir "--env necesita un archivo"; ENV_FILE="$2"; shift 2 ;;
    --carpeta) [[ $# -ge 2 ]] || morir "--carpeta necesita un directorio"; CARPETA="$2"; shift 2 ;;
    --termina-en) [[ $# -ge 2 ]] || morir "--termina-en necesita los últimos 4 dígitos"; TERMINA="$2"; TERMINA_DADA=1; shift 2 ;;
    --numero-de-tabla) NUMERO_DE_TABLA=1; shift ;;
    --aplicar) APLICAR=1; shift ;;
    -h|--help) ayuda; exit 0 ;;
    *) morir "Opción desconocida (ver --help)" ;;
  esac
done
[[ "$ALIAS" =~ ^[A-Za-z][A-Za-z0-9]{1,29}$ ]] || morir "--alias inválido o ausente (letras y dígitos, de 2 a 30, empieza con letra)"
(( ! TERMINA_DADA )) || [[ "$TERMINA" =~ ^[0-9]{4}$ ]] || morir "--termina-en son exactamente 4 dígitos"
[[ -n "$ENV_FILE" && -f "$ENV_FILE" ]] || morir "--env ausente o no existe el archivo"
[[ -n "$CARPETA" && -d "$CARPETA" ]] || morir "--carpeta ausente o no es un directorio"
CARPETA="$(cd "$CARPETA" && pwd)"
[[ "$ENV_FILE" == /* ]] || ENV_FILE="$ORIGEN/$ENV_FILE"
LOCAL_MD="${CONFIG_LOCAL_MD:-$RAIZ/CONFIGURACION.local.md}"
[[ "$LOCAL_MD" == /* ]] || LOCAL_MD="$ORIGEN/$LOCAL_MD"
FLUJO="$RAIZ/Flujos/subir-medios-rele.json"
SALIDA="$CARPETA/subida-medios-${ALIAS}.local.json"
CRED_RELE="AAB1 envío · ${ALIAS}"
CRED_WEBHOOK="Subida de medios (temporal ${ALIAS})"
NOMBRE_FLUJO="NovuChat — Subir medios al relé (temporal ${ALIAS})"

if (( APLICAR )); then
  [[ -O "$ENV_FILE" ]] || morir "El archivo de --env no es del usuario: con --aplicar se niega"
  MODO_ENV="$(stat -c '%a' "$ENV_FILE")"
  (( (8#$MODO_ENV & 8#077) == 0 )) || morir "El archivo de --env tiene permisos de más (debe ser modo 600)"
  [[ -n "${XDG_RUNTIME_DIR:-}" && -d "$XDG_RUNTIME_DIR" && -O "$XDG_RUNTIME_DIR" && "$(stat -c '%a' "$XDG_RUNTIME_DIR")" == "700" ]] \
    || morir "--aplicar exige un \$XDG_RUNTIME_DIR válido (del usuario y de modo 700): ahí van las claves temporales"
fi

valor_env() { grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r' || true; }
N8N_BASE_URL="$(valor_env N8N_BASE_URL)"
# La clave se filtra al leerla y se comprueba con «:» (un builtin): nunca es argumento de un comando.
N8N_API_KEY="$(valor_env N8N_API_KEY | grep -E '^[A-Za-z0-9._-]+$' || true)"
[[ "$N8N_BASE_URL" =~ ^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{2,5})?$ ]] \
  || morir "N8N_BASE_URL (en --env) tiene que ser https://<host> sin ruta, sin barra final ni usuario"
: "${N8N_API_KEY:?falta en --env, o tiene caracteres no esperados}"

# --- Directorio de trabajo de modo 700 (en memoria con --aplicar) --------------------
BASE_TMP="${TMPDIR:-/tmp}"
if (( APLICAR )); then BASE_TMP="$XDG_RUNTIME_DIR"; fi
umask 077
WORK="$(mktemp -d "$BASE_TMP/subir-medios-rele.XXXXXX")"
mkdir "$WORK/pdf"

# Banderas de lo creado en n8n: la limpieza las mira.
WF_INTENTADO=0; CRED_INTENTADA=0; WF_ID=""; CRED_ID=""; CODIGO=000

api() { # <método> <ruta> [archivo-cuerpo]; la clave va por stdin, nunca por argumentos
  local m="$1" r="$2" b="${3:-}" espera=60
  [[ "$m" == GET && "$r" == /workflows\?* ]] && espera=300
  local args=(-q -sS --max-time "$espera" --proto '=https' -o "$WORK/rta.json" -w '%{http_code}' -X "$m" -H @-)
  [[ -z "$b" ]] || args+=(-H "Content-Type: application/json" --data-binary "@$b")
  : >"$WORK/rta.json"
  CODIGO="$(curl "${args[@]}" "${N8N_BASE_URL}/api/v1${r}" 2>"$WORK/err" <<<"X-N8N-API-KEY: ${N8N_API_KEY}")" || CODIGO=000
}

py() { python3 -I "$WORK/lib.py" "$@"; }

borrar_flujo() { # <id>
  api POST "/workflows/$1/deactivate"
  api DELETE "/workflows/$1"
  [[ "$CODIGO" =~ ^(200|204|404)$ ]]
}
borrar_credencial() { # <id>
  api DELETE "/credentials/$1"
  [[ "$CODIGO" =~ ^(200|204|404)$ ]]
}
# Borra por NOMBRE EXACTO todo flujo y credencial temporales del alias.
borrar_por_nombre() { # <flujos|credenciales>
  local ruta nombre i fallo=0
  if [[ "$1" == flujos ]]; then ruta="/workflows?limit=250"; nombre="$NOMBRE_FLUJO"; else ruta="/credentials?limit=250"; nombre="$CRED_WEBHOOK"; fi
  api GET "$ruta"
  [[ "$CODIGO" == 200 ]] || return 1
  py ids "$WORK/rta.json" "$nombre" >"$WORK/ids" || return 1
  while IFS= read -r i; do
    [[ -n "$i" ]] || continue
    if [[ "$1" == flujos ]]; then borrar_flujo "$i" || { fallo=1; continue; }; else borrar_credencial "$i" || { fallo=1; continue; }; fi
    echo "  · borrado un resto temporal anterior de ${1}"
  done <"$WORK/ids"
  return $fallo
}
# ¿Quedó algo con el nombre temporal exacto? Se relee la lista: un 404 ajeno (del proxy) no cuenta como borrado.
# shellcheck disable=SC2329  # la invoca terminar, por el trap EXIT
queda_algo() { # <flujos|credenciales>
  local ruta nombre
  if [[ "$1" == flujos ]]; then ruta="/workflows?limit=250"; nombre="$NOMBRE_FLUJO"; else ruta="/credentials?limit=250"; nombre="$CRED_WEBHOOK"; fi
  api GET "$ruta"
  [[ "$CODIGO" == 200 ]] || return 0
  py ids "$WORK/rta.json" "$nombre" >"$WORK/ids" || return 0
  [[ -s "$WORK/ids" ]]
}

# shellcheck disable=SC2329  # se invoca por el trap EXIT
terminar() {
  local rc=$? fallo=0
  set +e
  trap '' INT TERM HUP PIPE
  if (( WF_INTENTADO )); then
    if [[ -n "$WF_ID" ]]; then borrar_flujo "$WF_ID" || fallo=1; else borrar_por_nombre flujos || fallo=1; fi
    if (( ! fallo )) && queda_algo flujos; then fallo=1; fi
    if (( ! fallo )); then echo "  ✓ flujo temporal desactivado y borrado (comprobado releyendo la lista)"; fi
  fi
  if (( CRED_INTENTADA )); then
    local fallo_cred=0
    if [[ -n "$CRED_ID" ]]; then borrar_credencial "$CRED_ID" || fallo_cred=1; else borrar_por_nombre credenciales || fallo_cred=1; fi
    if (( ! fallo_cred )) && queda_algo credenciales; then fallo_cred=1; fi
    if (( fallo_cred )); then fallo=1; else echo "  ✓ credencial temporal borrada (comprobado releyendo la lista)"; fi
  fi
  rm -rf "$WORK"
  if (( fallo )); then
    echo "✗ LIMPIEZA INCOMPLETA: en n8n puede quedar «${NOMBRE_FLUJO}» o «${CRED_WEBHOOK}». Vuelva a correr con --aplicar (borra los restos) antes de dar esto por cerrado." >&2
    rc=3
  fi
  exit "$rc"
}
trap terminar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
trap 'exit 141' PIPE

cat >"$WORK/lib.py" <<'PY'
import datetime, hashlib, json, os, re, secrets, shutil, stat, sys, unicodedata, uuid

MAXIMO = 16 * 1024 * 1024
RE_ID_N8N = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
RE_MEDIO = re.compile(r"^[0-9]{1,30}$")


def salir(cod, msg=""):
    if msg:
        print(msg)
    sys.exit(cod)


def cargar(ruta):
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def escribir_600(ruta, texto):
    fd = os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(texto)


def nombre_valido(n):
    if len(n) > 120 or n.startswith((".", "-", " ")) or n.endswith(" ") or not n.lower().endswith(".pdf"):
        return False
    return all(c in " ._-(),+&'" or unicodedata.category(c)[0] in "LN" or unicodedata.category(c) == "Mn" for c in n)


def cmd_pdfs(carpeta, salida_propia, destino):
    """Valida TODO lo que hay en la carpeta y copia cada PDF a `destino` (lo que se sube es lo que se validó)."""
    errores, lista = [], []
    for n in sorted(os.listdir(carpeta)):
        ruta = os.path.join(carpeta, n)
        if n == os.path.basename(salida_propia):
            continue
        visible = n if nombre_valido(n) else repr(n)
        st = os.lstat(ruta)
        if not stat.S_ISREG(st.st_mode):
            errores.append("%s: no es un archivo común (carpeta o enlace)" % visible)
            continue
        if not nombre_valido(n):
            errores.append("%s: nombre no admitido (letras, dígitos, espacios y ._-(),+&' ; termina en .pdf)" % visible)
            continue
        if st.st_size > MAXIMO:
            errores.append("%s: supera los 16 MiB" % visible)
            continue
        with open(ruta, "rb") as f:
            datos = f.read(MAXIMO + 1)
        if len(datos) > MAXIMO or not datos.startswith(b"%PDF-"):
            errores.append("%s: no es un PDF (firma %%PDF-) o supera los 16 MiB" % visible)
            continue
        copia = os.path.join(destino, "%03d.pdf" % len(lista))
        with open(copia, "wb") as f:
            f.write(datos)
        lista.append({"nombre": n, "bytes": len(datos), "sha256": hashlib.sha256(datos).hexdigest(), "copia": copia})
    if errores:
        salir(4, "\n".join("    " + e for e in errores))
    if not lista:
        salir(4, "    la carpeta no tiene ningún PDF")
    escribir_600(os.path.join(destino, "lista.json"), json.dumps(lista, ensure_ascii=False))
    for x in lista:
        print("    %s · %d bytes · PDF" % (x["nombre"], x["bytes"]))
    print("    total: %d archivo(s)" % len(lista))


def cmd_item(lista_f, i, campo):
    lista = cargar(lista_f)
    print(len(lista) if campo == "total" else lista[int(i)][campo])


def fila_de_tabla(local, clave):
    try:
        lineas = open(local, encoding="utf-8").read().splitlines()
    except OSError:
        return ""
    fila = re.compile(r"^\|\s*`(REEMPLAZAR_[^`]*)`\s*\|([^|]*)\|")
    for l in lineas:
        m = fila.match(l)
        if m and m.group(1) == clave and "pendiente" not in l.lower():
            return m.group(2).strip().strip("`").strip()
    return ""


def base_del_rele(base, permitidas_crudo):
    """Las mismas reglas que scripts/preparar-import.sh para RELE_URL_INTERNA. Devuelve el motivo de rechazo o None."""
    m = re.fullmatch(r"(https?)://([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*)(?::(\d{1,5}))?", base)
    if not m:
        return "no es una base «http(s)://host[:puerto]» (sin ruta, sin barra final, sin credenciales)"
    esquema, host, puerto = m.group(1), m.group(2).lower(), m.group(3)
    partes = host.split(".")
    canonica = len(partes) == 4 and all(re.fullmatch(r"0|[1-9]\d{0,2}", p) and int(p) <= 255 for p in partes)
    o = [int(p) for p in partes] if canonica else []
    privada = canonica and (o[0] in (10, 127) or (o[0] == 192 and o[1] == 168) or (o[0] == 172 and 16 <= o[1] <= 31))
    interno = (len(partes) == 1 and re.fullmatch(r"[a-z][a-z0-9-]*", host) is not None) or host == "localhost" \
        or host.endswith((".internal", ".local", ".localhost")) or privada
    permitidas = [x.strip().lower() for x in permitidas_crudo.split(",") if x.strip()]
    if puerto is not None and not 1 <= int(puerto) <= 65535:
        return "el puerto no es válido"
    if host.startswith(("metadata", "instance-data")) or ".metadata." in host:
        return "el host parece el servicio de metadatos de la nube"
    if re.fullmatch(r"\d+|0x[0-9a-f]+", partes[-1]) and not canonica:
        return "el host es una IP disfrazada o que no está en forma canónica"
    if canonica and (o[0] == 0 or (o[0] == 169 and o[1] == 254) or o[0] >= 224):
        return "el host es link-local, 0.0.0.0/8, multicast o reservado"
    if not permitidas:
        return "exige RELE_BASES_PERMITIDAS en --env (la base exacta del relé)"
    if "%s://%s%s" % (esquema, host, ":" + puerto if puerto else "") not in permitidas:
        return "la base no está (exacta) en RELE_BASES_PERMITIDAS"
    if esquema == "http" and not interno:
        return "http:// solo se admite para un host interno"
    return None


def cmd_datos(local, alias, salida):
    numero = os.environ.get("SM_NUMERO") or fila_de_tabla(local, "REEMPLAZAR_PHONE_NUMBER_ID_" + alias.upper())
    base = os.environ.get("SM_RELE") or fila_de_tabla(local, "REEMPLAZAR_URL_INTERNA_DEL_RELE_" + alias.upper()) \
        or fila_de_tabla(local, "REEMPLAZAR_URL_INTERNA_DEL_RELE")
    if not re.fullmatch(r"[0-9]{8,20}", numero):
        salir(4, "falta el phone_number_id (WA_PHONE_ID en --env, o la fila del alias en la tabla) o no son 8 a 20 dígitos")
    termina = os.environ.get("SM_TERMINA", "")
    if termina and not numero.endswith(termina):
        salir(4, "el phone_number_id no termina en los 4 dígitos dados con --termina-en: no es la línea esperada")
    if not base:
        salir(4, "falta la URL interna del relé (RELE_URL_INTERNA en --env, o la fila de la tabla)")
    motivo = base_del_rele(base, os.environ.get("SM_PERMITIDAS", ""))
    if motivo:
        salir(4, "RELE_URL_INTERNA: " + motivo)
    escribir_600(salida, json.dumps({"numero": numero, "rele": base}))


def cmd_lista(archivo):
    try:
        d = cargar(archivo)
    except Exception:
        salir(4, "n8n no respondió con JSON")
    if not isinstance(d, dict) or not isinstance(d.get("data"), list) or d.get("nextCursor"):
        salir(4, "n8n no entregó la lista entera")


def cmd_ids(archivo, nombre):
    cmd_lista(archivo)
    for x in cargar(archivo)["data"]:
        if x.get("name") == nombre and RE_ID_N8N.match(str(x.get("id", ""))):
            print(x["id"])


def cmd_rele(archivo, nombre):
    """El id de la ÚNICA credencial Header Auth con ese nombre. No se crea ni se modifica."""
    cmd_lista(archivo)
    hay = [x for x in cargar(archivo)["data"] if x.get("name") == nombre and x.get("type") == "httpHeaderAuth"]
    if len(hay) != 1 or not RE_ID_N8N.match(str(hay[0].get("id", ""))):
        salir(4, "en n8n hay %d credenciales Header Auth llamadas «%s» (tiene que haber exactamente una; este script no la crea)" % (len(hay), nombre))
    print(hay[0]["id"])


def cmd_id(archivo):
    try:
        i = str(cargar(archivo).get("id", ""))
    except Exception:
        i = ""
    if not RE_ID_N8N.match(i):
        salir(4, "n8n no devolvió un id válido")
    print(i)


def cmd_secretos(cred_nombre, cred_out, ruta_out, clave_out, corrida_out):
    clave, ruta = secrets.token_hex(32), secrets.token_hex(24)
    escribir_600(cred_out, json.dumps({"name": cred_nombre, "type": "httpHeaderAuth",
                                       "data": {"name": "Authorization", "value": "Bearer " + clave}}))
    escribir_600(ruta_out, ruta)
    escribir_600(clave_out, clave)
    # Parte de la Idempotency-Key: el relé guarda 24 h un resultado incierto y la misma clave repetiría el error.
    escribir_600(corrida_out, secrets.token_hex(8))


def cmd_flujo(flujo_f, datos_f, ruta_f, alias, nombre, cred_webhook, cred_webhook_id, cred_rele, cred_rele_id, salida):
    f, d = cargar(flujo_f), cargar(datos_f)
    reemplazos = {"REEMPLAZAR_RUTA_SUBIDA_DE_MEDIOS": open(ruta_f, encoding="utf-8").read(),
                  "REEMPLAZAR_PHONE_NUMBER_ID": d["numero"], "REEMPLAZAR_URL_INTERNA_DEL_RELE": d["rele"],
                  "REEMPLAZAR_ALIAS": alias}
    patron = re.compile(r"REEMPLAZAR_[A-Z][A-Z0-9_]*")

    def recorrer(x, clave=None):
        if isinstance(x, str):
            return patron.sub(lambda m: "<marcador>" if clave == "notes" else reemplazos.get(m.group(0), m.group(0)), x)
        if isinstance(x, list):
            return [recorrer(i, clave) for i in x]
        if isinstance(x, dict):
            return {k: recorrer(v, k) for k, v in x.items()}
        return x

    f = recorrer(f)
    for nodo in f["nodes"]:
        for tipo, ref in (nodo.get("credentials") or {}).items():
            if ref.get("name") == cred_webhook:
                ref["id"] = cred_webhook_id
            elif ref.get("name") == cred_rele:
                ref["id"] = cred_rele_id
            else:
                salir(4, "el flujo cita una credencial no esperada en «%s»" % nodo.get("name"))
        if nodo.get("type") == "n8n-nodes-base.webhook":
            nodo["webhookId"] = str(uuid.uuid4())
    if patron.search(json.dumps(f, ensure_ascii=False)):
        salir(4, "quedan marcadores sin reponer en el flujo")
    escribir_600(salida, json.dumps({"name": nombre, "nodes": f["nodes"], "connections": f["connections"],
                                     "settings": f["settings"]}, ensure_ascii=False))


def cmd_curl(base, ruta_f, clave_f, corrida_f, sha, alias):
    """La configuración de curl de la subida: va por stdin, así la ruta y la clave no quedan en los argumentos."""
    ruta, clave = open(ruta_f, encoding="utf-8").read(), open(clave_f, encoding="utf-8").read()
    corrida = open(corrida_f, encoding="utf-8").read()
    for linea in ('url = "%s/webhook/%s"' % (base, ruta),
                  'header = "Authorization: Bearer %s"' % clave,
                  'header = "Content-Type: application/pdf"',
                  'header = "Idempotency-Key: subida-medios.%s.%s.%s"' % (alias, corrida, sha),
                  'header = "Expect:"'):
        print(linea)


def cmd_respuesta(rta_f, http):
    """200 con {id}: imprime el id. Si no, un motivo hecho SOLO de códigos con forma conocida."""
    try:
        d = cargar(rta_f)
    except Exception:
        d = {}
    d = d if isinstance(d, dict) else {}
    if http == "200" and RE_MEDIO.match(str(d.get("id", ""))):
        print(d["id"])
        return
    e = d.get("error") if isinstance(d.get("error"), dict) else {}
    partes = ["HTTP %s" % http]
    if isinstance(e.get("rele"), int):
        partes.append("relé HTTP %d" % e["rele"])
    if re.fullmatch(r"WM-[0-9]{4}|[A-Z_]{3,40}", str(e.get("codigo", ""))):
        partes.append(e["codigo"])
    if isinstance(e.get("metaCodigo"), int):
        partes.append("código de Meta %d" % e["metaCodigo"])
    salir(4, " · ".join(partes))


def cmd_anotar(salida, alias, lista_f, i, ident):
    x = cargar(lista_f)[int(i)]
    medios = {}
    if os.path.lexists(salida):
        try:
            d = cargar(salida)
        except Exception:
            d = None
        if not (isinstance(d, dict) and isinstance(d.get("alias"), str) and isinstance(d.get("medios"), dict)):
            salir(4, "✗ %s existe y no se puede leer como {alias, medios}: no se sobrescribe; revíselo o muévalo" % salida)
        medios = d["medios"]
    fecha = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-4))).isoformat(timespec="seconds")
    medios[x["nombre"]] = {"id": ident, "sha256": x["sha256"], "fecha": fecha}
    temporal = salida.removesuffix(".local.json") + ".tmp.local.json"  # ignorado por git (*.local.json)
    escribir_600(temporal, json.dumps({"alias": alias, "medios": medios}, ensure_ascii=False, indent=2) + "\n")
    os.replace(temporal, salida)


if __name__ == "__main__":
    globals()["cmd_" + sys.argv[1]](*sys.argv[2:])
PY

echo "Subida de medios al relé · alias ${ALIAS} · $( (( APLICAR )) && echo APLICANDO || echo 'seco (no toca la red)')"
echo "Archivos"
if ! SAL="$(py pdfs "$CARPETA" "$SALIDA" "$WORK/pdf")"; then echo "✗ Archivos no admitidos (no se subió nada):" >&2; echo "$SAL" >&2; exit 2; fi
echo "$SAL"
RELE_DE_ENV="$(valor_env RELE_URL_INTERNA)"; PERMITIDAS_DE_ENV="$(valor_env RELE_BASES_PERMITIDAS)"
NUMERO_DE_ENV="$(valor_env WA_PHONE_ID)"; if (( NUMERO_DE_TABLA )); then NUMERO_DE_ENV=""; fi
if ! SAL="$(SM_NUMERO="$NUMERO_DE_ENV" SM_RELE="${RELE_DE_ENV:-${RELE_URL_INTERNA:-}}" SM_PERMITIDAS="${PERMITIDAS_DE_ENV:-${RELE_BASES_PERMITIDAS:-}}" SM_TERMINA="$TERMINA" \
  py datos "$LOCAL_MD" "$ALIAS" "$WORK/datos.json")"; then morir "${SAL} (no se tocó n8n)"; fi
echo "  ✓ phone_number_id y URL interna del relé presentes y con forma válida (no se imprimen)"
LISTA="$WORK/pdf/lista.json"
TOTAL="$(py item "$LISTA" 0 total)"

if (( ! APLICAR )); then
  echo "Haría"
  echo "  · comprobar que existe la credencial «${CRED_RELE}» (no se crea ni se toca)"
  echo "  · crear la credencial «${CRED_WEBHOOK}» y el flujo «${NOMBRE_FLUJO}», y activarlo"
  echo "  · subir ${TOTAL} PDF de a uno y anotar los ids en ${SALIDA}"
  echo "  · desactivar y borrar el flujo y la credencial temporales"
  exit 0
fi

fallar() { echo "✗ $*" >&2; exit 3; }

echo "n8n"
api GET "/credentials?limit=250"; [[ "$CODIGO" == 200 ]] || fallar "no pude leer las credenciales (HTTP ${CODIGO})"
if ! ID_RELE="$(py rele "$WORK/rta.json" "$CRED_RELE")"; then fallar "$ID_RELE"; fi
echo "  ✓ existe la credencial «${CRED_RELE}»"
borrar_por_nombre flujos || fallar "no pude revisar o borrar flujos temporales anteriores (HTTP ${CODIGO})"
borrar_por_nombre credenciales || fallar "no pude revisar o borrar credenciales temporales anteriores (HTTP ${CODIGO})"

py secretos "$CRED_WEBHOOK" "$WORK/cred.json" "$WORK/ruta" "$WORK/clave" "$WORK/corrida"
CRED_INTENTADA=1
api POST "/credentials" "$WORK/cred.json"
[[ "$CODIGO" =~ ^(200|201)$ ]] || fallar "no pude crear la credencial temporal (HTTP ${CODIGO})"
if ! CRED_ID="$(py id "$WORK/rta.json")"; then CRED_ID=""; fallar "n8n creó la credencial sin devolver su id"; fi
echo "  ✓ credencial temporal creada"

if ! SAL="$(py flujo "$FLUJO" "$WORK/datos.json" "$WORK/ruta" "$ALIAS" "$NOMBRE_FLUJO" "$CRED_WEBHOOK" "$CRED_ID" "$CRED_RELE" "$ID_RELE" "$WORK/flujo.json")"; then fallar "$SAL"; fi
WF_INTENTADO=1
api POST "/workflows" "$WORK/flujo.json"
[[ "$CODIGO" =~ ^(200|201)$ ]] || fallar "no pude crear el flujo temporal (HTTP ${CODIGO})"
if ! WF_ID="$(py id "$WORK/rta.json")"; then WF_ID=""; fallar "n8n creó el flujo sin devolver su id"; fi
api POST "/workflows/${WF_ID}/activate"
[[ "$CODIGO" =~ ^(200|201)$ ]] || fallar "no pude activar el flujo temporal (HTTP ${CODIGO})"
echo "  ✓ flujo temporal creado y activo"

echo "Subida (de a un archivo)"
for (( i = 0; i < TOTAL; i++ )); do
  NOMBRE="$(py item "$LISTA" "$i" nombre)"; SHA="$(py item "$LISTA" "$i" sha256)"; COPIA="$(py item "$LISTA" "$i" copia)"
  CFG="$(py curl "$N8N_BASE_URL" "$WORK/ruta" "$WORK/clave" "$WORK/corrida" "$SHA" "$ALIAS")"
  # Solo el 404 se reintenta: es n8n sin registrar todavía el webhook, y el pedido no llegó a ningún lado.
  for intento in 1 2 3 4 5; do
    : >"$WORK/rta.json"
    CODIGO="$(curl -q -sS --max-time 120 --proto '=https' -o "$WORK/rta.json" -w '%{http_code}' -X POST -K - --data-binary "@$COPIA" 2>"$WORK/err" <<<"$CFG")" || CODIGO=000
    [[ "$CODIGO" == 404 && "$intento" != 5 ]] || break
    sleep 2
  done
  if ! ID_MEDIO="$(py respuesta "$WORK/rta.json" "$CODIGO")"; then
    fallar "${NOMBRE}: la subida falló (${ID_MEDIO}). Se detiene; lo ya subido queda en ${SALIDA}"
  fi
  py anotar "$SALIDA" "$ALIAS" "$LISTA" "$i" "$ID_MEDIO" || fallar "${NOMBRE}: subido (id ${ID_MEDIO}) pero no pude anotarlo en ${SALIDA}"
  echo "  ✓ ${NOMBRE} → ${ID_MEDIO}"
done
echo "Ids anotados en ${SALIDA} (vencen a los 30 días)"
exit 0
