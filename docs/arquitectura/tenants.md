# Tenants: datos de un cliente, nunca código (y su flujo: piezas comunes, más el código propio declarado)

> Zona de la arquitectura por capas (`Analisis/41-arquitectura-por-capas.md`
> §1). Sin secretos ni identificadores.

## Definición

**Datos de un cliente:** configuración, catálogo, variables del prompt,
instrucciones extra verificadas, módulos encendidos. **Nunca código.** Los
cambia el comercio desde su consola y NovuChat desde Plataforma.

Ejemplos: `config/*`, `catalogo`, `funcionarios`,
`Flujos/prompts/tenants/<t>.vars`, `CLIENTES/<T>/`. **[Enmienda C1: no hay `.vars`; los datos entran por la Consola.]**

**Dependencias:** los tenants no dependen de código. Nada depende de un tenant.

**Decisión del 25/09 (`Analisis/41` §6.1.5), reconciliada el 09/10/2026:** los
**datos** de un tenant nunca son código, y nada del código común lleva un texto
o un nombre de cliente. Lo que cambia es el flujo: ya no se obliga a que toda
necesidad de un cliente nazca como módulo con bandera desde la primera vez.
**Cada cliente tiene su armado**, en `Flujos/clientes/<tenant>/` (desde el
29/11/2026 «flujo propio» ya no es la regla por defecto; ver abajo), y es
una zona aparte de la de los datos (fila «Flujo de cliente» de `CLAUDE.md`).

**Corrección del 29/11/2026 (Andres): «Cada cliente tiene su flujo propio» NO
rige por defecto.** Rige «reutilizar al máximo; código propio solo si el
cliente lo requiere» (la decisión de la noche, que corrige la de la tarde). El asistente de un cliente
parte de los módulos y piezas comunes (`Flujos/src/`, sobre todo del core) más
los datos de su tenant; el alta busca la meta de 48 horas desde que llegan los
datos, con el Estándar como lista de aceptación. Lo que de verdad requiere solo
ese cliente puede ser código propio: se declara con su motivo en su
`PROPIO.md` y en `docs/arquitectura/codigo-propio.json`, que hace cumplir
`admin/pruebas/core/codigo-propio.test.ts`; subir el tope lo justifica la
revisión del PR, sin botón de Andres. NO usar la nueva arquitectura (hacer el asistente desde cero) es otra cosa y una excepción: solo con el botón de Andres que dice literalmente «NO VOY A USAR LA NUEVA ARQUITECTURA». Su entrada lleva
`"declaracion": "NO USA LA NUEVA ARQUITECTURA"` y `autorizadoPor`. El texto vigente es el de
`CLAUDE.md`; lo que sigue describe cómo se compone el armado y qué núcleo
incluye siempre.

## El flujo de un cliente (Andres, 09/10/2026)

- **Composición propia + núcleo común obligatorio.** El flujo se compone de las
  piezas propias del cliente, declaradas en `Flujos/clientes/<tenant>/` (cada
  una con su `PROPIO.md`, que declara también los mensajes por conversación que
  agrega o quita), más el **núcleo común obligatorio**: sesión por
  `messages[0].from`, filtro de eventos, conteo, candado por hecho, rótulos de
  cobro, `NIEGA_IA`, aviso con botón, uso extendido, comercio no operativo, entrada verificada del receptor (verificador interno, `wabaIdEsperado` fijo, sin «Continue on Fail», repetidos descartados entre ejecuciones), normalización de entrada y filtro de promesas sin respaldo.
- **El núcleo se INCLUYE desde core y módulos y nunca se copia.** Existe una prueba
  de CI parcial, `admin/pruebas/core/nucleo-comun.test.ts` (registrada en
  `admin/vitest.config.ts`): falla si algún `.js` de `Flujos/clientes/<tenant>/`
  tiene el mismo nombre de archivo que uno de `Flujos/src/core/` y su contenido
  difiere byte a byte. **No cubre** copias de módulos ni de sub-módulos, copias
  renombradas, archivos que no sean `.js` ni las salidas generadas; tampoco
  prueba que cada cliente incluya los nodos del núcleo. Además fija la lista
  cerrada de las 3 variantes de cada uno de los 5 nodos comunes
  (`Flujos/src/core/VARIANTES.md`) y que algún manifiesto use cada una. Es una
  garantía parcial: el resto lo verifica quien arma el flujo y lo mira el
  revisor.
- **Lo general sube; lo específico es dato (Andres, 22/10/2026).** Sustituye a «la segunda vez que otro cliente pide una pieza propia, pasa a módulo». La regla, la clasificación y el mecanismo de sub-módulo están en `submodulos.md`.
- **Seguridad y protección valen para todos sin excepción.**
- **Barridos comunes:** un barrido por tipo de flujo que recorre los tenants (no
  uno por cliente) es la excepción declarada a «flujo propio», no a seguridad ni protección (cada iteración usa solo el número, la credencial y los datos de su tenant, sin estado compartido entre iteraciones); son más de la
  mitad de las ejecuciones de n8n.
- **Rubén Roca** es un solo tenant con 4 flujos (dos tipos: citas y ventas),
  no cuatro tenants ni un tenant colgado de otro. Antes de portar su entrada se
  consulta a WhatsApp-Modular si el receptor puede enrutar por número (hoy
  enruta por WABA).
- **El JSON publicado** de un flujo de cliente (`Flujos/<tenant>.json`) sigue
  siendo salida de construcción: se ensambla de las piezas propias más el
  núcleo, con cabecera «generado, no editar» y gancho de pre-commit que exige
  `verificar`. Hoy Bellido es fuente (19 nodos propios); deja de serlo en F5,
  cuando pasan al módulo Menú interactivo (texto de la decisión del 25/09, que
  este documento no toca). `Flujos/clientes/` aún no existe: la mudanza
  (incluida la de `Flujos/experimental/`) es de un PR posterior. **[Enmienda C1 (20/11/2026): `Flujos/clientes/` ya existe y la mudanza está en curso: `migracion.md`.]**
- **Dueño:** `flujos-n8n` (indicado por la sesión Principal el 09/10), con
  `admin/pruebas/tenants/<t>/` y `admin/scripts/datos/<t>/` (`agentes.md`). Su
  ficha en `.claude/agents/` aún no declara esta zona: es un cambio aparte, con
  revisión humana de Andres.

## Inventario (`Analisis/41` §5)

| Pieza | Zona | Cambio |
|---|---|---|
| `config/negocio` | Tenant, documento de Central | Sale `calendarioId` hacia `config/agenda` (migración por script, seis tenants) |
| `config/agendamiento`, `config/venta` | Tenant, documentos de módulo | `config/agenda`, `config/pedidos`, `config/cobros` con lista blanca por manifiesto |
| `config/marca`, `config/onboarding`, `config/campanas` | Tenant, documentos de módulo | `marca` pasa a Catálogo web; los otros quedan |
| `Flujos/prompts/reservas/demo-a.md` (hasta el 11/11/2026 también `platinum.md`, retirado con la baja de ese cliente: 201 y 202 líneas, 23 distintas) | Core + Agenda + Tenant | El tenant solo aporta variables (nombres, ejemplos del rubro, duración) en `prompts/tenants/<t>.vars` |
| `Flujos/<tenant>.json` | Salida de construcción | Generado del registro, los módulos encendidos, las piezas propias de `Flujos/clientes/<tenant>/` y el núcleo común incluido |
| `cargar-negocio`, `cargar-captacion`, `cargar-fotos-catalogo`, `citas-a-calendario`, `catalogo-demo` | Scripts que cargan datos | `admin/scripts/datos/` bajo `tenants/` |
| `pruebas/tenants/<t>/` | Pruebas de instancia | «Este tenant tiene estos módulos con esta configuración»; `bellido-flujo` se reparte entre módulos (F5) |

## Los tres ejes de la cuenta son datos del tenant

Plan, modalidad y titularidad (`Analisis/41` §4) se asignan solo desde
Plataforma y se leen desde Central y el conector de canal. El modelo de IA
(`tenants/{t}.modelo`) es una decisión de NovuChat por tenant.

## La carpeta `CLIENTES/<T>/`

Está ignorada por git y vive en la copia base, no en un worktree. Su estructura
obligatoria (cumplimiento, ficha, pedidos y solicitudes, estado, aceptación,
pase, anexo particular, guía de Meta) está en `docs/clientes/CICLO-DE-VIDA.md`
(`Analisis/41` §12.8).

## Versiones por tenant

`docs/versiones-por-cliente.md` declara, por flujo publicado, la excepción y su
porqué; `scripts/estado-de-versiones.sh` falla si hay un atraso sin declarar.
Con F5 pasa a informar versión de módulo por tenant.
