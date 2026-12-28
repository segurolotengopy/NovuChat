// ZONA CENTRAL: los usuarios del negocio (invitar y quitar). Salieron de
// `index.ts` sin cambiar lógica (F2, P1); `index.ts` los reexporta.
import { Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { asignarRol } from '../core/seguridad/claims.js';
import { exigirAdminDe } from '../core/seguridad/autorizacion.js';
import { cuentaVigenteDe } from '../core/seguridad/vigencia.js';
import { ID_TENANT, auditar, db, texto } from './comunes.js';
import { decidirSobreTitular, titularDe } from './titular.js';

// ---------------------------------------------------------------------------
// USUARIOS DEL NEGOCIO
// ---------------------------------------------------------------------------
/**
 * `exigirAdminDe` confía en el token, que vale hasta una hora después de que quitan a la persona. Aquí se comprueba
 * contra Auth que la cuenta sigue siendo administradora de ESE negocio y que la sesión no es anterior a la revocación.
 */
const exigirCuentaVigente = async (peticion: CallableRequest, uid: string, tenantId: string): Promise<void> => {
  if (!(await cuentaVigenteDe(uid, Number(peticion.auth?.token?.['auth_time']), 'admin', tenantId))) {
    throw new HttpsError('permission-denied', 'Solo el administrador del negocio.');
  }
};

export const invitarUsuario = onCall(async (peticion) => {
  const datos = peticion.data as Record<string, unknown>;
  const tenantId = texto(datos['tenantId'], 60);
  if (!ID_TENANT.test(tenantId)) throw new HttpsError('invalid-argument', 'Identificador inválido.');
  const uid = exigirAdminDe(peticion, tenantId);
  await exigirCuentaVigente(peticion, uid, tenantId);

  const correo = texto(datos['correo'], 254).toLowerCase();
  const rol = datos['rol'] === 'admin' ? 'admin' : 'oper';
  // Un administrador de negocio NO puede crear roles de plataforma ni de
  // servicio: la lista de roles asignables está cerrada acá arriba.
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) {
    throw new HttpsError('invalid-argument', 'Correo inválido.');
  }

  const destino = await getAuth().getUserByEmail(correo).catch(() => null);
  if (!destino) throw new HttpsError('failed-precondition', 'La persona debe ingresar una vez primero.');
  // Nadie cambia su propio rol (ni siquiera a uno igual): va antes de leer el titular, escribir la ficha, asignar o auditar.
  if (destino.uid === uid) throw new HttpsError('failed-precondition', MOTIVO_PROPIO_ROL);

  // El panel exige `email_verified` en las reglas, así que un administrador de
  // comercio sin verificar no ve nada aunque tenga el claim. Se avisa acá para
  // que quien invita entienda por qué la persona "entra pero no ve".
  const verificado = destino.emailVerified;

  // El titular de la cuenta no se degrada desde la consola (solo NovuChat lo cambia).
  // Va antes de escribir la ficha o los claims.
  const motivo = decidirSobreTitular({ accion: 'invitar', destino: destino.uid, titular: await titularDe(tenantId), rol });
  if (motivo) throw new HttpsError('failed-precondition', motivo);

  await db().doc(`tenants/${tenantId}/miembros/${destino.uid}`).set({
    correo, rol, estado: verificado ? 'activo' : 'pendiente_verificacion',
    desde: Timestamp.now(), invitadoPor: uid,
  });
  // `asignarRol` rechaza la asignación si la cuenta no es de contraseña pura.
  await asignarRol(destino.uid, tenantId, rol);
  await auditar(tenantId, 'invitar_usuario', uid, { destino: destino.uid, rol, verificado });
  return { ok: true, verificado };
});

/**
 * GANCHO AL QUITAR A UN USUARIO (03/11/2026): lo que otra zona necesita hacer con quien sale del negocio. Central no
 * importa módulos, así que lo recibe armado de `ganchos.ts` (patrón de `aprobarTerminoProducto`). Hoy lo usa el miniCRM
 * para revocar la edición de la hoja. NO debe lanzar: si no puede completar su parte lo deja anotado (el del miniCRM
 * deja `revocado_pendiente`).
 */
export type GanchoAlQuitarUsuario = (tenantId: string, uidDestino: string, quien: string) => Promise<void>;

export const MOTIVO_A_SI_MISMO = 'No puede quitar su propio acceso a este negocio. Si necesita dejarlo, pídaselo a otra persona con rol de administrador o a NovuChat desde «Reclamos».';
export const MOTIVO_PROPIO_ROL = 'No puede cambiar su propio rol en este negocio. Si necesita otro rol, pídaselo a otra persona con rol de administrador o a NovuChat desde «Reclamos».';

export const crearQuitarUsuario = (gancho?: GanchoAlQuitarUsuario) => onCall(async (peticion) => {
  const datos = peticion.data as Record<string, unknown>;
  const tenantId = texto(datos['tenantId'], 60);
  if (!ID_TENANT.test(tenantId)) throw new HttpsError('invalid-argument', 'Identificador inválido.');
  const uid = exigirAdminDe(peticion, tenantId);
  const destino = texto(datos['uid'], 128);
  if (!destino) throw new HttpsError('invalid-argument', 'Falta el usuario.');
  // La forma de un uid de Firebase Auth: sin barras ni nada que cambie la ruta del documento.
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(destino)) throw new HttpsError('invalid-argument', 'Usuario inválido.');
  // Un administrador no se quita a sí mismo (relevo de la consola §2, 20/12/2026): la pantalla ya no lo ofrecía
  // (`puedeQuitar`), pero el límite vive aquí. Va antes de leer la ficha, borrar, revocar o auditar nada.
  if (destino === uid) throw new HttpsError('failed-precondition', MOTIVO_A_SI_MISMO);
  await exigirCuentaVigente(peticion, uid, tenantId);

  // Solo se quita a un MIEMBRO de este negocio. Sin esta comprobación, un administrador de A
  // que conociera el uid de alguien de B (o del propietario) le revocaba todas las sesiones
  // y le subía la versión de sus claims: una empresa tocaba a un usuario de otra. La ficha
  // se borra con precondición de existencia (atómica) antes de revocar nada, y se audita
  // solo después.
  // El titular de la cuenta no se quita (ni lo hace él mismo): se decide ANTES de borrar la
  // ficha, revocar o auditar nada.
  const motivo = decidirSobreTitular({ accion: 'quitar', destino, titular: await titularDe(tenantId) });
  if (motivo) throw new HttpsError('failed-precondition', motivo);
  const fichaMiembro = db().doc(`tenants/${tenantId}/miembros/${destino}`);
  try {
    await fichaMiembro.delete({ exists: true });
  } catch (e) {
    // NOT_FOUND de Firestore (código gRPC 5): la ficha no existía.
    if ((e as { code?: unknown }).code === 5) {
      throw new HttpsError('not-found', 'Ese usuario no es miembro del negocio.');
    }
    throw e;
  }
  // Revocación inmediata: sin esto el usuario retirado sigue leyendo hasta una
  // hora, que es lo que dura su ID token.
  await asignarRol(destino, tenantId, null, { revocarSesiones: true });
  if (gancho) await gancho(tenantId, destino, uid);
  await auditar(tenantId, 'quitar_usuario', uid, { destino });
  return { ok: true };
});

/** La versión sin gancho: la que usan las pruebas de siempre. El despliegue exporta la de `ganchos.ts`. */
export const quitarUsuario = crearQuitarUsuario();
