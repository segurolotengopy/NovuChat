/**
 * La campaña saliente ESCRIBE sus resultados en la hoja del miniCRM (columnas O a R): lo que el script manda a escribir al crear la campaña y al cerrar una tanda.
 * Contra el emulador de Firestore (proyecto `demo-*`); la hoja es un DOBLE (`escribirResultadosEnMiniCrm`): nada contra n8n, Google ni producción.
 * La escritura real por n8n se prueba en `escritura-minicrm.test.ts`. Teléfonos, ids y textos ficticios.
 */
import { describe, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';

const HOST = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8281'}`;
process.env['FIRESTORE_EMULATOR_HOST'] = HOST;
const PROYECTO = 'demo-novuchat-pruebas';
process.env['GCLOUD_PROJECT'] = PROYECTO;

const { initializeApp, getApps } = await import('firebase-admin/app');
const { getFirestore, Timestamp, FieldValue } = await import('firebase-admin/firestore');
const app = getApps().find((a) => a.name === 'campana-saliente-hoja') ?? initializeApp({ projectId: PROYECTO }, 'campana-saliente-hoja');
const db = getFirestore(app);

type Cfg = Record<string, unknown>;
const S = await import('../../../scripts/modulos/campanas/campana-saliente.mjs') as unknown as {
  SALIDA_HOJA_SIN_ESCRIBIR: number;
  analizarArgumentos: (argv: string[], env?: Record<string, string>) => { ok: boolean; codigo?: number; problemas?: string[]; cfg?: Cfg };
  ejecutar: (cfg: Cfg, deps: Record<string, unknown>) => Promise<number>;
};

const CONFIG = { porTanda: 45, porDia: 200, porReclamo: 3, ventanaDias: 60, pausaErroresPct: 10, pausaMinimoEnviados: 10, pausaNoPct: 25 };
const leerConfigCampana = (d: Record<string, unknown> | undefined) => {
  if (!d) return null;
  const claves = Object.keys(CONFIG) as Array<keyof typeof CONFIG>;
  return claves.every((k) => Number.isInteger(d[k]) && (d[k] as number) >= 1) ? Object.fromEntries(claves.map((k) => [k, d[k]])) : null;
};
const ENV_EMU = { FIRESTORE_EMULATOR_HOST: HOST };
const MAPA = fileURLToPath(new URL('../../../scripts/datos/chat-novuchat/novuchat.json', import.meta.url));
const FLUJO = fileURLToPath(new URL('../../../../Flujos/clientes/novuchat/chat-novuchat.novuchat.json', import.meta.url));
const AHORA = Date.now();
const diaLaPaz = (ms: number) => new Date(ms - 4 * 3_600_000).toISOString().slice(0, 10);
const TEL = (n: number) => `5917100${String(n).padStart(4, '0')}`;
const PLANTILLA = { nombre: 'plantilla_ficticia', idioma: 'es', categoria: 'UTILITY', estado: 'APPROVED', variables: 0, cabecera: 'ninguna', botones: 2 };
const ID = 'cmp-hoja';
const BLOQUE = {
  columnas: {
    fechaEnvio: { letra: 'O', titulo: 'Campaña: fecha de envío' }, resultado: { letra: 'P', titulo: 'Campaña: resultado' },
    fechaRespuesta: { letra: 'Q', titulo: 'Campaña: fecha de respuesta' }, nombre: { letra: 'R', titulo: 'Campaña: nombre' },
  },
  resultados: {
    si: 'Enviado: Sí, contáctenme', no: 'Enviado: No, gracias', sinRespuesta: 'Enviado: Sin respuesta', pendiente: 'Pendiente de envío', rechazado: 'No enviado: rechazado por Meta',
    noEnviado: {
      invalido: 'NE invalido', cerrada: 'NE cerrada', fechaIlegible: 'NE fechaIlegible', prueba: 'NE prueba', baja: 'NE baja', bloqueada: 'NE bloqueada', noContactar: 'NE noContactar',
      riesgo: 'NE riesgo', fueraDeVentana: 'NE fueraDeVentana', sinConversacion: 'NE sinConversacion', otraLinea: 'NE otraLinea', reciente: 'NE reciente', omitido: 'NE omitido',
    },
  },
};

let k = 0;
interface Montaje { tenant: string; numero: string; linea: string }
async function montar(telefonos: number[]): Promise<Montaje> {
  k += 1;
  const tenant = `t-hoja-${Date.now()}-${k}`;
  const numero = `5917${String(Date.now()).slice(-5)}${String(k).padStart(3, '0')}`;
  await db.doc(`rutasWhatsApp/${numero}`).set({ tenantId: tenant, estado: 'activo', plantillas: { campana: PLANTILLA } });
  await db.doc(`tenants/${tenant}/config/campanaSaliente`).set(CONFIG);
  for (const n of telefonos) await db.doc(`tenants/${tenant}/conversaciones/wa_${TEL(n)}`).set({ phoneNumberId: numero, ultimoEntranteEn: Timestamp.fromMillis(AHORA - 72 * 3_600_000) });
  return { tenant, numero, linea: numero.slice(-4) };
}
const filas = (ns: number[]) => ns.map((n) => ({ telefono: TEL(n), fecha: diaLaPaz(AHORA - 5 * 86_400_000), etapa: 'Nuevo' }));
const base = (m: Montaje, sub: string, extra: string[] = []) => [sub, '--proyecto', PROYECTO, '--tenant', m.tenant, '--linea', m.linea, ...extra];
const crearArgs = (m: Montaje, extra: string[] = []) => base(m, 'crear', ['--campana', ID, '--mapa-crm', MAPA, '--flujo-versionado', FLUJO, '--leer-minicrm', ...extra]);
const cerrarArgs = (m: Montaje, extra: string[] = []) => base(m, 'cerrar-tanda', ['--campana', ID, '--tanda', 't1', ...extra]);
const CON_HOJA = ['--aplicar', '--leer-minicrm', '--mapa-crm', MAPA, '--flujo-versionado', FLUJO];
const refC = (m: Montaje) => db.doc(`tenants/${m.tenant}/campanasSalientes/${ID}`);

type Celda = { telefono: string; fechaEnvio: string; resultado: string; fechaRespuesta: string; nombre: string };
/** Un doble de la hoja: guarda lo que el script le manda escribir. */
function hojaDoble(falla?: Error) {
  const llamadas: Array<{ celdas: Celda[]; campanaId: string }> = [];
  const escribir = vi.fn(async (a: { celdas: Celda[]; campanaId: string }) => {
    llamadas.push(a);
    if (falla) throw falla;
    return { filasEscritas: a.celdas.length, telefonosConFila: a.celdas.length, telefonosSinFila: 0 };
  });
  return { llamadas, escribir };
}
async function correr(argv: string[], o: { filasCrm?: ReturnType<typeof filas>; hoja?: ReturnType<typeof hojaDoble> | null; bloque?: unknown } = {}) {
  const r = S.analizarArgumentos(argv, ENV_EMU);
  expect(r.ok, JSON.stringify(r)).toBe(true);
  const salida: string[] = [];
  const hoja = o.hoja === undefined ? hojaDoble() : o.hoja;
  const codigo = await S.ejecutar(r.cfg as Cfg, {
    db, Timestamp, FieldValue, log: (t: string) => salida.push(t), ahoraMs: () => AHORA, leerConfigCampana,
    leerFilasDelMiniCrm: async () => o.filasCrm ?? filas([1, 2, 3, 4, 5]),
    ...(hoja === null ? {} : { escribirResultadosEnMiniCrm: hoja.escribir, bloqueCampana: 'bloque' in o ? o.bloque : BLOQUE }),
  });
  return { codigo, texto: salida.join('\n') };
}
const problemas = (argv: string[]) => {
  const r = S.analizarArgumentos(argv, ENV_EMU);
  expect(r.ok, 'tenía que rechazarse').toBe(false);
  expect(r.codigo).toBe(2);
  return (r.problemas ?? []).join(' | ');
};
const porTel = (celdas: Celda[]) => Object.fromEntries(celdas.map((c) => [c.telefono, c]));

describe('argumentos: cerrar-tanda escribe la hoja con la misma bandera que la lectura', () => {
  const m = { tenant: 't-uno', numero: 'x', linea: '1234' };
  it('con --aplicar, --leer-minicrm, --mapa-crm y --flujo-versionado pasa; sin ellos sigue como antes', () => {
    expect(S.analizarArgumentos(cerrarArgs(m, CON_HOJA), ENV_EMU).ok).toBe(true);
    expect(S.analizarArgumentos(cerrarArgs(m, CON_HOJA), ENV_EMU).cfg).toMatchObject({ leerMiniCrm: true, sub: 'cerrar-tanda' });
    expect(S.analizarArgumentos(cerrarArgs(m, ['--aplicar']), ENV_EMU).ok).toBe(true);
    expect(S.analizarArgumentos(cerrarArgs(m), ENV_EMU).ok).toBe(true);
  });
  it('NEGATIVA: --leer-minicrm con cerrar-tanda sin --aplicar, o sin mapa o sin flujo, se rechaza (nada se escribe)', () => {
    expect(problemas(cerrarArgs(m, ['--leer-minicrm', '--mapa-crm', MAPA, '--flujo-versionado', FLUJO]))).toContain('solo vale con --aplicar');
    expect(problemas(cerrarArgs(m, ['--aplicar', '--leer-minicrm', '--flujo-versionado', FLUJO]))).toContain('falta --mapa-crm');
    expect(problemas(cerrarArgs(m, ['--aplicar', '--leer-minicrm', '--mapa-crm', MAPA]))).toContain('falta --flujo-versionado');
  });
  it('NEGATIVA: el mapa y el flujo siguen sin admitirse en cerrar-tanda sin la bandera, ni la bandera en pausar o reanudar', () => {
    expect(problemas(cerrarArgs(m, ['--aplicar', '--mapa-crm', MAPA]))).toContain('no admite --mapa-crm');
    expect(problemas(base(m, 'pausar', ['--campana', ID, '--aplicar', ...CON_HOJA.slice(1)]))).toContain('no admite');
  });
  it('NEGATIVA: contra producción, escribir la hoja sin --confirmo-produccion se rechaza', () => {
    const env = { GCP_PROJECT_ID_STAGING: 'proyecto-ficticio-staging', GCP_PROJECT_ID_PROD: 'proyecto-ficticio-prod' };
    const prod = cerrarArgs(m, CON_HOJA).map((x) => (x === PROYECTO ? 'proyecto-ficticio-prod' : x));
    expect(S.analizarArgumentos(prod, env).ok).toBe(false);
    expect(S.analizarArgumentos([...prod, '--confirmo-produccion', 't-uno'], env).ok).toBe(true);
  });
  it('el código de salida de «campaña hecha, hoja no» es propio (7)', () => {
    expect(S.SALIDA_HOJA_SIN_ESCRIBIR).toBe(7);
    expect([0, 1, 2, 3, 4, 5, 6, 130]).not.toContain(7);
  });
});

describe('crear --aplicar: «Pendiente de envío» o «No enviado: motivo», y el id', () => {
  it('los destinatarios quedan Pendientes y los excluidos con el texto de SU motivo; todos con el id de la campaña', async () => {
    const m = await montar([1, 2, 3, 4]);
    await db.doc(`tenants/${m.tenant}/bajas/wa_${TEL(2)}`).set({ canal: 'x' });
    await db.doc(`tenants/${m.tenant}/conversaciones/wa_${TEL(3)}`).update({ riesgoEn: Timestamp.fromMillis(AHORA) });
    const hoja = hojaDoble();
    const r = await correr(crearArgs(m, ['--aplicar']), { filasCrm: [...filas([1, 2, 3, 4, 5]), { telefono: '70000009', fecha: '2026-11-01', etapa: 'Nuevo' }], hoja });
    expect(r.codigo, r.texto).toBe(0);
    expect(hoja.llamadas).toHaveLength(1);
    const c = porTel(hoja.llamadas[0]!.celdas);
    expect(hoja.llamadas[0]!.campanaId).toBe(ID);
    expect(c[TEL(1)]).toEqual({ telefono: TEL(1), fechaEnvio: '', resultado: 'Pendiente de envío', fechaRespuesta: '', nombre: ID });
    expect(c[TEL(4)]?.resultado).toBe('Pendiente de envío');
    expect(c[TEL(2)]?.resultado).toBe('NE baja');
    expect(c[TEL(3)]?.resultado).toBe('NE riesgo');
    expect(c[TEL(5)]?.resultado).toBe('NE sinConversacion');
    expect(c['70000009']?.resultado).toBe('NE invalido');
    expect(Object.values(c).every((x) => x.nombre === ID)).toBe(true);
    // Una celda por teléfono distinto: 2 en la lista (1 y 4), 3 excluidos con conversación o sin ella (2, 3, 5) y 1 inválido.
    expect(hoja.llamadas[0]!.celdas).toHaveLength(6);
    expect(r.texto).toContain('Hoja del miniCRM actualizada');
    expect(r.texto).not.toContain(TEL(1)); // la salida nunca trae un teléfono
  });
  it('NEGATIVA: en seco (sin --aplicar) no se escribe la hoja ni la campaña', async () => {
    const m = await montar([1, 2]);
    const hoja = hojaDoble();
    const r = await correr(base(m, 'crear', ['--campana', ID, '--mapa-crm', MAPA, '--flujo-versionado', FLUJO, '--leer-minicrm']), { filasCrm: filas([1, 2]), hoja });
    expect(r.codigo).toBe(1);
    expect(hoja.escribir).not.toHaveBeenCalled();
    expect((await refC(m).get()).exists).toBe(false);
  });
  it('NEGATIVA: sin el bloque `campanaSaliente` en el mapa no se escribe la hoja, se dice, y la campaña se crea igual', async () => {
    const m = await montar([1, 2]);
    const r = await correr(crearArgs(m, ['--aplicar']), { filasCrm: filas([1, 2]), hoja: null });
    expect(r.codigo).toBe(0);
    expect(r.texto).toContain('NO se actualizó');
    expect(r.texto).toContain('campanaSaliente');
    expect((await refC(m).get()).exists).toBe(true);
  });
  it('NEGATIVA: la prueba (--solo-prueba) no toca la hoja', async () => {
    const m = await montar([]);
    await db.doc(`tenants/${m.tenant}/config/campanaSaliente`).set({ ...CONFIG, telefonosDePrueba: [TEL(9001)] });
    const hoja = hojaDoble();
    const argv = base(m, 'crear', ['--campana', 'cmp-prueba', '--solo-prueba', '--telefono-prueba', '9001', '--aplicar']);
    const r = S.analizarArgumentos(argv, { ...ENV_EMU, TELEFONOS_DE_PRUEBA: `${TEL(9001)},${TEL(9002)}` });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const codigo = await S.ejecutar(r.cfg as Cfg, { db, Timestamp, FieldValue, log: () => {}, ahoraMs: () => AHORA, leerConfigCampana, escribirResultadosEnMiniCrm: hoja.escribir, bloqueCampana: BLOQUE });
    expect(codigo).toBe(0);
    expect(hoja.escribir).not.toHaveBeenCalled();
  });
  it('NEGATIVA: si la hoja falla, la campaña NO se revierte, sale con 7 y el aviso trae solo un código saneado (sin teléfonos ni textos del error)', async () => {
    const m = await montar([1, 2, 3]);
    const hoja = hojaDoble(Object.assign(new Error(`falló con ${TEL(1)} y https://n8n.ejemplo.invalid/clave`), { code: 'n8n-http-401' }));
    const r = await correr(crearArgs(m, ['--aplicar']), { filasCrm: filas([1, 2, 3]), hoja });
    expect(r.codigo).toBe(S.SALIDA_HOJA_SIN_ESCRIBIR);
    expect(r.texto).toContain('n8n-http-401');
    expect(r.texto).toContain('NO se revirtió');
    expect(r.texto).not.toContain(TEL(1));
    expect(r.texto).not.toContain('n8n.ejemplo.invalid');
    const c = await refC(m).get();
    expect(c.exists).toBe(true);
    expect(c.get('total')).toBe(3);
    expect((await refC(m).collection('destinatarios').get()).size).toBe(3);
  });
  it('NEGATIVA: un bloque inválido en el destino no deja escribir texto inventado: sale con 7 y la campaña queda', async () => {
    const m = await montar([1]);
    const r = await correr(crearArgs(m, ['--aplicar']), { filasCrm: filas([1]), bloque: { ...BLOQUE, resultados: { ...BLOQUE.resultados, pendiente: '' } } });
    expect(r.codigo).toBe(7);
    expect(r.texto).toContain('bloque-campana-invalido');
    expect((await refC(m).get()).exists).toBe(true);
  });
});

describe('cerrar-tanda --aplicar con la hoja: Enviado con su fecha, respuesta, rechazados y omitidos', () => {
  /** Una campaña creada, con tanda abierta y los destinatarios en el estado que el servidor les habría dejado. */
  async function campanaConTanda() {
    const m = await montar([1, 2, 3, 4, 5, 6]);
    expect((await correr(crearArgs(m, ['--aplicar']), { filasCrm: filas([1, 2, 3, 4, 5, 6]), hoja: null })).codigo).toBe(0);
    const en = Timestamp.fromMillis(Date.UTC(2026, 10, 30, 14, 5));
    const destino = (n: number) => refC(m).collection('destinatarios').doc(`wa_${TEL(n)}`);
    const mensaje = (n: number, estadoEnvio: string) => db.doc(`tenants/${m.tenant}/conversaciones/wa_${TEL(n)}/mensajes/msg-${n}`).set({ estadoEnvio });
    for (const [n, estadoEnvio] of [[1, 'aceptado'], [2, 'aceptado'], [3, 'aceptado'], [4, 'rechazado'], [5, 'incierto']] as const) {
      await destino(n).update({ estado: 'enviado', tandaId: 't1', mensajeId: `msg-${n}`, en });
      await mensaje(n, estadoEnvio);
    }
    await destino(6).update({ estado: 'omitido', motivo: 'baja', en });
    await db.doc(`tenants/${m.tenant}/conversaciones/wa_${TEL(1)}`).update({ campanaRespuesta: { campanaId: ID, respuesta: 'si', en: Timestamp.fromMillis(Date.UTC(2026, 10, 30, 18, 0)) } });
    await db.doc(`tenants/${m.tenant}/conversaciones/wa_${TEL(2)}`).update({ campanaRespuesta: { campanaId: ID, respuesta: 'no', en: Timestamp.fromMillis(Date.UTC(2026, 10, 30, 19, 0)) } });
    // La respuesta de OTRA campaña no cuenta para esta.
    await db.doc(`tenants/${m.tenant}/conversaciones/wa_${TEL(3)}`).update({ campanaRespuesta: { campanaId: 'otra-campana', respuesta: 'si', en } });
    await refC(m).update({ estado: 'enCurso', tanda: { id: 't1', cupo: 10, usados: 5 }, materializados: 5, aceptados: 3, rechazados: 1, inciertos: 1 });
    await db.doc(`rutasWhatsApp/${m.numero}`).update({ campanaSalienteEnCurso: ID });
    return m;
  }
  it('Enviado con la fecha de envío; «Sí»/«No» con la fecha de respuesta; Sin respuesta; rechazado por Meta; omitido; el incierto no se toca', async () => {
    const m = await campanaConTanda();
    const hoja = hojaDoble();
    const r = await correr(cerrarArgs(m, CON_HOJA), { hoja });
    expect(r.codigo, r.texto).toBe(0);
    expect((await refC(m).get()).get('tanda')).toBeNull();
    const c = porTel(hoja.llamadas[0]!.celdas);
    expect(c[TEL(1)]).toEqual({ telefono: TEL(1), fechaEnvio: '2026-11-30 10:05', resultado: 'Enviado: Sí, contáctenme', fechaRespuesta: '2026-11-30 14:00', nombre: ID });
    expect(c[TEL(2)]).toMatchObject({ resultado: 'Enviado: No, gracias', fechaRespuesta: '2026-11-30 15:00' });
    expect(c[TEL(3)]).toEqual({ telefono: TEL(3), fechaEnvio: '2026-11-30 10:05', resultado: 'Enviado: Sin respuesta', fechaRespuesta: '', nombre: ID });
    expect(c[TEL(4)]).toMatchObject({ resultado: 'No enviado: rechazado por Meta', fechaEnvio: '' });
    expect(c[TEL(6)]?.resultado).toBe('NE omitido');
    expect(c[TEL(5)]).toBeUndefined(); // incierto: la hoja no lo toca
    expect(r.texto).toContain('sin resolver');
    expect(r.texto).not.toContain(TEL(1));
  });
  it('NEGATIVA: sin --leer-minicrm la hoja no se escribe (y se dice); el cierre sale igual', async () => {
    const m = await campanaConTanda();
    const hoja = hojaDoble();
    const r = await correr(cerrarArgs(m, ['--aplicar']), { hoja });
    expect(r.codigo).toBe(0);
    expect(hoja.escribir).not.toHaveBeenCalled();
    expect(r.texto).toContain('NO se actualizó');
    expect((await refC(m).get()).get('tanda')).toBeNull();
  });
  it('NEGATIVA: sin el bloque en el mapa no se escribe, se dice, y la tanda queda cerrada', async () => {
    const m = await campanaConTanda();
    const r = await correr(cerrarArgs(m, CON_HOJA), { hoja: null });
    expect(r.codigo).toBe(0);
    expect(r.texto).toContain('campanaSaliente');
    expect((await refC(m).get()).get('tanda')).toBeNull();
  });
  it('NEGATIVA: si la hoja falla, la tanda queda CERRADA (no se revierte) y sale con 7', async () => {
    const m = await campanaConTanda();
    const hoja = hojaDoble(Object.assign(new Error('x'), { code: 'n8n-sin-ejecucion' }));
    const r = await correr(cerrarArgs(m, CON_HOJA), { hoja });
    expect(r.codigo).toBe(7);
    expect(r.texto).toContain('n8n-sin-ejecucion');
    const c = await refC(m).get();
    expect(c.get('tanda')).toBeNull();
    expect((c.get('tandasHechas') as unknown[]).length).toBe(1);
  });
  it('NEGATIVA: si el cierre se niega (tanda que no es la abierta), no se escribe la hoja', async () => {
    const m = await campanaConTanda();
    const hoja = hojaDoble();
    const r = await correr(base(m, 'cerrar-tanda', ['--campana', ID, '--tanda', 't9', ...CON_HOJA]), { hoja });
    expect(r.codigo).toBe(2);
    expect(hoja.escribir).not.toHaveBeenCalled();
  });
});
