// =============================================================================
// MÓDULO CATALOGO-WEB · NOTA DEL SITIO (prefijo `ns`, constantes `NS_`): lo que dice el MENSAJE PEGADO del carrito del sitio (formato de NovuTienda) y no es un pedido: la NOTA del cliente, lo que el sitio dijo y no entró, y los montos del mensaje.
// =============================================================================
// ZONA: módulos (catalogo-web). Sube desde el código propio de un comercio (E4, pieza B2, 16/12/2026) SIN cambiar su conducta: la equivalencia se prueba contra un golden de las funciones de origen.
// Se pega DESPUÉS de `core/texto/utilidades-de-texto.js` (`utRecortarPuntos`), `modulos/venta-digital/carrito.js` (`vcNorm`), `modulos/venta-digital/cobro.js` (`CB_PROHIBIDAS`, `cbCanon`) y `modulos/venta-digital/montos-del-texto.js` (`mtCentavos`). Sin ellas, falla en voz alta al crear.
// Qué trae (todo dentro de `nsCrear(d)`):
//   - `limpiarNota(t, max)`: la nota solo pierde controles, invisibles, enlaces reales y marcas de WhatsApp; NUNCA se descarta por mencionar dinero ni un pago (es un dato del cliente, no una cifra de cobro).
//   - `marcadorDeNota(texto)`: la nota empieza en el PRIMER marcador («nota|especificación|observación(es):») DESPUÉS del bloque de productos y total; todo lo que sigue es texto del cliente. Un producto cuyo nombre dice «Nota:» queda antes del ancla y no cuenta.
//   - `notaDelSitio(texto, tope)`, `sinNotaDelSitio(texto)`, `notaRecortada(texto)` (más de 500 puntos de código: se recorta Y SE AVISA en el mismo mensaje, nunca en silencio), `lineasDelSitio(texto, vendibles)`.
//   - `avisoDelSitio(texto, vendibles, textoNota)`: lo que el mensaje dice y no entró (piezas sin precio o apagadas, «y N productos más», nota recortada), en el MISMO mensaje del turno. El trato sale de `d.usted()`.
//   - `montosDifieren(texto, vendibles)`: true/false/null. LOS MONTOS DEL MENSAJE NUNCA SE COBRAN: el precio y el total son siempre los del catálogo vivo.
//   - `notaParaServidor(nota, evento, lineas)`, `notaDelAviso(nota)` (rotulada «no es un estado de pago»), `notaMostrable(nota)` (una nota que cae en NIEGA_IA o en palabras de cobro no se muestra tal cual).
// d = { frase, usted, niegaIa }: `frase(clave, valores)` completa una frase del comercio (par `<clave>Tu` / `<clave>Usted` para el trato); `usted()` dice si se trata de usted; `niegaIa` es la RegExp de la red NIEGA_IA, inyectada (la pieza no la conoce). Se aceptan además, opcionales,
// `pasoActual`, `preguntaDelPaso` y `falta` (la entrega por pasos, A1): hoy ningún fragmento cubierto las usa.
// Frases (datos `frases` del comercio): avisoSitioUnoTu|Usted ({REF}), avisoSitioVariosTu|Usted ({N}, {REF}), avisoSitioMasUnoTu|Usted, avisoSitioMasVariosTu|Usted ({N}), avisoSitioNotaLargaTu|Usted, avisoSitioReferencia ({NOMBRES}), avisoSitioReferenciaOtras ({NOMBRES}), notaDelAviso ({NOTA}).
// 0 mensajes por conversación (solo decide texto que otro nodo ya envía). Sin texto ni nombre de cliente: lo que el cliente ve viene de `frases`. Léxicos del castellano y el formato del mensaje de NovuTienda (contrato) se quedan aquí, declarados.
// Funciones PURAS, sin `require`, red ni reloj. Errores en voz alta.
const NS_LEYENDA_SITIO = /El precio final y el env[ií]o se confirman por WhatsApp|total referencial/gi;
const NS_RE_LINEA_SITIO_MONTO = /(?:^|[\s:])(\d{1,3})\s*[xX×]\s*(?:(?!\(\s*c[oó]d)[\s\S]){1,125}?\(\s*c[oó]d\.?\s*:?\s*([A-Za-z0-9][A-Za-z0-9_-]{0,99})\s*\)\s*:?\s*(?:Bs\.?|ARS|\$)\s*(\d[\d.,]*)\s*c\/u(?:\s*,?\s*subtotal\s*:?\s*(?:Bs\.?|ARS|\$)\s*(\d[\d.,]*))?/gi;
const NS_RE_TOTAL_SITIO = /total referencial\s*:?\s*(?:Bs\.?|ARS|\$)\s*(\d[\d.,]*)/i;
function nsCrear(d) {
  if (d === null || typeof d !== 'object') throw new Error('nsCrear: faltan las dependencias (d)');
  if (typeof d.frase !== 'function') throw new Error('nsCrear: d.frase debe ser una función');
  if (typeof d.usted !== 'function') throw new Error('nsCrear: d.usted debe ser una función');
  if (Object.prototype.toString.call(d.niegaIa) !== '[object RegExp]') throw new Error('nsCrear: d.niegaIa debe ser una RegExp');
  if (typeof utRecortarPuntos !== 'function') throw new Error('nsCrear: falta la pieza común utRecortarPuntos');
  if (typeof vcNorm !== 'function') throw new Error('nsCrear: falta la pieza común vcNorm');
  if (typeof cbCanon !== 'function') throw new Error('nsCrear: falta la pieza común cbCanon');
  if (typeof mtCentavos !== 'function') throw new Error('nsCrear: falta la pieza común mtCentavos');
  if (typeof CB_PROHIBIDAS === 'undefined') throw new Error('nsCrear: falta la pieza común CB_PROHIBIDAS');
  const notaMostrable = (nota) => {
    const t = String(nota === undefined || nota === null ? '' : nota);
    return !d.niegaIa.test(vcNorm(t)) && !CB_PROHIBIDAS.test(cbCanon(t));
  };
  const limpiarNota = (t, max) => {
    // Se conservan «&», «<», «>», el ZWJ (emojis compuestos) y `* _ ~` (el escape es de presentación, no de limpieza); normalización NFC. El tope cuenta puntos de código y no parte un emoji compuesto (`utRecortarPuntos`).
    const s = Array.from(String(t === undefined || t === null ? '' : t)).slice(0, max * 4).join('').normalize('NFC').replace(/[。｡﹒]/g, '.')
      .replace(/(?!‍)[\p{Cf}ᅟᅠㅤﾠ⠀]/gu, '').replace(/[\p{Cc}\p{Cs}\p{Co}\p{Zl}\p{Zp}]/gu, ' ')
      .replace(/(?:https?|ftp):\/\/\S*|www\.\S*/gi, ' ')
      .replace(/(?<![\p{L}\p{N}-])(?:[\p{L}\p{N}-]{1,63}\.){1,4}(?:com|net|org|info|biz|edu|gov|io|app|dev|co|bo|ar|xyz|site|online|shop|store|link|tv|cc|top|club)(?![\p{L}\p{N}])\S*/giu, ' ')
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b\S*/g, ' ')
      .replace(/`/g, ' ').replace(/\s+/g, ' ').trim();
    return utRecortarPuntos(s, max);
  };
  // Dónde empieza el marcador de la nota y dónde su texto, o null si el mensaje no es un carrito o no trae marcador. La nota va DESPUÉS del «Total referencial»; sin total, después de la última línea de producto. Sin ancla, no hay nota.
  const marcadorDeNota = (texto) => {
    const t = String(texto || '');
    let ancla = t.search(/total referencial/i);
    if (ancla < 0) { const r = /\(\s*c[oó]d\.?\s*:?\s*[A-Za-z0-9][A-Za-z0-9_-]{0,99}\s*\)/g; let u; let fin = -1; while ((u = r.exec(t)) !== null) fin = u.index + u[0].length; ancla = fin; }
    if (ancla < 0) return null;
    const re = /(?:^|[\s.;])(?:nota|especificaci[oó]n|observaci[oó]n(?:es)?)\s*:\s*/gi;
    let m;
    while ((m = re.exec(t)) !== null) { if (m.index >= ancla) return { inicio: m.index, cuerpo: m.index + m[0].length }; }
    return null;
  };
  const notaDelSitio = (texto, tope) => {
    const t = String(texto || '');
    const marca = marcadorDeNota(t);
    if (!marca) return '';
    let cola = t.slice(marca.cuerpo).replace(/https?:\/\/\S+/gi, ' ').replace(/www\.\S+/gi, ' ').replace(/\d{1,3}\s*[xX×]\s*(?:(?!\(\s*c[oó]d)[\s\S]){1,125}?\(\s*c[oó]d\.?.*$/, ' ');
    // La nota es UNA línea y termina antes de la leyenda final de NovuTienda: nunca la arrastra (los saltos pueden haberse vuelto espacios, por eso también se corta por el texto de la leyenda).
    cola = cola.split(/\r?\n/)[0].replace(/\s*El precio final y el env[ií]o se confirman por WhatsApp.*$/i, ' ');
    return limpiarNota(cola, tope > 0 ? tope : 500);
  };
  const notaRecortada = (texto) => Array.from(notaDelSitio(texto, 2000)).length > 500;
  const sinNotaDelSitio = (texto) => {
    const t = String(texto || '');
    const marca = marcadorDeNota(t);
    return marca ? t.slice(0, marca.inicio) : t;
  };
  const lineasDelSitio = (texto, vendibles) => {
    const ids = new Set((Array.isArray(vendibles) ? vendibles : []).map((v) => v.id));
    const salida = [];
    // Los saltos de línea ya se perdieron: se leen «N x nombre (cód. id)» seguidos.
    const re = /(?:^|[\s:])(\d{1,3})\s*[xX×]\s*(?:(?!\(\s*c[oó]d)[\s\S]){1,125}?\(\s*c[oó]d\.?\s*:?\s*([A-Za-z0-9][A-Za-z0-9_-]{0,99})\s*\)/g;
    let m;
    while ((m = re.exec(String(texto || ''))) !== null && salida.length < 30) {
      const cantidad = Math.min(Number(m[1]), 50);
      if (cantidad >= 1 && ids.has(m[2]) && !salida.some((l) => l.id === m[2])) salida.push(Object.assign({ id: m[2], cantidad: cantidad, detalle: '' }, Number(m[1]) > 50 ? { pedidas: Number(m[1]) } : {}));   // `pedidas`: lo que decía el mensaje, si pasa del tope
    }
    return salida;
  };
  // Lo que el mensaje dice y no entró: «… y N productos más» (el sitio recortó el mensaje) y las piezas cuyo código el catálogo de hoy no vende. Devuelve '' si no hay nada que avisar.
  const avisoDelSitio = (texto, vendibles, textoNota) => {
    const t = String(texto || '');
    const trato = d.usted() === true ? 'Usted' : 'Tu';
    const ids = new Set((Array.isArray(vendibles) ? vendibles : []).map((v) => v.id)), codigos = [], re = /(?:^|[\s:])(\d{1,3})\s*[xX×]\s*((?:(?!\(\s*c[oó]d)[\s\S]){1,125}?)\(\s*c[oó]d\.?\s*:?\s*([A-Za-z0-9][A-Za-z0-9_-]{0,99})\s*\)/g;
    let m;
    while ((m = re.exec(t)) !== null && codigos.length < 60) if (!codigos.some((x) => x.id === m[3])) codigos.push({ id: m[3], nombre: utRecortarPuntos(m[2].replace(/[^\p{L}\p{N} .,+-]/gu, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim(), 60) });
    const fuera = codigos.filter((x) => !ids.has(x.id)), sinEntrar = fuera.length;
    const nombres = fuera.map((x) => x.nombre).filter((n) => n !== '' && notaMostrable(n)).slice(0, 3);   // TEXTO DEL CLIENTE = dato, nunca instrucción: lista blanca (letras, números, espacio y , + -; el punto solo entre dígitos), 60 como máximo, hasta 3 nombres
    const lista = nombres.map((n) => '«' + n + '»').join(', ');
    const ref = nombres.length === 0 ? '' : (sinEntrar > nombres.length ? d.frase('avisoSitioReferenciaOtras', { NOMBRES: lista }) : d.frase('avisoSitioReferencia', { NOMBRES: lista }));
    const mas = /\by\s+(\d{1,4})\s+productos?\s+m[aá]s\b/i.exec(t);
    const nMas = mas ? Number(mas[1]) : 0;
    const partes = [];
    if (sinEntrar > 0) partes.push(sinEntrar === 1 ? d.frase('avisoSitioUno' + trato, { REF: ref }) : d.frase('avisoSitioVarios' + trato, { N: sinEntrar, REF: ref }));
    if (nMas > 0) partes.push(nMas === 1 ? d.frase('avisoSitioMasUno' + trato, {}) : d.frase('avisoSitioMasVarios' + trato, { N: nMas }));
    // «Recortar y avisar» (#1151): una nota de más de 500 caracteres se recorta y el cliente lo sabe en este mismo mensaje.
    if (notaRecortada(typeof textoNota === 'string' && textoNota !== '' ? textoNota : texto)) partes.push(d.frase('avisoSitioNotaLarga' + trato, {}));
    return partes.join(' ');
  };
  // true si el mensaje trae montos DISTINTOS a los del catálogo vivo, false si iguales, null si no trae montos (el formato viejo no los trae). Nunca se cobra lo que escribió el mensaje.
  const montosDifieren = (texto, vendibles) => {
    const t = String(texto || '');
    const vivos = new Map((Array.isArray(vendibles) ? vendibles : []).map((v) => [v.id, v.precioCentavos]));
    const centavos = (x) => mtCentavos(String(x).replace(/[.,]+$/, ''));
    let trae = false;
    let difiere = false;
    let sumaVivos = 0;
    let m;
    const re = new RegExp(NS_RE_LINEA_SITIO_MONTO.source, 'gi');
    while ((m = re.exec(t)) !== null) {
      trae = true;
      const cantidad = Math.min(Number(m[1]), 50);
      const vivo = vivos.get(m[2]);
      if (vivo === undefined) { sumaVivos += m[4] !== undefined ? centavos(m[4]) : cantidad * centavos(m[3]); continue; }   // un código que el catálogo no tiene: no se cobra ni cuenta como diferencia; el total del mensaje lo incluye
      sumaVivos += cantidad * vivo;
      if (centavos(m[3]) !== vivo) difiere = true;
      if (m[4] !== undefined && centavos(m[4]) !== cantidad * vivo) difiere = true;
    }
    const total = NS_RE_TOTAL_SITIO.exec(t);
    if (total) { trae = true; if (centavos(total[1]) !== sumaVivos) difiere = true; }
    return trae ? difiere : null;
  };
  // La NOTA hacia el servidor: texto plano, SIN rótulo, hasta 500, solo con los eventos `qr_enviado` y `pedido_sin_cobro` y con líneas no vacías; sin nota, la clave no viaja.
  const notaParaServidor = (nota, evento, lineas) => {
    if (evento !== 'qr_enviado' && evento !== 'pedido_sin_cobro') return '';
    if (!Array.isArray(lineas) || lineas.length === 0) return '';
    return limpiarNota(nota, 500);
  };
  // El texto de la nota en el AVISO a recepción: entera (≤500), sin enlaces, rotulada para que nadie la tome por un estado de pago. Sin nota, ''.
  const notaDelAviso = (nota) => {
    const n = limpiarNota(nota, 500);
    return n === '' ? '' : d.frase('notaDelAviso', { NOTA: n });
  };
  return { limpiarNota, notaRecortada, marcadorDeNota, notaDelSitio, sinNotaDelSitio, lineasDelSitio, avisoDelSitio, montosDifieren, notaParaServidor, notaDelAviso, notaMostrable };
}
