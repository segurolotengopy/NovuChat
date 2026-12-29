#!/usr/bin/env bash
# Carga por lote los accesos «Abrir CRM» de varios comercios en producción, EN SECO por omisión.
# Llama, comercio por comercio, a `nube-crm-claves.sh --agregar-acceso`, que es quien valida y escribe. Aquí
# solo se juntan los datos: la clave de tickets y el enlace pasan por una tubería, nunca por la pantalla ni un argumento.
#
#   ./scripts/cargar-accesos-crm.sh --mapa <archivo.json> [--solo <tenant>] [--aplicar --confirmo produccion]
#
# El mapa NO lleva valores, solo alias y rutas: { "url_web": "https://…", "comercios": [ { "novuchat_tenant_id",
# "ticket_key_id", "ruta_clave_ticket", "ruta_token_portal" } ] }. El archivo del portal trae el token o el enlace completo.
# Se detiene en el primer fallo. Repetirlo es seguro: el comercio que ya tiene un acceso se salta SIN compararlo con el mapa;
# para rotar una clave o un enlace, primero `nube-crm-claves.sh --quitar-acceso`.
# Salida: 0 todo cargado · 1 el seco encontró algo pendiente · 2 uso o salvaguarda · 3 error de ejecución.
set +x
set -euo pipefail
cd "$(dirname "$0")/.."
NUBE="./scripts/nube-crm-claves.sh"
MAPA=""; SOLO=""; APLICAR=0; CONFIRMO=""
while [[ $# -gt 0 ]]; do
  case "$1" in --mapa|--solo|--confirmo) [[ $# -ge 2 && -n "$2" ]] || { echo "✗ $1 necesita un valor" >&2; exit 2; } ;; esac
  case "$1" in
    --mapa)     MAPA="$2"; shift 2 ;;
    --solo)     SOLO="$2"; shift 2 ;;
    --aplicar)  APLICAR=1; shift ;;
    --confirmo) CONFIRMO="$2"; shift 2 ;;
    *) echo "✗ Opción desconocida. Uso: --mapa <archivo.json> [--solo <tenant>] [--aplicar --confirmo produccion]" >&2; exit 2 ;;
  esac
done
[[ -n "$MAPA" ]] || { echo "✗ Falta --mapa" >&2; exit 2; }
if (( APLICAR )) && [[ "$CONFIRMO" != produccion ]]; then echo "✗ --aplicar exige --confirmo produccion. No se escribió nada." >&2; exit 2; fi

# Regular, propio, no vacío y de modo 600: un archivo de secretos que otros pueden leer o cambiar no se usa.
privado() { [[ -f "$1" && ! -L "$1" && -O "$1" && -s "$1" && "$(stat -c '%a' "$1")" == 600 ]]; }
privado "$MAPA" || { echo "✗ El mapa falta, está vacío, es ajeno o no tiene modo 600" >&2; exit 2; }

LISTA="$(python3 -I -c '
import json, re, sys
from urllib.parse import urlsplit
try:
    d = json.load(open(sys.argv[1], encoding="utf-8"))
    web, cs = d["url_web"].rstrip("/"), d["comercios"]
    u = urlsplit(web)
    assert u.scheme == "https" and re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", u.netloc) and web == "https://" + u.netloc, "url_web"
    assert cs, "sin comercios"
    filas = [[c[k] for k in ("novuchat_tenant_id", "ticket_key_id", "ruta_clave_ticket", "ruta_token_portal")] for c in cs]
    for t, k, a, b in filas:
        assert re.fullmatch(r"[a-z0-9][a-z0-9-]{2,59}", t), "comercio"
        assert re.fullmatch(r"[A-Za-z0-9_-]{3,80}", k), "alias"
        assert all(re.fullmatch(r"/[^\t\r\n]+", r) for r in (a, b)), "ruta"
    for i in range(4):
        assert len({f[i] for f in filas}) == len(filas), "dato repetido entre comercios"
    rutas = [r for f in filas for r in f[2:]]
    assert len(set(rutas)) == len(rutas), "ruta repetida"
except AssertionError as e:
    sys.exit("✗ Mapa inválido: %s" % e)
except Exception as e:
    sys.exit("✗ Mapa ilegible: %s" % type(e).__name__)
for f in filas: print("\t".join([web] + f))
' "$MAPA")" || exit 2

# <web> <ruta clave> <ruta portal>: dos líneas, clave y enlace. `printf` es interno: no deja argumentos a la vista.
# Las formas son las que genera el alta del CRM (clave: 64 hexadecimales; token: 32 caracteres base64url). Exigirlas impide
# que dos rutas invertidas pongan la clave dentro del enlace.
enviar() {
  local clave portal
  IFS= read -r clave <"$2" || [[ -n "$clave" ]] || return 1
  IFS= read -r portal <"$3" || [[ -n "$portal" ]] || return 1
  portal="${portal#"$1/p/"}"
  [[ "$clave" =~ ^[0-9a-f]{64}$ && "$portal" =~ ^[A-Za-z0-9_-]{32}$ ]] || return 1
  printf '%s\n%s/p/%s\n' "$clave" "$1" "$portal"
}

# Primero se comprueba TODO el lote: no se empieza a escribir con un archivo que falta o no sirve más adelante.
VISTOS=0
while IFS=$'\t' read -r WEB T _ RC RP; do
  [[ -z "$SOLO" || "$SOLO" == "$T" ]] || continue
  VISTOS=$((VISTOS + 1))
  { privado "$RC" && privado "$RP"; } || { echo "✗ $T: falta un archivo, está vacío, es ajeno o no tiene modo 600. No se escribió nada." >&2; exit 2; }
  enviar "$WEB" "$RC" "$RP" >/dev/null || { echo "✗ $T: la clave o el enlace no tienen la forma esperada (¿rutas invertidas?). No se escribió nada." >&2; exit 2; }
done <<<"$LISTA"
(( VISTOS )) || { echo "✗ Ese comercio no está en el mapa" >&2; exit 2; }
echo "Comercios del lote: $VISTOS. Archivos en regla."

# El diagnóstico de un comercio, sin escribir. Deja ESTA, WEBHOOKS y ACCESOS; todo lo que no se entienda detiene el lote.
diagnosticar() {
  local salida rc=0
  salida="$("$NUBE" --agregar-acceso "$1" --key-id-ticket "$2" </dev/null 2>&1)" || rc=$?
  if [[ "$salida" =~ tiene\ ([0-9]+)\ clave.*\ y\ ([0-9]+)\ acceso.*lo\ pedido\ está\ (presente|ausente) ]]; then
    WEBHOOKS="${BASH_REMATCH[1]}"; ACCESOS="${BASH_REMATCH[2]}"; ESTA="${BASH_REMATCH[3]}"
    [[ "$ESTA" == presente ]] || (( rc == 1 )) || { echo "✗ $1: diagnóstico inesperado (salida $rc). Se detiene." >&2; exit 3; }
  else printf '%s\n' "$salida" >&2; echo "✗ $1: el diagnóstico falló (salida $rc). Se detiene." >&2; exit 3; fi
}
# Una lectura atrasada del secreto haría escribir un mapa sin lo recién cargado: si los conteos no cuadran, no se sigue.
cuadra() {
  (( WEBHOOKS == WEBHOOKS_0 && ACCESOS == ACCESOS_0 + CARGADOS )) || {
    echo "✗ Los conteos no cuadran: hay $WEBHOOKS de webhook y $ACCESOS acceso(s); se esperaban $WEBHOOKS_0 y $((ACCESOS_0 + CARGADOS)). Se detiene: NO despliegue y corra el seco en unos minutos." >&2; exit 3; }
}

PENDIENTES=0; CARGADOS=0; WEBHOOKS_0=""; ACCESOS_0=""; ULTIMO=()
while IFS=$'\t' read -r -u 4 WEB T K RC RP; do
  [[ -z "$SOLO" || "$SOLO" == "$T" ]] || continue
  echo; echo "== $T"
  diagnosticar "$T" "$K"
  [[ -n "$WEBHOOKS_0" ]] || { WEBHOOKS_0="$WEBHOOKS"; ACCESOS_0="$ACCESOS"; }
  cuadra
  if [[ "$ESTA" == presente ]]; then echo "  ya tiene un acceso (no se comparó con el mapa): se salta"; continue; fi
  PENDIENTES=$((PENDIENTES + 1))
  if (( ! APLICAR )); then echo "  pendiente de cargar"; continue; fi
  enviar "$WEB" "$RC" "$RP" | "$NUBE" --agregar-acceso "$T" --key-id-ticket "$K" --aplicar --confirmo produccion \
    || { echo "✗ $T: no se cargó. Se detiene; cargados en esta corrida: $CARGADOS." >&2; exit 3; }
  CARGADOS=$((CARGADOS + 1)); ULTIMO=("$T" "$K")
done 4<<<"$LISTA"
echo
if (( CARGADOS )); then diagnosticar "${ULTIMO[@]}"; cuadra; fi
echo "Quedan $WEBHOOKS clave(s) de webhook y $ACCESOS acceso(s)."
if (( APLICAR )); then echo "Hecho: $CARGADOS cargado(s). Corra el seco otra vez antes de desplegar; las Functions lo ven recién al desplegarse."
elif (( PENDIENTES )); then echo "Seco: $PENDIENTES pendiente(s). No se escribió nada."; exit 1
else echo "Seco: no falta nada."; fi
