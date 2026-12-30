# Excepciones con fecha de las pruebas

Varias pruebas comunes guardan una lista cerrada de excepciones, cada una con motivo, tope y `vence`. El día que una vence, el CI de
`main` queda en rojo **sin que ningún cambio lo provoque** y bloquea toda fusión y publicación. Pasó el 27/12/2026.

## El aviso anticipado

- `scripts/monitor/aviso-excepciones.mjs` carga los registros de verdad (`CARGADORES`), sin copiar fechas, y dice qué vence en 30, 14, 7 y
  3 días. A mano, sin red: `node scripts/monitor/aviso-excepciones.mjs informe` (con `--hoy=AAAA-MM-DD` simula otro día).
- `.github/workflows/aviso-excepciones.yml` lo corre a diario y mantiene **una** Issue, «Excepciones de las pruebas por vencer»: la abre,
  la actualiza, comenta solo cuando algo entra en un tramo nuevo y la cierra cuando no queda nada por vencer.
- Si el inventario no se puede leer, la corrida falla: no calla.
- `admin/pruebas/core/aviso-excepciones.test.ts` falla si aparece una excepción con fecha en un archivo que no está en esa lista, o en una
  constante sin exportar.
- Los registros no fallan a la misma hora: `entregas` y `migracion/excepciones.ts` ya fallan a las 20:00 (La Paz) del día **anterior** a
  `vence`; los demás, al terminar ese día. Cuente siempre con el más estricto.
- **Fuera de su alcance:** las excepciones de los escáneres de `.devsecops.yml`, que también tienen `vence`.

Una contraprueba con una fecha escrita lleva también su «hoy» fijo: con el reloj real, ella misma se pone en rojo al pasar esa fecha.

## Qué hacer cuando avisa

1. **Cerrarla:** el flujo cumple la regla y se borra la excepción; su tope baja en el mismo PR. Si el flujo se retira, se van todas las suyas.
2. **Renovarla** solo con una decisión escrita de Andres y la revisión del agente `seguridad`. Nunca se sube un tope ni se mueve una `ALTA`.

## La renovación única del 28/12/2026

`admin/pruebas/core/migracion/renovacion.ts`. De 86 excepciones que vencían el 31/01/2027, 2 se resolvieron (el punto 2.2 del estándar de
venta ahora mide a Q'Taco con sus propios productos) y 84 se renovaron **una sola vez**, en tandas por lo que las cierra y a no más de 90
días (tope 28/03/2027). `entregas.test.ts` tiene la suya aparte (PR 1487).

| Vence | Tanda | Cuántas | Qué la cierra |
|---|---|---|---|
| 16/02/2027 | Bellido A y onboarding | 8 | Retirar los dos JSON históricos |
| 23/02/2027 | Captación mínima | 10 | Retirarla |
| 02/03/2027 | Demo A | 3 | Su mudanza a la línea nueva |
| 05/03/2027 | Demo B y CEAMI | 8 | Baja e identidad comunes, tabla de derivación y adaptador del Demo B |
| 09/03/2027 | Q'Taco | 4 | Rama de medios completa y un punto 3.2 que lo mida |
| 11/03/2027 | Chat de NovuChat | 2 | Rama de medios y pieza común de captación |
| 12/03/2027 | Bellido B | 1 | Identidad común, con su mudanza |
| 16/03/2027 | Casa Bermejo y Walisuma | 8 | Alerta de envío incierto, contrato de medios y piezas del catálogo |
| 18/03/2027 | Avisos de venta digital | 20 | Renombre en la Etapa 5 de la migración |
| 23/03/2027 | Datos del comercio | 8 | Casa Bermejo usa la ficha común |
| 24/03/2027 | Utilidades de nodo | 12 | Unificarlas al regenerar venta digital |

Las fechas valen las del código; esta tabla es la foto del día de la renovación.
