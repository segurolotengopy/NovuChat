// =============================================================================
// MÓDULO COBROS · VENTA DIGITAL: EL COBRO DEL PANEL Y EL COMPROBANTE (prefijo `pnl`): lo que la consola entrega del cobro real del comercio y lo que el CÓDIGO decide y dice cuando llega un comprobante.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `cobro.js` (`cb*`), `diferencias.js` (`cd*`),
// `carrito.js` (`vc*`), `comprobante-diferencias.js` y `pedido-de-venta.js` (`ped*`). Funciones PURAS, sin red y SIN textos ni nombres de ningún comercio: las frases las pone quien llama (`d.frase`, `d.textoFijo`).
// EL COBRO ES REAL (el QR del comercio; el dinero va a su cuenta): el asistente NUNCA dice «pago acreditado», «pago verificado» ni «recibimos tu pago». El OCR de un comprobante NO es una acreditación bancaria:
// se dice que el comprobante llegó y que los datos coinciden; quien confirma que entró la plata es el banco, y el comercio. P1 (decisión de Andres, 02/12/2026): un comprobante que no coincide se trata IGUAL que antes
// (se pide otro y, al tercer intento, el servidor lo pasa a revisión y se pasa con la encargada); solo el texto es dato del comercio. Cero mensajes por conversación agregados o quitados.
function pnlPanelDe(resp) {
  const r = cbEsObjeto(resp) ? resp : {};
  let c = r.body;
  if (typeof c === 'string') { try { c = JSON.parse(c); } catch (e) { c = {}; } }
  const ok = Number(r.statusCode) === 200 && cbEsObjeto(c) && typeof c.tenantId === 'string';
  return { ok: ok, cuerpo: ok ? c : {} };
}
// LISTA BLANCA DE LA IMAGEN DEL QR REAL (revisión de seguridad, 22/12/2026): solo la Function `imagenDeCobro` de la consola (`ingesta.ts`, `urlDelQr`), sin puerto y con la ficha de 32 hexadecimales. Cualquier otra dirección deja el modo
// en 'ninguno': el QR no se envía ni se descarga. La misma expresión está en `core/venta/config-del-negocio.js` (una prueba exige que sean idénticas). `cbUrlSegura` (común) no cambia.
const PNL_QR_DEL_SERVIDOR = /^https:\/\/[a-z0-9-]+\.cloudfunctions\.net\/imagenDeCobro\?f=[0-9a-f]{32}$/;
// El cobro de este teléfono. Solo REAL: `cbCobroReal(cuerpo).activo` (el servidor mandó `cobroReal` y una imagen https) y la imagen de la lista blanca. El QR sale SIEMPRE por enlace (`image.link`) con la URL https que manda el servidor (`cobro.qr.url`): la URL va a Meta como enlace de la imagen, NUNCA dentro de un texto.
// QR VENCIDO (`cbQrVencido`): no sale nunca; `qrUrl` queda vacío y `qrVencido` en true. Sin un cobro abierto el modo es 'ninguno' (el camino de «sin QR»: pedido anotado, aviso y botón de recepción).
// Con un cobro abierto (pendiente, en revisión o recién vencido) el modo sigue 'real' para que su comprobante se coteje igual. `ahoraMs` es el del turno; sin él, el reloj del nodo.
function pnlCobro(panel, ahoraMs) {
  const c = panel && panel.ok ? panel.cuerpo : {};
  const cb = cbEsObjeto(c.cobro) ? c.cobro : {};
  const vencido = typeof cb.vencidoHaceMin === 'number' && Number.isFinite(cb.vencidoHaceMin) && cb.vencidoHaceMin >= 0 ? Math.floor(cb.vencidoHaceMin) : null;
  const estado = { pendiente: cb.pendiente === true, monto: cbTotalValido(cb.monto), pedidoRef: typeof cb.pedido === 'string' ? cbLinea(cb.pedido, 120) : '', enRevision: cb.regla === 2 && cb.enRevision === true, vencidoHaceMin: vencido };
  const real = cbCobroReal(c);
  if (real.activo === true && PNL_QR_DEL_SERVIDOR.test(real.qrUrl)) {
    if (!cbQrVencido({ modo: 'real', venceEl: real.venceEl }, Number.isFinite(ahoraMs) ? ahoraMs : Date.now())) return Object.assign({ modo: 'real', qrUrl: real.qrUrl }, estado);
    const abierto = estado.pendiente || estado.enRevision || estado.vencidoHaceMin !== null;
    return Object.assign({ modo: abierto ? 'real' : 'ninguno', qrUrl: '', qrVencido: true }, estado);
  }
  return Object.assign({ modo: 'ninguno', qrUrl: '' }, estado);
}
// ¿El servidor cerró el cobro abierto? 200 y sin la marca de servicio cortado.
function pnlCobroCerrado(resp) {
  const c = cbCuerpoDe(resp);
  if (c.codigo !== 200) return false;
  return !(cbEsObjeto(c.cuerpo.servicio) && c.cuerpo.servicio.estado === 'cortado');
}
// El código del pedido que devuelve el servidor (contrato de PR-S): solo con la forma exacta `<PREFIJO>-AAMMDD-NNN`; si no viene o tiene otra forma, '' (nunca se inventa).
function pnlPrefijoValido(prefijo) {
  // El prefijo es dato del comercio y entra a una expresión regular: solo letras y dígitos (1 a 10); si no, falla en voz alta.
  const p = typeof prefijo === 'string' ? prefijo : '';
  if (!/^[A-Za-z0-9]{1,10}$/.test(p)) throw new Error('El dato «codigosDelPedido.prefijo» falta o no es válido en los datos del comercio');
  return p;
}
function pnlCodigoPedido(v, prefijo) {
  return typeof v === 'string' && new RegExp('^' + pnlPrefijoValido(prefijo) + '-\\d{6}-\\d{3}$').test(v) ? v : '';
}
// d = { frase, textoFijo, textoDerivacion, prefijo, avisoConsulta, conNombres, ventanaConsultaMs, fueraDeHorario, opciones }: `frase(clave, valores)` y `textoFijo(clave)` leen las frases y los textos del comercio,
// `textoDerivacion(motivo, salio)` es el texto de pasar con la encargada, `prefijo()` el prefijo del código de pedido (dato), `avisoConsulta(c, clave)` el aviso de una consulta, `conNombres(lineas, vendibles)` las líneas con su nombre,
// `fueraDeHorario(ahoraMs, base, c)` (c, el contexto del turno, para el cierre por tienda) si el comercio está cerrado, `ventanaConsultaMs` la guarda de las consultas y `opciones()` las opciones del comercio ({ usted }: las diferencias del cotejo vienen en «tú»).
function pnlCrearComprobante(d) {
  // Las opciones del comercio (dato `opcionesComunes.comprobanteDiferencias`): `usted` (booleano, obligatorio: sin él, error; una opción ausente NUNCA vuelve en silencio a la conducta común).
  const opciones = () => {
    const o = d.opciones();
    if (o === null || typeof o !== 'object' || typeof o.usted !== 'boolean') throw new Error('Falta la opción «comprobanteDiferencias.usted» (verdadera o falsa) en los datos del comercio');
    return o;
  };
  // El texto de un comprobante según el resultado del cotejo (`cbResultadoVenta`). «Llegó y los datos coinciden» NO es una acreditación bancaria.
  // `cuadra`: la frase fija «Pedido confirmado» (con el código del servidor si vino), el aviso a la encargada, «fuera de horario» si corresponde y, en el MISMO mensaje, el pedido de los datos de factura.
  // El que llama pasa el permiso de «Pedido confirmado» a su filtro de seguridad SOLO para este texto. `op` = { codigo, fueraDeHorario }.
  function textoComprobante(resultado, diferencia, totalTexto, salio, op) {
    const o = op && typeof op === 'object' ? op : {};
    if (resultado === 'cuadra') {
      const codigo = typeof o.codigo === 'string' && new RegExp('^' + pnlPrefijoValido(d.prefijo()) + '-\\d{6}-\\d{3}$').test(o.codigo) ? ' ' + o.codigo : '';
      const base = d.frase('pedidoConfirmado', { CODIGO: codigo }) + ' ' + (totalTexto ? d.frase('comprobanteCoincideConTotal', { TOTAL: totalTexto }) : d.frase('comprobanteCoincide'));
      const conAviso = salio === true ? d.frase('derivacionSalio', { INTRO: base, QUE: d.frase('queSuPedido') }) : d.frase('derivacionNoSalio', { INTRO: base });
      return conAviso + (o.fueraDeHorario === true ? ' ' + d.textoFijo('fueraDeHorario') : '') + '\n\n' + d.textoFijo('pideFactura');
    }
    if (resultado === 'reintentar') {
      const tramo = Array.isArray(diferencia) && diferencia.length > 1 ? cdFraseDeDiferencias(diferencia, false) : (diferencia ? d.frase('unaDiferenciaCon', { DIFERENCIA: String(diferencia) }) : d.frase('unaDiferencia'));
      return d.frase('comprobanteReintentar', { DIFERENCIAS: tramo });
    }
    if (resultado === 'ilegible') return d.textoFijo('comprobanteIlegible');
    if (resultado === 'ya_cotejado') return d.textoDerivacion('comprobante_ya_visto', 'repetido');
    return d.textoDerivacion('comprobante_sin_cotejo', salio);
  }
  // La decisión del turno de un comprobante. `c` viene del contexto del turno; lee «Cotejar en el servidor» y «Interpretar lectura».
  function resolverComprobante(c) {
    const f = c.ficha;
    const resp = cnNodo('Cotejar en el servidor') ? cnPrimero('Cotejar en el servidor') : null;
    const r = resp ? cbResultadoVenta(resp) : { resultado: 'sin_cotejo', diferencias: [], causa: '' };
    const cuerpo = resp ? cbCuerpoDe(resp).cuerpo : {};
    const codigo = pnlCodigoPedido(cuerpo.codigoPedido, d.prefijo());
    const lineas = d.conNombres(f.qrCarrito, c.vendibles);
    const total = lineas.length ? vcTotalCentavos(lineas) : (c.cobro.monto !== null ? Math.round(c.cobro.monto * 100) : null);
    const totalTexto = total !== null && total > 0 ? vcMonto(total) : '';
    // Lo leído en el comprobante (contrato de PR-K: `bancoOrigen`, `transaccion`); sin el campo, el aviso dice que no se leyó.
    const lec = cnPrimero('Interpretar lectura') || {};
    const leido = { bancoOrigen: typeof lec.bancoOrigen === 'string' ? lec.bancoOrigen : '', transaccion: typeof lec.transaccion === 'string' ? lec.transaccion : '' };
    const ref = /^[A-Za-z0-9_-]{1,60}$/.test(c.cobro.pedidoRef) ? c.cobro.pedidoRef : '';
    // La guarda de 30 minutos de las consultas también vale para el aviso de un comprobante sin cotejar o en revisión: 10 imágenes seguidas dan UN aviso.
    // Marca PROPIA (`avisoComprobanteMs`): una consulta reciente o el uso extendido no silencian el aviso de un comprobante.
    const reciente = f.avisoComprobanteMs > 0 && c.ahora - f.avisoComprobanteMs >= 0 && c.ahora - f.avisoComprobanteMs < d.ventanaConsultaMs;
    const pedido = (cotejo, resultado) => ({ tipo: 'pedido', clave: 'pedido', comprobante: true, resultado: resultado, lineas: lineas, total: total, entrega: f.entrega, cotejo: cotejo, codigo: codigo, ref: ref,
      factura: 'S/N - NIT 0 (si el cliente envía sus datos, llegan en un aviso aparte)', banco: cbLinea(leido.bancoOrigen, 40), operacion: cbLinea(leido.transaccion, 40), repetido: false });
    const enTrato = (x) => cdDiferenciaConOpciones(x, opciones());
    const dif = { resultado: r.resultado, diferencia: enTrato(cbDiferencia(r.diferencias, 'BOB')), totalTexto: totalTexto, codigo: codigo, aviso: null };
    // Un monto (en centavos) del cuerpo del cotejo; null si no es un número positivo.
    const centavos = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null);
    // «Su comprobante dice Bs X y su pedido es Bs Y»: los dos montos, del servidor; el esperado, si no viene, es el total del pedido.
    const nombrarDiferencia = () => {
      const leidoC = centavos(cuerpo.montoLeido);
      const esperadoC = centavos(cuerpo.montoEsperado) !== null ? centavos(cuerpo.montoEsperado) : (total !== null && total > 0 ? total : centavos(cuerpo.importe));
      return leidoC !== null && esperadoC !== null ? d.frase('diferenciaDeMontos', { LEIDO: vcMonto(leidoC), ESPERADO: vcMonto(esperadoC) })
        : (esperadoC !== null ? d.frase('montoNoCoincideCon', { ESPERADO: vcMonto(esperadoC) }) : d.frase('montoNoCoincide'));
    };
    // TODAS las diferencias, el destinatario primero (base común `diferencias.js`). El servidor manda `motivos[]`; con más de una frase que decir sale la lista completa y NINGUNA tapa a otra.
    // El monto, con sus dos números; lo leído de la imagen nunca se copia. Con una sola diferencia sigue el camino de siempre.
    const todasLasDiferencias = () => {
      const frases = cdFrasesDeMotivos(cuerpo);
      if (frases.length < 2) return null;
      const dichas = [];
      for (const fr of frases) {
        const t = /^El (comprobante dice|monto del comprobante)/.test(fr) ? nombrarDiferencia() : enTrato(cbDiferencia([fr], 'BOB'));
        if (t !== '' && !dichas.includes(t)) dichas.push(t);
      }
      return dichas.length > 1 ? dichas : null;
    };
    const varias = r.resultado === 'reintentar' || r.resultado === 'aproximado' ? todasLasDiferencias() : null;
    if (r.resultado === 'reintentar' && (cuerpo.motivo === 'monto_distinto' || cuerpo.motivo === 'monto_menor' || cuerpo.motivo === 'monto_mayor')) {
      // Contrato de PR-S con `config/pedidos.montoExacto`: `reintentar` + `monto_distinto` con `montoLeido` y `montoEsperado`. Texto fijo que nombra los dos montos.
      dif.diferencia = varias || nombrarDiferencia();
    } else if (varias) {
      dif.diferencia = varias;
    }
    if (r.resultado === 'cuadra') {
      dif.tipo = 'comprobante'; dif.aviso = pedido('llegó y los datos coinciden', 'cuadra');
      dif.fueraDeHorario = d.fueraDeHorario(c.ahora, c.base, c);
    } else if (r.resultado === 'aproximado') {
      // Un monto distinto es OBSERVADO y se nombra la diferencia (el servidor devuelve el monto leído); sin aviso, como cualquier comprobante por corregir.
      // (Se mantiene para el comercio SIN la bandera `montoExacto`, que todavía responde `aproximado`.)
      dif.tipo = 'comprobante_pedir'; dif.resultado = 'reintentar';
      dif.diferencia = varias || nombrarDiferencia();
    }
    else if (r.resultado === 'reintentar' || r.resultado === 'ilegible') { dif.tipo = 'comprobante_pedir'; }
    else if (r.resultado === 'ya_cotejado') { dif.tipo = 'derivar'; dif.motivo = 'comprobante_ya_visto'; dif.aviso = d.avisoConsulta(c, 'comprobante_ya_visto'); }
    else if (r.causa === 'en_revision') {
      // El 3.er intento con un monto distinto pasa a `en_revision` (PR-S): pasa con la encargada, con aviso y botón; nunca «verificado» ni «pagado».
      dif.tipo = 'derivar'; dif.motivo = 'comprobante_en_revision'; dif.aviso = pedido('monto distinto al del pedido tras varios intentos, revisar', 'en_revision'); dif.aviso.factura = '—'; dif.aviso.repetido = reciente;
    }
    else { dif.tipo = 'derivar'; dif.motivo = 'comprobante_sin_cotejo'; dif.aviso = pedido('llegó; no se pudo cotejar, revisar', 'sin_cotejo'); dif.aviso.factura = '—'; dif.aviso.repetido = reciente; }
    const sinCambio = dif.tipo === 'comprobante_pedir' || r.resultado === 'ya_cotejado';
    dif.patch = sinCambio ? {} : { comprobanteMs: c.ahora, qrHastaMs: 0, carrito: [], entrega: peEntregaTrasPedido(c.ficha.entrega), cierre: false, qrCarrito: [], mostrados: [] };
    // El pedido confirmado queda en la ficha para el segundo aviso con los datos de factura (solo el código, la referencia y el estado: nunca el NIT).
    if (dif.tipo === 'comprobante') dif.patch.ultimoPedido = { codigo: codigo, ref: ref, ms: c.ahora, factura: 'pedida' };
    return dif;
  }
  return { textoComprobante, resolverComprobante };
}
