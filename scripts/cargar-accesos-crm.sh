#!/usr/bin/env bash
# Carga por lote los accesos «Abrir CRM» de varios comercios en producción, EN SECO por omisión.
# Llama, comercio por comercio, a `nube-crm-claves.sh --agregar-acceso`, que es quien valida y escribe. Aquí
# solo se juntan los datos: la clave de tickets y el enlace pasan por una tubería, nunca por la pantalla ni un argumento.
#
#   ./scripts/cargar-accesos-crm.sh --mapa <archivo.json> [--solo <tenant>] [--aplicar --confirmo produccion]
#
# El mapa NO lleva valores, solo alias y rutas: { "url_web": "https://…", "comercios": [ { "novuchat_tenant_id",
# "ticket_key_id", "ruta_clave_ticket", "ruta_token_portal" } ] }. El archivo del portal trae el token o el enlace completo.
# Se detiene en el primer fallo. Repetirlo es seguro: lo que ya está cargado se salta.
# Salida: 0 todo cargado · 1 el seco encontró algo pendiente · 2 uso o salvaguarda · 3 error de ejecución.
set +x
set -euo pipefail
cd "$(dirname "$0")/.."
NUBE="./scripts/nube-crm-claves.sh"
MAPA=""; SOLO=""; APLICAR=0; CONFIRMO=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --mapa)     MAPA="${2:?--mapa necesita un archivo}"; shift 2 ;;
    --solo)     SOLO="${2:?--solo necesita un comercio}"; shift 2 ;;
    --aplicar)  APLICAR=1; shift ;;
    --confirmo) CONFIRMO="${2:?--confirmo necesita produccion}"; shift 2 ;;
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

# Primero se comprueba TODO el lote: no se empieza a escribir con un archivo que falta más adelante.
VISTOS=0
while IFS=$'\t' read -r _ T _ RC RP; do
  [[ -z "$SOLO" || "$SOLO" == "$T" ]] || continue
  VISTOS=$((VISTOS + 1))
  { privado "$RC" && privado "$RP"; } || { echo "✗ $T: falta un archivo, está vacío, es ajeno o no tiene modo 600. No se escribió nada." >&2; exit 2; }
done <<<"$LISTA"
(( VISTOS )) || { echo "✗ Ese comercio no está en el mapa" >&2; exit 2; }
echo "Comercios del lote: $VISTOS. Archivos en regla."

enviar() { # <web> <ruta clave> <ruta portal>: dos líneas, clave y enlace. `printf` es interno: no deja argumentos a la vista.
  local clave portal
  IFS= read -r clave <"$2" || [[ -n "$clave" ]]
  IFS= read -r portal <"$3" || [[ -n "$portal" ]]
  [[ "$portal" == https://* ]] || portal="$1/p/$portal"
  [[ "$portal" == "$1/p/"* ]] || return 1
  printf '%s\n%s\n' "$clave" "$portal"
}

PENDIENTES=0; CARGADOS=0
while IFS=$'\t' read -r -u 4 WEB T K RC RP; do
  [[ -z "$SOLO" || "$SOLO" == "$T" ]] || continue
  echo; echo "== $T"
  rc=0; SECO="$("$NUBE" --agregar-acceso "$T" --key-id-ticket "$K" </dev/null 2>&1)" || rc=$?
  if [[ "$SECO" == *"lo pedido está presente"* ]]; then echo "  ya cargado: se salta"; continue; fi
  (( rc == 1 )) || { printf '%s\n' "$SECO" >&2; echo "✗ $T: el diagnóstico falló (salida $rc). Se detiene." >&2; exit 3; }
  PENDIENTES=$((PENDIENTES + 1))
  if (( ! APLICAR )); then echo "  pendiente de cargar"; continue; fi
  enviar "$WEB" "$RC" "$RP" | "$NUBE" --agregar-acceso "$T" --key-id-ticket "$K" --aplicar --confirmo produccion \
    || { echo "✗ $T: no se cargó. Se detiene; cargados en esta corrida: $CARGADOS." >&2; exit 3; }
  CARGADOS=$((CARGADOS + 1))
done 4<<<"$LISTA"
echo
if (( APLICAR )); then echo "Hecho: $CARGADOS cargado(s). Falta desplegar para que las Functions lo vean."
elif (( PENDIENTES )); then echo "Seco: $PENDIENTES pendiente(s). No se escribió nada."; exit 1
else echo "Seco: no falta nada."; fi
