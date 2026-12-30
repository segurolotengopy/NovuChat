// =============================================================================
// DATOS DE CONFIGURACIÓN que el comercio escribió en la consola y que el flujo lee en cada turno (26/12/2026).
// =============================================================================
// `configuracionFlujo` agrega `datosDeConsola` SOLO con los campos encendidos en la ficha y escritos explícitamente
// (`central/asistente/datosDeConsola.ts`). Esta pieza los traduce a claves de «Config base» y devuelve ÚNICAMENTE lo
// que cambia (objetos como texto JSON); sin bloque devuelve `{}`: nada cambia. JavaScript plano para un nodo Code: sin
// require. El servidor ya validó; esto es la segunda barrera: un valor con «{», «<<<» o que empiece con «=» no entra,
// y lo que el comercio no tiene (despedida, introducción de error, frases de voz) no se inventa. Nunca lanza.

const DC_DIAS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab']; // el índice es el día de JavaScript (0 = domingo)
const DC_NOMBRES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DC_TRAMO = '([01]\\d|2[0-3]):[0-5]\\d-([01]\\d|2[0-3]):[0-5]\\d';
const DC_DIA = new RegExp('^(?:cerrado|' + DC_TRAMO + '(?:,' + DC_TRAMO + ')*)$');
// Las respuestas fijas de Configuración y su clave en «Config base» (`textos`, o `derivacionIntros` si empieza con «d.»).
const DC_RESPUESTAS = { hablarConPersona: 'd.quiere_hablar', audioNoEntendido: 'audioNoEntendido', audioLargo: 'audioLargo', archivoNoAbierto: 'archivoNoAbierto',
  archivoPesado: 'archivoPesado', imagen: 'imagen', documento: 'documento', noReconocido: 'cortes' };
const DC_TOPE_EMOJIS = { ninguno: 0, pocos: 1, muchos: 3 };

const dcObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const dcTexto = (v) => typeof v === 'string' && v.trim() !== '' && v.indexOf('{') < 0 && v.indexOf('<<<') < 0 && v.trimStart().charAt(0) !== '=';
const dcDe = (v) => {
  if (typeof v !== 'string') return dcObjeto(v) ? v : {};
  try { const o = JSON.parse(v); return dcObjeto(o) ? o : {}; } catch (e) { return {}; }
};
const dcCierre = (dia) => { const t = dia.split(',').pop(); return dia === 'cerrado' ? '' : t.slice(t.indexOf('-') + 1); };

// El horario: los siete días legibles o nada.
function dcHorario(base, horario, salida) {
  if (!dcObjeto(horario) || !dcObjeto(horario.dias) || !dcTexto(horario.texto) || horario.texto.length > 200) return;
  const porDia = {};
  for (let d = 0; d < 7; d++) {
    const v = horario.dias[DC_DIAS[d]];
    if (typeof v !== 'string' || !DC_DIA.test(v)) return;
    porDia[String(d)] = v;
  }
  let texto = horario.texto;
  let cierres;
  // El cierre por tienda rige si el de la consola coincide con el más tardío de sus excepciones y la tienda alcanza a abrir.
  if (typeof base.horarioCierresPorTienda === 'string') {
    const entradas = base.horarioCierresPorTienda.split(',').map((e) => e.trim()).filter((e) => /^[0-6]:[^:]+:\d\d:\d\d$/.test(e));
    const tardio = {};
    for (const e of entradas) { const hora = e.slice(-5); if (!(tardio[e[0]] >= hora)) tardio[e[0]] = hora; }
    const rigen = entradas.filter((e) => dcCierre(porDia[e[0]]) === tardio[e[0]] && e.slice(-5) > porDia[e[0]].slice(0, 5));
    cierres = rigen.join(',');
    // Lo que el reloj aplica, el texto lo dice: la tienda que cierra antes que el horario general de ese día.
    const lista = dcDe(base.tiendas).ciudades;
    const ciudades = Array.isArray(lista) ? lista : [];
    for (const e of rigen) {
      const partes = e.split(':');
      const hora = e.slice(-5);
      if (hora === tardio[e[0]]) continue;
      const ciudad = ciudades.find((x) => dcObjeto(x) && x.clave === partes[1]);
      if (!ciudad || !dcTexto(ciudad.nombre)) return;
      texto += '; ' + DC_NOMBRES[Number(e[0])] + ' en ' + ciudad.nombre + ', hasta las ' + hora;
    }
  }
  if (texto.length > 300) return; // el corte de `pvHorarioTiendas`
  salida.horarioPorDia = JSON.stringify(porDia);
  salida.horarioDeConsola = texto;
  salida.horarioTiendas = texto;
  if (cierres !== undefined) salida.horarioCierresPorTienda = cierres;
}

function datosDeConsola(base, bloque) {
  const salida = {};
  const consola = dcObjeto(bloque) ? bloque : {};
  if (!dcObjeto(base)) return salida;
  try {
    const propias = dcDe(base.vozDeConsola);
    const textos = dcDe(base.textos);
    const intros = dcDe(base.derivacionIntros);
    if (consola.horario !== undefined) {
      dcHorario(base, consola.horario, salida);
      // La frase de «fuera de horario» repite el horario: se rehace con la plantilla del comercio.
      if (salida.horarioDeConsola && typeof textos.fueraDeHorario === 'string'
        && typeof propias.fueraDeHorario === 'string' && propias.fueraDeHorario.indexOf('{HORARIO}') >= 0) {
        textos.fueraDeHorario = propias.fueraDeHorario.split('{HORARIO}').join(salida.horarioDeConsola);
        salida.textos = JSON.stringify(textos);
      }
    }
    const trato = consola.tratamiento;
    if ((trato === 'tu' || trato === 'usted') && dcObjeto(propias.trato) && dcTexto(propias.trato[trato])) {
      salida.tratamiento = trato;
      salida.tratoDeConsola = trato;
    }
    const emojis = consola.emojis;
    if (Object.prototype.hasOwnProperty.call(DC_TOPE_EMOJIS, emojis) && dcObjeto(propias.emojis) && typeof propias.emojis[emojis] === 'string') {
      salida.topeEmojis = DC_TOPE_EMOJIS[emojis];
      salida.emojisDeConsola = emojis;
    }
    if (dcTexto(consola.mensajeSaludo)) salida.saludoDeConsola = consola.mensajeSaludo;
    if (dcTexto(consola.mensajeCierre)) {
      const frases = dcDe(base.frasesSalida);
      const claves = ['g.despedidaTu', 'g.despedidaUsted'].filter((k) => typeof frases[k] === 'string');
      if (claves.length) {
        for (const k of claves) frases[k] = consola.mensajeCierre;
        salida.frasesSalida = JSON.stringify(frases);
      } else salida.despedidaDeConsola = consola.mensajeCierre; // sin despedida propia: la usa «Decidir turno»
    }
    const poner = (clave, valor) => {
      const esIntro = clave.indexOf('d.') === 0;
      const donde = esIntro ? intros : textos;
      const k = esIntro ? clave.slice(2) : clave;
      if (!dcTexto(valor) || typeof donde[k] !== 'string') return;
      donde[k] = valor;
      salida[esIntro ? 'derivacionIntros' : 'textos'] = JSON.stringify(donde);
    };
    poner('d.modelo_caido', consola.mensajeErrorTemporal);
    if (dcObjeto(consola.mensajes)) for (const id of Object.keys(DC_RESPUESTAS)) poner(DC_RESPUESTAS[id], consola.mensajes[id]);
  } catch (e) {
    return {};
  }
  return salida;
}
