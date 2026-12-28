#!/usr/bin/env bash
# Guarda la clave de Anthropic de las PRUEBAS (batería con el modelo real) en `.env.haiku-pruebas`, en la carpeta principal.
# No toca n8n, ni la clave de producción, ni `.env.haiku`.
#
# LA CLAVE SE PIDE EN LA TERMINAL, sin eco. No viaja por argumentos, no se imprime y no queda en el historial. Antes de
# guardarla se comprueba con una lectura gratuita de la lista de modelos (GET /v1/models); si no sirve, no se escribe nada.
#
#   ./scripts/guardar-clave-de-pruebas.sh                  pide la clave y la guarda; se niega si el archivo ya existe
#   ./scripts/guardar-clave-de-pruebas.sh --reemplazar     lo mismo, pero reemplaza la clave de pruebas anterior
#   ./scripts/guardar-clave-de-pruebas.sh --comprobar      no pide nada: dice si la clave guardada sirve
#
# Uso en las pruebas: HAIKU_API_REAL=1 HAIKU_ENV=<ruta de .env.haiku-pruebas>. Sale 2 por mal uso y 1 si no se guardó.
set +x
set -euo pipefail
cd "$(dirname "$0")/.."
RAIZ="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
DESTINO="$RAIZ/.env.haiku-pruebas"
MODO="${1:-guardar}"
[[ $# -le 1 && ( "$MODO" == guardar || "$MODO" == --reemplazar || "$MODO" == --comprobar ) ]] || { echo "Uso: $0 [--reemplazar | --comprobar]" >&2; exit 2; }
git -C "$RAIZ" check-ignore -q -- "$DESTINO" || { echo "✗ git no ignora el archivo de destino: no se escribe una clave ahí" >&2; exit 1; }
[[ ! -L "$DESTINO" ]] || { echo "✗ el destino es un enlace simbólico" >&2; exit 1; }

# La clave entra por la entrada estándar; solo sale el código HTTP.
probar() {
  env -u NODE_OPTIONS node -e '
    let k = ""; process.stdin.on("data", (d) => { k += d; }).on("end", async () => {
      try {
        const r = await fetch("https://api.anthropic.com/v1/models?limit=1", { redirect: "error", signal: AbortSignal.timeout(20000),
          headers: { "x-api-key": k.trim(), "anthropic-version": "2023-06-01" } });
        console.log(r.status);
      } catch { console.log("sin_respuesta"); }
    });'
}

clave=""; temporal=""
trap 'unset clave; [[ -z "$temporal" ]] || rm -f -- "$temporal"' EXIT
if [[ "$MODO" == --comprobar ]]; then
  [[ -f "$DESTINO" ]] || { echo "✗ todavía no hay clave de pruebas guardada" >&2; exit 1; }
  estado="$(sed -n 's/^ANTHROPIC_API_KEY=//p' "$DESTINO" | tail -n1 | probar)"
  [[ "$estado" == 200 ]] || { echo "✗ la clave de pruebas no sirve (respuesta: $estado)" >&2; exit 1; }
  echo "✓ la clave de pruebas funciona"; exit 0
fi
[[ ! -e "$DESTINO" || "$MODO" == --reemplazar ]] || { echo "✗ ya hay una clave de pruebas guardada; use --reemplazar" >&2; exit 1; }
[[ -t 0 ]] || { echo "✗ hay que correrlo en una terminal: la clave la escribe una persona" >&2; exit 1; }

printf 'Pegue la clave de Anthropic y presione Enter (no se verá nada): ' >&2
IFS= read -r -s clave || true
printf '\n' >&2
[[ "$clave" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]] || { echo "✗ eso no tiene la forma de una clave de Anthropic: no se guardó nada" >&2; exit 1; }
estado="$(printf '%s' "$clave" | probar)"
[[ "$estado" == 200 ]] || { echo "✗ Anthropic no aceptó la clave (respuesta: $estado): no se guardó nada" >&2; exit 1; }
temporal="$(umask 077; mktemp "$DESTINO.XXXXXX")"
printf 'ANTHROPIC_API_KEY=%s\n' "$clave" > "$temporal"
chmod 600 "$temporal"
mv -f -- "$temporal" "$DESTINO"; temporal=""
echo "✓ clave de pruebas guardada y comprobada"
