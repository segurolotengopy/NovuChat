# Funciones comunes compartidas

Decidido con Andres el 18/12/2026. Hermana de `codigo-propio.json` (cuánto código propio tiene un cliente): esta
barrera mide cuánto de ese código es una **copia** de algo que ya es común.

## El criterio, con sus palabras

> «Nueva arquitectura» NO significa 100 % de código común: cada cliente puede tener código propio, pero las funciones
> comunes deben ser compartidas. (Andres, 18/12/2026)

En la medición de ese día se precisó así: la nueva arquitectura no exige 100 % de código común; exige que **toda función
que ya existe como pieza común en `Flujos/src/`, o que usan dos o más clientes, se comparta**. Un cliente con código
propio que reutiliza lo común sigue dentro de la arquitectura; un cliente que copia lo común no cumple, aunque tenga
pocas líneas.

## Qué mide la prueba

`admin/pruebas/core/funciones-comunes.test.ts` (pura: lee el disco; sin emulador ni red; en la lista `puras` de
`admin/vitest.config.ts`). Motor: `admin/pruebas/lib/funciones-comunes.ts`.

1. Tokeniza con `acorn` (ya era dependencia de `admin/`; no se agregó ninguna) cada `.js`/`.mjs` de
   `Flujos/clientes/<t>/src/` y de `Flujos/src/`. No lee pruebas (`*.test.*`).
2. Una ventana de **12 tokens exactos**, o de **30 tokens iguales salvo los nombres de identificadores** (cadenas,
   números y expresiones regulares deben coincidir), que aparece en `Flujos/src/` o en el `src/` de otro cliente, queda
   «clonada». Una ventana con menos de 4 tokens de contenido (solo puntuación) no cuenta.
3. Una línea con código cuenta como clonada si el 60 % de sus tokens cae en una ventana clonada.
4. Las funciones de 40 tokens o más se comparan enteras (igual salvo nombres); si una coincide, el mensaje del fallo
   dice qué pieza común debe incluirse.
5. **Trinquete:** las líneas clonadas de cada cliente no pueden superar su `duplicadoMax` de
   `docs/arquitectura/funciones-comunes.json`. El tope solo baja: la prueba lo compara con `TOPES_CONGELADOS` (la
   misma cifra, en el código de la prueba), falla si el JSON sube sobre ella y falla si un cliente con código no tiene
   entrada. Un cliente nuevo nace con 0. Bajar un tope es editar los dos sitios en el mismo PR; la prueba avisa cuándo.
6. **Contrapruebas** con directorios temporales: un clon plantado con otro prefijo falla y nombra la pieza común; el mismo
   clon entre dos clientes falla; código distinto pasa; un clon dentro de su tope pasa; subir un tope falla, también el
   de un cliente no congelado.

## Límite declarado

- **No ve «misma función, otra implementación».** Según el informe del 18/12, es entre el 8 % y el 37 % del duplicado
  de cada cliente (36 de 468 líneas en el chat, 132 de 639 en Casa Bermejo, 138 de 585 en Bellido, 617 de 1.662 en
  Q'Taco). Eso sigue dependiendo de la revisión del PR y de la declaración en `PROPIO.md`.
- No cubre `construir.mjs` (segunda medida del informe, aún sin tope), ni `Flujos/experimental/` (la copia de
  `captacion.js` en `chat.js` no se cuenta), ni las funciones de menos de 40 tokens como unidad (sí entran por ventana).
- Falsos positivos posibles en código de forma fija (constructores de objetos, validadores). Una función chica con
  contenido mínimo puede igualar a otra de otro propósito; por eso el piso de tokens de contenido y la exigencia de
  literales iguales. La lista de excepciones declaradas con su porqué **no existe todavía**: si hace falta, se agrega
  en un PR que lo justifique.
- Un clon no siempre se puede incluir tal cual: el Code de n8n concatena librerías y dos piezas con el mismo nombre
  chocan. El fallo dice qué compartir; no garantiza que el cambio sea de una línea.
- Si alguien agrega a `Flujos/src/` una pieza copiada de un cliente **antes** de quitarla del cliente, el cliente sube
  su cifra por un PR. El orden correcto es en el mismo PR: la pieza común nueva y el cliente que la incluye.
- Las cifras de la prueba **no coinciden** con las del informe: el informe usó tres niveles (12, 14 y 30 tokens) y
  ajustó a mano; la prueba usa dos (12 y 30). Por eso los topes son levemente menores (ver abajo). Lo que sí
  coincide es el orden de magnitud y los pares más grandes.

## Topes fijados el 18/12/2026 (verificado)

Medidos con la prueba sobre `origin/main` (`a7206357a`), cifras en líneas con código:

| Cliente | `duplicadoMax` (prueba) | B verificado del informe (referencia) |
|---|---|---|
| Casa Bermejo | 470 | 507 |
| Chat de NovuChat (`novuchat`) | 391 | 432 |
| Q'Taco (`venta-minima`) | 972 | 1.045 |
| Bellido (`agenda-minima`) | 425 | 447 |
| `qtaco-redireccion` | 3 | 3 |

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
  sesión. Se hace **cuando fusione la migración de Casa Bermejo E5/E6**, sobre el `origin/main` de ese momento; en ese
  PR también se bajan los topes de Casa Bermejo que E5/E6 hayan reducido.
- Al hacerlo, `docs/arquitectura/indice.md` y `CLAUDE.md` («La regla de zonas») se alinean con esta página.
