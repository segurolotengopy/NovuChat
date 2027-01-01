// ARMAR AVISOS: el aviso al comercio (UN destinatario designado, dato del tenant: el contacto del aviso) por TEXTO LIBRE o por PLANTILLA según la ventana de servicio de Meta.
//
//   - DENTRO de 23,5 h del último mensaje que el destinatario le escribió al bot (su ficha, clave = su número): texto libre, con el MISMO texto de la plantilla nueva de su familia (consulta o confirmación).
//     FUERA: la plantilla UTILITY que elige `apPlantillaAviso` (módulo común Pedidos) según la familia del aviso y si el comprobante llegó: `aviso_consulta_equipo` (consulta, 5 variables),
//     `aviso_confirmacion_equipo` (7), la anterior de 10 variables (SOLO con comprobante) o la de respaldo de 4. Sin ninguna aprobada NUNCA se inventa: no sale nada (`plantilla_no_configurada`)
//     y «Armar mensajes» le dice la verdad al cliente.
//   - Quién avisa: el pedido con su comprobante (cuando llega y se coteja), el pedido sin cobro y el envío a cotizar; los DATOS DE FACTURA que llegan después del pago (UN segundo aviso: el NIT viaja SOLO
//     aquí); una derivación (nombre, teléfono y motivo); y el estado «operador». La pausa por Tomar NO avisa. A lo más UNA consulta por teléfono cada 30 minutos.
//   - Esta etapa decide lo mismo que «Armar mensajes» (`vdResolver`): el aviso se arma ANTES de saber si salió. También decide si hay que cerrar el cobro abierto (`cancelarCobro`) ANTES de emitir otro QR.
// Todo texto pasa por `avLimpio` (sin enlaces, sin llaves, sin palabras prohibidas, con tope). NUNCA reenvía la imagen del comprobante ni dice «pago acreditado». En modo prueba el aviso va al teléfono de prueba.
const c = vdContexto();
c.modeloResp = cnPrimero('Conversar con el modelo');
const d = tprDecision(CN_TENANT, cnPrimero, c.ficha, c.ahora) || vdResolver(c);
const cfg = c.cfg;
const clave = d.aviso && typeof d.aviso.clave === 'string' ? d.aviso.clave : '';
const cancelarCobro = d.cancelarCobro === true;
const sin = (extra) => [{ json: Object.assign({ sinAviso: true, plan: d.tipo || '', planeado: false, repetido: false, clave: clave, motivoFallo: '', cancelarCobro: cancelarCobro }, extra || {}) }];
let aviso = d.aviso && typeof d.aviso === 'object' ? d.aviso : null;
// El estado «operador»: el texto fijo de la puerta promete que una persona continúa, así que se avisa (y «Armar mensajes» pone el botón).
if (!aviso && c.puerta.ruta === 'uso_extendido' && c.puerta.responder === true && String(c.puerta.texto || '').trim() !== '') aviso = vdAvisoConsulta(c, 'atencion_humana');
if (!aviso || !cnClaveValida(c.from) || ['pedido', 'consulta', 'factura'].indexOf(aviso.tipo) < 0) return sin();
if (aviso.repetido === true) return sin({ repetido: true });

// El destinatario: el contacto designado del comercio (o el teléfono de prueba). Nunca el propio número de quien escribe.
const prueba = cfg.modoPrueba === true;
let destinatarios = [];
if (prueba) {
  const tel = cnDigitos(cfg.telefonoDePrueba);
  if (tel) destinatarios = [{ rol: 'completo', tel: tel, nombre: '' }];
} else {
  destinatarios = avDestinatarios('completo:' + cnDigitos(/^REEMPLAZAR_/.test(String(c.base.contactoAviso || '')) ? '' : c.base.contactoAviso), c.from, cfg.prefijosPermitidos, false);
}
if (!destinatarios.length) return sin({ motivoFallo: 'sin_destinatario' });

const nombre = avPrimerNombre(c.t.nombrePerfil) || 'sin nombre';
// Los textos del aviso (el pedido con su comprobante, los datos de factura o la consulta) los arma la pieza común `papArmarAviso` (módulo Pedidos): las tres formas, 10 variables, 4 de respaldo y texto libre.
const armado = papArmarAviso({ aviso: aviso, ahora: c.ahora, lineas: aviso.tipo === 'pedido' ? pedConNombres(aviso.lineas, c.vendibles) : [], nombre: nombre, from: c.from, frase: vdFrase, entregaDeFicha: vdEntregaDeFicha, esEnvio: VD_ENTREGA.esEnvio, envioDe: VD_ENVIO.envioDe, umbralBs: pvUmbralBs(c.base), direccionTienda: (ciudad) => VD_TIENDAS.direccionTienda(c.base, ciudad) });
const texto = armado.texto;

const fichas = cnMapaDeFichas(false).mapa;
const comun = { phoneNumberId: String(cfg.phoneNumberId || ''), waGraphVersion: cfg.waGraphVersion || 'v26.0', sinAviso: false, plan: d.tipo || '', planeado: true, repetido: false, clave: clave, motivoFallo: '', cancelarCobro: cancelarCobro };
const pl = apPlantillaAviso(c.base, { familia: armado.familia, comprobante: armado.comprobante });
const items = [];
for (const dest of destinatarios) {
  const rec = CN_TENANT.fichaVigente(cnFichaDe(fichas, dest.tel), c.ahora);
  const dentro = rec.ultimoMs > 0 && c.ahora - rec.ultimoMs >= 0 && c.ahora - rec.ultimoMs < VD_VENTANA_RECEPCION_MS;
  if (dentro) {
    if (!texto) continue;
    items.push({ json: Object.assign({}, comun, { para: dest.tel, rol: dest.rol, canal: 'texto', payload: avTexto(dest.tel, texto) }) });
  } else {
    const payload = pl ? avPlantilla(dest.tel, pl.nombre, pl.idioma, apParametrosDe(pl, { nueva: armado.nueva, p10: armado.parametros10, p4: armado.parametros4 })) : null;
    if (!payload) continue;
    items.push({ json: Object.assign({}, comun, { para: dest.tel, rol: dest.rol, canal: 'plantilla', payload: payload }) });
  }
}
return items.length ? items : sin({ motivoFallo: 'plantilla_no_configurada' });
