// REGISTRAR TURNO (catálogo consultable): corre DESPUÉS del envío (cuelga de «Armar mensajes», más abajo en el lienzo; `executionOrder` v1).
// La ficha cuenta como enviada solo si Meta aceptó el mensaje PRINCIPAL (el documento): el respaldo en texto no la cuenta. Escribe la ficha del teléfono y entrega a la rama del miniCRM
// `{ from, guardarPlanilla, prospectoPlanilla }`.
const cfg = cnCfg();
const t = cnPrimero('Normalizar entrada') || {};
const item = cnPrimero('Armar mensajes') || {};
const from = String(item.from || t.from || '');
const ahora = Number(t.ahoraMs) || Date.now();
const estado = item.estado || null;
if (!cnClaveValida(from) || !estado) return [{ json: { from: from, guardarPlanilla: false, prospectoPlanilla: null } }];

const entregado = (j) => { const m = j && j.messages; return Array.isArray(m) && !!m[0] && typeof m[0].id === 'string' && m[0].id !== ''; };
const envioReal = cnNodo('Enviar a WhatsApp') !== null;
// En modo prueba sin envío de verdad no corre ningún nodo de envío: los mensajes quedan como enviados.
const principal = item.sinMensajes !== true && (envioReal ? cnTodos('Enviar a WhatsApp').some(entregado) : cfg.modoPrueba === true);
const salio = principal || cnTodos('Enviar respaldo').some(entregado);

const previa = CN_TENANT.fichaVigente(cnFichaDe(cnMapaDeFichas(false).mapa, from), ahora);
const ficha = Object.assign({}, previa);
const { avisos, ...propuesta } = estado.propuesta || {};
if (salio) {
  Object.assign(ficha, propuesta, { saludado: true });
  // El historial guarda lo que el cliente recibió: si salió el respaldo, su texto.
  if (estado.historial) ficha.historial = previa.historial.concat([principal ? estado.historial : Object.assign({}, estado.historial, { a: String(item.respaldo || '') })]);
}
if (avisos) ficha.avisos = avisos;
if (estado.protegida) Object.assign(ficha, estado.protegida);
const fichaAceptada = principal && !!estado.ficha;
if (fichaAceptada && previa.enviadas.indexOf(estado.ficha) < 0) ficha.enviadas = previa.enviadas.concat([estado.ficha]);
const etiquetas = cqDato('etiquetasEspeciales');
if (estado.seguir === true && estado.conversacion === true) {
  ficha.etapa = cqEtapa(previa.etapa, salio ? Object.assign({}, estado.hechos, { fichaAceptada: fichaAceptada }) : {}, etiquetas.etapas);
}
fvRecordarIds(ficha, [t.mensajeId]);
ficha.ultimoMs = ahora;
const fichas = cnMapaDeFichas(true);
if (fichas.sd) {
  fichas.mapa[from] = CN_TENANT.fichaVigente(ficha, ahora);
  fvBarrer(fichas.mapa, ahora);
}

const guardar = String(cfg.planillaProspectosId || '').trim() !== '' && String(cfg.planillaProspectosHoja || '').trim() !== ''
  && cfg.modoPrueba !== true && estado.seguir === true && estado.conversacion === true;
let prospecto = null;
if (guardar) {
  const catalogo = cqDato('catalogo');
  let lista = [ficha.propiedad].concat((ficha.consultadas || []).filter((id) => id !== ficha.propiedad)).map((id) => (catalogo.find((p) => p.id === id) || {}).etiqueta).filter(Boolean);
  if (ficha.otraBusqueda) lista = [etiquetas.otraBusqueda].concat(lista);
  prospecto = cqProspecto({
    telefono: from, nombre: ficha.nombre, nombreDePerfil: cqCampoSeguro(t.nombrePerfil, 80), etiquetas: lista.length ? lista : [etiquetas.sinDefinir], etapa: ficha.etapa, dia: ficha.dia, horario: ficha.horario,
    motivo: ficha.motivo, motivoTexto: ficha.motivo ? cqDato('motivosAviso')[ficha.motivo] || ficha.motivo : '', anuncio: t.anuncio === true, ahoraMs: ahora,
  });
}
// Un envío que no salió ni por su respaldo: «¿Entrega fallida?», más abajo en el lienzo, falla la ejecución DESPUÉS de la rama del miniCRM (la fila no se pierde).
return [{ json: { from: from, guardarPlanilla: guardar, prospectoPlanilla: prospecto, entregaFallida: item.sinMensajes !== true && !salio && envioReal } }];
