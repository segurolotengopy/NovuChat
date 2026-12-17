#!/usr/bin/env bash
# Crea en n8n, por la API pública, la credencial Header Auth del CATÁLOGO de NovuTienda
# de un comercio (p. ej. «NovuTienda catálogo (Casa Bermejo prueba)»): `Authorization: Bearer <token>`,
# leyendo el token de un ARCHIVO local de modo 600 que entrega la sesión de NovuTienda, o de Secret Manager de
# OTRO proyecto (--desde-secreto, por tubería, sin archivo). Seco por omisión. El valor NO se imprime, NO viaja
# en argumentos ni en el entorno de ningún proceso y NO se escribe en otro archivo.
#
# POR QUÉ EXISTE. Andres autoriza y Claude opera: el token del catálogo no pasa por un chat. Es el
# gemelo de `scripts/rotar-ingesta.sh crear` (que crea la credencial de INGESTA desde Secret Manager;
# usarlo para `INGESTA_CLIENTE10`) para un token que llega por archivo. NO toca el token de WhatsApp
# (Graph), que es de WhatsApp-Modular, ni modifica una credencial existente.
#
#   ./scripts/cargar-credencial-catalogo.sh --nombre "NovuTienda catálogo (Casa Bermejo prueba)" \
#       --archivo <ruta del archivo del token> [--env .env.<ref>] [--conservar]
#       SECO: comprueba el archivo (modo 600, no es un enlace, una sola línea de 8 a 512 caracteres
#       imprimibles, sin imprimirlo), que n8n responde y que NO existe una credencial con ese nombre
#       (de cualquier tipo, recorriendo todas las páginas). No escribe nada.
#   ./scripts/cargar-credencial-catalogo.sh --nombre "<el nombre>" --desde-secreto <proyecto-origen> <NOMBRE[:versión]> [--env .env.<ref>]
#       Igual, pero el token se lee por tubería de Secret Manager de OTRO proyecto (excluyente con --archivo; no admite
#       --conservar: no hay archivo). Hace falta NOVUCHAT_GCLOUD_ORIGEN: la carpeta de configuración de gcloud del origen
#       (ruta absoluta, del usuario, sin escritura para el grupo ni otros; sin valor por omisión; NOVUCHAT_GCLOUD_ORIGEN_CUENTA
#       fija la cuenta, opcional). `latest` (la versión por omisión) se resuelve a un número que se imprime. Sin acceso:
#       sale 3 sin escribir. Nunca ejecuta `gcloud config set`.
#   ... --aplicar --confirmo "<el mismo nombre>"
#       CREA una sola vez, relee y comprueba que existe, es única y de tipo httpHeaderAuth. Solo si
#       todo coincide BORRA el archivo del token (salvo --conservar; en modo secreto no hay archivo). Si algo falla, el archivo se
#       CONSERVA. Si el pedido de creación falla o se agota, sale 3: verificar en n8n antes de reintentar.
#
# Se niega (sale 2, sin llamar a n8n) si falta el nombre o el archivo, si el nombre no tiene la forma
# «NovuTienda catálogo (<comercio>)» o si --aplicar viene sin --confirmo igual al nombre. Si ya existe
# una credencial con ese nombre, se niega (sale 1) sin escribir: no hay --forzar, porque dos credenciales
# con el mismo nombre dejan ambiguo el flujo que las resuelve por nombre.
# La llave de la API de n8n se lee del archivo --env (solo N8N_API_KEY y N8N_BASE_URL; el archivo NO se ejecuta),
# sin imprimirla. No sigue redirecciones, no usa proxies y exige https salvo 127.0.0.1/localhost.
# --archivo y --env pueden ser relativos: se resuelven contra el directorio desde donde se llama.
# Salida: 0 bien · 1 validación fallida (nada escrito) · 2 uso · 3 n8n o el secreto de origen no respondió.
set -euo pipefail
# xtrace imprimiría el valor: se niega (bash -x o SHELLOPTS=xtrace).
case "$-" in *x*) echo "✗ xtrace activo (bash -x o SHELLOPTS=xtrace): imprimiría el token. No se escribió nada." >&2; exit 2 ;; esac
[[ "${SHELLOPTS:-}" != *xtrace* ]] || { echo "✗ SHELLOPTS=xtrace en el entorno: imprimiría el token. No se escribió nada." >&2; exit 2; }

# Las rutas relativas se resuelven contra el directorio de quien llama, ANTES de entrar a la raíz del repositorio.
ORIGEN="$PWD"
absoluta() { case "$1" in /*) printf '%s' "$1" ;; *) printf '%s/%s' "$ORIGEN" "$1" ;; esac; }
ESTE="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"

cd "$(dirname "$0")/.." || exit 1
# shellcheck source=scripts/lib/secreto-origen.sh
source scripts/lib/secreto-origen.sh

NOMBRE=""; ARCHIVO=""; ENV_FILE=""; APLICAR=0; CONSERVAR=0; CONFIRMO=""; DESDE_PROYECTO=""; DESDE_NOMBRE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --nombre)    [[ $# -ge 2 ]] || { echo "✗ --nombre necesita un valor" >&2; exit 2; }; NOMBRE="$2"; shift 2 ;;
    --archivo)   [[ $# -ge 2 ]] || { echo "✗ --archivo necesita un valor" >&2; exit 2; }; ARCHIVO="$2"; shift 2 ;;
    --desde-secreto) [[ $# -ge 3 ]] || { echo "✗ --desde-secreto necesita <proyecto-origen> <NOMBRE[:versión]>" >&2; exit 2; }; DESDE_PROYECTO="$2"; DESDE_NOMBRE="$3"; shift 3 ;;
    --env)       [[ $# -ge 2 ]] || { echo "✗ --env necesita un valor" >&2; exit 2; }; ENV_FILE="$2"; shift 2 ;;
    --confirmo)  [[ $# -ge 2 ]] || { echo "✗ --confirmo necesita un valor" >&2; exit 2; }; CONFIRMO="$2"; shift 2 ;;
    --aplicar)   APLICAR=1; shift ;;
    --conservar) CONSERVAR=1; shift ;;
    -h|--help)   awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$ESTE"; exit 0 ;;
    *) echo "Opción desconocida: ${1%%=*}" >&2; exit 2 ;;
  esac
done

[[ -n "$NOMBRE" ]] || { echo "✗ falta --nombre" >&2; exit 2; }
if [[ -n "$DESDE_PROYECTO" ]]; then
  [[ -z "$ARCHIVO" ]] || { echo "✗ --archivo y --desde-secreto se excluyen: una sola fuente del token" >&2; exit 2; }
  [[ $CONSERVAR -eq 0 ]] || { echo "✗ --conservar no va con --desde-secreto (no hay archivo)" >&2; exit 2; }
else
  [[ -n "$ARCHIVO" ]] || { echo "✗ falta --archivo (la ruta del archivo con el token) o --desde-secreto" >&2; exit 2; }
  ARCHIVO="$(absoluta "$ARCHIVO")"
fi
if [[ -n "$ENV_FILE" ]]; then ENV_FILE="$(absoluta "$ENV_FILE")"; else ENV_FILE="$PWD/.env"; fi
[[ "$NOMBRE" =~ ^NovuTienda\ catálogo\ \([A-Za-z0-9\ _-]+\)$ ]] || { echo "✗ --nombre tiene que ser «NovuTienda catálogo (<comercio>)»" >&2; exit 2; }
if [[ $APLICAR -eq 1 ]]; then
  [[ "$CONFIRMO" == "$NOMBRE" ]] || { echo "✗ --aplicar exige --confirmo \"$NOMBRE\" (igual al nombre pedido)" >&2; exit 2; }
fi
# n8n no es un proyecto de Google Cloud: no hay destino contra el que comparar el origen.
if [[ -n "$DESDE_PROYECTO" ]]; then origen_validar "$DESDE_PROYECTO" "$DESDE_NOMBRE" ""; fi
[[ -f "$ENV_FILE" ]] || { echo "✗ no existe el archivo --env" >&2; exit 1; }

# El token lo lee SOLO python: del archivo o de la tubería del secreto (nunca por argumentos ni por el entorno).
PY='
import json, os, re, stat, sys, urllib.parse, urllib.request, urllib.error
secreto = os.environ.get("DESDE_SECRETO") == "1"
# En modo archivo, un fallo conserva el archivo del token; en modo secreto no hay archivo.
conserva = "" if secreto else "; el archivo del token se conserva"
# 0. El archivo --env NO se ejecuta: solo se leen N8N_API_KEY y N8N_BASE_URL (KEY=VALOR, con comillas y export opcionales).
claves = {}
try:
    with open(os.environ["ENV_FILE"], encoding="utf-8") as f:
        for linea in f:
            m = re.match(r"^\s*(?:export\s+)?(N8N_API_KEY|N8N_BASE_URL)=(.*?)\s*$", linea)
            if m:
                v = m.group(2)
                if len(v) >= 2 and v[0] == v[-1] and v[0] in ("\"", chr(39)):
                    v = v[1:-1]
                claves[m.group(1)] = v
except OSError:
    print("  ✗ no se puede leer el archivo --env")
    sys.exit(1)
if not claves.get("N8N_API_KEY") or not claves.get("N8N_BASE_URL"):
    print("  ✗ el archivo --env no trae N8N_API_KEY y N8N_BASE_URL")
    sys.exit(1)
url_base = claves["N8N_BASE_URL"].rstrip("/")
partes = urllib.parse.urlsplit(url_base)
if partes.scheme != "https" and not (partes.scheme == "http" and partes.hostname in ("127.0.0.1", "localhost")):
    print("  ✗ N8N_BASE_URL tiene que ser https (solo 127.0.0.1 o localhost pueden ir sin cifrar): no se envía la llave")
    sys.exit(1)
base = url_base + "/api/v1"
H = {"X-N8N-API-KEY": claves["N8N_API_KEY"], "Content-Type": "application/json"}
class SinRedireccion(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None
# Sin proxies del entorno y sin seguir redirecciones: la llave solo viaja al servidor indicado.
abrir = urllib.request.build_opener(urllib.request.ProxyHandler({}), SinRedireccion()).open
def pedir(metodo, ruta, cuerpo=None):
    req = urllib.request.Request(base + ruta, method=metodo, headers=H,
                                 data=json.dumps(cuerpo).encode() if cuerpo is not None else None)
    try:
        with abrir(req, timeout=30) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception:
        return 0, None
def listar(tras_crear=False):
    # Recorre todas las páginas (nextCursor): un duplicado en la segunda no puede pasar inadvertido.
    todas, cursor, paginas, vistos = [], None, 0, set()
    while True:
        ruta = "/credentials?limit=100" + ("&cursor=" + urllib.parse.quote(cursor, safe="") if cursor else "")
        codigo, d = pedir("GET", ruta)
        if codigo != 200 or not isinstance(d, dict):
            if tras_crear:
                print(f"  ✗ la relectura falló (HTTP {codigo}): la credencial pudo crearse: verificar en n8n antes de reintentar{conserva}")
                sys.exit(3)
            print(f"  ✗ n8n no devolvió la lista de credenciales (HTTP {codigo}): no se escribe nada{conserva}")
            sys.exit(1)
        if not isinstance(d.get("data"), list):
            print("  ✗ n8n devolvió una lista de credenciales con una forma inesperada: " + ("la credencial pudo crearse: verificar en n8n antes de reintentar" if tras_crear else "no se escribe nada") + conserva)
            sys.exit(3)
        todas += d["data"]
        siguiente = d.get("nextCursor")
        paginas += 1
        if not siguiente:
            return todas
        if siguiente == cursor or siguiente in vistos or paginas >= 200:
            print("  ✗ n8n repite o alarga sin fin la paginación de credenciales: " + ("la credencial pudo crearse: verificar en n8n antes de reintentar" if tras_crear else "no se escribe nada") + conserva)
            sys.exit(3)
        vistos.add(siguiente)
        cursor = siguiente
nombre = os.environ["NOMBRE"]
ruta_archivo = os.environ.get("ARCHIVO", "")
aplicar = os.environ["APLICAR"] == "1"
conservar = os.environ["CONSERVAR"] == "1"
if secreto:
    # 1. El valor llega por la tubería desde Secret Manager (stdin): ni argumentos, ni entorno, ni archivo. Vacío = el origen falló.
    crudo = sys.stdin.buffer.read(1025)
    if not crudo:
        sys.exit(3)
else:
    # 1. El archivo: se abre SIN seguir enlaces y se valida sobre el descriptor (no sobre la ruta): regular, del usuario, modo 600, tamaño razonable.
    try:
        fd = os.open(ruta_archivo, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        print("  ✗ no se puede abrir el archivo del token (no existe, no hay permiso o es un enlace): no se escribe nada")
        sys.exit(1)
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode):
            print("  ✗ el archivo del token no es un archivo regular: no se escribe nada")
            sys.exit(1)
        if st.st_uid != os.getuid() or (st.st_mode & 0o077) != 0:
            print("  ✗ el archivo del token tiene que ser del usuario y de modo 600: no se escribe nada")
            sys.exit(1)
        if st.st_size < 8 or st.st_size > 513:
            print("  ✗ el archivo del token no tiene el largo esperado (8 a 512 caracteres): no se escribe nada")
            sys.exit(1)
        crudo = os.read(fd, 1024)
    finally:
        os.close(fd)
valor = crudo.decode("utf-8", "replace")
if valor.endswith("\n"):
    valor = valor[:-1]
if not (8 <= len(valor) <= 512 and all(33 <= ord(c) < 127 for c in valor)):
    if secreto:
        print("  ✗ el valor del secreto de origen no tiene la forma de un token (una sola línea, de 8 a 512 caracteres, sin espacios, solo ASCII imprimible): no se escribe nada")
    else:
        print("  ✗ el contenido del archivo no tiene la forma de un token (una sola línea, sin espacios, solo ASCII imprimible): no se escribe nada")
    sys.exit(1)
if secreto:
    print(f"  ✓ el valor de origen tiene la forma esperada ({len(valor)} caracteres)")
else:
    print(f"  ✓ el archivo del token tiene la forma esperada ({len(valor)} caracteres, modo 600)")
# 2. n8n: no existe ya una credencial con ese nombre (de cualquier tipo).
mismas = [c for c in listar() if c.get("name") == nombre]
if mismas:
    print(f"  ✗ ya hay {len(mismas)} credencial(es) llamadas «{nombre}»: no se crea nada{conserva}")
    sys.exit(1)
print(f"  ✓ no existe ninguna credencial «{nombre}»")
print("  Se crearía: tipo httpHeaderAuth, header «Authorization», valor «Bearer <token>»")
if not aplicar:
    print("  Diagnóstico solamente: no se escribió nada. Agrega --aplicar --confirmo \"<nombre>\".")
    sys.exit(0)
# 3. Crear una sola vez.
codigo, _ = pedir("POST", "/credentials", {"name": nombre, "type": "httpHeaderAuth",
                                           "data": {"name": "Authorization", "value": "Bearer " + valor}})
del valor, crudo
if codigo not in (200, 201):
    print(f"  ✗ el pedido de creación falló (HTTP {codigo}; 0 = error de red o tiempo agotado): verificar en n8n antes de reintentar, porque la credencial pudo crearse{conserva}")
    sys.exit(3)
tras = [c for c in listar(True) if c.get("name") == nombre]
if len(tras) != 1 or tras[0].get("type") != "httpHeaderAuth":
    print(f"  ✗ tras crear, se hallaron {len(tras)} credenciales «{nombre}» (tiene que haber una de tipo httpHeaderAuth): la credencial pudo crearse: verificar en n8n{conserva}")
    sys.exit(3)
cid = str(tras[0].get("id"))
print(f"  ✓ credencial «{nombre}» creada, única y de tipo httpHeaderAuth (id …{cid[-4:]})")
if secreto:
    print("  El valor vino de Secret Manager: no hay archivo del token que borrar.")
elif conservar:
    print("  El archivo del token se conserva (--conservar).")
else:
    # Antes de borrar: la ruta sigue siendo el MISMO archivo que se leyó (mismo dispositivo e inodo), no un reemplazo ni un enlace.
    try:
        ahora = os.lstat(ruta_archivo)
        if (ahora.st_ino, ahora.st_dev) != (st.st_ino, st.st_dev) or not stat.S_ISREG(ahora.st_mode):
            print("  ! la ruta del archivo del token ya no apunta al archivo que se leyó: NO se borra; revisarlo a mano")
            sys.exit(1)
        os.unlink(ruta_archivo)
        print("  ✓ archivo del token borrado")
    except OSError:
        print("  ! no se pudo borrar el archivo del token: bórralo a mano")
        sys.exit(1)
'

if [[ -n "$DESDE_PROYECTO" ]]; then
  # El valor viaja por la tubería del origen a python. Si el origen falla (3), manda ese código, no el de python.
  set +e
  origen_leer | DESDE_SECRETO=1 APLICAR="$APLICAR" CONSERVAR="$CONSERVAR" NOMBRE="$NOMBRE" ENV_FILE="$ENV_FILE" python3 -I -c "$PY"
  EST=("${PIPESTATUS[@]}")
  set -e
  [[ "${EST[0]}" -ne 3 ]] || exit 3
  exit "${EST[1]}"
fi
APLICAR="$APLICAR" CONSERVAR="$CONSERVAR" NOMBRE="$NOMBRE" ARCHIVO="$ARCHIVO" ENV_FILE="$ENV_FILE" python3 -I -c "$PY"
