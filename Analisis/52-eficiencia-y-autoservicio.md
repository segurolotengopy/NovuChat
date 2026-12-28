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
3. **Todo pasa por un archivo gigante.** El flujo de Casa Bermejo pesa **8,9 MB**, no 1: nueve nodos repiten casi el mismo código. Desde el 20/12, 28 PR regeneraron flujos en 131 commits. Dos PR del mismo cliente chocan: el 25/12 hicieron fila el 1453, el 1457 y el 1460; el último se cerró y el 1457 absorbió al 1453. *Confirmada, y peor.*
4. **Los datos viajan dentro del flujo,** y por eso una frase pide PR y publicación. *Confirmada, pero explica pocos PR: solo 3 de 50 no tocaron código.*
5. **El mismo control para todo riesgo.** Un registro de 13 líneas corrió 25 minutos de pruebas; 18 de 71 PR fusionados desde el 20/12 eran solo documentos. *Confirmada en parte: cuesta vueltas más que horas.*
6. **Pruebas largas:** 25 minutos, y falla el 22 % de las corridas de PR. *No es causa principal; multiplica cada ronda.*
7. **Muchas sesiones y agentes.** *Sin cifra: no se registra.*
8. **Agentes detenidos esperando un permiso.** El 25/12 a las 14:26 había cuatro a la vez. *Las horas no se registran; la causa sí se encontró (anexo E).*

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

**Regla que ordena todo (Andres, 26/12/2026): la consola es la única fuente de cómo atiende cada comercio.** Una instrucción de Andres sobre un comercio cambia un dato de la consola, y el asistente opera con ese dato. Qué falta para cumplirla está en el anexo G.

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

**Dos propuestas más:** menos avisos de permiso (anexo E, sin aplicar) y un control de las respuestas sin listas de frases (anexo F, **publicado** en Casa Bermejo el 27/12/2026 y en Walisuma el 28/12/2026).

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

## Anexo E. Los avisos de permiso que detienen a los agentes

**Cuánto tiempo se pierde: no se puede decir con cifra.** Ningún registro guarda cuándo aparece un aviso ni cuándo se responde. El único dato es el aviso de la Sesión Principal: cuatro agentes detenidos a la vez el 25/12 a las 14:26 y avisos durante la mañana. Mientras tanto el agente no avanza.

**Qué lo provoca:**

1. **La configuración del proyecto pide permiso para todo comando de GitHub, también para mirar.** La configuración personal de Andres ya permite varias lecturas, pero según la documentación oficial, leída el 25/12, «preguntar» gana a «permitir», también en modo automático. No detalla el caso de dos archivos distintos; se deduce de que todos se suman.
2. **Toda subida de rama pide permiso dos veces en las reglas:** en la configuración y en el gancho de acciones sensibles. Andres la autorizó en general el 25/09/2026.
3. **«Permitir siempre» casi no enseña nada.** De 464 permisos de comandos guardados, unos 390 valen para una sola frase exacta. De esos, unos 170 son de leer o filtrar texto y 85 de pruebas y scripts. Cambia una letra y vuelve a preguntar.

No se sabe cuál de las tres detuvo a cada uno de los cuatro agentes.

**Propuesta, para que Andres decida:**

| Grupo | Hoy | Propuesto |
|---|---|---|
| Mirar GitHub: `gh pr view/list/diff/checks`, `gh run view/list` | Pregunta | Permitir |
| Mirar el repositorio: `git fetch`, `ls-remote`, `merge-base`, `merge-tree`, `ls-tree`, `cat-file` | Según la sesión | Permitir |
| Pruebas locales: `vitest run`, `pnpm pruebas:*`, `construir.mjs --verificar`, solas o con `turno.sh` | Según la frase | Permitir esos nombres exactos |
| Subir una rama propia y abrir PR | Pregunta | Permitir; `main`, forzar y etiquetas siguen frenados |
| Fusionar, cerrar o revisar PR; comentar; lanzar o cancelar procesos; variables; `gh api` | Pregunta | **Sigue preguntando** |
| Publicar, borrar, secretos, `--aplicar`, Meta | Pregunta o prohíbe | **Sin cambio** |

- **No permitir** comodines amplios de `node`, `python3`, `bash` o `cat >`: dejarían correr o escribir cualquier cosa. La lista guardada ya tiene algunos (`python3 - *`, `node -e *`, `cat > *`); conviene retirarlos en la misma limpieza.
- **Medir:** un gancho que anote la hora del aviso y la del fin del comando. La documentación describe un evento para el permiso pedido y otro para el comando terminado, pero ninguno para la respuesta: la espera saldría aproximada.
- **Mientras tanto, sin tocar nada:** un comando por llamada y textos largos en archivos, no dentro del comando.

**Quién lo aplica:** Andres. Un agente no debe aflojar sus propios permisos, ni con su autorización.

*Costo: un cambio chico en la configuración del proyecto. Riesgo: medio, porque una prueba local ejecuta el código de la rama. Conviene revisión de seguridad. Se deshace restaurando la línea.*

## Anexo F. Controlar lo que dice el asistente sin listas de frases

**Estado al 28/12/2026: encendido y publicado en dos comercios (detalle en F.3).** Lo que sigue, hasta F.2, es el análisis y la construcción en su orden, con lo que se sabía en cada fecha.

**El problema.** El filtro de Casa Bermejo reconoce frases y recorta el texto. Por eso borra negativas correctas («el envío no es gratis») y deja oraciones a medias. El PR 1460 se cerró porque corregir una lista abría otro hueco.

**Lo que ya existe.** El modelo ya entrega campos aparte del texto (piezas, entrega y si quiere hablar con una persona), y el código ya compara los precios con el catálogo. **Falta** que declare lo que afirma. También falta el segundo intento: hoy el flujo solo repite la llamada si falla la conexión, no si la respuesta es inválida.

**El método, en cuatro pasos:**

1. **Declarar.** Junto al texto, el modelo entrega una lista corta de lo que afirma: tema (envío, precio, plazo, promoción, pago, existencia), si lo afirma o lo niega, el valor y qué dato del comercio lo respalda.
2. **Validar.** El código compara cada afirmación con los datos. «El envío no es gratis» coincide y sale entera. «El envío es gratis» sin un dato que lo diga se rechaza. Toda cifra del texto debe estar declarada.
3. **Volver a pedir, una vez,** diciendo qué afirmación no tiene respaldo.
4. **Si falla de nuevo,** sale una respuesta fija del comercio o el pase a recepción con su botón. **Nunca se recorta un texto:** sale entero, se vuelve a pedir o se reemplaza.

**El hueco del método:** que el modelo escriba «envío gratis» y no lo declare. No hay cifra que lo delate. Para eso, una segunda consulta corta al modelo, que no vio la conversación, recibe el texto y los datos y responde si hay algo sin respaldo. Reduce el riesgo; no lo lleva a cero.

Las prohibiciones duras (pago acreditado, negar ser una IA, promesas sin respaldo) **siguen en código**, sobre el texto final. Ahí las listas se quedan, pero solo para rechazar, no para recortar.

**Costo por conversación, estimado antes de la prueba real (lo medido está más abajo)** (Haiku 5.5: 0,10 USD por millón de tokens de entrada y 0,50 de salida; base actual 0,0028 USD por conversación de 14 mensajes; se calculó con 7 a 14 respuestas del modelo):

| Pieza | Supuesto | USD más por conversación |
|---|---|---|
| Declarar afirmaciones | 80 tokens más de salida por respuesta | 0,0003 a 0,0006 |
| Volver a pedir | 1 de cada 10 respuestas | 0,0003 |
| Segunda consulta en cada respuesta | 800 tokens de entrada y 40 de salida | 0,0007 a 0,0014 |
| **Total** | | **0,0013 a 0,0023** |

El modelo costaría entre 1,5 y 1,8 veces lo de hoy: por cada mil conversaciones, de 1,3 a 2,3 USD más. **Cero mensajes de WhatsApp agregados.** El guion de Casa Bermejo puede ser más largo que el de la base; se mide en la prueba.

**Riesgos:**

- **Demora.** El modelo tardó hasta 1,8 segundos por respuesta en una prueba del 23/12; cada consulta extra suma algo de ese orden.
- **Más pases a recepción** si se rechaza de más.
- **Más piezas en el flujo:** dos llamadas nuevas. Solo vale si reemplaza al filtro de recortes; si se suma encima, empeora la causa 3.
- **Pone en juego lo que ya funciona,** como el texto libre.

**Primera prueba, fuera de línea (25/12/2026, autorizada por Andres).** Comercio ficticio, 88 respuestas: 44 correctas y 44 con un invento; 40 de ellas, difíciles, las escribió otro agente. Haiku revisó cada texto contra los datos, sin conocer la etiqueta, en tres pasadas:

- **263 de 264 juicios acertados.** Ninguna respuesta correcta rechazada. El único fallo fue una suma mal hecha, que debe comprobar el código.
- El recorte actual de frases sobre envíos, probado por separado, dañó 7 de las 44 correctas.
- **Simplificación:** la segunda consulta sola alcanzó. El paso «declarar» puede sobrar, y con él parte del costo (quedarían 0,0010 a 0,0017 USD por conversación).

*Límites de esa prueba:* los casos se revisaron juntos en una consulta y no se midieron demora ni costo.

**Segunda prueba, con la conexión real de Haiku 5.5 (25/12/2026, autorizada por Andres), un mensaje por consulta:**

| Qué se midió | Resultado |
|---|---|
| Primera corrida, las 88 respuestas dos veces | 168 de 176 aciertos. En 7 de los 8 errores el modelo metió el veredicto dentro de otro campo |
| Con la forma de la salida corregida, los mismos casos tres veces | **261 de 264**; ninguna correcta rechazada. Los 3 errores son la misma suma mal hecha |
| Volver a pedir una vez, 43 respuestas rechazadas | 39 válidas con la primera forma; las mismas 43, válidas con la corregida |
| 24 respuestas reales del modelo, con el guion de Casa Bermejo y catálogo ficticio, tres veces | 22 aceptadas siempre; 2 rechazadas siempre |
| Demora agregada | 0,8 segundos (máximo 1,4). Si hay que volver a pedir, unos 2 segundos más |
| Costo por conversación de 7 a 14 respuestas | 0,0006 a 0,0011 USD con una ficha corta de datos; 0,0015 a 0,0045 con el guion completo |

- **Las dos rechazadas:** una recomendaba parlantes que no están en el catálogo, y el rechazo parece correcto. La otra daba bien la garantía y parece un rechazo equivocado, quizá porque la marca ficticia no figura en el guion.
- **Lo que el control no hace:** sumar, y frenar promesas como «lo puedo consultar con recepción». Las dos cosas siguen en código.
- **Queda la ficha corta:** cuesta menos y acertó más que revisar contra el guion completo.
- *Límites:* la forma se corrigió después de ver los errores y se midió con los mismos casos. Falta probar con casos nuevos, conversaciones de varios turnos y dentro del flujo. Una consulta de 72 volvió sin veredicto: eso debe tratarse como rechazo.

**Cómo probarlo sin riesgo para el cliente:** primero fuera de línea, con respuestas de las pruebas ya hechas y casos escritos a propósito (negativas correctas, envíos gratis inventados, tarifas por ciudad). Se comparan ambos métodos. La primera parte ya se hizo. Se enciende solo en Casa Bermejo si deja pasar **cero** ofertas inventadas, no toca ninguna negativa correcta, no corta ninguna frase y cumple la vara vigente de 5 de 6 por caso. Se apaga con un dato del comercio. Es carril Riesgo: código común, con revisión completa y botón de Andres.

### F.1 Construcción de la pieza (25/12/2026)

Andres autorizó construirla **apagada**. Está en la rama `core/control-de-respaldo`: `Flujos/src/core/modelo/control-de-respaldo.js` (81 líneas) y 43 pruebas. **Ese día ningún flujo la usaba.**

- **Primera tanda nueva:** 60 casos escritos por otro agente, tres corridas cada uno. Se frenaron los 90 inventos de 90. De 90 respuestas correctas, 84 salieron al primer intento; las otras 6 fallaron por un lector de importes propio.
- **Dos revisiones independientes** (código y seguridad) pidieron cambios. Se eliminó ese lector: los importes los sigue cuidando el código vigente, y el control nuevo no reemplaza ninguna prohibición dura. También se corrigió qué cuenta como caída del servicio, el segundo intento, los veredictos contradictorios y los datos personales que viajan.
- **Segunda tanda nueva:** 80 casos, con las reglas vigentes y el control juntos. En la primera pasada se frenaron 114 de 120 inventos. Los que pasaron eran dos casos, repetidos en las tres corridas.
- **Después de ajustar, con esos mismos casos y dos corridas:** 78 de 80 frenados. El que queda es una promesa de gestión, que ya cubre otra regla vigente pasando la conversación a recepción. De 80 respuestas correctas, 64 salieron al primer intento. De 94 respuestas rehechas, 91 salieron y 3 irían a la respuesta fija.
- **Demora y costo:** revisar tarda 0,9 s; rehacer suma 1,1 s y otra revisión. Cada revisión cuesta unos 0,00009 USD con la ficha corta. Agrega cero mensajes de WhatsApp.

**Límite de esa medición:** se hizo con los casos usados para ajustar. La tanda siguiente lo corrige.

### F.2 Conectada y apagada en Casa Bermejo (26/12/2026)

El flujo no cambia mientras falte el dato `controlDeRespaldo`: 83 nodos en producción y 75 en prueba, con las mismas conexiones. Encendida suma 7 nodos y ningún mensaje de WhatsApp.

**Tanda nueva, con el guion real y la cadena conectada** (70 casos que nadie había usado, dos corridas, más 30 preguntas naturales):

- **Respuestas correctas:** salieron 70 de 70 a la primera.
- **Inventos:** se frenaron 69 de 70. De esos, 67 salieron corregidos y 2 irían a recepción.
- **Preguntas naturales:** 28 de 30 salieron a la primera; las otras 2 se corrigieron y salieron.
- **Demora:** revisar suma 0,8 s; si hay que rehacer, 1,5 s más otra revisión.

**Corrección del costo:** cada revisión cuesta 0,00042 USD, no 0,00009. La ficha corta no alcanza, porque los datos técnicos están en el guion completo. Con 7 a 14 respuestas, son **0,003 a 0,006 USD más por conversación**, no «cerca de 0,001».

**Revisiones:** la de código encontró, solo con el control encendido, un pase con recepción sin aviso y turnos en los que se perdía lo pedido. Los dos se corrigieron, cada uno con su prueba.

**Antes de encender:** probar desde un teléfono real, confirmar el costo y aceptar que el mensaje del cliente viaja a la revisión (al mismo proveedor que ya lo recibe).

### F.3 Encendida y publicada (27 y 28/12/2026)

| Comercio | Publicado (La Paz) | Cambio | Nodos en producción |
|---|---|---|---|
| Casa Bermejo | 27/12/2026, 08:49 | PR 1471 | 90 (83 + 7) |
| Walisuma | 28/12/2026, 08:53 | PR 1477 | 89 (82 + 7) |

**Qué revisa: el mensaje al cliente.** Sin respaldo en los datos del comercio, se vuelve a pedir una vez. Si tampoco se aprueba, o si la revisión está caída, no sale nada de lo que dijo el modelo: pasa con recepción, con aviso y botón. Agrega cero mensajes al cliente.

**Qué NO revisa: el detalle de cada línea del pedido.** Ahí el modelo puede anotar un color, un reparto o una promesa que nadie dijo, y sale en el resumen y en el aviso al comercio.

- **Walisuma:** queda sin filtro, igual que antes. Se probaron filtros en código y se retiraron el 27/12/2026 por decisión de Andres, porque borraban cantidades que el cliente sí había dicho.
- **Casa Bermejo:** conserva su propio filtro en código, aparte de este control: el detalle solo admite variantes.

**Otros límites:** si la revisión aprueba por error, el código no frena un descuento en porcentaje, un regalo ni algunos plazos.

**Pruebas reales:** en Casa Bermejo, ocho preguntas por WhatsApp el 27/12/2026, sin inventos. Los precios no se compararon uno por uno, y quedaron sin probar en vivo la revisión caída, un teléfono de Argentina, el QR vencido y la entrada por anuncio. El reclamo del 26/12/2026 sigue abierto por el detalle de cada línea del pedido en Walisuma, que el control no revisa. En Walisuma, dos preguntas por WhatsApp el 28/12/2026 (colores; plazo de envío con regalo gratis), sin inventos: lo que no está en los datos pasó con la encargada. Quedaron sin probar un pedido completo con QR, el QR vencido y la entrada por anuncio.

---

## Anexo G. Todo por consola (pedido de Andres, 26/12/2026)

**La idea.** Horarios, QR, tratamiento, emojis, saludos, despedidas, errores y activaciones son datos de la consola. Toda instrucción de Andres sobre un comercio se convierte en un cambio de esos datos. El flujo no guarda ninguno por su cuenta.

**Diagnóstico.** La mitad ya está construida, pero no manda igual en todos los asistentes. Hay datos que la consola tiene y un asistente no lee, y otros que solo viven dentro del flujo.

### G.1 Tema por tema

Fuentes: `admin/functions/src/central/campos-del-asistente.ts` (qué campo usa cada tipo de asistente, atado al código por una prueba), los nodos «Config del negocio» y la rama del PR 1467. Leído el 26/12/2026; no se consultó producción.

| Tema | Hoy en la consola | Qué falta |
|---|---|---|
| **Horarios** | Sí, por día. Lo leen reservas, venta con agente y venta mínima | Venta digital (Casa Bermejo, Walisuma) y el chat de NovuChat no lo leen. Feriados: no hay campo |
| **QR y cuenta** | Sí. El comercio carga su QR y la venta lo usa | La identificación del QR en WhatsApp la escribe NovuChat con un script. Los rótulos del cobro simulado siguen en código |
| **Tratamiento** | Sí. Lo leen reservas, venta con agente y chat | Venta mínima y venta digital no lo leen. Donde el guion es propio, gana el guion |
| **Emojis** | Sí. Los leen los anteriores y venta mínima | Venta digital no los lee. Donde el guion es propio, gana el guion |
| **Saludo y menú de inicio** | No hay campo | Está fijo en cada flujo |
| **Despedida** | Sí. La leen las reservas | Venta y chat no la leen |
| **Errores** | Sí, el error temporal. Lo leen las reservas | Venta y chat no lo leen. «No sabe», contacto, emergencia y redes: sin campo |
| **Activaciones** | Existen como datos, sin pantalla: conversaciones, medios, «Tomar», texto libre, control de respaldo | Una pantalla única con todas, solo para NovuChat |
| **Recordatorios** | Hay campo de texto y de horas | El de horas no lo lee nadie. El texto, solo la Demo A |
| **Envíos** | Costo, tiempos, mínimo, retiro | Zonas: sin campo. El radio de entrega no lo lee nadie |
| **Preguntas frecuentes** | No hay campo; se escriben dentro de las indicaciones | Una lista de pregunta y respuesta |

### G.2 Lo que ya sirve de base

La vía de datos sin PR (1447 fusionado y apagado; 1467 abierto) ya resuelve lo difícil: guarda cada cambio como una versión, permite un borrador que solo responde a teléfonos de prueba, vuelve atrás y deja constancia. Hoy abarca el nombre y el guion en Walisuma, Casa Bermejo y Shady Curi, y además tiendas, coordenadas y piezas destacadas en Walisuma. **No se construye otra vía: se amplía esa.**

### G.3 Cómo funcionaría

1. Andres escribe: «Walisuma cierra a las 19:00 los sábados».
2. Claude traduce la instrucción al dato y lo guarda como borrador.
3. La revisión automática lo comprueba y se prueba en un teléfono registrado.
4. Se publica y el siguiente mensaje ya lo usa. Andres recibe un aviso con el antes, el después y cómo volver.

Si la instrucción no tiene un campo donde guardarse, eso es una función que falta: se construye una vez, para todos los asistentes de ese tipo, y desde entonces es un dato.

### G.4 Cuatro reglas para que no falle

- **Un dato, un lugar.** Hoy el horario puede estar en la Configuración y también dentro de los datos del asistente. Con dos copias, cambiar una no cambia lo que se responde. Ya pasa: el 1467 deja fuera el horario de Walisuma porque su texto de «fuera de horario» lo repite a mano. Cada tema tiene una sola fuente y la otra se retira.
- **Sin campos sin efecto.** La consola muestra un campo solo si el asistente de ese comercio lo lee. Ya existe la prueba que lo exige; se amplía a los temas nuevos.
- **Si la consola no responde,** el asistente usa la última versión válida, no un texto viejo escrito en el flujo. Hoy usa lo incrustado, que puede haber quedado atrasado: hay que resolverlo antes de retirar esos textos.
- **Lo que no se puede apagar no aparece.** No negar que es una IA, no afirmar que un pago está acreditado, no agendar una cita sobre otra y los rótulos del cobro simulado siguen en código. QR, alias, dinero y accesos son datos, y cada cambio lleva el botón de Andres.

### G.5 Orden propuesto

| Paso | Qué se hace | Qué gana Andres |
|---|---|---|
| **1** | Encender la vía actual en un comercio piloto | Nombre y guion se cambian sin PR |
| **2** | Que Walisuma y Casa Bermejo lean de la consola horario, tratamiento, emojis, despedida y error | Los ajustes más pedidos dejan de tocar el flujo |
| **3** | Crear los campos que no existen: saludo y menú de inicio, «no sabe» y contacto, feriados, preguntas frecuentes, zonas | Ningún texto del comercio queda en el flujo |
| **4** | Pantalla única de activaciones, para NovuChat | Encender una función no requiere un script |
| **5** | Retirar del flujo los textos repetidos y agregar un control que rechace los nuevos | La regla se cumple sola |

Los pasos 2 y 3 se hacen una vez por **tipo** de asistente, no por comercio. *Costo en mensajes: cero. Costo en la nube: unas pocas escrituras por cambio. Riesgo: un dato mal escrito llega al cliente en minutos; lo frenan el borrador, la revisión automática y la vuelta atrás. Se deshace apagando el interruptor del comercio.*

**Lo que esto no elimina:** una función nueva se sigue programando. De 50 entregas de flujos medidas, 47 tocaron también código. La consola quita los PR de datos y evita que un ajuste de texto viaje con código; no reemplaza el trabajo sobre la conducta del asistente.

**Límites de este anexo.** No se comprobó qué valores tiene cargados cada comercio en producción ni se probó ningún paso. La cobertura del PR 1467 se leyó en su rama, todavía abierta.
