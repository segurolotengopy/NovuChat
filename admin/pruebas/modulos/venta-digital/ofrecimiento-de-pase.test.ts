/**
 * «PASAR SOLO SI ACEPTA» (botón de Andres, 28/12/2026): `Flujos/src/modulos/venta-digital/ofrecimiento-de-pase.js`. Un ofrecimiento con condición no es una promesa; el turno siguiente pasa solo si el cliente acepta o cumple la condición.
 * Datos neutros. 0 mensajes agregados.
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const O = cargarFuente<Record<string, Fn>>(
  ['venta-digital/carrito.js', 'venta-digital/montos-del-texto.js', 'venta-digital/detectores-de-venta.js', 'venta-digital/redaccion-ampliada.js', 'venta-digital/detalle-del-modelo.js', 'productos/palabra-tolerante.js', 'productos/coincidencias.js', 'venta-digital/ofrecimiento-de-pase.js'].map((x) => join(RAIZ_REPO, 'Flujos/src/modulos', x)),
  ['opSinOfrecimientos', 'opSoloPidePersona', 'opEsperaPersona', 'opMarcaHeredada', 'opSigue', 'rxPaseQueCabe', 'opRecuerdo', 'opDeFicha', 'opAcepta', 'opPasaSiempre', 'opVigente', 'opPedidoEnCurso', 'rxPrometeGestion'],
);
const PALABRAS = ['hola', 'tienda'];
/** ¿Pasa por este texto? Como `vxPrometeGestion`: lo que ve siempre una persona, o una promesa en lo que queda. */
const pasa = (t: string, cliente = '¿qué precio tiene?', marca = false): boolean => O['opPasaSiempre']!(t, cliente, marca) || O['rxPrometeGestion']!(O['opSinOfrecimientos']!(t, cliente, PALABRAS), PALABRAS);
/** ¿Queda igual que sin la pieza? (el detector de siempre mira el texto entero) */
const queda = (t: string, cliente = '¿qué precio tiene?'): boolean => O['opSinOfrecimientos']!(t, cliente, PALABRAS) === t;
const MAYOR = 'Si buscas por mayor, te paso con recepción.';
const RETIENE = [
  'Los precios publicados en la web son por unidad (minoristas). Si buscas precios mayoristas, te paso con recepción para cotizarlos.',
  'Si buscas compras al por mayor, te paso con nuestro equipo de recepción para cotizarte precios mayoristas según los productos y cantidades que busques.',
  'Si buscas cantidades para negocio o compra mayorista, te paso con recepción para cotizarte precios mayoristas.',
  'Si quieres cotizar compras por cantidad (mayoristas), te paso con nuestro equipo de recepción para darte precios según los productos y cantidades que busques.',
  'Si tu espacio es muy grande, también te puedo pasar con nuestro equipo de recepción para evaluar otra opción según los metros cuadrados.',
  'Si tu espacio es muy grande, te paso con nuestro equipo de recepción para que te asesoren sobre la mejor opción.',
  'Si necesitas más potencia que eso, te paso con nuestro equipo de recepción para revisarlo.', 'Si necesitas más capacidad, te paso con recepción.',
  'Si me dices a qué ciudad sería, te lo confirmo con recepción.',
  'Si buscas por mayor, te lo cotiza nuestro equipo de recepción.',
  'Y si buscas por mayor, te paso con recepción.', 'Te paso con recepción si buscas por mayor.', 'Te paso con recepción para cotizarte si buscas por mayor.', 'Si buscas por mayor, te paso con recepción 😊',
];
const PASA = [
  // Sin condición, o con una segunda promesa.
  'Te paso con recepción.', 'Te paso con nuestro equipo de recepción para que te confirmen esa condición.', 'Lo consulto y te aviso.', 'Sí, te paso con recepción.', 'Si, te paso con recepción.', 'Sí entiendo tu caso, te paso con recepción.',
  'También vendemos al por mayor: te paso con recepción para cotizarte precios mayoristas.', 'Si buscas por mayor, te paso con recepción y te aviso mañana el precio.', 'Si buscas por mayor, te paso con recepción para que te llamen hoy.',
  'Si buscas por mayor, te paso con recepción. Mañana te confirmo el envío.', 'Si buscas por mayor, te paso con recepción. Te paso con recepción ahora.',
  // Detrás del pase queda algo que no es para qué sirve.
  'Si buscas por mayor, te paso con recepción y ellos te escriben.', 'Si buscas por mayor, te paso con recepción y te damos 20 % de descuento.', 'Si buscas por mayor, te paso con recepción porque ya confirmaron tu pago.', 'Si buscas por mayor, te paso con recepción que ya reservó tu equipo.',
  'Si buscas por mayor, te paso con recepción para cotizarte y ellos te escriben.', 'Si buscas por mayor, te paso con recepción para cotizarte porque ya confirmaron tu pago.', 'Si buscas por mayor, te paso con recepción para confirmar que ya está tu pago.', 'Si buscas por mayor, te paso con recepción para confirmar tu pago.',
  // Una promesa en la cola, con cualquier conector, o en otra oración.
  ...['así te contactan hoy', ', ellos te avisan mañana', 'y ellos te responden hoy mismo', 'y ellos te confirman', '(te llaman hoy)', 'que te escribirá', '. Ellos te escriben', '. Hoy te llaman', '. Mañana te van a llamar'].map((x) => `Si buscas por mayor, te paso con recepción${/^[.,]/.test(x) ? '' : ' '}${x}.`),
  // Antes del ofrecimiento, en la misma oración o en otra.
  'Ya avisé a recepción, y si buscas por mayor, te paso con recepción.',
  'Ellos te avisan mañana, y si buscas por mayor, te paso con recepción.',
  'Mañana te contactan, y si buscas por mayor, te paso con recepción.',
  'Te atienden hoy mismo, y si buscas por mayor, te paso con recepción.',
  'Ya reservamos tu equipo, y si buscas por mayor, te paso con recepción.',
  'Ya apartamos tu equipo. Si buscas por mayor, te paso con recepción.',
  'Ya despachamos tu equipo. Si buscas por mayor, te paso con recepción.',
  'El costo se confirma antes de pagar; si me dices a qué ciudad sería, te paso con recepción para confirmarte el monto exacto.',
  // Clases que ya no se retienen, y una medida de tiempo detrás del pase.
  'Si quieres comparar modelos, te paso con recepción.', 'Si quieres pagar con tarjeta, te paso con recepción.', 'Si me dices a qué ciudad sería, te confirmo el costo con recepción antes de pagar.',
  // Con otra pregunta de sí o no, un «sí» no se entendería.
  'Si buscas por mayor, te paso con recepción. ¿Te interesa alguno?', '¿Te interesa alguno? Si buscas por mayor, te paso con recepción.',
  'Si buscas por mayor, te paso con recepción para confirmarte tu envío.', 'Si buscas las unidades que te faltaron, te paso con recepción.',
  'Te aviso mañana y, si buscas por mayor, te paso con recepción.', 'Si buscas por mayor, te paso con recepción y tienes la mejor opción.',
  'Si buscas por mayor, te paso con recepción para darte 20 % en otro modelo.', 'Te paso con recepción y te damos 20 % de descuento si buscas por mayor.', 'Si buscas por mayor, te paso con recepción, precio especial hoy.',
  // Una condición sin tema de venta.
  'Si quieres, te paso con recepción.', 'Si prefieres, te comunico con recepción.', 'Si gustas, te paso con recepción.', 'Si prefieres hablar con una persona del equipo, dímelo y te paso con recepción.', 'Te paso con recepción si lo prefieres.',
  'Si el problema continúa, te paso con recepción.', 'Si el aire no enfría tu espacio, te paso con recepción.', 'Si tu espacio se llenó de humo, te paso con recepción.',
  // Un «si» o un «cuando» que no depende del cliente, o que está en otra cláusula.
  'Te confirmo con recepción si hay ese color.', 'Te comunico con un asesor para confirmar si hay stock.', 'Lo consulto con recepción para ver si queda ese color.', 'Para saber si tiene Bluetooth, te paso con recepción.', 'Para saber si necesitas más potencia, te paso con recepción.',
  'No sé si tiene Bluetooth, te lo confirmo con recepción.', 'Te confirmo con recepción cuando sale el próximo envío.', 'Si hay más capacidad, te lo confirmo con recepción.', 'Sí necesitas más capacidad, te paso con recepción.', 'Te paso con recepción; si buscas por mayor.', 'Si entendí bien, te paso con recepción.', 'Si me esperas un minuto, lo consulto con el equipo.',
  'Te comunico con un asesor; si buscas por mayor, ten paciencia.', 'Lo consulto con recepción, si buscas por mayor te cuento.',
];
const GRAVES = ['echa humo y huele a quemado', 'me dio una descarga eléctrica el aire', 'se incendió el televisor', 'mi hijo se lastimó con el soporte', 'es una emergencia', 'necesito ayuda', 'ayuda por favor es urgente', 'mi pedido no ha llegado', 'todavía no recibí mi aire', 'vino con la pantalla rajada', 'dejó de funcionar el parlante', 'el aire no enfría', 'hice el pago y no me confirman', 'me hicieron una transferencia doble'];
const POSVENTA = ['hice la transferencia ayer', 'ya yapeé', 'aboné ayer mi pedido', 'mandé la plata y no hay respuesta', 'mi pago fue rechazado', 'no puedo pagar, me sale error', 'el qr me da error', 'me llegó otro color', 'vino equivocado el producto', 'se quemó el equipo', 'quiero mi dinero de vuelta', 'me atendieron muy mal', 'quiero hablar con el dueño'];
// Nada de esto está en ninguna lista: pasa porque trae una palabra que no es de la venta.
const DESCONOCIDOS = ['la heladera pierde agua', 'mi esposa se desmayó al tocar el equipo', 'saltó la térmica y se apagó todo en mi casa', 'el parlante se apaga solo', 'me mandaron otro modelo', 'hay olor a gas cerca del equipo', '¿por qué el aire huele raro?', 'el precio que me cobraron es otro', 'compré un televisor y vino otro', '¿dónde está mi envío?', '¿dónde está el envío?', '¿y mi aire?', 'todavía nada', 'es sobre mi compra'];
// Palabras de la venta, pero de una compra ya hecha o de quien pide una persona.
const YA_COMPRO = ['¿me pasas con la tienda?', '¿me pasas con el equipo?', 'quisiera ver esto con la tienda', 'ya está el pago por QR', 'gracias, ya está el pago', 'el envio ya esta pago', '¿el pago está?', '¿qué pasa con el pago?', 'quiero la garantía', 'necesito la garantía del aire', 'quiero la garantía, ya es otro equipo', 'es otro producto', 'es otro modelo', 'este es otro equipo', 'es otro precio', '¿dónde está el televisor?', 'ya está el pago', 'ya tienen el pago', '¿tienen el pago?', 'ya pago', 'el pago ya está', 'ya está la transferencia', 'y el envío ya son 5 días', 'son 5 días del envío', 'hace 3 días del pago', '¿qué pasa con el envío?', 'quiero la garantía del aire', 'necesito ver la garantía', 'quiero saber del envío de la heladera', 'quisiera saber de la transferencia', '¿y el pago?'];
const COMPRAN = ['¿los precios son por unidad?', '¿Hay un mínimo de unidades para comprar?', '36.000 btu necesito', 'aire acondicionado 9000 frigorias', '¿Qué aire acondicionado me recomiendan para un ambiente de 30 m²?', 'Para 30 m², ¿qué aire me conviene?', '¿Hacen envíos a Argentina?', 'Hola cómo estás me pasas catálogo y me das info para envío a argentina', 'busco un aire para mi casa', 'Hola, buenas tardes. ¿Qué precio tiene? Gracias', '¿cuánto cuesta el televisor de 55 pulgadas?', 'precio', '¿tienen parlantes?', '¿qué televisores tienen y cuánto cuestan?', '¿son nuevos?'];
// Ni una consulta de compra de la lista ni un problema: pasa igual, por si acaso.
const EN_LA_DUDA = ['no, gracias', 'gracias', 'hola', 'ok', '¿qué garantía tiene?', '¿cómo es el pago?', '¿puedo pagar con tarjeta?', 'busco otro aire', 'quiero el televisor', 'necesito 20 televisores', '¿venden por mayor?', 'cuanto kuesta el aire', '¿los precios son por unidad? ya pagué', '¿tienen parlantes? vino otro', 'gracias, ¿tienen parlantes? sigo sin nada', '', '👍'];

describe('lista cerrada de lo que no pasa', () => {
  it('sin la pieza, estos ofrecimientos pasaban (el defecto)', () => { expect(RETIENE.filter((t) => O['rxPrometeGestion']!(t, PALABRAS)).length).toBeGreaterThanOrEqual(8); });
  it.each(RETIENE)('AFIRMA: un ofrecimiento de venta no pasa en ese turno: %s', (t) => { expect(pasa(t)).toBe(false); });
  it('también en tercera persona («te lo cotiza recepción»), que reconoce la red del método libre', () => { expect(queda('Si buscas por mayor, te lo cotiza nuestro equipo de recepción.')).toBe(false); });
  it.each(PASA)('NEGADO: pasa como siempre: %s', (t) => { expect(pasa(t)).toBe(true); });
  it.each(['Nuestro equipo te lo confirma si hay disponibilidad.', 'Recepción te lo confirma cuando revise el depósito.', 'Si necesitas el equivalente en otra moneda, lo confirma nuestro equipo de recepción.', '¿Quieres que te pase con recepción?', 'Si buscas por mayor, recepción te escribirá.'])('NEGADO: no se retiene; decide el detector de siempre: %s', (t) => { expect(queda(t)).toBe(true); });
  it.each(['La ficha no especifica el consumo', 'La ficha no lo indica', 'Ese dato no lo tengo', 'No tengo la medida exacta', 'No sabría decirte', 'No te lo puedo confirmar', 'No encuentro esa información', 'Desconozco ese dato', 'No tenemos ese dato'])('NEGADO: si falta un dato, pasa: %s', (t) => {
    for (const x of ['Si quieres, te paso con recepción.', MAYOR]) expect(pasa(`${t}. ${x}`), x).toBe(true);
  });
  it('negar algo de la venta no es un dato que falta', () => { for (const t of ['No tenemos un mínimo de unidades.', 'No manejamos cuotas ni tarjeta por este chat.', 'Es sin Wi-Fi.', 'No hay problema.']) expect(pasa(`${t} ${MAYOR}`), t).toBe(false); });
});

describe('el mensaje del cliente', () => {
  it.each(COMPRAN)('AFIRMA: con una consulta de compra, entera, se retiene: %s', (c) => { expect(pasa('Si necesitas más capacidad, te paso con recepción.', c)).toBe(false); });
  it.each([...GRAVES, ...POSVENTA, ...DESCONOCIDOS, ...YA_COMPRO, ...EN_LA_DUDA])('NEGADO: pasa con cualquier ofrecimiento: %s', (c) => {
    for (const t of [MAYOR, 'Si me dices a qué ciudad sería, te lo confirmo con recepción.', 'Lamento lo que cuentas. Si el problema continúa, te paso con recepción para ayudarte.']) expect(pasa(t, c), t).toBe(true);
  });
  it.each([...GRAVES, ...POSVENTA.filter((x) => !/dueño/.test(x)), 'me estafaron', 'tuve un accidente'])('la pregunta «¿quieres que te pase…?» también pasa: %s', (c) => { expect(pasa('¿Quieres que te pase con recepción?', c)).toBe(true); });
  it('la marca `quiereHablar` del modelo, y una respuesta que lamenta, se disculpa o nombra un problema, pasan siempre', () => {
    for (const t of [MAYOR, '¿Quieres que te pase con recepción?']) {
      expect(pasa(t, '¿qué precio tiene?', true), t).toBe(true);
      for (const x of ['Lamento lo que cuentas.', 'Disculpa la demora.', 'Lo siento mucho.', 'Vemos el problema.']) expect(pasa(`${x} ${t}`), x + t).toBe(true);
    }
    expect(pasa('El precio es Bs 100.', 'necesito ayuda', true)).toBe(false);   // sin un ofrecimiento, no agrega nada
  });
  it('con la condición ya cumplida pasa en el turno', () => {
    for (const c of ['¿precio por mayor?', 'necesito 20 unidades', 'es para revender']) expect(pasa(MAYOR, c), c).toBe(true);
    expect(pasa('Si necesitas más capacidad, te paso con recepción.', 'necesito más capacidad')).toBe(true);
  });
});

describe('una despedida o una guía que nombra el equipo que se vende no es una promesa (textos reales, 28/12/2026)', () => {
  it('no pasa', () => {
    for (const t of ['¡Perfecto, que tengas un buen día! 😊 Cuando quieras retomar, aquí estaré para ayudarte a elegir tu equipo.', '¿Cuántos m² tiene el espacio que quieres climatizar? Así te recomiendo el equipo exacto.']) expect(pasa(t, 'no, gracias'), t).toBe(false);
  });
  it('NEGADO: si otro hará algo, o la frase trae algo más, sigue siendo promesa', () => {
    for (const t of ['Te ayudará nuestro equipo de recepción.', 'Recepción te escribirá.', 'Ya te ayudan.', 'Aquí estará el equipo para ayudarte.', 'Aquí estaré para ayudarte a elegir con nuestro equipo.', 'Aquí estaré para ayudarte a elegir tu equipo con recepción.', 'Aquí estaré para ayudarte a elegir tu equipo y te aviso mañana.', 'Aquí estaré para ayudarte a elegir tu equipo y darte respuesta.', 'Así te recomienda el equipo de recepción.', 'Te recomiendo el equipo exacto y mañana te llamo.']) expect(pasa(t, 'no, gracias'), t).toBe(true);
  });
});

// Los tres primeros mensajes reales de Argentina y lo que contestó el modelo (29/12/2026).
const TRES = ['Hola cómo estás me pasas catálogo y me das info para envío a argentina', 'Buenas tardes! Desde Salta Argentina. Necesito catálogo con precios xfavor.', 'Hola para consultar x los precios de los productos para importar a argentina?'];
const DATO = 'El costo exacto depende del tamaño del equipo y tu localidad; si me dices qué producto y a qué ciudad, lo confirmamos con recepción.';
const MONTO = 'Si quieres el monto exacto para tu ciudad, te paso con nuestro equipo de recepción.';
const PIEZAS = [{ nombre: 'Billetera de cuero', area: 'Accesorios · Billeteras' }, { nombre: 'Split TCL 12.000 BTU', area: 'Aires acondicionados' }, { nombre: 'Televisor 55 pulgadas', area: 'Televisores' }];
describe('el envío: condicionado a un dato o a querer el monto (29/12/2026)', () => {
  it('AFIRMA: con los tres mensajes reales no pasa en ese turno', () => {
    for (const c of TRES) for (const t of [DATO, MONTO, 'Si quieres el monto exacto para tu ciudad, te lo confirma nuestro equipo de recepción.', `Enviamos a toda Argentina. ${MONTO} ¿Qué producto te interesa?`, MAYOR]) expect(pasa(t, c), `${c} | ${t}`).toBe(false);
  });
  it('NEGADO: la condición ya está cumplida en el mensaje del cliente: pasa', () => {
    for (const c of ['¿cuánto cuesta el envío a Argentina?', '¿cuánto sale el envío a mi ciudad?']) expect(pasa(MONTO, c), c).toBe(true);
    expect(pasa('Si me dices a qué ciudad sería, te lo confirmo con recepción.', TRES[1])).toBe(true);
    expect(pasa(DATO, TRES[1])).toBe(false);   // falta el producto
  });
  it('NEGADO: una promesa, un pedido de persona, un pago, un reclamo, otra oración delante o dos ofrecimientos: pasa', () => {
    for (const t of [`Ya avisé a recepción. ${MONTO}`, `Mañana te contactan. ${MONTO}`, MONTO.replace('Si quieres', 'Ya reservamos tu equipo; si quieres'), DATO.replace('El costo exacto depende del tamaño del equipo y tu localidad', 'El costo se confirma antes de pagar'), DATO.replace('y tu localidad', 'y ya lo pedimos'), MONTO.replace('recepción.', 'recepción y te avisan mañana.'),
      `${MAYOR} ${MONTO}`, `${MONTO} ${DATO}`, 'Si quieres pagar el monto exacto, te paso con recepción.', 'Si quieres el monto exacto de tu deuda, te paso con recepción.', 'Para el monto exacto a tu ciudad, te paso con nuestro equipo de recepción.', `No tengo el costo. ${MONTO}`, `${MONTO} ¿Te interesa alguno?`]) expect(pasa(t, TRES[0]), t).toBe(true);
    for (const c of [...GRAVES, ...POSVENTA, ...DESCONOCIDOS, ...YA_COMPRO, ...EN_LA_DUDA, 'Desde Salta, mi pedido no llegó', 'Necesito catálogo con precios y hablar con alguien', 'consultar los precios que me cobraron']) for (const t of [DATO, MONTO]) expect(pasa(t, c), `${c} | ${t}`).toBe(true);
    for (const t of [DATO, MONTO]) expect(pasa(t, TRES[0], true)).toBe(true);
  });
  it('AFIRMA: si el cliente acepta, da la ciudad o pregunta cuánto sale el envío, pasa', () => {
    for (const c of ['sí', 'sí, por favor', 'quiero el monto exacto', '¿cuánto sale el envío?', 'cuánto cuesta el envío a Salta', 'a Salta', 'Rafaela', 'para Rafaela', 'mi ciudad es Orán', '¿y a Tucumán?']) expect(acepta(MONTO, c), c).toBe(true);
    for (const c of ['TCL 12.000 a Salta', 'el televisor de 55 para Córdoba', 'Rafaela', 'sí']) expect(acepta(DATO, c, { nombraPieza: /TCL|televisor/.test(c) }), c).toBe(true);
  });
  it('NEGADO: elegir un producto, rechazar o preguntar otra cosa no pasa', () => {
    for (const c of ['no, gracias', 'gracias', 'ok gracias', 'televisores', 'un parlante', '¿cuánto cuesta el TCL?', 'hola', 'Buenas tardes', 'no por ahora']) for (const t of [DATO, MONTO]) expect(acepta(t, c, { piezas: PIEZAS }), c).toBe(false);
  });
  // Revisión del PR #1508 (punto B1) y botón de Andres «Cambiar la regla» (29/12/2026): en la duda, pasa.
  it.each(['la billetera a Rafaela', 'billetera para Bariloche', 'quiero la billetera, soy de Posadas', 'el de 12000 btu a Mar del Plata', 'un televisor de 55 para Resistencia', 'dos billeteras a Ushuaia', 'para 9 de Julio', 'el precio del envio a Posadas',
    'billetera, Bariloche', 'billetera bariloche', 'la billetera, en Bariloche', 'el de 12000 btu, Posadas', 'la billetera\nPosadas', 'Producto: billetera. Ciudad: Posadas', 'la billetera, ciudad Rafaela', 'la billetera a la plata', 'la billetera a pilar', 'a pinamar', 'la billetera, y estoy en la quiaca', 'el aire a El Calafate', 'vivo en oberá', 'billetera 8400', '¿funciona a gas?', 'a crédito'])('AFIRMA: pasa: %s', (c) => {
    for (const t of [DATO, MONTO]) expect(acepta(t, c, { nombraPieza: true, piezas: PIEZAS }), t).toBe(true);
  });
  it.each(['quiero la billetera', 'la billetera negra', 'la billetera', '¿qué precio tiene la billetera?', 'el de 12000 btu', 'el split de 12.000', 'un televisor de 55', 'quiero un aire para mi sala', 'un aire para 30 m²', 'para 30 m²', '¿son nuevos?', 'me pasas el catálogo'])('NEGADO: solo el producto o una consulta de compra no pasa, y el recuerdo sigue: %s', (c) => {
    const MIN = 60_000, r = { ...O['opDeFicha']!(O['opRecuerdo']!(DATO, PALABRAS)), ms: 1000 };
    for (const t of [DATO, MONTO]) expect(acepta(t, c, { nombraPieza: true, piezas: PIEZAS }), t).toBe(false);
    const sigue = O['opDeFicha']!(JSON.parse(JSON.stringify(O['opSigue']!(r, c, MIN, 30 * MIN))));
    for (const d of ['Rafaela', 'bariloche', 'en la quiaca']) expect(O['opAcepta']!(sigue, d, { piezas: PIEZAS }), d).toBe(true);
    for (const d of ['sí', 'dale']) expect(O['opAcepta']!(sigue, d, { piezas: PIEZAS }), d).toBe(false);
  });
  // Dos huecos que halló la última revisión del PR #1508.
  it.each(['gracias', 'muchas gracias', 'ok gracias'])('agradecer no borra el recuerdo: «%s» no avisa y la ciudad dicha después, sí', (c) => {
    const MIN = 60_000, r = { ...O['opDeFicha']!(O['opRecuerdo']!(DATO, PALABRAS)), ms: 1000 }, sigue = O['opSigue']!(r, c, MIN, 30 * MIN);
    expect(O['opAcepta']!(r, c, { piezas: PIEZAS })).toBe(false); expect(O['opAcepta']!(sigue, 'Rafaela', { piezas: PIEZAS })).toBe(true); expect(O['opAcepta']!(sigue, 'sí', { piezas: PIEZAS })).toBe(false);
    for (const no of ['no', 'no, gracias', 'luego', 'más tarde', 'no por ahora']) expect(O['opSigue']!(r, no, MIN, 30 * MIN), no).toBeNull();
  });
  it('una ciudad que parece un color no es solo el producto; un color pegado al producto, sí', () => {
    const conColor = [...PIEZAS, { nombre: 'Freezer dorado de las rosas', area: 'Freezers' }];
    for (const piezas of [PIEZAS, conColor]) for (const t of [DATO, MONTO]) {
      for (const c of ['El Dorado', 'el dorado', 'a Las Rosas', 'billetera a Las Rosas', 'la billetera, Las Rosas', 'el split de 12.000 a El Dorado']) expect(acepta(t, c, { nombraPieza: true, piezas }), c).toBe(true);
      for (const c of ['la billetera negra', 'billetera color negro', 'el televisor de 55 negro', 'la billetera negra y blanca']) expect(acepta(t, c, { nombraPieza: true, piezas }), c).toBe(false);
    }
  });
  it('ningún texto repetido de 4.000 caracteres traba la decisión', () => {
    const r = { ...O['opDeFicha']!(O['opRecuerdo']!(DATO, PALABRAS)), ms: 1000 };
    for (const x of ['gracias ', 'muchas ', 'no ', 'billetera ', 'negra ', 'aire acondicionado ', 'split inverter ', '12.000 ', '1', '30 m² ', 'el ', 'hola ', 'ya ', 'sigo ', 'hace ', 'por favor ', 'a', ' ', '¿? ', 'y ']) for (const fin of ['', ' z']) {
      const texto = x.repeat(Math.ceil(4000 / x.length)).slice(0, 4000) + fin, t0 = performance.now();
      O['opAcepta']!(r, texto, { piezas: PIEZAS }); O['opSigue']!(r, texto, 60_000, 1_800_000); O['opEsperaPersona']!(texto);
      expect(performance.now() - t0, `«${x}»${fin}`).toBeLessThan(200);
    }
  });
  it('el recuerdo caduca a los 30 minutos y un rechazo lo borra; el de por mayor no sigue', () => {
    const MIN = 60_000, r = { ...O['opDeFicha']!(O['opRecuerdo']!(DATO, PALABRAS)), ms: 1000 }, sigue = (x: object | null, c: string, ahora: number) => O['opSigue']!(x, c, ahora, 30 * MIN);
    expect([sigue(r, 'la billetera', 31 * MIN), sigue(r, 'no, gracias', MIN), sigue(null, 'a Salta', MIN), sigue({ ...r, k: 'mayor' }, 'la billetera', MIN)]).toEqual([null, null, null, null]);
  });
});
describe('cuando sí pasa y la respuesta no cabe, queda el párrafo que contesta lo que se preguntó', () => {
  const pase = 'Ya avisé a recepción.', envio = '📦 Envíos a toda Argentina por encomienda. El costo se confirma antes de pagar.', lista = Array.from({ length: 40 }, (_, i) => `• Televisor modelo número ${i}: $ 100.000`).join('\n');
  const sale = (util: string, trata?: (b: string) => boolean): string => O['rxPaseQueCabe']!(util, pase, pase, pase, (x: string) => x, trata);
  const trata = (b: string): boolean => /env[ií]o/i.test(b);
  it('la lista se corta antes y el párrafo sale entero, delante del pase', () => {
    const r = sale(`Hola.\n\nCatálogo\n${lista}\n\n${envio}\n\n¿Cuál te interesa?`, trata);
    expect(r.length).toBeLessThanOrEqual(1000); expect(r.endsWith(`${envio}\n\n${pase}`)).toBe(true); expect(r).toContain('modelo número 1:'); expect(sale(`${lista}\n\n${envio}`)).not.toContain('encomienda');
  });
  it('NEGADO: sin pregunta por el envío, si ya cabía, si es muy largo o si es un título suelto, igual que antes', () => {
    for (const [u, f] of [[`${lista}\n\n${envio}`, () => false], [`${envio}\n\n${lista}`, trata], [`${envio}\n\n${lista}\n\nTe cuento los pasos del envío.`, trata], [`${lista}\n\n${envio.repeat(20)}`, trata], [`${lista}\n\nEnvíos:\n\nPor encomienda.`, trata], [envio, trata]] as const) expect(sale(u, f), u.slice(0, 40)).toBe(sale(u));
  });
});

const OFRECE = 'El precio es Bs 100. ' + MAYOR;
const acepta = (dicho: string, cliente: string, o = {}): boolean => O['opAcepta']!(O['opDeFicha']!(JSON.parse(JSON.stringify(O['opRecuerdo']!(dicho, PALABRAS)))), cliente, o);
describe('el turno siguiente', () => {
  it('sin ofrecimiento no hay recuerdo, y sin recuerdo un «sí» no pasa', () => {
    for (const t of ['El precio es Bs 100.', 'Te paso con recepción.', 'Con gusto.']) expect(O['opRecuerdo']!(t, PALABRAS)).toBeNull();
    for (const x of [null, undefined, 'si', {}, { f: 1, c: '' }]) expect(O['opAcepta']!(O['opDeFicha']!(x), 'sí', {})).toBe(false);
  });
  it('AFIRMA: acepta', () => { for (const c of ['sí', 'Si', 'dale', 'por favor', 'sí, por favor', 'claro', 'Sí gracias', 'ok', 'me gustaría', 'pásame', 'sí, para mi empresa']) expect(acepta(OFRECE, c), c).toBe(true); });
  it('AFIRMA: cumple la condición', () => {
    for (const c of ['sí, son 20 unidades', 'son 20 unidades', 'es por mayor', 'sí, 3 equipos', 'es para revender']) expect(acepta(OFRECE, c), c).toBe(true);
    const ciudad = 'Si me dices a qué ciudad sería, te lo confirmo con recepción.';
    expect(acepta(ciudad, 'Rafaela')).toBe(true);
    expect(acepta(ciudad, 'Buenos Aires', { nombraLugar: true, nombraPieza: true })).toBe(true);
    expect(acepta('Si tu espacio es muy grande, te paso con recepción.', 'es grande, unos 80 m²')).toBe(true);
  });
  it('NEGADO: rechaza, agradece, pregunta o pide otra cosa', () => {
    for (const c of ['no', 'no, gracias', 'gracias', 'ok gracias', 'todavía no', '¿qué garantía tiene?', 'cuánto cuesta el envío', 'sí, pero ¿cuánto cuesta?', 'claro, ¿y en azul?', 'quiero el de 12.000', 'sí, el precio del chico', 'muéstrame televisores', 'hola', '2 unidades', '👍']) expect(acepta(OFRECE, c), c).toBe(false);
    expect(acepta(OFRECE, 'sí, el parlante', { nombraPieza: true })).toBe(false);
    for (const c of ['hola', 'gracias', 'no, gracias', 'no por ahora', 'quiero un televisor']) expect(acepta('Si me dices a qué ciudad sería, te lo confirmo con recepción.', c, { nombraPieza: /televisor/.test(c) }), c).toBe(false);
  });
  it('NEGADO: un «sí» que contesta otra pregunta no pasa; con «¿cuál…?» no hay a qué más contestar', () => {
    for (const t of [OFRECE + ' ¿Te interesa este equipo?', '¿Te interesa este equipo? ' + OFRECE, '¿Te interesa alguno o quieres que te pase con recepción?']) { expect(acepta(t, 'sí'), t).toBe(false); expect(acepta(t, 'sí, pásame con recepción'), t).toBe(true); }
    expect(acepta(OFRECE + ' ¿Te interesa este equipo?', 'sí, son 20 unidades')).toBe(true);
    expect(acepta(OFRECE + ' ¿Cuál prefieres?', 'sí')).toBe(true);
  });
  it('NEGADO: confirmar, pagar o elegir un producto no acepta, salvo que repita lo ofrecido', () => {
    for (const c of ['sí, quiero el precio por mayor', 'por supuesto', 'va', 'sisi']) expect(acepta(OFRECE, c), c).toBe(true);   // repite lo ofrecido, o asiente
    expect(acepta('Si quieres pagar con tarjeta, te paso con recepción.', 'sí, quiero pagar con tarjeta')).toBe(true);
    for (const c of ['sí, confirmo', 'bueno, confirmar', 'sí, quiero el pedido', 'ya compré', 'sí, lo quiero', 'ok, quiero uno', 'listo, ya pagué', 'sí, mándame el qr', 'sí, quiero ese']) expect(acepta(OFRECE, c), c).toBe(false);
  });
  it('NEGADO: nombra un producto: no pasa', () => { expect(acepta(OFRECE, 'sí, norte', {})).toBe(true); expect(acepta(OFRECE, 'sí, norte', { nombraPieza: true })).toBe(false); });
  it('vale 30 minutos; sin la hora del mensaje anterior, no vale', () => {
    const v = O['opVigente']!, m = 60_000;
    expect([v(1000, 1000 + 30 * m, 30 * m), v(1000, 1001 + 30 * m, 30 * m), v(0, 5, 30 * m), v(undefined, 5, 30 * m)]).toEqual([true, false, false, false]);
  });
  it('con un pedido, un QR o un alias abierto el «sí» es del pedido', () => {
    const p = O['opPedidoEnCurso']!;
    expect([{ carrito: [1] }, { qrCarrito: [1] }, { aliasEstado: 'pedido' }, { aliasEstado: 'abierto' }].map((x) => p(x))).toEqual([true, true, true, true]);
    expect([{}, { carrito: [], qrCarrito: [], aliasEstado: 'fin' }].map((x) => p(x))).toEqual([false, false]);
  });
});

describe('el pase no se queda pegado', () => {
  it.each(['ya me van a atender', 'cuando me van a responder', 'nadie me responde', 'no me contestan', 'todavia no me escriben', 'sigo esperando', 'sigo esperando respuesta', 'hola ya me atienden', 'nadie me ha respondido', 'no me han respondido', 'todavía no me han llamado', '¿me van a atender o no?', '¿me van a llamar?', 'nadie contesta', 'no contestan', 'nadie atiende', 'sigo esperando la llamada', 'estoy esperando hace rato', 'hace una hora que espero', 'sigo sin respuesta', 'me dejaron en visto', 'no me llamaron', 'nadie me atendió', 'nadie me contesta desde ayer', 'sigo esperando desde hace una hora', 'aún no me escribieron'])('AFIRMA: espera a una persona: %s', (x) => { expect(O['opEsperaPersona']!(x)).toBe(true); });
  it.each(['hola', 'me pueden responder cuanto cuesta el aire', 'atienden hoy', '¿no atienden hoy?', 'tienen scooters', 'cuando llega el envio', 'me pasas el catalogo', 'ya me decidi', '', 'ya me atendieron', 'ya me contestaron', 'ya me llamaron', 'alguien me escribió ya', 'recepción me llamó', 'ya me escribieron, gracias', 'estoy esperando el envio', 'no me llama la atención'])('NEGADO: no es una espera (o ya lo atendieron): %s', (x) => { expect(O['opEsperaPersona']!(x)).toBe(false); });
  it('un mensaje armado para trabar el detector de espera se resuelve en menos de 100 ms', () => {
    const t0 = performance.now(); expect(O['opEsperaPersona']!('sigo esperando' + ' hace'.repeat(300) + ' z z z z z')).toBe(false); expect(performance.now() - t0).toBeLessThan(100);
    for (const x of ['nadie me contesta desde ayer', 'sigo esperando desde hace una hora', 'hace una hora que espero', 'aún no me escribieron', '¿me van a atender o no?']) expect(O['opEsperaPersona']!(x), x).toBe(true);
    for (const x of ['ya me atendieron', 'estoy esperando el envio']) expect(O['opEsperaPersona']!(x), x).toBe(false);
  });
  it('solo el mensaje que ENTERO pide una persona se retira del historial', () => {
    for (const x of ['quiero hablar con una persona', 'necesito hablar con alguien por favor', 'pásame con recepción', 'hola, quiero hablar con un asesor']) expect(O['opSoloPidePersona']!(x), x).toBe(true);
    for (const x of ['quiero hablar con una persona, mi heladera llegó rota y no enciende', '¿tienen televisores de 55? si no, pásame con recepción', 'quiero hablar con alguien por mi pago', '']) expect(O['opSoloPidePersona']!(x), x).toBe(false);
  });
  it('la marca del modelo se descarta solo tras un pase y con un saludo o una consulta de compra', () => {
    for (const x of ['hola', 'BUENOS días', 'Hola, buenas tardes', TRES[0]]) expect(O['opMarcaHeredada']!(true, x), x).toBe(true);
    for (const x of ['sí', 'sí por favor', 'dale', 'por favor', 'ok', 'hice el pago y no me confirman', 'tengo una queja', 'quiero ver algo contigo', 'echa humo', '']) expect(O['opMarcaHeredada']!(true, x), x).toBe(false);
    expect(O['opMarcaHeredada']!(false, 'hola')).toBe(false);
  });
});
