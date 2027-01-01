// =============================================================================
// MÓDULO PEDIDOS · ENTREGA (prefijo `pe`): los datos de entrega de un pedido de venta digital (modo, ciudad, dirección, nombre, teléfono y ubicación) y lo que falta para cerrarlo.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `cobro.js` (`cbLinea`, `cbEsObjeto`)
// y de `tiendas.js` (la entrega pregunta por la tienda del recojo). Funciones PURAS, sin red y SIN textos de ningún comercio: las frases de lo que falta (`faltaModo`, `faltaTienda`, `faltaCiudad`, `faltaNombre`, `faltaTelefono`,
// `faltaDireccion`, `entregaACoordinar`) las pone quien llama con `d.frase`. Opciones: ninguna (la regla de la entrega es la misma para todo comercio que la use). Cero mensajes por conversación.
// La entrega que guarda la ficha: { modo, ciudad, direccion, nombre, telefono, ubicacion: {lat,lng}|null[, dirCat: true][, nombrePropuesto[, nombrePreguntado]] }. El modo sale de la lista del comercio (dato `modosDeEntrega`, separados por coma).
function peEntregaBase() {
  return { modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null };
}
// EL NOMBRE DE QUIEN RECIBE (01/01/2027, reclamo «vuelve a pedir el nombre»). Completo = 2 palabras o más, sin cifras («Ana [nº]» no lo es).
function peNombreCompleto(v) {
  const t = String(v === undefined || v === null ? '' : v).trim();
  return !/[\p{N}[\]]/u.test(t) && t.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length >= 2;
}
// La entrega vacía para el pedido SIGUIENTE (Andres, 01/01/2027: «Confirmarlo»): el nombre completo del pedido que se cierra queda como `nombrePropuesto`, NUNCA como `nombre`: falta hasta que el cliente lo confirma. El teléfono y la dirección no se conservan.
function peEntregaTrasPedido(entrega) {
  const e = cbEsObjeto(entrega) ? entrega : {};
  const n = typeof e.nombre === 'string' && e.nombre !== '' ? e.nombre : e.nombrePropuesto;
  return Object.assign(peEntregaBase(), peNombreCompleto(n) ? { nombrePropuesto: n } : {});
}
// Lo que el cliente responde a «¿A nombre de …?» (texto crudo): 'si', 'no' o ''. Listas cerradas: ante la duda, '' (se vuelve a preguntar; nunca se da por confirmado).
function peRespuestaAlNombre(texto, propuesto, norm) {
  const crudo = String(texto === undefined || texto === null ? '' : texto).trim();
  const n = norm(crudo);
  const primero = norm(crudo.split(/[,.;!?\n]+/).find((x) => norm(x) !== '') || '');
  if (/^(no|nop|negativo)$/.test(primero) || /^no (es|va|sera|a) (a )?(ese|mi|su|esa)\b/.test(n) || /\b(otra persona|otro nombre|a nombre de otr[oa])\b/.test(n)) return 'no';
  if (crudo.startsWith('¿')) return '';
  if (/\b(no|pero|otr[oa]s?|distint[oa]|diferente|mejor|cambi\w*|corri\w*|excepto|salvo)\b/.test(n)) return '';
  const aNombre = /\b(?:a nombre de|es para|para mi|para el|para la)\b(.*)$/.exec(n);
  if (aNombre && !(' ' + aNombre[1].trim() + ' ').startsWith(' ' + norm(propuesto) + ' ')) return '';
  if (/^(ok|okay|dale|de acuerdo|esta bien|confirmo|confirmado|claro)( gracias| por favor)?$/.test(n)) return 'si';
  if (/^(si+|sip|si si|asi es|correcto|exacto|exactamente|claro que si|por supuesto|afirmativo|es correcto|(si )?(a )?(ese|mi|el mismo|mismo|ese mismo) nombre|a nombre de .+|(si )?a nombre mio)( si| correcto| por favor| gracias| a (ese|mi) nombre| ese nombre| ese mismo| a nombre de .+)*$/.test(primero)) return 'si';
  return /^s[ií]\s/i.test(crudo) && /^sí/i.test(crudo) && !/[¿?]/.test(crudo) ? 'si' : '';
}
// El nombre de la entrega tras este turno. `a` = la entrega de la ficha, `dicho` = el nombre que extrajo el modelo, `turno` = { texto (lo del cliente), pidioNombre (el asistente acaba de pedir el nombre completo), preguntado (acaba de preguntar «¿A nombre de …?») }.
//   con un nombre PROPUESTO: vale el que el cliente ESCRIBE en este turno, o «sí» a la pregunta; lo que el modelo trae de la charla anterior no confirma nada;
//   un nombre completo no se pisa con una parte de él; el nombre y el apellido sueltos se unen SOLO si se acaba de pedir el nombre completo; una corrección explícita reemplaza.
function peNombreDelTurno(a, dicho, turno, norm) {
  const limpio = (v) => String(v || '').replace(/\[nº\]/g, ' ').replace(/\s+/g, ' ').trim();
  const pal = (v) => norm(v).split(' ').filter((w) => w !== '');
  const nuevo = limpio(dicho);
  const n = norm(turno.texto);
  const previo = limpio(a.nombre);
  if (a.nombrePropuesto && previo === '') {
    const igual = { nombre: '', nombrePropuesto: a.nombrePropuesto };
    const responde = turno.preguntado === true ? peRespuestaAlNombre(turno.texto, a.nombrePropuesto, norm) : '';
    const esElMismo = norm(nuevo) === norm(a.nombrePropuesto);
    if (responde === 'no' && (nuevo === '' || esElMismo)) return { nombre: '' };
    const escrito = nuevo !== '' && (' ' + n + ' ').includes(' ' + norm(nuevo) + ' ');
    if (escrito && !(pal(nuevo).length === 1 && pal(a.nombrePropuesto).includes(pal(nuevo)[0]))) return { nombre: nuevo };
    if (responde === 'no') return { nombre: '' };
    return responde === 'si' ? { nombre: a.nombrePropuesto } : igual;
  }
  if (nuevo === '' || previo === '') return { nombre: nuevo === '' ? previo : nuevo };
  const ya = pal(previo); const dice = pal(nuevo);
  const corrige = /^(no|nop)\b|\b(corri\w*|equivo\w*|perdon|en realidad|mejor|sino|a nombre de|mi nombre es|me llamo|soy|cambi\w*)\b/.test(n);
  if (peNombreCompleto(previo) && dice.length < ya.length && dice.every((w) => ya.includes(w)) && !(corrige && dice.length >= 2)) return { nombre: previo };
  if (turno.pidioNombre === true && ya.length === 1 && dice.length === 1 && ya[0] !== dice[0] && !/\p{N}/u.test(nuevo) && (!corrige || /\bapellido\b/.test(n))) return { nombre: (previo + ' ' + nuevo).slice(0, 60) };
  return { nombre: nuevo };
}
// Los modos de entrega que declaró el comercio (dato de «Config base», separados por coma). Sin lista (o con el marcador), el modo es una línea corta del cliente.
function peModos(base) {
  const crudo = cbEsObjeto(base) && typeof base.modosDeEntrega === 'string' ? base.modosDeEntrega : '';
  if (/^REEMPLAZAR_/.test(crudo.trim())) return [];
  return crudo.split(/[,;]+/).map((x) => cbLinea(x, 40)).filter((x) => x !== '').slice(0, 10);
}
// El teléfono de contacto: SOLO dígitos, de 8 a 15 (se admiten espacios, guiones, paréntesis y un «+» inicial). NO pasa por la memoria de la charla (que enmascara los números largos). Si el modelo devuelve «MISMO», el cliente dijo que es el de este chat: se usa `from`.
function peTelefono(v, from) {
  const s = typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  if (/^mismo$/i.test(s)) { const d = String(from === undefined || from === null ? '' : from).replace(/\D/g, ''); return /^\d{8,15}$/.test(d) ? d : ''; }
  if (!/^\+?[\d\s().-]{8,25}$/.test(s)) return '';
  const d = s.replace(/\D/g, '');
  return /^\d{8,15}$/.test(d) ? d : '';
}
// d = { norm, frase, entregaDeFicha, paraMemoria, nombraTienda }: `norm` normaliza un texto, `frase(clave, valores)` completa una frase del comercio, `entregaDeFicha(v)` sanea la entrega de la ficha,
// `paraMemoria(t)` enmascara los números largos (un NIT o un CI no entra a la ficha) y `nombraTienda(texto)` dice si un texto nombra una de las tiendas (`tdCrearTiendas`).
function peCrearEntrega(d) {
  const norm = d.norm;
  // OPCIÓN (dato del comercio, `opciones()` opcional → { pinReemplazaDireccion }): con ella verdadera, el pin de WhatsApp (`ubicacion`) cuenta como dirección del envío. Sin `opciones`, sin la clave o distinta de `true`: la conducta de siempre.
  const pinReemplazaDireccion = () => {
    const o = typeof d.opciones === 'function' ? d.opciones() : null;
    return o !== null && typeof o === 'object' && o.pinReemplazaDireccion === true;
  };
  // El modo: ¿envío (a domicilio o nacional) o recojo en tienda? Se prueba sobre el texto normalizado.
  const esEnvio = (modo) => /\b(envio|envios|domicilio|delivery|courier|encomienda)\b/.test(norm(modo));
  const esRecojo = (modo) => /\b(recojo|recoger|retiro|retirar)\b/.test(norm(modo));
  // Mezcla lo que ya se sabía con lo que dijo el cliente este turno. Cada campo: una línea corta; el modo, uno de la lista si hay lista (sin tildes ni mayúsculas); lo vacío no pisa lo sabido.
  // `turno` (opcional) = lo que mira `peNombreDelTurno`; sin él (el pedido del catálogo web, que no trae nombre) el nombre no vacío reemplaza y el propuesto se conserva.
  function mezclarEntrega(antes, nueva, modos, from, turno) {
    const a = d.entregaDeFicha(antes);
    const n = cbEsObjeto(nueva) ? nueva : {};
    // Nombre y dirección pasan por el mismo enmascarado de números largos que la memoria de la charla: un NIT o un CI no entra a la ficha.
    const campo = (v, max) => (typeof v === 'string' ? d.paraMemoria(cbLinea(v, max)).slice(0, max) : '');
    // La ubicación NO la propone el modelo: solo viene del pin de WhatsApp; aquí se conserva la que ya estaba.
    const salida = { modo: a.modo, ciudad: a.ciudad, direccion: a.direccion, nombre: a.nombre, telefono: a.telefono, ubicacion: a.ubicacion };
    if (a.dirCat === true) salida.dirCat = true;
    const modo = campo(n.modo, 40);
    if (modo !== '') {
      if (modos.length === 0) salida.modo = modo;
      else { const hallado = modos.find((m) => norm(m) === norm(modo)); if (hallado) salida.modo = hallado; }
    }
    const ciudad = campo(n.ciudad, 40);
    if (ciudad !== '') salida.ciudad = ciudad;
    // La dirección NO pasa por la memoria (mutilaría «2do piso»): solo se enmascaran las secuencias de 7 o más dígitos (un NIT, un CI).
    const direccion = typeof n.direccion === 'string' ? cbLinea(n.direccion, 120).replace(/\d(?:[\s.-]?\d){6,}/g, '[nº]').slice(0, 120) : '';
    if (direccion !== '') { if (direccion !== a.direccion) delete salida.dirCat; salida.direccion = direccion; }   // una dirección dicha por chat se valida como siempre; solo la del catálogo (`dirCat`) se acepta tal cual
    const nombre = campo(n.nombre, 60);
    const conservar = { nombre: nombre !== '' ? nombre : a.nombre, nombrePropuesto: nombre !== '' ? undefined : a.nombrePropuesto };
    const delTurno = cbEsObjeto(turno) ? peNombreDelTurno(a, nombre, turno, norm) : conservar;
    salida.nombre = delTurno.nombre;
    if (delTurno.nombrePropuesto) { salida.nombrePropuesto = delTurno.nombrePropuesto; if (a.nombrePreguntado) salida.nombrePreguntado = a.nombrePreguntado; }
    const telefono = peTelefono(n.telefono, from);
    if (telefono !== '') salida.telefono = telefono;
    // Si el modo es recojo (no un envío), la dirección vieja se limpia: el recojo no lleva dirección de entrega.
    if (esRecojo(salida.modo) && !esEnvio(salida.modo)) { salida.direccion = ''; delete salida.dirCat; }
    return salida;
  }
  // Una dirección EXACTA: 8 caracteres o más, 2 palabras o más y un NÚMERO de puerta (una cifra suelta como «2631», «12-B» o «#45»; no un ordinal como «4to» o «3er») o «s/n» / «sin número». «Zona sur» o «Zona Sur 4to anillo» no lo son.
  function direccionExacta(x) {
    const t = String(x === undefined || x === null ? '' : x).trim();
    const palabras = t.split(/[\s,;]+/).filter((p) => p !== '');
    if (t.length < 8 || palabras.length < 2) return false;
    const sinNumero = /(^|[\s,;])s\/n(?=[\s,;.]|$)/i.test(t) || /\bsin numero\b/.test(norm(t));
    return sinNumero || palabras.some((p) => /^#?\d{1,6}[a-z]?$/i.test(p) || /^\d{1,6}-[a-z0-9]{1,3}$/i.test(p));
  }
  // Lo que FALTA para cerrar el pedido. Siempre: modo, ciudad (en el recojo, la tienda), nombre completo (2 palabras o más) y teléfono de contacto. Un envío pide además la dirección exacta; el recojo no pide dirección.
  function faltaEntrega(e) {
    const x = d.entregaDeFicha(e);
    const f = [];
    const recojo = esRecojo(x.modo) && !esEnvio(x.modo);
    if (x.modo === '') f.push(d.frase('faltaModo'));
    if (recojo) { if (!d.nombraTienda(x.ciudad)) f.push(d.frase('faltaTienda')); }
    else if (x.ciudad === '') f.push(d.frase('faltaCiudad'));
    if (!peNombreCompleto(x.nombre)) f.push(x.nombrePropuesto && x.nombre === '' ? d.frase('faltaConfirmarNombre', { NOMBRE: x.nombrePropuesto }) : d.frase('faltaNombre'));
    if (!/^\d{8,15}$/.test(x.telefono)) f.push(d.frase('faltaTelefono'));
    if (esEnvio(x.modo) && !(pinReemplazaDireccion() && x.ubicacion !== null) && !(x.dirCat === true && x.direccion.length >= 5) && !direccionExacta(x.direccion)) f.push(d.frase('faltaDireccion'));
    return f;
  }
  const entregaCompleta = (e) => !!e && faltaEntrega(e).length === 0;
  // Un ENVÍO (a domicilio o nacional: la misma regla) sin la ubicación del pin de WhatsApp no emite el QR: se pide la ubicación con el botón «Enviar ubicación». El recojo no la pide.
  function faltaUbicacion(e) {
    const x = d.entregaDeFicha(e);
    return esEnvio(x.modo) && x.ubicacion === null;
  }
  function entregaTexto(e) {
    const x = d.entregaDeFicha(e);
    const partes = [x.ciudad, x.modo].filter((p) => p !== '');
    return partes.length ? partes.join(' · ') : d.frase('entregaACoordinar');
  }
  return { pinReemplazaDireccion, esEnvio, esRecojo, mezclarEntrega, direccionExacta, faltaEntrega, entregaCompleta, faltaUbicacion, entregaTexto };
}
