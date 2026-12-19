// =============================================================================
// PIEZAS DE VENTA DIGITAL (módulo `venta-digital`, prefijo `vd`): el cableado de las piezas comunes del pedido y del cobro con los datos del comercio
// =============================================================================
// Etapa 7a de la migración de un tenant de venta digital (03/12/2026). Sale de la librería propia de ese tenant. Se pega DESPUÉS de `texto-de-venta.js` y de `ficha.js`/`motor.js`, y de las piezas comunes de Pedidos (`tiendas`, `entrega`, `envio`,
// `pedido-del-carrito`, `factura`, `pedido-de-venta`, `aviso-del-pedido`), de Cobros (`panel-de-cobro-y-comprobante`) y de `core/sin-agente/ficha-venta.js`. Los nodos llaman directo a la pieza común (`pe*`, `pnl*`, `ped*`, `pv*`, `ip*`, `pf*`, `td*`, `crm*`,
// `ct*`, `cm*`) o a un método de las fábricas `VD_*`. Lo propio del comercio es el DATO que se les entrega (`tiendas`, `frases`, `codigosDelPedido`, `opcionesComunes`, …).
// Sin texto ni nombre de cliente. JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.

// Las opciones que este comercio enciende en una pieza común (dato `opcionesComunes.<pieza>`); la pieza valida que cada una sea verdadera o falsa y falla en voz alta si falta.
function vdOpcionesDeLaPieza(pieza) { return vdDato('opcionesComunes')[pieza]; }
const VD_TIENDAS = tdCrearTiendas({ norm: fvNorm, frase: vdFrase, ubicacion: /* _pqrUbicacion: interna; pasa a pública en la próxima regeneración */ _pqrUbicacion, config: () => vdDato('tiendas') });
const VD_ENTREGA = peCrearEntrega({ opciones: () => vdOpcionesDeLaPieza('entrega'), norm: fvNorm, frase: vdFrase, entregaDeFicha: vdEntregaDeFicha, paraMemoria: vdParaMemoria, nombraTienda: VD_TIENDAS.nombraTienda });
const VD_ENVIO = pvCrearEnvio({ frase: vdFrase, intro: vdIntro, esEnvio: VD_ENTREGA.esEnvio, esRecojo: VD_ENTREGA.esRecojo, entregaDeFicha: vdEntregaDeFicha });
const VD_PEDIDO = pedCrear({ norm: fvNorm, frase: vdFrase, entregaDeFicha: vdEntregaDeFicha, ubicacion: /* _pqrUbicacion: interna; pasa a pública en la próxima regeneración */ _pqrUbicacion, derivar: vdDerivar, prefijoInterno: () => vdDato('codigosDelPedido').referencia, opciones: () => vdOpcionesDeLaPieza('pedidoDelCarrito'), entrega: VD_ENTREGA, envio: VD_ENVIO, tiendas: VD_TIENDAS });
// ¿Este comercio enciende `opcionesComunes.entrega.pinReemplazaDireccion`? Opcional: sin la pieza o sin la clave, falso (la conducta de siempre).
const vdPinReemplazaDireccion = () => VD_ENTREGA.pinReemplazaDireccion();
const VD_FACTURA = pfCrearFactura({ norm: fvNorm, prefijo: () => vdDato('codigosDelPedido').prefijo, piezas: () => vdDato('piezasDelPedidoNuevo') });
// La clave de la tienda (dato `tiendas.ciudades[].clave`) de la ciudad de entrega del pedido (en el recojo, la tienda); '' si no es una de las tiendas. Si el texto nombra varias, gana la última del dato, como `tdCrearTiendas`.
function vdClaveDeTiendaDelPedido(c) {
  const e = c && c.ficha && c.ficha.entrega;
  const n = fvNorm(e && typeof e.ciudad === 'string' ? e.ciudad : '');
  if (n === '') return '';
  const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tiendas = vdDato('tiendas');
  const halladas = tiendas.ciudades.filter((x) => new RegExp('\\b' + esc(fvNorm(x.nombre)) + '\\b').test(n));
  return halladas.length ? halladas[halladas.length - 1].clave : '';
}
const vdFueraDeHorario = (ahoraMs, base, c) => pvFueraDeHorario(ahoraMs, base, vdClaveDeTiendaDelPedido(c));
const VD_COMPROBANTE = pnlCrearComprobante({ frase: vdFrase, textoFijo: vdTextoFijo, textoDerivacion: vdTextoDerivacion, prefijo: () => vdDato('codigosDelPedido').prefijo, avisoConsulta: vdAvisoConsulta, conNombres: pedConNombres, ventanaConsultaMs: VD_VENTANA_CONSULTA_MS, fueraDeHorario: vdFueraDeHorario, opciones: () => vdOpcionesDeLaPieza('comprobanteDiferencias') });
const vdSinPrecio = (panel) => pedSinPrecio(panel, fvNorm);
const vdConPrecio = (panel) => pedConPrecio(panel, fvNorm);
const vdCorporativo = (n) => ipCorporativo(n, vdDato('unidadesCorporativas'));
const vdNombraSinPrecio = (n, sinPrecio, conPrecio) => ipNombraSinPrecio(n, sinPrecio, conPrecio, { singular: vdCampo('palabraSinPrecio', 'singular'), plural: vdCampo('palabraSinPrecio', 'plural') });
