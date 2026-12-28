/** CRM externo: ¿lo pidió el cliente o pasó a una persona? La decisión, pura, y sus límites. Textos inventados. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MENSAJES_DEL_TURNO, VENTANA_DEL_TURNO_MS, cambioDeMarca, confirmaBaja, esPedido, pideBaja, pidioNoContactar, type MensajeVisto,
} from '../../../functions/src/modulos/crm-externo/pedidoDeBaja.ts';
import { analizarArgumentos } from '../../../scripts/modulos/crm-externo/contar-no-contactar-logica.mjs';

const leer = (r: string) => readFileSync(new URL(`../../../../${r}`, import.meta.url), 'utf8');
const AHORA = Date.UTC(2026, 11, 28, 15);
const m = (direccion: string, tipo: string, texto: string, hace = 5_000): MensajeVisto => ({ direccion, tipo, texto, tsMs: AHORA - hace });
const pase = (recientes: MensajeVisto[], texto = 'Le paso con recepción.') => esPedido({ direccion: 'saliente', tipo: 'interactive', texto }, recientes, AHORA);

describe('la expresión es la de los flujos', () => {
  it('copia literal de la expresión y del plegado de `baja.js`', () => {
    const flujo = leer('Flujos/src/core/conversacion/baja.js');
    const servidor = leer('admin/functions/src/modulos/crm-externo/pedidoDeBaja.ts');
    const expresion = /^const BJ_BAJA = (\/.+\/i);$/m.exec(flujo)![1]!;
    const plegado = /\? '' : texto\)(\..+);$/m.exec(flujo)![1]!;
    expect(servidor).toContain(`const BAJA = ${expresion};\n`);
    expect(servidor).toContain(`  return texto${plegado};\n`);
  });
  it('reconoce los pedidos y no lo demás', () => {
    for (const t of ['no me escriban más', 'Dame de baja', 'STOP', 'n0 me escribas', 'bórrenme', 'déjenme en paz', 'no quiero más mensajes']) expect(pideBaja(t), t).toBe(true);
    for (const t of ['quiero hablar con recepción', 'hola', '', 'no puedo el lunes', undefined, 7]) expect(pideBaja(t), String(t)).toBe(false);
  });
  it('reconoce la confirmación de la baja, la común y las de cada comercio', () => {
    const comun = /const BJ_TEXTO_BAJA = '([^']+)'/.exec(leer('Flujos/src/core/conversacion/baja.js'))![1]!;
    const propias = ['shady-curi', 'casa-bermejo', 'walisuma'].flatMap((c) =>
      [...leer(`admin/scripts/datos/${c}/config-base.json`).matchAll(/"baja(?:Usted)?": "([^"]+)"/g)].map((x) => x[1]!));
    expect(propias.length).toBeGreaterThanOrEqual(3);
    for (const t of [comun, ...propias]) expect(confirmaBaja(t), t).toBe(true);
    expect(confirmaBaja('Eso lo coordina recepción. Escríbele tocando el botón.')).toBe(false);
  });
});

describe('esPedido', () => {
  it('entrante: decide el texto; un tipo sin texto conserva, salvo la señal protegida', () => {
    const e = (tipo: string, texto: string, riesgo?: true) => esPedido({ direccion: 'entrante', tipo, texto, ...(riesgo ? { riesgo } : {}) }, [], AHORA);
    expect(e('text', 'no me escriban más')).toBe(true);
    expect(e('text', 'texto inventado sin pedido')).toBe(false);
    expect(e('image', '(imagen) el cliente envió una foto')).toBe(true);
    expect(e('image', '(imagen) el cliente envió una foto', true)).toBe(false);
    expect(e('text', 'no me escriban más', true)).toBe(true);
  });
  it('saliente: derivación solo si se vio lo que mandó el cliente y nada pudo ser un pedido', () => {
    const hola = m('entrante', 'text', 'quiero hablar con alguien');
    expect(pase([hola])).toBe(false);
    expect(pase([m('saliente', 'text', 'otro mensaje del mismo turno'), hola])).toBe(false);
    expect(pase([m('entrante', 'image', '(imagen) el cliente envió una foto')])).toBe(false);
    expect(pase([m('entrante', 'audio', '(audio)', VENTANA_DEL_TURNO_MS + 1), hola])).toBe(false);
    // Se conserva:
    expect(pase([])).toBe(true);
    expect(pase([m('entrante', 'text', 'hola', VENTANA_DEL_TURNO_MS + 1)])).toBe(true);
    expect(pase([hola, m('entrante', 'audio', '(audio)', 60_000)])).toBe(true);
    expect(pase([hola, m('entrante', 'text', 'dame de baja', 60_000)])).toBe(true);
    expect(pase([hola], 'Entendido, tomé nota de que no quiere recibir más mensajes.')).toBe(true);
    expect(pase([hola, { ...hola, tsMs: null }])).toBe(true);
    expect(pase(Array.from({ length: MENSAJES_DEL_TURNO }, () => hola))).toBe(true);
  });
});

describe('la marca', () => {
  const PASE = { noContactar: true, noContactarSinPedido: true };
  it('solo el `true` exacto de `noContactarSinPedido` descarta', () => {
    expect(pidioNoContactar({ noContactar: true })).toBe(true);
    for (const raro of [false, null, 'true', 1]) expect(pidioNoContactar({ noContactar: true, noContactarSinPedido: raro })).toBe(true);
    expect(pidioNoContactar(PASE)).toBe(false);
    expect(pidioNoContactar({ noContactar: false })).toBe(false);
    expect(pidioNoContactar(undefined)).toBe(false);
  });
  it('cambioDeMarca', () => {
    expect(cambioDeMarca(undefined, false)).toBe('poner');
    expect(cambioDeMarca({ noContactar: false }, false)).toBe('poner');
    expect(cambioDeMarca({ noContactar: true }, false)).toBeNull(); // un pedido anterior no se tapa
    expect(cambioDeMarca(PASE, false)).toBeNull();
    expect(cambioDeMarca(PASE, true)).toBe('quitar');
    expect(cambioDeMarca({}, true)).toBeNull();
    expect(cambioDeMarca(PASE, null)).toBeNull();
    expect(cambioDeMarca({ ...PASE, noContactar: false }, null)).toBe('quitar');
    expect(cambioDeMarca({ noContactar: true }, null)).toBeNull();
  });
  it('fuera del módulo nadie la mira: los mensajes automáticos deciden solo con `noContactar`', () => {
    const dir = new URL('../../../functions/src/', import.meta.url);
    const con = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.ts') && !f.includes('modulos/crm-externo/'))
      .filter((f) => /CAMPO_SIN_PEDIDO|\[?['.]noContactarSinPedido/.test(readFileSync(new URL(f, dir), 'utf8')));
    expect(con).toEqual([]);
  });
});

describe('el script de conteo', () => {
  it('exige proyecto y comercio, no tiene modo de escritura y su código no escribe', () => {
    const env = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:1' };
    expect(analizarArgumentos(['--proyecto', 'demo-x', '--tenant', 'comercio-a'], env).ok).toBe(true);
    for (const mal of [[], ['--proyecto', 'demo-x'], ['--tenant', 'comercio-a'], ['--proyecto', 'demo-x', '--tenant', 'comercio-a', '--aplicar']]) {
      expect(analizarArgumentos(mal, env).ok, mal.join(' ')).toBe(false);
    }
    const codigo = leer('admin/scripts/modulos/crm-externo/contar-no-contactar-logica.mjs');
    expect(codigo).not.toMatch(/\.(set|update|create|delete|add|batch|runTransaction|bulkWriter|recursiveDelete)\(/);
  });
});
