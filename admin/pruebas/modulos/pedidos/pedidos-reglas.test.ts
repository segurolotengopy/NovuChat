/**
 * LAS REGLAS DE `pedidos` (A4): el navegador no escribe pedidos. Se escriben NEGANDO.
 *
 * `anulado`, `anulando`, `ultimoRechazo`, `anuladoEn` y `anuladoPor` los escribe SOLO el servidor
 * (`confirmarPedidoExterno` y `anularPedidoExterno`, con el Admin SDK, que no pasa por estas reglas). Ni el administrador ni el
 * operador del propio comercio, ni los de otro, pueden ponerlos desde la consola.
 */
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteField, doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const aqui = dirname(fileURLToPath(import.meta.url));
const A = 'ped-a';
const B = 'ped-b';
let entorno: RulesTestEnvironment;

const claims = (tenants: Record<string, string>) => ({
  nc: { t: tenants, v: 1 }, firebase: { sign_in_provider: 'password', identities: {} }, email_verified: true,
});
const adminA = () => entorno.authenticatedContext('u-admin-a', claims({ [A]: 'admin' })).firestore();
const operA = () => entorno.authenticatedContext('u-oper-a', claims({ [A]: 'oper' })).firestore();
const adminB = () => entorno.authenticatedContext('u-admin-b', claims({ [B]: 'admin' })).firestore();
const ruta = (t: string, id: string) => `tenants/${t}/pedidos/${id}`;
const ahora = () => Timestamp.fromMillis(Date.now());

beforeAll(async () => {
  entorno = await initializeTestEnvironment({
    projectId: 'demo-novuchat-pruebas',
    firestore: {
      rules: readFileSync(join(aqui, '..', '..', '..', 'firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: Number(process.env['FIRESTORE_EMULATOR_PORT'] ?? 8231),
    },
  });
});
afterAll(async () => { await entorno.cleanup(); });

beforeEach(async () => {
  await entorno.clearFirestore();
  await entorno.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    for (const t of [A, B]) {
      await setDoc(doc(fs, `tenants/${t}`), { estado: 'activo', modulos: ['pedidos'], flujos: ['venta'] });
      await setDoc(doc(fs, ruta(t, 'wa_ext-1')), { origen: 'whatsapp', catalogo: 'externo', estado: 'confirmado', total: 20 });
      await setDoc(doc(fs, ruta(t, 'wa_ext-2')), { origen: 'whatsapp', catalogo: 'externo', estado: 'recibido', total: 20 });
    }
  });
});

describe('el navegador NO escribe estados ni rechazos de pedidos', () => {
  const clientes: Array<[string, () => ReturnType<typeof adminA>]> = [['administrador', adminA], ['operador', operA]];

  for (const [quien, cliente] of clientes) {
    it(`el ${quien} NO puede poner estado «anulado» ni «anulando» a un pedido confirmado`, async () => {
      for (const estado of ['anulado', 'anulando']) {
        await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-1')), { estado }));
      }
      expect((await getDoc(doc(adminA(), ruta(A, 'wa_ext-1')))).get('estado')).toBe('confirmado');
    });
    it(`el ${quien} NO puede escribir ultimoRechazo, anuladoEn ni anuladoPor`, async () => {
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-2')), {
        ultimoRechazo: { en: ahora(), motivo: 'stock_insuficiente', faltantes: [] },
      }));
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-1')), { anuladoEn: ahora() }));
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-1')), { anuladoPor: 'u-x', anulandoPor: 'u-x', anulandoEn: serverTimestamp() }));
      const d = await getDoc(doc(adminA(), ruta(A, 'wa_ext-2')));
      expect(d.get('ultimoRechazo')).toBeUndefined();
    });
    it(`el ${quien} NO puede escribir avisoAgotado ni avisoAnulacion (PR-B: las marcas de «Avisar al cliente» son del servidor)`, async () => {
      const marca = { en: ahora(), mensajeId: 'aviso-agotado-ped-a-1' };
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-2')), { avisoAgotado: marca }));
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-1')), { avisoAnulacion: marca }));
      await assertFails(setDoc(doc(cliente(), ruta(A, 'wa_nuevo-b')), { catalogo: 'externo', estado: 'anulado', avisoAnulacion: marca }));
      expect((await getDoc(doc(adminA(), ruta(A, 'wa_ext-2')))).get('avisoAgotado')).toBeUndefined();
      expect((await getDoc(doc(adminA(), ruta(A, 'wa_ext-1')))).get('avisoAnulacion')).toBeUndefined();
    });
    it(`el ${quien} NO puede escribir recibo ni motivoSinRecibo (solo el servidor, tras el 200 de NovuTienda)`, async () => {
      const recibo = { numero: 'R-1', ventaId: 'v', unido: true, formaPago: 'qr', moneda: 'BOB', totalCentavos: 1 };
      for (const id of ['wa_ext-1', 'wa_ext-2']) {
        await assertFails(updateDoc(doc(cliente(), ruta(A, id)), { recibo }));
        await assertFails(updateDoc(doc(cliente(), ruta(A, id)), { motivoSinRecibo: 'modulo-apagado' }));
        const d = await getDoc(doc(adminA(), ruta(A, id)));
        expect(d.get('recibo')).toBeUndefined(); expect(d.get('motivoSinRecibo')).toBeUndefined();
      }
    });
    it(`el ${quien} NO puede escribir ni borrar confirmacionIncierta ni decisionesDeVenta`, async () => {
      await entorno.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), ruta(A, 'wa_ext-6')), { catalogo: 'externo', estado: 'recibido', confirmacionIncierta: true });
      });
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-6')), { confirmacionIncierta: deleteField() }));
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-6')), { confirmacionIncierta: false }));
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-2')), { decisionesDeVenta: { formaPago: 'qr' } }));
    });
    it(`el ${quien} NO puede borrar el rechazo ni crear un pedido ya anulado`, async () => {
      await entorno.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), ruta(A, 'wa_ext-3')), { catalogo: 'externo', estado: 'recibido', ultimoRechazo: { en: ahora(), motivo: 'inventario_rechazo' } });
      });
      await assertFails(updateDoc(doc(cliente(), ruta(A, 'wa_ext-3')), { ultimoRechazo: deleteField() }));
      await assertFails(setDoc(doc(cliente(), ruta(A, 'wa_nuevo')), { catalogo: 'externo', estado: 'anulado', anuladoEn: ahora() }));
      expect((await getDoc(doc(adminA(), ruta(A, 'wa_ext-3')))).get('ultimoRechazo')?.motivo).toBe('inventario_rechazo');
    });
  }

  it('el administrador de OTRO comercio tampoco: ni anula ni escribe un rechazo en el pedido de A', async () => {
    await assertFails(updateDoc(doc(adminB(), ruta(A, 'wa_ext-1')), { estado: 'anulado', anuladoEn: ahora() }));
    await assertFails(updateDoc(doc(adminB(), ruta(A, 'wa_ext-2')), { ultimoRechazo: { en: ahora(), motivo: 'pedido_anulado' } }));
  });

  it('nadie escribe `config/pedidos` desde un cliente: ni administrador, ni operador, ni propietario, ni otro comercio', async () => {
    const propietario = () => entorno.authenticatedContext('u-p', {
      nc: { t: {}, v: 1, p: true }, firebase: { sign_in_provider: 'google.com', identities: {} }, email_verified: true,
    } as never).firestore();
    const config = `tenants/${A}/config/pedidos`;
    for (const sembrado of [false, true]) {
      if (sembrado) {
        await entorno.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), config), { ventaANovuTienda: false }); });
      }
      for (const cliente of [adminA, operA, adminB, propietario]) {
        await assertFails(setDoc(doc(cliente(), config), { ventaANovuTienda: true }));
        await assertFails(setDoc(doc(cliente(), config), { ventaANovuTienda: true }, { merge: true }));
      }
    }
    expect((await getDoc(doc(adminA(), config))).get('ventaANovuTienda')).toBe(false);
  });

  it('control: el administrador SÍ lee el pedido y su rechazo (se ve al recargar)', async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), ruta(A, 'wa_ext-4')), { catalogo: 'externo', estado: 'recibido', ultimoRechazo: { en: ahora(), motivo: 'stock_insuficiente', faltantes: [] } });
    });
    const d = await assertSucceeds(getDoc(doc(adminA(), ruta(A, 'wa_ext-4'))));
    expect(d.get('ultimoRechazo')?.motivo).toBe('stock_insuficiente');
  });

  it('negada: quien no puede leer conversaciones (otro comercio, sin sesión) no lee un pedido con `contacto`, ni uno ni la lista', async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), ruta(A, 'wa_ext-5')), { origen: 'whatsapp', estado: 'recibido', entrega: 'retiro', contacto: { nombre: 'Cliente Prueba', celular: '71234567' } });
    });
    await assertFails(getDoc(doc(adminB(), ruta(A, 'wa_ext-5'))));
    await assertFails(getDoc(doc(entorno.unauthenticatedContext().firestore(), ruta(A, 'wa_ext-5'))));
    const d = await assertSucceeds(getDoc(doc(adminA(), ruta(A, 'wa_ext-5'))));
    expect(d.get('contacto')).toEqual({ nombre: 'Cliente Prueba', celular: '71234567' });
  });
});
