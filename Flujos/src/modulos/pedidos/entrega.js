// =============================================================================
// MÓDULO PEDIDOS · ENTREGA (prefijo `pe`): los datos de entrega de un pedido de venta digital (modo, ciudad, dirección, nombre, teléfono y ubicación) y lo que falta para cerrarlo.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `cobro.js` (`cbLinea`, `cbEsObjeto`)
// y de `tiendas.js` (la entrega pregunta por la tienda del recojo). Funciones PURAS, sin red y SIN textos de ningún comercio: las frases de lo que falta (`faltaModo`, `faltaTienda`, `faltaCiudad`, `faltaNombre`, `faltaTelefono`,
// `faltaDireccion`, `entregaACoordinar`) las pone quien llama con `d.frase`. Opciones: ninguna (la regla de la entrega es la misma para todo comercio que la use). Cero mensajes por conversación.
// La entrega que guarda la ficha: { modo, ciudad, direccion, nombre, telefono, ubicacion: {lat,lng}|null[, dirCat: true] }. El modo sale de la lista del comercio (dato `modosDeEntrega`, separados por coma).
function peEntregaBase() {
  return { modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null };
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
  function mezclarEntrega(antes, nueva, modos, from) {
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
    if (nombre !== '') salida.nombre = nombre;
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
    if (x.nombre.split(/\s+/).filter((p) => p !== '').length < 2) f.push(d.frase('faltaNombre'));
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
