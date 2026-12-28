// ---------------------------------------------------------------------------
// El estado por telefono (CONTRATO §4). Se LEE aca y se ESCRIBE en un solo lugar,
// al final del turno (`Armar mensajes`).
// ---------------------------------------------------------------------------
function cnEstadoBase() {
  return {
    paso: 'inicio', servicio: null, hermanos: false, huecoElegido: null, moverId: null,
    ultimaOferta: [], ultimoMensajeMs: 0,
    // Agregados al contrato: lo que no cabe en el id de un boton y hay que
    // recordar entre dos mensajes.
    pacientes: [], moverInicio: null, moverTitulo: '', primerTexto: '', ultimoMensajeId: '', pidioSegundoNombre: false,
  };
}
function cnClaveValida(from) {
  return /^\d{6,20}$/.test(String(from || ''));
}
// Un estado vencido (30 minutos) es `inicio`. Sin datos estaticos, tambien.
function cnLeerEstado(from, ahoraMs) {
  const base = cnEstadoBase();
  if (!cnClaveValida(from)) return base;
  let sd = null;
  try { sd = $getWorkflowStaticData('global'); } catch (e) { sd = null; }
  const mapa = sd && sd.agendaMinima && typeof sd.agendaMinima === 'object' ? sd.agendaMinima : null;
  if (!mapa || !Object.prototype.hasOwnProperty.call(mapa, from)) return base;
  const e = mapa[from];
  if (!e || typeof e !== 'object' || !(ahoraMs - Number(e.ultimoMensajeMs || 0) < CN_VENCE_MS)) return base;
  return Object.assign(base, e);
}
