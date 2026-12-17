// QUE CITAS RETENIDAS VENCIERON.
//
// Llegan TODOS los eventos de la ventana, de todos los calendarios, y ACA se
// filtra por el TITULO: solo cuenta la cita cuyo titulo EMPIEZA con el prefijo
// que pone `agendar_cita`. Antes la consulta a Google filtraba por el texto
// «PENDIENTE DE SEÑA» y devolvia CERO resultados aunque las citas existieran
// con ese titulo exacto (19/09/2026): ninguna seña vencida se liberaba, y el
// flujo terminaba «bien» en cada corrida. Este filtro es nuestro y es exacto. Vence la que se creo hace mas de
// `minutosRetencion` minutos: `created` es la marca de Google, que no depende
// del reloj del flujo ni de lo que dijo el modelo.
//
// El telefono sale de la descripcion (`Telefono: 591…`, que escribe
// `agendar_cita`): sin el no se puede reportar al servidor, y entonces
// tampoco se borra: una cita con el prefijo y sin telefono no la creo este
// sistema, la mira una persona.
//
// SALE UN ITEM POR CITA VENCIDA, y el servidor decide (`senaVencida`): recien
// con su respuesta se borra. Nunca un mensaje al paciente: esto no escribe a
// WhatsApp, y no tiene con que hacerlo.
const cfg = $('Config de la seña').first().json;
const minutos = Number(cfg.minutosRetencion) || 30;
const ahora = Date.now();
const PREFIJO = /^PENDIENTE DE SEÑA · /;

const out = [];
for (const item of $input.all()) {
  const e = item.json;
  if (!e || !e.id || !PREFIJO.test(String(e.summary || ''))) continue;
  const creado = Date.parse(e.created || '');
  if (!Number.isFinite(creado) || (ahora - creado) < minutos * 60 * 1000) continue;
  const m = /Telefono:\s*\+?([0-9]{8,15})/i.exec(String(e.description || ''));
  if (!m) continue;
  out.push({ json: {
    eventoId: String(e.id),
    calendarioDelEvento: String((e.organizer && e.organizer.email) || ''),
    telefono: m[1],
    titulo: String(e.summary || ''),
    creadoEn: String(e.created || ''),
    minutosRetencion: minutos,
  } });
}
return out;
