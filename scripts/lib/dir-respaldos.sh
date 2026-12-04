# shellcheck shell=bash
# =============================================================================
# dir-respaldos.sh — el directorio donde van los respaldos previos a publicar
# (`respaldo-<id>-<fecha>.local.json`, `respaldo-estado-<id>-<fecha>.local.json`).
# Se carga con `source`.
#
# POR QUÉ. Regla 7 del estándar de SeguridadGeneral (decisión de Andres,
# 04/12/2026): el respaldo va en la CARPETA PRINCIPAL del proyecto, nunca solo
# en el worktree. El 03/12 se borraron 384 worktrees y con ellos se perdió el
# respaldo del flujo vivo de un cliente hecho el 02/12 dentro de uno.
#
# `dir_respaldos` imprime la ruta absoluta `<carpeta principal>/Flujos`. La
# carpeta principal es el padre del directorio común de git. Si el directorio de
# trabajo no es un repositorio, avisa por stderr y cae a `$PWD/Flujos`, que es
# lo que se hacía antes. El patrón `*.local.json` ya está ignorado por git.
# =============================================================================
dir_respaldos() {
  local comun
  if comun="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" && [[ -n "$comun" ]]; then
    printf '%s/Flujos\n' "$(dirname "$comun")"
  else
    echo "AVISO: no es un repositorio git; el respaldo queda en $PWD/Flujos (no en la carpeta principal)." >&2
    printf '%s/Flujos\n' "$PWD"
  fi
}
