/**
 * `comprobar-piezas-alta` — la lista obligatoria de piezas del alta de un comercio (informe de los 203 reclamos,
 * mejora 1). Sin emulador ni nube: lógica pura, una base en memoria y una copia SIMULADA del Demo B.
 *
 *   P1. El archivo de piezas es válido y sus módulos existen en el registro.
 *   P2. Una copia simulada del Demo B COMPLETA pasa (nada falta, nada queda sin comprobar).
 *   P3. Prueba negada: quitando cada pieza, falla y NOMBRA la pieza.
 *   P4. «No aplica» (módulo apagado) no es «falta»; «sin comprobar» no es verde.
 *   P5. La lectura (con una base en memoria) arma los hechos sin imprimir valores.
 *   P6. El script es de SOLO LECTURA y el alta lo exige (RUNBOOK, agente y workflow).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { RAIZ } from '../frontera/frontera.ts';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';
import { IDS_MODULOS } from '../../functions/src/registro.ts';
// @ts-expect-error módulo .mjs sin tipos
import * as L from '../../scripts/plataforma/comprobar-piezas-alta-logica.mjs';
// @ts-expect-error módulo .mjs sin tipos
import * as S from '../../scripts/plataforma/comprobar-piezas-alta.mjs';

const DATOS = JSON.parse(readFileSync(join(RAIZ, 'docs/alta-cliente/piezas-del-alta.json'), 'utf8'));

/** Copia simulada del Demo B con TODAS las piezas: ventas, cobros, miniCRM, mapa, usuarios y el flujo con sus nodos. */
const demoB = () => ({
  tenant: { existe: true, modulos: ['productos', 'cobros', 'pedidos', 'crm'], guardarMedios: true, consolaConversaciones: 'nueva', personaPuedeEscribir: true, personaPuedeEnviarMedios: true },
  crm: { activo: true, enlaceValido: true },
  negocio: { direccionConMapa: true },
  cobros: { qrRegistrado: true },
  catalogo: { cantidad: 12, externoActivo: false },
  miembros: { admins: 1 },
  flujo: ['Buscar teléfono en planilla', 'Catálogo por código', 'Responder con botón', 'Avisar al dueño', 'Guardar medio', 'Otro nodo'],
});

const estados = (h: unknown) => Object.fromEntries(L.evaluarComercio(DATOS, h).piezas.map((p: { id: string; estado: string }) => [p.id, p.estado]));

describe('P1 · el archivo de piezas', () => {
  it('es válido y sus módulos existen en el registro de módulos', () => {
    expect(L.validarPiezas(DATOS, { idsModulos: IDS_MODULOS })).toEqual([]);
  });
  it('trae las nueve piezas pedidas', () => {
    expect(DATOS.piezas.map((p: { id: string }) => p.id).sort()).toEqual(
      ['aviso-a-recepcion', 'catalogo', 'direccion-con-mapa', 'listas-y-botones', 'medios', 'minicrm', 'qr', 'tomar', 'usuarios']);
  });
  it('negando: rechaza un módulo inexistente, un id repetido y una pieza sin comprobaciones', () => {
    const malo = structuredClone(DATOS);
    malo.piezas[1].aplicaSi = { modulo: 'inexistente' };
    malo.piezas[2].id = malo.piezas[0].id;
    malo.piezas[3].comprobaciones = [];
    const p = L.validarPiezas(malo, { idsModulos: IDS_MODULOS }).join('|');
    expect(p).toMatch(/inexistente/);
    expect(p).toMatch(/id repetido/);
    expect(p).toMatch(/sin comprobaciones/);
  });
  it('no lleva teléfonos, URL ni identificadores', () => {
    const t = JSON.stringify(DATOS);
    expect(t).not.toMatch(/https?:\/\//);
    expect(t).not.toMatch(/\d{7,}/);
  });
});

describe('P2 · el Demo B simulado completo pasa', () => {
  it('ninguna pieza falta ni queda sin comprobar, y la salida es 0', () => {
    const r = L.evaluarComercio(DATOS, demoB());
    expect(r.resumen).toEqual({ ok: 9, falta: 0, 'no-aplica': 0, 'sin-comprobar': 0 });
    expect(L.codigoDeSalida([r])).toBe(0);
  });
});

describe('P3 · prueba negada: quitar cada pieza falla y la nombra', () => {
  const quitar: Record<string, (h: ReturnType<typeof demoB>) => void> = {
    'minicrm': (h) => { h.crm.enlaceValido = false; },
    'catalogo': (h) => { h.catalogo.cantidad = 0; h.catalogo.externoActivo = false; },
    'listas-y-botones': (h) => { h.flujo = h.flujo.filter((n) => n !== 'Responder con botón'); },
    'qr': (h) => { h.cobros.qrRegistrado = false; },
    'direccion-con-mapa': (h) => { h.negocio.direccionConMapa = false; },
    'aviso-a-recepcion': (h) => { h.flujo = h.flujo.filter((n) => n !== 'Avisar al dueño'); },
    'tomar': (h) => { h.tenant.personaPuedeEscribir = false; },
    'medios': (h) => { (h.tenant as { guardarMedios: unknown }).guardarMedios = 'ausente'; },
    'usuarios': (h) => { h.miembros.admins = 0; },
  };
  it('hay una prueba negada por cada pieza del archivo', () => {
    expect(Object.keys(quitar).sort()).toEqual(DATOS.piezas.map((p: { id: string }) => p.id).sort());
  });
  for (const [id, f] of Object.entries(quitar)) {
    it(`sin «${id}» el alta falla y nombra la pieza`, () => {
      const h = demoB(); f(h);
      const r = L.evaluarComercio(DATOS, h);
      expect(L.codigoDeSalida([r])).toBe(1);
      expect(estados(h)[id]).toBe('falta');
      expect(Object.entries(estados(h)).filter(([, e]) => e === 'falta').map(([k]) => k)).toEqual([id]);
      expect(L.formatear('x', r)).toContain(`[${id}]: falta`);
    });
  }
  it('«Tomar» también exige consolaConversaciones === «nueva» (negada)', () => {
    for (const v of ['antigua', 'ausente', true]) {
      const h = demoB(); (h.tenant as { consolaConversaciones: unknown }).consolaConversaciones = v;
      expect(estados(h)['tomar'], String(v)).toBe('falta');
      expect(L.formatear('x', L.evaluarComercio(DATOS, h))).toContain('consolaConversaciones = nueva');
    }
  });
  it('el miniCRM también falla si falta su nodo en el flujo vivo (el caso del Demo B real sin planilla)', () => {
    const h = demoB(); h.flujo = h.flujo.filter((n) => n !== 'Buscar teléfono en planilla');
    expect(estados(h)['minicrm']).toBe('falta');
  });
  it('un comercio inexistente falla en todas', () => {
    const h = { ...demoB(), tenant: { existe: false } };
    expect(L.evaluarComercio(DATOS, h).resumen.falta).toBe(9);
  });
});

describe('P3a · catálogo externo', () => {
  it('con el externo encendido y la colección vacía, el catálogo es ok', () => {
    const h = demoB(); h.catalogo.cantidad = 0; h.catalogo.externoActivo = true;
    expect(estados(h)['catalogo']).toBe('ok');
  });
  it('NEGANDO: externo apagado y catálogo vacío es «falta»; y no se lee si no se pudo leer', () => {
    const h = demoB(); h.catalogo.cantidad = 0; h.catalogo.externoActivo = false;
    expect(estados(h)['catalogo']).toBe('falta');
    expect(L.formatear('x', L.evaluarComercio(DATOS, h))).toContain('catalogo.externoActivo');
    (h.catalogo as { externoActivo?: boolean }).externoActivo = undefined;
    expect(estados(h)['catalogo']).toBe('sin-comprobar');
  });
  it('flujos modulares: el webhook «Carrito del catálogo» (catálogo conectado a WhatsApp) cuenta; sin ningún nodo del catálogo, falta', () => {
    const base = ['Buscar teléfono en planilla', 'Responder con botón', 'Avisar al dueño', 'Guardar medio'];
    expect(estados({ ...demoB(), flujo: [...base, 'Carrito del catálogo'] })['catalogo']).toBe('ok');
    expect(estados({ ...demoB(), flujo: base })['catalogo']).toBe('falta');
  });
  it('el lector toma solo el booleano activo de config/pedidos', async () => {
    const T = 'tenants/mi-comercio';
    const mk = (pedidos?: Record<string, unknown>) => baseEnMemoria({ [T]: { modulos: [] }, ...(pedidos ? { [`${T}/config/pedidos`]: pedidos } : {}) }, {});
    expect((await S.leerHechos(mk({ catalogoExterno: { activo: true, monedas: ['BOB'] } }), 'mi-comercio')).catalogo.externoActivo).toBe(true);
    expect((await S.leerHechos(mk({ catalogoExterno: { activo: false } }), 'mi-comercio')).catalogo.externoActivo).toBe(false);
    expect((await S.leerHechos(mk(), 'mi-comercio')).catalogo.externoActivo).toBe(false);
  });
});

describe('P3b · medios: tres casos, sin nombres de comercio', () => {
  const con = (v: unknown) => { const h = demoB(); (h.tenant as { guardarMedios: unknown }).guardarMedios = v; return h; };
  it('true es ok', () => { expect(estados(con(true))['medios']).toBe('ok'); });
  it('false explícito es «no aplica» (exclusión declarada) y no hace fallar el alta', () => {
    const h = con(false); h.flujo = h.flujo.filter((n) => n !== 'Guardar medio');
    expect(estados(h)['medios']).toBe('no-aplica');
    const r = L.evaluarComercio(DATOS, h);
    expect(r.piezas.find((p: { id: string }) => p.id === 'medios').detalle.join()).toMatch(/exclusión declarada/);
    expect(L.codigoDeSalida([r])).toBe(0);
  });
  it('la bandera ausente es «falta»', () => {
    const h = con('ausente'); expect(estados(h)['medios']).toBe('falta');
    expect(L.codigoDeSalida([L.evaluarComercio(DATOS, h)])).toBe(1);
  });
  it('ni el JSON ni el código nombran comercios', () => {
    for (const r of ['docs/alta-cliente/piezas-del-alta.json', 'admin/scripts/plataforma/comprobar-piezas-alta.mjs', 'admin/scripts/plataforma/comprobar-piezas-alta-logica.mjs']) {
      expect(readFileSync(join(RAIZ, r), 'utf8'), r).not.toMatch(/bellido|walisuma|bermejo|qtaco|rroca/i);
    }
  });
});

describe('P4 · no aplica y sin comprobar', () => {
  it('sin el módulo Productos el catálogo «no aplica», no «falta»', () => {
    const h = demoB(); h.tenant.modulos = ['cobros', 'crm']; h.catalogo.cantidad = 0;
    expect(estados(h)['catalogo']).toBe('no-aplica');
    expect(L.codigoDeSalida([L.evaluarComercio(DATOS, h)])).toBe(0);
  });
  it('sin el módulo Cobros el QR «no aplica»', () => {
    const h = demoB(); h.tenant.modulos = ['productos']; h.cobros.qrRegistrado = false;
    expect(estados(h)['qr']).toBe('no-aplica');
  });
  it('con el miniCRM apagado a propósito (activo: false) «no aplica»; ausente cuenta como encendido', () => {
    const h = demoB(); h.crm = { activo: false, enlaceValido: false };
    expect(estados(h)['minicrm']).toBe('no-aplica');
    const h2 = demoB(); h2.crm = { activo: undefined as unknown as boolean, enlaceValido: false };
    expect(estados(h2)['minicrm']).toBe('falta');
  });
  it('sin el flujo vivo, las piezas que dependen de él quedan «sin comprobar» y la salida es 3, no 0', () => {
    const h = { ...demoB(), flujo: null };
    const e = estados(h);
    expect(e['listas-y-botones']).toBe('sin-comprobar');
    expect(e['aviso-a-recepcion']).toBe('sin-comprobar');
    expect(L.codigoDeSalida([L.evaluarComercio(DATOS, h)])).toBe(3);
  });
  it('una falla confirmada manda sobre lo no leído: la salida es 1', () => {
    const h = { ...demoB(), flujo: null }; h.miembros.admins = 0;
    expect(L.codigoDeSalida([L.evaluarComercio(DATOS, h)])).toBe(1);
  });
  it('una fuente que no se pudo leer (hecho indefinido) es «sin comprobar», no «falta»', () => {
    const h = demoB(); (h.catalogo as { cantidad?: number }).cantidad = undefined;
    expect(estados(h)['catalogo']).toBe('sin-comprobar');
  });
});

/** Una base en memoria con la forma mínima que usa el lector: getAll con máscara y count(). */
function baseEnMemoria(docs: Record<string, Record<string, unknown>>, cuentas: Record<string, number>, log: string[] = []) {
  const snap = (ruta: string) => ({ exists: ruta in docs, get: (c: string) => docs[ruta]?.[c] });
  return {
    doc: (ruta: string) => ({ ruta, collection: (n: string) => cole(`${ruta}/${n}`) }),
    getAll: async (ref: { ruta: string }) => { log.push(`get ${ref.ruta}`); return [snap(ref.ruta)]; },
  };
  function cole(ruta: string): unknown {
    return { where: () => cole(ruta + '?'), count: () => ({ get: async () => ({ data: () => ({ count: cuentas[ruta.replace(/\?+$/, '')] ?? 0 }) }) }) };
  }
}

describe('P5 · el lector arma los hechos', () => {
  const T = 'tenants/mi-comercio';
  const docs = {
    [T]: { modulos: ['productos', 'cobros', 'crm'], guardarMedios: true, consolaConversaciones: 'nueva', personaPuedeEscribir: true, personaPuedeEnviarMedios: true },
    [`${T}/enlaces/minicrm`]: { enlaceHoja: 'https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstu' },
    [`${T}/config/negocio`]: { ubicacionTienda: 'Calle 1', mapaTienda: 'https://maps.example/xyz' },
    [`${T}/config/venta`]: { mediaIdQr: 'valor-secreto-no-imprimir' },
  };
  it('lee los hechos y, con la lista de nodos, el Demo simulado completo pasa de punta a punta', async () => {
    const db = baseEnMemoria(docs, { [`${T}/catalogo`]: 3, [`${T}/miembros`]: 1 });
    const h = await S.leerHechos(db, 'mi-comercio', { leerFlujo: async () => ({ name: 'Asistente (mi-comercio)', nodes: demoB().flujo.map((name) => ({ name })) }) });
    expect(h.catalogo.cantidad).toBe(3);
    expect(h.cobros.qrRegistrado).toBe(true);
    expect(h.crm.enlaceValido).toBe(true);
    expect(JSON.stringify(h)).not.toContain('valor-secreto-no-imprimir');
    expect(JSON.stringify(h)).not.toContain('docs.google.com');
    const salida: string[] = [];
    const codigo = await S.ejecutar({ tenant: 'mi-comercio', piezas: join(RAIZ, 'docs/alta-cliente/piezas-del-alta.json') }, { hechos: h, log: (t: string) => salida.push(t) });
    expect(codigo).toBe(0);
    expect(salida.join('\n')).not.toContain('valor-secreto-no-imprimir');
  });
  it('sin el flujo vivo la salida es 3; con un nodo menos, 1', async () => {
    const db = baseEnMemoria(docs, { [`${T}/catalogo`]: 3, [`${T}/miembros`]: 1 });
    const sin = await S.leerHechos(db, 'mi-comercio');
    expect(sin.flujo).toBeNull();
    expect(await S.ejecutar({ tenant: 'x', piezas: join(RAIZ, 'docs/alta-cliente/piezas-del-alta.json') }, { hechos: sin, log: () => {} })).toBe(3);
    const falta = await S.leerHechos(db, 'mi-comercio', { leerFlujo: async () => ({ name: 'Asistente (mi-comercio)', nodes: [{ name: 'Guardar medio' }] }) });
    expect(await S.ejecutar({ tenant: 'x', piezas: join(RAIZ, 'docs/alta-cliente/piezas-del-alta.json') }, { hechos: falta, log: () => {} })).toBe(1);
  });
  it('dirección con mapa: basta el par del core (direccion + direccionMaps), basta el de venta digital, y un par a medias no vale', async () => {
    const hechosCon = async (negocio: Record<string, unknown>) => (await S.leerHechos(baseEnMemoria({ ...docs, [`${T}/config/negocio`]: negocio }, {}), 'mi-comercio')).negocio.direccionConMapa;
    expect(await hechosCon({ direccion: 'Av. Uno 1', direccionMaps: 'https://maps.example/a' })).toBe(true);
    expect(await hechosCon({ ubicacionTienda: 'Calle 1', mapaTienda: 'https://maps.example/b' })).toBe(true);
    expect(await hechosCon({ direccion: 'Av. Uno 1' })).toBe(false);
    expect(await hechosCon({ direccion: 'Av. Uno 1', mapaTienda: 'https://maps.example/b' })).toBe(false);
    expect(await hechosCon({ direccion: 'Av. Uno 1', direccionMaps: 'http://maps.example/a' })).toBe(false);
  });
  it('--env: un flujo vivo de OTRO comercio sale con 2 y no da nada por comprobado', async () => {
    const db = baseEnMemoria(docs, { [`${T}/catalogo`]: 3, [`${T}/miembros`]: 1 });
    const nodos = demoB().flujo.map((name) => ({ name }));
    const ajeno = await S.leerHechos(db, 'mi-comercio', { leerFlujo: async () => ({ name: 'Asistente de otro-negocio (otro-negocio)', nodes: nodos }) });
    expect(ajeno.flujoAjeno).toBe(true);
    expect(ajeno.flujo).toBeNull();
    const salida: string[] = [];
    expect(await S.ejecutar({ tenant: 'mi-comercio', piezas: join(RAIZ, 'docs/alta-cliente/piezas-del-alta.json') }, { hechos: ajeno, log: (x: string) => salida.push(x) })).toBe(2);
    expect(salida.join('')).not.toContain('[minicrm]');
    for (const name of ['Asistente (mi-comercio)', 'NovuChat Mi Comercio — Venta']) {
      expect((await S.leerHechos(db, 'mi-comercio', { leerFlujo: async () => ({ name, nodes: nodos }) })).flujoAjeno, name).toBe(false);
    }
    const porConfig = { name: 'Sin nombre', nodes: [...nodos, { name: 'Config base', parameters: { tenantId: 'mi-comercio' } }] };
    expect((await S.leerHechos(db, 'mi-comercio', { leerFlujo: async () => porConfig })).flujoAjeno).toBe(false);
    expect(L.flujoEsDelTenant({ name: 'x (mi-comercio-2)', nodes: [] }, 'mi-comercio')).toBe(false);
  });
  it('una lectura que falla deja el hecho sin comprobar, no en verde', async () => {
    const roto = { doc: (ruta: string) => ({ ruta, collection: () => ({ where: () => ({}), count: () => { throw new Error('x'); } }) }), getAll: async () => { throw new Error('x'); } };
    const h = await S.leerHechos(roto, 'mi-comercio');
    expect(h.tenant.existe).toBeUndefined();
    expect(await S.ejecutar({ tenant: 'x', piezas: join(RAIZ, 'docs/alta-cliente/piezas-del-alta.json') }, { hechos: h, log: () => {} })).not.toBe(0);
  });
  it('la lectura solo usa getAll y count: ninguna escritura', () => {
    const t = readFileSync(join(RAIZ, 'admin/scripts/plataforma/comprobar-piezas-alta.mjs'), 'utf8');
    const codigo = t.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    expect(codigo).not.toMatch(/\.(set|update|delete|create|runTransaction|batch)\(/);
  });
});

describe('P5b · argumentos y salvaguarda (negando primero)', () => {
  const env = { GCP_PROJECT_ID_STAGING: 'proy-staging-x', GCP_PROJECT_ID_PROD: 'proy-prod-y' };
  it('rechaza sin tenant, sin fuente, opciones desconocidas y tenants reservados', () => {
    expect(S.analizarArgumentos([], env).ok).toBe(false);
    expect(S.analizarArgumentos(['--tenant', 'mi-comercio'], env).ok).toBe(false);
    expect(S.analizarArgumentos(['--tenant', 'mi-comercio', '--entorno', 'produccion', '--aplicar', 'x'], env).ok).toBe(false);
    expect(S.analizarArgumentos(['--tenant', 'demo-b', '--entorno', 'produccion'], env).ok).toBe(false);
    expect(S.analizarArgumentos(['--tenant', 'mi-comercio', '--proyecto', 'otro-proyecto-z'], env).ok).toBe(false);
  });
  it('acepta un entorno de la lista blanca y el modo simulado, sin imprimir el id del proyecto', () => {
    const a = S.analizarArgumentos(['--tenant', 'mi-comercio', '--entorno', 'produccion'], env);
    expect(a.ok).toBe(true);
    expect(a.cfg.entorno).toBe('produccion');
    expect(S.analizarArgumentos(['--tenant', 'mi-comercio', '--simulado', 'x.json'], {}).ok).toBe(true);
    expect(S.analizarArgumentos(['--tenant', 'mi-comercio', '--simulado', 'x.json', '--entorno', 'staging'], env).ok).toBe(false);
  });
});

describe('P5c · el envoltorio scripts/comprobar-piezas-alta.sh', () => {
  const ENV = join(RAIZ, 'scripts', 'comprobar-piezas-alta.sh');
  const texto = readFileSync(ENV, 'utf8');
  it('sigue el patrón de los envoltorios de lectura y no admite escribir', () => {
    expect(texto.startsWith('#!/bin/bash -p')).toBe(true);
    expect(texto).toContain('resolver_proyecto "$ENTORNO"');
    expect(texto).toMatch(/\|\s*\{\s*trap '' INT;\s*filtrar_valores/);
    expect(texto).toContain('xtrace');
    expect(texto).not.toMatch(/--aplicar\)/);
  });
  it('NEGANDO: rechaza con 2, sin leer nada, un tenant reservado, un entorno raro, --aplicar y un --env no absoluto', () => {
    const casos = [['--tenant', 'demo-b', '--entorno', 'produccion'], ['--tenant', 'mi-comercio', '--entorno', 'otro'], ['--tenant', 'mi-comercio', '--entorno', 'produccion', '--aplicar'],
      ['--tenant', 'mi-comercio', '--entorno', 'produccion', '--env', '.env.x'], ['--tenant', 'mi-comercio', '--tenant', 'otro-comercio', '--entorno', 'produccion']];
    for (const a of casos) expect(spawnSync(ENV, a, { encoding: 'utf8', env: entornoDelEmulador(undefined) }).status, a.join(' ')).toBe(2);
  });
});

describe('P6 · el alta lo exige', () => {
  const leer = (r: string) => readFileSync(join(RAIZ, r), 'utf8');
  it('el RUNBOOK, el agente alta-cliente y el workflow nombran el script y la regla de no terminar si falla', () => {
    for (const r of ['docs/alta-cliente/RUNBOOK.md', '.claude/agents/alta-cliente.md', '.claude/workflows/alta-cliente.js']) {
      const t = leer(r);
      expect(t, r).toContain('comprobar-piezas-alta');
      expect(t, r).not.toContain('node admin/scripts/plataforma/comprobar-piezas-alta.mjs');
      expect(t, r).toContain('piezas-del-alta.json');
    }
  });
});
