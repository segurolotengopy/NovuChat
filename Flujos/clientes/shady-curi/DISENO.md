# Centurion (tenant `shady-curi`): diseño

Demo de asistente inmobiliario para Shady Curi (Century 21 Grand Infinity). Los datos viven en `admin/scripts/datos/shady-curi/`. Regla de datos (Andres, 23/12/2026): **manda el PDF**.

Estado: **flujo armado y probado con el n8n de mentira y el modelo simulado** (ver `PROPIO.md`). No se importó a n8n, no hubo mensaje real por WhatsApp ni corrida con Claude Haiku real. Todavía NO para probar.

## Las 9 funcionalidades

1. Identidad «Centurion» (asistente virtual con IA) y trato de usted.
2. Reconocer la propiedad (texto, anuncio, ID).
3. Desambiguar.
4. Resumen y ficha PDF.
5. Dudas sin inventar y alternativa del catálogo.
6. Visita: nombre, disponibilidad, observaciones (sin calendario).
7. miniCRM: etiqueta de propiedad y etapa.
8. Derivación: aviso a Shady y botón.
9. Funciones comunes: medios, Tomar, ráfaga, suspendido, uso extendido, baja.

## La guía, punto por punto

Estados: **armado** (está en el flujo y lo cubre una prueba con modelo simulado), **por el modelo** (depende de la conducta de Claude Haiku: hay instrucción y dato, pero sin corrida real no está comprobado), **sustituido** (por decisión de Andres), **no construido**, **pendiente** (falta un tercero o una decisión). Ningún punto está verificado por WhatsApp.

| Guía | Punto | Estado |
|---|---|---|
| §1 | Nombre Centurion y rol de asistente de Shady Curi | armado |
| §1 | Presentación transparente como asistente virtual («con IA») | armado |
| §1 | Datos de contacto del asesor y de la oficina (teléfonos, correos, dirección, Facebook) | no construido: no se versionan teléfonos ni correos; el número de Shady entra por marcador (solo en el botón y el aviso). Dirección de oficina y Facebook no están en los datos |
| §2.1 | Trato de usted, sin tuteo ni voseo | armado (instrucción y filtro por palabras; una forma no listada de tuteo puede pasar) |
| §2.2 | Máximo 1 emoji | armado |
| §2.3 | Mensajes breves, una sola pregunta al cierre | por el modelo |
| §2.4 | Cero invención | armado para cifras, promesas y afirmaciones de aviso; lo demás, por el modelo |
| §2.4 | «Se consultará directamente con Shady Curi» | sustituido (sin promesa, con botón) |
| §2.5 | Aviso legal | armado (en el pie de la ficha y en su respaldo); en las respuestas libres, por el modelo |
| §3 p.1 | Reconocer la propiedad por texto, anuncio, zona, dormitorios, precio o ID | por el modelo (el código valida el ID contra el catálogo) |
| §3 p.1 | Pregunta guiada si es ambiguo | por el modelo; armado que con dos candidatas no salga ficha |
| §3 p.1 | Saludo con «Buenas tardes» según el ejemplo | armado con «Hola»; el saludo según la hora no está construido |
| §3 p.2 | Resumen de 3 a 5 datos | armado |
| §3 p.2 | Ficha PDF con la marca `[ENVIAR_FICHA_PDF]` | armado (la marca nunca llega al cliente); **pendiente** subir los 9 PDF como medio (por el relé la ficha sale solo por id) |
| §3 p.2 | Pregunta abierta tras la ficha | armado |
| §3 p.2 | Precio «A consultar» (128972) | armado |
| §3 p.3 | Dudas solo con la base; conversación consultiva | por el modelo |
| §3 p.3 | Alternativa inteligente | por el modelo |
| §3 p.4 | Invitar a visita; nombre, días y franja, observaciones | armado el registro; la invitación y las preguntas, por el modelo |
| §3 p.5 | 4 criterios de interés real | armado (motivos de aviso; los hechos los marca el modelo) |
| §3 p.5 | Confirmación con «En breve… se pondrá en contacto» | sustituido (D9, con botón) |
| §3 p.5 | Etapa `05_CALIFICADO_DERIVADO_SHADY` | sustituido: `05_DERIVADO_SHADY` |
| §3 p.5 | Ficha de traspaso | armado (`textos.aviso`); fuera de la ventana de 24 h sale la plantilla con su resumen |
| §3 p.5 | Pausar respuestas si se activa el modo humano (Tomar) | armado (pieza común) |
| §4 | Tabla de 9 propiedades, etiquetas y disparadores | armado, con las diferencias de abajo |
| §4 | Desambiguación Sequoia, Calacoto, Aranjuez | por el modelo |
| §5.1 | 11 etiquetas | armado |
| §5.1 | Más de una etiqueta por contacto | armado: van juntas en «Propiedad», separadas por « / » |
| §5.2 | 6 etapas | armado (no baja, salvo a la pausa) |
| §5.2 | Seguimiento suave a las 24 h | no construido |
| §5.3 | Campos del miniCRM | armado. No tienen columna propia: `propiedad_id`, `propiedades_secundarias` (van en «Propiedad»), `ficha_enviada`, `quiere_visita`, `nivel_interes`, `requiere_shady` |
| §5.4 | Formato del traspaso a Shady | armado con la ventana abierta; cerrada, la plantilla solo lleva 3 variables |
| §6 | 9 fichas del catálogo | armado |
| §7 | Negociación, tipo de cambio, crédito | armado: aviso y texto de derivación con botón |
| §7 | Green Tower (BCB) y Franz Tamayo | armado el dato; Franz Tamayo da las dos cifras sin elegir |
| §7 | Propiedad fuera del catálogo: 3 datos y derivar | armado (motivo de aviso `otra_busqueda`); pedir los 3 datos, por el modelo |
| §7 | Visita «hoy» sin prometer hora | armado; «le confirmará a la brevedad» sustituido |
| §8 | Guion de la demo | armado y probado con modelo simulado: 3 mensajes y 1 aviso; el cierre «En breve…» sustituido |
| §9 | Cargar los 9 PDF | pendiente (subirlos como medio por el relé; el id caduca a los 30 días) |
| §9 | Etiquetas y etapas en el miniCRM | pendiente (planilla y credencial) |
| §9 | Número de alertas | decidido: el de Shady, por marcador; plantilla de aviso sin aprobar |
| §9 | (Opcional) regla general de tipo de cambio | pendiente de Shady |

## Límites conocidos

- Las cifras se comprueban contra las propiedades del turno; si el turno no identifica ninguna, contra todo el catálogo.
- En un turno con derivación sale el texto que arma el código; **la redacción del modelo solo se conserva cuando el cliente busca u ofrece algo que no está en el catálogo y el aviso salió** (31/12/2026). Una cifra que dijo el cliente nunca sale y tira todo el texto; la única excepción es «su presupuesto de X» en una frase que solo dice que no hay o que un precio lo supera (`cqSinSuPresupuesto`). En un turno con documento se conserva la respuesta revisada antes del resumen solo si el modelo marcó `pregunta` y todo cabe en 1.024 caracteres.
- La red de core rechaza toda redacción con «personalmente», «humano» o «comedor separado»: los datos se escriben sin esas formas (133008 dice «comedor independiente»).
- Precios cruzados entre dos propiedades: se detectan por cláusula cuando la frase nombra la propiedad; si no la nombra («el primero cuesta…») todavía pasan. «A y B cuestan X e Y respectivamente» cae en el texto fijo.
- Negar ser una IA: la pieza cubre el trato de «usted» y las preguntas directas de identidad (al inicio de la oración). Quedan fuera «lo atiende Shady» y «Shady le responde» (rechazarlas tumbaba el texto de derivación). El filtro común de core no cubre «usted»: pendiente para su dueño.
- Si Meta responde sin identificador y sin error, el cliente queda sin mensaje y la ejecución termina en error (visible por el flujo de errores).
- Quien insiste con la misma visita ya registrada no recibe botón en ese turno; un texto pegado como «av.arce» en día u horario se descarta como dominio.
- Revisión (23/12/2026): seguridad APTO con observaciones; código APTO con límites en la segunda ronda (`cf2191172`). El ajuste posterior a esa ronda está cubierto por pruebas y no tuvo tercera pasada de revisor.
- El filtro común normaliza el texto: «m²» sale como «m2».
- Las fichas PDF se suben como medio y salen por su id. **Los id de medio de Meta caducan a los 30 días**. Para la demo se suben una sola vez con `scripts/subir-medios-rele.sh`, sin renovación automática (decisión de Andres, 23/12/2026; ver `Flujos/LEEME-flujos.md` §10). Si el asistente sigue después, renovarlos es un pendiente operativo, hoy sin automatismo: hace falta un flujo aparte que las suba de a una por el relé y las renueve cada 25 días (dueño: sesión del cliente Shady Curi; antes de la prueba con Shady). Qué pasa con un id caducado depende del código que devuelva Meta: **pendiente de confirmar**. Si es uno de los conocidos sale el texto de respaldo; si no, el envío queda incierto, sin respaldo.
- Envío por el relé: un resultado incierto o agotado termina la ejecución en error (decisión I4 del 03/11/2026). En ese turno no corren «Registrar turno», la fila del miniCRM ni el guardado del medio, y el aviso a recepción puede repetirse en el turno siguiente. Es un **límite aceptado por Andres el 23/12/2026 para la demo; dueño: sesión del cliente Shady Curi; a corregir después de la prueba con Shady**.
- **Punto obligatorio del ensayo:** enviar una foto real. El relé exige `?telefono=` en los GET de medios (sin él responde WM-3032); falta probar del lado de Meta que acepte ese filtro para un medio **recibido**.
- **Punto del ensayo:** enviar un documento con un id de medio inventado, para conocer el código que devuelve Meta ante un id vencido o inexistente (no está confirmado; `core/rele/codigos.js` no se toca).
- La variante de prueba usa la misma credencial del relé que producción y gasta su cupo.
- El indicador de escritura consume cupo de mensajes del relé (60 por minuto y 1.000 por día).
- Un 429 por concurrencia espera de 61 a 64 s; junto a un modelo lento puede pasar el `executionTimeout` de 120 s: en ese caso el cliente queda sin respuesta y no se registran el turno ni la fila del miniCRM.
- La lectura general de medios no tiene cupo por teléfono y comparte las 500 descargas diarias del relé.
- Envío por el relé: el guardado de medios tiene cupo (10 medios por teléfono y 30 por flujo al día) y el relé admite 500 descargas diarias por WABA, que comparten la lectura del medio para Gemini y el guardado.
- **A confirmar con Shady Curi:** el piso 22B y la zona (Calacoto / Zona Sur) de Green Tower (119618) y la zona Aranjuez de la casa Sequoia de calle Cedros (117635). La ficha PDF no los confirma; desde el 23/12 no están ni en `alias` ni en `zonas` y esas dos propiedades se reconocen por su nombre. «Calacoto» ofrece 133008 y 131603; «Aranjuez», 127784 y 130904. Confirmados, se vuelven a cargar como dato.
- Sin plantilla aprobada y con la ventana de Shady cerrada, no sale aviso: el cliente recibe el botón y nunca se le dice que se avisó.
- **Qué entra en el presupuesto lo calcula el código** (`cqPresupuesto`) y va al modelo ya resuelto; el código no reemplaza lo que el modelo redacta. Exige un monto con moneda.
- Un aviso por conversación, y uno más como máximo si cambia la propiedad o la disponibilidad.
- La etapa vive en la ficha del teléfono (se olvida a las 48 h); una fila nueva después de ese plazo empieza de nuevo.
- Con el comercio suspendido, el miniCRM puede crear la fila mínima del módulo (teléfono y fechas, sin nombre ni texto).

## Diferencias guía y PDF (rige el PDF)

| ID | Guía | PDF | Qué se hace |
|---|---|---|---|
| 119618 | piso 22B | título 22B, campo «piso 18» | no se afirma el piso (a confirmar con Shady Curi) |
| 119618 | Calacoto / Zona Sur | no nombra zona | no se afirma ni se usa para reconocer (a confirmar) |
| 119618 | parqueo y bauleras «incluidos» | los lista, sin decir «incluidos» | no se dice «incluidos» (hallazgo nuevo) |
| 117635 | Aranjuez | Sequoia, calle Cedros N3, La Paz | no se afirma ni se usa para reconocer (a confirmar) |
| 126667 | Bs 590.000 (referencia 84.770 USD) | encabezado 84.770 USD, texto Bs 590.000 | las dos cifras, sin elegir |
| 126667 | alta demanda | no lo dice | no se afirma |
| 128972 | parqueos y bauleras por separado | «en venta» | se repite «en venta» |
| 131603 | renovación de vidrios | de algunos vidrios | «algunos vidrios» |
| varias | expensas en Bs | número sin moneda (salvo 119618) | número sin moneda |
| guía §3 y §5 | dos nombres de la etapa 5 | no aplica | `05_DERIVADO_SHADY` |

## Mensajes

Flujo nuevo (70 nodos en producción y 65 en prueba; tope 70). Envía por el relé del receptor (decisión de Andres, 23/12/2026): respecto del envío por Graph, **0 mensajes agregados o quitados por conversación**. Recorrido de la guía §8: 3 mensajes al cliente (ficha con resumen, respuesta, cierre con botón) y 1 aviso a Shady, **4 mensajes: 0,0452 USD por conversación**. Cada turno del cliente produce como máximo un mensaje; el aviso es como máximo 2 por conversación, salvo tras un envío incierto o agotado, que puede repetirlo (límite declarado arriba). Si Meta rechaza el PDF con un código conocido sale además el respaldo en texto; con uno desconocido el envío queda incierto. El miniCRM, el guardado de medios y el indicador de escritura no envían mensajes al cliente (salvo el aviso de falla del guardado, si la bandera está encendida).
