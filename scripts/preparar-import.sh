#!/usr/bin/env bash
# Genera el archivo LISTO PARA IMPORTAR en n8n a partir del JSON versionado:
#
#   1. fija el `webhookId` del disparador en la ruta que Meta ya tiene
#      registrada (si no, n8n inventa una ruta nueva y no llega nada);
#   2. reemplaza cada marcador REEMPLAZAR_* por su valor real, tomado de la
#      tabla de CONFIGURACION.local.md.
#
# La salida es `<nombre>.local.json`, que esta en .gitignore: lleva valores
# sensibles y el repositorio es PUBLICO. El JSON versionado no se toca.
#
# La salida por pantalla informa NOMBRES de marcador y estado, nunca valores.
#
#   ./scripts/preparar-import.sh                                  # Demo A
#   ./scripts/preparar-import.sh Flujos/clientes/demo-b/demo-b-venta-cobro.json   # Demo B
#   ./scripts/preparar-import.sh Flujos/novuchat-onboarding.json .env.novuchat
#
# EL SEGUNDO ARGUMENTO ES EL ENTORNO, y para un flujo que no es el Demo A hay
# que pasarlo. De `.env` sale la ruta del webhook que se fija en el disparador:
# sin el segundo argumento, un flujo nuevo recibia la ruta del DEMO A y los dos
# flujos quedaban peleando por la misma URL. Con el entorno del cliente -- que
# todavia no tiene ruta registrada -- n8n crea una nueva, que es lo correcto.
set -euo pipefail

cd "$(dirname "$0")/.." || exit 1

# --valores-del-vivo: los marcadores que la tabla NO resuelve se toman del flujo VIVO (N8N_WORKFLOW_ID del
# segundo argumento, que pasa a ser obligatorio). La tabla manda siempre; el vivo solo completa. Ver
# scripts/lib/valores-del-vivo.py. Es la forma de publicar desde main un flujo cuyos valores ya estan en n8n.
VALORES_DEL_VIVO=0
ARGS=()
for a in "$@"; do
  if [[ "$a" == "--valores-del-vivo" ]]; then VALORES_DEL_VIVO=1; else ARGS+=("$a"); fi
done
set -- "${ARGS[@]+"${ARGS[@]}"}"
if [[ $VALORES_DEL_VIVO -eq 1 && -z "${2:-}" ]]; then echo "✗ --valores-del-vivo exige el .env del flujo como segundo argumento"; exit 1; fi

FLUJO="${1:-Flujos/clientes/demo-a/demo-a-agendamiento.json}"
# La tabla de marcadores. Se puede apuntar a otra con CONFIG_LOCAL_MD, y lo
# unico que la usa asi es la suite: sin eso, la guarda de los dos disparadores
# -la que evita que el webhook del carrito le pise la ruta a Meta- solo se
# podria probar en la maquina del operador, que es donde menos falta hace.
LOCAL="${CONFIG_LOCAL_MD:-CONFIGURACION.local.md}"
ENV_FILE="${2:-.env}"

[[ -f "$FLUJO" ]] || { echo "✗ No existe $FLUJO"; exit 1; }
[[ -f "$LOCAL" ]] || { echo "✗ No existe $LOCAL — sin el no hay valores"; exit 1; }
[[ -f "$ENV_FILE" ]] || { echo "✗ No existe $ENV_FILE"; exit 1; }

FLUJO="$FLUJO" LOCAL="$LOCAL" ENV_FILE="$ENV_FILE" VALORES_DEL_VIVO="$VALORES_DEL_VIVO" python3 - <<'PY'
import json, os, re, sys

flujo, local, env_file = os.environ["FLUJO"], os.environ["LOCAL"], os.environ["ENV_FILE"]
VERDE, ROJO, GRIS, FIN = "\033[1;32m", "\033[1;31m", "\033[0;90m", "\033[0m"

salida = flujo[:-5] + ".local.json" if flujo.endswith(".json") else flujo + ".local.json"

# --- 1. webhookId: el UUID de la ruta registrada en Meta ----------------------
env = dict(l.strip().split("=", 1) for l in open(env_file, encoding="utf-8")
           if "=" in l and not l.strip().startswith("#"))
UUID = re.compile(r'^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$')
uuids = [s for s in env.get("N8N_WEBHOOK_PATH", "").split("/") if UUID.match(s)]

d = json.load(open(flujo, encoding="utf-8"))
# Solo los disparadores que REALMENTE tienen webhook. Un scheduleTrigger
# termina en "trigger" pero no expone ninguna URL: ponerle un webhookId es
# ruido en el mejor caso y una colision de rutas en el peor.
CON_WEBHOOK = ("whatsapptrigger", "webhook", "formtrigger", "chattrigger")
# `respondToWebhook` (Aceptar (200), Rechazar (401) del flujo de Q'Taco) CONTIENE «webhook» pero NO es un
# disparador: responde al que ya recibio. Contarlo como disparador hacia fallar el import de Q'Taco con
# «hay 2 disparadores sin ruta propia» (04/10/2026).
disparadores = [n for n in d["nodes"]
                if any(c in n["type"].lower() for c in CON_WEBHOOK)
                and "respondtowebhook" not in n["type"].lower()]

# UN FLUJO PUEDE TENER DOS DISPARADORES CON URL, Y NO COMPARTEN RUTA.
#
# Desde el 22/09/2026 el Demo B tiene, ademas del disparador de WhatsApp, un
# nodo Webhook que recibe el carrito del catalogo web. Los dos entran en
# CON_WEBHOOK, y la version anterior de este bloque le ponia el MISMO
# `webhookId` -el UUID que Meta tiene registrado- a todos: un nodo Webhook sin
# `path` propio se registra en esa misma ruta y le pisa el webhook a Meta, que
# es el que hace andar todo el flujo. El sintoma seria que deja de llegar
# cualquier mensaje de WhatsApp, y el operador no tendria por que relacionarlo
# con haber importado.
#
# La regla es la del propio n8n: un disparador toma su URL del `webhookId`
# SOLO si no declara un `path` propio (el de WhatsApp no lo declara; el nodo
# Webhook si). Asi que la ruta de Meta se le pone unicamente a los que no
# tienen ruta propia, y si hubiera dos de esos se corta: dos disparadores no
# pueden escuchar la misma URL.
def ruta_propia(n):
    return str((n.get("parameters") or {}).get("path") or "").strip()

con_ruta_propia = [n for n in disparadores if ruta_propia(n)]
toman_la_de_meta = [n for n in disparadores if not ruta_propia(n)]
propias = "".join(
    f"\n  {GRIS}·{FIN} {n['name']}: conserva su ruta propia ({ruta_propia(n)})"
    for n in con_ruta_propia)

if len(toman_la_de_meta) > 1:
    webhook = (f"{ROJO}✗{FIN} hay {len(toman_la_de_meta)} disparadores sin ruta propia "
               f"({', '.join(n['name'] for n in toman_la_de_meta)}): no pueden compartir la de Meta. "
               f"Deles un `path` propio en el JSON.") + propias
    print(f"Origen : {flujo}\n")
    print(" ", webhook)
    sys.exit(1)
elif len(uuids) == 1 and toman_la_de_meta:
    for n in toman_la_de_meta:
        n["webhookId"] = uuids[0]
    webhook = (f"{VERDE}+{FIN} webhookId fijado en: "
               + ", ".join(n["name"] for n in toman_la_de_meta)) + propias
elif not uuids:
    webhook = (f"{GRIS}·{FIN} {env_file} no tiene ruta de webhook registrada: n8n crea una nueva "
               f"(correcto para un flujo nuevo; despues se anota en N8N_WEBHOOK_PATH)") + propias
else:
    webhook = (f"{ROJO}✗{FIN} la ruta tiene {len(uuids)} UUID: reviselo a mano") + propias

texto = json.dumps(d, ensure_ascii=False, indent=2) + "\n"

# --- 2. marcadores REEMPLAZAR_* ----------------------------------------------
# Filas de tabla:  | `REEMPLAZAR_LO_QUE_SEA` | valor |
# Las marcadas "pendiente" se saltean: su valor real todavia no se registro.
tabla, pendientes = {}, set()
fila = re.compile(r'^\|\s*`(REEMPLAZAR_[^`]*)`\s*\|([^|]*)\|')
for linea in open(local, encoding="utf-8"):
    m = fila.match(linea)
    if not m:
        continue
    clave, valor = m.group(1), m.group(2).strip().strip("`").strip()
    if "pendiente" in linea.lower() or not valor:
        pendientes.add(clave)
    else:
        tabla[clave] = valor

# EL ID DE UN CHEQUEO EXTERNO (latido de n8n) SE VALIDA TAMBIEN AL REPONER, no solo
# al guardarlo con marcador-local.sh: la tabla se puede editar a mano, y el
# marcador va PEGADO a la ruta del servicio de ping (host fijo, luego el marcador).
# Un valor con «/fail», «/pause» o una consulta cambiaria lo que el ping significa,
# y otro id apuntaria a otro chequeo. Solo un UUID en minusculas; el valor no se
# muestra.
for clave, valor in tabla.items():
    if "ID_PING" in clave and not re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', valor):
        print(f"{ROJO}✗ ABORTADO: {clave} no tiene forma de id de chequeo (UUID en minusculas). No se escribio nada.{FIN}")
        sys.exit(1)

# DEL MAS LARGO AL MAS CORTO, y no alfabetico. `texto.replace()` cambia TODAS
# las apariciones, asi que reemplazar primero REEMPLAZAR_CALENDARIO_BELLEZA
# pisa el prefijo de REEMPLAZAR_CALENDARIO_BELLEZA_2 y el segundo marcador
# queda con el valor del primero. Paso de verdad el 2026-09-06: dos personas
# distintas terminaron apuntando al mismo calendario, que es exactamente la
# colision de citas que ese cambio venia a evitar. Y no fallo: escribio un
# valor plausible y equivocado, que es la peor forma de fallar.
# UN MARCADOR EMPIEZA CON MAYÚSCULA DESPUÉS DE «REEMPLAZAR_» (REEMPLAZAR_PHONE_NUMBER_ID,
# REEMPLAZAR_ID_CALENDARIO@group.calendar.google.com, REEMPLAZAR_NUMERO_DUENO_SIN_+).
# Antes se aceptaba cualquier cosa después de «REEMPLAZAR_», y el flujo de captación,
# que menciona el prefijo en su propio código para reconocer un respaldo sin llenar,
# se leía como dos marcadores falsos y publicar-flujo.sh abortaba (15/09/2026).
# --- 2b. la URL INTERNA DEL RELÉ B9 (el valor NUNCA va en el repositorio) --------
# El marcador va pegado a la ruta («REEMPLAZAR_URL_INTERNA_DEL_RELE/v1/envio/…»), así que la tabla de arriba, que compara el marcador entero hasta el
# primer espacio, no lo alcanza: se repone acá. El valor sale de la variable RELE_URL_INTERNA (del entorno del proceso o del `.env` del cliente, ambos
# ignorados por git) o, si no, de la fila `REEMPLAZAR_URL_INTERNA_DEL_RELE` de la tabla. Es una BASE: esquema + host + puerto opcional, sin ruta, sin
# barra final, sin credenciales. `http://` solo para un host INTERNO (un nombre sin puntos, como un contenedor; `localhost`; `*.internal`/`*.local`; una
# IP privada o de loopback): el relé no sale a internet. Cualquier otro host exige `https://`. Si falta o es inválida, el marcador queda y el flujo no
# se publica (`publicar-flujo.sh` aborta con cualquier REEMPLAZAR_* que quede). El valor no se imprime. Rechaza además IP disfrazadas, link-local, 0.0.0.0/8, multicast
# (224.0.0.0/4) y reservadas (240.0.0.0/4, 255.x.x.x).
#
# PRIORIDAD (PR #757, ronda 3): el `.env` del CLIENTE manda sobre la variable de la terminal (la terminal puede arrastrar el valor de otro cliente); si los dos
# existen y difieren, se avisa SIN mostrar ningún valor y se usa el del `.env`. Lo mismo vale para RELE_BASES_PERMITIDAS.
# RELE_BASES_PERMITIDAS es OBLIGATORIA siempre que el marcador aparezca en el JSON (en una URL o como dato de Config): tiene que nombrar la base EXACTA
# (`https://host[:puerto]`), separadas por comas si son varias; sin ella, el script no repone nada y aborta. ÚNICA excepción, NOMBRADA por archivo (ruta exacta,
# no por la forma del marcador): `Flujos/salida-de-persona.json`, que lleva el marcador como dato de `Config base` y valida su propia lista.
def de_env(nombre):
    """El valor del `.env` del cliente; si no, el de la terminal. Avisa (sin valores) si los dos existen y difieren."""
    del_env = (env.get(nombre) or "").strip()
    de_terminal = (os.environ.get(nombre) or "").strip()
    if del_env and de_terminal and del_env != de_terminal:
        print(f"  {GRIS}!{FIN} {nombre}: la variable de la terminal difiere de la de {env_file}; se usa la de {env_file} (valores no mostrados)")
    return del_env or de_terminal

MARCADOR_RELE = "REEMPLAZAR_URL_INTERNA_DEL_RELE"
if MARCADOR_RELE in texto:
    crudo = (de_env("RELE_URL_INTERNA") or tabla.get(MARCADOR_RELE) or "").strip()
    EXCEPCION_SIN_LISTA = "Flujos/salida-de-persona.json"
    # La excepción es por archivo Y solo cubre el marcador como dato suelto: si el archivo lo lleva en una URL del relé (…/v1/envio/…), la lista se exige igual.
    # Para ese archivo la lista se exige SIEMPRE que el texto arme una ruta del relé (`/v1`, `v1/`, `/envio`, sin distinguir mayúsculas, con o sin barra final, con `//` o `/./`,
    # o partida en una concatenación), sin depender de que esté pegada al marcador. Las ocurrencias legítimas son DOS, las que el archivo real arma con las expresiones
    # exactas `releBaseUrl }}/v1/envio/mensajes/` y `releBaseUrl }}/v1/envio/medios/` (subida del adjunto): se quitan antes de mirar; lo que quede con rastro de la ruta exige la lista.
    resto = texto.replace("releBaseUrl }}/v1/envio/mensajes/", "").replace("releBaseUrl }}/v1/envio/medios/", "")
    if os.path.normpath(flujo) != EXCEPCION_SIN_LISTA:
        exige_lista = True
    else:
        # Se miran sin espacios, comillas ni «+» para que una concatenación partida (`'/v' + '1/' + 'envio'`) no esconda la ruta.
        compacto = re.sub(r'[\s\'"`+]', '', resto).lower()
        exige_lista = any(p in compacto for p in ("/v1", "v1/", "/envio"))
    if crudo:
        m_base = re.fullmatch(r'(https?)://([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*)(?::(\d{1,5}))?', crudo)
        motivo = None
        if not m_base:
            motivo = "no es una base «http(s)://host[:puerto]» (sin ruta, sin barra final, sin credenciales)"
        else:
            esquema, host, puerto = m_base.group(1), m_base.group(2).lower(), m_base.group(3)
            partes = host.split(".")
            # Una etiqueta puramente numérica o hexadecimal (el decimal de 32 bits, «0xa9fea9fe» o «0») es una IP disfrazada (el sistema la resuelve a 169.254.169.254, etc.).
            numerica = lambda p: re.fullmatch(r'\d+|0x[0-9a-f]+', p) is not None
            canonica = len(partes) == 4 and all(re.fullmatch(r'0|[1-9]\d{0,2}', p) and int(p) <= 255 for p in partes)
            octetos = [int(p) for p in partes] if canonica else []
            privada = canonica and (
                octetos[0] in (10, 127) or (octetos[0] == 192 and octetos[1] == 168) or (octetos[0] == 172 and 16 <= octetos[1] <= 31))
            interno = (len(partes) == 1 and re.fullmatch(r'[a-z][a-z0-9-]*', host) is not None) or host == "localhost" \
                or host.endswith((".internal", ".local", ".localhost")) or privada
            # Lista cerrada (RELE_BASES_PERMITIDAS, separada por comas: bases EXACTAS «esquema://host[:puerto]»): obligatoria si el marcador va en una URL del relé; si existe, solo esas.
            permitidas = [x.strip().lower() for x in de_env("RELE_BASES_PERMITIDAS").split(",") if x.strip()]
            base_exacta = f"{esquema}://{host}" + (f":{puerto}" if puerto else "")
            if puerto is not None and not (1 <= int(puerto) <= 65535):
                motivo = "el puerto no es válido"
            elif host.startswith("metadata") or host.startswith("instance-data") or ".metadata." in host:
                motivo = "el host parece el servicio de metadatos de la nube (nombre que empieza por «metadata»)"
            elif numerica(partes[-1]) and not canonica:  # inet_aton: si la última etiqueta es numérica o 0x…, el sistema lo lee como IP
                motivo = "el host es una IP disfrazada (etiqueta numérica o hexadecimal) o una IP que no está en forma canónica de cuatro octetos"
            elif canonica and (octetos[0] == 0 or (octetos[0] == 169 and octetos[1] == 254)):
                motivo = "el host es link-local (169.254.0.0/16) o 0.0.0.0/8, donde viven los metadatos de la nube"
            elif canonica and octetos[0] >= 224:
                motivo = "el host es multicast (224.0.0.0/4) o reservado (240.0.0.0/4, incluye 255.x.x.x): no es un destino del relé"
            elif exige_lista and not permitidas:
                motivo = "se repone solo con RELE_BASES_PERMITIDAS definida (obligatoria: la base exacta del relé, «esquema://host[:puerto]»)"
            elif permitidas and base_exacta not in permitidas:
                motivo = "la base no está (exacta) en RELE_BASES_PERMITIDAS"
            elif esquema == "http" and not interno:
                motivo = "http:// solo se admite para un host interno (nombre sin puntos que empiece por letra, localhost, *.internal, *.local o IP privada); use https://"
        if motivo:
            print(f"{ROJO}✗ ABORTADO: RELE_URL_INTERNA {motivo}.{FIN}")
            sys.exit(1)
        texto = re.sub(re.escape(MARCADOR_RELE) + r'(?![A-Za-z0-9_])', lambda _m: crudo, texto)
        print(f"  {VERDE}+{FIN} {MARCADOR_RELE} {GRIS}(de RELE_URL_INTERNA; no se muestra){FIN}")

# --- 2c. settings.errorWorkflow: el id del flujo de alertas, resuelto POR NOMBRE ------------
# El marcador REEMPLAZAR_ID_ERROR_WORKFLOW no tiene fila en la tabla: el id lo asigna n8n. Se busca
# «NovuChat — Error de envío incierto» en el n8n del entorno (N8N_BASE_URL y N8N_API_KEY del
# `.env`; la clave viaja por la entrada estándar de curl, nunca en argv) y se escribe su id. Solo
# LEE. Si el flujo no existe, hay más de uno o n8n no contesta, el script FALLA sin escribir la
# salida: nunca deja el marcador ni produce un archivo publicable a medias.
MARCADOR_EW = "REEMPLAZAR_ID_ERROR_WORKFLOW"
if MARCADOR_EW in texto:
    import subprocess, tempfile
    if not (env.get("N8N_BASE_URL") or "").strip() or not (env.get("N8N_API_KEY") or "").strip():
        print(f"{ROJO}✗ ABORTADO: {MARCADOR_EW} se resuelve contra n8n y {env_file} no trae N8N_BASE_URL y N8N_API_KEY.{FIN}")
        sys.exit(1)
    with tempfile.TemporaryDirectory() as tdir:
        entrada, resuelto = os.path.join(tdir, "flujo.json"), os.path.join(tdir, "resuelto.json")
        open(entrada, "w", encoding="utf-8").write(texto)
        # La consulta la hace el helper (la clave viaja por la entrada estándar de curl, nunca en argv).
        h = subprocess.run([sys.executable, os.path.join("scripts", "lib", "resolver-error-workflow.py"), "--n8n", entrada, resuelto],
                           capture_output=True, text=True,
                           env=dict(os.environ, N8N_BASE_URL=env["N8N_BASE_URL"].strip(), N8N_API_KEY=env["N8N_API_KEY"].strip()))
        if h.returncode != 0:
            print(f"{ROJO}{(h.stderr or h.stdout).strip()}{FIN}")
            sys.exit(1)
        print(h.stdout.rstrip())
        texto = open(resuelto, encoding="utf-8").read()

# --- 2d. --valores-del-vivo: lo que la tabla no resuelve se toma del flujo vivo ---------------------------------
# La tabla gana. Un marcador pegado a una ruta («REEMPLAZAR_URL_CATALOGO/api/...») se nombra por su base en mayusculas.
# Solo escribe el `.local.json`; NUNCA imprime un valor. Lo que no se resuelve queda como marcador y el script falla.
motivos_vivo, del_vivo = {}, {}
if os.environ.get("VALORES_DEL_VIVO") == "1":
    import subprocess, tempfile
    base_de = lambda mk: re.match(r'REEMPLAZAR_[A-Z][A-Z0-9_]*', mk).group(0)
    entradas = set(re.findall(r'REEMPLAZAR_[A-Z][^"\\\s:|,;]*', texto))
    # EL VIVO GANA a la tabla en estos dos, aunque este vacio: nunca se publican telefonos de prueba ni la etapa de prueba en
    # produccion (decision del 22/11/2026). Un marcador «pendiente» de la tabla tampoco tiene valor y se toma del vivo.
    VIVO_GANA = ("REEMPLAZAR_TELEFONOS_DE_PRUEBA", "REEMPLAZAR_ETAPA_PRUEBA")
    # Un marcador que es el valor ENTERO de un campo de la Config (nodo Set) tambien se pide al vivo aunque la tabla tenga fila: si el
    # vivo lo tiene lleno, gana el vivo (la tabla puede traer el valor de OTRO comercio, p. ej. filas compartidas); si no lo
    # resuelve, se usa la tabla como siempre.
    en_config = set()
    for _n in d["nodes"]:
        _a = (_n.get("parameters") or {}).get("assignments")
        if isinstance(_a, dict):
            for _c in (_a.get("assignments") or []):
                if isinstance(_c.get("value"), str) and re.fullmatch(r'REEMPLAZAR_[A-Z][A-Z0-9_]*', _c["value"]):
                    en_config.add(_c["value"])
    pedidos = sorted({base_de(e) for e in entradas
                      if (e not in tabla or base_de(e) in VIVO_GANA or e in en_config) and e not in (MARCADOR_RELE, MARCADOR_EW)})
    if pedidos:
        with tempfile.TemporaryDirectory() as tdir:
            salida_v = os.path.join(tdir, "valores.json")
            h = subprocess.run([sys.executable, os.path.join("scripts", "lib", "valores-del-vivo.py"), "--flujo", flujo,
                                "--marcadores", ",".join(pedidos), "--salida", salida_v, "--n8n"],
                               capture_output=True, text=True,
                               env=dict(os.environ, N8N_BASE_URL=(env.get("N8N_BASE_URL") or "").strip(),
                                        N8N_API_KEY=(env.get("N8N_API_KEY") or "").strip(),
                                        N8N_WORKFLOW_ID=(env.get("N8N_WORKFLOW_ID") or "").strip()))
            if not os.path.exists(salida_v):
                print(f"{ROJO}{(h.stderr or h.stdout).strip()}{FIN}")
                sys.exit(1)
            del_vivo = json.load(open(salida_v, encoding="utf-8"))
            for linea in h.stdout.splitlines():
                nombre, _, estado = linea.partition("\t")
                if nombre not in del_vivo:
                    motivos_vivo[nombre] = estado
        for mk in pedidos:
            if mk in VIVO_GANA and mk not in del_vivo:
                tabla.pop(mk, None)   # sin valor del vivo, el de la tabla tampoco se usa: el marcador queda y el script falla
        for mk, val in del_vivo.items():
            esc = json.dumps(val, ensure_ascii=False)[1:-1]
            texto = re.sub(re.escape(mk) + r'(?![A-Za-z0-9_])', lambda _m: esc, texto)

# Los separadores `: | , ;` terminan un marcador: un dato compuesto («REEMPLAZAR_A:x|REEMPLAZAR_B:y», p. ej. los anuncios
# de Walisuma) trae VARIOS marcadores, y leerlo como uno solo lo dejaba sin valor aunque cada fila existiera en la tabla.
presentes = sorted(set(re.findall(r'REEMPLAZAR_[A-Z][^"\\\s:|,;]*', texto)))
puestos, sin_valor = [], []
# COINCIDENCIA EXACTA, nunca por prefijo. Antes se aceptaba una fila cuyo
# nombre fuera el comienzo del marcador, y el 2026-09-15 el respaldo de NovuChat
# (REEMPLAZAR_PHONE_NUMBER_ID_NOVUCHAT, sin fila propia) salio con el Phone ID
# del Demo A, tomado de REEMPLAZAR_PHONE_NUMBER_ID, informado en verde. Un
# marcador sin su fila exacta queda sin valor y el script lo dice.
# Y el reemplazo exige que despues del marcador no siga otra letra, digito o
# guion bajo, para no tocar el comienzo de un marcador mas largo sin fila.
for marcador in sorted(presentes, key=len, reverse=True):
    if marcador in tabla:
        valor = tabla[marcador]
        texto = re.sub(re.escape(marcador) + r'(?![A-Za-z0-9_])', lambda _m: valor, texto)
        puestos.append(marcador)
    else:
        sin_valor.append(marcador)

json.loads(texto)                      # no escribir un JSON roto
# Modo 600: el archivo lleva valores reales (y, si hubo, el id del flujo de alertas); aunque ya existiera con otro modo.
_fd = os.open(salida, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
os.fchmod(_fd, 0o600)
with os.fdopen(_fd, "w", encoding="utf-8") as _f:
    _f.write(texto)

print(f"Origen : {flujo}")
print(f"Salida : {salida}\n")
print(" ", webhook)
for c in sorted(set(puestos)):  print(f"  {VERDE}+{FIN} {c}")
for c in sorted(del_vivo):      print(f"  {VERDE}+{FIN} {c} {GRIS}(resuelto del vivo; no se muestra){FIN}")
for c in sorted(set(sin_valor)):
    nota = "sin valor en la tabla" if c not in pendientes else "marcado como pendiente"
    base_c = re.match(r'REEMPLAZAR_[A-Z][A-Z0-9_]*', c).group(0)
    if base_c in motivos_vivo: nota += f"; {motivos_vivo[base_c]}"
    print(f"  {ROJO}✗{FIN} {c} {ROJO}— {nota}{FIN}")

print()
if sin_valor:
    print(f"{ROJO}Quedan {len(set(sin_valor))} marcador(es) para reponer a mano en n8n.{FIN}")
    print(f"{GRIS}Para que la proxima importacion sea automatica, anote esos valores en{FIN}")
    print(f"{GRIS}la tabla de marcadores de {local} y vuelva a correr este script.{FIN}")
    sys.exit(1)
print(f"{VERDE}Archivo listo: importelo tal cual, sin reponer nada a mano.{FIN}")
PY
