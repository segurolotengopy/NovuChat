# Poner el panel `admin/` a andar en Firebase — instructivo de CI/CD

Estado al 2026-08-29: **no existe ningún proyecto Firebase**. Nada de lo que
sigue se ejecutó; ningún agente creó recursos en la nube ni usó una sesión de
`gcloud` o `firebase`. Este archivo es la parte de CI/CD; lo que hay que crear
en la consola está en `admin/DISENO.md` §11, y no se repite acá.

Cuentas: GitHub `segurolotengopy` · Firebase y GCP con `${GOOGLE_ACCOUNT_PANEL}`
(la cuenta nueva del proyecto, **ya no la personal**; el valor real está en `CONFIGURACION.local.md`).

> El repositorio es **público**. Ningún valor real de los que se generen acá va
> a un archivo versionado: van a *Secrets* y *Variables* de GitHub y a
> `CONFIGURACION.local.md`. Ver `CONVENCIONES-REPO-PUBLICO.md`.

## Estado real (2026-09-12) — manda sobre el resto de este archivo

Lo de abajo se escribió antes de que existiera un proyecto Firebase y supone
dos proyectos nuevos, `novuchat-admin-dev` y `novuchat-admin-prod`. **La
consola no vive en ninguno de los dos**, y ninguno aparece en la cuenta dueña
del proyecto de producción. Lo que hay:

- **Producción** es el proyecto `novuchat-demo` (corrección del 2026-11-11):
  es el valor de `vars.GCP_PROJECT_ID_PROD` (`docs/produccion/acta-v0.5.0.md`,
  fila 17), el `PROYECTO` por omisión de `scripts/rotar-ingesta.sh` y el de las
  URL de las Functions (`us-east1-novuchat-demo.cloudfunctions.net`), con la
  consola en `consola.novuchat.site`. Es el mismo proyecto de la clave `prod`
  de `admin/.firebaserc` (archivo ignorado por git; la plantilla es
  `admin/.firebaserc.ejemplo`). **No es `${GCP_PROJECT_ID}`**: ese marcador de
  `CONFIGURACION.local.md` es el proyecto de los demos (Calendar y Gemini), sin
  Firestore (`bitacora/2026-09.md`, hallazgo del 15/09). Los scripts de
  `scripts/nube-*.sh` toman el proyecto del `quota_project_id` de las
  credenciales, no de ese marcador. Donde abajo diga `novuchat-admin-prod`,
  léase `novuchat-demo`; y `novuchat-admin-dev` no existe: **staging** es
  `${GCP_PROJECT_ID_STAGING}` (`docs/staging/DISENO.md`) y `dev` no tiene
  proyecto.
- **Storage de las Functions (2026-10-09):** `scripts/nube-prepago.sh` da a `sa-functions` solo `roles/storage.objectViewer` y `objectCreator` sobre el bucket de la consola. La purga de comprobantes (`purgarComprobantes`) necesita además borrar objetos; según el informe de la sesión Principal del 09/10/2026, esa sesión dio `roles/storage.objectUser` a `sa-functions` en staging (paso 5) y en producción (paso 7), con autorización de Andres. **No hay rastro versionado de eso**: se comprueba con `gcloud storage buckets get-iam-policy` sobre cada bucket. El visor de comprobantes (`verComprobante`) solo lee y no necesita IAM nuevo **de Storage** (sí el invocador, abajo).
- **Invocador de `verComprobante`, `buscarConversaciones`, las cinco de H2-1 y H2-3, `guardarMedio` (H3; HTTP, la llama n8n con el token del número) y `reclamarRescates` (`scripts/nube-visor.sh`):** una callable nueva puede quedar sin `roles/run.invoker` para `allUsers` y responder un 403 de Google, en HTML, antes de correr su código. Es el mismo paso que `scripts/nube-catalogo.sh` hace para el catálogo. `allUsers` solo deja que la petición llegue: la barrera es el token, dentro del código (App Check en producción, sesión, rol en ese comercio, tope y lo demás de cada callable).
  - **Servicios:** el script atiende una lista cerrada, y `--servicio` es obligatorio: `vercomprobante`, `buscarconversaciones`, `enviarcomopersona` (callable `enviarComoPersona`), `tomarconversacion` y `devolverconversacion` (callables `tomarConversacion` y `devolverConversacion`, H2-1), `bloquearcontacto` y `desbloquearcontacto` (callables `bloquearContacto` y `desbloquearContacto`, Bloquear contacto, 31/10/2026; misma sonda que tomar y devolver), `reclamarsalidapersona` y `confirmarsalidapersona` y `reclamarrescates` (Functions HTTP que llama el flujo n8n con la credencial de la ingesta; la última es el rescate de 22 h del módulo Pedidos). Las HTTP no tienen sesión ni App Check: su barrera es esa credencial, dentro del código; sin ella contestan `401` con el texto «no autorizado», y el script lo toma como «nuestro código» (un 2xx, 400 o 404 sin credencial es «abierto» y se revierte). Cualquier otro nombre, incluido el de la Function en camelCase, sale con 2.
  - **Cuándo se corre:** después del **primer despliegue a producción** de cada callable. `vercomprobante` va tras el despliegue que la trae; `buscarconversaciones`, en la **noche de H1-6**, tras su despliegue; las de H2-1 y H2-3, tras el despliegue de la etiqueta que las lleva y antes de encender nada que las use. En staging se corre cuando la fase `invocadores` de `preparar-staging.sh` no lo haya cubierto. Siempre con el «sí» de Andres, a cualquier hora (sin ventana desde el 22–23/10/2026), y **primero en seco** (`--servicio <s> --entorno produccion`: lee la política de ese servicio y no escribe). Después, `--servicio <s> --entorno produccion --aplicar --confirmo produccion`.
  - **Qué hace:** solo concede ese rol, a ese miembro y sobre ese servicio. Después relee la política y prueba el endpoint sin sesión. Tiene que contestar un JSON de Firebase `UNAUTHENTICATED` o `FAILED_PRECONDITION`, no el 403 de Google. Un 403 cuyo cuerpo es un JSON de error (cualquier JSON con `error`, con o sin `status` de texto) no cuenta como de Google. En las cuatro Functions HTTP (`reclamarsalidapersona`, `confirmarsalidapersona`, `reclamarrescates`, `guardarmedio`) tiene que contestar `401` con el texto exacto «no autorizado» (la credencial de ingesta falta), no el 403 HTML de Google.
  - **Reversión automática:** si el endpoint contesta algo que nuestro código solo da después de la sesión (un 2xx, o un JSON `INVALID_ARGUMENT`, `PERMISSION_DENIED`, `NOT_FOUND` o `RESOURCE_EXHAUSTED`), quita en el acto el binding que acaba de poner, relee la política y sale con 3. Si `allUsers` sigue, lo dice («SIGUE»). En las HTTP, «abierto» es cualquier respuesta HTTP distinta del 401 «no autorizado» propio y del 403 de Google (2xx, 400, 404, 409, 500, 503, un 401 con otro texto…): falla hacia revertir. Solo un error de red (000) no revierte a ciegas.
  - **Si la prueba falla de otro modo** (un 403 de Google, un 5xx o sin respuesta), avisa que el binding quedó puesto y cómo quitarlo.
  - **Proyectos:** exige `GCP_PROJECT_ID_STAGING` y `GCP_PROJECT_ID_PROD`, las dos y distintas. Las cruza con el `quota_project_id` de las credenciales de `CLOUDSDK_CONFIG`, que es el de producción: en producción tiene que coincidir, en staging no puede coincidir, y con `--aplicar` tiene que estar en los dos entornos. Descarta toda otra variable `CLOUDSDK_*`, y sin `CLOUDSDK_CONFIG` ni `HOME` sale con 2.
  - **Reintento y vuelta atrás:** si el 403 de Google persiste por la propagación de IAM, se reintenta con `--aplicar --confirmo produccion`: con el binding ya puesto no escribe, solo prueba. La vuelta atrás es `--revertir` (seco, y luego con `--aplicar --confirmo produccion`). El id del proyecto no se imprime en ningún modo.
- **Staging (2026-09-25):** el diseño del proyecto de staging, sus variables
  por Environment, su federación propia y la lista ordenada de escrituras en la
  nube y en GitHub están en `docs/staging/DISENO.md`; el script
  `scripts/preparar-staging.sh` las ejecuta en seco por defecto. Mientras
  `vars.GCP_PROJECT_ID_STAGING` esté vacía, `desplegar-staging` se omite en vez
  de fallar en cada push, y con ella `dast-y-humo` y `humo-staging`.
  **Ninguna cuenta de despliegue —ni la de staging ni la de producción— recibe
  `roles/firebase.viewer`**: trae 290 permisos, entre ellos leer Firestore,
  Auth y Storage. Cuando el pipeline necesita la configuración pública del SDK
  (`apiKey`, `appId`), la lee sin credenciales de
  `https://<sitio>/__/firebase/init.json`, que Hosting sirve para cada sitio.
- **El primer despliegue por CI fue `v0.1.4` (2026-09-13).** Hasta el 12/09 no
  había secretos y todo se desplegaba a mano. Llegar ahí destapó seis piezas que
  faltaban; están en la tabla de `ESTADO.md` y, una por una, en esta sección.
- **El job `post-despliegue` no hace checkout**, así que no puede fijar
  `working-directory: admin/`: con eso el runner no podía ni arrancar bash, el
  health check no corría y el despliegue sano de `v0.1.4` quedó registrado como
  fallido. Sus pasos no usan archivos del repositorio.
- La **federación** acepta solo los Environments `production` y
  `production-rollback` —no `dev` ni `staging`, que no tienen proyecto—.
- **Este repositorio usa sujetos INMUTABLES, y la condición de §2.1 NO sirve
  tal como está escrita.** GitHub arma el `sub` con los identificadores
  numéricos, no con los nombres:
  `repo:segurolotengopy@<id-dueño>/NovuChat@<id-repo>:environment:production`.
  Con la condición de §2.1 el canje falla con *«The given credential is
  rejected by the attribute condition»* (costó un intento el 2026-09-12). Se
  consulta con `gh api repos/segurolotengopy/NovuChat/actions/oidc/customization/sub`
  (`sub_claim_prefix`). La condición vigente compara
  `assertion.repository_id`, `assertion.repository_owner_id` y ese `sub`, y los
  bindings `principal://…/subject/<sub>` de §2.2 usan el mismo sujeto. Comparar
  identificadores es además más fuerte que comparar nombres: resiste un cambio
  de nombre o una transferencia del repositorio.
- La cuenta de despliegue necesita, además de los roles de §2.2,
  **`roles/eventarc.admin`**, porque la consola tiene Functions disparadas por
  Firestore. Y permisos **acotados** en vez de a nivel proyecto:
  - `iam.serviceAccountUser` sobre **tres** cuentas, y solo esas:
    **`sa-functions`**, con la que corren las Functions desde el 13/09; **la de
    App Engine (`<proyecto>@appspot`)**, porque `firebase deploy` exige el
    permiso aunque ninguna Function corra como ella y falla sin él con
    *«Missing permissions required for functions deploy…
    iam.serviceAccounts.ActAs»* (segundo intento, 2026-09-12); y **la de
    cómputo**, que desde la fase C solo construye las Functions. Este permiso
    **se conserva**: hace falta para lanzar la construcción con ella, y como ya
    no tiene Editor, no abre ningún camino al resto del proyecto (ver fase C,
    abajo).
  - Sobre los secretos, **el rol a medida `desplegadorSecretos`, NO
    `secretmanager.admin`** (2026-09-13). Tiene cuatro permisos:
    `secrets.get`, `versions.get`, `versions.list` y `secrets.getIamPolicy`.
    **No lee el contenido** (`versions.access`) **ni cambia accesos**
    (`secrets.setIamPolicy`). Lo segundo importa tanto como lo primero: con
    `setIamPolicy` la cuenta de despliegue podría darse permiso de lectura a sí
    misma. Con `secretmanager.admin`, que se usó hasta el 13/09, **la cuenta que
    despliega podía leer las claves de ingesta de todos los clientes**.
    Verificado en el código de firebase-tools 15.28.1: el despliegue lee los
    datos de cada secreto y de sus versiones (`params.ts`, `validate.ts`), y
    en `ensure.ts` solo cambia accesos si a la cuenta de las Functions le
    falta alguno. Hoy la cuenta de las Functions tiene acceso a los 23.
  - Se otorga **una sola vez, con una condición de IAM**:
    `resource.name.startsWith("projects/<número>/secrets/INGESTA_") ||
    resource.name.startsWith("projects/<número>/secrets/GEMINI_API_KEY")`, más
    las cláusulas `COBRADOR_` y `SALIDA_PERSONA_` (ver abajo). Así
    los secretos nuevos de la reserva quedan cubiertos solos. **La lista de
    secretos se saca del manifiesto de las Functions, nunca de una búsqueda**:
    el 12/09 una búsqueda que no aceptaba dígitos dejó 20 de los 23 afuera, y
    `firebase deploy` falló con *«Permission 'secretmanager.secrets.get'
    denied on … INGESTA_CLIENTE01»* (`v0.1.3`).
  - **Ojo con `gcloud`:** desde que el proyecto tiene un permiso con condición,
    `gcloud projects add-iam-policy-binding` y `remove-iam-policy-binding`
    **exigen `--condition=None`**, o la condición correspondiente.
  - **Los dos secretos del cobrador del prepago** (bloque A-2, 20/09/2026;
    `admin/functions/src/central/pagar/cobrador.ts`): `COBRADOR_TOKEN` (el token de salida
    hacia el proyecto de cobros, que allá se configura como
    `CONSUMIDOR_TOKEN_NOVUCHAT`, mínimo 32 caracteres) y
    `COBRADOR_AVISO_SECRETO` (el que firma el aviso de confirmación que el
    cobrador nos manda; allá, `CONSUMIDOR_AVISO_SECRETO_NOVUCHAT`). Son dos a
    propósito: comprometer uno no permite fabricar lo otro. **Ninguno de los
    dos cae en la condición de IAM de arriba**, que solo ve `INGESTA_*` y
    `GEMINI_API_KEY`. Antes del primer despliegue con `crearCobroPrepago`,
    `avisoCobrador` y `barridoCobros` hacen falta, en este orden y **a mano**:
    1. crear los dos secretos con su valor real (el token lo emite el
       cobrador; el secreto del aviso lo genera NovuChat y se le entrega al
       cobrador por el gestor de contraseñas, nunca por chat);
    2. ampliar la condición de IAM de la cuenta de despliegue con un tercer
       `|| resource.name.startsWith("projects/<número>/secrets/COBRADOR_")`;
    3. dar `roles/secretmanager.secretAccessor` sobre cada uno a `sa-functions`,
       secreto por secreto (la simulación no lo detecta: solo avisa «will be
       granted»);
    4. habilitar **Cloud Scheduler** en el proyecto: `sondeoCobros` (cada 5
       minutos, solo los QR vivos, a lo sumo 100 consultas por corrida) y
       `barridoCobros` (cada 60 minutos) son dos `onSchedule`, y el despliegue
       crea sus dos trabajos, pero sin la API habilitada falla antes de
       publicar. **Costo:** Cloud Scheduler cobra por trabajo y por mes —los 3
       primeros de la cuenta de facturación son gratis, cada uno más USD 0,10
       al mes—, no por ejecución; las 8.640 corridas mensuales del sondeo
       entran en la franquicia de invocaciones de Functions y una corrida
       vacía es 1 lectura de Firestore y ninguna llamada al cobrador;
    5. escribir `plataforma/prepago.cobrador.baseUrl` (no es secreto: es la
       URL pública del cobrador, sin barra final) y registrar en el cobrador
       la URL de `avisoCobrador` como destino del aviso del consumidor
       `novuchat`.
    **Todo esto está en espera de la compuerta del demo**
    (`Prompts/prepago-y-modularizacion-en-paralelo.md`, decisión 1). Hasta
    entonces, las Functions del cobro se pueden fusionar a `main` —el código
    declara los secretos— pero **no se etiqueta un despliegue** que las
    incluya, porque fallaría en el paso de secretos. Mientras el cobrador no
    tenga URL pública (bloque 4 de C), las pruebas corren contra el doble
    `admin/pruebas/dobles/cobrador.ts`.
  - **El secreto del timbre de la salida de persona** (H2-3, 17/10/2026;
    `admin/functions/src/core/conversacion/salidaPersona.ts`): `SALIDA_PERSONA_RUTAS`,
    un JSON `{alias: {ruta, clave}}` con la URL de capacidad del webhook «Salida de
    persona» de cada número. **Tampoco cae en la condición de IAM original**: a los
    tres prefijos (`INGESTA_`, `GEMINI_API_KEY`, `COBRADOR_`) se suma un cuarto,
    `SALIDA_PERSONA_`, **exacto y sin comodines**. Sin él, ni con el secreto creado, la
    cuenta de despliegue puede leer sus metadatos, y `firebase deploy` falla con *«403
    secretmanager.secrets.get denied (or it may not exist)»* (staging, desde #510).
    Antes de la primera etiqueta que lo incluya, **un solo script, en seco y luego con
    `--aplicar`**: `scripts/nube-salida-persona.sh` (1: amplía EN SU LUGAR la condición
    con `set-iam-policy` y el etag leído, con respaldo de la política anterior;
    2: crea el secreto con el valor `{}`, que es un JSON válido sin ningún alias, es
    decir, **ningún timbre**: el código devuelve `null` y no toca nada; 3: `secretAccessor`
    para `sa-functions`). Cargar un alias real es otro paso, posterior y solo para el
    ensayo: `--agregar-alias <alias>` (genera ruta y clave, las fusiona en una versión
    nueva sin imprimirlas, y las entrega en un archivo de modo 600 en `$XDG_RUNTIME_DIR`);
    `--quitar-alias` lo deshace. **Una versión agregada después de desplegar no la ve
    ninguna instancia hasta el próximo despliegue** (firebase-tools fija el número de
    versión; ver `docs/produccion/rotar-secreto-ingesta.md` §1.1). La vuelta atrás de la
    condición es `--revertir-iam`. **`--aplicar` exige además `GCP_PROJECT_ID_PROD` en
    el entorno, igual al proyecto de las credenciales** (como `nube-visor.sh`), y relee al
    final política, secreto y acceso para confirmar lo escrito. Los temporales (y, con
    cambio de IAM, el respaldo de la política anterior) van a un directorio de modo 700;
    el respaldo NO se borra solo: el operador lo borra a mano cuando la comprobación sale en ✓.
    **Reglas del alias, sin excepción:** (a) NINGÚN agente ni persona lee el archivo de
    entrega (ni `cat` ni la herramienta de lectura): contiene la URL de capacidad y la
    clave; (b) **`--agregar-alias --aplicar` NO se corre** hasta que exista un consumidor
    revisado, `scripts/cargar-timbre-n8n.sh` (H2-F2; procedimiento en `docs/ensayo/LEEME.md`
    §8), que carga por la API de n8n la credencial Header Auth (nombre `Authorization`,
    valor `Bearer <clave>`) y el `path` del webhook sin imprimirlos, y borra el archivo
    solo si todo salió bien. Cuando se corra, el orden es: `--agregar-alias --aplicar`,
    luego `cargar-timbre-n8n.sh --aplicar` en la misma sesión (la entrega no se deja
    pendiente). **Antes de cargar el timbre** deben existir en n8n, por nombre y tipo
    exactos, las tres credenciales que el flujo exige y que ningún otro script crea:
    `cargar-timbre-n8n.sh --alias <alias> --crear-credenciales` (seco por omisión;
    `--aplicar --confirmo produccion`) las crea sin imprimir valores: la de ingesta con el
    secreto `INGESTA_<ALIAS>` (latest) leído de Secret Manager por tubería; la del relé
    con un valor inerte (`Bearer INERTE-NO-ENVIAR`, decisión D2); la de WhatsApp con
    `WA_TOKEN` y `WABA_ID` de `--env`. Se deshacen con `--quitar-credenciales` (solo
    esas tres; antes `--quitar`). Para un alias que sale por `graph` y no usa el relé,
    la carga lleva `--rele-inerte --canal-graph` (URL `http://relay-inerte.invalid`);
    (c) no se corre en paralelo
    (sin control de concurrencia: dos altas simultáneas se pisan); (d) `--quitar-alias`
    no destruye las versiones anteriores del secreto ni borra la credencial ni el
    webhook de n8n: eso se hace aparte. Staging: `scripts/preparar-staging.sh salida-persona`.
  - **Los secretos de la alerta operativa «envío incierto»** (07/11/2026;
    `admin/functions/src/plataforma/alertaOperativa.ts`): `ALERTAS_HMAC` (la clave con que el
    errorWorkflow de n8n firma) y `ALERTAS_RESEND_API_KEY` (la clave de Resend, solo envío,
    limitada al dominio de avisos). **Un prefijo común y exacto, `ALERTAS_`, es obligatorio**: la
    condición de IAM de `desplegadorSecretos` solo cubre `INGESTA_`, `GEMINI_API_KEY`,
    `COBRADOR_` y `SALIDA_PERSONA_`, y un secreto con otro nombre rompe el despliegue con
    *«403 secretmanager.secrets.get denied»* (le pasó a `SALIDA_PERSONA_RUTAS`). La prueba
    `admin/pruebas/plataforma/secretos-iam-prefijos.test.ts` lee la condición de
    `preparar-staging.sh` y falla antes de fusionar si un `defineSecret` no cae en un prefijo.
    **Producción**, un solo script, en seco y luego con `--aplicar --confirmo produccion`:
    `scripts/nube-alertas.sh` (1: amplía EN SU LUGAR la condición con `set-iam-policy` y el etag
    leído, con respaldo; 2: crea `ALERTAS_HMAC` con un valor aleatorio y `ALERTAS_RESEND_API_KEY`
    con el marcador `PENDIENTE-DE-CARGAR`, ambos por tubería, sin imprimir; 3: `secretAccessor`
    para `sa-functions`, secreto por secreto). Después, `--cargar-resend <archivo>` carga la clave
    real (que Andres crea en el panel de Resend y deja en un archivo de modo 600 dentro de
    `$XDG_RUNTIME_DIR`; el script no la muestra y borra el archivo). La clave HMAC no se entrega a ningún archivo: la credencial de n8n la carga `scripts/cargar-alerta-n8n.sh --credencial` llevando `ALERTAS_HMAC` por tubería a la API de n8n (`--entregar-hmac` se retiró).
    **Una versión agregada después de desplegar no la ve ninguna instancia hasta el próximo
    despliegue.** Orden: pasos 1 a 3 → `--cargar-resend` → desplegar la
    etiqueta → **`--invocador`** (paso aparte: delega en `nube-visor.sh --servicio alertaoperativa`,
    que da `run.invoker` a `allUsers` solo sobre ese servicio y comprueba que sin firma contesta
    401 «no autorizado»). Después de `--invocador`: `scripts/cargar-alerta-n8n.sh --credencial` y luego `--flujo` (seco primero; con `--aplicar --confirmo produccion`). La vuelta atrás de la condición es `--revertir-iam`. Staging:
    **Staging, ANTES de fusionar** (fusionar a `main` despliega a staging la Function y la tarea programada, y sin la condición de IAM ni los secretos el despliegue falla con 403): `scripts/preparar-staging.sh alertas` en seco y luego con `--aplicar`, y `verificar`. La configuración del correo (`dominioAvisos`,
    `destinatario`, `enlaceHosts`, `enlaceRepos`, `avisosDenegar`, `topeDiario`) vive en el documento
    `plataforma/alertas` de Firestore, no en el `.env` (el de producción es de dos nombres); se escribe con
    `admin/scripts/plataforma/alertas-config.mjs` (seco por omisión, con respaldo y reversa).
  - **Cuota de escrituras de Cloud Functions (25/11/2026).** La API de Cloud Functions admite
    **60 escrituras por 60 segundos por región** en 2.ª generación (80 por 100 s por proyecto en 1.ª),
    **1 por Function**, y **no se puede aumentar** (https://firebase.google.com/docs/functions/quotas;
    la página no muestra fecha de actualización). Desplegamos **86 Functions** en una sola región (`us-east1`)
    y firebase-tools las actualiza juntas, así que el despliegue completo pasa del límite: el 25/11 el despliegue
    a staging recibió 14 «Got "Quota Exceeded"… Waiting to retry», confirmó 79 Functions y terminó
    a los 3 min 43 s sin «Deploy complete!» (7 sin confirmar y Hosting sin publicar); la compuerta lo detectó.
    **Arreglo:** en `desplegar-staging` y `desplegar-produccion`, si la compuerta falla y declara el fallo
    REINTENTABLE, se espera 70 s (`ESPERA_REINTENTO_CUOTA`) y se repite `firebase deploy`, hasta 3 intentos.
    Es reintentable cuando, en el ÚLTIMO intento, quedan Functions pendientes, hubo AL MENOS una señal
    `Got "Quota Exceeded"` y NINGUNA pendiente tiene un fallo que no sea de cuota. Una pendiente sin ninguna línea cuenta como
    «no intentada» (caso real del 25/11: firebase-tools se rindió a los ~3 min con 5 Functions que ni intentó, y la primera
    versión de esta regla, que exigía la línea de cuota en CADA pendiente, nunca reintentaba; el registro real, saneado, es la
    fixture `cuota-real-25-11.registro.txt`). No se repite ante errores de compilación o de arranque, «unexpected state»,
    «Functions deploy had errors», un fallo propio de una pendiente, ni si falla solo Hosting. `desplegar-staging` ya tiene
    `concurrency: deploy-staging` sin cancelar (las corridas de main se serializan; si hay una en curso y varias en espera, solo
    la última espera), así que dos despliegues a staging no se pisan la cuota a la vez.
    **Límites conocidos de la regla (revisión del 26/11/2026, no se cambian ahora):** (1) un fallo REAL que firebase-tools solo
    anuncia con «failed to update function X» (sin un «Deploy error» propio) se repetiría hasta 3 veces junto con una señal de
    cuota ajena; cuesta tiempo (hasta 2 intentos más) y no da un falso verde, porque la cobertura se mide sobre el acumulado y la
    compuerta final falla; (2) las caídas por cuota que terminan en «This deployment is in an unexpected state» NO se reintentan,
    por diseño: ese estado pide revisar a mano, no repetir.
    **La compuerta no se relaja:** mide la cobertura de Functions y de Hosting sobre el registro ACUMULADO de todos los
    intentos (toda Function iniciada en cualquier intento necesita su «Successful» en alguno: un «Skipped (No changes
    detected)» posterior NO la salva), y R1, R2, R4 y R6 sobre el último intento. Tras el tercer intento sigue exigiendo
    «Deploy complete!», todas las Functions confirmadas y «release complete» de cada sitio, o el job falla. El paso
    `desplegar` tiene su propio `timeout-minutes`, menor que el del job (desde el 16/12/2026: 30, con el job en 54 en staging y 61 en
    producción: 28 − 4 + 30 y 35 − 4 + 30), para que un exceso falle el paso y no cancele el job (con `!cancelled()` el health check y el
    rollback siguen corriendo).
    NO verificado: si firebase-tools omite por mismo hash una Function cuya actualización anterior falló (no pude leer su
    código fuente); el registro acumulado cubre ese peor caso de todos modos. Ese siguiente paso, desplegar por tandas,
    se tomó el 16/12/2026 (punto siguiente). Pruebas: `W2b` en
    `admin/pruebas/despliegue-compuerta.test.ts` y las `C16` a `C20` de la compuerta.
  - **Despliegue por tandas (16/12/2026).** Con **92 Functions** en `us-east1` el despliegue del 16/12 quedó a medias en staging y en
    producción (corrida del despliegue, intento 1: cuota más «unexpected state», fatal en producción; 12 Functions sin confirmar y Hosting sin
    publicar). firebase-tools 15.28.1 actualiza con concurrencia fija de 40, sin opción para cambiarla, y cada cupo cubre la escritura y su
    espera; repetir el despliegue completo no alcanza. **Diseño** (`scripts/desplegar-por-tandas.sh`, el mismo para staging y producción;
    `desplegar-dev`, la simulación y el rollback no cambian):
    1. `scripts/listar-functions.cjs functions/lib/index.js` saca la lista del código compilado (cada exportación con `__endpoint`, el
       mismo criterio que `admin/pruebas/frontera/despliegue.json`). Falla, antes de escribir nada, ante un grupo, un id fuera de
       `^[A-Za-z][A-Za-z0-9_]*$` (firebase-tools empareja el selector también como prefijo partido por `-` y `.`) o una lista vacía.
    2. **Control previo de retiradas**, de solo lectura: `firebase functions:list --json`, filtrado por el codebase `admin`. Si la nube
       tiene una Function que no está en el código y `FIREBASE_DEPLOY_FORCE` está vacía, falla antes de escribir nada y la nombra. Si la
       lectura falla o su JSON no se entiende, avisa con `::warning::` que el control no corrió y sigue. Formato verificado en el código
       de firebase-tools 15.28.1 (y 15.27.0): `lib/bin/cli.js` no imprime registros con `--json`, `lib/command.js` escribe
       `{"status":"success","result":[…]}`, `lib/commands/functions-list.js` devuelve los endpoints y `lib/gcp/cloudfunctionsv2.js` toma
       `codebase` de la etiqueta `firebase-functions-codebase`.
    3. **Pase 0**: lo de `SOLO` que no es `functions` ni `hosting*` (reglas, índices, Storage). **Tandas**: `TAMANO_TANDA: '40'`,
       balanceadas (92 → 3 tandas de 31 o menos), `--only functions:admin:a,functions:admin:b,…`, con una espera previa de
       max(0, 65 − segundos desde el inicio de la tanda anterior). **Pase final**: `functions` y `hosting*` tal como vienen en `SOLO`;
       las Functions salen «Skipped» y Hosting se publica al final, solo si todo lo anterior terminó. Sin `functions` en `SOLO`, un solo
       pase, igual que antes.
    4. Cada pase reusa el bucle de la cuota (hasta 3 intentos, 70 s, compuerta y registro acumulado propio). «unexpected state» sigue
       fatal en producción y con su excepción solo en staging. Si falla un pase anterior al final: `completo=false` y
       `hosting_publicado=ninguno` (Hosting no se tocó, el rollback no corre y post-despliegue dice «Hosting no se publicó»); si falla el
       final, vale lo que diga su compuerta. `candidatas` junta las de todos los pases y se escribe una vez.
    5. **R8** en la compuerta, solo en el pase final (`FUNCTIONS_ESPERADAS` y `REGISTRO_TANDAS`): falla si una Function de la lista no
       tiene «Successful» ni «Skipped» en las tandas, si el pase final crea o actualiza una que no estaba en la lista, o si lo que el
       pase final descubre no coincide con la lista. Si el final vuelve a actualizar una que sí estaba, solo `::warning::`.
    6. **Topes**: el paso pasa de 20 a 30 minutos y el job de 44 a 54 (staging) y de 51 a 61 (producción). El peor caso completo (tres
       intentos en cada pase) no cabe: el tope del paso lo corta, el paso falla y el health check y el rollback siguen corriendo.
    7. **Cuándo hay tandas.** Las Functions nombradas en `--only` nunca se omiten por hash (`targetedByOnly`, `planner.js`): cada
       despliegue por tandas reescribe las 92 (~4 min más, medido en staging). Por eso `preparar` calcula `functions_cambio` con la misma base que
       `admin_cambio` (la última corrida exitosa de main): es `true` si el diff toca `admin/functions/`, `admin/pnpm-lock.yaml`,
       `admin/package.json`, `admin/scripts/lockfile-functions.sh`, `admin/firebase.json` o `.github/workflows/` (que escribe
       `functions/.env`), y en todo camino sin diff fiable (tag, dispatch, sin base). Staging y producción la reciben como
       `FUNCTIONS_CAMBIARON`; **solo el valor exacto `false`** hace un único pase completo, igual que antes (todo `SOLO`, misma compuerta
       y reintentos, sin control previo), que omite por hash las Functions sin cambios (~45 s). Vacío o cualquier otro valor: tandas.
       Una **etiqueta** siempre va por tandas. **Repetir un job** («Re-run failed jobs») también: el valor sale de `preparar`, y si fue
       `true` las tandas reescriben las 92 de nuevo; es más lento, pero se recupera. Límite: un cambio en una variable de GitHub que
       entra al `.env` (`SITIO_PUBLICO`) no aparece en el diff; ese pase único actualiza todas juntas por hash y la cuota vuelve a
       jugar, como antes de las tandas (el bucle de reintentos y la compuerta siguen).
    8. La espera entre tandas se mide desde el inicio del **último** intento de la tanda anterior: tras un reintento por cuota, la
       tanda siguiente no sale pegada al intento que acaba de escribir.
    **Corrección sobre el borrado:** sin `--force`, una Function retirada del código NO queda olvidada en la nube: en modo no
    interactivo firebase-tools **aborta el despliegue entero** (`promptForFunctionDeletion`, `lib/deploy/functions/prompts.js`, 15.28.1)
    con «Aborting because deletion cannot proceed in non-interactive mode». Con tandas, ese aborto llegaría recién en el pase final, con
    todas las Functions ya actualizadas y Hosting sin publicar; por eso el control previo. Con `--force` el pase final la borra.
    **Medido en staging (16/12/2026, commit `b33f8c14a`, primer despliegue por tandas):** 3 tandas, 92 actualizadas, 0 «Quota
    Exceeded», 0 «unexpected state», pase final con las 92 «Skipped» (el hash coincide entre `--only` y el despliegue completo) y
    Hosting publicado al final. El paso tardó 4 min 28 s: 66 a 78 s por tanda. Lo que sigue se escribió antes de esa medición.
    **NO verificado:** (1) si un 429 de cuota cuenta él mismo como escritura para la cuota; (2) si el hash que firebase-tools calcula
    (código empaquetado, variables y secretos; `cache/applyHash.js`) coincide entre `--only functions:admin:…` y el despliegue completo:
    leído el código, no depende de `--only`, y las Functions nombradas en `--only` nunca se omiten (`targetedByOnly`, `planner.js`), pero
    no se probó contra la nube; si no coincide, el pase final las vuelve a actualizar todas juntas (R8 lo avisa) y la cuota vuelve a
    jugar; (3) si las tandas eliminan «unexpected state». Pruebas: `L1` a `L3`, `T1` a `T5`, `R8`, `W1`, `W2`, `W2b`, `W4b` y `W9` en
    `admin/pruebas/despliegue-compuerta.test.ts`.
  - **«This deployment is in an unexpected state» (26/11/2026; criterio conservador, la decisión final es del botón de fusión de Andres).**
    firebase-tools (v15.28.1, `fabricator.ts`, `updateV2Function`) imprime «Updated function is not associated with a service. This deployment
    is in an unexpected state - please re-deploy your functions» cuando la API devuelve la actualización SIN el nombre del servicio. No es fatal
    para el CLI (la operación sale «Successful update operation»), pero **omite solo el paso del invoker (IAM) de esa Function**; el aviso no la
    nombra. El 26/11 pasó 4 veces en un despliegue completo a staging (87 actualizaciones, todas «Successful», Hosting publicado, cero
    creaciones) y la compuerta lo tumbó. **Regla vigente (R4):** el aviso es **FATAL por omisión y en PRODUCCIÓN** (el job de producción no define
    `AVISO_SERVICIO_NO_FATAL`). **Solo en STAGING** (`AVISO_SERVICIO_NO_FATAL=1`) baja a `::warning::` si se cumplen TODAS: no hay ningún otro
    motivo (despliegue completo y limpio sobre el registro acumulado), `FIREBASE_TOOLS_VERSION` es **exactamente** la verificada (vacía, ausente o
    distinta = fatal) y no hubo **ninguna forma de creación** (sin distinguir mayúsculas y en todo el acumulado: «functions: creat…»,
    «Successful create operation», «failed to create function», «while trying to create»). Los anclajes son de **línea entera**: «Deploy complete!»
    del propio proceso, «release complete» de cada sitio, y toda Function iniciada (aunque tenga espacios o un resto de spinner tras «...») tiene su
    «Successful» en el ÚLTIMO intento (el de un intento anterior no la tapa). **Verificación automática:** el warning entrega las Functions
    candidatas (`candidatas` en la salida del paso; el aviso no nombra la Function, así que son TODAS las confirmadas del último intento desde el primer aviso; si hay aviso y ninguna candidata, la compuerta falla) y el paso siguiente de
    staging corre `scripts/verificar-invocadores-candidatas.sh`, que lee (solo lectura) el IAM del servicio de cada una y **falla el job** si alguna
    no tiene `roles/run.invoker` o no se puede leer. **Límites declarados:** (a) una actualización sin servicio asociado conserva el IAM ANTERIOR:
    un cambio de invoker pedido en el código no se aplicó y solo se detecta si deja el servicio sin invocador; (b) firebase-tools, al recrear una
    Function por dentro (`deleteAndRecreate`), imprime «updating»: una recreación así es indistinguible de una actualización en el registro y no se
    detecta como creación (por eso es solo staging y con la verificación del invoker); (c) el invocador de una Function PROGRAMADA (schedule) no es
    `allUsers` sino la cuenta de servicio del planificador: la verificación acepta cualquier miembro con `roles/run.invoker`, no exige `allUsers`;
    (c bis) una Function de EVENTOS (Firestore, por Eventarc) no lleva invocador en su servicio: firebase-tools no se lo pone y el permiso de
    Eventarc es de proyecto; por eso, solo cuando el servicio no trae invocador, el verificador lee `gcloud functions describe <función> --gen2`
    (solo lectura) y la da por buena si tiene `eventTrigger` con su `eventType`; si esa lectura falla, el job falla diciendo que no pudo leer el disparador. **A una Function de eventos nunca se le concede `allUsers`** (quedaría abierta a peticiones HTTP falsificadas): el «cómo verificar a mano» de abajo vale solo para las HTTP de la lista cerrada de `nube-visor.sh`. El IAM vivo
    de esas Functions en staging no se leyó al escribir esto: lo confirma la primera corrida de staging que traiga el aviso;
    (d) **al subir `FIREBASE_TOOLS_VERSION`** hay que volver a verificar estos textos contra `fabricator.ts` de la versión nueva y actualizar
    `VERSION_VERIFICADA` de la compuerta. **Cómo verificar el invoker a mano:** `./scripts/nube-visor.sh --servicio <s> --entorno <staging|produccion>`
    (seco: lee la política IAM y dice «ya concedido: allUsers tiene roles/run.invoker»; sin `--aplicar` no escribe; si falta, con
    `--aplicar --confirmo <entorno>` lo concede y prueba que el endpoint conteste nuestro código y no el 403 de Google) para su lista cerrada;
    para el catálogo, `nube-catalogo.sh`; para cualquier otra, `gcloud run services get-iam-policy <servicio en minúsculas> --region us-east1
    --project <proyecto del entorno>` (siempre con `--project`). Fixture: `unexpected-state-completo-26-11.registro.txt`; pruebas `C6`, `C23`, `C24`,
    `W7` y `W8`.
  - **Todo secreto nuevo que una Function declare debe existir en STAGING ANTES de fusionar** (lección del 25/11/2026:
    `NOVUTIENDA_CATALOGO` se creó en producción pero no en staging y `desplegar-staging` falló desde #1096 con
    «In non-interactive mode but have no value for the secret»). Se crea con `scripts/preparar-staging.sh <fase>`
    (`novutienda` crea `NOVUTIENDA_CONFIRMAR` y `NOVUTIENDA_CATALOGO`, este con `{}` y sin ningún token), en seco y
    luego con `--aplicar`. El PR que agrega el `defineSecret` declara en su descripción que el secreto ya existe en staging.
  - **Ampliar la reserva de clientes** (más de 20) exige un paso **a mano**:
    dar `secretAccessor` sobre cada secreto nuevo a la cuenta de las Functions,
    **`sa-functions`**, secreto por secreto.
    La cuenta de despliegue ya no puede hacerlo. Si se olvida, el despliegue
    falla antes de publicar, pero **la simulación no lo detecta**: solo avisa
    «will be granted». El procedimiento está en `admin/functions/src/core/seguridad/firma.ts`.
    Dar de alta un cliente **no** crea secretos: usa uno libre de la reserva.
- **El `predeploy` de las Functions no recompila en el CI.** En la máquina de
  quien despliega a mano recompila siempre, que es lo que evita subir un `lib/`
  viejo. En el CI se salta si ya está el `lib/` compilado y probado en el job
  `construir`: el job de despliegue no instala dependencias, y recompilar ahí
  fallaba (tercer intento, 2026-09-12) y además desplegaría algo distinto de lo
  probado.
- **Pero el job de despliegue SÍ instala las dependencias de runtime de
  `functions/`**, sin compilar. `firebase deploy` carga `lib/index.js` para
  descubrir qué Functions hay, y sin `functions/node_modules` falla con
  *«Couldn't find firebase-functions package… An unexpected error has
  occurred»* (`v0.1.1`, 2026-09-12). Se instala con `npm ci --omit=dev
  --ignore-scripts` desde el `package-lock.json` del artefacto, el mismo que usa
  Cloud Build. `node_modules` no se sube: `firebase.json` lo excluye.
- **Ese `package-lock.json` se genera en una carpeta aparte**
  (`admin/scripts/lockfile-functions.sh`). Generado dentro de `functions/`,
  sobre el `node_modules` de pnpm, npm respondía «up to date» y escribía las
  dependencias directas como **enlaces** a rutas locales: en el despliegue
  `npm ci` instalaba 3 paquetes sin `firebase-functions` (`v0.1.2`,
  2026-09-12). **Era un defecto latente peor que el fallo:** Cloud Build instala
  con ese mismo lockfile, así que un despliegue que hubiera pasado habría subido
  Functions sin dependencias. El script verifica que el lockfile no traiga
  enlaces y que estén todas las dependencias directas. **Límite:** npm resuelve
  dentro de los rangos de `package.json`, no copia las versiones de
  `pnpm-lock.yaml` —igual que en cada despliegue manual—; si una dependencia
  directa sale distinta de la que probó pnpm, el script avisa.
- **Cada despliegue simula antes de publicar**, dentro de la misma
  aprobación: `firebase deploy --dry-run` sobre reglas, índices y Functions, y
  solo si pasa, el despliegue real. `--dry-run` corre predeploy y prepare
  —permisos, secretos, dependencias, descubrimiento—, que es donde fallaron los
  cuatro primeros intentos, y no publica nada. **Hosting queda fuera de la
  simulación:** su prepare crea una versión en el sitio aun en dry-run y
  dejaría versiones huérfanas. **Límite:** la simulación no ejerce la
  publicación (Cloud Build, Cloud Run, Eventarc).
- **Las Functions corren con una cuenta propia, `sa-functions`, sin rol
  Editor** (2026-09-13). Antes corrían con la cuenta de cómputo por defecto,
  que tiene `roles/editor`: quien lograra ejecutar código en una Function tenía
  casi todo el proyecto. Se hizo en tres fases:
  - **A — hecha.** `sa-functions` con **solo** `datastore.user`,
    `firebaseauth.admin`, `eventarc.eventReceiver`, `run.invoker` y
    `logging.logWriter` a nivel proyecto, y `secretmanager.secretAccessor`
    **sobre cada uno** de los 23 secretos. Tiene que ser secreto por secreto y no
    con una condición: `firebase deploy` revisa la política **de cada secreto**,
    y si la cuenta no figura ahí intenta agregarla, cosa que la cuenta de
    despliegue ya no puede hacer. Verificado con Policy Troubleshooter: puede
    todo eso, y **no** puede cambiar permisos del proyecto, redesplegar
    Functions, publicar en Hosting, crear buckets, cambiar accesos a secretos
    ni hacerse pasar por la cuenta de cómputo.
  - **B — hecha.** `setGlobalOptions({ serviceAccount: 'sa-functions@…' })` en
    `admin/functions/src/index.ts`. El manifiesto declara `sa-functions` en las
    30 Functions, incluidos los tres disparadores. Cambiar la cuenta de un
    disparador existente no hace que `firebase deploy` lea la política del
    proyecto: `ensureServiceAgentRoles` solo actúa ante un tipo de servicio
    **nuevo** (`checkIam.ts`, firebase-tools 15.28.1).
  - **C — hecha (2026-09-13).** Antes se midió qué dependía de las dos cuentas
    con Editor: no hay App Engine, Scheduler, Tasks ni Compute Engine, y los 30
    servicios de Cloud Run corren con `sa-functions`. La de **App Engine** no la
    usa nadie; la de **cómputo** solo **construye** las Functions: Cloud Build la
    usa por defecto en cada despliegue.
    - **Cómputo:** `roles/editor`, `eventarc.eventReceiver` y `run.invoker` →
      **solo `roles/cloudbuild.builds.builder`** (leer el código fuente de
      `gcf-v2-sources-…`, subir la imagen a `gcf-artifacts`, escribir logs). Se
      le quitaron además los `secretAccessor` que Firebase le había dado en los
      23 secretos cuando las Functions corrían con ella: **hoy solo
      `sa-functions` puede leerlos**.
    - **App Engine:** `roles/editor` → **ninguno**. `firebase deploy` sigue
      exigiendo poder *actuar como* ella, pero eso no depende de sus roles.
    - **El `iam.serviceAccountUser` de la cuenta de despliegue sobre la de
      cómputo se conserva, a propósito:** hace falta para lanzar la construcción
      con ella, y sin Editor ya no abre ningún camino al resto del proyecto.
    - **Verificado:** Policy Troubleshooter (la de cómputo puede lo que la
      construcción necesita, y NO puede cambiar permisos, escribir en
      Firestore, redesplegar, leer secretos ni actuar como `sa-functions`) y
      **una construcción real**: se repitió la de `v0.1.5` por la API de Cloud
      Build (`builds/{id}:retry`) y terminó en SUCCESS, con `PUSH` incluido, sin
      desplegar nada. `gcloud builds retry` no existe en el SDK instalado.
    - La cuenta `…@cloudservices` también tiene Editor y **no se toca**: la
      administra Google.
    - **Si una construcción futura falla por permisos**, se revierte al instante
      devolviendo `roles/editor` a la cuenta de cómputo (`--condition=None`),
      sin etiqueta nueva, y se corrige con calma.
- Dos variables de GitHub que §5.3 no lista:
  - **`SITIO_PUBLICO`**: el job de producción escribe con ella
    `functions/.env`, que está ignorado. Sin la variable, **el despliegue falla a
    propósito**: sin ella las Functions no tienen dirección que dar (desde T-37 ya
    no hay respaldo `<proyecto>.web.app`, que llevaría a la consola). Es la
    dirección del segundo sitio de Hosting (ver abajo). Se carga sin mostrar el valor:
    `gh variable set -f admin/functions/.env`.
  - Las **`VITE_*`** salen de `admin/web/.env.local`, que ya apunta a
    producción: `gh variable set -f admin/web/.env.local`.
- **Dos sitios de Hosting (T-37, 03/10/2026).** `firebase.json` tiene dos
  destinos: `consola` y `catalogo` (la página pública del catálogo, con otro
  origen). Se resuelven a sitios reales en cada despliegue con
  `firebase target:apply hosting …`, desde variables (el repositorio es público):
  - **`FIREBASE_SITE_ID`** (ya existía): el sitio de la consola; por omisión, el
    del proyecto.
  - **`HOSTING_SITIO_CATALOGO`** (nueva): el sitio de la página pública. En
    producción es una variable del repositorio; en staging, del Environment
    `staging`. **El despliegue falla a propósito** si falta, si coincide con el
    de la consola, si el sitio no existe en el proyecto (`hosting:sites:get`), o
    si el host de `SITIO_PUBLICO` no es `<sitio>.web.app`, `<sitio>.firebaseapp.com`
    o un dominio de **`HOSTING_DOMINIO_CATALOGO`** (variable opcional, hosts
    separados por comas), o es uno donde responde la consola
    (`scripts/comprobar-origen-catalogo.sh`). `SITIO_PUBLICO` pasa a ser la
    dirección de ese segundo sitio. Tras el health check, producción corre
    `scripts/humo-sitio-publico.sh` (solo lectura) y falla el job si no pasa.
  - El ambiente `dev` y el canal de PR publican solo la consola
    (`hosting:consola`, `--only consola`).
  - Procedimiento de operación, con los comandos exactos:
    `docs/produccion/sitio-publico-catalogo.md`.
- **`INSTANCIAS_MINIMAS`** (26/09/2026) no es una variable de GitHub: el job
  la escribe en `functions/.env` junto a `SITIO_PUBLICO`, en **1** en
  producción y en **0** en staging (`instancias-minimas.test.ts`), y el job de
  producción corta antes de simular si no quedó exactamente en 1. Un
  despliegue a mano desde una máquina lo lleva **por proyecto**, en
  `admin/functions/.env.<id del proyecto>` (ignorado por git), no en el `.env`
  común: firebase-tools carga ese archivo según `--project` y así un ensayo en
  staging no deja producción en 0. Con `--non-interactive`, un parámetro
  ausente no toma el valor por defecto: el despliegue falla. Y bajar de 1 a 0
  no pide `--force` ni avisa.
- **`CPU_FRACCIONARIA`** (26/09/2026), igual que la anterior: solo el job de
  staging escribe `CPU_FRACCIONARIA=si` (cada instancia usa 0,1666 vCPU; el
  proyecto de staging tiene 20 vCPU de cuota y Google no la sube sin historial
  de uso). Producción no la lleva, y su compuerta corta si aparece en el
  `.env`.

---

## 0. Antes de empezar: dos cosas que van a fallar en el navegador

No son de CI/CD, pero se van a manifestar el minuto siguiente a que el
despliegue salga bien, y conviene arreglarlas antes de perder la tarde. Las dos
están en `admin/firebase.json`, que **no es de este agente**: hay que pedírselo
al agente del panel.

**1. La CSP bloquea el inicio de sesión con Google.** La política es
`default-src 'none'` y no declara `frame-src`. Firebase Auth carga un iframe
desde `https://<authDomain>/__/auth/iframe`; sin `frame-src` ese iframe cae en
`default-src 'none'` y queda bloqueado. Síntoma: la pantalla de login aparece,
se hace clic y no pasa nada. Falta algo como:

```
frame-src https://<PROJECT_ID>.firebaseapp.com https://accounts.google.com;
```

**2. La CSP bloquea App Check.** `admin/web/src/core/lib/firebase.ts` inicializa App
Check con `ReCaptchaEnterpriseProvider`, que carga un script de
`https://www.google.com/recaptcha/` y recursos de `https://www.gstatic.com`.
La política dice `script-src 'self'`. Con la clave cargada, App Check no
arranca. Mientras se prueba, la salida barata es **no definir**
`VITE_APPCHECK_SITE_KEY`: el código ya está guardado con `if (!enEmuladores &&
claveAppCheck)`, así que sin la variable no intenta inicializarlo.

---

## 1. Qué crear, en qué orden

Dos proyectos, como recomienda `admin/DISENO.md` §11: `novuchat-admin-dev` y
`novuchat-admin-prod`. No reutilizar el de los demos: comparten cuota, reglas y
superficie de IAM con algo que va a estar en vivo el 9 y 10 de septiembre.

El pipeline tiene tres destinos (`dev`, `staging`, `production`) y solo hay dos
proyectos. El mapeo sugerido: **`dev` y `staging` apuntan a
`novuchat-admin-dev`**, `production` a `novuchat-admin-prod`. Si prefiere no
usar `staging` por ahora, simplemente no cree su Environment y ese job fallará
al autenticar, sin tocar nada más.

### 1.1 Por proyecto, en la consola

Los pasos de Firebase (Auth, Firestore, App Check, Blaze, presupuesto) están en
`admin/DISENO.md` §11. Acá solo lo que el CI necesita.

**Habilitar las APIs** (una vez por proyecto):

```bash
PROYECTO=novuchat-admin-dev     # repetir con novuchat-admin-prod

gcloud services enable \
  iamcredentials.googleapis.com \
  sts.googleapis.com \
  iam.googleapis.com \
  firebase.googleapis.com \
  firebasehosting.googleapis.com \
  firebaserules.googleapis.com \
  firestore.googleapis.com \
  --project="$PROYECTO"
```

Solo si va a desplegar **Cloud Functions** (exige plan **Blaze**; en Spark el
despliegue falla entero por ese único componente):

```bash
gcloud services enable \
  cloudfunctions.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  eventarc.googleapis.com \
  secretmanager.googleapis.com \
  --project="$PROYECTO"
```

**Anotar el número de proyecto** — hace falta para la federación:

```bash
gcloud projects describe "$PROYECTO" --format='value(projectNumber)'
```

---

## 2. Federación de identidades — la condición exacta

Esta es la parte que más fácil se hace mal, y con el repositorio **público** el
error no es teórico: una condición laxa por `repository_owner` deja que
**cualquiera que forkee el repositorio** abra un PR desde su fork, obtenga un
token OIDC de GitHub y lo canjee por credenciales de despliegue.

### 2.1 Pool y proveedor

```bash
PROYECTO=novuchat-admin-dev
NUM=$(gcloud projects describe "$PROYECTO" --format='value(projectNumber)')

gcloud iam workload-identity-pools create github \
  --project="$PROYECTO" --location=global \
  --display-name="GitHub Actions"

gcloud iam workload-identity-pools providers create-oidc novuchat \
  --project="$PROYECTO" --location=global \
  --workload-identity-pool=github \
  --display-name="segurolotengopy/NovuChat" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --allowed-audiences="https://iam.googleapis.com/projects/${NUM}/locations/global/workloadIdentityPools/github/providers/novuchat" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_owner=assertion.repository_owner,attribute.ref=assertion.ref,attribute.event_name=assertion.event_name" \
  --attribute-condition="assertion.repository == 'segurolotengopy/NovuChat' && assertion.repository_owner == 'segurolotengopy' && assertion.sub in ['repo:segurolotengopy/NovuChat:environment:dev','repo:segurolotengopy/NovuChat:environment:staging','repo:segurolotengopy/NovuChat:environment:production','repo:segurolotengopy/NovuChat:environment:production-rollback']"
```

La condición de atributos, aparte por si hay que leerla o pegarla suelta:

```cel
assertion.repository == 'segurolotengopy/NovuChat' &&
assertion.repository_owner == 'segurolotengopy' &&
assertion.sub in [
  'repo:segurolotengopy/NovuChat:environment:dev',
  'repo:segurolotengopy/NovuChat:environment:staging',
  'repo:segurolotengopy/NovuChat:environment:production',
  'repo:segurolotengopy/NovuChat:environment:production-rollback'
]
```

**Por qué está escrita así, cláusula por cláusula:**

- `assertion.repository == '...'` ata el token a **este** repositorio. Es lo que
  cierra la puerta del fork: el token de un fork trae
  `repository: otro/NovuChat` y no pasa. Comparar solo `repository_owner`
  **no** alcanza, porque el dueño del fork es quien forkeó, no usted — y peor,
  una condición del tipo `repository_owner == 'segurolotengopy'` aceptaría
  cualquier otro repositorio suyo, presente o futuro.
- `assertion.sub in [...]` ata el token a un **Environment** de GitHub. El
  `sub` de un job que declara `environment: dev` es exactamente
  `repo:segurolotengopy/NovuChat:environment:dev`. Un job que **no** declara
  `environment:` tiene un `sub` de la forma `...:ref:refs/heads/main` o
  `...:pull_request`, y **no pasa**. Es una segunda cerradura independiente: aun
  si alguien lograra ejecutar código en el repositorio real, sin Environment no
  hay credenciales.
- Se usa `assertion.sub` y no `attribute.environment` a propósito: el claim
  `environment` **solo existe** cuando el job declara `environment:`, y mapear
  un claim ausente hace fallar el canje con un error que no explica nada. `sub`
  está siempre presente.

> **Desde el ci-node-firebase.yml 2.9 (01/10/2026) el health check y el
> rollback corren al final de `desplegar-produccion`, el job aprobado por el
> Environment `production`, y `post-despliegue` ya no autentica en la nube.
> `production-rollback` **ya no lo usa ningún job**; su binding y su
> Environment siguen existiendo hasta que Andres autorice retirarlos (cambio
> en GCP y en GitHub, aparte).** Lo que sigue describe el diseño anterior.

`production-rollback` está en la lista por un motivo concreto: el job
`post-despliegue` hacía el health check de producción y, si fallaba, ejecutaba el
rollback clonando el canal `previa` sobre `live`. Necesita credenciales, y por
tanto un Environment. **No puede usar `production`**, porque su revisor
obligatorio dejaría el rollback esperando aprobación humana — lo contrario de
un rollback. Por eso tiene el suyo, **sin reglas de protección**.

> ⚠️ Consecuencia a tener presente: **cualquier job que pida `id-token: write`
> sin declarar `environment:` no va a poder autenticarse.** Hoy el único es
> `previsualizar` (canales de vista previa en PR), que está apagado por defecto
> (`vars.FIREBASE_PREVIEW`). Si algún día lo enciende, hay que darle su propio
> Environment y agregar su `sub` a la lista — nunca aflojar la condición.

### 2.2 Cuenta de servicio de despliegue y quién puede suplantarla

Una cuenta por proyecto. **No se genera ninguna clave JSON**; si alguna
herramienta la pide, es señal de que el paso anterior quedó mal.

```bash
gcloud iam service-accounts create sa-deploy-dev \
  --project="$PROYECTO" --display-name="Despliegue del panel (CI)"

SA="sa-deploy-dev@${PROYECTO}.iam.gserviceaccount.com"

# Roles mínimos para hosting + reglas + índices
for R in roles/firebasehosting.admin \
         roles/firebaserules.admin \
         roles/datastore.indexAdmin \
         roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROYECTO" \
    --member="serviceAccount:${SA}" --role="$R" --condition=None
done

# Solo si además despliega las reglas de Storage (`storage` en
# FIREBASE_DEPLOY_ONLY). firebase-tools lee el bucket por defecto
# (firebasestorage.defaultBucket.get) antes de publicar las reglas; las reglas
# en sí ya las cubre roles/firebaserules.admin. Verificar con Policy
# Troubleshooter antes del primer despliegue: docs/seguridad/reglas-storage.md
# §Despliegue.
gcloud projects add-iam-policy-binding "$PROYECTO" \
  --member="serviceAccount:${SA}" --role="roles/firebasestorage.viewer" --condition=None

# Solo si además despliega Cloud Functions (Gen2 = Cloud Run + Cloud Build)
for R in roles/cloudfunctions.developer \
         roles/run.admin \
         roles/artifactregistry.writer \
         roles/cloudbuild.builds.editor \
         roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding "$PROYECTO" \
    --member="serviceAccount:${SA}" --role="$R" --condition=None
done
```

Y la parte que hace que la federación pueda suplantarla — **solo desde el
Environment que corresponde**:

```bash
gcloud iam service-accounts add-iam-policy-binding "$SA" \
  --project="$PROYECTO" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principal://iam.googleapis.com/projects/${NUM}/locations/global/workloadIdentityPools/github/subject/repo:segurolotengopy/NovuChat:environment:dev"
```

`principal://` (singular, sujeto exacto) y no `principalSet://.../attribute.repository/...`:
el `principalSet` por repositorio autorizaría a **todos** los Environments del
repositorio contra la misma cuenta, que es justo lo que se quiere evitar entre
dev y producción. En `novuchat-admin-prod` se repite todo con `sa-deploy-prod`, y con **dos**
bindings: `...:environment:production` (despliegue) y
`...:environment:production-rollback` (health check y rollback).

**Cómo comprobar que quedó bien, sin desplegar nada:** en GitHub, *Actions →
Run workflow → destino `dev`*. Si la condición está mal, el paso «Autenticar en
GCP» falla con `Unable to acquire impersonated credentials` o
`The given credential is rejected by the attribute condition`, **antes** de
tocar Firebase. Es el orden que conviene: primero que falle la puerta, después
lo demás.

---

## 3. Camino recomendado para probar rápido

**Recomendación: despliegue manual a `dev` con `workflow_dispatch`.** Ya está
implementado: job `desplegar-dev` en `.github/workflows/ci-node-firebase.yml`.

En GitHub: *Actions → «CI/CD Node → Firebase» → Run workflow → destino `dev`*.

**Por qué no los canales de vista previa de Hosting**, que era la otra opción:

1. Un canal de vista previa publica **solo el frontend**. No despliega reglas de
   Firestore, ni índices, ni Functions. El panel sin reglas desplegadas no lee
   un solo documento: vería la pantalla de login y nada más. No sirve para
   «probar la consola andando».
2. Exige que el proveedor OIDC confíe en el evento `pull_request`. Con el
   repositorio público eso amplía la superficie exactamente donde no conviene, y
   obliga a aflojar la condición del punto 2.
3. Necesita un PR abierto, y por tanto un remoto configurado y la rama
   protegida. Es montar la operación, que es justo lo que se quiere evitar hoy.

El despliegue manual a `dev`, en cambio, no necesita PR, no expone nada a los
forks, y publica hosting + reglas + índices de una sola vez.

**Sobre Functions en el primer intento:** requieren plan **Blaze**. Si
`novuchat-admin-dev` queda en Spark, deje
`FIREBASE_DEPLOY_ONLY_DEV = hosting,firestore:rules,firestore:indexes` (es el
valor por omisión del job) o el despliegue **falla entero** por ese único
componente. El panel se puede recorrer sin Functions; lo que no va a andar es
la ingesta desde n8n ni el envío de reclamos.

---

## 4. Cloud Functions con workspaces de pnpm

Este es el punto que rompió el despliegue en otro proyecto. Lo investigué
leyendo el código de `firebase-tools` 14.27 que está instalado en
`admin/node_modules`, no de memoria:
`lib/deploy/functions/prepareFunctionsUpload.js` línea 56.

**Qué hace `firebase deploy` realmente:** comprime **solo** el directorio
`source` de `firebase.json` — acá `admin/functions/` — excluyendo `node_modules`
y `.git`. No sube el monorepo. Después Cloud Build instala las dependencias del
lado del servidor **con npm**, no con pnpm.

De ahí salen tres problemas, y los tres están resueltos o acotados en el job
`construir`:

| # | Problema | Estado |
|---|---|---|
| 1 | `functions/lib/` está en `admin/functions/.gitignore`, así que **no viene del checkout**. Sin construirlo, se sube un paquete cuyo `main: lib/index.js` apunta a un archivo inexistente. | **Resuelto.** `construir` compila y sube `functions/lib/` como artefacto; los tres jobs de despliegue lo bajan a `admin/functions/`. Era un fallo seguro y no estaba cubierto. |
| 2 | `pnpm-lock.yaml` vive en `admin/`, **no** en `admin/functions/`, así que no entra al zip. Cloud Build instalaría sin lockfile y resolvería el último semver compatible: el despliegue deja de ser reproducible y una versión menor de `firebase-functions` puede romper producción sin que cambie una línea de código. | **Resuelto.** `construir` ejecuta `npm install --package-lock-only` dentro de `functions/`, y ese `package-lock.json` sí entra al zip. Cloud Build usa `npm ci`. |
| 3 | Si alguna dependencia usara el protocolo `workspace:*`, npm fallaría con `EUNSUPPORTEDPROTOCOL` en Cloud Build — lejos del código y con un mensaje opaco. **Es el fallo clásico de este desajuste.** | **No ocurre hoy** (verificado: `functions/package.json` declara `firebase-admin` y `firebase-functions` con semver normal), y hay un paso que rompe la compilación si alguien lo introduce. |

**Si aun así falla**, el orden para diagnosticar:

1. `firebase deploy --only functions --debug` y mirar el log de Cloud Build en
   la consola, no la salida del CLI.
2. Confirmar que el zip subido trae `lib/`, `package.json` y
   `package-lock.json`. Si falta `lib/`, el artefacto no se descargó.
3. Si Cloud Build se queja de una dependencia que no existe en el registro
   público, es una dependencia interna del workspace: hay que publicarla o
   copiar el código dentro de `functions/`.
4. Salida de emergencia si el lockfile diera guerra: borrar
   `functions/package-lock.json` del paso de `construir`. Se pierde
   reproducibilidad, se gana un despliegue.

**No verificado:** nada de esto se ejecutó contra un proyecto real, porque no
existe ninguno. El análisis del empaquetado sí está verificado contra el código
de `firebase-tools`; el comportamiento de Cloud Build **no**.

---

## 5. Secretos y variables en GitHub

`Settings → Secrets and variables → Actions`. Los **secretos** de producción
conviene cargarlos en el Environment `production`, no a nivel repositorio.

### 5.1 Environments a crear

`Settings → Environments`. Los nombres importan: son los que aparecen en el
`sub` del token OIDC y tienen que coincidir con la condición del punto 2.

| Environment | Revisor obligatorio | Para qué |
|---|---|---|
| `dev` | no | despliegue manual de prueba |
| `staging` | no | push a `main` (opcional por ahora) |
| `production` | **sí** — regla §4: nadie aprueba su propio cambio | tags `v*` |
| `production-rollback` | **no** — a propósito | sin uso desde el CI 2.9 (el health check y el rollback pasaron a `desplegar-produccion`); pendiente de retirar |

### 5.2 Secretos

| Secreto | Valor esperado | De dónde sale |
|---|---|---|
| `GCP_WIF_PROVIDER` | `projects/<NUM>/locations/global/workloadIdentityPools/github/providers/novuchat` | `<NUM>` es el número de proyecto del punto 1.1 |
| `GCP_SA_DEPLOY_DEV` | `sa-deploy-dev@novuchat-admin-dev.iam.gserviceaccount.com` | punto 2.2 |
| `GCP_SA_DEPLOY_STAGING` | igual que el de dev si comparten proyecto | punto 2.2 |
| `GCP_SA_DEPLOY_PROD` | (verificar en la consola de IAM) | punto 2.2, en el Environment `production` |
| `GITLEAKS_LICENSE` | opcional; vacío en cuentas personales | gitleaks.io |
| `RELEASE_TOKEN` | opcional; PAT fine-grained con `contents:write` | solo si quiere que el tag de `release.yml` dispare los `ci-*` |

> El proveedor y los correos de las cuentas de servicio **no son secretos
> criptográficos**: son identificadores. Van como secretos igual, porque el
> repositorio es público y publicarlos facilita el reconocimiento. Lo que
> protege el despliegue es la condición de atributos, no que estén ocultos.

### 5.3 Variables

| Variable | Valor | Nota |
|---|---|---|
| `MODO` | `A` | repositorio público |
| `GHAS_ENABLED` | `false` | cuenta personal |
| `NODE_VERSION` | `22` | coincide con `nodejs22` de `firebase.json` |
| `COVERAGE_MIN` | `70` | hoy no se aplica: falta el script `test` |
| `BLOQUEAR_EN` | `CRITICAL,HIGH` | |
| `WORKFLOW_PRODUCCION` | `ci-node-firebase.yml` | |
| `APROBADORES_PROD` | `segurolotengopy` | logins separados por coma |
| `TAG_FIRMADO_REQUERIDO` | `false` | |
| `GCP_PROJECT_ID_DEV` | `novuchat-admin-dev` | |
| `GCP_PROJECT_ID_STAGING` | `novuchat-admin-dev` | mismo proyecto que dev |
| `GCP_PROJECT_ID_PROD` | `novuchat-demo` | valor real; ver «Estado real» |
| `DEV_URL` | `https://novuchat-admin-dev.web.app` | |
| `STAGING_URL` | igual que `DEV_URL` | |
| `PROD_URL` | `https://consola.novuchat.site` | valor real |
| `FIREBASE_DEPLOY_ONLY_DEV` | `hosting,firestore:rules,firestore:indexes` | agregar `,functions` **solo con Blaze** |
| `FIREBASE_DEPLOY_ONLY` | `hosting,firestore:rules,firestore:indexes,functions,storage` | staging y producción. `storage` **solo después** de crear el bucket por defecto y conceder el rol del agente de Storage: ver `docs/seguridad/reglas-storage.md` §Despliegue |
| `FIREBASE_SITE_ID` | no crear salvo sitio de Hosting con nombre propio | por omisión usa `GCP_PROJECT_ID_PROD` |
| `HEALTH_PATH` | `/` | el panel es una SPA, no expone `/healthz` |
| `FIREBASE_PREVIEW` | no crear | encenderla exige tocar la condición OIDC |
| `VITE_FIREBASE_API_KEY` | de la app web del proyecto | Configuración del proyecto → Tus apps |
| `VITE_FIREBASE_AUTH_DOMAIN` | `novuchat-admin-dev.firebaseapp.com` | idem |
| `VITE_FIREBASE_PROJECT_ID` | `novuchat-admin-dev` | idem |
| `VITE_FIREBASE_APP_ID` | `1:...:web:...` | idem |
| `VITE_APPCHECK_SITE_KEY` | **dejar sin crear al principio** | ver punto 0.2 |

> ⚠️ Las `VITE_*` viajan en el bundle y son públicas por diseño; no son
> secretos. Pero hoy son **variables de repositorio**, así que las dos ramas de
> la matriz (`staging` y `production`) reciben **los mismos valores**: el bundle
> de producción se construiría apuntando al proyecto de dev. Para separarlos de
> verdad hay que declarar `environment:` en el job `construir` y mover las
> `VITE_*` a cada Environment. Está anotado en el propio workflow.

---

## 6. Ajustes del repositorio que hay que activar a mano

Esta sección existe porque el primer PR falló por acá, no por el código. Son
ajustes de la página de análisis de seguridad del repositorio; **no se pueden
poner en un archivo del repositorio ni por `gh` con los permisos actuales**, y
cuando faltan el pipeline falla con mensajes que no dicen «falta una casilla».

`Settings → Advanced Security` (o `Settings → Code security and analysis`):

| Ajuste | Por qué | Qué pasa si falta |
|---|---|---|
| **Dependency graph** | Lo exige la acción `dependency-review-action` | El check *Revisión de dependencias* falla con *«Dependency review is not supported on this repository. Please ensure that Dependency graph is enabled»*. Es el error que rompió el PR #1. |
| **Dependabot alerts** | Avisos de vulnerabilidades en dependencias | Sin alertas; `dependabot.yml` sigue proponiendo actualizaciones igual |
| **Dependabot security updates** | PR automáticos de parches de seguridad | Hay que subirlos a mano |
| **Code scanning (CodeQL)** | Los workflows suben SARIF de CodeQL, Semgrep y Trivy | El SARIF se sube igual en repos públicos; sin esto no se ven las alertas |
| **Secret scanning** y **Push protection** | Segunda red bajo Gitleaks | Solo queda Gitleaks en CI |

Los tres primeros son **obligatorios** para que el pipeline quede verde.
Dependency graph además es lo que alimenta el grafo que usa la revisión de
dependencias en cada PR.

---

## 7. Vulnerabilidad conocida en dependencias (CVE-2026-41907)

> **Cerrado el 25/09/2026 por el camino 1, con una diferencia:** pnpm 11 ya no
> lee `pnpm.overrides` de `package.json`; el override vive en
> `admin/pnpm-workspace.yaml` (`overrides: { uuid: ^11.1.1 }`). Con eso
> `uuid@9.0.1` desapareció de `admin/pnpm-lock.yaml`, la suite completa contra
> el emulador (que corre sobre `firebase-tools`, es decir sobre `gaxios` con el
> `uuid` nuevo), `pnpm web:build` y el `tsc` de Functions quedaron en verde, y
> la excepción del manifiesto se retiró. El runtime de Cloud Functions instala
> desde `admin/functions/package.json` y **no** lleva el override: allá sigue
> `uuid` 9, no alcanzable según el análisis de abajo. Lo que sigue es el texto
> original.

Trivy bloquea el pipeline por `uuid` 9.0.1 en `admin/pnpm-lock.yaml`, severidad
HIGH. **No es una dependencia declarada del panel**: entra como transitiva de
`firebase-admin` / `firebase-functions`, a través de `gaxios`, `google-gax` y
`teeny-request`.

**Análisis de alcance, hecho sobre el árbol real de `node_modules`:** el CVE
afecta a `uuid.v3`, `v5` y `v6` cuando reciben un búfer de salida externo, por
escrituras fuera de rango. En todo el árbol de dependencias la **única** llamada
a uuid es `uuid.v4()` dentro de `teeny-request`; no hay ni una llamada a v3, v5
o v6. **La vulnerabilidad no es alcanzable desde este proyecto.**

Dos caminos, y conviene elegir a conciencia:

1. **Forzar la versión** en `admin/package.json`:

   ```json
   "pnpm": { "overrides": { "uuid": "^11.1.1" } }
   ```

   Es la solución de fondo, pero sube una versión **mayor** de una dependencia
   transitiva del runtime de Cloud Functions, y hoy **no hay forma de probarlo**:
   no existe proyecto Firebase donde desplegar. Si rompe, rompe en el despliegue.

2. **Excepción documentada y con vencimiento**, que es el mecanismo del estándar.
   Ya está **escrita y comentada** en `.devsecops.yml`, con el análisis completo
   y `vence: 2026-10-31`. Activarla es descomentar siete líneas.

   No la dejé activa a propósito: `aprobado_por` es un campo de aprobación y un
   agente no aprueba sus propias excepciones (§4). **La decisión es de Andres.**

Recomendación: dado que faltan días para los demos y que el riesgo real es nulo,
activar la excepción ahora y hacer el override después de los demos, con un
proyecto Firebase donde probarlo.

---

## 8. Orden sugerido para la primera vez

0. Activar **Dependency graph**, **Dependabot alerts** y **Dependabot
   security updates** en el repositorio (punto 6). Sin esto el
   pipeline falla aunque el código esté impecable.
1. Crear `novuchat-admin-dev` y habilitar APIs (punto 1.1).
2. Pool, proveedor y condición de atributos (punto 2.1).
3. Cuenta de servicio y binding por Environment (punto 2.2).
4. Environment `dev` en GitHub, sin revisor.
5. Cargar `GCP_WIF_PROVIDER`, `GCP_SA_DEPLOY_DEV`, `GCP_PROJECT_ID_DEV`,
   `DEV_URL` y las `VITE_FIREBASE_*`. **Sin `VITE_APPCHECK_SITE_KEY`.**
6. *Run workflow* con destino `dev`. Si falla al autenticar, es el punto 2; si
   falla al desplegar, es Firebase.
7. Abrir la URL, iniciar sesión. Si el login no responde, es la CSP del
   punto 0.1.
8. Recién con eso andando: Blaze, Functions, App Check, y `-prod`.
