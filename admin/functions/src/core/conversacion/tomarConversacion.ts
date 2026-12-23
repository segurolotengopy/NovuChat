/**
 * =============================================================================
 * TOMAR UNA CONVERSACIÓN — `tomarConversacion` (CORE)
 * =============================================================================
 *
 * H2 (contrato único del 16/10/2026, §2). Una persona del comercio toma una conversación: desde
 * ese momento el asistente calla (la pausa la decide el servidor, §3 del contrato, con
 * `turnoVigente`) hasta que ella la devuelve, pasan 30 minutos sin actividad suya, o se cierra la
 * ventana de 24 horas de Meta.
 *
 * ENTRADA   `{tenantId, conversacionId, reemplazarA?}` (`conversacionId` = `wa_<teléfono>`). El servidor ignora
 *           cualquier otra clave y NUNCA recibe una ruta: la arma bajo el comercio pedido.
 *           `reemplazarA` (opcional, 08/12/2026): uid de quien la pantalla vio que la tiene. Con forma de uid
 *           de persona o `invalid-argument`. Ver «TOMAR LA QUE TIENE OTRA PERSONA».
 * SALIDA    `{turno}`: `{responde, tomadoPor, tomadoEn, actividadPersonaEn, devueltoEn?,
 *           motivoDevolucion?}` con los tiempos en milisegundos desde 1970.
 *
 * LO QUE GARANTIZA, cada línea con una prueba que la niega (`pruebas/core/turno-conversacion.test.ts`):
 *
 *  - Quién llama: administrador u operador de ESE comercio, comercio activo, habilitado en el
 *    servidor (bandera `nueva`, no Bellido) y con `personaPuedeEscribir === true` (la salida del número está
 *    publicada; se vuelve a leer dentro de la transacción). El soporte no. Ver `accesoPersona.ts`.
 *  - UNA transacción lee la conversación, decide y escribe el turno y la auditoría `conversacion_tomada`
 *    (falla cerrada y atómica: ver `turnoServidor.ts`). Dos personas que toman a la vez: gana una; la
 *    otra recibe `failed-precondition` y, en `details.tomadoPor`, el uid de quien la tiene.
 *  - IDEMPOTENTE para la misma persona: tomar lo que ya se tiene (vigente) devuelve el turno sin
 *    escribir ni auditar.
 *  - Un turno VENCIDO (inactividad o ventana) o devuelto no estorba: otra persona, o la misma, puede
 *    tomarla. El turno ilegible se repara (se sobrescribe), no queda atascado.
 *  - Se necesita la ventana de 24 h ABIERTA (`ultimoEntranteEn`, sin dato = cerrada): H2 es texto
 *    dentro de la ventana, y un turno que nace vencido sería una toma que no hace nada. Fuera de la
 *    ventana: `failed-precondition`. Cuando H3 traiga la plantilla fuera de ventana, esta comprobación
 *    se revisa.
 *  - Tope por usuario: 60 por hora y 300 por día (`turnoServidor.ts`).
 *
 * TOMAR LA QUE TIENE OTRA PERSONA (08/12/2026, decisión de Andres: el operador ve quién la atiende y puede
 * tomarla). Sin `reemplazarA` nada cambia: la toma vigente de otra persona es `ocupada`. Con él, la
 * transacción compara y cambia: si el turno VIGENTE es de otra persona y `turno.tomadoPor === reemplazarA`,
 * escribe el turno nuevo a nombre de quien llama y audita `conversacion_tomada` con
 * `{previo:'tomado', tomadoPorAnterior}`. Si no coincide (otra persona la tomó mientras la pantalla seguía
 * vieja), `ocupada` con el uid real, sin escribir ni auditar. Valen igual: rol admin u oper del comercio
 * (el soporte y el propietario siguen fuera), comercio activo y habilitado, salida publicada, ventana de
 * 24 h, contacto no bloqueado y topes. `devolverConversacion` NO cambia: el operador no devuelve la ajena.
 *
 * APAGA EL PASE: la toma borra `necesitaHumano` y `necesitaHumanoEn` (ya hay una persona), también al repetirla;
 * sin marca, la repetición no escribe nada. Marcarlo es de la ingesta (`core/turno/transferencia.ts`).
 *
 * NO HACE: no marca la
 * conversación como leída, no toca `atencionEstado`, el conteo de 25, `mensajesVentana` ni los
 * umbrales. Cero mensajes por conversación.
 *
 * TOMAR DOS VECES NO RENUEVA `actividadPersonaEn`: la repetición idempotente no escribe nada. Lo
 * renueva enviar un mensaje (H2-2); quien quiera más de 30 minutos escribe.
 * Un turno ajeno VENCIDO que se encuentra al tomar se reemplaza por el nuevo (auditoría con `previo`);
 * si la ventana está cerrada y no se puede tomar, el vencido se persiste devuelto antes de rechazar.
 *
 * COSTO por toma efectiva: lecturas de la ficha, del tope y de la conversación; escrituras del tope,
 * de la conversación (`turno`) y de la auditoría. Una repetición idempotente: solo el tope.
 */
import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import {
  atenderTurno, errorDeTurno, escribirTomaEnTransaccion, opcionesDeTurno, persistirVencimiento, turnoNuevoDePersona,
  type ContextoDeTurno, type SalidaDeTurno,
} from './turnoServidor.js';
import { estaBloqueada } from './pausa.js';
import { limpiezaDePase } from '../turno/transferencia.js';
import { inactividadMsDeFicha, personaPuedeEscribirDeFicha, turnoEfectivo, ventanaDeMetaAbierta, UID_DE_PERSONA, type Turno } from './turno.js';

/** La transacción de la toma (exportada para las pruebas). */
export async function tomar(c: ContextoDeTurno, reemplazarA?: string): Promise<SalidaDeTurno> {
  const r = await c.db.runTransaction<SalidaDeTurno & { cerrada?: true }>(async (tx) => {
    // La bandera de salida se lee DENTRO de la transacción (además de la lectura previa de `atenderTurno`): si
    // se apaga entre las dos, la toma no se escribe. Antes de cualquier escritura.
    const [snap, fichaComercio] = await tx.getAll(c.ref, c.db.doc(`tenants/${c.tenantId}`));
    if (!personaPuedeEscribirDeFicha(fichaComercio?.data())) throw errorDeTurno('sinSalida');
    if (!snap || !snap.exists) throw errorDeTurno('noExiste');
    // Un contacto bloqueado no se toma (31/10/2026): primero se desbloquea. Antes de cualquier escritura.
    if (estaBloqueada(snap.get('bloqueada'))) throw errorDeTurno('contactoBloqueado');
    let anterior: string | undefined;
    const ultimoEntranteEn: unknown = snap.get('ultimoEntranteEn');
    const { veredicto, turno } = turnoEfectivo(snap.get('turno'), { ultimoEntranteEn }, c.ahoraMs, inactividadMsDeFicha(fichaComercio?.data()));

    if (veredicto.motivo === 'tomado' && turno !== null) {
      if (turno.tomadoPor === c.uid) { // idempotente: ya es suya; solo apaga un pase que haya quedado
        const limpiezaPropia = limpiezaDePase(snap);
        if (Object.keys(limpiezaPropia).length > 0) tx.update(c.ref, limpiezaPropia);
        return { turno };
      }
      if (reemplazarA === undefined || turno.tomadoPor !== reemplazarA) throw errorDeTurno('ocupada', { tomadoPor: turno.tomadoPor });
      // Comparar y cambiar: la pantalla vio a `reemplazarA` y sigue siendo quien la tiene. Se sigue con la
      // comprobación de la ventana y se escribe más abajo, en la misma transacción.
      anterior = turno.tomadoPor;
    }
    if (!ventanaDeMetaAbierta(ultimoEntranteEn, c.ahoraMs)) {
      // Con la ventana cerrada no se toma, pero un turno ajeno ya vencido se deja devuelto: el error
      // se lanza DESPUÉS de confirmar (lanzar adentro deshace la escritura).
      persistirVencimiento(tx, c, veredicto, turno, snap.get('turno'));
      return { turno: null, cerrada: true };
    }

    const nuevo: Turno = turnoNuevoDePersona(c);
    escribirTomaEnTransaccion(tx, c, nuevo, veredicto.motivo, anterior !== undefined ? { tomadoPorAnterior: anterior } : {});
    const limpieza = limpiezaDePase(snap);
    if (Object.keys(limpieza).length > 0) tx.update(c.ref, limpieza);
    return { turno: nuevo };
  });
  if (r.cerrada) throw errorDeTurno('ventanaCerrada');
  return { turno: r.turno };
}

export const tomarConversacion = onCall(opcionesDeTurno(process.env), (p: CallableRequest) =>
  atenderTurno('tomarConversacion', p, (c) => {
    const bruto: unknown = (p.data as Record<string, unknown> | null | undefined)?.['reemplazarA'];
    if (bruto === undefined || bruto === null) return tomar(c);
    if (typeof bruto !== 'string' || !UID_DE_PERSONA.test(bruto)) throw errorDeTurno('solicitudInvalida');
    return tomar(c, bruto);
  }));
