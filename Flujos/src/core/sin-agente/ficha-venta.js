// =============================================================================
// FICHA DE VENTA (core, prefijo `fv`): lo GENÉRICO de la ficha por teléfono y del cuerpo de la llamada al modelo de un flujo de venta «sin agente»
// =============================================================================
// Etapa 6 de la migración de un tenant de venta digital (02/12/2026). Sale de la librería propia de ese tenant. Es core: NO depende de ningún módulo (ni de `cb*`, `vc*`, `cn*` ni de las funciones de otro prefijo),
// no trae un texto ni un nombre de cliente y no lee datos: todo lo que varía por negocio entra por parámetro. Lo que sí conoce el dominio de la venta (catálogo, entrega, cobro, datos del comercio) vive en
// `Flujos/src/modulos/venta-digital/ficha.js` y `motor.js`, que usan estas piezas.
// JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.
//
// La ficha de un teléfono se olvida a las 48 horas sin actividad; el mapa de fichas no pasa de 1.000 (n8n graba TODAS en cada ejecución); se recuerdan los últimos 40 ids de mensaje de Meta.
const FV_OLVIDO_MS = 48 * 60 * 60 * 1000;
const FV_TOPE_FICHAS = 1000;
const FV_TOPE_IDS = 40;
const FV_VENTANA_FUERA_DE_PAIS_MS = 24 * 60 * 60 * 1000;   // el texto fijo a un número de otro país sale a lo más una vez en 24 h

function fvTexto(v) {
  return String(v === undefined || v === null ? '' : v).trim();
}
function fvNorm(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
// El texto que escribe el cliente llega recortado en el borde y sin caracteres de control.
function fvLineaCliente(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/g, ' ').slice(0, max);
}
// Una línea saneada (sin control, sin `<`, `>` ni `&`, espacios colapsados, recortada a `max`). El mismo saneo que `cbLinea` del módulo de cobro, sin depender de él (lo comprueba una prueba).
function fvLinea(t, max) {
  const s = String(t === undefined || t === null ? '' : t)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/[<>&]/g, '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max).trimEnd() : s;
}
function fvNumero(v, tope) {
  return Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), tope === undefined ? Number.MAX_SAFE_INTEGER : tope) : 0;
}
// El texto de una RÁFAGA (varios textos unidos por salto de línea) saneado línea por línea (los mismos saneos de `fvLinea`) y vuelto a unir con `\n`. Tope total 1.500 UNIDADES: si se pasa se conservan los textos MÁS RECIENTES,
// acumulando LÍNEAS ENTERAS desde el final mientras quepan (lo más reciente es lo que el cliente pide ahora). Nunca se corta una línea por la mitad: un corte por unidades partiría un emoji (un sustituto suelto llegaría al modelo)
// y dejaría al principio un trozo del mensaje anterior. La última línea siempre entra (`fvLinea` ya la limitó a 1.500). UNA sola fuente para «Decidir turno» y para el cuerpo del modelo.
const fvTextoAgrupado = (bruto) => {
  const lineas = String(bruto || '').split('\n').map((linea) => fvLinea(linea, 1500)).filter((linea) => linea !== '');
  const quedan = [];
  let largo = 0;
  for (let i = lineas.length - 1; i >= 0; i--) {
    const costo = lineas[i].length + (quedan.length > 0 ? 1 : 0);
    if (largo + costo > 1500) break;
    quedan.unshift(lineas[i]);
    largo += costo;
  }
  return quedan.join('\n');
};
function fvYaVisto(ficha, id) {
  const x = fvTexto(id);
  return x !== '' && !!ficha && typeof ficha === 'object' && Array.isArray(ficha.ultimosIds) && ficha.ultimosIds.includes(x);
}
function fvRecordarIds(f, ids) {
  const x = (Array.isArray(f.ultimosIds) ? f.ultimosIds : []).slice();
  for (const id of ids) if (typeof id === 'string' && id !== '' && id.length <= 200 && !x.includes(id)) x.push(id);
  f.ultimosIds = x.slice(-FV_TOPE_IDS);
  return f;
}
// Los ids de mensaje de una ficha: solo cadenas no vacías de hasta 200 caracteres, los últimos 40.
function fvIdsDeFicha(v) {
  return (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x !== '' && x.length <= 200).slice(-FV_TOPE_IDS);
}
// Barre el mapa: fuera las de más de 48 h (o sin hora) y, si pasan del tope, las más viejas.
function fvBarrer(mapa, ahoraMs) {
  if (!mapa || typeof mapa !== 'object') return mapa;
  for (const k of Object.keys(mapa)) {
    const u = mapa[k] && Number.isFinite(mapa[k].ultimoMs) ? mapa[k].ultimoMs : 0;
    if (!(u > 0) || ahoraMs - u > FV_OLVIDO_MS) delete mapa[k];
  }
  const claves = Object.keys(mapa);
  if (claves.length > FV_TOPE_FICHAS) {
    claves.sort((a, b) => mapa[a].ultimoMs - mapa[b].ultimoMs);
    for (const k of claves.slice(0, claves.length - FV_TOPE_FICHAS)) delete mapa[k];
  }
  return mapa;
}
// La fecha y la hora de La Paz (UTC-4 fijo) ya con el día de la semana: el modelo acierta la hora y falla la palabra.
function fvFechaLaPaz(ahoraMs) {
  const d = new Date(Number(ahoraMs) - 4 * 60 * 60 * 1000);
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const dos = (n) => (n < 10 ? '0' : '') + n;
  return dias[d.getUTCDay()] + ' ' + dos(d.getUTCDate()) + '/' + dos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ', ' + dos(d.getUTCHours()) + ':' + dos(d.getUTCMinutes()) + ' (hora de La Paz, UTC-4)';
}
// El ESQUEMA de la respuesta (el mismo formato que pide el prompt): con él Gemini devuelve SIEMPRE un JSON válido (decodificación restringida) y no texto plano.
// 20/11/2026: sin esquema, 2 de cada 20 respuestas de una batería real salían sin JSON y el cliente recibía «tuvimos un inconveniente».
const FV_ESQUEMA_RESPUESTA = {
  type: 'OBJECT',
  properties: {
    texto: { type: 'STRING' },
    lineas: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, cantidad: { type: 'INTEGER' }, detalle: { type: 'STRING' } }, required: ['id', 'cantidad'] } },
    entrega: { type: 'OBJECT', properties: { modo: { type: 'STRING' }, ciudad: { type: 'STRING' }, direccion: { type: 'STRING' }, nombre: { type: 'STRING' }, telefono: { type: 'STRING' } }, required: ['modo', 'ciudad', 'direccion', 'nombre', 'telefono'] },
    facturacion: { type: 'OBJECT', properties: { nombre: { type: 'STRING' }, documento: { type: 'STRING' } }, required: ['nombre', 'documento'] },
    quiereHablar: { type: 'BOOLEAN' },
  },
  // Todos los campos son OBLIGATORIOS y en este orden: con `required: ['texto']` el modelo OMITÍA `entrega` y `facturacion` (20/11/2026, conversación real: nombre, teléfono y recojo
  // nunca llegaron al código y no se emitió el QR; «quiero pagar» terminó con una persona). Las cadenas vacías son el «no sé» que pide el prompt.
  required: ['texto', 'lineas', 'entrega', 'facturacion', 'quiereHablar'],
  propertyOrdering: ['texto', 'lineas', 'entrega', 'facturacion', 'quiereHablar'],
};
// El `CN_TENANT` que leen los nodos comunes (`_comun.js`, «Normalizar entrada»), armado desde DATOS: `datos()` devuelve `{ claveFicha, aceptaUbicacion }` (se lee al usarlo, no al cargar el código) y `fichaVigente`
// y `esRiesgo` son las funciones del flujo. Sin la clave de la ficha, error en voz alta: dos teléfonos nunca comparten ficha ni cae a una clave por omisión.
function fvCrearTenant(datos, fichaVigente, esRiesgo) {
  const leer = (campo) => {
    const d = datos();
    if (d === null || typeof d !== 'object') throw new Error('Faltan los datos de la ficha del comercio');
    return d[campo];
  };
  return {
    get claveFicha() {
      const k = leer('claveFicha');
      if (typeof k !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(k)) throw new Error('Falta la clave de la ficha («ficha.claveFicha») en los datos del comercio');
      return k;
    },
    get aceptaUbicacion() { return leer('aceptaUbicacion') === true; },
    // Protección de la conversación (28/12/2026): apagada salvo `true` exacto en los datos del comercio.
    get protegeConversacion() { return leer('protegeConversacion') === true; },
    get textoProtegido() { return leer('textoProtegido'); },
    ventanaFueraDePaisMs: FV_VENTANA_FUERA_DE_PAIS_MS,
    // `protegidaMs` y `protegidaAvisoMs` (`core/conversacion/turno-protegido.js`) existen solo si se escribieron: sin ellos la ficha es la de siempre.
    fichaVigente: (e, ahoraMs) => {
      const f = fichaVigente(e, ahoraMs);
      for (const k of ['protegidaMs', 'protegidaAvisoMs']) {
        const ms = Number(e && e[k]) || 0;
        if (ms > 0 && ahoraMs - ms <= FV_OLVIDO_MS) f[k] = ms;
      }
      return f;
    },
    yaVisto: fvYaVisto,
    lineaCliente: fvLineaCliente,
    norm: fvNorm,
    esRiesgo: esRiesgo,
  };
}
