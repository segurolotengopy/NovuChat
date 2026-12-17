#!/usr/bin/env bash
# Pieza común de los cargadores de NovuTienda: lee UN secreto de Secret Manager de OTRO proyecto (el de origen) por
# tubería, sin que el valor pase por la pantalla, los argumentos, el entorno exportado, el historial ni un archivo.
# Se carga con `source`; no se ejecuta sola. La usan `cargar-credencial-catalogo.sh`, `agregar-entrada-novutienda.sh`
# y `nube-novutienda-catalogo.sh` en su modo `--desde-secreto` / `--cargar-desde-secreto`.
#
#   origen_validar <proyecto_origen> <NOMBRE[:versión]> <proyecto_destino>
#       Valida la forma del proyecto, del nombre y de la versión (número o latest), que el origen no sea el destino
#       (con destino vacío, p. ej. n8n, no se compara) y que NOVUCHAT_GCLOUD_ORIGEN sea un directorio propio, de ruta
#       absoluta y sin escritura para el grupo ni para otros. Si algo falla, SALE 2 (no llamó a gcloud).
#   origen_leer
#       Imprime el valor por stdout y, por stderr, solo «versión de origen N». Falla cerrado: sale 3 sin imprimir valores.
#
# La configuración de gcloud del origen es EXPLÍCITA (NOVUCHAT_GCLOUD_ORIGEN, sin valor por omisión) y nunca se escribe con
# `gcloud config set`: cada llamada la lleva en CLOUDSDK_CONFIG, dentro de un subshell que descarta toda otra CLOUDSDK_*.
# NOVUCHAT_GCLOUD_ORIGEN_CUENTA (opcional) fija la cuenta de esa configuración.

origen_validar() {
  local p="${1:-}" n="${2:-}" destino="${3:-}" nombre ver dir info
  if ! [[ "$p" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]]; then
    echo "✗ --desde-secreto: el proyecto de origen no tiene la forma de un id de Google Cloud" >&2; exit 2
  fi
  if [[ -n "$destino" && "$p" == "$destino" ]]; then
    echo "✗ --desde-secreto: el proyecto de origen no puede ser el de destino" >&2; exit 2
  fi
  nombre="${n%%:*}"; ver="latest"
  if [[ "$n" == *:* ]]; then ver="${n#*:}"; fi
  if ! [[ "$nombre" =~ ^[A-Z][A-Z0-9_]{2,254}$ ]]; then
    echo "✗ --desde-secreto: el nombre del secreto tiene que ser MAYÚSCULAS, dígitos y guion bajo" >&2; exit 2
  fi
  if ! [[ "$ver" =~ ^([0-9]+|latest)$ ]]; then
    echo "✗ --desde-secreto: la versión tiene que ser un número o latest" >&2; exit 2
  fi
  dir="${NOVUCHAT_GCLOUD_ORIGEN:-}"
  if [[ -z "$dir" || "$dir" != /* || ! -d "$dir" ]]; then
    echo "✗ NOVUCHAT_GCLOUD_ORIGEN: falta o no es la ruta absoluta de un directorio (la configuración de gcloud del origen; no tiene valor por omisión)" >&2; exit 2
  fi
  info="$(stat -c '%u %a' -- "$dir" 2>/dev/null || true)"
  if [[ "${info%% *}" != "$(id -u)" ]] || ! [[ "${info##* }" =~ ^[0-7]+$ ]] || (( (8#${info##* } & 8#022) != 0 )); then
    echo "✗ NOVUCHAT_GCLOUD_ORIGEN: el directorio tiene que ser del usuario y sin escritura para el grupo ni para otros" >&2; exit 2
  fi
  if [[ -n "${NOVUCHAT_GCLOUD_ORIGEN_CUENTA:-}" ]] && ! [[ "$NOVUCHAT_GCLOUD_ORIGEN_CUENTA" =~ ^[A-Za-z0-9._%+@-]{3,254}$ ]]; then
    echo "✗ NOVUCHAT_GCLOUD_ORIGEN_CUENTA: forma de cuenta inválida" >&2; exit 2
  fi
  ORIGEN_PROYECTO="$p"; ORIGEN_NOMBRE="$nombre"; ORIGEN_VERSION="$ver"
}

# Un gcloud con SOLO la configuración del origen: `env` descarta toda CLOUDSDK_* heredada y fija las del origen únicamente
# para ese proceso (nada se exporta en el shell del script).
origen_gcloud() {
  local a=() v
  for v in "${!CLOUDSDK_@}"; do a+=(-u "$v"); done
  a+=("CLOUDSDK_CONFIG=$NOVUCHAT_GCLOUD_ORIGEN" "CLOUDSDK_CORE_DISABLE_FILE_LOGGING=true")   # gcloud escribe en texto plano lo que imprime en $CLOUDSDK_CONFIG/logs
  if [[ -n "${NOVUCHAT_GCLOUD_ORIGEN_CUENTA:-}" ]]; then a+=("CLOUDSDK_CORE_ACCOUNT=$NOVUCHAT_GCLOUD_ORIGEN_CUENTA"); fi
  env "${a[@]}" gcloud "$@"
}

# Subshell: nada de lo que se asigna acá llega al resto del script.
origen_leer() (
  local nombre_completo num valor
  local fallo="✗ no se pudo leer el secreto de origen (¿cuenta sin acceso o sin sesión?): no se escribió nada"
  # latest (o el número pedido) se resuelve a un número ANTES de leer, y ese número es el que se imprime.
  nombre_completo="$(origen_gcloud secrets versions describe "$ORIGEN_VERSION" --secret="$ORIGEN_NOMBRE" --project="$ORIGEN_PROYECTO" --format='value(name)' 2>/dev/null)" \
    || { echo "$fallo" >&2; exit 3; }
  num="${nombre_completo##*/}"
  [[ "$num" =~ ^[0-9]+$ ]] || { echo "$fallo" >&2; exit 3; }
  # El centinela «x» conserva los saltos de línea finales del valor (la sustitución de comandos los recortaría).
  valor="$(origen_gcloud secrets versions access "$num" --secret="$ORIGEN_NOMBRE" --project="$ORIGEN_PROYECTO" 2>/dev/null && printf x)" \
    || { echo "$fallo" >&2; exit 3; }
  valor="${valor%x}"
  [[ -n "$valor" ]] || { echo "$fallo" >&2; exit 3; }
  echo "  · versión de origen $num" >&2
  printf '%s' "$valor"
)
