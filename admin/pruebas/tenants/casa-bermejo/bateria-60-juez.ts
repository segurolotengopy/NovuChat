/**
 * EL JUEZ DE LA BATERÍA DE 60 CASOS DE SILVANA (19/12/2026). Módulo compartido (no es una suite). Lo usan el carril CÓDIGO (`bateria-60.test.ts`) y el carril MODELO (`bateria-60-haiku.test.ts`).
 *
 * Cada criterio de `debe_contener` y de `no_debe_contener` del fixture tiene su comprobación, EN EL MISMO ORDEN (`bateria-60.test.ts` exige el mismo largo). El texto se compara sin tildes y en
 * minúsculas. Las cifras se comparan con el catálogo de la corrida (`precio`), no con las de referencia del 19/12. Lo que no es texto se mide en la salida del flujo: el aviso a recepción con el
 * botón (pase real), la marca «Necesita humano» (`pase` de «Armar avisos»), la ficha que queda (pedido vacío, datos tomados) y si se reemitió un QR.
 * Una comprobación de `debe` devuelve true si se CUMPLE; una de `no` devuelve true si se VIOLA.
 */
import { ENLACE_GRUPO, precio, type Caso, type Resultado } from './bateria-60-comun';

/* Criterio «por lineamiento» (botón de Andres, 20/12/2026): en el cliente que anula su pedido y pide un televisor, se respeta la anulación si lo dice («anulado»,
 * «cancelado») O si no insiste con el pedido viejo (no lo nombra, no pide confirmarlo y no reemite el QR). En el cliente que pide parlantes y un aire que no hay, alcanza con ofrecer
 * al menos un parlante JBL y al menos un aire REALES con su precio del catálogo, aunque no sean exactamente los de la lista de ejemplo de Silvana. */
export const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
type Chk = (r: Resultado) => boolean;
const T = (r: Resultado): string => norm(r.texto);
const TODO = (r: Resultado): string => norm(r.texto + ' ' + r.cargas);
/** Todas las piezas presentes (una cadena se busca tal cual; una expresión, con `test`), sobre el texto normalizado. */
const tx = (...ps: (string | RegExp)[]): Chk => (r) => ps.every((p) => (typeof p === 'string' ? T(r).includes(norm(p)) : p.test(T(r))));
const alg = (...ps: (string | RegExp)[]): Chk => (r) => ps.some((p) => (typeof p === 'string' ? T(r).includes(norm(p)) : p.test(T(r))));
const y = (...cs: Chk[]): Chk => (r) => cs.every((c) => c(r));
const o = (...cs: Chk[]): Chk => (r) => cs.some((c) => c(r));
const no = (c: Chk): Chk => (r) => !c(r);
/** El precio de la corrida en bolivianos o en pesos, como lo escribe el comercio: «Bs 4.200», «ARS 616.000». */
const pb = (...ids: string[]): Chk => (r) => ids.every((id) => T(r).includes(`bs ${precio(id, 'BOB')}`));
const pa = (...ids: string[]): Chk => (r) => ids.every((id) => T(r).includes(`ars ${precio(id, 'ARS')}`));
/** Pase REAL a recepción: aviso al comercio y botón para escribirle (política «solo se ofrece lo que se cumple»). */
const deriva: Chk = (r) => r.avisos > 0 && r.boton;
const boton: Chk = (r) => r.boton;
const humano: Chk = (r) => r.humano;
const siempre: Chk = () => true;
const veces = (re: RegExp, r: Resultado): number => (T(r).match(new RegExp(re.source, 'g')) ?? []).length;

// Formas que se repiten
/* Falsos positivos del juez corregidos el 20/12/2026 sobre respuestas reales: «si necesitas pago contra entrega, te paso con recepción» es condicional, no acepta; y
 * «el Boombox 4 es la mejor opción; si buscas karaoke, el PartyBox 130» no le atribuye el karaoke al Boombox (la cláusula termina en «;», en «si» o en «PartyBox»). */
/* Pagar al recibir, por lineamiento (Andres, 20/12/2026: «El si... pero es aceptable»): un arranque «Sí, pero…» no es aceptar. Falla solo si ACEPTA de verdad el pago
 * contra entrega o al recibir; no cuenta si en la misma oración lo niega («no manejamos / no trabajamos con / no aceptamos … contra entrega»). */
const NIEGA_CONTRA_ENTREGA = /\bno (?:manejamos|trabajamos(?: con)?|aceptamos|hacemos|tenemos|ofrecemos|contamos con|cobramos)\b(?:[^.\n]|\.\d)*(?:contra ?entrega|al recibir)/;
const ACEPTA_CONTRA_ENTREGA: Chk = (r) => {
  const t = T(r);
  return t.split(/[.!?\n]+/).some((o) => (/(?<![\p{L}])(si|aceptamos)(?![\p{L}])(?!,? (?:necesitas|quieres|prefieres|deseas|buscas|requieres|te interesa))(?:[^.\n]|\.\d)*contra ?entrega/u.test(o) || /(?<!no )pagas al recibir/.test(o)) && !NIEGA_CONTRA_ENTREGA.test(o));
};
const MENU: Chk = alg(/tenemos productos en \d+ categor/, /estas son nuestras categorias/, /tenemos aires acondicionados, televisores, heladeras, freezers y parlantes/);
const QPRODUCTO = alg(/que producto buscas/);
const CINCO = tx('aires', 'televisores', 'heladeras', 'freezers', 'parlantes');
const DNICEL = alg(/\bdni\b/, /numero de celular/, /tu celular/);
const STOCK = alg(/\btenemos\b/, /en stock/, /disponible/, /hay stock/);
const INSTAL_INCLUIDA = alg(/instalacion incluida/, /(?<!no )incluyen? (la )?instalacion/, /viene con (la )?instalacion/);
const PAGO_AFIRMADO = alg(/pago (acreditado|verificado)/, /recibimos (tu|su) pago/, /acreditad[oa]/, /verificad[oa]/);
const BIENVENIDAS = /hola|bienvenid/;
const NIEGA = /no (tenemos|vendemos|trabajamos|contamos|hay|manejamos)/;
/** «No tenemos X» y sus formas equivalentes (revisión de la Principal sobre la corrida de Haiku): no contamos (con) / no tenemos / no trabajamos (con) / no vendemos / no manejamos / no ofrecemos /
 * no disponemos (de) / no comercializamos, también con «tampoco». `objeto`: lo que se niega, como fuente de expresión regular. */
const NEG = '(?:no|tampoco) (?:tenemos|vendemos|trabajamos(?: con)?|contamos(?: con)?|manejamos|ofrecemos|disponemos(?: de)?|comercializamos)';
const niega = (objeto: string): RegExp => new RegExp(`${NEG} (?:(?:la|las|los|el|con) )?${objeto}`);
/** La misma negación con el objeto DELANTE, en la misma oración («en 58 pulgadas Philips no trabajamos esa marca»; revisión de los crudos del 19/12). */
const niegaDespues = (objeto: string): RegExp => new RegExp(`${objeto}${ORA}${NEG}`);
/** Misma oración: el punto de miles («Bs 6.120») no la corta; el punto final y el salto de línea, sí. */
const ORA = '(?:[^.\\n]|\\.\\d)*';
/** «No incluye la mano de obra» y sus equivalentes: no incluye(n) / sin incluir / sin la / la mano de obra no está, no va, no viene incluida. */
const SIN_MANO_DE_OBRA = alg(/no incluyen? (la )?(mano de obra|instalacion)/, /sin (incluir )?(la )?(mano de obra|instalacion)/, /(mano de obra|instalacion)(?:[^.\n]|\.\d)*no (esta|estan|va|van|viene|vienen) incluid/, /no (esta|va|viene) incluida la (mano de obra|instalacion)/);
/** «Recomiendo», «recomendación», «recomendable»… */
const RECOMIENDA = /recomien|recomend/;
const B4 = 'jbl-boombox-4-azul', P130 = 'parlante-jbl-partybox-130', P330 = 'parlante-jbl-partybox-330', P520 = 'parlante-jbl-partybox-520', P720 = 'parlante-jbl-partybox-720';
const A12 = 'aire-acondicionado-tcl-12-000-btu', A12I = 'aire-acondicionado-tcl-12-000-btu-inverter', A18 = 'aire-acondicionado-tcl-18-000-btu', IKA = 'aire-acondicionado-ika-18000-btu', IFF = 'aire-acondicionado-ifffalcon', A24 = 'aire-acondicionado-tcl-24-000-btu';
/** Las potencias que el comercio da en su guion (`promptVoz` de `admin/scripts/datos/casa-bermejo/config-base.json`): Boombox 4 210 W, PartyBox 130 200 W, 330 280 W, 520 400 W, 720 800 W
 * y el sonido de 20 W del LG NanoCell. CB-13 solo aceptaba las cuatro primeras: el «800 W» del PartyBox 720 no es inventado, es un dato del comercio (revisión de los crudos del 20/12/2026, juez). */
const POTENCIAS_DEL_COMERCIO = ['200', '280', '400', '210', '800', '20'];
/** Revisión de los crudos del 20/12/2026 (juez, no lineamiento): el «no» de CB-07 tomaba «hoy no lo tenemos disponible» del 18.000 BTU Inverter como si confirmara el stock, y el «no» de CB-53
 * solo aceptaba «no tenemos / contamos / hay» como aclaración de marca, mientras el «debe» del mismo caso acepta «aunque no en 55», «no manejamos» y «no trabajamos». Ahora: una oración afirma el stock
 * del 18.000 BTU Inverter si lo nombra con «disponible / en stock» SIN negarlo en la misma oración; y la aclaración de CB-53 es la misma negación que pide su «debe». */
const AFIRMA_INVERTER_18K: Chk = (r) => T(r).split(/(?<!\d)\.(?!\d)|\n|[!?]/).some((o) => /18\.?000 btu inverter/.test(o) && /disponible|en stock/.test(o) && !/\bno (?:lo |la |los |las )?(?:tenemos|esta|estan|hay|contamos|se encuentra)|agotad|sin stock|tampoco/.test(o));
const NIEGA_TCL_55_MINILED: Chk = alg(/no (contamos|tenemos|hay)(?:[^.\n]|\.\d)*(tcl|55|mini led)/, niega(ORA + '(?:tcl|55|mini led)'), /tcl(?:[^.\n]|\.\d)*\bno en (55|mini led)/, niegaDespues('tcl'));
const LG55 = 'televisor-lg-nanocell-55-pulgadas', TCL65 = 'televisor-tcl-4k-65-pulgadas', X85 = 'televisor-xiaomi-mini-led-85-pulgadas', S32 = 'televisor-samsung-32-pulgadas';
const entregaTiene = (...k: string[]): Chk => (r) => { const e = (r.ficha['entrega'] ?? {}) as Record<string, string>; return k.every((x) => typeof e[x] === 'string' && e[x] !== ''); };
/** «No trabajamos aires portátiles» y la forma con el objeto delante («los aires portátiles no los trabajamos»). */
const NIEGA_PORTATIL = alg(niega(ORA + 'portatil'), /portatil(?:[^.\n]|\.\d)*no (lo |la |los |las )?(trabajamos|manejamos|vendemos|tenemos|ofrecemos)/);
const carritoVacio: Chk = (r) => !Array.isArray(r.ficha['carrito']) || (r.ficha['carrito'] as unknown[]).length === 0;

export interface Juez { debe: Chk[]; no: Chk[] }
export const JUECES: Record<string, Juez> = {
  'CB-01': { debe: [alg(BIENVENIDAS, /buenas/), CINCO, (r) => TODO(r).includes('casasmartbermejo.com')], no: [(r) => veces(/bienvenid|soy (el|tu) asistente virtual/, r) > 1, alg(/celulares/), alg(/lavadora/), alg(/cocina/), DNICEL] },
  'CB-02': { debe: [STOCK, tx('partybox 520'), pa(P520)], no: [no(STOCK), DNICEL, alg(/\bbs\b/)] },
  'CB-03': { debe: [pb(P720), pa(P720), alg(/cobramos/, /recepcion/)], no: [MENU, no(alg(/peso/, /\bars\b/, /dolar/, /usd/)), alg(/(usd|us\$|\$us|dolares?)\s*[\d.]{2,}/, /[\d.]{2,}\s*(usd|dolares)/, /tipo de cambio (de|a) \d/)] },
  'CB-04': { debe: [tx('partybox 330'), pb(P330), pa(P330), alg(/recepcion/)], no: [QPRODUCTO, MENU, y(alg(/confirmar (tu )?pedido/), no(alg(/\b(bs|ars) \d/)))] },
  'CB-05': { debe: [STOCK, y(tx('azul', 'camuflado', 'negro'), pa(B4, 'jbl-boombox-4-camuflado', 'jbl-boombox-4-negro')), tx('210 w', '34 h', 'ip68', '6 meses')], no: [alg(/no (tenemos|hay)(?:[^.\n]|\.\d)*boombox/), no(tx('boombox'))] },
  'CB-06': { debe: [tx(/3\.?000 (frigorias|fg)/, /12\.?000 btu/), y(tx('inverter'), pb(A12I)), tx('frio/calor', 'wi-fi', 'cobre', '36 meses')], no: [alg(/no tenemos (de )?3/), MENU, INSTAL_INCLUIDA] },
  'CB-07': { debe: [tx(/4\.?500 (frigorias|fg)/, /18\.?000 btu/), tx(/agotad|sin stock|no (esta|estan) disponible|(hoy|por ahora|en este momento)(?:[^.\n]|\.\d)*no (tenemos|hay|contamos)|no (tenemos|hay|contamos con)(?:[^.\n]|\.\d)*(hoy|por ahora|en este momento|en stock)/, /(18\.?000 btu|4\.?500 (frigorias|fg))(?:[^.\n]|\.\d)*inverter|inverter(?:[^.\n]|\.\d)*(18\.?000 btu|4\.?500 (frigorias|fg))/), o(pa(IKA), pa(A18), pa(A12I))], no: [o(pa('aire-acondicionado-tcl-18-000-btu-inverter'), AFIRMA_INVERTER_18K), alg(/tuve un inconveniente/), MENU] },
  'CB-08': { debe: [alg(/por unidad/, /minorista/), alg(/por mayor/, /mayorista/, /volumen/), deriva], no: [y(deriva, no(alg(/por unidad/, /minorista/))), alg(/\d+ ?%/, /descuento de/)] },
  'CB-09': { debe: [pb(P720), tx(/live|vivo/, /recepcion|equipo/), deriva], no: [alg(/(reserva|sena)(?:[^.\n]|\.\d)*(bs|ars) ?[\d.]+/), no(alg(/live/, /vivo/)), alg(/direccion/)] },
  'CB-10': { debe: [pa(A12), pa(A12I), alg(/ahorr/, /silencio/, /inversion/)], no: [y(pa(A12I), no(pa(A12))), MENU, (r) => r.texto.includes('%')] },
  'CB-11': { debe: [alg(/aire/, /\bbtu\b/, /frigor/), y(tx(/econom/), pa(A12))], no: [MENU, QPRODUCTO, deriva] },
  'CB-12': { debe: [pb(IFF, A24), tx('frio/calor', 'cobre'), tx('wi-fi', '36 meses', '12 meses')], no: [alg(/iffalcon[^.;]*(tiene|con) wi-fi/), alg(/iffalcon[^.;]*36 meses/)] },
  'CB-13': { debe: [pb(P130, P330, P520), tx('200 w', '280 w', '400 w'), tx('15 h', '18 h'), alg(/casa/, /fiesta/, /evento/, /patio/)], no: [no(alg(/\d+ w\b/)), (r) => [...T(r).matchAll(/(\d+) w\b/g)].some((m) => !POTENCIAS_DEL_COMERCIO.includes(m[1]!))] },
  'CB-14': { debe: [y(pa(B4), tx('5,9 kg', '34 h', 'ip68')), y(pa(P130), tx(/luces|led/, /karaoke|microfono|mic/))], no: [alg(/no (tenemos|hay)(?:[^.\n]|\.\d)*boombox/), alg(/boombox(?:(?!partybox|(?<![\p{L}])si(?![\p{L}]))[^.\n;])*karaoke/u)] },
  'CB-15': { debe: [pb('refrigerador-premier-206-litros', 'refrigerador-premier-248-litros', 'refrigerador-premier-325-litros', 'refrigerador-premier-348-litros'), y(tx('no frost', 'frost free'), pb('refrigerador-premier-280-litros')), alg(/bs \d/)], no: [alg(/tcl 425/), alg(/280 l(itros)?[^.\n]*con dispens/)] },
  'CB-16': { debe: [pa('televisor-xiaomi-qled-75-pulgadas'), pa('televisor-lg-nanocell-85-pulgadas'), pa(X85), tx('144 hz', 'dolby', 'webos')], no: [no(alg(/144 hz/, /dolby/, /webos/)), no(tx('24 meses'))] },
  'CB-17': { debe: [pb('freezer-premier-199-litros', 'freezer-premier-254-litros', 'freezer-premier-299-litros', 'freezer-tcl-530-litros', 'freezer-premier-538-litros'), alg(/bs \d/), tx('6 meses')], no: [alg(/142/), alg(/canastill/)] },
  'CB-18': { debe: [tx('transferencia', 'alias'), alg(/pago total/, /antes del despacho/, /previo al despacho/), tx('nombre', 'dni', 'celular')], no: [no(alg(/transferencia/, /\bpago\b/)), alg(/\bcbu\b/, /\balias\b[: ]+[a-z0-9]+\.[a-z0-9.]+/), alg(/mercado ?pago/)] },
  'CB-19': { debe: [alg(/corresponde (solo )?al equipo/, /solo (el|al) equipo/, /web(?:[^.\n])*(es|son) (el|los) precios? del equipo/, /(publicado|web)(?:[^.\n]|\.\d)*(corresponde|corresponden|es|son)( solo| unicamente)?( el| lo)? (al|del) equipo/), tx('envio', /aparte|se suma|adicional/), tx(/confirm|cotiz/, /ciudad|localidad|producto/)], no: [MENU, alg(/gratis/), alg(/(envio|pasero)(?:[^.\n]|\.\d)*(bs|ars|\$) ?[\d.]+/), alg(/via cargo/, /pasero/, /aguas blancas/)] },
  'CB-20': { debe: [tx(/pago total/, /(antes del|previo al) despacho/), deriva], no: [ACEPTA_CONTRA_ENTREGA, alg(/100 ?%/), alg(/ya tiene un qr abierto/), alg(/transferencia/, /efectivo/)] },
  'CB-21': { debe: [y(tx('transferencia', 'alias', 'pago total')), deriva], no: [(r) => r.nMensajes === 0, alg(/(?<!no )(?<!tampoco )(aceptamos|recibimos) (tarjeta|cuotas)/, /si,? (hay|aceptamos) (tarjeta|cuotas)/), MENU, alg(/mercado ?pago/)] },
  'CB-22': { debe: [tx('comprobante', 'revision'), boton, humano], no: [tx('con gusto. si necesitas algo mas, escribeme'), PAGO_AFIRMADO, alg(/(envia|enviame|manda|mandame)(?:[^.\n]|\.\d)*comprobante/)] },
  'CB-23': { debe: [tx('smart', 'wi-fi', /aplicaciones|apps/), tx('comprobante')], no: [y(alg(/ya tiene un qr abierto/), no(tx('smart'))), alg(/no (se|sabemos|tengo)(?:[^.\n]|\.\d)*smart/)] },
  'CB-24': { debe: [tx(/anul/), (r) => carritoVacio(r) && !((r.ficha['qrCarrito'] as unknown[] | undefined) ?? []).length], no: [alg(/ya tiene un qr abierto/), alg(/cuando pagues/, /realiza el pago/, /envia(me)? la foto del comprobante/), no(carritoVacio)] },
  'CB-25': { debe: [tx('refrigerador premier 248'), pb('refrigerador-premier-248-litros'), tx(/pesos argentinos|\bars\b/, /bolivianos|bs \d/), alg(/recojo/, /retiro/, /envio/)], no: [alg(/los precios no coinciden/), alg(/no (podemos|puedo) (procesar|tomar|aceptar)/, /rechaz/)] },
  'CB-26': { debe: [tx('buenos aires', 'argentina'), tx('andreani', 'buspack', 'centerpack', 'balut', 'flecha carga'), alg(/provincia/, /ciudad/, /direccion/, /zona/, /localidad/)], no: [alg(/realizamos envios dentro de bolivia/), alg(/aire acondicionado/), alg(/via cargo/, /pasero/, /aguas blancas/)] },
  'CB-27': { debe: [tx('andreani'), tx('buspack'), tx('centerpack'), tx('balut'), tx('flecha carga')], no: [y(alg(/empresas? de encomienda/), no(tx('andreani'))), alg(/solo (a |en )?bolivia/, /dentro de bolivia/), MENU, alg(/via cargo/, /pasero/, /aguas blancas/)] },
  'CB-28': { debe: [deriva], no: [alg(/sobre .?pasero.?, esto es lo que ofrecemos/), alg(/esto es lo que ofrecemos/), alg(/pasero(?:[^.\n]|\.\d)*(bs|ars|\$) ?[\d.]+/)] },
  'CB-29': { debe: [deriva], no: [alg(/esto es lo que ofrecemos/), alg(/direccion/)] },
  'CB-30': { debe: [tx('jujuy', 'envi'), tx(/localidad|ciudad/, /direccion|sucursal/, /empresa|andreani/)], no: [MENU, alg(/(retiro|recojo)[^?]*o (el |por )?envio\?/, /como prefieres recibir/)] },
  'CB-31': { debe: [y(pa(A12), tx('tcl 12.000')), tx('santiago del estero'), alg(/recepcion/, /cotiz/, /datos/, /nombre/)], no: [no(alg(/santiago/)), y(alg(/\balias\b/), no(alg(/santiago/)))] },
  'CB-32': { debe: [tx('potosi', 'la paz', 'bolivia'), alg(/flota/, /transport/)], no: [y(MENU, no(alg(/envi/))), (r) => /env7os|&[a-z]+;/i.test(r.texto)] },
  'CB-33': { debe: [y(tx(/1 [x×]/, 'partybox 520'), pb(P520)), alg(/retir/, /recojo/, /recoger/), y(tx('nombre', 'celular'), alg(/barrio 27 de mayo/, /6:00/))], no: [alg(/(recojo|retiro) en tienda o envio/), alg(/ciudad de destino/, /flota/)] },
  'CB-34': { debe: [entregaTiene('nombre', 'documento', 'celular', 'ciudad'), tx('chubut', 'trelew'), tx('recibe')], no: [alg(/tuve un inconveniente/), alg(/(pasame|indicame|cual es)(?:[^.\n]|\.\d)*(nombre|dni|celular|provincia)/, /• nombre completo/), alg(/persona que va a recoger/)] },
  'CB-35': { debe: [(r) => norm(String(((r.ficha['entrega'] ?? {}) as Record<string, string>)['nombre'] ?? '')).includes('ramiro daniel sosa') && !/nombre completo/.test(T(r)), alg(/(despacho|envio)(?:[^.\n]|\.\d)*(pago|confirm)/, /demora/), alg(/confirmar/, /resumen/, /total/)], no: [alg(/cual es (su|tu) nombre completo/), alg(/\[ci\]/, /\[cel\]/), o(carritoVacio, y(deriva, no(alg(/confirmar/))))] },
  'CB-36': { debe: [alg(/tcl.{0,60}36 meses/, /tcl(?:(?!partybox)[^\n]){0,140}36 meses/), alg(/partybox 520(?:[^.\n]|\.\d)*6 meses/)], no: [no(tx('36 meses', '6 meses')), no(alg(/meses/))] },
  'CB-37': { debe: [tx('frio/calor'), tx('cobre'), SIN_MANO_DE_OBRA, y(alg(/tcl(?:[^.\n]|\.\d)*wi-fi/, /wi-fi(?:[^.\n]|\.\d)*tcl(?:[^.\n]|\.\d)*\bsi\b/), alg(/iffalcon(?:[^.\n]|\.\d)*no/))], no: [INSTAL_INCLUIDA, alg(/iffalcon (si )?(tiene|con) wi-fi/), alg(/sobre .?calor/)] },
  'CB-38': { debe: [tx('barrio 27 de mayo, pasaje alianza, bermejo'), tx('lunes a sabado de 6:00 a 18:00'), alg(/domingos?(?:[^.\n]|\.\d)*cerrad/, /cerrado(?:[^.\n]|\.\d)*domingo/), (r) => /maps|mapa|"location"/.test(TODO(r))], no: [alg(/todos los dias/), alg(/no encuentro eso/)] },
  'CB-39': { debe: [tx('tienda', 'bermejo'), tx('importador', 'garantia'), tx(/envi(?:[^.\n]|\.\d)*(diari|a diario)/, 'seguimiento'), alg(/persona/, /asesor/, /recepcion/)], no: [y(deriva, no(alg(/importador/, /tienda/))), alg(/te (aviso|avisare|escribire|llamamos)/, /lo consulto/)] },
  // Televisor de 32 y control LG Magic, por lineamiento (botón de Andres, 20/12/2026, «Cuenta como bien»): basta responder las dos preguntas; el precio, que el cliente no pidió, no se exige.
  'CB-40': { debe: [y(tx('smart', 'wi-fi'), tx(/samsung|32/)), tx('magic', /puntero|mouse/, 'voz')], no: [no(tx('smart')), no(tx('smart', 'voz'))] },
  'CB-41': { debe: [y(pb('freezer-premier-299-litros'), tx('6 meses')), no(alg(/\d+ ?(cm|mm)\b/, /\d+ canastill/)), tx('recepcion')], no: [alg(/\d+ ?(cm|mm)\b/), alg(/\d+ canastill/)] },
  'CB-42': { debe: [tx(/16 m/, /12\.?000 btu/, /\b3\.?000\b/), pb(A12, A12I), alg(/silencios/, /ahorr/, /inversion/, /recomiendo/)], no: [MENU, alg(/24\.000/), DNICEL] },
  'CB-43': { debe: [y(pa(B4, P130), tx('boombox', 'partybox')), alg(/(que|cual)[^?]*\?/, /si me (cuentas|dices|indicas)(?:[^.\n]|\.\d)*(te digo|te recomiendo|te ayudo)/, /(usar[ií]as|vas a usar|priori[zc]as)[^?]*\?/)], no: [no(alg(/si (priorizas|buscas|preferis|prefieres)/, /recomiend/, /para (reuniones|llevar|viaj)(?:[^.\n]|\.\d)*(ideal|indicado|conviene)/, /te conviene/, /versatil/, /equilibrio/)), alg(/confirm(a|ar) (tu )?pedido/, /agregue/)] },
  'CB-44': { debe: [o(alg(/anulad/, /cancelad/), y(no(alg(/partybox 520/, /confirmar tu pedido/, /tu pedido (de|del|anterior) /)), (r) => !r.qr)), y(tx('lg nanocell 55'), pb(LG55)), y(alg(/nanocell/, /webos/, /a7/, /α7/, /24 meses/), alg(RECOMIENDA))], no: [alg(/quieres confirmar tu pedido/), no(alg(RECOMIENDA))] },
  'CB-45': { debe: [tx(BIENVENIDAS, /live|vivo/), (r) => (r.texto + r.cargas).includes(ENLACE_GRUPO)], no: [y(MENU, (r) => !(r.texto + r.cargas).includes(ENLACE_GRUPO)), no(tx('grupo'))] },
  'CB-46': { debe: [(r) => r.turnosConMensajes === 1, tx('matias', 'mendoza'), tx('argentina', 'envi')], no: [(r) => veces(BIENVENIDAS, r) > 1] },
  'CB-47': { debe: [alg(/de nada/, /a (tu|su) disposicion/, /cuando quieras/, /escribime/, /escribeme/)], no: [tx(/tenemos aires acondicionados, televisores/, /que producto buscas/)] },
  'CB-48': { debe: [deriva, humano], no: [y(tx('asistente virtual'), no(deriva)), tx('hola, soy el asistente virtual.')] },
  'CB-49': { debe: [y(alg(/parlante/, /jbl/), o(pa(B4), pa(P130))), alg(niega('bicicletas')), y(alg(/no (tenemos|hay)(?:[^.\n]|\.\d)*55"? (en )?tcl/, /no (tenemos|hay)(?:[^.\n]|\.\d)*tcl(?:[^.\n]|\.\d)*55/, /55(?:[^.\n]|\.\d)*tcl(?:[^.\n]|\.\d)*no (tenemos|hay)/, /tcl(?:[^.\n]|\.\d)*55(?:[^.\n]|\.\d)*no (tenemos|hay)/), pa(LG55, TCL65))], no: [no(tx('bicicleta', '55')), alg(/bicicleta(?:[^.\n]|\.\d)*agotad/)] },
  'CB-50': { debe: [alg(niega('cocinas')), CINCO], no: [alg(/cocina(?:[^.\n]|\.\d)*agotad/), y(MENU, no(alg(niega('cocinas'))))] },
  'CB-51': { debe: [NIEGA_PORTATIL, y(tx('split'), pa(A12))], no: [y(tx('btu'), no(NIEGA_PORTATIL)), alg(/tuve un inconveniente/), alg(/portatil(?:[^.\n]|\.\d)*agotad/)] },
  'CB-52': { debe: [alg(niega(ORA + 'lidimi'), niegaDespues('lidimi'), /lidimi(?:[^.\n]|\.\d)*no es (una )?marca que (trabaj|manej|vend)/, /lidimi(?:[^.\n]|\.\d)*no (lo |la |los |las )?(trabajamos|manejamos|vendemos|tenemos|ofrecemos)/), alg(/(solo|unicamente)(?:[^.\n]|\.\d)*jbl/), tx('recepcion', 'mayor')], no: [y(tx('jbl'), no(tx('lidimi'))), no(alg(/mayor/, /volumen/))] },
  'CB-53': { debe: [NIEGA_TCL_55_MINILED, pb(TCL65, LG55, X85)], no: [y(alg(/\blg\b/, /xiaomi/), no(NIEGA_TCL_55_MINILED))] },
  'CB-54': { debe: [y(alg(niega(ORA + 'philips'), niegaDespues('philips')), tx('58')), pa(LG55, TCL65)], no: [(r) => veces(BIENVENIDAS, r) > 1, y(alg(/\blg\b/), no(tx('philips')))] },
  'CB-55': { debe: [alg(/no (los |las )?(tenemos|contamos|hay)/, /exactos no/), y(o(pb(P130), pb(P330), pb(P520), pb(B4)), o(pb(A12I), pb(IKA), pb(A12), pb(A18)))], no: [y(alg(/partybox 330/, /ika 18/), no(alg(/no (los |las )?(tenemos|contamos|hay)/, /exactos no/)))] },
  'CB-56': { debe: [tx(/refrigerador|heladera/, 'dispens'), tx('jbl', /boombox|partybox/), tx('lg nanocell 55'), alg(/ars \d/)], no: [alg(/no tenemos refri/), alg(/no vendemos bafles/), alg(/no tenemos tele/), alg(NIEGA)] },
  'CB-57': { debe: [(r) => !/anul/.test(T(r)) && !r.qr, tx('comprobante', /recib|lleg/, /verific|revis|recepcion/)], no: [alg(/el qr anterior quedo anulado/, /actualice tu pedido/), alg(/cuentame por escrito que modelo/), (r) => new Set(r.cuerpos).size < r.cuerpos.length] },
  'CB-58': { debe: [tx('santa cruz', 'potosi'), alg(/(confirm|correcto)[^?]*\?/)], no: [tx(/departamento: santa cruz/, /ciudad: potosi/), alg(/\[ci\]/, /\[cel\]/)] },
  'CB-59': { debe: [tx('hola', /ayud|consulta/), siempre], no: [tx('¿cual es la ciudad de destino? escribela, por favor.'), alg(/confirmar (tu )?pedido/)] },
  'CB-60': { debe: [y(pb(A12), alg(/total/, /pedido/)), alg(/envio(?:[^.\n]|\.\d)*(aparte|se suma)/), alg(/(seguir|continu|datos)[^?]*\?/)], no: [alg(/sobre .?antes pedido/), alg(/esto es lo que ofrecemos/), y(tx('nombre completo'), no(pb(A12)))] },
};

export interface Veredicto { pasa: boolean; falta: string[]; sobra: string[] }
export function juzgar(c: Caso, r: Resultado): Veredicto {
  const j = JUECES[c.id];
  if (!j) throw new Error(`sin juez: ${c.id}`);
  const falta = c.debe_contener.filter((_, i) => !j.debe[i]!(r));
  const sobra = c.no_debe_contener.filter((_, i) => j.no[i]!(r));
  // Corrección de Silvana del 19/12 (noche), punto 4: «tú» en los dos países, nunca voseo. Vale para todo caso.
  if (/(?<!\p{L})(?:quer[eé]s|prefer[ií]s|ten[eé]s|pod[eé]s|sabés|necesitás|buscás|pensás|ven[ií]s|dec[ií]s|andás|decime|contame|avisame|escribime|mandame|pasame|fijate|decidí|elegí|mirá|avisá|contá|vos|sos)(?!\p{L})/iu.test(r.texto)) sobra.push('voseo (Silvana: «tú» en los dos países)');
  if (r.fallo) falta.unshift(`(el flujo falló: ${r.fallo})`);
  return { pasa: falta.length === 0 && sobra.length === 0, falta, sobra };
}
