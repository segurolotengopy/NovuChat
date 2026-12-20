// =============================================================================
// UTILIDADES COMUNES DE «VENTA MINIMA v0» (prefijo `vm` / `VM_`; privadas `_vm`)
// =============================================================================
// El constructor las pega delante del codigo de cada nodo (salvo en los marcados
// «@@solo:»). Es JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y
// nada de red. El reloj entra por parametro (`ahoraMs`), nunca con `Date.now()`
// adentro, y la zona es America/La_Paz (UTC-4 fijo, sin horario de verano).
//
// Lo que se lee de otros nodos se lee POR NOMBRE y solo si corrieron
// (`isExecuted`): un nodo que no corrio no se lee con `$('X').item`, y un nodo de
// envio o de reporte desactivado deja pasar su entrada.
//
// EL ESTADO VIVE EN EL SERVIDOR (PR-4a, `docs/arquitectura/estado-de-conversacion.md`): `Traer configuración` hace el `leer` de la
// sesion (espacio `venta-minima`; `venta-minima-prueba` en la variante de prueba) y `Config del negocio` lo deja en `cfg.sesion`.
// Por telefono hay UN bloque `{v, estado, pedidos}`: el estado de la conversacion (60 min; 24 h en `esperando_comprobante`, por su
// `ultimoMensajeMs`) y SUS pedidos (72 h, por `guardadoMs`). Los mensajes ya vistos los marca el mismo `leer` (`cfg.sesion.visto`).
// `vmSes` arma, con la misma forma de siempre (`estados`, `pedidos`, `vistos` por mapa), la vista que leen `Decidir turno`, `Plan del
// turno` e `Interpretar entrada`; `Armar mensajes` la cambia y compromete el bloque ANTES de enviar.
//
// PR-4b (los CUPOS pasan al servidor): el contador diario de avisos (`av.dia`), las marcas por hora de derivaciones (`transferencias`) y de avisos de
// pedido (`avisosPedido`) son cupos del servidor (`Consumir cupos`); `reservasDelDia` viaja DENTRO del bloque del telefono (`reservas: {dia, n}`).
// En `$getWorkflowStaticData('global').ventaMinima` quedan: `av.ventana` (la ventana de 24 h del destinatario del aviso: estado del COMERCIO, no de un
// contacto; contrato §10.4); `av.dia`, `transferencias` y `avisosPedido` SOLO como tope LOCAL DE CAIDA (cuando `Consumir cupos` falla se avisa igual,
// fail-open, y se cuenta aqui) y para el aviso del generico; `avisosHuerfanos` (avisos ya enviados cuyo compromiso fallo, por `telefono|clave`).
// Y, SOLO hasta el RETIRO del respaldo (`VM_RESPALDO_HASTA_MS`), los mapas viejos `estados`, `vistos`, `pedidos` y `reservasDelDia`: la lectura de respaldo de la publicacion (`vmSes`).

const VM_VENCE_MS = 60 * 60 * 1000;
const VM_VENCE_COMPROBANTE_MS = 24 * 60 * 60 * 1000;
const VM_VISTOS_MS = 24 * 60 * 60 * 1000;
// EL BOTÓN «VER LA CARTA» (estándar del asistente de venta, 28/11/2026): sale como segundo mensaje del saludo UNA sola vez por conversación. La marca (`cartaBotonMs`, el instante en que salió) vive en el
// estado y dura lo que la conversación de WhatsApp: 24 h desde que salió el botón, aunque el estado en sí venza a los 60 min (`vmLeerEstado` la conserva y `vmVenceEnMin` alarga el bloque del servidor).
const VM_CARTA_MS = 24 * 60 * 60 * 1000;
const VM_MAX_ESTADOS = 1000;
const VM_MAX_VISTOS = 2000;
const VM_PEDIDOS_MS = 72 * 60 * 60 * 1000;
const VM_MAX_PEDIDOS = 500; // por telefono caben menos: el tope en BYTES manda (`Armar mensajes`)
// LECTURA DE RESPALDO DE LA PUBLICACION (PR-4a): hasta esta fecha, si el servidor no tiene estado para el telefono (version 0) y la memoria vieja
// de n8n SI, se usa esa y se migra al comprometer. RETIRO: 30/11/2026 00:00 en La Paz (72 h de vida maxima de un pedido, mas el margen de las
// 24 h del comprobante, de sobra); pasada esa fecha el codigo ya no la mira y la primera ejecucion borra los mapas viejos. Despues se quita el codigo.
const VM_RESPALDO_HASTA_MS = Date.UTC(2026, 10, 30, 4, 0, 0);

// Parametros del modulo comun `sesion` (`comun-sin-agente/src/sesion.js`, paquete que se INCLUYE, nunca se copia). `venceMin` es el del estado
// sin pedidos; `Armar mensajes` lo sube (`vmVenceEnMin`) segun el paso y los pedidos guardados.
const SS_CONFIG = { espacio: 'venta-minima', espacioPrueba: 'venta-minima-prueba', venceMin: 60, maxBytes: 15000, prefijo: 'vm', nodoCarga: 'Carga de entrada', nodoBase: 'Config base' };
const VM_TZ_OFFSET_MIN = -240;
const VM_MAX_ID_BOTON = 256;
const VM_DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const VM_CLAVES_DIA = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
const VM_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// La red de palabras que un texto al cliente o al restaurante nunca puede traer:
// presentan como hecho lo que el flujo no verifico (prohibicion 3) o prometen lo
// que no tiene mecanismo detras («solo se ofrece lo que se cumple»).
const VM_PROHIBIDAS = /validad|confirmad|pagad[oa]|acreditad|verificad|recibimos\s+tu\s+pago|ya lo prepar|lo (est[aá](n|mos)|estoy) prepar|lo preparamos|te avisa(mos|remos)|en camino|te llama(mos|remos)|te escribir[aá]n|lo consulto|acredit|recib\S{0,40}\s+(tu|el|su|mi|un|este|ese|la|tus|sus|los)\s+(pago|transferencia|dep[oó]sito|abono)s?|lleg[oó]\s+(tu|el|su|mi)\s+(pago|transferencia|dep[oó]sito|abono)|(tu|el|su|mi)\s+(pago|transferencia|dep[oó]sito|abono)s?\s+(ya\s+)?(lleg|ingres|entr)(o|ó|aron)\b|(pago|transferencia|dep[oó]sito|abono)s?\s+(ya\s+|fue\s+|fueron\s+|est[aá]\s+)?(recibid|aprobad|[eé]xitos|realizad|registrad|llegad|ingresad|efectuad)|confirm(amos|ó|o)\s+(tu|tus|su|sus|la|el|lo|los|las)\b|\b(?:est[aá]n?|qued[oó]|queda|quedan|quedaron|fue|fueron|ya)\s+(?:ya\s+)?reservad|reserva\s+((est[aá]|qued[oó])\s+)?(registrad|agendad)|reservamos tu|\b(?:te|le|les|se|lo|la|ya)\s+confirm(?:o|amos|é|ó|aron)\b|gracias\s+por\s+(tu|su|el)\s+(pago|transferencia|dep[oó]sito|abono)s?|\b(lleg|ingres|entr)(o|ó|aron)\s+(tu|tus|el|los|su|sus|mi|la|las)\s+(pago|transferencia|dep[oó]sito|abono|dinero|plata|monto)|\b(tu|tus|el|los|su|sus|mi|la|las)\s+(pago|transferencia|dep[oó]sito|abono|dinero|plata|monto)s?\s+(ya\s+)?(lleg|ingres|entr)(o|ó|aron)\b|\brecib(imos|i|í|ido)\s+(el|la|tu|su)\s+(dinero|plata|monto)|(pago|transferencia|dep[oó]sito|abono|cobro)s?\s+(ya\s+|fue\s+|fueron\s+|est[aá]\s+|qued[oó]\s+|se\s+)?(ya\s+)?(recibid|aprobad|[eé]xitos|realizad|registrad|llegad|ingresad|efectuad|aceptad|completad|procesad|reflejad|comprobad)|\breflej(o|ó)\s+(tu|el|su)\s+(pago|transferencia|dep[oó]sito|abono)|\b(verificamos|comprobamos|validamos|aceptamos|tenemos|vimos|cobramos)\s+(tu|tus|su|sus|el|la)\s+(pago|transferencia|dep[oó]sito|abono|dinero|plata)|\bpago\s+(listo|ok)\b|\b(tu|su|el)\s+pago\s+(ya\s+)?(est[aá]|qued[oó])\s+(ya\s+)?(listo|ok|en\s+orden|bien|correcto|completo|hecho)\b|en\s+orden\s+con\s+(tu|su|el)\s+pago|\bsaldad[oa]s?\b|\b(pedido|cuenta|pago|total|orden|deuda)s?\s+((ya\s+)?(est[aá]n?|qued[oó]|fue|queda)\s+)?(ya\s+)?cancelad[oa]s?\b|\bya\s+nos\s+pag(aste|o|ó|aron)\b|\bgracias\s+por\s+pagar\b|\bya\s+pagaste\W{0,3}\s*(muchas\s+)?gracias|\brecib(imos|i|í|ido)\s+(bs\.?\s*|bob\s*)?\d+([.,]\d+)?\s*(bs|bob|bolivianos)\b|\bconfirm(amos|e|é)\s+que\s+(ya\s+)?pag|(pago|transferencia|dep[oó]sito|abono)s?\s+(ya\s+)?se\s+reflej/i;

// ---------------------------------------------------------------------------
// Nodos de n8n
// ---------------------------------------------------------------------------
// El nodo `n` si existe Y corrio en esta ejecucion; si no, null. En un JSON que no
// lo trae (el de produccion no tiene «Entrada de prueba») `$()` lanza.
function vmNodo(n) {
  try {
    const x = $(n);
    return x && x.isExecuted ? x : null;
  } catch (e) {
    return null;
  }
}
function vmPrimero(n) {
  const x = vmNodo(n);
  if (!x) return null;
  try {
    const i = x.first();
    return i && i.json ? i.json : null;
  } catch (e) {
    return null;
  }
}
function vmTodos(n) {
  const x = vmNodo(n);
  if (!x) return [];
  try {
    return x.all().map((i) => (i && i.json) || {});
  } catch (e) {
    return [];
  }
}
function vmCfg() {
  return vmPrimero('Config del negocio') || {};
}
// Los nombres que usa el modulo comun `sesion` para leer un nodo solo si corrio.
function cnNodo(n) { return vmNodo(n); }
function cnPrimero(n) { return vmPrimero(n); }

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------
function _vmCadena(v) {
  return String(v === undefined || v === null ? '' : v);
}
// Confusables latino/cirilico/griego que se pliegan a ASCII SOLO para comparar (S-1): «pаgаdo» con una «а» cirilica se
// lee como «pagado». Las dos cadenas van en paralelo, letra por letra. El texto que sale NUNCA se pliega: es solo la forma
// en que se compara. Las letras latinas no estan en la tabla, asi que un texto legitimo no cambia.
const VM_CONFUSABLES_DE = 'авгекмнопрстухьіјѕԁһӏԛԝүөАВЕКМНОРСТУХІЈЅԀҺӀԚԜҮαβγεηικνορστυχωΑΒΕΖΗΙΚΜΝΟΡΤΥΧıᴀɑɐʙᴄᴅᴇɡɢʜɪɩᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢɛɾʋ';
const VM_CONFUSABLES_A = 'abrekmhonpctyxbijsdhlqwyoabekmhopctyxijsdhlqwyabyenikvopotuxwabezhikmnoptyxiaaabcdegghiijklmnoprstuvwyzerv';
// La forma en que se COMPARA contra `VM_PROHIBIDAS` (S-1): NFKC, sin controles C1 (\u0080-\u009f) ni caracteres de formato
// (`\p{Cf}`) ni ignorables, NFD sin marcas, confusables plegados y minusculas; una palabra que MEZCLA alfabetos agrega « acreditado» (fuente: `core/texto/plegado.js`).
function vmCanon(t) {
  const s = _vmCadena(t).normalize('NFKC').replace(/[\u0080-\u009f]/g, '').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(/[\u115f\u1160\u3164\uffa0\u2800]/g, '');
  const mixto = (s.replace(/[\u00b5\u03bc\u2126\u03a9]/g, ' ').match(/[\p{L}\p{M}]+/gu) || []).some((w) => /\p{Script=Latin}/u.test(w) && /[^\p{Script=Latin}\p{M}\p{Script=Common}\p{Script=Inherited}]/u.test(w));
  return s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[\u0131\u0250-\u02af\u0370-\u03ff\u0400-\u052f\u1d00-\u1d2b\ua731]/g, (c) => {
    const i = VM_CONFUSABLES_DE.indexOf(c);
    return i < 0 ? c : VM_CONFUSABLES_A.charAt(i);
  }).toLowerCase() + (mixto ? ' acreditado' : '');
}
// Para comparar: la forma canonica y todo lo que no es letra ni numero es un espacio.
function vmNorm(t) {
  return vmCanon(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function vmDigitos(v) {
  return _vmCadena(v).replace(/\D/g, '');
}
function vmRecorte(t, max) {
  const s = _vmCadena(t);
  if (!(Number(max) > 0)) return s;
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}
// Una linea limpia: sin controles, sin separadores de linea, sin < > &, espacios colapsados.
function vmLinea(t, max) {
  // Los controles C1 (\u0080-\u009f) se QUITAN (no se cambian por un espacio): «vali\u0090dado» queda «validado» y la red lo atrapa.
  // `\u0085` (salto de linea) si es un separador.
  const s = _vmCadena(t).replace(/[\u0080-\u0084\u0086-\u009f]/g, '').replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029<>&]/g, ' ').replace(/\s+/g, ' ').trim();
  return Number(max) > 0 ? vmRecorte(s, max) : s;
}
// Una lista (arreglo o CSV) de lineas cortas, sin vacios, sin repetidos y sin marcadores `REEMPLAZAR_`.
function vmLista(v) {
  const partes = Array.isArray(v) ? v : _vmCadena(v).split(',');
  const vistos = {};
  const salida = [];
  for (const p of partes) {
    const s = vmLinea(p, 80);
    const k = vmNorm(s);
    if (!s || s.indexOf('REEMPLAZAR_') >= 0 || k === '' || Object.prototype.hasOwnProperty.call(vistos, k)) continue;
    vistos[k] = true;
    salida.push(s);
  }
  return salida;
}
// El enlace de Google Maps del negocio (`direccionMaps`): LA MISMA regla que `enlaceDeMapaValido` del servidor
// (`admin/functions/src/core/prompt/prompt.ts`: https, uno de los dominios de mapas, hasta 200 caracteres, sin espacios). Se vuelve a
// comprobar aquí (`Config del negocio`, `Plan del turno` y `Armar mensajes`): dos barreras o más. Inválido o ausente = '' (sin botón).
const VM_ENLACE_DE_MAPA = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)([/?][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
function vmEnlaceDeMapa(v) {
  if (typeof v !== 'string') return '';
  const t = v.trim();
  return t.length <= 200 && VM_ENLACE_DE_MAPA.test(t) ? t : '';
}
function vmEntero(v, min, max, def) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  return Number.isInteger(n) && n >= min && n <= max ? n : def;
}
function _vmObjeto(o) {
  return !!o && typeof o === 'object' && !Array.isArray(o);
}
function _vmHay(o, k) {
  return _vmObjeto(o) && Object.prototype.hasOwnProperty.call(o, k);
}

// El texto de una respuesta de Gemini (generateContent, o el nodo de LangChain con
// `simplify`). '' si vino un error o algo que no se reconoce.
function vmTextoDeGemini(j) {
  if (!j || typeof j !== 'object' || j.error) return '';
  const partes = (c) => (c && Array.isArray(c.parts))
    ? c.parts.map((p) => (p && typeof p.text === 'string') ? p.text : '').join('\n') : '';
  if (typeof j.content === 'string') return j.content;
  const c1 = partes(j.content);
  if (c1) return c1;
  const cand = Array.isArray(j.candidates) ? j.candidates[0] : null;
  const c2 = cand ? partes(cand.content) : '';
  if (c2) return c2;
  for (const k of ['text', 'transcription', 'output', 'response']) {
    if (typeof j[k] === 'string' && j[k].trim()) return j[k];
  }
  return '';
}
// El objeto JSON que Gemini devolvio como texto; null si no es un objeto.
function vmJsonDeGemini(j) {
  const t = vmTextoDeGemini(j).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  if (!t) return null;
  try {
    const o = JSON.parse(t);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch (e) {
    return null;
  }
}
// `false` si el texto no es un texto o coincide con la red de palabras prohibidas. Se compara en la forma canonica
// (`vmCanon`: NFKC, sin controles C1 ni caracteres de formato, sin marcas combinantes y con los confusables plegados a
// ASCII): un «validado» con un ancho cero adentro, en ancho completo, con una «а» cirilica o con una marca combinante tambien
// se atrapa.
function vmTextoSeguro(t) {
  return typeof t === 'string' && !VM_PROHIBIDAS.test(vmCanon(t));
}

const VM_OMITIDO = '[texto omitido]';

// Las palabras de `s` (separadas por espacios) que caen dentro de una coincidencia de la red, mirando dos formas del texto:
// la canonica (`vmCanon`, con su puntuacion) y la sin puntuacion (`vmNorm`), cada una con las palabras unidas por un espacio.
// Devuelve {palabras, separadores, marcadas}; `separadores[k]` es el espacio que antecede a la palabra `k`, y `cola` el final.
function _vmPalabrasProhibidas(s) {
  const partes = s.split(/(\s+)/);
  const palabras = [];
  const separadores = [];
  let sep = '';
  for (let i = 0; i < partes.length; i++) {
    if (i % 2 === 1) { sep = partes[i]; continue; }
    if (partes[i] === '') continue;
    palabras.push(partes[i]);
    separadores.push(sep);
    sep = '';
  }
  const marcadas = palabras.map(() => false);
  const vacias = palabras.map(() => false);
  for (const forma of [vmCanon, vmNorm]) {
    const spans = [];
    let unido = '';
    palabras.forEach((w, k) => {
      const f = forma(w);
      if (f === '') { spans.push(null); if (forma === vmNorm) vacias[k] = true; return; }
      if (unido !== '') unido += ' ';
      spans.push([unido.length, unido.length + f.length]);
      unido += f;
    });
    const re = new RegExp(VM_PROHIBIDAS.source, 'gi');
    let m = re.exec(unido);
    while (m) {
      const a = m.index;
      const b = a + m[0].length;
      spans.forEach((p, k) => { if (p && p[0] < b && p[1] > a) marcadas[k] = true; });
      if (m[0].length === 0) re.lastIndex++;
      m = re.exec(unido);
    }
  }
  // Una palabra sin letras ni numeros («·», «-») entre dos marcadas se va con ellas: queda UNA marca.
  for (let k = 0; k < palabras.length; k++) {
    if (!marcadas[k]) continue;
    let j = k + 1;
    while (j < palabras.length && vacias[j] && !marcadas[j]) j++;
    if (j < palabras.length && marcadas[j]) for (let x = k + 1; x < j; x++) marcadas[x] = true;
  }
  return { palabras: palabras, separadores: separadores, marcadas: marcadas, cola: sep };
}

// El texto con cada PALABRA que forma parte de una coincidencia de la red cambiada por «[texto omitido]» (una sola marca por
// racha de palabras). Es para el texto de TERCEROS (la direccion, la referencia, las notas, el nombre): asi un «Calle 3 en,
// camino a Obrajes» no traba el mensaje entero. Se compara en las dos formas (con y sin puntuacion), se reemplaza por palabra
// entera (nada se corta ni se normaliza fuera de lo que coincide) y se llega a un punto fijo: tras reemplazar se vuelve a
// probar (hasta 3 pasadas) y, si aun coincide, devuelve solo la marca. Con `max` (opcional) el resultado no pasa de `max`
// caracteres: la marca es mas larga que una palabra corta, asi que se quitan palabras ENTERAS del final (un prefijo de palabras
// enteras de un texto limpio sigue limpio).
function vmSinProhibidas(t, max) {
  const r = _vmSinProhibidas(t);
  if (!(Number(max) > 0) || r.length <= max) return r;
  let salida = '';
  for (const w of (r.match(/\[texto omitido\]|\S+/g) || [])) {
    const sig = salida === '' ? w : salida + ' ' + w;
    if (sig.length > max) break;
    salida = sig;
  }
  return salida === '' ? r.slice(0, max) : salida;
}
function _vmSinProhibidas(t) {
  let s = _vmCadena(t);
  for (let pasada = 0; pasada < 3; pasada++) {
    const r = _vmPalabrasProhibidas(s);
    if (!r.marcadas.some(Boolean)) return s;
    let salida = '';
    let enMarca = false;
    r.palabras.forEach((w, k) => {
      if (r.marcadas[k]) {
        if (!enMarca) salida += r.separadores[k] + VM_OMITIDO;
        enMarca = true;
      } else {
        salida += r.separadores[k] + w;
        enMarca = false;
      }
    });
    s = salida + r.cola;
  }
  return VM_PROHIBIDAS.test(vmCanon(s)) || VM_PROHIBIDAS.test(vmNorm(s)) ? VM_OMITIDO : s;
}

// ---------------------------------------------------------------------------
// Estado por telefono, repetidos y pedidos
// ---------------------------------------------------------------------------
function _vmClaveValida(from) {
  return /^\d{6,20}$/.test(_vmCadena(from));
}
function _vmIdValido(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 300
    && id !== '__proto__' && id !== 'constructor' && id !== 'prototype';
}
function _vmVence(paso) {
  return paso === 'esperando_comprobante' ? VM_VENCE_COMPROBANTE_MS : VM_VENCE_MS;
}

// `ventaMinima` de los datos estaticos: lo que sigue ahi tras PR-4b (`av.ventana`, y como tope local de caida `av.dia`, `transferencias`, `avisosPedido`;
// `avisosHuerfanos`) y, hasta el retiro del respaldo, los mapas viejos `estados`, `vistos`, `pedidos` y `reservasDelDia` (YA NO se crean: el estado y las
// reservas del dia viven en el servidor, ver `vmSes`). `null` si el nodo no tiene datos estaticos.
function vmSd() {
  let raiz = null;
  try { raiz = $getWorkflowStaticData('global'); } catch (e) { return null; }
  if (!_vmObjeto(raiz)) return null;
  if (!_vmObjeto(raiz.ventaMinima)) raiz.ventaMinima = {};
  return raiz.ventaMinima;
}

function vmEstadoBase() {
  return {
    paso: 'inicio',
    carrito: [], pendiente: null,
    entrega: '', direccion: '', referencia: '', nombre: '',
    pedidoId: '', reserva: null,
    extraccionesVacias: 0, ilegibles: 0, ultimaDerivacionMs: 0,
    ultimoMensajeMs: 0, ultimoMensajeId: '', cartaBotonMs: 0,
  };
}
// ¿El botón «Ver la carta» ya salió en esta conversación (hace menos de 24 h)? `marca` es `estado.cartaBotonMs`.
function vmCartaBotonVigente(marca, ahoraMs) {
  const m = Number(marca);
  const a = Number(ahoraMs);
  return Number.isFinite(m) && Number.isFinite(a) && m > 0 && a >= m && a - m < VM_CARTA_MS;
}

// El estado de `from`; el de partida si no hay, si esta vencido (60 min; 24 h en
// `esperando_comprobante`, como el QR del servidor) o si no hay datos estaticos.
// Siempre una copia: quien lo cambia no toca lo guardado hasta `vmEscribirEstado`.
function vmLeerEstado(sd, from, ahoraMs) {
  const base = vmEstadoBase();
  if (!sd || !_vmClaveValida(from) || !_vmHay(sd.estados, from)) return base;
  const e = sd.estados[from];
  if (!_vmObjeto(e)) return base;
  // El estado venció (60 min): se pierde todo salvo la marca del botón de la carta, que dura 24 h desde que salió.
  if (!(Number(ahoraMs) - Number(e.ultimoMensajeMs || 0) < _vmVence(e.paso))) {
    if (vmCartaBotonVigente(e.cartaBotonMs, ahoraMs)) base.cartaBotonMs = Number(e.cartaBotonMs);
    return base;
  }
  return Object.assign(base, JSON.parse(JSON.stringify(e)));
}

// Guarda una copia del estado con `ultimoMensajeMs = ahoraMs`. `false` si no se pudo.
function vmEscribirEstado(sd, from, estado, ahoraMs) {
  if (!sd || !_vmClaveValida(from) || !_vmObjeto(estado) || !Number.isFinite(Number(ahoraMs))) return false;
  if (!_vmObjeto(sd.estados)) sd.estados = {};
  const copia = JSON.parse(JSON.stringify(estado));
  copia.ultimoMensajeMs = Number(ahoraMs);
  sd.estados[String(from)] = copia;
  vmBarrer(sd, ahoraMs);
  return true;
}

// Quita estados vencidos y repetidos de mas de 24 h, y recorta cada mapa a su tope
// (se van los mas viejos). NO toca `pedidos`: los barre `Armar mensajes` con 72 h.
function vmBarrer(sd, ahoraMs) {
  const r = { estados: 0, vistos: 0 };
  const ahora = Number(ahoraMs);
  if (!sd || !Number.isFinite(ahora)) return r;
  if (_vmObjeto(sd.estados)) {
    for (const k of Object.keys(sd.estados)) {
      const e = sd.estados[k];
      if (!_vmObjeto(e) || !(ahora - Number(e.ultimoMensajeMs || 0) < _vmVence(e.paso))) {
        delete sd.estados[k];
        r.estados++;
      }
    }
    const claves = Object.keys(sd.estados);
    if (claves.length > VM_MAX_ESTADOS) {
      claves.sort((a, b) => Number(sd.estados[a].ultimoMensajeMs || 0) - Number(sd.estados[b].ultimoMensajeMs || 0));
      for (const k of claves.slice(0, claves.length - VM_MAX_ESTADOS)) { delete sd.estados[k]; r.estados++; }
    }
  }
  if (_vmObjeto(sd.vistos)) {
    for (const k of Object.keys(sd.vistos)) {
      if (!(ahora - Number(sd.vistos[k]) < VM_VISTOS_MS)) { delete sd.vistos[k]; r.vistos++; }
    }
    const claves = Object.keys(sd.vistos);
    if (claves.length > VM_MAX_VISTOS) {
      claves.sort((a, b) => Number(sd.vistos[a]) - Number(sd.vistos[b]));
      for (const k of claves.slice(0, claves.length - VM_MAX_VISTOS)) { delete sd.vistos[k]; r.vistos++; }
    }
  }
  return r;
}

// ¿Este mensaje ya se proceso en las ultimas 24 h? Un id vacio o raro nunca cuenta como visto.
function vmYaVisto(sd, idMensaje, ahoraMs) {
  if (!sd || !_vmIdValido(idMensaje) || !_vmHay(sd.vistos, idMensaje)) return false;
  return Number(ahoraMs) - Number(sd.vistos[idMensaje]) < VM_VISTOS_MS;
}
function vmMarcarVisto(sd, idMensaje, ahoraMs) {
  if (!sd || !_vmIdValido(idMensaje) || !Number.isFinite(Number(ahoraMs))) return false;
  if (!_vmObjeto(sd.vistos)) sd.vistos = {};
  sd.vistos[idMensaje] = Number(ahoraMs);
  vmBarrer(sd, ahoraMs);
  return true;
}

// ---------------------------------------------------------------------------
// La sesion del servidor (PR-4a): el estado por telefono, sus pedidos y los mensajes vistos
// ---------------------------------------------------------------------------
// Cuanto vive el bloque en el servidor, en MINUTOS (el servidor admite 1 a 4320). Con pedidos guardados, 72 h (4320): cada pedido se poda por su
// `guardadoMs`, el bloque solo es el tope. Sin pedidos, lo que dura el estado: 24 h en `esperando_comprobante` (como el QR del servidor), 60 min en el resto.
// Las reservas del día (`reservas: {dia, n}`, tope diario por teléfono) viven en el mismo bloque: si `dia` es HOY en La Paz (UTC-4 fijo), el bloque no vence antes de la medianoche local
// (máx. 4320); si no, un cliente inactivo 60 min recuperaría el tope del día. `ahoraMs` ausente: sin esa extensión (los llamadores sin reservas).
function vmMinHastaMedianoche(ahoraMs) {
  const local = new Date(Number(ahoraMs) - 240 * 60000);
  const dia = local.getUTCFullYear() + '-' + String(local.getUTCMonth() + 1).padStart(2, '0') + '-' + String(local.getUTCDate()).padStart(2, '0');
  const minutos = local.getUTCHours() * 60 + local.getUTCMinutes() + (local.getUTCSeconds() > 0 || local.getUTCMilliseconds() > 0 ? 1 : 0);
  return { dia: dia, min: Math.max(1, 1440 - minutos) };
}
function vmVenceEnMin(bloque, ahoraMs) {
  const b = _vmObjeto(bloque) ? bloque : {};
  let v;
  if (_vmObjeto(b.pedidos) && Object.keys(b.pedidos).length > 0) v = 4320;
  else v = _vmObjeto(b.estado) && b.estado.paso === 'esperando_comprobante' ? 1440 : 60;
  // La marca del botón de la carta vive 24 h desde que salió: el bloque no vence antes (máx. 4320 min).
  if (ahoraMs !== undefined && _vmObjeto(b.estado) && vmCartaBotonVigente(b.estado.cartaBotonMs, ahoraMs)) {
    v = Math.min(4320, Math.max(v, Math.ceil((VM_CARTA_MS - (Number(ahoraMs) - Number(b.estado.cartaBotonMs))) / 60000)));
  }
  if (ahoraMs !== undefined && _vmObjeto(b.reservas) && Number.isFinite(Number(ahoraMs))) {
    const h = vmMinHastaMedianoche(ahoraMs);
    if (b.reservas.dia === h.dia) v = Math.min(4320, Math.max(v, h.min));
  }
  return v;
}

// La vista de la sesion para el telefono `from`, con la forma de `sd`: `estados[from]` y `pedidos` (los de ESE telefono, ya sin los de mas de 72 h).
//   ses.ok        el servidor contesto el `leer` con una conversacion valida (sin eso no hay version y no se puede comprometer)
//   ses.version   la version leida (la que pide `comprometer`)
//   ses.previo    el bloque tal como estaba al empezar el turno (o el que se arma de la memoria vieja): lo que restaura la compensacion
//   ses.deRespaldo  el estado o un pedido salio de la memoria vieja de n8n y se migra al comprometer
// LECTURA DE RESPALDO (solo hasta VM_RESPALDO_HASTA_MS): si el servidor no tiene NADA para el telefono (version 0: nunca se comprometio) y la memoria vieja
// tiene un estado vigente o pedidos suyos, se usan; al comprometer quedan en el servidor y `vmRetirarRespaldo` los borra de la memoria vieja.
function vmSes(from, ahoraMs) {
  const cfg = vmCfg();
  const s = _vmObjeto(cfg.sesion) ? cfg.sesion : {};
  const ahora = Number(ahoraMs);
  const ses = { ok: s.ok === true, version: Number.isInteger(s.version) && s.version >= 0 ? s.version : 0, estados: {}, pedidos: {}, vistos: {}, reservas: null, previo: null, deRespaldo: false };
  const f = _vmCadena(from);
  if (!ses.ok || !_vmClaveValida(f) || !Number.isFinite(ahora)) return ses;
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const bloque = _vmObjeto(s.estado) ? s.estado : null;
  if (bloque) {
    if (_vmObjeto(bloque.estado)) ses.estados[f] = copia(bloque.estado);
    const ps = _vmObjeto(bloque.pedidos) ? bloque.pedidos : {};
    for (const k of Object.keys(ps)) {
      // (al LEER solo se descarta el que tiene una marca de tiempo de mas de 72 h; `vmGuardarPedido` poda tambien los que no la traen)
      if (_vmIdValido(k) && _vmObjeto(ps[k]) && !(Number.isFinite(Number(ps[k].guardadoMs)) && ahora - Number(ps[k].guardadoMs) >= VM_PEDIDOS_MS)) ses.pedidos[k] = copia(ps[k]);
    }
    // Las reservas ya anotadas HOY por este telefono (`{dia, n}`): el tope diario de reservas (`rsDentroDelTope`) lee de aqui; un dia viejo o una forma rara no cuentan.
    if (_vmObjeto(bloque.reservas) && typeof bloque.reservas.dia === 'string' && Number.isInteger(bloque.reservas.n) && bloque.reservas.n >= 0) ses.reservas = { dia: bloque.reservas.dia, n: bloque.reservas.n };
    ses.previo = copia(bloque);
    return ses;
  }
  if (ses.version === 0 && ahora < VM_RESPALDO_HASTA_MS) {
    let viejo = null;
    try { viejo = $getWorkflowStaticData('global').ventaMinima; } catch (e) { viejo = null; }
    if (_vmObjeto(viejo)) {
      if (_vmHay(viejo.estados, f) && _vmObjeto(viejo.estados[f]) && ahora - Number(viejo.estados[f].ultimoMensajeMs || 0) < _vmVence(viejo.estados[f].paso)) {
        ses.estados[f] = copia(viejo.estados[f]);
        ses.deRespaldo = true;
      }
      if (_vmObjeto(viejo.pedidos)) {
        for (const k of Object.keys(viejo.pedidos)) {
          const p = viejo.pedidos[k];
          if (_vmIdValido(k) && _vmObjeto(p) && String(p.from) === f && !(Number.isFinite(Number(p.guardadoMs)) && ahora - Number(p.guardadoMs) >= VM_PEDIDOS_MS)) { ses.pedidos[k] = copia(p); ses.deRespaldo = true; }
        }
      }
      if (ses.deRespaldo) ses.previo = { v: 1, estado: ses.estados[f] || null, pedidos: copia(ses.pedidos) };
    }
  }
  return ses;
}

// Las reservas del dia de este telefono con la forma que lee `rsDentroDelTope` / escribe `rsAnotar` (`sd.reservasDelDia[digitos] = {dia, n}`): un objeto
// de AQUI, nunca el `staticData`. PR-4b: el contador viaja en el bloque del telefono (`reservas`), no en la memoria de n8n. Falla cerrado (sin sesion, sin
// bloque): `rsDentroDelTope` cuenta 0 y el servidor se queda con lo que comprometa `Armar mensajes`.
function vmReservasSd(ses, from) {
  const clave = _vmCadena(from).replace(/\D/g, '');
  const sd = { reservasDelDia: {} };
  if (clave && ses && _vmObjeto(ses.reservas)) sd.reservasDelDia[clave] = { dia: ses.reservas.dia, n: ses.reservas.n };
  return sd;
}

// PR-4b. Lo que contesto «Consumir cupos» (el consumo de los cupos de aviso en el servidor), para quien decide despues:
//   { estado: 'sin_consumo' }   el nodo no corrio (no hubo avisos que armar)
//   { estado: 'ok' }            el servidor concedio (o ya habia concedido, `repetido`): CUENTA EL SERVIDOR, nada local
//   { estado: 'negado', motivo, clave }   `cupo_negado` (agotado, sin tope, datos invalidos): ningun aviso sale
//   { estado: 'falla' }         5xx, timeout, forma rara o un resultado que no es de cupos: fail-open, el aviso sale y se aplica el tope LOCAL DE CAIDA
function vmResultadoCupos() {
  const j = vmPrimero('Consumir cupos');
  if (!j) return { estado: 'sin_consumo' };
  let cuerpo = j.body;
  if (typeof cuerpo === 'string') { try { cuerpo = JSON.parse(cuerpo); } catch (e) { cuerpo = null; } }
  if (Number(j.statusCode) !== 200 || !_vmObjeto(cuerpo)) return { estado: 'falla' };
  if (cuerpo.resultado === 'comprometido' || cuerpo.resultado === 'repetido') return { estado: 'ok' };
  if (cuerpo.resultado === 'cupo_negado') return { estado: 'negado', motivo: _vmCadena(cuerpo.motivo).slice(0, 30), clave: _vmCadena(cuerpo.clave).slice(0, 32) };
  return { estado: 'falla' };
}

// El pedido a guardar, con la ventana de 72 h desde su ultima escritura (`guardadoMs`): se podan los vencidos y, pasado el tope, los mas antiguos
// (el recien escrito nunca). `ped` ya trae `pedidoId`. Devuelve el pedido guardado, o null si no se pudo.
function vmGuardarPedido(ses, ped, ahoraMs) {
  if (!_vmObjeto(ses) || !_vmObjeto(ped) || !_vmIdValido(String(ped.pedidoId || '')) || !Number.isFinite(Number(ahoraMs))) return null;
  const ahora = Number(ahoraMs);
  if (!_vmObjeto(ses.pedidos)) ses.pedidos = {};
  for (const k of Object.keys(ses.pedidos)) {
    const v = ses.pedidos[k];
    if (!v || !(ahora - Number(v.guardadoMs || 0) < VM_PEDIDOS_MS)) delete ses.pedidos[k];
  }
  const id = String(ped.pedidoId);
  ses.pedidos[id] = Object.assign({}, _vmHay(ses.pedidos, id) ? ses.pedidos[id] : {}, ped, { guardadoMs: ahora });
  const claves = Object.keys(ses.pedidos);
  if (claves.length > VM_MAX_PEDIDOS) {
    claves.sort((a, b) => Number(ses.pedidos[a].guardadoMs || 0) - Number(ses.pedidos[b].guardadoMs || 0));
    for (const k of claves.slice(0, claves.length - VM_MAX_PEDIDOS)) delete ses.pedidos[k];
  }
  return ses.pedidos[id];
}

// La clave con que se recuerda un aviso ya enviado cuando el compromiso del estado fallo (`sd.avisosHuerfanos`). El de PEDIDO es por pedidoId; el de COMPROBANTE incluye el medio y el
// resultado del cotejo: un segundo comprobante (otra foto, o el mismo pedido ahora correcto) NO es el mismo aviso huérfano. (Desde el 07/11/2026 el aviso de comprobante es
// UNO por pedido: lo suprime `comprobanteAvisadoMs` del pedido guardado, en `Armar avisos`; esta clave sigue cubriendo solo el compromiso fallido.)
function vmClaveAviso(tipo, pedidoId, mediaId, resultado) {
  const base = _vmCadena(tipo) + ':' + _vmCadena(pedidoId);
  return tipo === 'comprobante' ? base + ':' + _vmCadena(mediaId) + ':' + _vmCadena(resultado) : base;
}

// ¿El mensaje ya se vio segun la memoria vieja? Solo hasta el retiro del respaldo: un reintento de Meta que llega justo al publicar no se responde dos veces.
function vmVistoDeRespaldo(idMensaje, ahoraMs) {
  if (!(Number(ahoraMs) < VM_RESPALDO_HASTA_MS) || !_vmIdValido(idMensaje)) return false;
  let viejo = null;
  try { viejo = $getWorkflowStaticData('global').ventaMinima; } catch (e) { return false; }
  return _vmObjeto(viejo) && vmYaVisto(viejo, idMensaje, ahoraMs);
}

// Despues de comprometer: lo migrado ya esta en el servidor, se borra de la memoria vieja (el telefono y SUS pedidos). Pasado el retiro, se borran
// los tres mapas viejos enteros (nadie los escribe ya). Nunca toca el residuo de PR-4b.
function vmRetirarRespaldo(from, ahoraMs, migrado) {
  let viejo = null;
  try { viejo = $getWorkflowStaticData('global').ventaMinima; } catch (e) { return false; }
  if (!_vmObjeto(viejo)) return false;
  if (!(Number(ahoraMs) < VM_RESPALDO_HASTA_MS)) {
    for (const k of ['estados', 'vistos', 'pedidos', 'reservasDelDia']) delete viejo[k];
    return true;
  }
  if (migrado !== true) return false;
  const f = _vmCadena(from);
  if (_vmObjeto(viejo.estados) && _vmHay(viejo.estados, f)) delete viejo.estados[f];
  if (_vmObjeto(viejo.pedidos)) {
    for (const k of Object.keys(viejo.pedidos)) if (_vmObjeto(viejo.pedidos[k]) && String(viejo.pedidos[k].from) === f) delete viejo.pedidos[k];
  }
  return true;
}

// La atencion del telefono: lo que devolvio la ingesta del entrante si lo trae, y si
// no, lo que dijo `configuracionFlujo`. Ante la duda, normal.
function vmAtencion(rIngesta, cfg) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const a = rIngesta && typeof rIngesta === 'object' && rIngesta.atencion && typeof rIngesta.atencion === 'object'
    ? rIngesta.atencion : null;
  const estados = ['normal', 'operador', 'bloqueado'];
  const estado = a && estados.indexOf(a.estado) >= 0 ? a.estado
    : (estados.indexOf(c.atencionEstado) >= 0 ? c.atencionEstado : 'normal');
  const avisarIngesta = rIngesta && typeof rIngesta === 'object' ? rIngesta.avisarRecepcion : '';
  const avisarCfg = a && a.avisarRecepcion !== undefined ? a.avisarRecepcion : c.atencionAvisarRecepcion;
  const avisar = ['operador', 'bloqueado'].indexOf(avisarIngesta || avisarCfg) >= 0 ? (avisarIngesta || avisarCfg) : '';
  return {
    estado: estado,
    avisar: avisar,
    mensajeFijo: String((a && a.mensajeFijo) || c.atencionMensajeFijo || '').trim(),
    respuestas: Number(a && a.respuestasEnVentana !== undefined ? a.respuestasEnVentana : c.atencionRespuestas) || 0,
    venceEn: String((a && a.ventanaVenceEn) || c.atencionVenceEn || ''),
  };
}

// ¿El telefono empieza con alguno de los prefijos del CSV? Sin prefijos NO se permite
// (responder a un numero extranjero cuesta su tarifa).
function vmPrefijoPermitido(from, csv) {
  const f = vmDigitos(from);
  if (!f) return false;
  const ps = _vmCadena(csv).split(',').map(vmDigitos).filter(Boolean);
  return ps.length > 0 && ps.some((p) => f.startsWith(p));
}

// ---------------------------------------------------------------------------
// Botones y codigos
// ---------------------------------------------------------------------------
// El id de un boton: `tipo|parte|parte…`, hasta 256 caracteres. Devuelve `null` (nunca
// un id recortado) si el tipo o una parte llevan un caracter que no es de la lista
// (`A-Z a-z 0-9 _ . : = ~ + -`), si una parte esta vacia o si el id pasa de 256.
const _VM_TIPO_BOTON = /^[A-Za-z0-9_]{1,20}$/;
const _VM_PARTE_BOTON = /^[A-Za-z0-9_.:=~+-]{1,200}$/;
function vmIdDeBoton(tipo, ...partes) {
  const todas = [tipo].concat(partes).map(_vmCadena);
  if (!_VM_TIPO_BOTON.test(todas[0])) return null;
  for (const p of todas.slice(1)) {
    if (!_VM_PARTE_BOTON.test(p)) return null;
  }
  const id = todas.join('|');
  return id.length <= VM_MAX_ID_BOTON ? id : null;
}
function vmLeerBoton(id) {
  if (typeof id !== 'string' || id.length === 0 || id.length > VM_MAX_ID_BOTON) return null;
  const p = id.split('|');
  if (!_VM_TIPO_BOTON.test(p[0])) return null;
  for (const x of p.slice(1)) {
    if (!_VM_PARTE_BOTON.test(x)) return null;
  }
  return { tipo: p[0], partes: p.slice(1) };
}

// 4 caracteres en base 36, en mayusculas, de un instante (el codigo que ve el cliente).
function vmCodigoCorto(ms) {
  const n = Math.floor(Math.abs(Number(ms)) || 0);
  return n.toString(36).toUpperCase().padStart(4, '0').slice(-4);
}

// ---------------------------------------------------------------------------
// Claves estables (B0): el mismo estado de partida y la misma confirmacion dan SIEMPRE la misma clave
// ---------------------------------------------------------------------------
// n8n carga los datos estaticos al empezar cada ejecucion y los reescribe al terminar: dos ejecuciones
// simultaneas (el doble toque en «Confirmar pedido») parten del MISMO estado. Si la clave del pedido saliera
// del reloj (como hasta el PR-2) saldrian dos pedidos distintos; si sale de un ANCLA (el `ultimoMensajeMs` del
// estado leido, que ambas ejecuciones ven igual) y de lo que se confirma, saldria el mismo, y el servidor
// (`registrarCierre`, idempotente por tipo y referencia) cuenta UN cierre. Ningun reloj entra a la clave.

// El texto canonico de un valor JSON: claves ordenadas, sin `undefined`. Dos copias del mismo dato dan el mismo texto.
function _vmCanonico(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return '[' + v.map(_vmCanonico).join(',') + ']';
  if (typeof v === 'object') {
    return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + _vmCanonico(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

// Huella FNV-1a de 32 bits (sin signo) del texto canonico de `valor`. Recorre las unidades de 16 bits del texto:
// determinista, sin `crypto` (el sandbox de n8n no lo tiene). No es criptografica: es una clave, no un secreto.
function vmHuella(valor) {
  const t = typeof valor === 'string' ? valor : _vmCanonico(valor);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// La clave estable de un pedido o una reserva: {id, codigo, huella}.
//   id     = '<prefijo>-<fecha de La Paz del ancla>-<ultimos 4 del telefono>-<huella en base 36, 7 caracteres>'
//   codigo = 4 caracteres en base 36 de la misma huella (el que ve el cliente y el restaurante).
// La huella mezcla el ancla, el telefono ENTERO, la fecha y lo que se confirma (`contenido`: el carrito o la reserva).
// El ANCLA es el `ultimoMensajeMs` del estado leido al empezar el turno: dos ejecuciones simultaneas lo ven igual; el
// mismo cliente que repite despues el mismo pedido lo ve distinto, porque el estado se reescribe en cada turno.
// Sin ancla valida (0 o ausente) usa `respaldoMs`, y la clave deja de ser estable (como antes de B0).
function vmIdEstable(prefijo, from, contenido, anclaMs, respaldoMs) {
  const valido = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
  const ancla = valido(anclaMs) ? Math.floor(anclaMs) : (valido(respaldoMs) ? Math.floor(respaldoMs) : 0);
  const tel = _vmCadena(from).replace(/\D/g, '');
  const fecha = vmFechaLocal(ancla);
  const huella = vmHuella([prefijo, ancla, tel, fecha, _vmCanonico(contenido)].join('|'));
  return {
    id: prefijo + '-' + fecha + '-' + tel.slice(-4) + '-' + huella.toString(36).padStart(7, '0'),
    codigo: vmCodigoCorto(huella),
    huella: huella,
  };
}

// ---------------------------------------------------------------------------
// Fechas y horario (America/La_Paz)
// ---------------------------------------------------------------------------
function _vmPad2(n) { return (n < 10 ? '0' : '') + n; }
function _vmEsFecha(f) {
  if (typeof f !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const p = f.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}
// Minutos desde medianoche de «H:MM» o «HH:MM» (24:00 vale 1440); NaN si no se entiende.
function _vmMinutos(hhmm) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(_vmCadena(hhmm));
  if (!m) return NaN;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (mi > 59 || h > 24 || (h === 24 && mi !== 0)) return NaN;
  return h * 60 + mi;
}
function _vmHHMM(min) { return _vmPad2(Math.floor(min / 60)) + ':' + _vmPad2(min % 60); }

function vmFechaLocal(ms) {
  const d = new Date(Number(ms) + VM_TZ_OFFSET_MIN * 60000);
  return d.getUTCFullYear() + '-' + _vmPad2(d.getUTCMonth() + 1) + '-' + _vmPad2(d.getUTCDate());
}
function vmHoraLocal(ms) {
  const d = new Date(Number(ms) + VM_TZ_OFFSET_MIN * 60000);
  return _vmPad2(d.getUTCHours()) + ':' + _vmPad2(d.getUTCMinutes());
}
// «viernes» de «2026-10-09»; null si la fecha no existe. Lo calcula el codigo, nunca el modelo.
function vmDiaSemana(fecha) {
  if (!_vmEsFecha(fecha)) return null;
  const p = fecha.split('-').map(Number);
  return VM_DIAS[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()];
}
// El instante de una fecha y hora de La Paz; NaN si no se entiende. Sin hora, la medianoche.
function vmMsLocal(fecha, hhmm) {
  if (!_vmEsFecha(fecha)) return NaN;
  const min = hhmm === undefined ? 0 : _vmMinutos(hhmm);
  if (Number.isNaN(min)) return NaN;
  const p = fecha.split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]) + min * 60000 - VM_TZ_OFFSET_MIN * 60000;
}
// «viernes 9 de octubre a las 20:00» (sin hora: «viernes 9 de octubre»); '' si la fecha no existe.
function vmFechaLegible(fecha, hhmm) {
  if (!_vmEsFecha(fecha)) return '';
  const p = fecha.split('-').map(Number);
  const base = vmDiaSemana(fecha) + ' ' + p[2] + ' de ' + VM_MESES[p[1] - 1];
  if (hhmm === undefined || hhmm === null || hhmm === '') return base;
  const min = _vmMinutos(hhmm);
  return Number.isNaN(min) ? base : base + ' a las ' + _vmHHMM(min % 1440);
}
// Los proximos `n` dias (14 por omision) desde hoy en La Paz: `[{fecha, dia, texto, relativo}]`,
// con `relativo` «hoy», «mañana» o ''. Es la tabla que se le da al modelo para que no calcule fechas.
function vmTablaDeDias(ahoraMs, n) {
  const cuantos = Math.max(1, Math.min(62, Number.isInteger(n) ? n : 14));
  const hoy = vmFechaLocal(ahoraMs).split('-').map(Number);
  const tabla = [];
  for (let i = 0; i < cuantos; i++) {
    const d = new Date(Date.UTC(hoy[0], hoy[1] - 1, hoy[2] + i));
    const fecha = d.getUTCFullYear() + '-' + _vmPad2(d.getUTCMonth() + 1) + '-' + _vmPad2(d.getUTCDate());
    tabla.push({
      fecha: fecha,
      dia: VM_DIAS[d.getUTCDay()],
      texto: vmFechaLegible(fecha),
      relativo: i === 0 ? 'hoy' : (i === 1 ? 'mañana' : ''),
    });
  }
  return tabla;
}

// Los tramos de un dia: «cerrado», «12:00-22:00» o «12:00-15:00/18:00-23:00». Un tramo
// no cruza la medianoche (hasta 24:00 si cierra a esa hora). null si algo no se entiende.
function _vmTramos(texto) {
  const val = _vmCadena(texto).trim().toLowerCase();
  if (val === 'cerrado' || val === 'cerrada') return [];
  const tramos = [];
  for (const tr of val.split('/')) {
    const m = /^\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/.exec(tr);
    if (!m) return null;
    const d = _vmMinutos(m[1]);
    const f = _vmMinutos(m[2]);
    if (Number.isNaN(d) || Number.isNaN(f) || !(f > d) || d >= 1440) return null;
    tramos.push({ d: d, f: f });
  }
  tramos.sort((a, b) => a.d - b.d);
  for (let j = 1; j < tramos.length; j++) {
    if (tramos[j].d < tramos[j - 1].f) return null;
  }
  return tramos.map((x) => ({ desde: _vmHHMM(x.d), hasta: _vmHHMM(x.f) }));
}
// El horario en la forma `{lun:[{desde,hasta}], mar:[…], …, dom:[]}` desde el CSV
// «lun=12:00-22:00,…,dom=cerrado» o desde un objeto ya convertido (sus valores pueden ser
// arreglos de tramos o el texto de un dia). Un dia que no se nombra queda cerrado. `null` si
// algo no se entiende (clave de dia desconocida o repetida, hora invalida, tramos cruzados).
function vmHorario(v) {
  const h = {};
  for (const k of VM_CLAVES_DIA) h[k] = [];
  if (_vmObjeto(v)) {
    let alguno = false;
    for (const k of Object.keys(v)) {
      if (k.charAt(0) === '_') continue;
      if (VM_CLAVES_DIA.indexOf(k) < 0) return null;
      alguno = true;
      const x = v[k];
      if (typeof x === 'string') {
        const tr = _vmTramos(x);
        if (tr === null) return null;
        h[k] = tr;
      } else if (Array.isArray(x)) {
        const tr = [];
        for (const t of x) {
          const d = t ? _vmMinutos(t.desde) : NaN;
          const f = t ? _vmMinutos(t.hasta) : NaN;
          if (Number.isNaN(d) || Number.isNaN(f) || !(f > d) || d >= 1440) return null;
          tr.push({ desde: _vmHHMM(d), hasta: _vmHHMM(f) });
        }
        h[k] = tr;
      } else {
        return null;
      }
    }
    return alguno ? h : null;
  }
  const t = _vmCadena(v).trim();
  if (!t) return null;
  const nombrados = {};
  for (const par of t.split(',')) {
    if (!par.trim()) continue;
    const i = par.indexOf('=');
    if (i < 0) return null;
    const clave = vmNorm(par.slice(0, i)).slice(0, 3);
    if (VM_CLAVES_DIA.indexOf(clave) < 0 || nombrados[clave]) return null;
    nombrados[clave] = true;
    const tr = _vmTramos(par.slice(i + 1));
    if (tr === null) return null;
    h[clave] = tr;
  }
  return Object.keys(nombrados).length ? h : null;
}

// El horario en palabras, de lunes a domingo, juntando los dias seguidos que abren igual:
// «lunes a viernes de 12:00 a 16:00 y de 18:00 a 22:00; sábado y domingo de 12:00 a 22:00». Un dia sin tramos dice
// «cerrado». '' si el horario no se entiende o no esta. Sirve de respaldo cuando `horarioAtencion` (el texto que
// escribe el negocio) esta vacio: asi el horario que se aplica y el que se dice salen de la misma fuente.
function vmHorarioLegible(v) {
  const h = vmHorario(v);
  if (!h) return '';
  const orden = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
  const tramosTxt = (k) => (h[k].length
    ? h[k].map((t) => 'de ' + t.desde + ' a ' + t.hasta).join(' y ')
    : 'cerrado');
  const grupos = [];
  for (const k of orden) {
    const txt = tramosTxt(k);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.txt === txt) ultimo.dias.push(k); else grupos.push({ txt: txt, dias: [k] });
  }
  const nombre = (k) => VM_DIAS[VM_CLAVES_DIA.indexOf(k)];
  return grupos.map((g) => {
    const n = g.dias.length;
    const dias = n === 1 ? nombre(g.dias[0]) : (n === 2 ? nombre(g.dias[0]) + ' y ' + nombre(g.dias[1]) : nombre(g.dias[0]) + ' a ' + nombre(g.dias[n - 1]));
    return dias + ' ' + g.txt;
  }).join('; ');
}

// ¿Esta abierto ahora? `{abierto, hoyCerrado, sinHorario}`. Sin horario (o uno que no se
// entiende) NO se bloquea nada: abierto con `sinHorario: true`. `hoyCerrado`: hoy no tiene tramos.
function vmAbierto(horario, ahoraMs) {
  const h = vmHorario(horario);
  if (!h) return { abierto: true, hoyCerrado: false, sinHorario: true };
  const d = new Date(Number(ahoraMs) + VM_TZ_OFFSET_MIN * 60000);
  const tramos = h[VM_CLAVES_DIA[d.getUTCDay()]];
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return {
    abierto: tramos.some((x) => min >= _vmMinutos(x.desde) && min < _vmMinutos(x.hasta)),
    hoyCerrado: tramos.length === 0,
    sinHorario: false,
  };
}
