// =============================================================================
// MÓDULO PEDIDOS · TIENDAS (prefijo `td`): las tiendas de un comercio por ciudad, su dirección, el enlace de mapa y la ciudad de un pedido del catálogo web.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `cobro.js` (`cbLinea`, `cbEsObjeto`).
// Funciones PURAS, sin red, sin globales de Node y SIN nombres, ciudades, coordenadas ni textos de ningún comercio: todo eso llega por el DATO `tiendas` del comercio (`d.config()`):
//   { ciudades: [{ nombre, clave, lat, lng }, …], radioKm, otrasCiudades: [nombre, …] }
//   - `ciudades`: las ciudades con tienda, en el orden en que se ofrecen; `clave` es el sufijo de los datos del comercio (`tienda<clave>` la dirección y `tienda<clave>Coordenadas` el «lat,lng»); `lat` y `lng` centran la ciudad.
//   - `radioKm`: a cuántos km de ese centro una ubicación (el pin) cuenta como de esa ciudad.
//   - `otrasCiudades`: ciudades sin tienda que el cliente puede nombrar en su dirección (el envío a ellas es otro modo).
// Las frases (`tiendaConMapa`, `tiendaConDireccionYMapa`) las pone quien llama (`d.frase`). Sin el dato, o con un dato mal formado, falla en voz alta: nunca sale una tienda inventada.
// Opciones: ninguna. Cero mensajes por conversación (solo decide texto que otro nodo ya envía).
const TD_COORDENADAS = /^(-?\d{1,3}\.\d{1,8}),(-?\d{1,3}\.\d{1,8})$/;
// ¿El cliente pregunta dónde queda la tienda, cómo llegar o pide la ubicación? `n` ya viene normalizado. Se reconoce la regla de siempre, o una pregunta por «dirección» que NO sea la dirección del propio cliente (la suya, la de entrega o la de envío, que se anotan o se cambian en el pedido).
const TD_PIDE_DIRECCION = /\bdireccion(es)?\b/;
const TD_DIRECCION_PROPIA = /\b(mi|mis|nuestra) direccion\b|\bdireccion(es)? (es|sera|seria|de (entrega|envio|casa|domicilio|facturacion)|para (el |la )?(envio|entrega))\b|\b(entrega|envio|domicilio|casa) (es|queda) |\b(cambiar|cambio|cambie|corregir|corrijo|modificar|modifico|actualizar|actualizo|anotar|anoto|agregar|agrego|poner|pongo|registrar|registro|enviar a|enviarlo a|enviarla a|envio a|mande a|mandar a) (la |esa |otra |nueva )?direccion\b|\botra direccion\b|\bnueva direccion\b/;
// Una «dirección» seguida, en las tres palabras siguientes, de un número o de una palabra de domicilio (calle, avenida, zona…) es la del cliente, salvo que el texto nombre la tienda o el local.
const TD_DIRECCION_CON_DATOS = /\bdireccion\b( [^ ]+){0,3}? (\d|(calle|av|avda|avenida|zona|barrio|urb|urbanizacion|edificio|edif|condominio|pasaje|psje|nro|numero)\b)/;
const TD_DE_LA_TIENDA = /\b(tienda|tiendas|local|locales|sucursal|sucursales|negocio|ustedes)\b/;
function tdPreguntaUbicacion(n) {
  const t = String(n || '');
  const propia = TD_DIRECCION_PROPIA.test(t) || (TD_DIRECCION_CON_DATOS.test(t) && !TD_DE_LA_TIENDA.test(t));
  return /\b(donde (queda|quedan|esta|estan|se encuentra|se encuentran|las tienen|los tienen)|ubicacion|ubicados|direccion de la tienda|como (llego|llegar)|mapa)\b/.test(t) || (TD_PIDE_DIRECCION.test(t) && !propia);
}
// d = { norm, frase, ubicacion, config }: `norm` normaliza un texto (minúsculas, sin tildes ni signos), `frase(clave, valores)` completa una frase del comercio, `ubicacion(v)` valida un pin ({lat, lng} o null) y `config()` es el dato `tiendas`.
function tdCrearTiendas(d) {
  const norm = d.norm;
  const config = () => {
    const c = d.config();
    const bien = c !== null && typeof c === 'object' && Array.isArray(c.ciudades) && c.ciudades.length > 0
      && c.ciudades.every((x) => x !== null && typeof x === 'object' && typeof x.nombre === 'string' && x.nombre.trim() !== '' && /^[A-Za-z0-9]{1,40}$/.test(String(x.clave)) && Number.isFinite(x.lat) && Number.isFinite(x.lng))
      && Number.isFinite(c.radioKm) && c.radioKm > 0 && Array.isArray(c.otrasCiudades) && c.otrasCiudades.every((x) => typeof x === 'string' && x.trim() !== '');
    if (!bien) throw new Error('El dato «tiendas» del comercio falta o está mal formado (ciudades con nombre, clave, lat y lng; radioKm; otrasCiudades)');
    return c;
  };
  const escapar = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const nombra = (ciudad, texto) => new RegExp('\\b' + escapar(norm(ciudad.nombre)) + '\\b').test(texto);
  // Las ciudades con tienda que un texto nombra, en el orden del dato.
  const nombradas = (texto) => { const n = norm(texto); return config().ciudades.filter((c) => nombra(c, n)); };
  // ¿El texto nombra alguna de las tiendas?
  const nombraTienda = (texto) => nombradas(texto).length > 0;
  // La ciudad cuya tienda corresponde a un texto: si nombra más de una, gana la ÚLTIMA del dato (la misma preferencia que tenía el flujo que subió).
  const deTexto = (texto) => { const n = nombradas(texto); return n.length ? n[n.length - 1] : null; };
  const dato = (base, clave) => { const b = cbEsObjeto(base) ? base : {}; return b[clave]; };
  // La dirección de la tienda (dato del comercio) para el recojo; '' si la tienda no es una de las del dato.
  function direccionTienda(base, ciudad) {
    const c = deTexto(ciudad);
    const v = c ? dato(base, 'tienda' + c.clave) : '';
    const t = typeof v === 'string' ? cbLinea(v, 120) : '';
    return /^REEMPLAZAR_/.test(t) ? '' : t;
  }
  // EL ENLACE DE MAPA DE CADA TIENDA. El dato del comercio son las COORDENADAS («lat,lng»): el repositorio no guarda enlaces y el CÓDIGO arma el enlace limpio de Google Maps.
  // Cualquier otra forma (o un marcador) es ''. JAMÁS se da el de una tienda por el de otra: cada ciudad lee SOLO su clave.
  function enlaceTienda(base, ciudad) {
    const c = deTexto(ciudad);
    const v = c ? dato(base, 'tienda' + c.clave + 'Coordenadas') : '';
    const m = typeof v === 'string' ? TD_COORDENADAS.exec(v) : null;
    return m && Math.abs(Number(m[1])) <= 90 && Math.abs(Number(m[2])) <= 180 ? 'https://www.google.com/maps/search/?api=1&query=' + m[1] + '%2C' + m[2] : '';
  }
  // La respuesta a «¿dónde queda?»: la ciudad sale de lo que el cliente DICE; si no la dice, de la entrega ya anotada; si sigue sin saberse (o nombra varias), van TODAS, cada una con su nombre.
  function textoUbicacion(base, textoCliente, ciudadEntrega) {
    const todas = config().ciudades;
    const dichas = nombradas(textoCliente);
    let ciudades = todas;
    if (dichas.length === 1) ciudades = dichas;
    else if (dichas.length === 0) { const e = deTexto(ciudadEntrega); if (e) ciudades = [e]; }
    const filas = ciudades.map((c) => ({ c: c.nombre, dir: direccionTienda(base, c.nombre), url: enlaceTienda(base, c.nombre) })).filter((x) => x.url !== '');
    if (!filas.length) return '';
    return filas.map((x) => (x.dir ? d.frase('tiendaConDireccionYMapa', { CIUDAD: x.c, DIRECCION: x.dir, ENLACE: x.url }) : d.frase('tiendaConMapa', { CIUDAD: x.c, ENLACE: x.url }))).join('\n');
  }
  // La ciudad de un pedido del catálogo web: la ubicación (el pin) manda sobre el TEXTO («Calle Sucre 45» con el pin en otra ciudad es la ciudad del pin): la ciudad con tienda cuyo centro queda a `radioKm` o menos.
  // Sin pin (o con el pin lejos de todas): la ciudad por su nombre en la dirección o la referencia, salvo que sea el nombre de una calle («calle Oruro», «av. Sucre»). Si nada lo dice: vacío.
  function ciudadDelCarrito(car) {
    const cfg = config();
    const u = d.ubicacion(car.ubicacion);
    if (u) {
      const km = (lat, lng) => { const r = Math.PI / 180; const x = (u.lng - lng) * r * Math.cos(((u.lat + lat) / 2) * r); const y = (u.lat - lat) * r; return Math.sqrt(x * x + y * y) * 6371; };
      for (const c of cfg.ciudades) if (km(c.lat, c.lng) <= cfg.radioKm) return c.nombre;
    }
    const nombres = cfg.ciudades.map((c) => norm(c.nombre)).concat(cfg.otrasCiudades.map((c) => norm(c)));
    const calle = new RegExp('\\b(calle|c|av|avenida|pasaje|plaza|paseo|esq|esquina)\\.?\\s+(' + nombres.map(escapar).join('|') + ')\\b', 'g');
    const t = norm(String(car.direccion || '') + ' ' + String(car.referencia || '')).replace(calle, ' ');
    const propias = cfg.ciudades.filter((c) => nombra(c, t));
    if (propias.length === 1) return propias[0].nombre;
    const otra = cfg.otrasCiudades.length ? new RegExp('\\b(' + cfg.otrasCiudades.map((c) => escapar(norm(c))).join('|') + ')\\b').exec(t) : null;
    if (otra) return cfg.otrasCiudades.find((c) => norm(c) === otra[1]);
    return '';
  }
  // La PRIMERA ciudad del dato que un texto nombra (la del modo de entrega «Envío en <ciudad>»); '' si no nombra ninguna.
  const primeraCiudad = (texto) => { const n = nombradas(texto); return n.length ? n[0].nombre : ''; };
  return { nombraTienda, primeraCiudad, direccionTienda, enlaceTienda, textoUbicacion, ciudadDelCarrito };
}
