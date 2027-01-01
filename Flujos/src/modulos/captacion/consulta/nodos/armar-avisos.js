// ARMAR AVISOS (catálogo consultable): valida la salida del modelo, calcula el motivo de derivación y arma el aviso a quien atiende, ANTES del mensaje al cliente.
//   Ventana de 24 h de recepción abierta: texto completo; cerrada con la plantilla APPROVED: la plantilla; cerrada sin ella: nada sale y el cliente nunca oye que se avisó.
//   Un aviso por conversación; uno más como máximo si cambia el ítem o la disponibilidad.
const cfg = cnCfg();
const t = cnPrimero('Normalizar entrada') || {};
const puerta = cnPrimero('Puerta del turno') || {};
const turno = cnPrimero('Decidir turno') || {};
const from = String(turno.from || t.from || '');
const ahora = Number(t.ahoraMs) || Date.now();
const ficha = CN_TENANT.fichaVigente(cnFichaDe(cnMapaDeFichas(false).mapa, from), ahora);

const protegido = tprDecision(CN_TENANT, cnPrimero, ficha, ahora);
const salida = !protegido && (turno.plan || {}).tipo === 'modelo' ? cnJsonDeGemini(cnPrimero('Conversar con el modelo')) : null;
const valida = !!salida && typeof salida.texto === 'string';
if (valida) ['dia', 'horario', 'nombre', 'observaciones', 'datosBusqueda'].forEach((k) => { salida[k] = cqVacio(salida[k]); });
let propiedad = null;
let ids = [];
let datos = null;
let motivo = '';
if (valida) {
  const catalogo = cqDato('catalogo');
  // Un ID fuera de la lista se descarta. Uno solo: ese es el ítem; varios: ambiguo (sin documento); ninguno: el de la marca o el de la conversación (no si busca otra cosa).
  ids = cqValidos(salida.propiedades, catalogo);
  const pide = salida.quiereVisita === true;
  const diaTurno = fvLinea(salida.dia, 60);
  const horaTurno = fvLinea(salida.horario, 60);
  const visitaDelTurno = pide || diaTurno !== '' || horaTurno !== '';
  // Con varios ítems nombrados en el turno de la visita, la visita es del ítem en conversación.
  // Quien busca algo que no hay (u ofrece lo suyo) no habla de un ítem: sin documento ni «su interés en…», aunque el modelo nombre uno.
  const ajena = salida.otraBusqueda === true && !visitaDelTurno && salida.fichaPedida !== true && !(ids.length === 1 && cqNombro((cnPrimero('Decidir turno') || {}).textoCliente, catalogo.find((p) => p.id === ids[0])));
  const id = ajena ? '' : ids.length === 1 ? ids[0] : ids.length === 0 ? (salida.otraBusqueda !== true ? cqMarcas(salida.texto, catalogo).id || ficha.propiedad : '') : visitaDelTurno ? ficha.propiedad : '';
  propiedad = catalogo.find((p) => p.id === id) || null;
  const prohibidos = cqDatoOpcional('frasesProhibidasVoz') || [];
  const seguro = (v, max) => cqCampoSeguro(v, max, prohibidos);
  // El nombre y las observaciones son del cliente: la voz del asistente no los filtra.
  const delCliente = (v, max, conCifras) => cqCampoSeguro(v, max, [], conCifras);
  const busqueda = salida.otraBusqueda === true ? delCliente(salida.datosBusqueda, 200, true) : '';
  // La disponibilidad es del ítem para el que se dio: al preguntar por otro solo cuenta si en este turno pide visitarlo.
  const mismo = !ficha.visitaDe || !propiedad || ficha.visitaDe === propiedad.id;
  datos = {
    quiereVisita: pide || (mismo && ficha.quiereVisita),
    dia: diaTurno !== '' ? (mismo || pide ? seguro(diaTurno, 60) : '') : mismo ? ficha.dia : '',
    horario: horaTurno !== '' ? (mismo || pide ? seguro(horaTurno, 60) : '') : mismo ? ficha.horario : '',
    nombre: delCliente(salida.nombre, 80) || ficha.nombre, observaciones: busqueda || delCliente(salida.observaciones, 200, true) || ficha.observaciones,
    negociacion: salida.negociacion === true, pideAsesor: salida.pideAsesor === true, aceptaPrecioPersonal: salida.aceptaPrecioPersonal === true, datoNoFigura: salida.datoNoFigura === true,
    otraBusqueda: salida.otraBusqueda === true, datosBusqueda: busqueda,
  };
  // Primero los hechos de ESTE turno: la visita cuenta solo si el turno la trae y aporta algo nuevo; una ya registrada que el modelo repite no es motivo.
  const disp = [datos.dia, datos.horario].filter(Boolean).join(' ');
  const repetida = visitaDelTurno && ficha.derivados.indexOf(cqClaveDeDerivacion('visita', id, disp)) >= 0;
  const hechos = Object.assign({}, datos, {
    quiereVisita: visitaDelTurno && !repetida && (salida.otraBusqueda === true ? pide : datos.quiereVisita), dia: datos.dia || diaTurno, horario: datos.horario || horaTurno,
  });
  motivo = cqMotivo(hechos, propiedad);
}
const operador = puerta.ruta === 'uso_extendido' && puerta.responder === true;
const resultado = { salida: valida ? salida : null, ids: ids, propiedad: propiedad ? propiedad.id : '', datos: datos, motivo: motivo, phoneNumberId: String(cfg.phoneNumberId || ''), waGraphVersion: cfg.waGraphVersion || 'v26.0' };
const sin = (motivoFallo) => [{ json: Object.assign(resultado, { sinAviso: true, planeado: !!motivoFallo, motivoFallo: motivoFallo || '' }) }];

const disponibilidad = datos ? [datos.dia, datos.horario].filter(Boolean).join(' ') : '';
const cambio = resultado.propiedad !== ficha.avisos.propiedad || disponibilidad !== ficha.avisos.disponibilidad;
// Se mira el último aviso que SÍ salió. Una segunda búsqueda seguida (o la que el modelo ata al ítem ya avisado) no gasta el segundo aviso: queda para una visita u otro ítem.
const mismaBusqueda = motivo === 'otra_busqueda' && (ficha.avisos.propiedad === '' || (ids.length === 1 && ids[0] === ficha.avisos.propiedad));
const toca = protegido ? protegido.aviso.repetido !== true : (operador || motivo !== '') && (ficha.avisos.n === 0 || (motivo !== '' && !mismaBusqueda && ficha.avisos.n < 2 && cambio));
if (!toca) return sin('');

const prueba = cfg.modoPrueba === true;
const destino = cnDigitos(prueba ? cfg.telefonoDePrueba : cfg.numeroRecepcion);
if (!destino) return sin('sin_destinatario');
if (!prueba && destino === from) return sin('mismo_numero');

const clave = operador ? 'uso_extendido' : motivo;
const etiquetas = cqDato('etiquetasEspeciales');
const nombre = (datos && datos.nombre) || cqCampoSeguro(t.nombrePerfil, 80);
const aviso = protegido ? { texto: [TPR_AVISO, [nombre, '+' + from].filter(Boolean).join(' ')].join(': '), resumen: TPR_AVISO } : cqAviso(Object.assign({}, datos, {
  textos: cqDato('textos'), nombre: nombre, telefono: from, propiedad: propiedad,
  sinPropiedad: datos && datos.otraBusqueda ? etiquetas.otraBusqueda : etiquetas.sinDefinir,
  etapa: (etiquetas.etapas[4] || {}).nombre, motivoTexto: cqDato('motivosAviso')[clave] || clave,
}));
let sd = null;
try { sd = $getWorkflowStaticData('global'); } catch (e) { sd = null; }
const abierta = apVentanaAbierta(sd, destino, ahora);
const payload = abierta ? cmTexto(aviso.texto) : apElegirPlantilla(cnPrimero('Config base') || {}, sd, destino, ahora, nombre, from, aviso.resumen);
if (!payload) return sin('ventana_cerrada_sin_plantilla');
payload.to = destino;
return [{ json: Object.assign(resultado, { sinAviso: false, planeado: true, motivoFallo: '', para: destino, canal: abierta ? 'texto' : 'plantilla', payload: payload, disponibilidad: disponibilidad }) }];
