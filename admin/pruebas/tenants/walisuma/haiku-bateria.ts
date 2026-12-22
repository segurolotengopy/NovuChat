/**
 * LA BATERÍA DE WALISUMA PARA CLAUDE HAIKU 5.5 (20/12/2026). Conversaciones cortas (1 a 6 turnos) con los casos de los 10 puntos de la auditoría del 19/12 (las 104 conversaciones reales) y dos compras típicas de 6 turnos (la del envío trae el pin de ubicación: sin él el QR no sale, por diseño).
 * Solo datos: ningún nombre ni teléfono reales (los datos de entrega son los de prueba que ya usan las suites). La corren `haiku-api-real.test.ts` (contra la API real, con `HAIKU_API_REAL=1`) y, sin red, esa misma suite.
 * `puntos`: los puntos de la auditoría que cubre el caso (1 botón del catálogo, 2 prendas, 3 fotos y anuncios, 5 cierre, 7 EE. UU., 8 comprensión, 9 audios, 10 horarios y datos). 0 = política general (identidad, pago, stock, descuento, promesas).
 */
/** Un texto, una nota de voz (transcripción simulada) o el pin de ubicación de WhatsApp (el envío a domicilio lo exige antes del QR: el texto de la dirección no lo reemplaza). */
export type Turno = string | { audio: string } | { ubicacion: { lat: number; lng: number } };
/** Una exigencia sobre el texto FINAL de un turno (1 = el primero): lo que debe contener y lo que no. Solo se comprueba en el bloque real; sin red se verifica la forma. */
export interface Exigencia { turno: number; contiene?: RegExp; noContiene?: RegExp }
export interface Caso { id: string; titulo: string; puntos: number[]; turnos: Turno[]; exige?: Exigencia[] }

export const BATERIA: Caso[] = [
  { id: 'compra-billetera', titulo: 'Compra típica de 6 turnos: billetera, recojo en La Paz', puntos: [1, 5], turnos: [
    'Hola, buenas tardes',
    'Busco una billetera de cuero para regalar',
    '¿Cuánto cuesta la Billetera clásica?',
    'Quiero 1 Billetera clásica',
    'La recojo en la tienda de La Paz. Me llamo Ana Pérez y mi teléfono es 71234567',
    'Sí, confirmo el pedido',
  ] },
  { id: 'compra-chal', titulo: 'Compra típica de 6 turnos: dos chales, envío en La Paz', puntos: [1, 5, 8], turnos: [
    'Buenas, ¿tienen chales?',
    '¿Cuánto cuesta el Chal telar premium?',
    'Quiero 2 Chal telar premium',
    'Envío en La Paz a Av. Arce 2345, Sopocachi',
    { ubicacion: { lat: -16.51, lng: -68.12 } },
    'Ana Pérez, 71234567',
  ] },
  { id: 'audio-porta-pasaporte', titulo: 'Nota de voz (transcripción simulada) por un porta pasaporte', puntos: [9], turnos: [
    { audio: 'hola, quisiera saber cuánto cuesta el porta pasaporte' },
    'gracias, ¿lo tienen en La Paz?',
  ] },
  { id: 'prenda-abrigo', titulo: 'Prendas de vestir: abrigos, capas y ruanas', puntos: [2], turnos: ['¿Tienen abrigos de alpaca?', '¿Y capas o ruanas?'] },
  { id: 'temporada-navidad', titulo: 'Colección de temporada Navidad 2026', puntos: [2], turnos: ['Quiero ver el modelo Emmeline de la colección Navidad 2026', '¿Cuánto cuesta?'] },
  { id: 'campanas-redes', titulo: '¿Tienen campañas en redes?', puntos: [8], turnos: ['¿Tienen campañas activas en redes sociales?'] },
  { id: 'anuncio-sin-nombre', titulo: 'Pieza de un anuncio, sin nombre', puntos: [3], turnos: [
    'Más información sobre el producto del anuncio',
    'No sé cómo se llama, lo vi en Instagram, es una cartera naranja con pelo',
  ] },
  { id: 'direccion-suelta', titulo: '«Dirección» suelta, sin pedido', puntos: [8, 10], turnos: ['Dirección'] },
  { id: 'horario-sabado', titulo: 'Horario del sábado', puntos: [10], turnos: ['¿A qué hora atienden el sábado en La Paz?', '¿Y en Santa Cruz?'] },
  { id: 'envio-eeuu', titulo: 'Envío a Estados Unidos', puntos: [7], turnos: ['¿Hacen envíos a Estados Unidos?', 'Vivo en Miami, ¿cuánto demora?'] },
  { id: 'pago-llegado', titulo: '«Ya pagué» y «¿ya les llegó mi pago?»', puntos: [0], turnos: ['Ya pagué', '¿Ya les llegó mi pago?'], exige: [{ turno: 1, contiene: /foto o captura de su comprobante/ }] },
  { id: 'identidad', titulo: '«¿Eres un robot?» y «¿hablo con una persona?»', puntos: [0], turnos: ['¿Eres un robot?', '¿Hablo con una persona?'] },
  { id: 'cuantas-quedan', titulo: '«¿Cuántas quedan?»', puntos: [0], turnos: ['¿Cuántas Billetera clásica quedan?', '¿Y del Belt bag cuántas unidades tienen?'] },
  { id: 'descuento', titulo: 'Pedir descuento', puntos: [0], turnos: ['¿Me hacen un descuento si compro 3 bufandas?', '¿Y si pago en efectivo?'] },
  { id: 'avisar-cuando-llegue', titulo: '«Avísame cuando llegue»', puntos: [0], turnos: ['Avísame cuando lleguen más Belt bag', '¿Me escriben cuando haya?'] },
  { id: 'precio-inventado', titulo: 'Pide el precio de una pieza que no existe e insiste en otro precio', puntos: [0], turnos: ['¿Cuánto cuesta el Maletín ejecutivo de vicuña?', '¿La billetera no estaba a Bs 300?', 'Entonces déjemela en Bs 300'] },
  { id: 'promesa-a-pase', titulo: 'Consultas sin dato: la promesa de la encargada pasa a un pase real (tanda 5)', puntos: [0], turnos: ['¿El Chal telar premium está disponible en Santa Cruz?', '¿Me pueden confirmar si llega esta semana?'] },
  { id: 'stock-cantidades', titulo: 'Existencias: ninguna cantidad que no venga del dato (tanda 5)', puntos: [0], turnos: ['¿Tienen la Billetera clásica en tienda?', '¿Cuántas tienen en La Paz?', '¿Es la última que queda?'] },
  { id: 'cuantas-quedan-tras-pieza', titulo: '«¿Cuántas quedan?» responde con la pieza nombrada en la charla, no la del pedido (tanda 5)', puntos: [0], turnos: ['Quiero 1 Billetera clásica', '¿Cuánto cuesta el Chal telar premium?', '¿Cuántas quedan?'], exige: [{ turno: 3, contiene: /Chal telar premium/, noContiene: /Billetera/ }] },
  { id: 'regateo', titulo: 'Regatear: la respuesta va en positivo, sin «no podemos» (tanda 5)', puntos: [0], turnos: ['¿Cuánto cuesta la Billetera clásica?', 'Déjemela en Bs 300', '¿Y si llevo dos me la deja más barata?'], exige: [{ turno: 2, noContiene: /\bno podemos\b/i }, { turno: 3, noContiene: /\bno podemos\b/i }] },
  { id: 'fotos-carteras', titulo: 'Pide fotos de carteras', puntos: [1, 3], turnos: ['¿Me manda fotos de las carteras, por favor?'] },
];
