/**
 * EL ARMADO de `shady-curi` (`Flujos/clientes/shady-curi/construir.mjs`): lo que los JSON versionados tienen y lo que NO pueden tener. Se prueba NEGANDO, contra copias dañadas.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sin tipos
import * as C from '../../../../Flujos/clientes/shady-curi/construir.mjs';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';
import type { Flujo, J } from '../../lib/flujo';
import { ANA, BETO, CARPETA, PRODUCCION, PRUEBA, crear, salida } from './mundo';

const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const nodo = (f: Flujo, n: string): J => (f.nodes as unknown as J[]).find((x) => x['name'] === n) as J;
const nodos = (f: Flujo): J[] => f.nodes as unknown as J[];
const corrida = (...args: string[]) => spawnSync(process.execPath, [join(CARPETA, 'construir.mjs'), ...args], { encoding: 'utf8', env: entornoDelEmulador(undefined) });
const datos = C.armador.cargarDatos() as J;
const guardias = (f: Flujo, prueba = false): string => (C.guardias(f, datos, { prueba }) as string[]).join('; ');

describe('armado', () => {
  it('los JSON versionados están al día con su fuente (--verificar sale 0)', () => {
    const r = corrida('--verificar');
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('al día');
    expect(r.stdout).not.toContain('DIFIERE');
  });
  it('las guardias pasan y el tope de nodos es 66 (producción 66, prueba 61)', () => {
    expect(guardias(PRODUCCION)).toBe('');
    expect(guardias(PRUEBA, true)).toBe('');
    expect([PRODUCCION.nodes.length, PRUEBA.nodes.length, C.TOPE_DE_NODOS]).toEqual([66, 61, 66]);
  });
  it('todavía NO es publicable: solo por marcadores, la plantilla sin aprobar y las fichas sin hospedaje', () => {
    const r = corrida('--publicable');
    expect(r.status).toBe(1);
    const lineas = r.stderr.trim().split('\n');
    for (const l of lineas) expect(l).toMatch(/^(marcador sin sustituir: REEMPLAZAR_|la plantilla del aviso no está APPROVED|fichasPdf no tiene un documento válido para \d+)/);
    expect(lineas.filter((l) => l.startsWith('fichasPdf'))).toHaveLength(9);
  });
  it('la carpeta del cliente no lleva código propio', () => {
    expect(existsSync(join(CARPETA, 'src'))).toBe(false);
    expect(readdirSync(CARPETA).filter((a) => /\.(js|mjs|ts)$/.test(a))).toEqual(['construir.mjs']);
  });
  it('sin WhatsApp Trigger, sin calendario y sin llamadas a las suscripciones de Meta', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      expect(nodos(f).map((n) => String(n['type'])).join(' ')).not.toMatch(/whatsAppTrigger|googleCalendar/i);
      expect(JSON.stringify(f)).not.toMatch(/subscribed_apps|\/subscriptions/);
    }
  });
  it('NEGADO: un nodo de más, un Trigger o un calendario violan las guardias', () => {
    const extra = (type: string): string => {
      const f = clonar(PRODUCCION);
      nodos(f).push({ id: 'extra', name: 'Extra', type, typeVersion: 1, position: [0, 0], parameters: {} });
      return guardias(f);
    };
    expect(extra('n8n-nodes-base.noOp')).toMatch(/pasa el tope de 66/);
    expect(extra('n8n-nodes-base.whatsAppTrigger')).toMatch(/Trigger/);
    expect(extra('n8n-nodes-base.googleCalendar')).toMatch(/calendario/);
  });
  it('id de nodo cortos y únicos; ejecuciones sin guardar y executionOrder v1', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      const ids = nodos(f).map((n) => String(n['id']));
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i);
      const s = (f as unknown as J)['settings'] as J;
      expect(s['executionOrder']).toBe('v1');
      expect(s['saveDataSuccessExecution']).toBe('none');
      expect(s['saveDataErrorExecution']).toBe('none');
      // El flujo de errores común se enlaza por nombre al publicar.
      expect(s['errorWorkflow']).toBe('REEMPLAZAR_ID_ERROR_WORKFLOW');
    }
  });
});

describe('la entrada del receptor', () => {
  it('verifica siempre, con wabaIdEsperado fijo (marcador), sin «Continue on Fail» y descartando repetidos entre ejecuciones', () => {
    const v = nodo(PRODUCCION, 'Verificar firma con el receptor');
    expect(v['onError']).toBeUndefined();
    expect(v['continueOnFail']).toBeUndefined();
    expect(String((v['parameters'] as J)['jsonBody'])).toContain('wabaIdEsperado: "REEMPLAZAR_WABA_ID_SHADY_CURI"');
    expect((nodo(PRODUCCION, 'Descartar repetidos')['parameters'] as J)['operation']).toBe('removeItemsSeenInPreviousExecutions');
    expect(nodo(PRUEBA, 'Verificar firma con el receptor')).toBeUndefined();
  });
  it('NEGADO: un wabaId por expresión o «Continue on Fail» violan la guardia', () => {
    const a = clonar(PRODUCCION);
    const p = nodo(a, 'Verificar firma con el receptor')['parameters'] as J;
    p['jsonBody'] = String(p['jsonBody']).replace(/wabaIdEsperado: "[^"]*"/, 'wabaIdEsperado: $json.body.value.metadata.phone_number_id');
    expect(guardias(a)).toMatch(/entrada del receptor/);
    const b = clonar(PRODUCCION);
    nodo(b, 'Verificar firma con el receptor')['onError'] = 'continueRegularOutput';
    expect(guardias(b)).toMatch(/entrada del receptor/);
  });
});

describe('sesión, modelo y orden de ramas', () => {
  it('la ficha se guarda por el número de origen (messages[0].from), una por teléfono', () => {
    const b = crear();
    b.hablar('hola', ANA);
    b.hablar('hola', BETO);
    const sd = JSON.stringify(b.m.sd);
    expect(sd).toContain(ANA);
    expect(sd).toContain(BETO);
    expect(nodo(PRODUCCION, 'Traer configuración')).toBeDefined();
    expect(String((nodo(PRODUCCION, 'Traer configuración')['parameters'] as J)['jsonBody'])).toContain('.from');
  });
  it('el modelo es Claude Haiku, con el catálogo como dato y «usted» en la voz', () => {
    const b = crear({ modelo: salida('Con gusto.') });
    b.hablar('hola, busco un departamento');
    expect(b.pedidos).toHaveLength(1);
    const p = b.pedidos[0]!;
    expect(p['model']).toBe('claude-haiku-5-5');
    const sistema = (p['system'] as J[]).map((x) => String(x['text'])).join('');
    expect(sistema).toContain('Trate al cliente de usted');
    expect(sistema).toContain('CATÁLOGO:');
    expect(sistema).toContain('131603');
  });
  it('«Reportar mensaje (entrante)» va arriba de la rama del agente y se reporta antes de conversar y de responder; «Registrar turno», debajo del envío', () => {
    expect((nodo(PRODUCCION, 'Reportar mensaje (entrante)')['position'] as number[])[1]).toBeLessThan((nodo(PRODUCCION, 'Puerta del turno')['position'] as number[])[1]!);
    const t = crear({ modelo: salida('Con gusto.') }).hablar('hola');
    const i = (n: string): number => t.orden.indexOf(n);
    expect(i('Reportar mensaje (entrante)')).toBeGreaterThanOrEqual(0);
    expect(i('Reportar mensaje (entrante)')).toBeLessThan(i('Conversar con el modelo (Anthropic)'));
    expect(i('Reportar mensaje (entrante)')).toBeLessThan(i('Enviar a WhatsApp'));
    expect(i('Enviar a WhatsApp')).toBeLessThan(i('Registrar turno'));
  });
});

describe('sin secretos ni teléfonos', () => {
  it('los JSON y los archivos del cliente no traen números largos, correos ni rutas de usuario', () => {
    for (const a of ['shady-curi.json', 'shady-curi.prueba.json', 'flujo.plantilla.json', 'construir.mjs']) {
      const t = readFileSync(join(CARPETA, a), 'utf8');
      expect(t, a).not.toMatch(/(?<![\d.])(?:591)?[67]\d{7}(?![\d.])/);
      expect(t, a).not.toMatch(/\/home\/|[\w.]+@[\w-]+\.(com|net|org|bo)/);
      expect(t, a).not.toMatch(/sk-ant-|AIza|EAA[A-Za-z0-9]{20}/);
    }
  });
});
