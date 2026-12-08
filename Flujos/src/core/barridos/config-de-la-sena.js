// LA CONSOLA MANDA, Y SI NO CONTESTA NO SE BORRA NADA.
//
// Este flujo BORRA citas del calendario, asi que corre con la regla del flujo
// de recordatorios y no con la del conversacional: cuando no se sabe, no se
// hace nada. Diez minutos despues vuelve a intentar. Se sigue solo si el
// panel contesto 200 con el comercio activo Y la seña esta activa
// (`sena.activa`): sin seña no hay citas retenidas que vencer, y si un
// comercio la apago, lo que quedo pendiente lo resuelve una persona.
//
// Los minutos de retencion salen del panel (`sena.minutosRetencion`, 5..180),
// con el respaldo de `Config base` si viniera mal. Los calendarios a revisar
// son los mismos que mira el flujo de reservas: el del negocio y el de cada
// funcionario. Un calendario que no se mira es una cita retenida que nunca
// vence, y un horario perdido para siempre.
const base = $('Config base').first().json;
const respuesta = $input.first().json ?? {};
const codigo = Number(respuesta.statusCode);
const cuerpo = (respuesta.body ?? {});

const contesto = codigo === 200 && cuerpo && typeof cuerpo.tenantId === 'string';
const activo = contesto && String(cuerpo.estadoComercio || '') === 'activo';
const sena = (contesto && cuerpo.sena && typeof cuerpo.sena === 'object') ? cuerpo.sena : {};
if (!activo || sena.activa !== true) {
  // Ningun item = ninguna rama corre: ni consulta ni borrado.
  return [];
}

const minutosCrudo = sena.minutosRetencion;
const respaldo = Number(base.senaMinutosRetencion);
const minutosRetencion = (typeof minutosCrudo === 'number' && Number.isInteger(minutosCrudo)
  && minutosCrudo >= 5 && minutosCrudo <= 180) ? minutosCrudo
  : (Number.isInteger(respaldo) && respaldo >= 5 && respaldo <= 180 ? respaldo : 30);

const op = cuerpo.operacion ?? {};
const equipo = Array.isArray(cuerpo.funcionarios) ? cuerpo.funcionarios
  .map((f) => (f && (f.calendario || f.calendarioId)) || '').filter(Boolean) : [];
const calendarios = [...new Set([String(op.calendarioId || ''), ...equipo].filter(Boolean))];
if (!calendarios.length) return [];

return [{ json: {
  phoneNumberId: String(cuerpo.phoneNumberId || base.phoneNumberId || ''),
  minutosRetencion,
  calendarios,
  senaActiva: 'si',
  configDeLaConsola: true,
} }];
