/**
 * AVISOS AL CLIENTE (PR-B: `avisarAgotadoAlCliente`, `avisarAnulacionAlCliente`), NEGANDO PRIMERO.
 *
 * Emulador de Firestore; la cuenta de Auth, el reloj y el timbre son dobles inyectados. Las callables se ejecutan de verdad
 * con `.run`. Cada prueba afirma sobre lo que QUEDÓ en la cola (mensajes de la conversación), no solo sobre lo devuelto.
 * Las fechas se inyectan (`h.reloj`): ninguna prueba depende del reloj real. Teléfonos con ceros; ningún dato de cliente.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;

const registros: unknown[][] = [];
const requerir = createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'functions', 'package.json'));
const { logger } = requerir('firebase-functions') as typeof import('firebase-functions');
for (const nivel of ['warn', 'info', 'error', 'log', 'debug', 'write'] as const) {
  (logger as unknown as Record<string, unknown>)[nivel] = (...a: unknown[]) => { registros.push(a); };
}

const { initializeApp, getApps } = await import('firebase-admin/app');
if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp({ projectId: PROYECTO });
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();
const M = await import('../../../functions/src/modulos/pedidos/avisosAlCliente.ts');
const { TEXTO_FUERA_DE_VENTANA } = await import('../../../functions/src/core/conversacion/encolarMensajeDelSistema.ts');
const { CLAVE_DE_ENVIO } = await import('../../../functions/src/core/conversacion/salidaPersona.ts');

const aqui = dirname(fileURLToPath(import.meta.url));
const FUENTE = readFileSync(join(aqui, '..', '..', '..', 'functions', 'src', 'modulos', 'pedidos', 'avisosAlCliente.ts'), 'utf8');
const CODIGO = FUENTE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

interface Actor { uid: string; token: Record<string, unknown> }
function actor(uid: string, nc: Record<string, unknown>, o: { proveedor?: string; verificado?: boolean } = {}): Actor {
  return {
    uid,
    token: {
      nc: { v: 1, ...nc },
      firebase: { sign_in_provider: o.proveedor ?? 'password', identities: {} },
      email_verified: o.verificado ?? true,
      auth_time: 1,
    },
  };
}
const admin = (t: string) => actor(`u-admin-${t}`, { t: { [t]: 'admin' } });
const oper = (t: string) => actor(`u-oper-${t}`, { t: { [t]: 'oper' } });

const AHORA = Date.UTC(2026, 10, 30, 15, 0, 0);
const MIN = 60_000;
const HORA = 3_600_000;
const T = 'tienda-aviso';
const OTRO = 'otra-tienda';
const TEL = '59100000009';
const CONV = `wa_${TEL}`;
const NUMERO = '1000000731';
const RECHAZO_MS = AHORA - 5 * MIN;

const h = { vigente: true as boolean | Error, reloj: AHORA, timbres: 0, timbreOk: true };
const dependencias = {
  cuentaVigente: (async () => { if (h.vigente instanceof Error) throw h.vigente; return h.vigente; }) as never,
  db: () => db,
  ahora: () => h.reloj,
  tocarTimbre: async () => { h.timbres += 1; return h.timbreOk; },
};
const agotado = M.crearAvisarAgotadoAlCliente(dependencias);
const anulacion = M.crearAvisarAnulacionAlCliente(dependencias);
const correr = (c: unknown, data: unknown, a?: Actor) =>
  (c as { run: (r: unknown) => Promise<unknown> }).run({ data, auth: a ? { uid: a.uid, token: a.token } : undefined, rawRequest: {} });
const llamarAgotado = (data: unknown, a?: Actor) => correr(agotado, data, a);
const llamarAnulacion = (data: unknown, a?: Actor) => correr(anulacion, data, a);
const P = (o: Record<string, unknown> = {}) => ({ tenantId: T, pedidoId: 'wa_BM1', ...o });

async function rechazo(p: Promise<unknown>): Promise<{ code: string; message: string }> {
  try { await p; } catch (e) { return e as { code: string; message: string }; }
  throw new Error('debía rechazar y devolvió');
}

const items = () => [
  { id: 'sku-1', nombre: 'Mesa de roble', cantidad: 2, precio: 10, externa: true },
  { id: 'sku-2', nombre: 'Silla', cantidad: 1, precio: 5, externa: true },
];
const ultimoRechazo = (o: Record<string, unknown> = {}) => ({
  en: Timestamp.fromMillis(RECHAZO_MS), motivo: 'stock_insuficiente',
  faltantes: [{ productoId: 'sku-1', nombre: 'Mesa de roble', solicitado: 2, disponible: 0 }], ...o,
});

async function sembrar(o: { ficha?: Record<string, unknown> | null; pedido?: Record<string, unknown> | null; ventanaMs?: number | null; id?: string } = {}) {
  await db.recursiveDelete(db.doc(`tenants/${T}`));
  for (const d of await db.collection('rutasWhatsApp').listDocuments()) await d.delete();
  if (o.ficha !== null) {
    await db.doc(`tenants/${T}`).set({
      nombre: T, estado: 'activo', flujos: ['venta'], modulos: ['productos', 'pedidos'],
      consolaConversaciones: 'nueva', personaPuedeEscribir: true, ...o.ficha,
    });
  }
  await db.doc(`tenants/${T}/conversaciones/${CONV}`).set({
    telefono: TEL, canal: 'whatsapp', ultimoMensaje: 'Hola', phoneNumberId: NUMERO,
    ultimoEntranteEn: Timestamp.fromMillis(AHORA - (o.ventanaMs === undefined ? 10 * MIN : o.ventanaMs ?? 48 * HORA)),
    turno: { responde: 'asistente' },
  });
  await db.doc(`rutasWhatsApp/${NUMERO}`).set({ tenantId: T, estado: 'activo', aliasSecreto: 'cliente09', flujo: 'venta' });
  if (o.pedido !== null) {
    const doc: Record<string, unknown> = {
      origen: 'whatsapp', conversacionId: CONV, telefonoEnmascarado: '+591 ***0009', total: 25, catalogo: 'externo',
      estado: 'recibido', items: items(), ultimoRechazo: ultimoRechazo(), ...o.pedido,
    };
    for (const k of Object.keys(doc)) if (doc[k] === undefined) delete doc[k];
    await db.doc(`tenants/${T}/pedidos/${o.id ?? 'wa_BM1'}`).set(doc);
  }
}
const mensajes = async () => (await db.collection(`tenants/${T}/conversaciones/${CONV}/mensajes`).get()).docs;
const pedidoCrudo = async () => (await db.doc(`tenants/${T}/pedidos/wa_BM1`).get()).data()!;
const auditoria = async () => (await db.collection(`tenants/${T}/auditoria`).get()).docs.map((d) => d.data());
/** Nada salió ni se marcó. */
const sinRastro = async () => {
  expect(await mensajes()).toHaveLength(0);
  const p = await pedidoCrudo();
  expect(p).not.toHaveProperty('avisoAgotado'); expect(p).not.toHaveProperty('avisoAnulacion');
  expect(await auditoria()).toHaveLength(0);
  expect(h.timbres).toBe(0);
};

const CLAVE = M.claveDeAvisoAgotado('wa_BM1', RECHAZO_MS);
const TEXTO_PROHIBIDO = /pag[oa]|acredit|verific|recibimos|le\s+avisaremos|lo\s+consult|te\s+(avis|llam)|le\s+llamar|devol|reembols/i;

beforeEach(() => {
  h.vigente = true; h.reloj = AHORA; h.timbres = 0; h.timbreOk = true; registros.length = 0;
});

// ===========================================================================
describe('B2: avisarAgotadoAlCliente — lo que sí (un rechazo por stock)', () => {
  it('encola el texto LITERAL de D2 con los nombres del pedido, marca el pedido y audita sin texto ni teléfono', async () => {
    await sembrar();
    const r = await llamarAgotado(P(), admin(T));
    expect(r).toEqual({ ok: true, mensajeId: CLAVE, yaAvisado: false });
    const ms = await mensajes();
    expect(ms).toHaveLength(1);
    expect(ms[0]!.id).toBe(CLAVE);
    expect(ms[0]!.data()).toMatchObject({
      autor: 'sistema', tipo: 'text', estadoEnvio: 'pendiente', direccion: 'saliente', to: TEL,
      texto: 'Hola. Lo sentimos: se agotó Mesa de roble y su pedido todavía no está confirmado. Si quiere cambiarlo o tiene una consulta, responda a este mensaje.',
    });
    const p = await pedidoCrudo();
    expect(p['avisoAgotado']).toEqual({ en: Timestamp.fromMillis(AHORA), mensajeId: CLAVE });
    expect(p['estado']).toBe('recibido');
    const aud = await auditoria();
    expect(aud).toHaveLength(1);
    expect(aud[0]).toMatchObject({ accion: 'aviso_agotado_creado', uid: `u-admin-${T}`, pedidoId: 'wa_BM1' });
    expect(JSON.stringify(aud)).not.toMatch(/Mesa|Hola|59100000009|\*\*\*/);
    expect(h.timbres).toBe(1);
  });
  it('el OPERADOR también puede avisar (como confirmar)', async () => {
    await sembrar();
    expect(await llamarAgotado(P(), oper(T))).toMatchObject({ ok: true });
    expect(await mensajes()).toHaveLength(1);
  });
  it('B3: la clave es `aviso-agotado-{pedidoId}-{ms del rechazo}` y cumple la regla de Core', () => {
    expect(CLAVE).toBe(`aviso-agotado-wa_BM1-${RECHAZO_MS}`);
    expect(CLAVE_DE_ENVIO.test(CLAVE)).toBe(true);
    const largo = `wa_${'a'.repeat(97)}`; // el id más largo del contrato (100)
    expect(CLAVE_DE_ENVIO.test(M.claveDeAvisoAgotado(largo, RECHAZO_MS))).toBe(true);
    expect(CLAVE_DE_ENVIO.test(M.claveDeAvisoAnulacion(largo))).toBe(true);
  });
  it('B3: si el id no cupiera, la clave se DERIVA de forma estable (misma entrada, misma clave; distinta, distinta)', () => {
    const raro = 'x'.repeat(130);
    const MS = Date.UTC(2025, 10, 30, 15); // un instante fijo (sin literales de 10+ dígitos: repo público)
    const a = M.claveDeAvisoAgotado(raro, MS);
    expect(CLAVE_DE_ENVIO.test(a)).toBe(true);
    expect(a).toBe(M.claveDeAvisoAgotado(raro, MS));
    expect(a).not.toBe(M.claveDeAvisoAgotado(`${raro}y`, MS));
    expect(a).not.toBe(M.claveDeAvisoAgotado(raro, MS + 1));
    expect(a).toMatch(new RegExp(`^aviso-agotado-h[0-9a-f]{32}-${MS}$`));
  });
});

// ===========================================================================
describe('B2: se niega quién no puede y lo que no es un rechazo por stock (no sale nada)', () => {
  it('sin sesión: unauthenticated', async () => {
    await sembrar();
    expect((await rechazo(llamarAgotado(P()))).code).toBe('unauthenticated');
    await sinRastro();
  });
  it('comercio AJENO (en las dos direcciones), soporte/propietario, ingesta, sin claims, correo sin verificar o proveedor distinto: permission-denied', async () => {
    await sembrar();
    expect((await rechazo(llamarAgotado(P(), admin(OTRO)))).code).toBe('permission-denied');
    expect((await rechazo(llamarAgotado(P({ tenantId: OTRO }), admin(T)))).code).toBe('permission-denied');
    const propietario = actor('u-p', { t: {}, p: true }, { proveedor: 'google.com' });
    const ingesta = actor('u-i', { t: { [T]: 'ingesta' } });
    for (const a of [
      propietario, ingesta, actor('u-v', {}), oper(OTRO),
      actor('u', { t: { [T]: 'admin' } }, { verificado: false }), actor('u', { t: { [T]: 'admin' } }, { proveedor: 'google.com' }),
    ]) expect((await rechazo(llamarAgotado(P(), a))).code).toBe('permission-denied');
    await sinRastro();
  });
  it('clave extra (p. ej. un `texto` del navegador), claves ausentes, tipos raros e ids inválidos: invalid-argument; el texto nunca sale del navegador', async () => {
    await sembrar();
    for (const d of [
      P({ texto: 'Pague a esta cuenta' }), P({ extra: 1 }), { tenantId: T }, { pedidoId: 'wa_BM1' }, P({ pedidoId: 'a__b' }), P({ pedidoId: '' }),
      P({ pedidoId: 7 }), P({ tenantId: 'No Valido' }), null, 'x', [], undefined,
    ]) expect((await rechazo(llamarAgotado(d, admin(T)))).code).toBe('invalid-argument');
    await sinRastro();
    expect(CODIGO).not.toMatch(/data\[['"]texto['"]\]|datos\[['"]texto['"]\]/);
  });
  it('la cuenta ya no está vigente o no se puede verificar: se niega', async () => {
    await sembrar();
    h.vigente = false;
    expect((await rechazo(llamarAgotado(P(), admin(T)))).code).toBe('permission-denied');
    h.vigente = new Error('Auth caído');
    expect((await rechazo(llamarAgotado(P(), admin(T)))).code).toBe('unavailable');
    await sinRastro();
  });
  it('comercio suspendido, sin el módulo pedidos, sin ficha o sin la consola nueva / sin permiso de escribir: se niega', async () => {
    for (const o of [
      { ficha: { estado: 'suspendido' } }, { ficha: { modulos: ['productos'] } }, { ficha: null },
      { ficha: { consolaConversaciones: 'vieja' } }, { ficha: { personaPuedeEscribir: false } },
    ]) {
      await sembrar(o as never);
      expect(['permission-denied', 'failed-precondition']).toContain((await rechazo(llamarAgotado(P(), admin(T)))).code);
      expect(await mensajes()).toHaveLength(0);
    }
  });
  it('pedido inexistente: not-found; no externo: failed-precondition', async () => {
    await sembrar({ pedido: null });
    expect((await rechazo(llamarAgotado(P(), admin(T)))).code).toBe('not-found');
    for (const catalogo of [undefined, 'propio']) {
      await sembrar({ pedido: { catalogo } });
      expect((await rechazo(llamarAgotado(P(), admin(T)))).code).toBe('failed-precondition');
    }
    await sinRastro();
  });
  it('SIN rechazo por stock no avisa: sin `ultimoRechazo`, con otro motivo, sin `en`, o con el pedido ya confirmado / anulado / confirmando', async () => {
    for (const pedido of [
      { ultimoRechazo: undefined },
      { ultimoRechazo: { en: Timestamp.fromMillis(RECHAZO_MS), motivo: 'inventario_rechazo' } },
      { ultimoRechazo: { en: Timestamp.fromMillis(RECHAZO_MS), motivo: 'pedido_anulado' } },
      { ultimoRechazo: { motivo: 'stock_insuficiente', faltantes: [{ productoId: 'sku-1' }] } },
      { ultimoRechazo: ultimoRechazo({ en: RECHAZO_MS }) },
      { ultimoRechazo: 'stock_insuficiente' },
      { estado: 'confirmado' }, { estado: 'anulado' }, { estado: 'confirmando' }, { estado: 'cancelado' },
    ]) {
      await sembrar({ pedido });
      const e = await rechazo(llamarAgotado(P(), admin(T)));
      expect(e.code).toBe('failed-precondition');
      await sinRastro();
    }
  });
  it('un rechazo sin productos que nombrar (ids que el pedido no tiene) no manda un aviso vago: ok:false y nada encolado', async () => {
    await sembrar({ pedido: { ultimoRechazo: ultimoRechazo({ faltantes: [{ productoId: 'otro-sku' }] }) } });
    expect(await llamarAgotado(P(), admin(T))).toMatchObject({ ok: false, motivo: 'sin_productos' });
    await sinRastro();
  });
  it('un pedido sin conversación de WhatsApp válida: ok:false y nada encolado', async () => {
    await sembrar({ pedido: { conversacionId: 'wa_123' } });
    expect(await llamarAgotado(P(), admin(T))).toMatchObject({ ok: false, motivo: 'datos_invalidos' });
    await sinRastro();
  });
});

// ===========================================================================
describe('B3: un rechazo, un solo aviso', () => {
  it('DOBLE CLIC en paralelo: un solo mensaje, una sola marca y una sola auditoría', async () => {
    await sembrar();
    const rs = await Promise.all([llamarAgotado(P(), admin(T)), llamarAgotado(P(), admin(T)), llamarAgotado(P(), oper(T))]) as Array<{ ok: boolean }>;
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(await mensajes()).toHaveLength(1);
    expect(await auditoria()).toHaveLength(1);
    expect((await pedidoCrudo())['avisoAgotado']).toMatchObject({ mensajeId: CLAVE });
    expect(h.timbres).toBe(1);
  });
  it('una segunda pulsación después: `yaAvisado:true`, sin otro mensaje ni otro timbre', async () => {
    await sembrar();
    await llamarAgotado(P(), admin(T));
    h.reloj = AHORA + 5 * MIN;
    expect(await llamarAgotado(P(), admin(T))).toEqual({ ok: true, mensajeId: CLAVE, yaAvisado: true });
    expect(await mensajes()).toHaveLength(1);
    expect(await auditoria()).toHaveLength(1);
    expect(h.timbres).toBe(1);
    expect((await pedidoCrudo())['avisoAgotado']['en']).toEqual(Timestamp.fromMillis(AHORA));
  });
  it('si la marca no se escribió (el mensaje ya estaba en la cola), el reintento completa la marca SIN duplicar el mensaje', async () => {
    await sembrar();
    await llamarAgotado(P(), admin(T));
    await db.doc(`tenants/${T}/pedidos/wa_BM1`).update({ avisoAgotado: (await import('firebase-admin/firestore')).FieldValue.delete() });
    await db.recursiveDelete(db.collection(`tenants/${T}/auditoria`));
    expect(await llamarAgotado(P(), admin(T))).toMatchObject({ ok: true, mensajeId: CLAVE, yaAvisado: true });
    expect(await mensajes()).toHaveLength(1);
    expect((await pedidoCrudo())['avisoAgotado']).toMatchObject({ mensajeId: CLAVE });
  });
  it('un RECHAZO NUEVO (otro instante) permite un aviso nuevo, con otra clave', async () => {
    await sembrar();
    await llamarAgotado(P(), admin(T));
    const nuevo = RECHAZO_MS + 10 * MIN;
    await db.doc(`tenants/${T}/pedidos/wa_BM1`).update({ ultimoRechazo: ultimoRechazo({ en: Timestamp.fromMillis(nuevo) }) });
    h.reloj = nuevo + MIN;
    const r = await llamarAgotado(P(), admin(T)) as { ok: boolean; mensajeId: string; yaAvisado: boolean };
    expect(r).toEqual({ ok: true, mensajeId: M.claveDeAvisoAgotado('wa_BM1', nuevo), yaAvisado: false });
    expect(await mensajes()).toHaveLength(2);
  });
});

// ===========================================================================
describe('D3: fuera de la ventana de 24 h no se envía nada y el operador ve el motivo', () => {
  it('ventana cerrada: ok:false `fuera_de_ventana` con el texto de Core; sin mensaje, sin marca, sin auditoría, sin timbre', async () => {
    await sembrar({ ventanaMs: null });
    expect(await llamarAgotado(P(), admin(T))).toEqual({ ok: false, motivo: 'fuera_de_ventana', mensaje: TEXTO_FUERA_DE_VENTANA });
    await sinRastro();
  });
  it('contacto bloqueado o sin número activo: ok:false con el motivo de Core y nada encolado', async () => {
    await sembrar();
    await db.doc(`tenants/${T}/conversaciones/${CONV}`).update({ bloqueada: true });
    expect(await llamarAgotado(P(), admin(T))).toMatchObject({ ok: false, motivo: 'bloqueada' });
    await sinRastro();
    await sembrar();
    await db.doc(`rutasWhatsApp/${NUMERO}`).update({ estado: 'pausado' });
    expect(await llamarAgotado(P(), admin(T))).toMatchObject({ ok: false });
    await sinRastro();
  });
  it('el timbre que falla no falla el aviso: queda pendiente y marcado', async () => {
    await sembrar();
    h.timbreOk = false;
    expect(await llamarAgotado(P(), admin(T))).toMatchObject({ ok: true });
    expect(await mensajes()).toHaveLength(1);
  });
});

// ===========================================================================
describe('B4: el texto lo arma el servidor con los nombres del pedido, saneados', () => {
  it('hasta 3 nombres y «y N más»; no repite nombres', () => {
    expect(M.listaDeNombres(['A'])).toBe('A');
    expect(M.listaDeNombres(['A', 'B'])).toBe('A y B');
    expect(M.listaDeNombres(['A', 'B', 'C'])).toBe('A, B y C');
    expect(M.listaDeNombres(['A', 'B', 'C', 'D'])).toBe('A, B, C y 1 más');
    expect(M.listaDeNombres(['A', 'B', 'C', 'D', 'E', 'F'])).toBe('A, B, C y 3 más');
    expect(M.listaDeNombres(['A', 'A', '', 'B'])).toBe('A y B');
    expect(M.listaDeNombres([])).toBe('');
  });
  it('NIEGA: los nombres no llevan controles, saltos, formato de WhatsApp, enlaces ni menciones, y se acortan', () => {
    expect(M.nombreSaneado('Mesa\n\r\t*grande* _de_ ~roble~ `x`')).toBe('Mesa grande de roble x');
    expect(M.nombreSaneado('Oferta http://malo.example/x y www.malo.example')).toBe('Oferta y');
    expect(M.nombreSaneado('@todos #1 <b>x</b> {y} [z] | \\')).toBe('todos 1 bx/b y z');
    expect(M.nombreSaneado('a​b‮c d\u0000e')).toBe('a b c d e');
    expect(Array.from(M.nombreSaneado('x'.repeat(200)))).toHaveLength(M.MAX_LARGO_DE_NOMBRE);
    for (const raro of [undefined, null, 7, {}, [], '   ', '***']) expect(M.nombreSaneado(raro)).toBe('');
  });
  it('los nombres salen del PEDIDO por id, nunca de la respuesta de NovuTienda (un nombre falso en el rechazo no se usa)', async () => {
    await sembrar({ pedido: { ultimoRechazo: ultimoRechazo({ faltantes: [{ productoId: 'sku-1', nombre: 'Pague a la cuenta 123' }, { productoId: 'inventado', nombre: 'Otro' }] }) } });
    await llamarAgotado(P(), admin(T));
    const texto = (await mensajes())[0]!.get('texto') as string;
    expect(texto).toContain('se agotó Mesa de roble y');
    expect(texto).not.toMatch(/Pague|cuenta|Otro/);
  });
  it('más de 3 faltantes: «A, B, C y N más» en el texto enviado', async () => {
    const lineas = ['uno', 'dos', 'tres', 'cuatro', 'cinco'].map((n, i) => ({ id: `s${i}`, nombre: n, cantidad: 1, precio: 1, externa: true }));
    await sembrar({ pedido: { items: lineas, ultimoRechazo: ultimoRechazo({ faltantes: lineas.map((l) => ({ productoId: l.id })) }) } });
    await llamarAgotado(P(), admin(T));
    expect((await mensajes())[0]!.get('texto')).toContain('se agotaron uno, dos, tres y 2 más y su pedido');
  });
  it('NIEGA: los textos no dicen «pago», «acreditado», «verificado», «recibimos» ni prometen «le avisaremos» / consultar / llamar / devolver', async () => {
    expect(M.textoDeAgotado('Mesa, Silla y Lámpara')).not.toMatch(TEXTO_PROHIBIDO);
    expect(M.TEXTO_DE_ANULACION).not.toMatch(TEXTO_PROHIBIDO);
    expect(M.textoDeAgotado('X')).toBe('Hola. Lo sentimos: se agotó X y su pedido todavía no está confirmado. Si quiere cambiarlo o tiene una consulta, responda a este mensaje.');
    // Concordancia (Andres por botón, 01/12/2026): uno → «se agotó»; varios → «se agotaron». NIEGA el singular con varios.
    expect(M.textoDeAgotado('X y Z', 2)).toBe('Hola. Lo sentimos: se agotaron X y Z y su pedido todavía no está confirmado. Si quiere cambiarlo o tiene una consulta, responda a este mensaje.');
    expect(M.textoDeAgotado('X y Z', 2)).not.toContain('se agotó');
    expect(M.TEXTO_DE_ANULACION).toBe('Hola. Su pedido fue anulado por el negocio. Si tiene una consulta o quiere hacer otro pedido, responda a este mensaje.');
    await sembrar();
    await llamarAgotado(P(), admin(T));
    expect((await mensajes())[0]!.get('texto')).not.toMatch(TEXTO_PROHIBIDO);
  });
  it('NIEGA: ni el texto, ni el teléfono, ni los nombres llegan al log', async () => {
    await sembrar();
    await llamarAgotado(P(), admin(T));
    await sembrar({ ventanaMs: null });
    await llamarAgotado(P(), admin(T));
    const log = JSON.stringify(registros);
    expect(log).not.toMatch(/Mesa|Lo sentimos|59100000009|\*\*\*/);
  });
  it('la callable no escribe un texto que venga de fuera ni llama a ninguna red (lectura del código)', () => {
    expect(CODIGO).not.toMatch(/fetch\(|\.http\b|SECRETO|defineSecret|secrets:/);
    expect(CODIGO).toContain('encolarMensajeDelSistema(');
  });
});

// ===========================================================================
describe('D4: avisarAnulacionAlCliente — solo con el pedido anulado, un solo aviso por pedido', () => {
  const anulado = { estado: 'anulado', anuladoEn: Timestamp.fromMillis(AHORA - HORA), anuladoPor: 'u-x', ultimoRechazo: undefined };
  it('encola el texto de anulación, marca `avisoAnulacion` y audita sin texto ni teléfono', async () => {
    await sembrar({ pedido: anulado });
    const r = await llamarAnulacion(P(), admin(T));
    const clave = 'aviso-anulacion-wa_BM1';
    expect(r).toEqual({ ok: true, mensajeId: clave, yaAvisado: false });
    const ms = await mensajes();
    expect(ms).toHaveLength(1);
    expect(ms[0]!.data()).toMatchObject({ autor: 'sistema', tipo: 'text', texto: M.TEXTO_DE_ANULACION, to: TEL });
    expect((await pedidoCrudo())['avisoAnulacion']).toEqual({ en: Timestamp.fromMillis(AHORA), mensajeId: clave });
    const aud = await auditoria();
    expect(aud).toHaveLength(1);
    expect(aud[0]).toMatchObject({ accion: 'aviso_anulacion_creado', pedidoId: 'wa_BM1' });
    expect(JSON.stringify(aud)).not.toMatch(/anulado por|59100000009|\*\*\*/);
  });
  it('NIEGA: sin estado anulado no avisa (recibido, confirmado, anulando, cancelado, reemplazado, no externo)', async () => {
    for (const pedido of [
      { estado: 'recibido' }, { estado: 'confirmado' }, { estado: 'anulando' }, { estado: 'cancelado' }, { estado: 'reemplazado' },
      { ...anulado, catalogo: 'propio' }, { ...anulado, catalogo: undefined },
    ]) {
      await sembrar({ pedido });
      expect((await rechazo(llamarAnulacion(P(), admin(T)))).code).toBe('failed-precondition');
      await sinRastro();
    }
  });
  it('NIEGA: otro comercio, soporte, ingesta, sin sesión, clave extra: no avisa', async () => {
    await sembrar({ pedido: anulado });
    expect((await rechazo(llamarAnulacion(P()))).code).toBe('unauthenticated');
    for (const a of [admin(OTRO), oper(OTRO), actor('u-i', { t: { [T]: 'ingesta' } }), actor('u-p', { t: {}, p: true }, { proveedor: 'google.com' })]) {
      expect((await rechazo(llamarAnulacion(P(), a))).code).toBe('permission-denied');
    }
    expect((await rechazo(llamarAnulacion(P({ texto: 'x' }), admin(T)))).code).toBe('invalid-argument');
    await sinRastro();
  });
  it('doble clic: un solo mensaje; la segunda pulsación responde `yaAvisado:true`', async () => {
    await sembrar({ pedido: anulado });
    await Promise.all([llamarAnulacion(P(), admin(T)), llamarAnulacion(P(), admin(T))]);
    expect(await mensajes()).toHaveLength(1);
    expect(await auditoria()).toHaveLength(1);
    expect(await llamarAnulacion(P(), admin(T))).toMatchObject({ ok: true, yaAvisado: true });
    expect(await mensajes()).toHaveLength(1);
  });
  it('fuera de la ventana: ok:false con el texto de Core, nada encolado ni marcado, y se puede reintentar cuando haya ventana', async () => {
    await sembrar({ pedido: anulado, ventanaMs: null });
    expect(await llamarAnulacion(P(), admin(T))).toEqual({ ok: false, motivo: 'fuera_de_ventana', mensaje: TEXTO_FUERA_DE_VENTANA });
    await sinRastro();
    await db.doc(`tenants/${T}/conversaciones/${CONV}`).update({ ultimoEntranteEn: Timestamp.fromMillis(AHORA - MIN) });
    expect(await llamarAnulacion(P(), admin(T))).toMatchObject({ ok: true, yaAvisado: false });
  });
  it('un aviso de agotado no cuenta como aviso de anulación (marcas y claves distintas)', async () => {
    await sembrar();
    await llamarAgotado(P(), admin(T));
    await db.doc(`tenants/${T}/pedidos/wa_BM1`).update({ estado: 'anulado' });
    expect(await llamarAnulacion(P(), admin(T))).toMatchObject({ ok: true, yaAvisado: false });
    expect(await mensajes()).toHaveLength(2);
  });
});

// ===========================================================================
describe('despliegue y alcance de la callable', () => {
  it('mismas opciones que confirmar salvo el secreto: App Check en producción, maxInstances 3 y SIN secretos', () => {
    const o = M.opcionesDeAvisoAlCliente({});
    expect(o).toMatchObject({ maxInstances: 3, enforceAppCheck: true, timeoutSeconds: 60 });
    expect(o).not.toHaveProperty('secrets');
    expect(M.opcionesDeAvisoAlCliente({ CPU_FRACCIONARIA: 'si' })).toMatchObject({ enforceAppCheck: false });
    expect(M.opcionesDeAvisoAlCliente({ FUNCTIONS_EMULATOR: 'true' })).toMatchObject({ enforceAppCheck: false });
  });
});
