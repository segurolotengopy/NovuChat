#!/usr/bin/env bash
# =============================================================================
# marcador-desde-receptor.sh — copia, desde el JSON de un cliente del receptor
# (en la VM), el `wabaId` y la ruta de entrada a dos filas de la tabla local de
# marcadores SIN MOSTRAR NUNCA SUS VALORES.
#
# POR QUÉ EXISTE. Cada línea nueva que entra por el receptor necesita dos
# marcadores en CONFIGURACION.local.md: `REEMPLAZAR_WABA_ID_<X>` y
# `REEMPLAZAR_RUTA_RECEPTOR_<X>`. Ambos valores viven en
# `~/whatsapp-lab/deploy/receptor/secrets/clientes/<archivo>.json` (0600, solo
# `sudo` lo lee) y la ruta es una URL de capacidad. Pasarlos por el chat o
# escribirlos a mano es lo que el procedimiento quiere evitar. La escritura la
# hace `marcador-local.sh` (forma, respaldo, no pisa filas); este script solo
# lee y valida.
#
# QUÉ SE GUARDA. `REEMPLAZAR_WABA_ID_<X>` = el `wabaId` (solo dígitos, 6 a 25).
# `REEMPLAZAR_RUTA_RECEPTOR_<X>` = el TRAMO FINAL de `destinationUrl` (el UUID
# que sigue a `/webhook/`), no la URL entera: es lo que `Entrega del receptor`
# lleva como `path` (`Flujos/src/core/receptor/receptor.mjs`) y lo que
# `preparar-import.sh` repone en el lugar del marcador; `url-de-entrada.sh`
# compone `<base>/webhook/<ruta>` con ese mismo tramo.
#
# USO (SECO por omisión: no escribe nada)
#   ./scripts/marcador-desde-receptor.sh --alias cliente13 --marcador DEMO_B \
#       --sufijos DEMO_B,CEAMI_DEMO
#   ... --aplicar                 agrega las dos filas (no pisa las existentes)
#   ... --aplicar --reemplazar    cambia el valor de filas que ya existen
#
# QUÉ GARANTIZA (cada línea con una prueba que la niega, en
# `admin/pruebas/core/marcador-desde-receptor.test.ts`):
#   · nunca imprime el wabaId ni la ruta: la salida de este script, la de ssh y la
#     de marcador-local.sh pasan por un filtro que tacha ambos valores;
#   · --alias es `^cliente[0-9]{1,3}$`; --marcador es `^[A-Z0-9_]+$` y debe estar en
#     la lista cerrada --sufijos;
#   · en la VM solo se lee el archivo de ESE alias, con `jq` que selecciona dos
#     campos dentro del comando remoto: `signingSecrets` y el resto nunca salen de
#     la VM; tiene que haber exactamente un archivo con ese alias;
#   · wabaId de 6 a 25 dígitos y `destinationUrl` = `https://<host>/webhook/<uuid>`;
#   · los valores viajan por el entorno (a `marcador-local.sh`) y por stdin, nunca
#     por argumentos visibles en `ps`;
#   · umask 077 y modo seco por omisión.
# No toca nada de WhatsApp-Modular salvo esa lectura.
# Salidas: 0 hecho o seco sin problemas · 1 no se pudo leer o validar ·
# 2 uso o salvaguarda (nada escrito).
# =============================================================================
set -euo pipefail
set +x
umask 077

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_SSH="oci-vm"
CARPETA_REMOTA='whatsapp-lab/deploy/receptor/secrets/clientes'
ALIAS="" ; X="" ; SUFIJOS="" ; APLICAR=0 ; REEMPLAZAR=0

while [ $# -gt 0 ]; do
  case "$1" in
    --alias)      ALIAS="${2:-}";    shift 2 ;;
    --marcador)   X="${2:-}";        shift 2 ;;
    --sufijos)    SUFIJOS="${2:-}";  shift 2 ;;
    --aplicar)    APLICAR=1;         shift ;;
    --reemplazar) REEMPLAZAR=1;      shift ;;
    *) echo "✗ Argumento desconocido." >&2; exit 2 ;;
  esac
done

[ -n "$ALIAS" ] && [ -n "$X" ] && [ -n "$SUFIJOS" ] \
  || { echo "✗ Faltan --alias, --marcador o --sufijos." >&2; exit 2; }
printf '%s' "$ALIAS" | grep -Eq '^cliente[0-9]{1,3}$' \
  || { echo "✗ --alias tiene que ser clienteNN (cliente y de 1 a 3 dígitos)." >&2; exit 2; }
printf '%s' "$X" | grep -Eq '^[A-Z0-9_]+$' \
  || { echo "✗ --marcador es el sufijo del marcador: MAYÚSCULAS, dígitos y guiones bajos." >&2; exit 2; }
printf '%s' "$SUFIJOS" | grep -Eq '^[A-Z0-9_]+(,[A-Z0-9_]+)*$' \
  || { echo "✗ --sufijos es una lista separada por comas de sufijos en MAYÚSCULAS." >&2; exit 2; }
case ",$SUFIJOS," in *",$X,"*) ;; *) echo "✗ El sufijo no está en la lista cerrada --sufijos." >&2; exit 2 ;; esac
command -v jq >/dev/null 2>&1 || { echo "✗ Falta jq." >&2; exit 2; }

M_WABA="REEMPLAZAR_WABA_ID_${X}"
M_RUTA="REEMPLAZAR_RUTA_RECEPTOR_${X}"

# Filtro de salida: tacha los dos valores en todo lo que se imprima. Los valores
# llegan por el entorno (V1, V2), no por argumentos. Sin valores aún, pasa tal cual.
WABA="" ; RUTA="" ; URL=""
filtrar() {
  V1="$WABA" V2="$RUTA" V3="$URL" awk '
    function tachar(s, v,   i, r) {
      if (v == "") return s
      r = ""
      while ((i = index(s, v)) > 0) { r = r substr(s, 1, i - 1) "«valor»"; s = substr(s, i + length(v)) }
      return r s
    }
    { l = tachar($0, ENVIRON["V3"]); l = tachar(l, ENVIRON["V1"]); l = tachar(l, ENVIRON["V2"]); print l }'
}
fallar() { echo "$1" | filtrar >&2; exit "${2:-1}"; }

# --- 1. Lectura en la VM: solo el archivo de este alias, solo dos campos ------
# El alias ya está validado (cliente + dígitos): no necesita comillas especiales.
# `sudo sh -c` expande el glob con permisos de root (la carpeta y los archivos son 0600).
# stderr remoto y local se descartan: ni un error de jq o de sudo puede arrastrar un valor.
REMOTO="d=\"\$HOME/${CARPETA_REMOTA}\"; sudo sh -c 'jq -c --arg a \"${ALIAS}\" \"select(.alias == \\\$a) | {w: (.wabaId | tostring), u: .destinationUrl}\" \"\$1\"/*.json' _ \"\$d\" 2>/dev/null"
SALIDA="$(ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST_SSH" "$REMOTO" 2>/dev/null)" \
  || fallar "✗ No se pudo leer el cliente del receptor en la VM (ssh o sudo fallaron)."
N="$(printf '%s\n' "$SALIDA" | grep -c . || true)"
[ "$N" = "1" ] || { unset SALIDA; fallar "✗ Se esperaba UN archivo con ese alias y hay $N: no se escribe nada."; }

WABA="$(jq -r '.w // empty' <<<"$SALIDA" 2>/dev/null || true)"
URL="$(jq -r '.u // empty' <<<"$SALIDA" 2>/dev/null || true)"
unset SALIDA
# `[[ =~ ]]` compara la cadena ENTERA: con grep, un valor de varias líneas pasaría si una cumple.
[[ "$WABA" =~ ^[0-9]{6,25}$ ]] \
  || fallar "✗ El wabaId no tiene forma válida (6 a 25 dígitos): no se escribe nada."
[[ "$URL" =~ ^https://[^/@]+/webhook/[0-9a-f-]{36}$ ]] \
  || fallar "✗ destinationUrl no tiene la forma https://<host>/webhook/<uuid>: no se escribe nada."
RUTA="${URL##*/webhook/}"

# --- 2. Seco o aplicar --------------------------------------------------------
if [ "$APLICAR" -eq 0 ]; then
  {
    echo "Seco: el cliente ${ALIAS} se leyó en la VM con forma válida (valores no mostrados)."
    echo "  Con --aplicar se escribirían estas filas:"
    echo "    ${M_WABA}  <- wabaId"
    echo "    ${M_RUTA}  <- tramo final de destinationUrl"
  } | filtrar
  exit 0
fi

escribir() {  # $1 = marcador, $2 = valor; el valor viaja por el entorno, no por argumentos
  local args=(--marcador "$1")
  [ "$REEMPLAZAR" -eq 1 ] && args+=(--reemplazar)
  MARCADOR_VALOR="$2" "$AQUI/marcador-local.sh" "${args[@]}" 2>&1 | filtrar
  return "${PIPESTATUS[0]}"
}
escribir "$M_WABA" "$WABA" || fallar "✗ No se pudo escribir $M_WABA."
escribir "$M_RUTA" "$RUTA" || fallar "✗ No se pudo escribir $M_RUTA."
echo "✓ Filas ${M_WABA} y ${M_RUTA} procesadas (valores no mostrados)." | filtrar
