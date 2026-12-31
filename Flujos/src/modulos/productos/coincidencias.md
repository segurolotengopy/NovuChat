# Coincidencias (`coincidencias.js`, prefijo `cz`)

Comentarios de diseño que se sacaron del código para no cargar el peso de los nodos (`codigo-alcanzable.test.ts`). Cada apartado lleva la línea de código que explica.

## Cabecera y contrato

MÓDULO PRODUCTOS · COINCIDENCIAS (prefijo `cz`): las piezas del catálogo que el cliente nombra
E4, pieza C-1 (16/12/2026): sube desde el código propio de un comercio (sus funciones de coincidencias), SIN cambiar su lógica. Zona: módulo Productos.
Se pega DETRÁS de `palabra-tolerante.js` (`ptCasiIgual`, `ptNombra`), que esta pieza LLAMA y no copia. Funciones puras: sin `require`, red, reloj ni globales de Node.
Entrada: `vendibles` = [{ id, nombre, area, precioCentavos, moneda }]. El precio sale SOLO de `precioCentavos`; nunca se inventa una pieza ni un precio.
Lo que lee: nada del tenant por su cuenta. TODO entra por la fábrica `czCrear(d)`:
d = { norm, frase, monto }
norm(texto)            normaliza (minúsculas, sin tildes ni signos), p. ej. `vcNorm`;
frase(clave, valores)  completa la frase `clave` del comercio (`vdFrase`), con marcadores `{CLAVE}`;
monto(centavos, moneda) da el monto con su símbolo («Bs 3.450»).
marcas()  OPCIONAL: las marcas que se preguntan y el comercio no trabaja (ver `ajenas`).
Frases del comercio que usa (DATO del tenant, par `<clave>Tu` / `<clave>Usted` donde se indica; con `usted === undefined` vale el trato de usted):
coincidenciasTenemosUna {PIEZAS}      coincidenciasPiezaUna {NOMBRE} {MONTO}      coincidenciasTenemosVarias {LINEAS} {CIERRE}      coincidenciasVineta {NOMBRE} {MONTO}
coincidenciasMas{Tu|Usted}            coincidenciasUna{Tu|Usted}                  coincidenciasVarias{Tu|Usted}                     preguntaCual{Tu|Usted}
Los léxicos del castellano (palabras de relleno, números, ordinales, asentimientos) se quedan aquí: son del idioma, no de un comercio.
Cero mensajes por conversación (solo decide texto que otro nodo ya envía). Sin ningún texto ni nombre de cliente.

## `const CZ_PULGADAS = /(?:^|[^\d.,])(\d{2,3})\s*(?:"|''|”|″|“|pulgadas?\`

LAS PULGADAS (calidad del catálogo, orden de Andres del 19/12/2026 «Mientras hay las pruebas sigue mejorando la calidad de las respuestas»): «televisor de 55 pulgadas», «tv 55"», «55 pulg» piden un TAMAÑO.
Se leen en el texto CRUDO (la normalización borra las comillas): un número de dos o tres cifras pegado a la marca de pulgadas (", '', ”, ″, «pulgadas», «pulg», «plg», «inch»).

## `const CZ_PESO_O_DISTANCIA = /\b(\d+) (?:(kg|kgs|kilos?|kilogramos?)|gr`

UNA CIFRA CON UNIDAD DE PESO O DISTANCIA NO NOMBRA UN MODELO (auditoría de la comercial, 23/12/2026: «50 kilos» traía el televisor de 50). Los kilos se leen pegados («9 kg», «9 kilos» → «9kg», como los nombres
del catálogo); gramos, kilómetros, cuadras y toneladas se quitan.

## `function czPulgadasPedidas(texto, lista, norma) {`

Las pulgadas que PIDE el cliente: las que escribió con su marca y, además, un número suelto («televisor 55») que es el tamaño en pulgadas de alguna pieza del catálogo. Sin tamaño pedido, conjunto vacío (no se filtra nada).

## `function czTamanoCompatible(v, pedidas) {`

Con un tamaño pedido, una pieza cuyo nombre dice OTRO tamaño en pulgadas no coincide («55 pulgadas» nunca trae el de 32"). Una pieza sin pulgadas en el nombre (un parlante) no se descarta por esto.

## `const CZ_CONTEXTO = / (?:mis?|(?:para|cambiar|reemplazar|soy|calle|`

La marca ajena es CONTEXTO, no lo pedido, si va tras «para», «mi», «cambiar», «reemplazar», «soy», «calle», «vivo en», «tengo» o «se quemó», con hasta dos palabras de por medio y sin otro artículo:
«para mi tele sony» no frena; «para mi sala, una Sony» sí. Ante la duda no frena.

## `function puntuar(texto, vendibles, sinTope) {`

Las piezas del catálogo que el cliente nombra: se buscan en TODO el catálogo (palabras del texto contra las del nombre; las cifras cuentan). Sin coincidencia devuelve null (sin palabras o sin catálogo) o [].

## `function nombradas(texto, vendibles) {`

Las piezas que el texto del cliente nombra, sin el tope de seis (para validar las líneas que propone el modelo). La coincidencia EXACTA manda sobre la tolerante.
Si el texto casa SOLO por tolerancia con MÁS DE UNA pieza distinta, no se elige una: `ambiguas`.

## `function ajenas(texto, vendibles) {`

MARCA QUE NO SE VENDE (30/12/2026; alcance recortado por decisión de Andres). Devuelve `{ marcas, resto }`: las marcas de `marcas()` (dato del comercio) que son LO PEDIDO y no figuran en el catálogo vivo, y el
texto sin los trozos que las piden. Todo lo demás se lee sobre `resto`; sin marca ajena, `resto` es el texto del cliente, sin tocar, y nada cambia.
- Los trozos se cortan en « y », «;», «+», el salto de línea y la coma seguida de una cantidad (hasta 40; con más, el texto entero). Un trozo que además nombra una marca del catálogo se conserva entero.
- Un correo o un enlace no nombra una marca. El catálogo se normaliza una sola vez por llamada, y solo si el texto trae una marca de la lista.
- La lista no lleva marcas propias, ni palabras, nombres o lugares. Una errata frecuente se escribe como un dato más («whirpool»).
- No frena, a propósito: una marca fuera de la lista, un código de modelo ni un modelo que no hay de una marca que sí se vende.

## `function fijarPieza(textoCliente, lineasAntes, lineasNuevas, vendibles`

La pieza que el cliente pidió, fijada por CÓDIGO: una línea NUEVA solo entra si el cliente la nombró. Si nombró un TIPO que varias piezas comparten, no se agrega ninguna.
Devuelve { lineas, ambiguo, quitada?, intactas?, texto }. Sin coincidencias no toca nada. `usted`: el trato de la lista de coincidencias (`false` = tú; sin dar, usted, como siempre).

`intactas` (cobros): con una marca ajena pedida, las piezas que YA estaban en el pedido y que `resto` no nombra por su marca o su modelo conservan su línea y su cantidad: «quiero 4 Chiq» no sube la pieza
anotada, no anula su QR ni emite otro, y tampoco sale como cantidad recortada.

## `const veredicto = new Map();`

Una pieza es «la que pidió» si es la de mayor puntaje entre las que comparten palabras con ella y no empata con otra que dice lo mismo (mismas palabras): entonces es ambigua.

## `function agregarPorOrden(textoCliente, vendibles) {`

«Agrega también una lavadora de 9 kg»: una ORDEN de agregar con una sola pieza clara (el mayor puntaje sin empate) entra al pedido por código. Solo con el verbo de agregar. Devuelve [] si no hay una pieza clara.

## `function asiente(textoCliente) {`

El código arma el pedido por sí solo SOLO si el mensaje ENTERO normalizado es un asentimiento de esta gramática cerrada («sí», «ok», «dale», «la quiero», «sí, deme dos»…): nunca por fragmento.

## `function preguntaCual(c) {`

La pregunta fija por código cuando el código ofreció VARIAS piezas y el «sí» no dice cuál: no se elige una. `c.base.tratamiento === 'usted'` es el trato del comercio; con otro valor, de tú.

## `const NC_UNIDADES = /^(?:pulgadas?|hz|btu|fg|uhd|fhd|hd|led|qled|oled|`

Las piezas que NOMBRA un texto que el cliente LEYÓ (el del asistente), en el orden en que aparecen, hasta cuatro: lo que ese texto ofreció. Nombra una pieza su nombre completo o,
sin sus primeras palabras genéricas («Lámpara Marca X 40» → «Marca X 40»), un final de su nombre de dos palabras o más con una cifra y una palabra que no sea una unidad,
siempre que ese final no sea también el de OTRA pieza («pulgadas 4K», «144 Hz», «2 puertas» no nombran a nadie). Se compara sin espacios («PartyBox» = «Party Box»), pero
empezando y terminando en borde de palabra: una palabra suelta («roble») no nombra una pieza, y «120» no se lee dentro de «1200».

## `function textoDeCoincidencias(texto, vendibles, minimo, usted) {`

El texto de las piezas que coinciden, con su precio. Con DOS o más modelos con precio: una viñeta por línea; uno solo va en una oración. Un modelo sin precio no se lista. NUNCA una lista parcial sin decirlo.

## `const CZ_CANTIDAD_SOLA = new RegExp('^(?:(?:si|ok|dale|bueno|listo|per`

«quiero 1 unidad», «dame 2», «me llevo uno», «necesito dos piezas»: el mensaje ENTERO es una CANTIDAD (con o sin verbo de pedido) y no nombra ninguna pieza. Gramática cerrada, mensaje completo,
tope de largo (sin ReDoS). Un asentimiento sin cantidad («sí», «esa») NO cuenta: sigue la regla de `asiente`. Sirve para no elegir por el cliente cuando se le ofrecieron VARIAS piezas.

## `function textoCualDeLas(ids, vendibles, usted) {`

Tras ofrecer VARIAS piezas, el cliente da una cantidad o asiente sin decir cuál: el código pregunta cuál, LISTANDO esas piezas con su precio (hasta cuatro, en el orden ofrecido).
Mismas frases que las coincidencias (`coincidenciasTenemosVarias`, `coincidenciasVineta`) y, de cierre, `coincidenciasVarias` («¿Cuál te interesa?», concuerda con «modelos»). Con menos de dos piezas con precio devuelve '' (sale la pregunta sola).

## `function unicaNombradaEntre(texto, vendibles, ids) {`

Entre VARIAS piezas ofrecidas (`ids`), la ÚNICA que el texto nombra por una palabra que solo ella tiene entre las ofrecidas («el 130» entre PartyBox 130 y 330), siempre que
ninguna otra pieza del catálogo coincida MEJOR con el texto («el refrigerador TCL 130» no es el parlante 130). '' si no nombra ninguna, nombra dos o más, o hay menos de dos ofrecidas.
Sirve para resolver la respuesta a «¿Cuál te interesa?» primero entre lo ofrecido, y para saber si el cliente había preguntado por UNA sola de las piezas que luego se le ofrecieron.

## `function unicaEnContexto(texto, vendibles, ids) {`

Entre las piezas que EMPATAN en lo que dice el texto, la ÚNICA de la que se venía hablando (`ids`): lo ofrecido (aunque sea una sola) o las del rubro del tema. '' si ninguna o dos o más, y si el texto
además nombra otra cosa (una pieza que no comparte ninguna palabra con ella: «el 130 y la billetera» no es una sola elección).

## `function rubroDe(v) { return norm(String((v && v.area) || '').split(' `

EL TEMA de la conversación (decisión de Andres, 23/12/2026: viniendo de parlantes, «quiero el 130» es el parlante aunque haya turnos en medio): el rubro (el área antes de « · ») de lo último de lo que se habló.
Si el cliente nombra piezas de OTRO rubro, el tema cambia; si nombra varios sin el de antes, se suelta; si no nombra nada, vale el rubro único de lo ofrecido y, sin eso, el de antes.

## `const CZ_RELLENO = new Set(['', 'el', 'la', 'los', 'las', 'lo', 'un', `

¿El mensaje ENTERO es solo la pieza, con artículos o cortesías («el 130», «sí, la PartyBox 330 por favor»)? Una respuesta así ELIGE; una pregunta o un comentario no.

## `const CZ_RECHAZO = /(?:^| )(?:no|ni|tampoco|nunca|jamas|otro|otra|otro`

¿El mensaje NIEGA o RECHAZA la pieza o la orden («no quiero el 330», «ese no», «ni el 330», «tampoco», «ya no», «mejor no», «el 330 no, el otro»)? Entonces no elige nada.

## `function cantidadDe(texto, nombre) {`

La cantidad que el texto del cliente dice con una cifra o una palabra («2», «dos»); 0 si no dice ninguna. Las palabras del `nombre` de la pieza no cuentan («el 130» no son 130 unidades).

## `function idPorNombreExacto(filas, texto) {`

El id de la fila de una lista cuyo título es EXACTAMENTE el texto (sin tildes ni mayúsculas); '' si no hay. `filas` = [{ id, title }]. Un texto que solo CONTIENE el nombre nunca fija nada.
