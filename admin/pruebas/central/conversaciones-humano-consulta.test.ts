/**
 * EL FILTRO «NECESITA HUMANO» CONTRA EL EMULADOR (auditoría de producción, punto 7). Ejecuta la MISMA consulta que la
 * consola (`consultaDeFiltro` + `consultaDe`) con el SDK cliente y las reglas reales: trae la ficha con el pase a
 * recepción aunque `atencionEstado` sea `normal`, no la de más de 24 h, y ni la lista ni el contador la duplican.
 * El emulador no exige índices: eso lo cubre `conversaciones-indices.test.ts`. Datos de prueba, ninguno real.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getCountFromServer, getDocs, setDoc, Timestamp } from 'firebase/firestore';
import { consultaDeFiltro } from '../../web/src/central/lib/conversaciones';
import { consultaDe } from '../../web/src/central/lib/consultaFirestore';

const aqui = dirname(fileURLToPath(import.meta.url));
const A = 'humano-consulta-a';
const HORA = 3_600_000;
const AHORA = Date.now();
let entorno: RulesTestEnvironment;

const persona = (tenant: string) => entorno.authenticatedContext(`u-${tenant}`, {
  nc: { t: { [tenant]: 'oper' }, v: 1 }, firebase: { sign_in_provider: 'password', identities: {} }, email_verified: true,
}).firestore();
const base = (tenant: string) => collection(persona(tenant), 'tenants', A, 'conversaciones');

const FICHAS: Record<string, { horas: number; atencionEstado: string; necesitaHumano?: boolean }> = {
  wa_59100000001: { horas: 1, atencionEstado: 'normal', necesitaHumano: true },
  wa_59100000002: { horas: 30, atencionEstado: 'normal', necesitaHumano: true },
  wa_59100000003: { horas: 2, atencionEstado: 'operador' },
  wa_59100000004: { horas: 3, atencionEstado: 'bloqueado', necesitaHumano: true },
  wa_59100000005: { horas: 1, atencionEstado: 'normal' },
  wa_59100000006: { horas: 30, atencionEstado: 'operador' },
};

beforeAll(async () => {
  entorno = await initializeTestEnvironment({
    projectId: 'demo-novuchat-pruebas',
    firestore: {
      host: '127.0.0.1', port: Number(process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'),
      rules: readFileSync(join(aqui, '..', '..', 'firestore.rules'), 'utf8'),
    },
  });
  await entorno.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'tenants', A), { nombre: 'Comercio de prueba', estado: 'activo' });
    for (const [id, f] of Object.entries(FICHAS)) {
      await setDoc(doc(db, 'tenants', A, 'conversaciones', id), {
        atencionEstado: f.atencionEstado, ultimoEn: Timestamp.fromMillis(AHORA - f.horas * HORA),
        ...(f.necesitaHumano ? { necesitaHumano: true } : {}),
      });
    }
  });
}, 60_000);
afterAll(async () => { await entorno?.cleanup(); });

describe('la consulta «necesita humano»', () => {
  it('trae el pase y los estados de las últimas 24 h, una vez cada ficha, lo más reciente primero', async () => {
    const snap = await getDocs(consultaDe(base(A), consultaDeFiltro('humano', AHORA, 50)));
    expect(snap.docs.map((d) => d.id)).toEqual(['wa_59100000001', 'wa_59100000003', 'wa_59100000004']);
  });

  it('el contador da el mismo número que la lista', async () => {
    const r = await getCountFromServer(consultaDe(base(A), consultaDeFiltro('humano', AHORA)));
    expect(r.data().count).toBe(3);
  });

  it('NEGATIVA: una persona de otro comercio no puede leerla', async () => {
    await assertFails(getDocs(consultaDe(base('otro-comercio'), consultaDeFiltro('humano', AHORA, 50))));
  });
});
