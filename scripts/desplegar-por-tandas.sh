#!/usr/bin/env bash
# =============================================================================
# desplegar-por-tandas.sh — `firebase deploy` con las Cloud Functions por tandas, cada pase con su compuerta.
# =============================================================================
# POR QUÉ (16/12/2026): la API de Cloud Functions de 2.ª gen admite 60 escrituras por 60 s por región, no ampliable
# (firebase.google.com/docs/functions/quotas), y firebase-tools 15.28.1 actualiza con concurrencia fija de 40 (sin opción
# para cambiarla); cada cupo cubre la escritura y su espera. Con 92 Functions en us-east1 el despliegue del 16/12 quedó a
# medias en staging y en producción (corrida del despliegue, intento 1: cuota y «unexpected state», 12 Functions sin confirmar y
# Hosting sin publicar). Lo usan desplegar-staging y desplegar-produccion; desplegar-dev sigue con su pase único.
#
# PASES, en orden; cada uno solo si el anterior pasó su compuerta:
#   0.     lo de SOLO que no es `functions` ni `hosting*` (reglas, índices, Storage);
#   tandas hasta TAMANO_TANDA Functions cada una, balanceadas (92 con 40 = 3 tandas de 31 o menos):
#          --only functions:admin:a,functions:admin:b,…; antes de cada una se espera max(0, 65 − segundos desde el inicio
#          del ÚLTIMO intento de la anterior);
#   final  `functions` y `hosting*` tal como vienen en SOLO: las Functions ya actualizadas salen «Skipped» y Hosting se
#          publica al final, solo si todo lo anterior terminó. La compuerta aplica además R8 (cobertura de las tandas).
# Si SOLO no trae el elemento `functions`, o FUNCTIONS_CAMBIARON es exactamente «false» (preparar: el diff no toca el paquete
# ni el .env de las Functions), un solo pase con SOLO, igual que antes de las tandas: sin --only por Function, firebase-tools
# omite por hash las que no cambiaron (las nombradas en --only nunca se omiten: `targetedByOnly`, planner.js). Vacío o
# cualquier otro valor: tandas, que reescriben las 92 (más lento, pero ante la duda se recupera).
#
# CADA PASE es el bucle de siempre: hasta 3 intentos, 70 s de espera (ESPERA_REINTENTO_CUOTA) solo si la compuerta declara
# el fallo reintentable, y un registro acumulado PROPIO del pase. «unexpected state» sigue fatal en producción y con su
# excepción solo en staging (AVISO_SERVICIO_NO_FATAL llega del entorno del paso). Ninguna regla de la compuerta se relaja.
#
# CONTROL PREVIO, de solo lectura: `firebase functions:list --json`. Si la nube tiene en el codebase admin una Function
# que no está en el código y FORZAR está vacío, falla ANTES de escribir nada y la nombra: sin --force, firebase-tools
# aborta el despliegue entero ante una retirada en modo no interactivo (promptForFunctionDeletion), y con tandas ese
# aborto llegaría recién en el pase final, con todas las Functions ya actualizadas y Hosting sin publicar. Si la lectura
# falla o su JSON no se entiende, se avisa con ::warning:: que el control no corrió y se sigue: el pase final aborta igual.
# Formato verificado en firebase-tools 15.28.1 (y 15.27.0): lib/bin/cli.js no imprime registros con --json,
# lib/command.js escribe {"status":"success","result":<lo que devuelve el comando>}, lib/commands/functions-list.js
# devuelve los endpoints, y lib/gcp/cloudfunctionsv2.js toma `codebase` de la etiqueta firebase-functions-codebase.
#
# ENTRADAS (entorno): PROYECTO, SOLO, MENSAJE (--message), TAMANO_TANDA (si SOLO trae functions), FORZAR («--force» o
#   vacío), SITIO_CONSOLA, SITIO_CATALOGO, RUNNER_TEMP, GITHUB_OUTPUT. Se corre desde admin/ (lee functions/lib/index.js).
#   FUNCTIONS_CAMBIARON (salida functions_cambio de preparar). ESPERA_REINTENTO_CUOTA y ESPERA_ENTRE_TANDAS (70 y 65) solo las cambian las pruebas.
# SALIDAS ($GITHUB_OUTPUT): firebase_corrio, completo, hosting_publicado, functions_pendientes y candidatas (la unión de
#   todos los pases, escrita una sola vez). Si falla un pase anterior al final: completo=false y hosting_publicado=ninguno
#   (Hosting no se tocó: el rollback no corre); si falla el final, lo que diga su compuerta.
# CÓDIGO: el de la compuerta del pase que falló (1), 0 si todo pasó; 2 por un error de uso.
# =============================================================================
set -euo pipefail
export LC_ALL=C

: "${PROYECTO:?falta PROYECTO}" "${SOLO:?falta SOLO}" "${MENSAJE:?falta MENSAJE}"
: "${RUNNER_TEMP:?falta RUNNER_TEMP}" "${GITHUB_OUTPUT:?falta GITHUB_OUTPUT}"
FORZAR="${FORZAR:-}"
SITIO_CONSOLA="${SITIO_CONSOLA:-}"
SITIO_CATALOGO="${SITIO_CATALOGO:-}"
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CODEBASE='admin' # el de firebase.json

REGISTRO="$RUNNER_TEMP/firebase-deploy.log"
ACUMULADO="$RUNNER_TEMP/firebase-deploy-acumulado.log"
REINTENTABLE="$RUNNER_TEMP/compuerta-reintentable"
SALIDA_PASE="$RUNNER_TEMP/compuerta-salida-pase"
REGISTRO_TANDAS="$RUNNER_TEMP/firebase-deploy-tandas.log"
candidatas=""
resultado=0
inicio_intento=0 # SECONDS al empezar el último intento de `firebase deploy` (la espera entre tandas se mide desde ahí)

terminar() {
  candidatas="$(tr ',' '\n' <<< "$candidatas" | awk 'NF && !visto[$0]++' | paste -sd, -)"
  echo "candidatas=$candidatas" >> "$GITHUB_OUTPUT"
  exit "$1"
}

# pase <--only> <previo|tanda|final> [VAR=valor para la compuerta…] → deja el veredicto en $resultado.
pase() {
  local solo_pase="$1" tipo="$2" intento veredicto=0 estados
  shift 2
  : > "$ACUMULADO"
  for intento in 1 2 3; do
    # Antes de CADA intento de un pase que publica Hosting: si el tope del paso lo corta entre «release complete» y la
    # compuerta, la salida no queda con un valor viejo («ninguno»), que saltaría el rollback (revisión de #1122).
    if [[ "$tipo" == final ]]; then
      echo "hosting_publicado=desconocido" >> "$GITHUB_OUTPUT"
    fi
    inicio_intento=$SECONDS
    set +e
    firebase deploy --only "$solo_pase" --project "$PROYECTO" --non-interactive ${FORZAR:+--force} \
      --message "$MENSAJE" 2>&1 | tee "$REGISTRO"
    estados=("${PIPESTATUS[@]}")
    set -e
    cat "$REGISTRO" >> "$ACUMULADO"
    : > "$REINTENTABLE"
    : > "$SALIDA_PASE"
    veredicto=0
    env "$@" GITHUB_OUTPUT="$SALIDA_PASE" REGISTRO="$REGISTRO" REGISTRO_ACUMULADO="$ACUMULADO" REINTENTABLE_EN="$REINTENTABLE" \
      CODIGO_FIREBASE="${estados[0]}" SOLO="$solo_pase" SITIO_CONSOLA="$SITIO_CONSOLA" SITIO_CATALOGO="$SITIO_CATALOGO" \
      bash "$AQUI/compuerta-registro-despliegue.sh" || veredicto=$?
    [[ "$veredicto" -eq 0 ]] && break
    if [[ "$intento" -lt 3 && "$(cat "$REINTENTABLE")" == si ]]; then
      echo "::warning::Cuota de escrituras de Cloud Functions excedida (intento $intento de 3): se espera y se repite el despliegue."
      sleep "${ESPERA_REINTENTO_CUOTA:-70}"
    else
      break
    fi
  done
  candidatas+=",$(sed -n 's/^candidatas=//p' "$SALIDA_PASE")"
  if [[ "$tipo" == tanda ]]; then cat "$ACUMULADO" >> "$REGISTRO_TANDAS"; fi
  if [[ "$tipo" == final ]]; then
    grep -E '^(completo|hosting_publicado|functions_pendientes)=' "$SALIDA_PASE" >> "$GITHUB_OUTPUT" || true
  elif [[ "$veredicto" -ne 0 ]]; then
    # Hosting no se tocó en este pase ni en los anteriores: «ninguno» es verdad y evita un rollback indebido.
    { echo "completo=false"; echo "hosting_publicado=ninguno"; grep '^functions_pendientes=' "$SALIDA_PASE" || true; } >> "$GITHUB_OUTPUT"
  fi
  resultado="$veredicto"
}

IFS=',' read -r -a ELEMENTOS <<< "${SOLO//[[:space:]]/}"
con_functions=no
for x in "${ELEMENTOS[@]}"; do [[ "$x" == functions ]] && con_functions=si; done

if [[ "$con_functions" == no || "${FUNCTIONS_CAMBIARON:-}" == false ]]; then
  echo "firebase_corrio=true" >> "$GITHUB_OUTPUT"
  pase "$SOLO" final
  terminar "$resultado"
fi

# La lista de Functions, del código que se va a desplegar (falla antes de escribir nada si no se puede armar).
lista="$(GCLOUD_PROJECT="$PROYECTO" node "$AQUI/listar-functions.cjs" functions/lib/index.js)"
mapfile -t FUNCIONES <<< "$lista"

# Control previo de retiradas (solo lectura).
retiradas=""
if nube="$(firebase functions:list --json --project "$PROYECTO")" \
  && en_nube="$(node -e '
    let d; try { d = JSON.parse(require("fs").readFileSync(0, "utf8")); } catch { process.exit(3); }
    if (!d || d.status !== "success" || !Array.isArray(d.result)) process.exit(3);
    const ids = [];
    for (const e of d.result) {
      if (!e || typeof e.id !== "string" || typeof e.codebase !== "string") process.exit(3);
      if (e.codebase === process.argv[1]) ids.push(e.id);
    }
    process.stdout.write(ids.join("\n"));' "$CODEBASE" <<< "$nube")"; then
  retiradas="$(comm -23 <(sed '/^$/d' <<< "$en_nube" | sort -u) <(printf '%s\n' "${FUNCIONES[@]}" | sort -u) | paste -sd, -)"
else
  echo "::warning::No se pudo leer o entender la lista de Functions desplegadas (firebase functions:list --json): el control previo de retiradas NO corrió. Si hay una retirada, el pase final aborta igual, pero después de las tandas."
fi
if [[ -n "$retiradas" ]]; then
  if [[ -z "$FORZAR" ]]; then
    echo "::error::Functions desplegadas que ya no están en el código: $retiradas. Sin --force firebase-tools aborta el despliegue entero en modo no interactivo; no se escribió nada. Bórrelas a propósito (FIREBASE_DEPLOY_FORCE para un despliegue, o firebase functions:delete) o vuelva a exportarlas."
    exit 1
  fi
  echo "::warning::FIREBASE_DEPLOY_FORCE activa: el pase final BORRA estas Functions, que ya no están en el código: $retiradas."
fi

# Tandas balanceadas de hasta TAMANO_TANDA.
[[ "${TAMANO_TANDA:-}" =~ ^[1-9][0-9]*$ ]] || { echo "::error::TAMANO_TANDA debe ser un entero positivo."; exit 2; }
n=${#FUNCIONES[@]}
cuantas=$(( (n + TAMANO_TANDA - 1) / TAMANO_TANDA ))
tam=$(( (n + cuantas - 1) / cuantas ))
TANDAS=()
for (( i = 0; i < n; i += tam )); do
  TANDAS+=("$(printf '%s\n' "${FUNCIONES[@]:i:tam}" | sed "s/^/functions:$CODEBASE:/" | paste -sd, -)")
done
# Cada Function en una sola tanda: lo repartido, junto y ordenado, es la lista, sin repetidos ni faltantes.
if [[ "$(tr ',' '\n' <<< "$(IFS=,; echo "${TANDAS[*]}")" | sed "s/^functions:$CODEBASE://" | sort)" != "$(printf '%s\n' "${FUNCIONES[@]}" | sort -u)" ]]; then
  echo "::error::Las tandas no cubren cada Function exactamente una vez."
  exit 2
fi

previo=()
final=()
for x in "${ELEMENTOS[@]}"; do
  case "$x" in
    functions|functions:*|hosting|hosting:*) final+=("$x") ;;
    '') ;;
    *) previo+=("$x") ;;
  esac
done

{ echo "firebase_corrio=true"; echo "completo=false"; echo "hosting_publicado=ninguno"; } >> "$GITHUB_OUTPUT"
if (( ${#previo[@]} > 0 )); then
  echo "Pase 0: $(IFS=,; echo "${previo[*]}")"
  pase "$(IFS=,; echo "${previo[*]}")" previo
  (( resultado == 0 )) || terminar "$resultado"
fi
: > "$REGISTRO_TANDAS"
for i in "${!TANDAS[@]}"; do
  if (( i > 0 )); then
    espera=$(( ${ESPERA_ENTRE_TANDAS:-65} - (SECONDS - inicio_intento) ))
    if (( espera > 0 )); then
      echo "Se esperan $espera s para no pasar de 60 escrituras por minuto en la región."
      sleep "$espera"
    fi
  fi
  echo "Tanda $((i + 1)) de ${#TANDAS[@]}."
  pase "${TANDAS[i]}" tanda
  (( resultado == 0 )) || terminar "$resultado"
done
echo "Pase final: $(IFS=,; echo "${final[*]}")"
pase "$(IFS=,; echo "${final[*]}")" final FUNCTIONS_ESPERADAS="$(IFS=,; echo "${FUNCIONES[*]}")" REGISTRO_TANDAS="$REGISTRO_TANDAS"
terminar "$resultado"
