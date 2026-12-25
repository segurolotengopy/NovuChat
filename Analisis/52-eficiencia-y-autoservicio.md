# Por qué cada pedido tarda tanto, y qué falta para el autoservicio

**25/12/2026. Solo análisis: no cambia código, reglas ni producción.** Pedido de Andres: que NovuChat sea eficiente y que un comercio pueda inscribirse solo y manejar su propia cuenta.

## Respuesta corta

Tardamos porque **juntamos muchos arreglos en una entrega, los rehacemos después de abrirla y dejamos esperando lo terminado**. Un arreglo chico salió en 1 a 3 horas; las dos entregas grandes de Casa Bermejo, en 44 y 31. Un dato cambiado directo en la base, en 5 a 9 minutos.

Hoy un comercio **no puede inscribirse solo**. La vía de datos sin PR es necesaria y **no alcanza**: de 50 entregas de flujos, 47 tocaron también código.

## 1. Lo que se midió

Trece pedidos del 18 al 25 de diciembre (anexo A) y 112 PR fusionados desde el 15. Siete entregas con casi todas sus horas suman 93 horas de reloj, noches incluidas:

| En qué se fue el tiempo | Horas | Parte |
|---|---|---|
| Antes de abrir el PR: analizar, escribir, probar (no se registran por separado) | 32,1 | 34 % |
| Terminado y esperando: fusión (6,5) y publicación (25,1) | 31,6 | 34 % |
| Rehacer con el PR ya abierto | 26,6 | 29 % |
| Última corrida de pruebas automáticas | 2,8 | 3 % |

Los PR 1431 y 1440, de Casa Bermejo, pesan el 81 % y corrieron en parte a la vez. **Sin registro:** la espera por permisos de la app, los agentes usados y la hora de cada revisión interna. No se estimaron.

**Solo un dato o un texto: 5 de 13 pedidos (38 %).** Cuatro pasaron igual por PR, al menos en parte. El quinto, el QR vencido de Walisuma, se cambió directo y quedó probado 9 minutos después del reclamo.

## 2. Las causas, por peso

1. **Lo terminado espera (34 %).** El 1431 se fusionó el 24/12 a las 08:28 y llegó al cliente 23 horas después, junto con el 1440. Este quedó listo a la 01:49 y se fusionó a las 07:47.
2. **La conversación se corrige con listas de frases (29 %, rehacer).** El módulo de venta tenía 553 patrones de palabras el 22/12. El 1440 necesitó tres rondas y una corrección final para saber cuándo «ya no quiero» anula un pedido; se destrabó al decidir que, ante la duda, **se pregunte con botones**. En el 1457, el arreglo rompía frases que ya se trataban bien. *Confirmada.*
3. **Todo pasa por un archivo gigante.** El flujo de Casa Bermejo pesa **8,9 MB**, no 1: nueve nodos repiten casi el mismo código. Desde el 20/12, 28 PR regeneraron flujos en 131 commits. Dos PR del mismo cliente chocan: hoy el 1453, el 1457 y el 1460 hacen fila. *Confirmada, y peor.*
4. **Los datos viajan dentro del flujo,** y por eso una frase pide PR y publicación. *Confirmada, pero explica pocos PR: solo 3 de 50 no tocaron código.*
5. **El mismo control para todo riesgo.** Un registro de 13 líneas corrió 25 minutos de pruebas; 18 de 71 PR fusionados desde el 20/12 eran solo documentos. *Confirmada en parte: cuesta vueltas más que horas.*
6. **Pruebas largas:** 25 minutos, y falla el 22 % de las corridas de PR. *No es causa principal; multiplica cada ronda.*
7. **Muchas sesiones y agentes.** *Sin cifra: no se registra.*

**Lo que es responsabilidad de Claude:**

- Juntó arreglos independientes en entregas de hasta 34 commits, contra la regla de un tema por PR.
- Pasó el tope de dos rondas en el 1440 antes de cambiar el método.
- Aprobó el 1410 mirando un turno suelto, y produjo una falla en vivo.
- Dejó «Agregar arriba» 4 horas sin publicar por no pedir el botón.
- **Dejó caer una decisión:** el 23/12 Andres ordenó quitar de CEAMI el taller vencido el 18/12. Sigue en los datos del repositorio y no consta otra publicación (no se leyó el asistente en vivo).

## 3. Autoservicio: qué falta

- **Ya puede solo:** catálogo, fotos, QR, usuarios, contactos y conversaciones.
- **Puede a medias:** cambiar cómo atiende. En reservas usa 17 de 24 campos; en venta digital, 4. La pantalla Pagar existe, pero el plan lo asigna NovuChat.
- **No puede:** registrarse, unir su número con su cuenta, tener su asistente (se arma y publica un flujo por cliente) ni salir en vivo.
- **Siempre pedirá una persona:** los pasos de Meta (chip libre, cuenta de Facebook, tarjeta), el pago y la espera de plantillas, de 12 a 28 horas.

La **vía sin PR** (1447) está fusionada, apagada y sin publicar; su parte B está abierta (1459). Hay dos límites por resolver ahí: no admite montos, y las frases de Casa Bermejo ocupan 19.993 de 20.000 caracteres, así que **la próxima frase sería rechazada**.

## 4. Propuesta

| Carril | Qué entra | Cómo sale | Meta |
|---|---|---|---|
| **Dato** | Texto, frase, horario, dirección, taller; precio y stock desde el catálogo | Sin PR ni botón: revisión automática, prueba en borrador, aviso y «volver atrás» | **15 minutos** |
| **Conducta** | Cómo responde un comercio; una pantalla | Un tema por PR, una revisión, **un botón** para fusionar y publicar | **3 horas** |
| **Riesgo** | Dinero, QR y alias, accesos, privacidad, prohibiciones duras, código común | Proceso completo, con tope real de dos rondas | **1 día** |

**Dejar de hacer:** retener lo terminado; agregar frases a los filtros; abrir PR solo para registrar; guardar en el repositorio el flujo generado; pedir dos botones por entrega; repetir las pruebas completas al etiquetar la misma versión.

**Construir, en este orden:**

1. **Encender la vía de datos:** CEAMI de piloto y enseguida Walisuma.
2. **«Mi asistente» en la consola,** la primera que un comercio notaría: cambia textos, horarios y avisos, prueba en su teléfono, publica o vuelve atrás. El guion sigue siendo de NovuChat.
3. **Asistentes estándar por tipo:** la cuenta nueva recibe una copia idéntica que lee sus datos.
4. **Registro, plan, pago y número,** unidos por el sistema.
5. **Salida en vivo** con una prueba automática de conversación completa.

El costo y el riesgo de cada punto están en el anexo D. No hay que contratar nada, y las prohibiciones duras siguen en código.

**Primera decisión: ¿los cambios del carril Dato pueden salir sin un botón de Andres por cada uno, una vez encendida la vía?** **Decidido por Andres el 25/12/2026, por botón: sí, sin botón,** con revisión automática, prueba en borrador, aviso y vuelta atrás. Rige cuando la vía esté encendida. Dinero, QR, alias, accesos y prohibiciones siguen con su botón.

---

## Anexo A. Los trece pedidos

Horas de La Paz, diciembre de 2026. «s/r»: sin registro. «Verde»: última corrida de pruebas aprobada. Los botones son el mínimo que consta por escrito. Los agentes no constan en ningún pedido.

| Pedido (tipo) | Pedido | Primer commit | PR | Verde | Fusión | Publicado | Prueba real |
|---|---|---|---|---|---|---|---|
| QR vencido, Walisuma (dato) | 20, 23:48 | no hubo | no hubo | no aplica | no aplica | 20, ~23:57 | 20, 23:57 |
| Quitar alias de Argentina (interruptor) | 23, 22:20 aprox. | no hubo | no hubo | no aplica | no aplica | 23, 22:25 | s/r |
| Los textos de ese alias, 1434 (texto) | 23, 22:20 aprox. | 24, 00:01 | 24, 00:04 | 24, 00:25 | 24, 00:47 | 24, 00:50 | 24, 00:54 (Bolivia; falta Argentina) |
| Horario y textos de Walisuma, 1377 (dato) | 19, 07:46 (hora del archivo) | 19, 09:26 | 19, 09:29 | s/r | 19, 09:50 | s/r | 19, 09:54 (hora de la captura) |
| Quitar taller vencido, CEAMI (dato) | 23, ~13:27 | s/r | s/r | s/r | s/r | pendiente | pendiente |
| Frase repetida del envío, 1414 (texto) | s/r | 22, 07:16 | 22, 07:16 | 22, 08:07 | 22, 08:07 | 22, 08:18 | 22, 08:30 |
| Botón «Ver catálogo», 1426 (botón) | 23, 11:29 | 23, 13:04 | 23, 13:12 | 23, 14:12 | 23, 14:14 | 23, 14:22 | 23, 14:23 |
| Auditoría, puntos 2 a 7, 1431 (conducta) | 23, 11:29 | 23, 12:21 | 23, 19:23 | 24, 08:27 | 24, 08:28 | 25, 07:48 | 25, 11:18 |
| Fallas de la prueba real, 1440 (conducta) | 24, 00:54 | 24, 07:37 | 24, 13:07 | 25, 01:49 | 25, 07:47 | 25, 07:48 | 25, 11:18 |
| Reclamo de Walisuma, 1409 (conducta) | 21, 21:35 | 21, 22:08 | 21, 22:09 | 21, 23:10 | 21, 23:10 | 21, 23:11 | 21, 23:47 |
| «Quiero 1 unidad», 1410, 1415 y 1417 (conducta) | s/r | 21, 22:06 | 21, 23:47 | 22, 13:25 | 22, 13:25 (el último) | el 1415: 22, 10:03; el 1417: s/r | s/r |
| «Agregar» arriba, 1373 (consola) | 17 o 18 (las fuentes difieren) | 18, 19:16 | 18, 19:19 | s/r | 18, 20:08 | 19, 00:30 | 19, 00:30 |
| Aviso de QR por vencer, 1396 (servidor) | 21, 00:00 aprox. | 21, 00:22 | 21, 07:59 | 21, 08:21 | 21, 08:29 | 21, 09:53 | 21, 10:07 |

El alias ocupa dos filas y es un solo pedido. Aparte, la vía sin PR (1447, servidor): pedida el 22 a las 15:00, primer commit el 25 a las 00:49, fusionada el 25 a las 12:04, sin publicar. No está en la suma de 93 horas porque no terminó.

| Pedido | PR | Rondas de revisión que constan | Commits que regeneran el flujo | Botones, mínimo |
|---|---|---|---|---|
| QR vencido | 0 | 0 | 0 | 1 |
| Alias | 1 | 1 | 1 | 3 |
| Horario de Walisuma | 1 | s/r | 1 | 1 |
| Taller de CEAMI | s/r | s/r | s/r | 1 |
| Frase del envío | 1 | s/r | 2 | 2 |
| «Ver catálogo» | 1 | 2 | 2 | 2 |
| Auditoría 2 a 7 | 1 | 2 | 6 | 3 |
| Fallas de la prueba real | 1 | 3 y una corrección final | 25 | 3 |
| Reclamo de Walisuma | 1 | 1 | 2 | 3 |
| «Quiero 1 unidad» | 3 | el 1417, 3 | 9 | 4 |
| «Agregar» arriba | 1 | 2 | 0 | 3 |
| Aviso de QR | 1 | 1 | 0 | 4 |
| Vía sin PR | 1 | 2 | 0 | 2 |

## Anexo B. Reparto del tiempo por entrega

Minutos entre hitos. La suma de la tabla de la sección 1 sale de aquí.

| PR | Pedido a primer commit | Commit a PR | PR a último commit | Última corrida | Verde a fusión | Fusión a publicado | Total, horas |
|---|---|---|---|---|---|---|---|
| 1434 | 101 | 3 | 0 | 21 | 22 | 3 | 2,5 |
| 1426 | 95 | 8 | 34 | 26 | 2 | 8 | 2,9 |
| 1431 | 52 | 422 | 756 | 28 | 1 | 1.400 | 44,3 |
| 1440 | 403 | 330 | 737 | 25 | 358 | 1 | 30,9 |
| 1409 | 33 | 1 | 39 | 22 | 0 | 1 | 1,6 |
| 1414 | s/r | 0 | 27 | 24 | 0 | 11 | 1,0 (sin el tramo inicial) |
| 1396 | 22 | 457 | 0 | 22 | 8 | 84 | 9,9 |

## Anexo C. Método y límites

- Fuentes: `git log`, GitHub en solo lectura (PR 1331 a 1460; corridas desde el 20/12), la bitácora de reclamos, `docs/versiones-por-cliente.md`, el RUNBOOK del alta y el código de `main` en `00cab6df3`. No se leyó producción, n8n ni Firestore.
- La hora de un commit puede moverse si se reescribió la rama: «primer commit» es la mejor marca disponible, no el inicio exacto del trabajo.
- La muestra se eligió por tipo y por tener horas; no es aleatoria y Casa Bermejo pesa mucho.
- «Tocó código» significa que cambió algún archivo de `src/` además del flujo generado. De las tres entregas que no lo tocaron, una es un monitor, no un comercio.
- La causa 1 es una medida de espera. Que el 1431 esperó al 1440 se deduce de que salieron en la misma publicación; no consta una decisión escrita.
- Los 553 patrones vienen del conteo del 22/12 y no se repitieron. La espera de la aprobación del entorno puede incluir otras causas de cola.
- El dato de los campos sale de `campos-del-asistente.ts`; cuenta los campos generales, no el catálogo por dentro.

## Anexo D. Costo y riesgo de cada propuesta

### Dejar de hacer

1. **Retener lo terminado.** Lo aprobado se publica en la hora; un arreglo nuevo no detiene al anterior. *Costo: ninguno. Riesgo: más publicaciones por cliente, y cambia la regla «una sola etiqueta por cliente».*
2. **Agregar frases a los filtros.** El código cuida solo las prohibiciones duras; ante la duda, el asistente pregunta con botones. *Riesgo: alguna respuesta menos pulida.*
3. **Abrir PR solo para registrar.** El registro lo escribe la publicación; el archivo de versiones deja de disparar todas las pruebas. *Costo: un PR chico. Riesgo: bajo.*
4. **Guardar en el repositorio el flujo generado.** Se guardan las piezas y se construye al publicar, con copia de respaldo. *Costo: medio, y exige cambiar pruebas y la regla «el JSON es la fuente». Riesgo: medio; se empieza por un comercio.*
5. **Dos botones por entrega.** Fusionar y publicar van juntos en el carril Conducta.
6. **Repetir las pruebas completas al etiquetar** un código que ya las pasó (28 minutos en v0.45.0). *Riesgo: bajo si es exactamente la misma versión; pide el visto bueno de seguridad.*

En `CLAUDE.md` convendría cambiar tres reglas: el botón por acción (según carril), «una etiqueta por cliente» y el JSON como fuente de verdad. Y medir cada semana el tiempo entre pedido y publicado.

### Construir

1. **Encender la vía de datos.** Publicar la parte A, fusionar la B, CEAMI de piloto (ya decidido) y enseguida Walisuma. Se prueba con el taller vencido. *Una lectura más de base por mensaje; cero mensajes. Se apaga por comercio.*
2. **«Mi asistente» en la consola: la primera que un comercio notaría.** El comercio cambia textos, horarios, envíos y avisos, prueba desde su teléfono y publica o vuelve atrás. El guion sigue siendo de NovuChat, como decidió Andres. *Costo: una pantalla y ampliar los campos admitidos. Riesgo: medio; lo contiene la revisión automática.*
3. **Asistentes estándar por tipo** (reservas, venta, consultas). La cuenta nueva recibe una copia idéntica que lee sus datos, sin código propio. *Costo: alto; es la llave del autoservicio.*
4. **Registro y conexión.** El comercio crea su cuenta, elige plan, paga, conecta su número y el sistema une todo. *Costo: alto. Toca pagos, secretos y al receptor de otro proyecto: carril Riesgo.*
5. **Salida en vivo sin nosotros.** Una prueba automática recorre una conversación completa y habilita al comercio.

La lectura extra de la etapa 1 consume cuota de la base: hay que medirla en el piloto.

### El alta, paso por paso

| Paso | ¿Solo el comercio? | Qué lo impide hoy |
|---|---|---|
| Registrarse y cargar sus datos | No | No hay pantalla de registro; el alta la hace NovuChat |
| Elegir plan y pagar | A medias | La pantalla Pagar existe; el plan lo asigna NovuChat |
| Conectar su número | **Sí, con sus manos** | Meta exige una persona: chip libre, cuenta de Facebook, tarjeta |
| Unir el número con su cuenta | No | Pasos manuales entre dos proyectos, con secretos y botones |
| Tener su asistente | No | Se arma y publica un flujo por cliente |
| Catálogo, fotos, QR, usuarios | Sí | Nada, salvo quien usa un catálogo externo |
| Cambiar cómo atiende | Poco | En venta digital, 4 de 24 campos; en reservas, 17 |
| Probar y salir en vivo | No | La aceptación la hace NovuChat a mano |
