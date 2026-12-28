# Funciones comunes compartidas

Decidido con Andres el 18/12/2026. Hermana de `codigo-propio.json` (cuánto código propio tiene un cliente): esta
barrera mide cuánto de ese código es una **copia** de algo que ya es común.

## El criterio, con sus palabras

> «Nueva arquitectura» NO significa 100 % de código común: cada cliente puede tener código propio, pero las funciones
> comunes deben ser compartidas. (Andres, 18/12/2026)

En la medición de ese día se precisó así: la nueva arquitectura no exige 100 % de código común; exige que **toda función
que ya existe como pieza común en `Flujos/src/`, o que usan dos o más clientes, se comparta**. Un cliente con código
propio que reutiliza lo común sigue dentro de la arquitectura; un cliente que copia lo común no cumple, aunque
tenga pocas líneas.

**En qué se diferencia de `codigo-propio.json`.** Aquella cuenta todas las líneas del `src/` del cliente (también vacías y
comentarios) y no distingue una copia de una pieza propia. Esta cuenta solo las repetidas: un cliente puede estar dentro
de su tope de código propio y copiar una pieza común, y eso solo lo ve esta.

**Alta de un cliente nuevo por datos:** sin código en `Flujos/clientes/<t>/src/` no se mide ni necesita entrada.

## Qué mide la prueba

`admin/pruebas/core/funciones-comunes.test.ts` (lee el disco y el git local; sin emulador ni red; en la lista `puras` de
`admin/vitest.config.ts`). Motor: `admin/pruebas/lib/funciones-comunes.ts`.

1. Tokeniza con `acorn` (ya era dependencia de `admin/`; no se agregó ninguna) cada `.js`/`.mjs` de
   `Flujos/clientes/<t>/src/` y de `Flujos/src/`. No lee pruebas (`*.test.*`).
2. Una ventana de **12 tokens exactos**, o de **30 tokens iguales salvo los nombres de identificadores** (cadenas,
   números y expresiones regulares deben coincidir), que aparece en `Flujos/src/` o en el `src/` de otro cliente, queda
   «clonada». Una ventana con menos de 4 tokens de contenido (solo puntuación) no cuenta.
3. Una línea con código es clonada si el 60 % de sus tokens cae en una ventana clonada. **Solo suman los bloques de 3 o más
   líneas clonadas seguidas** (sin contar vacías ni comentarios), o los que caen en una función clon (punto 4). Una o dos
   líneas sueltas iguales son una coincidencia. Por qué 3: ver «Por qué bloques de 3 líneas».
4. Las funciones de 40 tokens o más se comparan enteras (igual salvo nombres); si una coincide, el mensaje del fallo
   dice qué pieza común debe incluirse. El mensaje da también archivo y líneas de cada bloque que cuenta; son todos los del
   cliente, también los anteriores al PR.
5. **Frena solo si copia** (Andres, por botón, 28/12/2026). Falla cuando se cumplen las dos cosas: las líneas clonadas de un
   cliente superan su `duplicadoMax` de `docs/arquitectura/funciones-comunes.json`, y el cambio agregó 3 o más en el `src/`
   de ese cliente. Si la cifra pasa el tope porque creció lo común, **solo avisa**.
6. **El tope solo baja.** La prueba lo compara con el de la base: subirlo falla, así que no sirve para tapar una copia. Un
   cliente sin entrada tiene tope 0. Bajarlo es editar el JSON; la prueba avisa cuándo.
7. **Contrapruebas** con repositorios temporales, una por regla (ver la suite).
8. **Tiempo:** 3 a 6 segundos en la laptop; unos 4 más por cada cliente que esté sobre su tope, porque se mide otra vez.

### Cómo sabe quién creció

Mide dos veces contra el **mismo** resto del repositorio: con el `src/` del cliente de ahora y con el de la base. La
diferencia es lo que agregó el cambio; lo común no entra en la cuenta porque está igual en las dos.

- **La base:** en el CI, `HEAD^1`, el primer padre de la fusión del PR; por eso el checkout de `calidad` lleva
  `fetch-depth: 2`. En una máquina, el punto en que la rama salió de `origin/main` (cuenta también lo que no se guardó).
- **Sin base** no se da nada por bueno: en el CI falla siempre; en una máquina, solo si un cliente pasa su tope.
- **Por qué no una huella del `src/` en el JSON.** Con la cifra ya sobre el tope por culpa de lo común, el siguiente PR que
  tocara a ese cliente fallaría sin copiar nada: la huella dice que algo cambió, no si fue una copia. Además obliga a
  editar el JSON en cada cambio de un cliente, y dos PR abiertos a la vez sobre el mismo cliente chocan en esa línea: les
  habría pasado a 5 de los 31 PR que tocaron el `src/` de un cliente.

## Límite declarado

- **No ve «misma función, otra implementación».** Según el informe del 18/12, es entre el 8 % y el 37 % del duplicado
  de cada cliente (36 de 468 líneas en el chat, 132 de 639 en Casa Bermejo, 138 de 585 en Bellido, 617 de 1.662 en
  Q'Taco). Eso sigue dependiendo de la revisión del PR y de la declaración en `PROPIO.md`.
- No cubre `construir.mjs` (segunda medida del informe, aún sin tope), ni `Flujos/experimental/` (la copia de
  `captacion.js` en `chat.js` no se cuenta), ni las funciones de menos de 40 tokens como unidad (sí entran por bloque).
- **Una función de una sola línea y menos de 40 tokens copiada suelta no se ve** (57 de las 70 que hay en `Flujos/src/`), ni
  una copia recortada a 1 o 2 líneas. Es el precio de no frenar PR por coincidencias.
- Falsos positivos posibles en código de forma fija (constructores de objetos, validadores). Una función chica con
  contenido mínimo puede igualar a otra de otro propósito; por eso el piso de tokens de contenido y la exigencia de
  literales iguales. La lista de excepciones declaradas con su porqué **no existe todavía**: si hace falta, se agrega
  en un PR que lo justifique.
- Un clon no siempre se puede incluir tal cual: el Code de n8n concatena librerías y dos piezas con el mismo nombre
  chocan. El fallo dice qué compartir; no garantiza que el cambio sea de una línea.
- Las cifras de la prueba **no coinciden** con las del informe: el informe usó tres niveles (12, 14 y 30 tokens) y
  ajustó a mano; la prueba usa dos (12 y 30) y no cuenta las líneas sueltas. Por eso los topes son menores (ver abajo). Lo que sí
  coincide es el orden de magnitud y los pares más grandes.

## Por qué bloques de 3 líneas

Medido el 28/12/2026. «PR frenados sin tocar al cliente»: los 51 PR fusionados entre el 18 y el 28/12 que cambiaron
`Flujos/src/` o `Flujos/clientes/`, contando los que habrían subido la cifra de un cliente cuyo `src/` no tocaron.
«Funciones cortas»: las de `Flujos/src/` copiadas tal cual a un cliente, cuántas se siguen viendo.

| Líneas seguidas mínimas | Bellido | Bermejo | Chat | Q'Taco | PR frenados sin tocar al cliente | Funciones de 2-3 líneas | De 4-5 líneas |
|---|---|---|---|---|---|---|---|
| 1 (antes) | 350 | 454 | 408 | 994 | 18 de 51 | 116 de 119 | 201 de 201 |
| 2 | 302 | 396 | 351 | 880 | 13 de 51 | 116 de 119 | 201 de 201 |
| **3** | **256** | **318** | **311** | **790** | **9 de 51** | **108 de 119** | **200 de 201** |
| 5 | 183 | 236 | 234 | 630 | 5 de 51 | 38 de 119 | 185 de 201 |

Con 3 se frena la mitad que antes y casi no se pierde ninguna copia real; con 5 se escapan dos de cada tres funciones de 2 o
3 líneas. Las de 6 líneas o más se ven todas con cualquiera de los cuatro.

## Repetición sobre 51 PR reales

Los mismos 51 PR del 18 al 28/12, con el tope de cada cliente puesto en su cifra más baja hasta ese momento (el caso más
exigente): **ninguno frenado sin copia propia, y 1 frenado con ella**. Es el PR 1391, que pegó a mano en dos archivos de
Q'Taco el plegado de letras de `core/texto/plegado.js` (+4 líneas).

De los 51, 31 tocan el `src/` de algún cliente. En tres de ellos (Bermejo, el chat y Bellido) la cifra propia subió 1
línea: por eso se cuenta como copia desde 3, el mismo mínimo de los bloques. Queda un hueco conocido: con la cifra ya
en el tope, agregar 1 o 2 líneas copiadas por PR no frena; la prueba lo avisa.

Un cliente que cambia de nombre de carpeta cuenta como nuevo y falla si tiene copias: se resuelve compartiéndolas.

## Topes al 28/12/2026 (verificado)

Medidos con la prueba sobre `origin/main` (`aba51de0e`), en líneas con código. Las dos fechas usan el criterio de 3 líneas:

| Cliente | 18/12 | 28/12 (`duplicadoMax`) | Causa |
|---|---|---|---|
| Bellido (`agenda-minima`) | 340 | 255 | Utilidades de nodo y atención del teléfono pasaron a core |
| Casa Bermejo | 350 | 318 | Baja neta de 32 |
| Chat de NovuChat (`novuchat`) | 302 | 311 | +8 por piezas nuevas en `Flujos/src/`; +1 por sus propios cambios |
| `qtaco-redireccion` | 0 | 0 | Sus 3 líneas repetidas son coincidencias sueltas |
| Q'Taco (`venta-minima`) | 775 | 790 | +11 por piezas nuevas en `Flujos/src/`; +4 por sus propios cambios |

La causa se midió cruzando el código del cliente de una fecha con el resto del repositorio de la otra.

**Qué se puede reutilizar hoy sin cambiar un byte del JSON armado: nada.** El armador pega archivos enteros separados por
una línea en blanco, y ninguna pieza de `Flujos/src/` está entera, byte a byte, dentro del código del chat, de Q'Taco ni de
`qtaco-redireccion` (difieren los prefijos, los comentarios o los separadores). Lo más cercano son 13 bloques de `cobro.js`
de Q'Taco (117 líneas) iguales a los de `modulos/venta-digital/cobro.js`: se compartirían partiendo ese archivo del
módulo en una pieza propia.

## Propio, duplicado y dudoso por cliente

Fuente: `NOVUCHAT_codigo-comun-duplicado-por-cliente_2026-12-18.md` (informe de solo lectura del 18/12/2026, medido sobre
`2ba1f76ae`; detalle función por función en su `.tsv`). Unidad: líneas con código (sin comentarios ni vacías).

- **A, propio legítimo:** reglas, textos o lógica que solo ese cliente necesita.
- **B, común duplicado:** hace lo mismo que una pieza de `Flujos/src/` o que una función que otro cliente tiene por su
  cuenta.
- **C, dudoso:** generalizable pero hoy de un solo cliente, o pieza común parecida con otro contrato.

| Cliente | Con código | A propio | B duplicado | C dudoso | B verificado (clon textual) |
|---|---|---|---|---|---|
| Casa Bermejo | 1.510 | 175 (12 %) | 639 (42 %) | 696 (46 %) | 507 |
| Chat de NovuChat | 2.529 | 1.607 (64 %) | 468 (19 %) | 454 (18 %) | 432 |
| Q'Taco | 6.059 | 2.922 (48 %) | 1.662 (27 %) | 1.475 (24 %) | 1.045 |
| Bellido | 2.250 | 415 (18 %) | 585 (26 %) | 1.250 (56 %) | 447 |
| `qtaco-redireccion` | 54 | 0 | 9 (17 %) | 45 (83 %) | 3 |

**Verificado frente a estimado.** La columna «B verificado» salió de un analizador de ventanas de tokens (el mismo
método que esta prueba, con un nivel más) y es el piso. Las columnas A, B y C se repartieron leyendo las funciones lado a
lado; el reparto dentro de cuerpos grandes de nodo y de funciones de menos de 6 líneas es **estimado, con ±15 %**. Lo
que la prueba hace cumplir es solo el piso verificado; A, B y C completos no son medibles por máquina.

Referencia de «terminado»: Walisuma tiene 0 líneas en `src/`. Lo que le falta a cada cliente para cumplir el criterio
(y las horas estimadas, 30 a 85 h por cliente grande) está en la sección correspondiente del informe.

## PENDIENTE para un PR posterior

Cambiar, en `docs/arquitectura/codigo-propio.json` y en su barrera `admin/pruebas/core/codigo-propio.test.ts`, la marca
**«NO USA LA NUEVA ARQUITECTURA»** de los clientes que sí parten de las piezas comunes por
**«usa la arquitectura, con código común duplicado pendiente»**, con su `duplicadoMax` de este archivo como medida. La
frase original queda solo para quien de verdad no parte de las piezas comunes.

- Aprobado por Andres con botón el 18/12/2026.
- **No se hace en el PR que introduce esta prueba**, porque esos dos archivos, `CLAUDE.md` y `migracion.md` los usa otra
  sesión. La condición era que fusionara la migración de Casa Bermejo E5/E6, y ya está en `main` (visto el 28/12/2026):
  queda por hacer en su propio PR. Los topes que E5/E6 redujo ya están bajados aquí.
- Al hacerlo, `docs/arquitectura/indice.md` y `CLAUDE.md` («La regla de zonas») se alinean con esta página.
