# Consola de NovuChat — relevo de la sesión dueña (20/12/2026)

> **Instancia de validación:** en producción, los comercios «Ensayo de NovuChat»
> y «Salón & Clínica Demo NovuChat» (solo mirar; toda escritura pide botón). En
> staging, los comercios de prueba `demo-venta` y `demo-agendamiento`. Son
> instancias, no parte del diseño.

Eres la sesión dedicada a la **CONSOLA de NovuChat** (`admin/web/`, y lo que la
consola necesita de reglas y pruebas). Andres lo decidió el 13/12/2026 y la
Principal lo sabe. Este documento es el relevo de la sesión anterior: no se
rediscute lo ya decidido.

Lee primero, en este orden: `CLAUDE.md` entero, `ESTADO.md`,
`bitacora/2026-12.md`, y después:
- `docs/arquitectura/indice.md` y `docs/arquitectura/modulos/productos.md`.
- `admin/web/src/central/lib/ayuda.ts` — los textos de Ayuda y del Manual.
- `~/.claude/reclamos-abiertos.md` — las líneas de NovuChat.
- La memoria del proyecto (`MEMORY.md`): sobre todo «No quedarse en staging»,
  «Staging: cómo se ingresa» y «Pasos de Andres: cuenta y proyecto exactos».

## 1. Estado real, con evidencia

### Publicado en producción y verificado
- **Ayuda en cada pantalla y Manual en el menú** (PR 1347, 1349 y siguientes).
  Verificado en la consola de producción.
- **Productos: «Agregar» arriba, con botón que abre los campos y subida de foto**
  (PR 1373, etiqueta `v0.39.0`, 18/12). Verificado en producción en el comercio
  Ensayo, solo mirando: el botón está arriba, abre los campos, muestra «Subir
  foto» y «Cancelar».
- **Despliegue de Functions por tandas** (PR 1353, 1356): con `v0.39.0` salieron
  en 3 tandas sin error de cuota.
- **Datos de Walisuma (19/12, con botón de Andres):** 6 productos tenían el área
  en minúsculas y quedaron con la forma de su grupo. Releído después: 137
  ítems, 13 áreas, ninguna en minúsculas ni partida. Respaldo del valor
  anterior en `~/.local/state/novuchat/respaldos/` (archivo
  `walisuma-areas-2026-12-19.json`).

### Fusionado y en staging, **NO publicado**
- **El área se guarda con la forma que el comercio ya usa** (PR 1375, auditoría
  de Silvana del 19/12, punto 10.3). Crear, editar en la fila e importar pasan
  por `admin/web/src/modulos/productos/area.ts`. Prueba:
  `admin/pruebas/modulos/productos/area-canonica.test.ts`.
  Verificado en staging (`demo-venta`): un producto con área «Bebidas Frías» y
  otro escrito «bebidas frias» quedaron los dos en «Bebidas Frías».
- **La etiqueta `v0.39.1` está creada** (con botón de Andres, 19/12) sobre el
  `main` que trae el PR 1375 y el PR 1374 de otra sesión. **Su corrida en
  GitHub Actions espera la aprobación del entorno `production`**: hasta que
  Andres la apruebe, producción sigue guardando el área en minúsculas.

### No verificado
- En producción: subir una foto real en el alta de un producto (escribe en un
  comercio; se probó solo en staging), la vista en celular y la foto en el
  catálogo web.
- Del PR 1375: la edición en la fila y la importación se probaron con pruebas
  automáticas, no a mano en staging. Si el catálogo web de Walisuma muestra ya
  los grupos unidos no se miró en la página pública.
- Las pruebas de navegador (Playwright) **no corren en el CI**: se corren en
  local (`admin/pruebas-navegador/emuladores.sh` y `pnpm pruebas:navegador`).

## 2. Pendientes, con dueño y fecha

| Pendiente | Dueño | Fecha |
|---|---|---|
| Aprobar el entorno `production` de la corrida de `v0.39.1` | Andres (paso suyo en GitHub) | pedido el 20/12 |
| Verificar en producción el PR 1375 tras ese despliegue | sesión de la consola | al terminar el despliegue |
| Avisar el resultado a las dos sesiones que derivaron el pedido del área (migración de Walisuma y chat de NovuChat) | sesión de la consola | al publicar |
| Fila de la consola en el Tablero de proyectos (`nc-consola-ayuda-manual`): actualizar con `v0.39.0` y `v0.39.1` | sesión de la consola, con botón de Andres | pedido el 19/12, sin respuesta |
| Asiento en `bitacora/2026-12.md`, `ESTADO.md` y `docs/versiones-por-cliente.md` por `v0.39.0` y `v0.39.1` | sesión de la consola (o la Principal) | sin fecha |
| `Catalogo.tsx`, `elegirFotoNueva`: apagar «preparando» solo si la tanda sigue vigente | sesión de la consola | menor, sin fecha |
| Decir en la Ayuda que un área usada por varios ítems no cambia de mayúsculas editando una fila | sesión de la consola | menor, sin fecha |

Observaciones anotadas y **sin decidir** (ninguna bloquea; cada una pide botón
antes de tocarse): las Indicaciones de Demo A y agenda mínima reemplazan el
texto base; el prompt del chat dice «Habla de tú»; prueba inestable «v0» en
`publicar-flujo-estructura.test.ts`; más de 40 pruebas de navegador viejas;
«Guardar» deshabilitado sin conexión y sin explicación; Contactos «Quitar» sin
confirmación; quitar un usuario no es inmediato; un administrador puede
quitarse a sí mismo; textos con «acá»; `numeroRecepcion` vacío no se puede
guardar; Agenda abre por dirección sin tener el módulo; `foto.ts` dice
«Recórtela»; `fotoValida()` no valida `tipo` ni `bytes`; `lint:a11y` con 16
errores en archivos ajenos.

## 3. Decisiones de Andres que no se tocan

1. 13/12: «Desde ahora tu eres la sesión que se encarga de la CONSOLA de
   NOVUCHAT.» «Crea un botón de Ayuda en cada pantalla y un Manual que esté en
   el menú. VERIFICA en producción cada una de las funcionalidades.» «NO ALTERES
   a ningún tennant.» «TODA sugerencia es bienvenida.»
2. «Deja CEAMI como está pero corrige la consola.»
3. 18/12: «La opción de agregar debe estar arriba con un botón que abra los
   campos y debe permitir subir una imagen.»
4. 18/12: «NUNCA creaste mi cuenta en novuchatstaging cómo quieres que ingrese?»
   Antes de pedirle un paso se comprueba que su cuenta y su pantalla existen, y
   se le da cuenta, dirección y botón exactos.
5. 18/12: «Publica de una vez. Tiene que estar en produccion. No me das botones
   y yo no se en qué estado está. No eres claro.» y «Como te vas a quedar en stg
   sin pasar a producción? Eso no sirve de nada nunca.» El botón de publicar se
   pide en el mismo turno en que el cambio está verde en staging, y el estado
   por entorno va en la primera línea.
6. 19/12, por botón: fusionar el PR 1375, corregir los 6 productos de Walisuma
   y publicar `v0.39.1`.

## 4. PR abiertos y trabajo sin versionar

- PR abiertos de este frente: **ninguno** (este relevo abre el suyo).
- `git status` limpio en los dos worktrees usados
  (`.claude/worktrees/fervent-bartik-0f4c07` y
  `.claude/worktrees/functions-por-tandas`).
- Fuera del repositorio, a propósito:
  - Contraseñas de los usuarios de prueba de staging: en
    `~/.local/state/novuchat/staging/` (archivo del 18/12, permisos 600). Nunca
    se muestran en el chat.
  - Respaldos de datos de producción: `~/.local/state/novuchat/respaldos/`.
  - Carpeta `CLIENTES/STAGING_PRUEBA/` en la copia principal (ignorada por git):
    la usó el alta de los dos comercios de prueba de staging.
- En el scratchpad solo hay guiones descartables de lectura; nada que conservar.

## 5. Mensajes de otras sesiones

- Derivaron el pedido del área, por dos vías: la sesión de migración de Walisuma
  y la del chat de NovuChat. Se les debe **un** mensaje con el resultado cuando
  `v0.39.1` esté en producción.
- FinOps Sesión Principal pidió este relevo: se le responde con la ruta.
- En el puente con Antigravity hay una solicitud sobre un webhook firmado hacia
  el CRM. **No es de la consola**; no se tomó.

## 6. Monitoreos y tareas programadas

- Ninguna tarea programada, ningún bucle ni monitor propio de esta sesión.
- Auto-fix del PR: no se pudo encender en este repositorio (la app lo rechaza
  porque la cuenta no figura como autora del PR).
- En staging quedan dos comercios de prueba, cuatro usuarios `@ejemplo.com` y
  tres productos de prueba en `demo-venta`. No cuestan. Se borran con botón de
  Andres.
- La pestaña del navegador integrado quedó con la sesión del administrador de
  prueba de staging.

## 7. Reclamos de Andres de este frente

- Los dos del 18/12 (ingreso a staging; publicar con botón y estado claro)
  están **cerrados con evidencia** en la bitácora de reclamos.
- En el índice de reclamos abiertos no hay ninguno de la consola al 20/12; los
  abiertos de NovuChat son de Casa Bermejo y Walisuma y tienen otra sesión
  dueña.

## Cómo trabajar

- Worktree y rama propios desde `origin/main`; un PR por bloque; nunca cambiar
  de rama en la carpeta principal ni `git add -A`.
- Andres autoriza; la sesión opera. Fusionar, publicar, escribir en un comercio
  o en el Tablero piden su botón, cada vez y por versión.
- Antes del botón de fusión: revisión de un agente que no escribió el cambio, y
  `seguridad` si toca reglas, acceso o dependencias.
- El PR lo abre una cuenta y lo aprueba la otra (`GH_CONFIG_DIR` del proyecto);
  nunca `gh auth switch`.
- La etiqueta la crea la sesión con `scripts/etiquetar-version.sh` desde la
  copia principal; tarda más de dos minutos, se corre en segundo plano.
- Cero mensajes por conversación agregados o quitados en los cambios de consola.
