#!/usr/bin/env bash
# url-de-entrada.sh — ver scripts/url-de-entrada.mjs (simula por defecto; --aplicar lee el flujo vivo y escribe la URL en un archivo 0600 fuera del repo, sin imprimirla).
set -euo pipefail
exec node "$(dirname "${BASH_SOURCE[0]}")/url-de-entrada.mjs" "$@"
