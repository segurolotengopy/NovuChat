// =============================================================================
// MÓDULO VENTA DIGITAL · ENTREGA DEL TURNO (prefijo `et`) · ajuste n.º 5 y 10 de Silvana, tramo 3b de la migración de un comercio de venta digital con código propio (18/12/2026)
// =============================================================================
// Qué es: el PEGAMENTO opt-in entre la toma de datos de la entrega (`entrega-por-pasos.js`, `entregaDeTurno`) y las reglas puras de `entrega-deducida.js`, `envio-por-destino.js` y `core/texto/nombre-completo.js`.
// Un flujo que NO la incluye queda igual (byte a byte). Funciones PURAS, autosuficientes: sin `require`, red, reloj ni globales de Node, sin importaciones y sin retorno de nivel superior; incluibles en un nodo Code de n8n.
// Sin ningún texto, lugar ni nombre de un cliente: los lugares, los pasos y las frases son DATO del comercio. Mensajes por conversación: 0 agregados, 0 quitados (no envía nada: decide qué se anota).
//   1. `etEntregaDeTurno(r, antes, texto, modos, estado, d)`: toma lo que ya decidió `entregaDeTurno` (`r`) y le suma, SIN pisar lo que el código ya leyó:
//        - el MODO deducido de lo que el cliente dijo («lo recojo en tienda», «soy de <lugar>», «envío a <lugar>»; `edModoDeTexto`), solo con un pedido en curso. Sin modo elegido vale el retiro o el envío; con el modo ya elegido solo vale un cambio EXPLÍCITO a retiro (`alRetiro`).
//        - el NOMBRE completo cuando el código lo PIDIÓ (`ncNombreCompleto`: dos palabras o más, con cualquier mezcla de mayúsculas). Un nombre nunca vuelve «reconocido» el turno.
//      Una consulta (`r.consulta`) y el mensaje pegado del sitio no deducen nada.
//   2. `etBaseDeEntrega(comp, entregaAntes, pasos, extra)`: la entrega sobre la que se mezcla: con `comp.alRetiro` borra lo que solo pide el envío (`edLimpiarAlRetiro`); si no, la misma.
//   3. `etTextoDeConsulta(clave, n, usted, d)`: para la consulta de ENVÍOS, el texto del destino que el cliente nombra (`evDestino` + `evTextoDeEnvio`); '' si no hay destino claro (entonces vale el texto general del comercio).
// Va DESPUÉS de `entrega-deducida.js`, `envio-por-destino.js` y `nombre-completo.js` (los lee como globales al CORRER).
//
// `d` de `etEntregaDeTurno`: { destino?(texto) → { departamento, ciudad, aclaracion } | null, norm(t), lugares [textos normalizados], modoDeBoton(id, modos), esRetiro(modo), rechaza(t) (¿el texto es una cortesía, una intención o una pieza del catálogo?), esDelSitio(texto) }.
// `d` de `etTextoDeConsulta`: { lugaresPorMercado { <mercado>: [lugares] }, claves { <mercado>: '<Parte de la clave>' }, frase(clave) }.
// =============================================================================
function etEntregaDeTurno(r, antes, texto, modos, estado, d) {
  if (r === null || typeof r !== 'object') throw new Error('etEntregaDeTurno: falta el resultado de `entregaDeTurno`');
  if (d === null || typeof d !== 'object' || typeof d.norm !== 'function' || !Array.isArray(d.lugares) || typeof d.modoDeBoton !== 'function' || typeof d.esRetiro !== 'function' || typeof d.rechaza !== 'function' || typeof d.esDelSitio !== 'function') throw new Error('etEntregaDeTurno: faltan d.norm, d.lugares, d.modoDeBoton, d.esRetiro, d.rechaza o d.esDelSitio');
  const st = estado !== null && typeof estado === 'object' ? estado : {};
  const a = antes !== null && typeof antes === 'object' ? antes : {};
  const out = Object.assign({}, r, { entrega: Object.assign({}, r.entrega) });
  if (r.consulta === true || d.esDelSitio(texto) === true) return out;
  const n = d.norm(texto);
  const modoAntes = typeof a.modo === 'string' ? a.modo : '';
  // Sin un pedido en curso (`modoPedido`: hay piezas y falta el modo) y sin modo ya elegido no hay nada que deducir: «Ana, lo recojo en tienda» con el pedido vacío no elige el modo.
  if (out.entrega.modo === undefined && (st.modoPedido === true || modoAntes !== '')) {
    const dm = edModoDeTexto(texto, n, { lugares: d.lugares, pidioModo: st.modoPedido === true });
    // Con el envío ya elegido, un mensaje que nombra un lugar («La Paz, retirar en terminal») responde al paso del envío: la aclaración no cambia el modo; solo un «lo recojo en tienda» sin lugar lo cambia.
    const cambiaAlRetiro = dm.modo === 'retiro' && (modoAntes === '' || edLugarEnTexto(n, d.lugares).lugar === '');
    if (cambiaAlRetiro || (dm.modo === 'envio' && modoAntes === '')) {
      const m = d.modoDeBoton('entrega:' + dm.modo, modos);
      if (m !== '' && m !== modoAntes) { out.entrega.modo = m; out.reconocido = true; }
    }
  }
  const modoFinal = out.entrega.modo !== undefined ? out.entrega.modo : modoAntes;
  if (modoAntes !== '' && modoFinal !== modoAntes && d.esRetiro(modoFinal)) out.alRetiro = true;
  // Opt-in (`d.destino`): el departamento con su aclaración adelantados, con el envío elegido y sin haberlos capturado.
  if (typeof d.destino === 'function' && out.entrega.departamento === undefined && !a.departamento && !a.ciudad && modoFinal !== '' && !d.esRetiro(modoFinal) && (st.esperaDepartamento === true || st.modoPedido === true)) {
    const x = d.destino(texto);
    if (x !== null) { Object.assign(out.entrega, x); out.reconocido = true; }
  }
  const palabras = typeof a.nombre === 'string' ? a.nombre.split(' ').filter((w) => w !== '').length : 0;
  if (st.esperaNombre === true && modoFinal !== '' && out.entrega.nombre === undefined && palabras < 2) {
    const nombre = ncNombreCompleto(texto, true, { norm: d.norm, rechaza: (t) => d.rechaza(t) === true });
    if (nombre !== '' && nombre !== a.nombre) out.entrega.nombre = nombre;
  }
  return out;
}
function etBaseDeEntrega(comp, entregaAntes, pasos, extra) {
  return comp !== null && typeof comp === 'object' && comp.alRetiro === true ? edLimpiarAlRetiro(entregaAntes, pasos, extra) : entregaAntes;
}
function etTextoDeConsulta(clave, n, usted, d) {
  if (clave !== 'envios') return '';
  if (d === null || typeof d !== 'object' || typeof d.frase !== 'function') throw new Error('etTextoDeConsulta: falta d.frase');
  return evTextoDeEnvio(evDestino(n, d.lugaresPorMercado), d.claves, usted === true, d.frase);
}
// LO QUE EL CLIENTE YA DIJO antes de tener pedido (prueba real del 24/12/2026: «lo recojo en la tienda», «mi nombre es…, CI …» se volvían a preguntar después de «Sí, hacer pedido»). Solo lo EXPLÍCITO y fuera de una pregunta:
// el modo por su frase inequívoca (una cláusula entera; con las dos elecciones, ninguna), el nombre con su fórmula («mi nombre es», «me llamo», «a nombre de», «nombre:»), el documento y el celular CON su rótulo. Lo dudoso no entra.
// `d`: { modo(clausula) -> 'retiro' | 'envio' | '', nombre(valor) -> '' o el nombre válido, documento(texto) -> '' o el rotulado, celular(texto) -> '' o el rotulado }. Devuelve la entrega parcial (lo demás, vacío o ausente).
const ET_RE_NOMBRE_DICHO = /(?<![\p{L}])(?:mi nombre(?: completo)? es|me llamo|a nombre de|nombre(?: completo)?\s*:)\s*([\p{L}'’]+(?:[ \t]+[\p{L}'’]+){0,4})/iu;
function etDatosDichos(texto, d) {
  const afirmado = String(texto === undefined || texto === null ? '' : texto).split(/(?<=[.!?])\s+|\n+/).filter((o) => !/[?¿]/.test(o)).join('\n');
  const tramos = afirmado.split(/[.,;!\n]+/).map((x) => x.trim()).filter((x) => x !== ''), dichos = tramos.map((x) => d.modo(x)).filter((x) => x !== '');
  const vale = dichos.length === tramos.length || /(?<![\p{L}])(?:quiero|quisiera|queria|quería|deseo|compro|comprar|llevo|pedido|pedir)(?![\p{L}])/iu.test(afirmado);   // un tramo suelto («Ana Pérez, lo recojo en tienda») no elige el modo sin compra
  const modos = new Set(vale ? dichos : []);
  const m = ET_RE_NOMBRE_DICHO.exec(afirmado);
  const nombre = m ? m[1].replace(/(?:^|\s+)(?:y|e|mi|con|ci|dni|cel|celular|carnet|para|por|el|la)(?![\p{L}]).*$/iu, '').trim() : '';
  return { modo: modos.size === 1 ? Array.from(modos)[0] : '', nombre: nombre === '' ? '' : d.nombre(nombre), documento: d.documento(afirmado), celular: d.celular(afirmado) };
}
