// MÓDULO VENTA-DIGITAL · MONTOS Y NOMBRES EN EL TEXTO DEL MODELO (prefijo `mt`; mudanza sin cambio de comportamiento desde la librería propia de un flujo de venta). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Qué trae: leer un importe escrito a centavos, validar que todo importe del texto sea el precio de una pieza vendible (y en la moneda del mercado), darle el formato del sistema, agregar el precio a un nombre que no lo trae y cambiar un id del catálogo por su nombre. Los «vendibles» tienen la forma del catálogo externo (`catalogo-externo.js`).
// Usa `utNorm` (core/texto/utilidades-de-texto.js) y `vcMonto` (carrito.js): van antes en la librería concatenada. Sin textos ni nombres de un cliente.
// Un importe escrito («Bs 1.234», «450» con la moneda detrás, «12 bolivianos») a centavos, o null si no se entiende.
function mtCentavos(s) {
  const x = String(s).replace(/\s/g, '');
  const ult = Math.max(x.lastIndexOf('.'), x.lastIndexOf(','));
  let n;
  if (ult >= 0 && x.length - ult - 1 <= 2) n = Number(x.slice(0, ult).replace(/[.,]/g, '') + '.' + x.slice(ult + 1));
  else n = Number(x.replace(/[.,]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
// Todo importe del texto tiene que ser el PRECIO de una pieza vendible: el modelo no dice totales, descuentos ni cifras inventadas.
function mtMontosValidos(texto, vendibles) {
  // Un total, un descuento o «queda en / sería» con un número, aunque no diga la moneda, es una cifra que solo dice el código.
  if (/\b(total|subtotal|descuento|rebaja|ahorro|queda(?:ria|n)? en|ser(?:ia|ian)|saldria|en total)\b[^.!?\d]{0,20}\d/.test(utNorm(texto))) return false;
  const permitidos = new Set((Array.isArray(vendibles) ? vendibles : []).map((v) => v.precioCentavos));
  const t = String(texto);
  const ars = (Array.isArray(vendibles) ? vendibles : []).some((v) => v && v.moneda === 'ARS');
  // La moneda escrita tiene que ser la del mercado: «Bs» a un cliente de Argentina, o «ARS», «$» o «pesos» a uno de Bolivia, son cifras de otra moneda.
  const reBs = /(?:\bbs\.?\s*|\bbob\s*)(\d[\d.,]{0,15})|(\d[\d.,]{0,15})\s*(?:bs\b\.?|bob\b|bolivianos?)/gi;
  const reArs = /(?:\bars\s*|\$\s*)(\d[\d.,]{0,15})|(\d[\d.,]{0,15})\s*(?:ars\b|pesos?\b)/gi;
  let m;
  while ((m = (ars ? reBs : reArs).exec(t)) !== null) return false;
  const re = ars ? reArs : reBs;
  while ((m = re.exec(t)) !== null) {
    const c = mtCentavos(m[1] || m[2]);
    if (c === null || !permitidos.has(c)) return false;
  }
  return true;
}
// Los precios que escribe el modelo («3410» con la moneda detrás, «510000 ARS») salen con el formato del sistema («Bs 3.410», «ARS 510.000»): el valor ya se validó contra el catálogo.
function mtFormatearMontos(texto, vendibles) {
  const permitidos = new Map((Array.isArray(vendibles) ? vendibles : []).map((v) => [v.precioCentavos, v.moneda === 'ARS' ? 'ARS' : 'BOB']));
  return String(texto).replace(/(\d[\d.,]{0,15})\s*(bs\b\.?|bob\b|ars\b)/gi, (m, n, mon) => {
    const c = mtCentavos(n);
    if (c === null || !permitidos.has(c)) return m;
    return vcMonto(c, /^ars/i.test(mon) ? 'ARS' : 'BOB');
  });
}
// Una lista de piezas SIN precio («Tenemos el A y el B»): el código agrega el precio del catálogo tras cada nombre que no lo trae (el cliente pregunta «a qué precio» y el modelo a veces solo da nombres).
function mtConPrecios(texto, vendibles) {
  let t = String(texto);
  const piezas = (Array.isArray(vendibles) ? vendibles : []).filter((v) => v && typeof v.nombre === 'string' && v.nombre !== '' && Number.isSafeInteger(v.precioCentavos) && v.precioCentavos > 0).sort((a, b) => b.nombre.length - a.nombre.length);
  const mayus = (x) => x.toLowerCase();
  for (const v of piezas) {
    let desde = 0;
    for (;;) {
      const i = mayus(t).indexOf(mayus(v.nombre), desde);
      if (i < 0) break;
      const fin = i + v.nombre.length;
      const resto = t.slice(fin, fin + 28);
      const sigue = /^[\w]/.test(t.slice(fin, fin + 1)) || /^\s*(?:a|por|de|cuesta|cuestan|vale|valen|sale|salen|est[aá]|tiene un precio de|:|-|—|\()?\s*(?:bs|ars|\d)/i.test(resto);
      // Un nombre que es el comienzo de otro más largo («PIEZA ALFA» dentro de «PIEZA ALFA XL») no se toca: ya se trató con el largo.
      const dentroDeOtro = piezas.some((o) => o !== v && o.nombre.length > v.nombre.length && mayus(t.slice(i, i + o.nombre.length)) === mayus(o.nombre));
      if (sigue || dentroDeOtro) { desde = fin; continue; }
      const aporte = ' a ' + vcMonto(v.precioCentavos, v.moneda === 'ARS' ? 'ARS' : 'BOB');
      t = t.slice(0, fin) + aporte + t.slice(fin);
      desde = fin + aporte.length;
    }
  }
  return t;
}
// El modelo a veces cita una pieza por su id («pieza-modelo-123») en vez de por su nombre: al cliente siempre se le nombra por el NOMBRE visible. Lo decide el código, no el prompt:
// cada id del catálogo que aparezca como palabra completa en el texto se cambia por su nombre (el más largo primero, para que un id no se coma a otro que lo contiene).
function mtNombrarIds(texto, vendibles) {
  let t = String(texto);
  const piezas = (Array.isArray(vendibles) ? vendibles : []).filter((v) => v && typeof v.id === 'string' && v.id !== '' && typeof v.nombre === 'string' && v.nombre !== '').sort((a, b) => b.id.length - a.id.length);
  for (const v of piezas) {
    const i = t.toLowerCase().indexOf(v.id.toLowerCase());
    if (i < 0) continue;
    let desde = 0;
    let salida = '';
    const bajo = t.toLowerCase();
    const id = v.id.toLowerCase();
    const ES = /[a-z0-9_-]/;
    for (let k = bajo.indexOf(id, desde); k >= 0; k = bajo.indexOf(id, desde)) {
      const antes = k === 0 ? '' : bajo[k - 1];
      const despues = bajo[k + id.length] || '';
      const completo = !(antes && ES.test(antes)) && !(despues && ES.test(despues));
      salida += t.slice(desde, k) + (completo ? v.nombre : t.slice(k, k + id.length));
      desde = k + id.length;
    }
    t = salida + t.slice(desde);
  }
  return t;
}
