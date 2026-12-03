// =============================================================================
// WL-VENTA (prefijos `wl`): la decisión de la venta de Walisuma, PURA y compartida (PR-3)
// =============================================================================
// Se pega DESPUÉS de `wl.js` (datos, textos y ficha) en todos los nodos `todo`. «Armar avisos» y «Armar mensajes» llaman a `wlResolver` con las MISMAS entradas, así que deciden lo mismo: el aviso al comercio se arma
// antes de saber si salió, y el texto al cliente después. Los nodos que lo llaman llevan además los paquetes `mensajes` y `filtro` (los `cm*`).
//
// EL MODELO CONVERSA Y PROPONE; EL CÓDIGO CALCULA Y DECIDE:
//   - las líneas del pedido salen de `vcLineas` (ids contra el catálogo vendible; cualquier precio, total o descuento del modelo se ignora; 30 líneas y 50 unidades por producto);
//   - el total es `vcTotalCentavos` de esas líneas (nunca suma envío) y el monto del QR sale de ahí, jamás del modelo ni del cliente;
//   - el cobro es REAL (el QR del comercio; el dinero va a su cuenta): jamás se dice «pago acreditado», «verificado» ni «recibimos tu pago»;
//   - lo redactado por el modelo pasa por `cmRevisarRedaccion` y por la revisión de voz, montos y emojis; si falla, sale un texto fijo;
//   - solo se ofrece lo que se cumple: ante un error, una consulta sin respuesta, una pieza sin precio o un pedido por volumen, lo único que se ofrece es pasar con nuestra encargada (aviso al comercio MÁS el botón).
// NIT/CI: SOLO viaja en el aviso de factura a nuestra encargada (`wlResolverFactura`); ninguna función lo guarda en la ficha, la memoria, la planilla ni se lo pasa al modelo.

// -----------------------------------------------------------------------------
// EL PEDIDO Y EL COBRO: piezas comunes (Etapa 5, 02/12/2026). Antes vivían aquí; ahora son de los módulos Pedidos (entrega, envío, tiendas, intenciones, factura, pedido de venta, aviso), Cobros (panel y comprobante) y miniCRM
// (prospecto de la venta). Lo propio de este comercio es el DATO que les entrega (`tiendas`, `frases`, `codigosDelPedido`, `opcionesComunes`, …) y los nombres `wl*` con que los nodos las llaman.
// -----------------------------------------------------------------------------
// Las opciones que este comercio enciende en una pieza común (dato `opcionesComunes.<pieza>`); la pieza valida que cada una sea verdadera o falsa y falla en voz alta si falta.
function wlOpcionesDe(pieza) { return wlDato('opcionesComunes')[pieza]; }
const WL_TIENDAS = tdCrearTiendas({ norm: wlNorm, frase: wlFrase, ubicacion: /* _pqrUbicacion: interna; pasa a pública en la próxima regeneración */ _pqrUbicacion, config: () => wlDato('tiendas') });
const WL_ENTREGA = peCrearEntrega({ norm: wlNorm, frase: wlFrase, entregaDeFicha: wlEntregaDeFicha, paraMemoria: wlParaMemoria, nombraTienda: WL_TIENDAS.nombraTienda });
const WL_ENVIO = pvCrearEnvio({ frase: wlFrase, intro: wlIntro, esEnvio: WL_ENTREGA.esEnvio, esRecojo: WL_ENTREGA.esRecojo, entregaDeFicha: wlEntregaDeFicha });
const WL_PEDIDO = pedCrear({ norm: wlNorm, frase: wlFrase, entregaDeFicha: wlEntregaDeFicha, ubicacion: /* _pqrUbicacion: interna; pasa a pública en la próxima regeneración */ _pqrUbicacion, derivar: wlDerivar, prefijoInterno: () => wlDato('codigosDelPedido').referencia, opciones: () => wlOpcionesDe('pedidoDelCarrito'), entrega: WL_ENTREGA, envio: WL_ENVIO, tiendas: WL_TIENDAS });
const WL_FACTURA = pfCrearFactura({ norm: wlNorm, prefijo: () => wlDato('codigosDelPedido').prefijo, piezas: () => wlDato('piezasDelPedidoNuevo') });
const WL_COMPROBANTE = pnlCrearComprobante({ frase: wlFrase, textoFijo: wlTextoFijo, textoDerivacion: wlTextoDerivacion, prefijo: () => wlDato('codigosDelPedido').prefijo, avisoConsulta: wlAvisoConsulta, conNombres: pedConNombres, ventanaConsultaMs: WL_VENTANA_CONSULTA_MS, fueraDeHorario: pvFueraDeHorario, opciones: () => wlOpcionesDe('comprobanteDiferencias') });
const wlEntregaBase = peEntregaBase;
const wlModos = peModos;
const wlPanelDe = pnlPanelDe;
const wlCobro = pnlCobro;
const wlCobroCerrado = pnlCobroCerrado;
const wlVendibles = pedVendibles;
const wlSinPrecio = (panel) => pedSinPrecio(panel, wlNorm);
const wlConPrecio = (panel) => pedConPrecio(panel, wlNorm);
const wlAnuncioMeta = pedAnuncioDeMeta;
const wlLineasParaHuella = pedLineasParaHuella;
const wlConNombres = pedConNombres;
const wlEsEnvio = WL_ENTREGA.esEnvio;
const wlMezclarEntrega = WL_ENTREGA.mezclarEntrega;
const wlFaltaEntrega = WL_ENTREGA.faltaEntrega;
const wlEntregaCompleta = WL_ENTREGA.entregaCompleta;
const wlEntregaTexto = WL_ENTREGA.entregaTexto;
const wlUmbralBs = pvUmbralBs;
const wlHorarioTiendas = pvHorarioTiendas;
const wlPreguntaEnvio = pvPreguntaEnvio;
const wlEnvioDe = WL_ENVIO.envioDe;
const wlFraseEnvio = WL_ENVIO.fraseEnvio;
const wlTextoPoliticaEnvio = WL_ENVIO.textoPoliticaEnvio;
const wlDireccionTienda = WL_TIENDAS.direccionTienda;
const wlEnlaceTienda = WL_TIENDAS.enlaceTienda;
const wlTextoUbicacion = WL_TIENDAS.textoUbicacion;
const wlPreguntaUbicacion = tdPreguntaUbicacion;
const wlPreguntaPago = ipPreguntaPago;
const wlNoQuierePagarAun = ipNoQuierePagarAun;
const wlQuierePagar = ipQuierePagar;
const wlPideCambio = ipPideCambio;
const wlCorporativo = (n) => ipCorporativo(n, wlDato('unidadesCorporativas'));
const wlNombraSinPrecio = (n, sinPrecio, conPrecio) => ipNombraSinPrecio(n, sinPrecio, conPrecio, { singular: wlCampo('palabraSinPrecio', 'singular'), plural: wlCampo('palabraSinPrecio', 'plural') });
const wlSinFactura = pfSinFactura;
const wlPideFactura = pfPideFactura;
const wlTraePedidoNuevo = WL_FACTURA.traePedidoNuevo;
const wlDatosFactura = WL_FACTURA.datosFactura;
const wlFaltanDelCarrito = WL_PEDIDO.faltanDelCarrito;
const wlResolverFactura = pfResolverFactura;
const wlCerrar = WL_PEDIDO.cerrar;
const wlResolverCarrito = WL_PEDIDO.resolverCarrito;
const wlResolverConfirmar = WL_PEDIDO.resolverConfirmar;
const wlResolverUbicacion = WL_PEDIDO.resolverUbicacion;
const wlResolverComprobante = WL_COMPROBANTE.resolverComprobante;
const wlTextoComprobante = WL_COMPROBANTE.textoComprobante;
const WL_VENTANA_FACTURA_MS = PF_VENTANA_FACTURA_MS;
function wlProspectoCrm(d) { return crmProspectoDeVenta(d); }
// «¿Eres / es usted un bot?»: tú y usted, errores de tipeo frecuentes («erez», «eris»), sin tildes (el texto llega normalizado). Lo contesta el texto fijo que SÍ dice que es una IA.
function wlPideIdentidad(texto) {
  return ctPideIdentidad(texto, wlNorm);
}

// -----------------------------------------------------------------------------
// Revisión de lo que redacta el modelo
// -----------------------------------------------------------------------------
// Voz de la marca y presión de tiempo / existencias: nada de esto sale del modelo. Se prueba contra el texto NORMALIZADO (minúsculas, sin tildes).
// Las frases prohibidas de la voz (dato `frasesProhibidasVoz` de «Config base»: alternativas de una expresión regular, sin banderas).
let WL_PROHIBIDOS_VOZ_CACHE = null;
function wlProhibidosVoz() {
  const fuente = wlDato('frasesProhibidasVoz').join('|');
  if (!WL_PROHIBIDOS_VOZ_CACHE || WL_PROHIBIDOS_VOZ_CACHE.fuente !== fuente) WL_PROHIBIDOS_VOZ_CACHE = { fuente: fuente, re: new RegExp(fuente) };
  return WL_PROHIBIDOS_VOZ_CACHE.re;
}
// El filtro de la redacción del modelo (Etapa 4, 02/12/2026): las reglas de montos, exclamaciones, costo del envío, promesas en usted y emojis son del complemento común `filtro-redaccion-opciones.js` (`cmRedaccionConOpciones`),
// y aquí se encienden por dato (`opcionesComunes.filtroDeRedaccion` de «Config base»). Apagada, cada opción deja el filtro común tal cual.
// El texto del modelo, revisado: devuelve el texto listo o '' (entonces sale el fijo). Las promesas de aviso NUNCA se permiten aquí: el aviso a recepción lo anuncia el código, no el modelo.
function wlRedaccion(texto, textoCliente, vendibles) {
  const crudo = typeof texto === 'string' ? texto.trim() : '';
  if (crudo === '') return '';
  const f = wlOpciones('filtroDeRedaccion');
  const base = {
    maximo: 700, permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false,
    quienPromete: ['recepcion', 'el equipo', 'una persona', 'la tienda'], textoDelCliente: textoCliente, prohibidos: [wlProhibidosVoz()], maxOraciones: 4,
  };
  return cmRedaccionConOpciones(crudo, base, {
    norm: wlNorm,
    prohibidosNormalizados: [wlProhibidosVoz()],
    // «Billetera» es una pieza del catálogo, y para el filtro de datos de pago es una billetera digital: la palabra se enmascara SOLO para esta revisión (el texto que sale es el pulido). La billetera digital sí queda prohibida.
    prepararRevision: (t) => t.replace(/billeteras?(?! (?:digital|digitales|movil|moviles|electronica|electronicas|virtual|virtuales)\b)/gi, 'pieza'),
    montosPermitidos: f.montosDelCatalogo ? (Array.isArray(vendibles) ? vendibles : []).map((v) => v.precioCentavos) : null,
    maxExclamaciones: f.unaExclamacion ? 1 : null,
    sinCostoDeEnvio: f.sinCostoDeEnvio,
    promesasEnUsted: f.promesasEnUsted,
    maxEmojis: f.unEmoji ? 1 : null,
  });
}


// La plantilla del aviso («código para las dos») es del módulo común Pedidos: `apPlantillaAviso` (Flujos/src/modulos/pedidos/aviso-plantilla.js), la misma de Casa Bermejo.
// Los motivos de un aviso de consulta, como los lee el comercio.
function wlAvisoConsulta(c, clave) {
  return pedAvisoConsulta(c, clave, wlCampo('motivosAviso', clave), WL_VENTANA_CONSULTA_MS);
}


// El modelo a veces escribe entidades HTML («&iacute;») aunque el prompt lo prohíbe (20/11/2026): se decodifican las comunes antes de revisar el texto.
function wlDecodificarEntidades(t) {
  return cmDecodificarEntidades(t);
}


