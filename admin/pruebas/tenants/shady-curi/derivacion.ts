/**
 * LA TABLA DE DERIVACIÓN del flujo de `shady-curi` (regla de Andres, 22/10/2026: una respuesta que ya resuelve no lleva el botón de una persona; el botón va solo al derivar).
 * La clave es el `plan.tipo` de «Decidir turno» (`Flujos/src/modulos/captacion/consulta/nodos/`), más las dos rutas de la puerta que responden sin plan; el plan `modelo` se parte en tres según
 * el RESULTADO del turno. `recorrido.test.ts` la comprueba turno a turno con `vigilarDerivacion` y `claveDelTurno`.
 */
import type { TablaDePlanes } from '../../core/ux/derivacion';
import type { J } from '../../lib/flujo';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';

export const TABLA_DE_PLANES: TablaDePlanes = {
  nada: { clase: 'resuelve' },          // puerta cerrada: sin plan propio
  fuera_pais: { clase: 'resuelve' },    // texto fijo sin botón
  baja: { clase: 'resuelve' },          // confirmación de la baja
  identidad: { clase: 'resuelve' },     // «¿es un bot?»: dice que es una IA
  fijo: { clase: 'resuelve' },          // medio sin texto o no leído: texto cortés sin botón
  modelo_deriva: { clase: 'deriva' },   // hay motivo de derivación en el turno (también si ya se había derivado)
  modelo_error: { clase: 'deriva' },    // modelo caído, redacción descartada, o la ficha no pudo salir (sin fuente o rechazada por Meta): CLAUDE.md, todo error sale con botón
  modelo_resuelve: { clase: 'resuelve' }, // texto del modelo o ficha entregada: sin botón
  suspendido: { clase: 'resuelve' },    // el texto neutro del comercio: no ofrece nada
  uso_extendido: { clase: 'deriva' },   // texto del comercio con el botón de contacto
};

/**
 * La fila de la tabla que le toca a un turno. Lee los HECHOS (ruta, plan y motivo de los nodos) y los textos fijos de error del comercio; nunca si salió botón, que es lo que se comprueba.
 */
export function claveDelTurno(t: ResultadoTurno, textos: Record<string, string>): string {
  const primero = (n: string): J => (t.porNodo[n]?.[0] ?? {}) as J;
  const ruta = String(primero('Puerta del turno')['ruta'] ?? '');
  if (ruta === 'suspendido' || ruta === 'uso_extendido') return ruta;
  const plan = String((primero('Decidir turno')['plan'] as J | undefined)?.['tipo'] ?? 'nada');
  if (plan !== 'modelo') return plan;
  if (String(primero('Armar avisos')['motivo'] ?? '') !== '') return 'modelo_deriva';
  const leido = t.mensajes.map((m) => m.cuerpo).join('\n');
  // `invitacionVisita` solo sale cuando la ficha no pudo entregarse como documento.
  const deError = ['sinRespuesta', 'modeloSinRedaccion', 'saludo', 'invitacionVisita'];
  return deError.some((k) => leido.includes(textos[k]!)) ? 'modelo_error' : 'modelo_resuelve';
}
