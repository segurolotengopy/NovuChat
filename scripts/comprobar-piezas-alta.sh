#!/bin/bash -p
# COMPRUEBA LAS PIEZAS DEL ALTA de un comercio (docs/alta-cliente/piezas-del-alta.json). SOLO LECTURA: no existe `--aplicar` ni forma de escribir.
# Envoltorio de `admin/scripts/plataforma/comprobar-piezas-alta.mjs` SIN que nadie escriba, vea ni pegue el proyecto: se lee DENTRO del proceso
# (ver `scripts/lib/valores-del-comercio.sh`) y nada del proyecto se imprime.
#
#   ./scripts/comprobar-piezas-alta.sh --tenant <comercio> --entorno staging|produccion [--env <ruta absoluta del .env del flujo>]
#
# Sin `--env`, las piezas que dependen del flujo vivo quedan «sin comprobar». Con `--env` se lee el flujo vivo de n8n (un GET) y se comprueba
# que es del `--tenant`. Salida: 0 ninguna pieza falta ni quedó sin comprobar; 1 falta una pieza; 2 uso o salvaguarda (nada leído);
# 3 error de lectura, o piezas sin comprobar y ninguna falta; el alta NO se da por terminada si no es 0.
case "$-" in *p*) ;; *) exec /bin/bash -p -- "$0" "$@" ;; esac
# H4 (revisión de #1141): el arranque no hereda comportamiento del entorno de quien llama: modo privilegiado (-p: ni BASH_ENV ni funciones importadas),
# sin BASH_ENV/ENV, sin funciones, y un PATH de sistema fijo. Los ejecutables que hacen falta se resuelven ANTES por ruta absoluta.
unset BASH_ENV ENV
while IFS= read -r f; do builtin unset -f "$f"; done < <(compgen -A function)
NODO="$(command -v node || true)"
[[ "$NODO" == /* && -x "$NODO" ]] || { echo "✗ No encuentro node (ruta absoluta y ejecutable)" >&2; exit 2; }
PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"; export PATH
hash -r
set -euo pipefail
case "$-" in *x*) echo "✗ xtrace activo: no se leyó nada." >&2; exit 2 ;; esac
[[ "${SHELLOPTS:-}" != *xtrace* ]] || { echo "✗ SHELLOPTS=xtrace en el entorno: no se leyó nada." >&2; exit 2; }
set +x
ESTE="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$ESTE")/.." || exit 1
# shellcheck source=lib/valores-del-comercio.sh
source "scripts/lib/valores-del-comercio.sh"
ayuda() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$ESTE"; }

TENANT=""; ENTORNO=""; ENVFLUJO=""; CON_ENV=0
necesita() { [[ $# -ge 2 ]] || { echo "✗ $1 requiere un valor" >&2; exit 2; }; }
# Una opción repetida se rechaza (la segunda no pisa a la primera en silencio).
declare -A VISTAS=()
una_vez() { [[ -z "${VISTAS[$1]:-}" ]] || { echo "✗ opción repetida: $1" >&2; exit 2; }; VISTAS[$1]=1; }
while [[ $# -gt 0 ]]; do
  case "$1" in
    --tenant)   una_vez --tenant; necesita "$@"; TENANT="$2"; shift 2 ;;
    --entorno)  una_vez --entorno; necesita "$@"; ENTORNO="$2"; shift 2 ;;
    --env)      una_vez --env; necesita "$@"; ENVFLUJO="$2"; CON_ENV=1; shift 2 ;;
    -h|--help)  ayuda; exit 0 ;;
    *) echo "✗ Opción desconocida (este envoltorio solo lee; ver --help)" >&2; exit 2 ;;
  esac
done
[[ "$TENANT" =~ ^[a-z0-9][a-z0-9-]{2,59}$ ]] || { echo "✗ --tenant: id de comercio (minúsculas, dígitos y guiones)" >&2; exit 2; }
[[ "$ENTORNO" == staging || "$ENTORNO" == produccion ]] || { echo "✗ --entorno: staging o produccion" >&2; exit 2; }
[[ ! "$TENANT" =~ ^(novuchat.*|ensayo|demo(-.*)?)$ ]] || { echo "✗ --tenant: los demos y NovuChat no se leen con este envoltorio" >&2; exit 2; }
if (( CON_ENV )); then
  # El .env del flujo lo abre el script de nodo (no este envoltorio). Ruta absoluta, archivo común y nombre `.env…`.
  [[ "$ENVFLUJO" == /* && -f "$ENVFLUJO" && "$(basename "$ENVFLUJO")" == .env* ]] || { echo "✗ --env: ruta absoluta a un archivo .env existente" >&2; exit 2; }
fi

resolver_proyecto "$ENTORNO"
# El script de nodo toma el id del proyecto de la lista blanca del ENTORNO de su proceso (`--entorno`), nunca de la línea de comandos.
export GCP_PROJECT_ID_STAGING="$ID_STG" GCP_PROJECT_ID_PROD="$ID_PROD"

ARGS=(--entorno "$ENTORNO" --tenant "$TENANT")
if (( CON_ENV )); then ARGS+=(--env "$ENVFLUJO"); fi

set +e
# Ctrl-C le llega a Node (avisa en qué punto quedó): el filtro lo ignora para que ese aviso se vea. Node corre con entorno de lista blanca.
ejecutar_nodo_aislado scripts/plataforma/comprobar-piezas-alta.mjs "${ARGS[@]}" 2>&1 | { trap '' INT; filtrar_valores "$ID_PROD" "$ID_STG"; }
ESTADOS=("${PIPESTATUS[@]}")
set -e
exit "${ESTADOS[0]}"
