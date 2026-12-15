#!/usr/bin/env bash
# Crea en n8n, por la API pública (POST /api/v1/credentials), la credencial de tipo `anthropicApi`
# «Anthropic NovuChat» (o la del --nombre), con datos { apiKey, url: https://api.anthropic.com }.
# Campos de AnthropicApi.credentials (n8n 2.36.5): apiKey, url, header (booleano), headerName y headerValue;
# la cabecera personalizada se envía APAGADA (header=false, nombre y valor vacíos).
#
# LA CLAVE NO SE LEE DE NINGÚN ARCHIVO: se pide en la terminal (read -r -s, sin eco) y solo vive en una variable
# de este proceso. Viaja a jq y a curl por stdin, nunca por argumentos (no se ve en `ps`), y se borra al terminar.
# Nunca se imprime: ni en errores (pasan por un filtro que borra `sk-ant-…`) ni con `set -x` (se desactiva).
#
#   ./scripts/crear-credencial-anthropic.sh --env <archivo .env de n8n> [--nombre "Anthropic NovuChat"]
#       SECO (por omisión): no pide la clave ni escribe. Lista las credenciales (GET /api/v1/credentials, si esa
#       ruta existe en la versión de n8n; si no, lo dice) y avisa si el nombre ya existe.
#   ... --aplicar [--tambien-env <archivo .env*>]
#       Pide la clave, valida su forma (^sk-ant-[A-Za-z0-9_-]{20,}$) y crea la credencial una sola vez.
#       Si el nombre ya existe (de cualquier tipo), aborta. Con --tambien-env agrega ANTHROPIC_API_KEY=<clave>
#       a ese archivo (para la batería) solo si la variable no existe; el archivo tiene que llamarse `.env*` y
#       estar ignorado por git.
#
# La URL y la llave de n8n se leen del archivo --env (solo N8N_BASE_URL y N8N_API_KEY; el archivo NO se ejecuta),
# sin imprimirlas. Sin redirecciones ni proxies; exige https salvo 127.0.0.1/localhost.
# Sale 2 por mal uso, 1 si se niega o falla antes de escribir, 3 si la creación no se pudo confirmar.
set +x
set -euo pipefail
set +x

ORIGEN="$PWD"
absoluta() { case "$1" in /*) printf '%s' "$1" ;; *) printf '%s/%s' "$ORIGEN" "$1" ;; esac; }
cd "$(dirname "$0")/.." || exit 1

NOMBRE="Anthropic NovuChat"; ENV_FILE=""; TAMBIEN=""; APLICAR=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)         [[ $# -ge 2 ]] || { echo "✗ --env necesita un valor" >&2; exit 2; }; ENV_FILE="$2"; shift 2 ;;
    --nombre)      [[ $# -ge 2 ]] || { echo "✗ --nombre necesita un valor" >&2; exit 2; }; NOMBRE="$2"; shift 2 ;;
    --tambien-env) [[ $# -ge 2 ]] || { echo "✗ --tambien-env necesita un valor" >&2; exit 2; }; TAMBIEN="$2"; shift 2 ;;
    --aplicar)     APLICAR=1; shift ;;
    -h|--help)     sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Opción desconocida" >&2; exit 2 ;;
  esac
done

[[ -n "$ENV_FILE" ]] || { echo "✗ falta --env <archivo con N8N_BASE_URL y N8N_API_KEY>" >&2
  echo "Uso: $0 --env <archivo> [--nombre \"Anthropic NovuChat\"] [--aplicar [--tambien-env <.env*>]]" >&2; exit 2; }
[[ -n "$NOMBRE" ]] || { echo "✗ --nombre vacío" >&2; exit 2; }
if [[ -n "$TAMBIEN" && $APLICAR -ne 1 ]]; then echo "✗ --tambien-env solo con --aplicar" >&2; exit 2; fi
ENV_FILE="$(absoluta "$ENV_FILE")"
[[ -f "$ENV_FILE" ]] || { echo "✗ no existe el archivo --env" >&2; exit 1; }

if [[ -n "$TAMBIEN" ]]; then
  TAMBIEN="$(absoluta "$TAMBIEN")"
  [[ ! -L "$TAMBIEN" ]] || { echo "✗ --tambien-env no puede ser un enlace simbólico" >&2; exit 2; }
  [[ "$(basename "$TAMBIEN")" == .env* ]] || { echo "✗ --tambien-env tiene que llamarse .env*" >&2; exit 2; }
  git check-ignore -q -- "$TAMBIEN" || { echo "✗ --tambien-env no está ignorado por git: no se escribe una clave ahí" >&2; exit 2; }
fi

# Lee una variable del archivo --env sin ejecutarlo (KEY=VALOR, con comillas y export opcionales).
leer_var() {
  local v
  v="$(sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1=(.*)$/\2/p" "$ENV_FILE" | tail -n1 | sed -E 's/[[:space:]]+$//')"
  if [[ ${#v} -ge 2 && ( ( "${v:0:1}" == '"' && "${v: -1}" == '"' ) || ( "${v:0:1}" == "'" && "${v: -1}" == "'" ) ) ]]; then v="${v:1:${#v}-2}"; fi
  printf '%s' "$v"
}
llave="$(leer_var N8N_API_KEY)"; N8N_URL="$(leer_var N8N_BASE_URL)"; N8N_URL="${N8N_URL%/}"
[[ -n "$llave" && -n "$N8N_URL" ]] || { echo "✗ el archivo --env no trae N8N_API_KEY y N8N_BASE_URL" >&2; exit 1; }
[[ "$llave" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "✗ N8N_API_KEY tiene caracteres no permitidos" >&2; exit 1; }
N8N_API_KEY="$llave"; unset llave
if [[ "$N8N_URL" =~ ^https://[^/@]+(/.*)?$ || "$N8N_URL" =~ ^http://(127\.0\.0\.1|localhost)(:[0-9]+)?$ ]]; then :; else
  echo "✗ N8N_BASE_URL tiene que ser https (solo 127.0.0.1 o localhost sin cifrar) y sin credenciales en la URL: no se envía la llave" >&2; exit 1
fi

limpiar() { sed -E 's/sk-ant-[A-Za-z0-9_-]*/sk-ant-***/g'; }
clave=""
trap 'unset clave N8N_API_KEY' EXIT

# curl con la llave de n8n por la entrada estándar (-H @-), nunca por argumentos; el cuerpo, si hay, por un
# descriptor (--data-binary @<(…)) que arma quien llama. Imprime el cuerpo de la respuesta y, al final, el código HTTP.
n8n() {
  local metodo="$1" ruta="$2"; shift 2
  ( umask 077; curl -q -sS --max-time 30 --max-redirs 0 --proto '=https,http' --noproxy '*' -X "$metodo" -w '\n%{http_code}' \
    -H @- "$@" "$N8N_URL/api/v1$ruta" <<<"X-N8N-API-KEY: $N8N_API_KEY" 2> >(limpiar >&2) ) || printf '\n0'
}

# Lista de credenciales: devuelve 0 con los nombres en LISTA; 4 si la ruta no existe; 1 si falla.
LISTA=""
listar() {
  local cursor="" salida codigo cuerpo paginas=0 ruta
  while :; do
    ruta="/credentials?limit=100"; [[ -z "$cursor" ]] || ruta+="&cursor=$cursor"
    salida="$(n8n GET "$ruta")"; codigo="${salida##*$'\n'}"; cuerpo="${salida%$'\n'*}"
    case "$codigo" in
      200) ;;
      404|405) return 4 ;;
      *) echo "  ✗ n8n no devolvió la lista de credenciales (HTTP $codigo)" >&2; return 1 ;;
    esac
    printf '%s' "$cuerpo" | jq -e '.data | type == "array"' >/dev/null 2>&1 || { echo "  ✗ n8n devolvió una lista de credenciales ilegible: no se concluye nada" >&2; return 1; }
    LISTA+="$(printf '%s' "${cuerpo}" | jq -r '.data[]?.name' 2>/dev/null || true)"$'\n'
    cursor="$(printf '%s' "$cuerpo" | jq -r '(.nextCursor // empty) | @uri' 2>/dev/null || true)"
    paginas=$((paginas + 1))
    [[ -n "$cursor" && $paginas -lt 50 ]] || return 0
  done
}

existe=0; lista_ok=1
set +e; listar; rc=$?; set -e
case $rc in
  0) lista_ok=1
     if printf '%s' "$LISTA" | grep -Fxq -- "$NOMBRE"; then existe=1; fi ;;
  4) lista_ok=0; echo "  ! GET /api/v1/credentials no existe en esta versión de n8n: no se puede comprobar si el nombre ya existe" ;;
  *) exit 1 ;;
esac

if [[ $existe -eq 1 ]]; then echo "  ✗ ya existe una credencial llamada «$NOMBRE»: no se crea nada" >&2; exit 1; fi
if [[ $lista_ok -eq 1 ]]; then echo "  ✓ no existe ninguna credencial «$NOMBRE»"; fi

if [[ $APLICAR -ne 1 ]]; then
  echo "  Se crearía: tipo anthropicApi, nombre «$NOMBRE», url https://api.anthropic.com, cabecera personalizada apagada."
  echo "  Diagnóstico solamente: no se pidió la clave ni se escribió nada. Agrega --aplicar."
  exit 0
fi
if [[ $lista_ok -eq 0 ]]; then
  echo "  ✗ sin poder comprobar que el nombre no existe, --aplicar se niega" >&2; exit 1
fi

printf 'Clave de Anthropic (no se muestra): ' >&2
IFS= read -r -s clave || true
printf '\n' >&2
if [[ ! "$clave" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]]; then
  echo "  ✗ la clave no tiene la forma esperada (sk-ant-…): no se crea nada" >&2; exit 1
fi

cuerpo="$(printf '%s' "$clave" | jq -Rn --arg nombre "$NOMBRE" \
  '{name: $nombre, type: "anthropicApi", data: {apiKey: input, url: "https://api.anthropic.com", header: false, headerName: "", headerValue: ""}}')"
set +e
salida="$(n8n POST /credentials -H 'Content-Type: application/json' --data-binary @<(printf '%s' "$cuerpo"))"
set -e
unset cuerpo
codigo="${salida##*$'\n'}"; resp="${salida%$'\n'*}"
if [[ "$codigo" != 200 && "$codigo" != 201 ]]; then
  echo "  ✗ el pedido de creación falló (HTTP $codigo; 0 = error de red): verificar en n8n antes de reintentar" >&2
  printf '%s\n' "$resp" | limpiar | head -c 300 >&2; echo >&2
  exit 3
fi
cid="$(printf '%s' "$resp" | jq -r '.id // empty' 2>/dev/null || true)"
echo "  ✓ credencial «$NOMBRE» creada (tipo anthropicApi${cid:+, id …${cid: -4}})"

if [[ -n "$TAMBIEN" ]]; then
  if [[ -f "$TAMBIEN" ]] && grep -Eq '^[[:space:]]*(export[[:space:]]+)?ANTHROPIC_API_KEY=' "$TAMBIEN"; then
    echo "  = $(basename "$TAMBIEN") ya tiene ANTHROPIC_API_KEY: no se toca"
  else
    ( umask 077
      if [[ -s "$TAMBIEN" && -n "$(tail -c1 "$TAMBIEN")" ]]; then printf '\n' >> "$TAMBIEN"; fi
      printf 'ANTHROPIC_API_KEY=%s\n' "$clave" >> "$TAMBIEN" )
    chmod 600 "$TAMBIEN"
    echo "  ✓ ANTHROPIC_API_KEY agregada a $(basename "$TAMBIEN")"
  fi
fi
unset clave
