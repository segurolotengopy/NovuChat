/**
 * `recordatorios-con-fecha.mjs`: escribe `items` de `plataforma/recordatoriosConFecha`. Base en memoria, sin red.
 * Se NIEGA primero: argumentos, archivo, vetados, topes, seco que escribe, relectura distinta.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const m = await import('../../scripts/plataforma/recordatorios-con-fecha.mjs') as any;

const PROY = 'proyecto-ficticio-staging';
const PROD = 'proyecto-ficticio-prod';
const ENV = { GCP_PROJECT_ID_STAGING: PROY, GCP_PROJECT_ID_PROD: PROD };
const BASE = ['--proyecto', PROY];
const PONER = ['--poner', 'rec-uno', '--que', 'Llave de prueba', '--vence', '2031-06-30', '--renovar', 'Rotarla desde la consola'];
const problemas = (r: any) => { expect(r.ok, JSON.stringify(r)).toBe(false); return (r.problemas ?? []).join(' | '); };
const carpeta = mkdtempSync(join(tmpdir(), 'recordatorios-'));
const archivo = (nombre: string, contenido: string) => { const r = join(carpeta, nombre); writeFileSync(r, contenido); return r; };
const elemento = (id: string, extra: Record<string, unknown> = {}) => ({ id, que: 'Llave de prueba', vence: '2031-06-30', renovar: 'Rotarla desde la consola', ...extra });

describe('argumentos y salvaguardas', () => {
  it('NEGADO: sin proyecto, proyecto fuera de la lista blanca, opciones repetidas, desconocidas o sueltas', () => {
    expect(problemas(m.analizarArgumentos([], ENV))).toContain('--proyecto');
    expect(problemas(m.analizarArgumentos(['--proyecto', 'otro-proyecto'], ENV))).toContain('lista blanca');
    expect(problemas(m.analizarArgumentos([...BASE, '--proyecto', PROY], ENV))).toContain('repetida');
    expect(problemas(m.analizarArgumentos([...BASE, '--todo'], ENV))).toContain('desconocida');
    expect(problemas(m.analizarArgumentos([...BASE, 'suelto'], ENV))).toContain('suelto');
  });
  it('NEGADO: --poner sin --que, --vence o --renovar', () => {
    for (const falta of ['--que', '--vence', '--renovar']) {
      const i = PONER.indexOf(falta);
      const args = [...BASE, ...PONER.filter((_, k) => k !== i && k !== i + 1)];
      expect(problemas(m.analizarArgumentos(args, ENV)), falta).toContain(`--poner exige ${falta}`);
    }
  });
  it('NEGADO: --que sin --poner, operaciones juntas, --aplicar al listar', () => {
    expect(problemas(m.analizarArgumentos([...BASE, '--que', 'algo largo'], ENV))).toContain('solo se usa con --poner');
    expect(problemas(m.analizarArgumentos([...BASE, ...PONER, '--quitar', 'rec-dos'], ENV))).toContain('excluyentes');
    expect(problemas(m.analizarArgumentos([...BASE, '--aplicar'], ENV))).toContain('--aplicar no aplica a listar');
  });
  it('NEGADO: producción con --aplicar sin confirmación o con otra palabra; la confirmación fuera de producción', () => {
    const prod = ['--proyecto', PROD, '--quitar', 'rec-uno', '--aplicar'];
    expect(problemas(m.analizarArgumentos(prod, ENV))).toContain('--confirmo-produccion');
    expect(problemas(m.analizarArgumentos([...prod, '--confirmo-produccion', 'otra'], ENV))).toContain('recordatorios');
    expect(m.analizarArgumentos([...prod, '--confirmo-produccion', 'recordatorios'], ENV).ok).toBe(true);
    expect(problemas(m.analizarArgumentos([...BASE, '--quitar', 'rec-uno', '--confirmo-produccion', 'recordatorios'], ENV))).toContain('solo se usa contra producción');
  });
  it('NEGADO: fecha inexistente o formato raro, y textos con forma de dato personal', () => {
    for (const v of ['2031-02-30', 'mañana', '31-01-01']) {
      expect(problemas(m.analizarArgumentos([...BASE, ...PONER.map((x) => (x === '2031-06-30' ? v : x))], ENV)), v).toContain('--vence');
    }
    for (const t of ['https://x.y', 'a@b', '7123456']) {
      expect(problemas(m.analizarArgumentos([...BASE, ...PONER.map((x) => (x === 'Llave de prueba' ? t : x))], ENV)), t).toContain('que_');
    }
  });
  it('la invocación completa es válida, queda en seco y sin-fecha se guarda como null', () => {
    const r = m.analizarArgumentos([...BASE, ...PONER.map((x) => (x === '2031-06-30' ? 'sin-fecha' : x))], ENV);
    expect(r.cfg).toMatchObject({ aplicar: false, entorno: 'staging', operacion: 'poner', nuevos: [{ id: 'rec-uno', vence: null }] });
    expect(m.analizarArgumentos(BASE, ENV).cfg).toMatchObject({ operacion: 'listar', aplicar: false });
  });
});

describe('--archivo', () => {
  it('NEGADO: dentro del repositorio (la ruta del propio script)', () => {
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', fileURLToPath(new URL('../../scripts/plataforma/recordatorios-con-fecha.mjs', import.meta.url))], ENV))).toContain('fuera del repositorio');
  });
  it('NEGADO: de más de 64 KiB, que no es un arreglo, no es JSON, no termina en .json o no existe', () => {
    const grande = archivo('grande.json', JSON.stringify([elemento('rec-uno', { que: 'x'.repeat(70_000) })]));
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', grande], ENV))).toContain('64 KiB');
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', archivo('objeto.json', '{}')], ENV))).toContain('un arreglo');
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', archivo('roto.json', '[')], ENV))).toContain('JSON');
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', archivo('lote.txt', '[]')], ENV))).toContain('.json');
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', join(carpeta, 'no-existe.json')], ENV))).toContain('--archivo');
  });
  it('NEGADO: ids repetidos y un elemento inválido rechazan el archivo entero', () => {
    const repetidos = archivo('repetidos.json', JSON.stringify([elemento('rec-uno'), elemento('rec-uno')]));
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', repetidos], ENV))).toContain('repite un id');
    const uno = archivo('uno-malo.json', JSON.stringify([elemento('rec-uno'), elemento('rec-dos', { vence: '2031-02-30' })]));
    const r = m.analizarArgumentos([...BASE, '--archivo', uno], ENV);
    expect(problemas(r)).toContain('vence_invalida');
    expect(r.cfg).toBeUndefined();
    const extra = archivo('extra.json', JSON.stringify([elemento('rec-uno', { otro: 1 })]));
    expect(problemas(m.analizarArgumentos([...BASE, '--archivo', extra], ENV))).toContain('no es { id, que, vence, renovar }');
  });
  it('un archivo válido fuera del repositorio se acepta', () => {
    const ok = archivo('ok.json', JSON.stringify([elemento('rec-uno'), elemento('rec-dos', { vence: null })]));
    expect(m.analizarArgumentos([...BASE, '--archivo', ok], ENV).cfg).toMatchObject({ operacion: 'archivo', nuevos: [{ id: 'rec-uno' }, { id: 'rec-dos', vence: null }] });
  });
});

describe('ejecutar', () => {
  /** Base en memoria. `distorsion` simula un `set` que guarda otra cosa. */
  const baseEnMemoria = (items: Record<string, unknown> | null, opciones: { distorsion?: boolean; ajeno?: Record<string, unknown> } = {}) => {
    let doc: Record<string, unknown> | null = items === null ? null : { items, ...(opciones.ajeno ?? {}) };
    let escrituras = 0;
    const alertas = { get: async () => ({ data: () => ({ avisosDenegar: 'palabra-vetada, otra' }) }) };
    const ref = {
      get: async () => ({ data: () => doc }),
      set: async (d: any) => { doc = opciones.distorsion ? { ...d, items: { ...d.items, 'rec-otro': elemento('rec-otro') } } : { ...d }; escrituras += 1; },
      update: async (d: any) => { doc = { ...(doc ?? {}), ...d }; escrituras += 1; if (opciones.distorsion) (doc as any).items = { ...(doc as any).items, 'rec-otro': elemento('rec-otro') }; },
    };
    const db = {
      doc: (r: string) => (r === 'plataforma/alertas' ? alertas : (expect(r).toBe('plataforma/recordatoriosConFecha'), ref)),
      runTransaction: async (fn: any) => fn({ get: async (r: any) => ({ ...(await r.get()), exists: doc !== null }), set: (r: any, d: any) => r.set(d), update: (r: any, d: any) => r.update(d) }),
    };
    return { db, FieldValue: { serverTimestamp: () => 'ahora' }, items: () => (doc as any)?.items, doc: () => doc, escrituras: () => escrituras };
  };
  const previo = (extra: Record<string, unknown> = {}) => ({ que: 'Llave de prueba', vence: '2031-06-30', renovar: 'Rotarla desde la consola', actualizadoEl: '2031-01-01', ...extra });
  const cfg = (args: string[], extra: Record<string, unknown> = {}) => ({ ...m.analizarArgumentos([...BASE, ...args], ENV).cfg, ...extra });
  const salida = () => { const l: string[] = []; return { log: (t: string) => l.push(t), texto: () => l.join('\n') }; };
  const correr = (b: any, c: any, s = salida()) => m.ejecutar(c, { db: b.db, FieldValue: b.FieldValue, log: s.log, hoy: () => '2031-03-05' });

  it('el seco con cambios devuelve 1 y NO escribe', async () => {
    const b = baseEnMemoria(null); const s = salida();
    expect(await correr(b, cfg(PONER), s)).toBe(1);
    expect(b.escrituras()).toBe(0);
    expect(s.texto()).toContain('agrega: [rec-uno]');
  });
  it('--aplicar escribe, relee y devuelve 0; la segunda corrida no cambia nada y sigue habiendo 1 sola escritura', async () => {
    const b = baseEnMemoria(null); const s = salida();
    expect(await correr(b, cfg([...PONER, '--aplicar']), s)).toBe(0);
    expect(s.texto()).toContain('Recordatorios escritos y releídos');
    expect(b.items()['rec-uno']).toEqual({ que: 'Llave de prueba', vence: '2031-06-30', renovar: 'Rotarla desde la consola', actualizadoEl: '2031-03-05' });
    expect((b.doc() as any).actualizadoPor).toBe('recordatorios-con-fecha');
    const s2 = salida();
    expect(await correr(b, cfg([...PONER, '--aplicar']), s2)).toBe(0);
    expect(s2.texto()).toContain('Sin cambios');
    expect(b.escrituras()).toBe(1);
  });
  it('--poner sobre un id existente conserva los demás; --quitar borra solo ese id', async () => {
    const b = baseEnMemoria({ 'rec-dos': previo(), 'rec-uno': previo({ vence: '2031-01-01' }) });
    expect(await correr(b, cfg([...PONER, '--aplicar']))).toBe(0);
    expect(Object.keys(b.items()).sort()).toEqual(['rec-dos', 'rec-uno']);
    expect(b.items()['rec-uno']).toMatchObject({ vence: '2031-06-30', actualizadoEl: '2031-03-05' });
    expect(b.items()['rec-dos'].actualizadoEl).toBe('2031-01-01');
    expect(await correr(b, cfg(['--quitar', 'rec-uno', '--aplicar']))).toBe(0);
    expect(Object.keys(b.items())).toEqual(['rec-dos']);
  });
  it('--archivo agrega sin borrar lo que no viene en el archivo', async () => {
    const b = baseEnMemoria({ 'rec-viejo': previo() });
    const ruta = archivo('lote-ok.json', JSON.stringify([elemento('rec-uno'), elemento('rec-dos', { vence: null })]));
    expect(await correr(b, cfg(['--archivo', ruta, '--aplicar']))).toBe(0);
    expect(Object.keys(b.items()).sort()).toEqual(['rec-dos', 'rec-uno', 'rec-viejo']);
    expect(b.items()['rec-dos'].vence).toBeNull();
  });
  it('sin-fecha se guarda como null', async () => {
    const b = baseEnMemoria(null);
    await correr(b, cfg([...PONER.map((x) => (x === '2031-06-30' ? 'sin-fecha' : x)), '--aplicar']));
    expect(b.items()['rec-uno'].vence).toBeNull();
  });
  it('NEGADO: --quitar de un id inexistente da 2 y no escribe', async () => {
    const b = baseEnMemoria({ 'rec-dos': previo() }); const s = salida();
    expect(await correr(b, cfg(['--quitar', 'rec-nada', '--aplicar']), s)).toBe(2);
    expect(await correr(b, cfg(['--quitar', 'rec-nada']), s)).toBe(2);
    expect(b.escrituras()).toBe(0);
    expect(s.texto()).toContain('no existe');
  });
  it('NEGADO: un texto con una cadena vetada por el proyecto da 2, no escribe y la palabra no aparece en el log', async () => {
    const b = baseEnMemoria(null); const s = salida();
    const c = cfg(PONER.map((x) => (x === 'Llave de prueba' ? 'Cuenta de palabra-vetada' : x)).concat('--aplicar'));
    expect(await correr(b, c, s)).toBe(2);
    expect(b.escrituras()).toBe(0);
    expect(s.texto()).toContain('denegado_por_proyecto');
    expect(s.texto()).not.toContain('palabra-vetada');
    expect(await correr(b, cfg(PONER.map((x) => (x === 'Llave de prueba' ? 'Cuenta de palabra-vetada' : x))), s)).toBe(2);
    expect(b.escrituras()).toBe(0);
  });
  it('NEGADO: 51 recordatorios dan 2', async () => {
    const lote = Array.from({ length: 51 }, (_, i) => elemento(`rec-${String(i).padStart(3, '0')}`));
    const ruta = archivo('cincuenta-y-uno.json', JSON.stringify(lote));
    const b = baseEnMemoria(null);
    expect(await correr(b, cfg(['--archivo', ruta, '--aplicar']))).toBe(2);
    expect(b.escrituras()).toBe(0);
  });
  it('NEGADO: una relectura distinta da 3', async () => {
    const b = baseEnMemoria(null, { distorsion: true });
    expect(await correr(b, cfg([...PONER, '--aplicar']))).toBe(3);
  });
  it('listar muestra «sin fecha» y «total: N», no escribe y no imprime los textos', async () => {
    const b = baseEnMemoria({ 'rec-uno': previo({ vence: null }), 'rec-dos': previo({ vence: '2099-01-01' }) });
    const s = salida();
    expect(await correr(b, cfg([]), s)).toBe(0);
    expect(s.texto()).toContain('rec-uno · vence sin fecha · fecha_faltante');
    expect(s.texto()).toContain('rec-dos · vence 2099-01-01 · al día');
    expect(s.texto()).toContain('total: 2');
    expect(s.texto()).not.toContain('Llave de prueba');
    expect(b.escrituras()).toBe(0);
  });
});

describe('barrera de escritura (al menos tan estricta como la de envío)', () => {
  const con = (campo: 'que' | 'renovar', valor: string) => [...BASE, ...PONER.map((x) => (x === (campo === 'que' ? 'Llave de prueba' : 'Rotarla desde la consola') ? valor : x))];
  it('NEGADO: «/», prefijos de clave, dominios, 6 dígitos y teléfonos con separadores en que y renovar', () => {
    const malos: Array<[string, string]> = [
      ['Ver /etc/claves', '_barra'], ['Usar sk-abcdef', '_secreto'], ['Usar n8n_api_clave', '_secreto'], ['Entrar a panel.ejemplo.com', '_dominio'],
      ['Host 10.0.0.1', '_dominio'], ['Codigo 123456 hoy', '_otp'], ['Llamar 71-23-45-67', '_telefono'], ['Llamar +591 7', '_digitos'],
    ];
    for (const [t, codigo] of malos) {
      for (const campo of ['que', 'renovar'] as const) expect(problemas(m.analizarArgumentos(con(campo, t), ENV)), `${campo} ${t}`).toContain(`${campo}${codigo}`);
    }
  });
  it('NEGADO: un id nuevo con forma de dato personal o de secreto', () => {
    for (const id of ['a'.repeat(40), 'rec-1234567', 'rec-123456']) {
      expect(problemas(m.analizarArgumentos([...BASE, ...PONER.map((x) => (x === 'rec-uno' ? id : x))], ENV)), id).toContain('id_');
    }
  });
  it('un id largo con guiones y fecha se acepta', () => {
    expect(m.analizarArgumentos([...BASE, ...PONER.map((x) => (x === 'rec-uno' ? 'abcdefgh-ijklmnop-qrstuvwx-2031-12-30-zz' : x))], ENV).ok).toBe(true);
  });
  it('la ayuda dice que renovar no lleva clave ni ruta', () => {
    expect(m.USO).toContain('«renovar» describe el procedimiento: nunca lleva una clave ni una ruta');
  });
});

describe('escritura sobre un documento con otros campos', () => {
  const baseConAjeno = (items: Record<string, unknown> | null, ajeno: Record<string, unknown>) => {
    let doc: Record<string, unknown> | null = items === null ? null : { items, ...ajeno };
    const ref = { get: async () => ({ data: () => doc }), update: async (d: any) => { doc = { ...doc, ...d }; }, set: async (d: any) => { doc = { ...d }; } };
    const db = {
      doc: (r: string) => (r === 'plataforma/alertas' ? { get: async () => ({ data: () => ({}) }) } : ref),
      runTransaction: async (fn: any) => fn({ get: async (r: any) => ({ ...(await r.get()), exists: doc !== null }), set: (r: any, d: any) => r.set(d), update: (r: any, d: any) => r.update(d) }),
    };
    return { db, FieldValue: { serverTimestamp: () => 'ahora' }, doc: () => doc as any };
  };
  const cfg = (args: string[]) => ({ ...m.analizarArgumentos([...BASE, ...args], ENV).cfg });
  const viejo = { que: 'Llave de prueba', vence: '2031-06-30', renovar: 'Rotarla desde la consola', actualizadoEl: '2031-01-01' };
  it('un campo ajeno del documento sobrevive a --poner y a --quitar (y quitar borra de verdad)', async () => {
    const b = baseConAjeno({ 'rec-dos': viejo, 'rec-tres': viejo }, { nota: 'ajena' });
    const s: string[] = [];
    const deps = { db: b.db, FieldValue: b.FieldValue, log: (t: string) => s.push(t), hoy: () => '2031-03-05' };
    expect(await m.ejecutar(cfg([...PONER, '--aplicar']), deps)).toBe(0);
    expect(b.doc().nota).toBe('ajena');
    expect(await m.ejecutar(cfg(['--quitar', 'rec-dos', '--aplicar']), deps)).toBe(0);
    expect(b.doc().nota).toBe('ajena');
    expect(Object.keys(b.doc().items).sort()).toEqual(['rec-tres', 'rec-uno']);
    expect(s.join('\n')).toContain('quitar no tiene deshacer');
  });
  it('lo ya guardado con texto retenido se avisa SIN bloquear; un id guardado raro se lista como «(id ilegible)» sin imprimirlo', async () => {
    const b = baseConAjeno({ 'rec-dos': { ...viejo, que: 'Ver /etc/claves' }, 'Id Raro con palabra-vetada': viejo }, {});
    const s: string[] = [];
    const deps = { db: b.db, FieldValue: b.FieldValue, log: (t: string) => s.push(t), hoy: () => '2031-03-05' };
    expect(await m.ejecutar(cfg([...PONER, '--aplicar']), deps)).toBe(0);
    expect(s.join('\n')).toContain('hay 2 recordatorios guardados con texto retenido');
    s.length = 0;
    expect(await m.ejecutar(cfg([]), deps)).toBe(0);
    expect(s.join('\n')).toContain('(id ilegible)');
    expect(s.join('\n')).not.toContain('palabra-vetada');
  });
});
