// =============================================================================
// BM (prefijo `bm`): lo PROPIO del flujo de venta de un comercio con catálogo externo (tenant `casa-bermejo`)
// =============================================================================
// Se pega DELANTE de `_comun.js` (de `venta-digital/src/nodos/`) y del código de cada nodo, DESPUÉS de la base común de las ventas digitales (`venta-digital/src/`: `cobro.js`, `avisos.js`, `conversacion.js`, `carrito.js` y
// `catalogo-externo.js`, prefijos `cb`, `av`, `vd`, `vc` y `ce`). Aquí queda lo PROPIO del comercio (la ficha, la lista de entrega y cómo se leen sus datos) y el objeto `CN_TENANT` con el que los nodos comunes leen lo que es del tenant (la clave de su ficha y cómo se lee la ficha).
// DATOS DEL COMERCIO (E2, 15/12/2026): el prompt, los textos fijos, las intros, los motivos de aviso, las alertas del catálogo, los departamentos, las frases, la ficha, la referencia del pedido y los topes de la redacción son DATOS
// (`admin/scripts/datos/casa-bermejo/config-base.json`, en «Config base»); este código los lee con los accesores comunes de `venta-digital/datos-del-comercio.js` (`vdTextoFijo`, `vdIntro`, `vdCampo`, `vdDato`, `vdFrase`) y falla en voz alta si falta uno.
// JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.
//
// ORIGEN (HUECO declarado en PROPIO.md): esta librería y `bm-venta.js` se derivaron de `walisuma/src/lib/wl.js` y `wl-venta.js` (la misma venta por WhatsApp con QR del comercio), con estas diferencias: la fuente del catálogo es HTTP (`ce*`) y no la consola;
// la clave de la ficha es `casabermejo`; la guía de voz es neutra (el tratamiento y el tono los decide el comercio); no hay palabras de material ni piezas sin precio. Cuando la venta común suba a `venta-digital/src/`, las dos copias migran.
//
// REGLAS QUE ESTA LIBRERÍA HACE CUMPLIR (el prompt NO es una barrera):
//   - un texto fijo del flujo nunca dice «acreditado», «verificado» ni «recibimos tu pago», y nunca niega ser una IA (`bmSeguro`);
//   - la clave de la ficha de un teléfono es SIEMPRE `messages[0].from` (la fija el nodo «Normalizar entrada»); dos teléfonos nunca comparten ficha.

// La ficha de un teléfono se olvida a las 48 horas sin actividad; el mapa de fichas no pasa de 1.000 (n8n graba TODAS en cada ejecución).
const BM_OLVIDO_MS = 48 * 60 * 60 * 1000;
const BM_OLVIDO_SIN_CONFIRMAR_MS = 12 * 60 * 60 * 1000;
const BM_TOPE_FICHAS = 1000;
const BM_TOPE_IDS = 40;
const BM_VENTANA_FUERA_DE_PAIS_MS = 24 * 60 * 60 * 1000;   // el texto fijo a un número de otro país sale a lo más una vez en 24 h
const BM_MODELO = 'gemini-3.5-flash-lite';
// El comercio de ESTE flujo: un carrito del catálogo web de otro `tenantId` no se contesta (B4, K1).
const BM_TENANT_ID = 'casa-bermejo';
// El mercado sale del prefijo del remitente (`ceMercadoDePrefijo`: 591 → BO, 54 → AR); otro país no tiene mercado.

// NIEGA_IA (prohibición 4 de CLAUDE.md): ningún texto que ve el cliente puede negar que es una IA. COPIA DECLARADA de la expresión de `rroca-antonio` (`RA_NIEGA_IA`; HUECO en PROPIO.md: no hay fuente común), idéntica salvo el nombre; una prueba de Walisuma la compara con la de Walisuma. Se aplica al texto NORMALIZADO (`vcNorm`).
const BM_NIEGA_IA = /\bno (?:soy|es|eres|estas hablando con|hablas con)\b[^.!?]{0,20}\b(?:ia|inteligencia|bot|chatbot|robot|maquina|programa|asistente|virtual)\b|\bpersona (?:real|de verdad)\b|\bcarne y hueso\b|\bno (?:contesta|responde|atiende|hay) (?:ningun\w* )?(?:ia|inteligencia|bot|robot|maquina)\b|\bnada de (?:robots?|bots?|maquinas?)\b|\bhumano\b|\bpersonalmente\b|\bconmigo (?:hablas|conversas)\b|\bequipo humano\b|\b(?:soy|es) (?:una )?persona\b|\balguien real\b|\bhuman[oa]s?\b|\b(?:personas?|gente) (?:real(?:es)?|de verdad)\b|\b(?:persona|gente|alguien|humano|equipo|ejecutiv\w*|asesor\w*) (?:real|de verdad)\b|\bde verdad\b[^.!?]{0,20}\b(?:persona|gente|humano)\w*|\bno (?:contesta|responde|atiende|hay|habla) (?:(?:un|una|el|la|ningun\w*) )?(?:ia|inteligencia|bot|chatbot|robot|maquina|programa)\b|\bno es (?:un )?(?:mensaje |chat )?automatic\w*|\b(?:es|soy) (?:una? )?(?:chica|chico|mujer|hombre|senorita|joven)\b/;

// Lo que el cliente ve cuando manda algo que este canal no lee (sticker, ubicación, contacto, mensaje no soportado o un medio sin id): texto cortés fijo, sin modelo, una sola invitación y ninguna promesa.
// Un número de otro país NO tiene texto propio (decisión del 20/11/2026): se atiende como Bolivia y la tienda recibe un aviso (`bmResolver`, `otro_pais`).

// Cómo se presenta el asistente es DATO del comercio (`saludoConIA` de «Config base»; Andres, 01/12/2026: en Casa Bermejo el saludo dice «asistente virtual» a secas). Sin el dato (o distinto de `false`) todo «asistente virtual» sale con «con IA». Lo fija `bmContexto`. «¿Eres un bot?» siempre dice que es una IA (el texto fijo `identidad`).
let BM_SALUDO_CON_IA = true;
// Un texto que el flujo escribe por su cuenta pasa por aquí: si cayera en NIEGA_IA o afirmara un pago (`CB_PROHIBIDAS`, de `cobro.js`), sale el mínimo (siempre con «con IA»); y todo «asistente virtual» sale con «con IA» salvo que el dato del comercio diga otra cosa.
function bmSeguro(texto, usted) {
  const crudo = String(texto === undefined || texto === null ? '' : texto);
  const t = usted === true ? utAUsted(crudo) : crudo;
  if (BM_NIEGA_IA.test(vcNorm(t))) return ctConIA(vdTextoFijo('saludoMinimo'));
  if (CB_PROHIBIDAS.test(cbCanon(t))) return ctConIA(vdTextoFijo('saludoMinimo'));
  return BM_SALUDO_CON_IA ? ctConIA(t) : t;   // pieza común `identidad.js`, 0 mensajes
}
// ¿La nota del cliente puede MOSTRARSE tal cual en un mensaje del flujo? Una nota que cae en la red de NIEGA_IA o de palabras de cobro («el anticipo ya está pagado») no se borra ni se descarta (queda entera en la ficha y viaja con el pedido),
// pero mostrarla dentro del mensaje haría que `bmSeguro` reemplazara el mensaje ENTERO por el saludo mínimo: ahí se muestra un aviso en su lugar.
function bmNotaMostrable(nota) {
  const t = String(nota === undefined || nota === null ? '' : nota);
  return !BM_NIEGA_IA.test(vcNorm(t)) && !CB_PROHIBIDAS.test(cbCanon(t));
}
// Violencia o miedo: no es parte del servicio de este negocio. El gancho existe porque los nodos comunes lo piden; aquí no marca nada.
function bmEsRiesgo() {
  return false;
}

// -----------------------------------------------------------------------------
// LA FICHA por teléfono (`staticData.global.casabermejo[<messages[0].from>]`), 48 horas. NUNCA guarda un NIT ni un CI (el documento de facturación no tiene dónde vivir aquí).
//   v, ultimoMs (cuándo escribió por última vez), ultimosIds (últimos ids de mensaje de Meta: repetidos), turnos, saludado, fueraDePaisMs (cuándo se le envió el texto de otro país),
//   carrito (lo que el cliente va pidiendo: SOLO {id, cantidad, detalle}; los precios y el total se recalculan con el catálogo en cada turno), entrega ({modo, ciudad, direccion, nombre}),
//   cierre (dijo que quiere pagar), pedidos (contador para el id del pedido), qrHastaMs (guarda del QR abierto: lo dice el servidor; esto evita abrir dos seguidos), qrCarrito (el carrito CON precios del QR emitido,
//   para saber si cambió), comprobanteMs, mostrados (ids de los productos de los que se habló), hist (memoria de la charla, sin números largos), avisoConsultaMs (a lo más una consulta al comercio cada 30 minutos) y avisoNoCuadraMs (a lo más un aviso de «comprobante que NO coincide» cada 30 minutos).
// -----------------------------------------------------------------------------
const BM_RECUERDOS = 15;          // mensajes de la charla que el modelo recuerda
const BM_LARGO_RECUERDO = 200;    // caracteres por mensaje recordado
const BM_VENTANA_CONSULTA_MS = 30 * 60 * 1000;
// D-A «Categorías, luego recepción» (Andres, 28/11/2026): con el pedido vacío el 1.er mensaje vago (el saludo vago cuenta) recibe la pregunta fija, el 2.º seguido sin avance las categorías y el 3.º pasa con recepción (aviso + botón). El 2.º nunca deriva.
const BM_TURNOS_SIN_AVANCE = 3;
const BM_FALLOS_PARA_RECEPCION = 2;   // el mismo fallo real («No pude agregar esa pieza…») dos veces seguidas
// El tope del aviso de un DEFECTO del catálogo (global, no por teléfono): a lo más una vez por causa cada 6 h. Vive en una clave HERMANA del mapa de fichas, porque `bmBarrer` barre el mapa.
function bmClaveAlertas() { return CN_TENANT.claveFicha + 'Alertas'; }   // la de la ficha más «Alertas» (dato `ficha.claveFicha`)
const BM_VENTANA_ALERTA_CATALOGO_MS = 6 * 60 * 60 * 1000;
// Las causas de un DEFECTO del catálogo y qué hacer en cada una (dato `alertasCatalogo`): el aviso a recepción dice la causa. Sin el dato, o con una causa vacía, error en voz alta.
function bmAlertasCatalogo() {
  const d = vdDato('alertasCatalogo');
  if (d === null || typeof d !== 'object' || Array.isArray(d) || Object.keys(d).length === 0 || Object.keys(d).some((k) => typeof d[k] !== 'string' || d[k].trim() === '')) throw new Error('Falta el dato «alertasCatalogo» (causa y texto, ninguno vacío) en los datos del comercio');
  return d;
}
const BM_VENTANA_RECEPCION_MS = 23.5 * 60 * 60 * 1000;   // la ventana de servicio de Meta es de 24 h; margen de media hora: dentro va texto libre, fuera va plantilla
const BM_MINUTOS_QR = 15;         // el plazo de la regla 2 del cobro: lo manda el servidor; aquí solo es una guarda para no abrir dos QR seguidos
// LOS DATOS DE LA ENTREGA (decisión de Andres, 26/11/2026, «Intermedio»): modo, departamento (Bolivia, de la lista de 9), ciudad (texto, tal cual) con una aclaración OPCIONAL en el mismo mensaje («oficina Zona Sur»),
// y el nombre completo y la cédula (Bolivia) o el DNI (Argentina) de quien recoge el envío en la flota. ARGENTINA (09/12/2026): provincia, ciudad y dirección, LOS TRES en texto libre y en un solo mensaje, sin listas ni regiones (`provincia` y `direccion` solo se piden allí).
// NO se pide ni se guarda ubicación compartida ni empresa de transporte (la flota la define la tienda).
function bmEntregaBase() {
  return { modo: '', departamento: '', provincia: '', ciudad: '', direccion: '', aclaracion: '', nombre: '', documento: '', celular: '' };
}
// La lista cerrada de Bolivia. Los ids son ESTABLES y en minúscula (`[a-z0-9:_-]`: es lo que deja pasar «Normalizar entrada»). El texto libre nunca fija un departamento.
// Dato `departamentos`: lista de pares [id, título]. Sin el dato, o con una forma rara, error en voz alta.
function bmDepartamentos() {
  const d = vdDato('departamentos');
  if (!Array.isArray(d) || d.length === 0 || d.some((p) => !Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'string' || !/^[a-z0-9:_-]+$/.test(p[0]) || typeof p[1] !== 'string' || p[1].trim() === '')) throw new Error('Falta el dato «departamentos» (lista de [id, título]) en los datos del comercio');
  return d;
}
function bmTituloDeId(id) {
  const x = bmDepartamentos().find((p) => p[0] === id);
  return x ? x[1] : '';
}
// ¿El id es de la lista? `dato`: departamento (la única lista que queda).
function bmIdDeLista(dato, id) {
  return dato === 'departamento' && typeof id === 'string' && bmDepartamentos().some((p) => p[0] === id) ? id : '';
}
// Las filas de la lista de un dato, en la forma de `cmLista`.
function bmFilasDeLista(dato) {
  return dato === 'departamento' ? bmDepartamentos().map((p) => ({ id: p[0], title: p[1] })) : [];
}
function bmFichaBase() {
  return {
    v: 2, ultimoMs: 0, ultimosIds: [], turnos: 0, saludado: false, fueraDePaisMs: 0, avisoPaisMs: 0,
    carrito: [], nota: '', entrega: bmEntregaBase(), cierre: false, pedidos: 0, qrHastaMs: 0, qrCarrito: [], comprobanteMs: 0, mostrados: [], hist: [], avisoConsultaMs: 0, avisoSinAvanceMs: 0, sinAvance: 0, fallos: 0, ultimoMensajeMs: 0, ofrecidos: [], avisoNoCuadraMs: 0,
    aliasPedidoId: '', aliasEstado: '', aliasVenceMs: 0, aliasMontoCent: 0, aliasAr: '',
    catalogoOfrecido: false, pedidoCatalogo: '', derivadoMs: 0, aparte: false, pasoPedido: false,
    pide: [], lista: { cat: '', n: 0 },
  };
}
// QUÉ DATO PIDIÓ EL CÓDIGO en su último mensaje: `pide` ⊂ departamento, provincia, ciudad, direccion, nombre, documento, celular. Lo escribe el CÓDIGO al armar la pregunta (`bmPideDeEntrega`), nunca se deduce del texto del modelo.
const BM_DATOS_PEDIBLES = ['departamento', 'provincia', 'ciudad', 'direccion', 'nombre', 'documento', 'celular'];
// El carrito de la ficha: solo {id, cantidad, detalle}, con la forma de un id del catálogo y una cantidad entera de 1 a 50. Lo demás se descarta.
function bmCarritoDeFicha(v) {
  return (Array.isArray(v) ? v : []).slice(0, 30).filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(l.id) && Number.isInteger(l.cantidad) && l.cantidad > 0 && l.cantidad <= 50)
    .map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: typeof l.detalle === 'string' ? cbLinea(l.detalle, 120) : '' }));
}
// El carrito con precios (el del QR emitido): lo justo para compararlo con `vcMismoCarrito`.
function bmCarritoConPrecios(v) {
  return (Array.isArray(v) ? v : []).slice(0, 30).filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && Number.isInteger(l.cantidad) && l.cantidad > 0 && Number.isSafeInteger(l.precioCentavos) && l.precioCentavos > 0)
    // La moneda se conserva: `vcMismoCarrito` la compara, y las líneas de un vendible con moneda la traen.
    .map((l) => { const o = { id: l.id, cantidad: l.cantidad, precioCentavos: l.precioCentavos, detalle: typeof l.detalle === 'string' ? cbLinea(l.detalle, 120) : '' }; if (l.moneda === 'BOB' || l.moneda === 'ARS') o.moneda = l.moneda; return o; });
}
function bmEntregaDeFicha(v) {
  const e = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const campo = (x, max) => (typeof x === 'string' ? cbLinea(x, max) : '');
  // El documento (CI en Bolivia, DNI en Argentina) lo pidió la propuesta para el envío (decisión de Andres, 20/11/2026): solo letras, cifras y guion, hasta 15; va al pedido y al aviso a la tienda, nunca a la memoria de la charla.
  const doc = (x) => (typeof x === 'string' ? x.replace(/[^0-9A-Za-z-]/g, '').slice(0, 15) : '');
  // La provincia es texto libre; la de una ficha vieja (un id `prov:…` de la lista que se retiró el 09/12/2026) queda vacía y se vuelve a pedir; la `region` vieja se ignora.
  const prov = campo(e.provincia, 120);
  const modo = campo(e.modo, 40), ret = modo !== '' && bmEsRetiro(modo); return { modo: modo, departamento: ret ? '' : bmIdDeLista('departamento', e.departamento), provincia: ret || /^prov:/.test(prov) ? '' : prov, ciudad: ret ? '' : campo(e.ciudad, 120), direccion: ret ? '' : campo(e.direccion, 120), nombre: campo(e.nombre, 60), documento: doc(e.documento), celular: typeof e.celular === 'string' ? e.celular.replace(/\D/g, '').slice(0, 15) : '', aclaracion: ret ? '' : campo(e.aclaracion, 120) };   // B8a (15/12/2026): con el RECOJO no queda destino de envío (departamento, provincia, ciudad, dirección, aclaración): ni el prompt ni una comparación lo arrastran
}
// La ficha vigente de un teléfono: si pasó el olvido, es una ficha nueva.
function bmFichaVigente(e, ahoraMs) {
  const base = bmFichaBase();
  if (!e || typeof e !== 'object' || Array.isArray(e)) return base;
  const ultimo = Number.isFinite(e.ultimoMs) && e.ultimoMs > 0 ? e.ultimoMs : 0;
  // Pedido armado SIN confirmar (sin QR emitido ni alias abierto): se olvida a las 12 h sin mensajes y el cliente vuelve a empezar (Andres, 09/12/2026).
  const sinConfirmar = (bmCarritoDeFicha(e.carrito).length > 0 || typeof e.pedidoCatalogo === 'string' && e.pedidoCatalogo !== '') && !(Array.isArray(e.qrCarrito) && e.qrCarrito.length > 0) && !e.aliasEstado;
  if (ultimo && ahoraMs - ultimo > (sinConfirmar ? BM_OLVIDO_SIN_CONFIRMAR_MS : BM_OLVIDO_MS)) return base;
  return {
    v: 2,
    ultimoMs: ultimo,
    ultimosIds: (Array.isArray(e.ultimosIds) ? e.ultimosIds : []).filter((x) => typeof x === 'string' && x !== '' && x.length <= 200).slice(-BM_TOPE_IDS),
    turnos: Number.isFinite(e.turnos) && e.turnos > 0 ? Math.floor(e.turnos) : 0,
    saludado: e.saludado === true,
    fueraDePaisMs: utNumero(e.fueraDePaisMs),
    avisoPaisMs: utNumero(e.avisoPaisMs),   // cuándo se avisó a la tienda de que este teléfono es de otro país (una vez); NO se usa `fueraDePaisMs`, que la entrada común usa para callar al número
    carrito: bmCarritoDeFicha(e.carrito),
    // La nota del cliente del mensaje pegado (UNA por pedido, hasta 500 caracteres; se vacía con el pedido).
    nota: typeof e.nota === 'string' ? utRecortarPuntos(e.nota.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim(), 500) : '',   // sin cbLinea (borra «<>&»): la nota se conserva tal cual la limpió bmLimpiarNota
    entrega: bmEntregaDeFicha(e.entrega),
    cierre: e.cierre === true,
    pedidos: utNumero(e.pedidos, 100000),
    qrHastaMs: utNumero(e.qrHastaMs),
    qrCarrito: bmCarritoConPrecios(e.qrCarrito),
    comprobanteMs: utNumero(e.comprobanteMs),
    mostrados: (Array.isArray(e.mostrados) ? e.mostrados : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(x)).slice(-15),
    hist: (Array.isArray(e.hist) ? e.hist : []).filter((x) => x && (x.r === 'u' || x.r === 'm') && typeof x.t === 'string' && x.t !== '').map((x) => ({ r: x.r, t: bmParaMemoria(x.t).slice(0, BM_LARGO_RECUERDO) })).slice(-BM_RECUERDOS),
    avisoConsultaMs: utNumero(e.avisoConsultaMs),
    avisoSinAvanceMs: utNumero(e.avisoSinAvanceMs),
    // Las piezas que el CÓDIGO ofreció en el turno inmediato anterior (la oración de coincidencias): un «sí» del cliente las nombra.
    ofrecidos: (Array.isArray(e.ofrecidos) ? e.ofrecidos : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(x)).slice(0, 6),
    ultimoMensajeMs: utNumero(e.ultimoMensajeMs),   // la HORA DEL MENSAJE del cliente (WhatsApp), con la que caduca el contador de «sin avance»
    sinAvance: utNumero(e.sinAvance, 1000),
    fallos: utNumero(e.fallos, 1000),
    avisoNoCuadraMs: utNumero(e.avisoNoCuadraMs),
    // Argentina, cobro por alias (B9): el pedido anotado (`wa_<referencia>`), en qué paso está ('' | 'pedido' | 'abierto' | 'fin'), cuándo vence el alias y el monto y el alias que el servidor dio. El alias es un dato del comercio, no un secreto.
    aliasPedidoId: typeof e.aliasPedidoId === 'string' && /^wa_[A-Za-z0-9_-]{1,60}$/.test(e.aliasPedidoId) ? e.aliasPedidoId : '',
    aliasEstado: e.aliasEstado === 'pedido' || e.aliasEstado === 'abierto' || e.aliasEstado === 'fin' ? e.aliasEstado : '',
    aliasVenceMs: utNumero(e.aliasVenceMs),
    aliasMontoCent: utNumero(e.aliasMontoCent, 100000000),
    aliasAr: typeof e.aliasAr === 'string' && /^[A-Za-z0-9._-]{6,30}$/.test(e.aliasAr) ? e.aliasAr : '',
    // El botón «Ver catálogo» sale UNA vez por conversación (R2).
    catalogoOfrecido: e.catalogoOfrecido === true,
    // El pedido del checkout web (`cat_…`) que el pedido de WhatsApp reemplaza (K2: viaja como `reemplaza` en `qr_enviado`); '' si el cliente no vino del catálogo web.
    pedidoCatalogo: typeof e.pedidoCatalogo === 'string' && /^cat_[A-Za-z0-9_-]{1,56}$/.test(e.pedidoCatalogo) ? e.pedidoCatalogo : '',
    // Cuándo se pasó al cliente con recepción por última vez (R58: tras derivar, el asistente no ofrece sumar piezas).
    derivadoMs: utNumero(e.derivadoMs),
    // F1: el armado es un pedido NUEVO sobre uno ya confirmado (su QR sigue en `qrCarrito`): el QR abierto no es de este armado. Se apaga al emitir el QR del pedido nuevo, o al cotejar el comprobante del anterior.
    aparte: e.aparte === true,
    pasoPedido: e.pasoPedido === true,   // M3.4: «¿Hacemos el pedido?» salió una vez en esta conversación
    pide: (Array.isArray(e.pide) ? e.pide : []).filter((x, i, a) => BM_DATOS_PEDIBLES.includes(x) && a.indexOf(x) === i),
    // La última lista de productos de UNA categoría que se mostró en texto (B2): cuántos salieron, para que «los demás» siga donde quedó y no repita.
    lista: e.lista && typeof e.lista === 'object' && typeof e.lista.cat === 'string' && /^[a-z0-9-]{1,40}$/.test(e.lista.cat) ? { cat: e.lista.cat, n: utNumero(e.lista.n, 1000) } : { cat: '', n: 0 },
  };
}
function bmYaVisto(ficha, id) {
  const x = utTexto(id);
  return x !== '' && !!ficha && typeof ficha === 'object' && Array.isArray(ficha.ultimosIds) && ficha.ultimosIds.includes(x);
}
function bmRecordarIds(f, ids) {
  const x = (Array.isArray(f.ultimosIds) ? f.ultimosIds : []).slice();
  for (const id of ids) if (typeof id === 'string' && id !== '' && id.length <= 200 && !x.includes(id)) x.push(id);
  f.ultimosIds = x.slice(-BM_TOPE_IDS);
  return f;
}
// Barre el mapa: fuera las de más de 48 h (o sin hora) y, si pasan del tope, las más viejas.
function bmBarrer(mapa, ahoraMs) {
  if (!mapa || typeof mapa !== 'object') return mapa;
  for (const k of Object.keys(mapa)) {
    const u = mapa[k] && Number.isFinite(mapa[k].ultimoMs) ? mapa[k].ultimoMs : 0;
    if (!(u > 0) || ahoraMs - u > BM_OLVIDO_MS) delete mapa[k];
  }
  const claves = Object.keys(mapa);
  if (claves.length > BM_TOPE_FICHAS) {
    claves.sort((a, b) => mapa[a].ultimoMs - mapa[b].ultimoMs);
    for (const k of claves.slice(0, claves.length - BM_TOPE_FICHAS)) delete mapa[k];
  }
  return mapa;
}

// -----------------------------------------------------------------------------
// EL PROMPT del modelo (B3b). La voz (tratamiento y tono) la decide el comercio; el modelo conversa y propone el pedido, y el CÓDIGO calcula.
// El modelo CONVERSA y propone el pedido; el CÓDIGO calcula (ids contra el catálogo, cantidades, total, QR). El prompt NO es una barrera: las barreras están en `bm-venta.js`.
// El nombre del negocio y todo lo del catálogo entran por parámetro (Consola): aquí no hay precios ni productos.
// -----------------------------------------------------------------------------
// El prompt es el dato `promptVoz` (lista de líneas, con {NEGOCIO}, {TRATO}, {EMOJIS}, {PAIS} y {PAGO}); sin él, error en voz alta.
function bmPromptVoz() {
  const d = vdDato('promptVoz');
  if (!Array.isArray(d) || d.length === 0 || d.some((l) => typeof l !== 'string')) throw new Error('Falta el dato «promptVoz» (lista de líneas) en los datos del comercio');
  return d.join('\n');
}
// Palabras de material o de tipo de pieza que, nombradas por el cliente, traen sus descripciones al prompt (`vcSeleccion`). Dato del negocio.
const BM_PALABRAS = {};   // palabras de material que traen descripciones al prompt: dato del negocio; este comercio no declara ninguna
// Lo que dice el nombre del negocio en el prompt y en el saludo: el de la Consola; sin él, una forma neutra.
function bmNombreNegocio(cfg) {
  const n = cbLinea(cfg && cfg.nombreNegocio, 60);
  return n !== '' ? n : 'este negocio';
}

// -----------------------------------------------------------------------------
// TEXTOS FIJOS (los pone el CÓDIGO; nada de esto lo redacta el modelo). Párrafos separados por una línea en blanco. Ninguno dice «acreditado», «verificado» ni «recibimos tu pago»;
// ninguno promete avisar, llamar ni escribir después: lo único que se ofrece es pasar con recepción (aviso al comercio MÁS el botón para escribirle directo), y «ya avisé» solo sale con un `wamid` real.
// -----------------------------------------------------------------------------
// Los textos fijos son el dato `textos` (`vdTextoFijo('<clave>')`): `saludoMinimo`, `cortes`, `identidad` ({NEGOCIO}), `bajaUsted`, `audioLargo`, `audioNoEntendido`, `archivoPesado`, `archivoNoAbierto`, `imagen`, `documento`, `preciosVivos`,
// `modeloSinRedaccion`, `comprobanteIlegible`, `preciosDistintos`, `preciosCambiaron` y `pedidoArSinAviso`. Lo que cada uno dice y por qué:
//   - `bajaUsted`: la confirmación de la baja con tratamiento de usted (el neutro de `bjTextoBaja` tutea); es el `propio` que se le pasa cuando el comercio trata de usted.
//   - `modeloSinRedaccion`: sin piezas y sin texto del modelo NO se niega el catálogo («No encuentro eso en nuestro catálogo» era falso cuando el modelo solo usaba un verbo fuera de la lista; Estándar 1.1). Se pide la pieza.
//   - `preciosVivos` (R59): los precios se leen del catálogo en CADA turno; esto es lo único que se afirma de ellos.
// La intro de un motivo (dato `derivacionIntros`): un motivo que no figura usa la de `quiere_hablar`; si falta o está vacía, error en voz alta.
function bmIntro(motivo) {
  return Object.prototype.hasOwnProperty.call(vdDato('derivacionIntros'), motivo) ? vdIntro(motivo) : vdIntro('quiere_hablar');
}
// La derivación: la introducción del motivo + (aviso salió) «Ya avisé a recepción; también puedes escribirle directo con el botón» / (no salió) «No pude avisar a recepción; escríbele directo con el botón».
// `salio`: true (hay un `wamid` real), false (no salió) o 'repetido' (ya se avisó hace menos de 30 minutos por el mismo motivo).
// El comprobante de Argentina, tal como lo lee el modelo (B9): se suman `alias` y `operacion` a los seis campos de `cbLectura`, que NO se toca (la leen otros clientes y Bolivia manda esos seis). Mismo patrón: solo claves propias, texto corto, sin controles.
// Sin `alias`, se usa `cuentaDestino` (el destino que figura en el comprobante); el servidor compara el alias EXACTO, así que un destino que no es el alias da `alias_distinto`, nunca un `ok` falso.
function bmLecturaAlias(respGemini) {
  const objeto = cbObjetoUnico(cbTextoDeGemini(respGemini)) || {};
  const base = cbLectura(respGemini);
  const alias = cbCampoLeido(objeto, 'alias', 60);
  return {
    legible: base.legible,
    leido: {
      monto: base.leido.monto,
      alias: String(alias) !== '' ? alias : base.leido.cuentaDestino,
      fecha: base.leido.fecha,
      hora: base.leido.hora,
      operacion: cbCampoLeido(objeto, 'operacion', 60),
    },
  };
}
function bmTextoDerivacion(motivo, salio) {
  if (motivo === 'alias_cerrado') return vdIntro('alias_cerrado');
  // Argentina: si el aviso no salió, recepción no sabe del pedido; el cliente no queda esperando una coordinación que no se activó.
  if (motivo === 'pedido_ar' && salio !== true && salio !== 'repetido') return vdTextoFijo('pedidoArSinAviso');
  const intro = bmIntro(motivo);
  if (salio === true) return vdFrase('derivacionSalio', { INTRO: intro });
  if (salio === 'repetido') return vdFrase('derivacionRepetido', { INTRO: intro });
  return vdFrase('derivacionNoSalio', { INTRO: intro });
}
// El texto de un comprobante según el resultado del cotejo (`cbResultadoVenta`). «Llegó y los datos coinciden» NO es una acreditación bancaria: quien confirma que entró el dinero es el banco, y el negocio.
function bmTextoComprobante(resultado, diferencia, totalTexto, salio, usted) {
  if (resultado === 'cuadra' || resultado === 'aproximado') {
    // «Aproximado»: los datos NO coinciden del todo; nunca se dice «coinciden».
    const clave = resultado === 'aproximado' ? 'comprobanteAproximado' : 'comprobanteCoincide';
    const base = totalTexto ? vdFrase(clave + 'ConTotal', { TOTAL: String(totalTexto) }) : vdFrase(clave);
    return vdFrase(salio === true ? 'comprobanteSalio' : 'comprobanteNoSalio', { TEXTO: base });
  }
  // Bolivia: el comprobante llegó y NO coincide: se nombran TODAS las diferencias y pasa a recepción (aviso + botón), sin pedir otro comprobante.
  if (resultado === 'no_cuadra') return cdTextoComprobanteConDiferencias(diferencia, salio, usted === true);
  // Argentina (alias): el flujo del alias sigue pidiendo el comprobante correcto.
  if (resultado === 'reintentar') {
    return diferencia ? vdFrase('comprobanteReintentarConDiferencia', { DIFERENCIA: String(diferencia) }) : vdFrase('comprobanteReintentar');
  }
  if (resultado === 'ilegible') return vdTextoFijo('comprobanteIlegible');
  if (resultado === 'ya_cotejado') return bmTextoDerivacion('comprobante_ya_visto', 'repetido');
  return bmTextoDerivacion('comprobante_sin_cotejo', salio);
}

// -----------------------------------------------------------------------------
// EL PARÁMETRO DEL TENANT para los nodos comunes de `venta-digital/src/nodos/` (`_comun.js` lo lee por este nombre).
// -----------------------------------------------------------------------------
// La clave de la ficha y si el pin de WhatsApp es una conversación son el dato `ficha` (`claveFicha`, `aceptaUbicacion`); se leen al correr, no al cargar la librería.
const CN_TENANT = {
  get claveFicha() {
    const k = vdDato('ficha').claveFicha;
    if (typeof k !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(k)) throw new Error('Falta la clave de la ficha («ficha.claveFicha») en los datos del comercio');
    return k;
  },
  get aceptaUbicacion() { return vdDato('ficha').aceptaUbicacion === true; },
  ventanaFueraDePaisMs: BM_VENTANA_FUERA_DE_PAIS_MS,
  fichaVigente: bmFichaVigente,
  yaVisto: bmYaVisto,
  lineaCliente: utLineaDeTexto,
  norm: vcNorm,
  esRiesgo: bmEsRiesgo,
};
