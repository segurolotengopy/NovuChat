/**
 * `scripts/plataforma/aplicar-alias-ars.mjs` — ESCRIBE `aliasArActivo` y `aliasAr` en `tenants/{id}/config/cobros`
 * (lo que lee `aliasDelTenant` en `functions/src/modulos/cobros/aliasArs.ts`). Calcado de `aplicar-catalogo-externo.test.ts`;
 * reutiliza las piezas de proyecto y respaldo de `aplicar-consola-conversaciones.mjs`, que ya tienen su prueba.
 *
 * Sin emulador ni nube: lógica pura y una base en memoria. Los documentos y el alias son sintéticos (`tienda.ejemplo.ar`).
 *   A1. Argumentos y salvaguarda (negando primero): forma del alias, largo, producción con confirmación, la misma forma que el servidor.
 *   A2. Seco por omisión, `--aplicar` con respaldo, una escritura de SOLO las claves del alias, `--apagar`, nunca imprime el alias.
 *   A3. Revertir (restaura o elimina; no pisa un cambio ajeno) y `--crear-documento`.
 *   A4. El texto del script.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(aqui, '..', '..', 'scripts', 'plataforma', 'aplicar-alias-ars.mjs');
type Cfg = Record<string, unknown>;
const mod = await import('../../scripts/plataforma/aplicar-alias-ars.mjs') as unknown as {
  analizarArgumentos: (argv: string[], env?: Record<string, string>, op?: Record<string, unknown>) => { ok: boolean; problemas?: string[]; cfg?: Cfg };
  formaValida: (alias: unknown) => boolean;
  formaDelServidor: (texto?: string) => RegExp;
  leerAliasDeArchivo: (ruta: string) => { ok: boolean; alias?: string; motivo?: string };
  leerRespaldo: (ruta: string, o: { entorno: string; tenant: string }) => { ok: boolean; motivo?: string };
  ejecutar: (cfg: Cfg, deps: Record<string, unknown>) => Promise<number>;
  formasDeArs2: (texto?: string) => { cvu: RegExp; titular: RegExp; enlaceLargoMaximo: number; hosts: string[] };
  cvuValido: (v: unknown) => boolean;
  titularValido: (v: unknown) => boolean;
  enlaceValido: (v: unknown) => boolean;
  enlaceNormalizado: (v: unknown) => string | null;
  dentroDelRepositorio: (real: string, raiz?: string) => boolean;
  leerCvuDeArchivo: (ruta: string) => { ok: boolean; cvu?: string; motivo?: string };
  leerTitularDeArchivo: (ruta: string) => { ok: boolean; titular?: string; motivo?: string };
  leerEnlaceDeArchivo: (ruta: string) => { ok: boolean; enlace?: string; motivo?: string };
};
const conv = await import('../../scripts/plataforma/aplicar-consola-conversaciones.mjs') as unknown as {
  comprobarRespaldo: (r: unknown, o?: Record<string, unknown>) => { ok: boolean; real?: string };
};

const PROY = 'demo-novuchat-pruebas';
const ENV_EMU = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:1' };
const ENV_REAL = { GCP_PROJECT_ID_STAGING: 'proyecto-ficticio-staging', GCP_PROJECT_ID_PROD: 'proyecto-ficticio-prod' };

const ALIAS = 'tienda.ejemplo.ar';
const ALIAS_OTRO = 'otra.tienda.ejemplo';
const ALIAS_AJENO = 'cambio.ajeno.ejemplo';
const ACTIVAR = { aliasArActivo: true, aliasAr: ALIAS };
const APAGAR = { aliasArActivo: false };

const dirs: string[] = [];
const nuevoDir = () => { const d = mkdtempSync(join('/tmp', 'alias-ars-')); chmodSync(d, 0o700); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const rutaRespaldo = () => join(nuevoDir(), 'respaldo.json');
const archivoConAlias = (lineas: string[]) => { const r = join(nuevoDir(), 'cliente.txt'); writeFileSync(r, lineas.join('\n')); return r; };

const FICHA = { nombre: 'Tienda Sintetica', flujos: ['venta'] };
const COBROS = { otraClave: 'intacta', tope: 7 };

/** Una Firestore en memoria con la ficha y `config/cobros`: cuenta escrituras y puede cambiar entre la lectura y la escritura. */
function baseDe(cobros: Record<string, unknown> | null, opciones: { cambiaAntesDeEscribir?: boolean; otroCreaAntes?: boolean; injertaTrasCrear?: boolean } = {}) {
  let datos = cobros === null ? null : { ...cobros };
  let hora = 1;
  const lecturas: { campos: string[] | undefined; docs: number }[] = [];
  const escrituras: { campos: Record<string, unknown> }[] = [];
  const snap = (d: Record<string, unknown> | null, mascara?: string[]) => ({
    exists: d !== null,
    data: () => (d === null ? undefined : Object.fromEntries(Object.entries(d).filter(([k]) => !mascara || mascara.includes(k)))),
    updateTime: d === null ? undefined : { toDate: () => new Date(hora * 1000), hora },
  });
  const refCobros = {
    es: 'cobros',
    get: async () => snap(datos),
    create: async (campos: Record<string, unknown>) => {
      if (opciones.otroCreaAntes) { datos = { creadoPorOtro: true }; hora += 1; }
      if (datos !== null) throw Object.assign(new Error('ya existe'), { code: 6 });
      datos = { ...campos };
      if (opciones.injertaTrasCrear) datos = { ...datos, injertado: 1 };
      hora += 1;
      escrituras.push({ campos });
    },
    delete: async (pre: { lastUpdateTime: { hora: number } }) => {
      if (datos === null) throw Object.assign(new Error('no existe'), { code: 5 });
      if (pre.lastUpdateTime.hora !== hora) throw Object.assign(new Error('precondición'), { code: 9 });
      datos = null;
      hora += 1;
      escrituras.push({ campos: { __documento_borrado: true } });
    },
    update: async (campos: Record<string, unknown>, pre: { lastUpdateTime: { hora: number } }) => {
      if (opciones.cambiaAntesDeEscribir) { hora += 1; datos = { ...(datos ?? {}), otro: 'cambio-ajeno' }; }
      if (pre.lastUpdateTime.hora !== hora) throw Object.assign(new Error('precondición'), { code: 9 });
      for (const [k, v] of Object.entries(campos)) {
        if (v && typeof v === 'object' && (v as { __borrar?: boolean }).__borrar) delete (datos as Record<string, unknown>)[k];
        else (datos as Record<string, unknown>)[k] = v;
      }
      hora += 1;
      escrituras.push({ campos });
    },
  };
  const refFicha = { es: 'ficha', update: async () => { throw new Error('la ficha no se escribe'); } };
  return {
    escrituras, lecturas, datos: () => datos,
    /** Otro proceso cambia el documento después de la corrida. */
    cambiarAjeno: (campos: Record<string, unknown>) => { datos = { ...(datos ?? {}), ...campos }; hora += 1; },
    db: {
      doc: (ruta: string) => (ruta.endsWith('/config/cobros') ? refCobros : refFicha),
      getAll: async (...args: unknown[]) => {
        const o = args[args.length - 1] as { fieldMask?: string[] };
        const refs = args.slice(0, -1) as { es: string }[];
        lecturas.push({ campos: o?.fieldMask, docs: refs.length });
        return refs.map((r) => (r.es === 'cobros' ? snap(datos, o?.fieldMask) : snap(FICHA, o?.fieldMask)));
      },
    },
    FieldValue: { delete: () => ({ __borrar: true }) },
  };
}
const correr = async (cfg: Cfg, b: ReturnType<typeof baseDe>, extraDeps: Record<string, unknown> = {}) => {
  const salida: string[] = [];
  const codigo = await mod.ejecutar(cfg, { db: b.db, FieldValue: b.FieldValue, log: (t: string) => salida.push(t), ...extraDeps });
  return { codigo, salida: salida.join('\n') };
};
const cfgDe = (extra: Cfg = {}): Cfg => {
  const c: Cfg = { proyecto: PROY, entorno: 'emulador', tenant: 'tienda-prueba', valor: ACTIVAR, aplicar: false, revertir: false, crearDocumento: false, respaldo: null, ...extra };
  if (typeof c['respaldo'] === 'string' && !('respaldoResuelto' in c)) c['respaldoResuelto'] = conv.comprobarRespaldo(c['respaldo'], { permitirExistente: true }).real ?? null;
  return c;
};

describe('A1. argumentos y salvaguarda (puros)', () => {
  const base = ['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias', ALIAS];
  const problemas = (argv: string[], env: Record<string, string> = ENV_EMU, opciones: Record<string, unknown> = {}) => {
    const r = mod.analizarArgumentos(argv, env, opciones);
    expect(r.ok, JSON.stringify(r)).toBe(false);
    return (r.problemas ?? []).join(' | ');
  };

  it('la invocación completa es válida y queda en seco; --apagar escribe solo aliasArActivo=false', () => {
    const r = mod.analizarArgumentos(base, ENV_EMU);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.cfg?.['valor']).toEqual(ACTIVAR);
    expect(r.cfg?.['aplicar']).toBe(false);
    const a = mod.analizarArgumentos(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--apagar'], ENV_EMU);
    expect(a.ok, JSON.stringify(a)).toBe(true);
    expect(a.cfg?.['valor']).toEqual(APAGAR);
  });

  it('NEGADO: forma inválida (espacio, acento, @, barra); y el mensaje NO repite el alias', () => {
    for (const malo of ['con espacio.ar', 'tienda' + '@' + 'ejemplo.ar', 'tiendá.ejemplo', 'tienda/ejemplo.ar']) {
      const p = problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias', malo]);
      expect(p).toContain('forma inválida');
      expect(p).not.toContain(malo);
    }
  });

  it('NEGADO: menos de 6 y más de 30 caracteres; 6 y 30 valen; se recorta el borde', () => {
    const con = (a: string) => mod.analizarArgumentos(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias', a], ENV_EMU);
    expect(con('abcde').ok).toBe(false);
    expect(con('a'.repeat(31)).ok).toBe(false);
    expect(con('abcdef').ok).toBe(true);
    expect(con('a'.repeat(30)).ok).toBe(true);
    expect(con(`  ${ALIAS}  `).cfg?.['valor']).toEqual(ACTIVAR);
    expect(problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias', 'abcde'])).toContain('longitud 5');
  });

  it('la forma es LA DEL SERVIDOR: se lee de la línea ALIAS_DE_CONFIG de aliasArs.ts (texto, no importación) y cumple la batería', () => {
    // Zona Plataforma no importa de Módulos (fronteras.test.ts): la fuente se lee como TEXTO y se compara la expresión.
    const fuente = readFileSync(join(aqui, '..', '..', 'functions', 'src', 'modulos', 'cobros', 'aliasArs.ts'), 'utf8');
    const linea = /^const ALIAS_DE_CONFIG = \/(.+)\/;\s*$/m.exec(fuente);
    expect(linea).not.toBeNull();
    expect(mod.formaDelServidor(fuente).source).toBe(new RegExp(linea![1]!).source);
    const muestras: [string, boolean][] = [
      ['abcdef', true], ['a'.repeat(30), true], ['a'.repeat(31), false], ['abcde', false], [ALIAS, true], ['con espacio', false],
      ['tienda' + '@' + 'x.ar', false], ['Mi.Alias-1_x', true], ['ñandu.alias', false], ['', false],
    ];
    for (const [m, esperado] of muestras) expect(mod.formaValida(m), m).toBe(esperado);
    // si la línea del servidor no se encuentra, el script no corre (falla cerrado)
    expect(() => mod.formaDelServidor('export const OTRA = 1;')).toThrow();
  });

  it('--alias-de-archivo toma la PRIMERA línea «Alias:»; sin esa línea, o con alias inválido, se rechaza sin imprimir el contenido', () => {
    const ok = archivoConAlias(['Titular: Fulano Ejemplo', `Alias: ${ALIAS}`, `Alias: ${ALIAS_OTRO}`]);
    expect(mod.leerAliasDeArchivo(ok)).toEqual({ ok: true, alias: ALIAS });
    const r = mod.analizarArgumentos(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias-de-archivo', ok], ENV_EMU);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.cfg?.['valor']).toEqual(ACTIVAR);
    const sin = archivoConAlias(['Titular: Fulano Ejemplo', 'CVU: 0000000000']);
    const p1 = problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias-de-archivo', sin]);
    expect(p1).toContain('«Alias:»');
    expect(p1).not.toContain('Fulano');
    const mala = archivoConAlias(['Alias: con espacio.ar']);
    expect(problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias-de-archivo', mala])).toContain('forma inválida');
    expect(mod.leerAliasDeArchivo(join(nuevoDir(), 'no-existe.txt')).ok).toBe(false);
  });

  it('NEGADO: sin alias ni --apagar; los dos orígenes a la vez; --apagar con alias; sin tenant; varios comercios; opciones desconocidas o repetidas', () => {
    expect(problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba'])).toContain('falta --alias');
    expect(problemas([...base, '--alias-de-archivo', archivoConAlias([`Alias: ${ALIAS}`])])).toContain('no los dos');
    expect(problemas([...base, '--apagar'])).toContain('--apagar no se combina');
    expect(problemas(['--proyecto', PROY, '--alias', ALIAS])).toContain('falta --tenant');
    expect(problemas(['--proyecto', PROY, '--tenant', 'a-uno,b-dos', '--alias', ALIAS])).toContain('UN solo comercio');
    expect(problemas([...base, '--otra', 'x'])).toContain('opción desconocida');
    expect(problemas([...base, '--alias', ALIAS_OTRO])).toContain('opción repetida');
  });

  it('NEGADO: tenant excluido (NOVUCHAT_TENANTS_EXCLUIDOS)', () => {
    expect(problemas(base, { ...ENV_EMU, NOVUCHAT_TENANTS_EXCLUIDOS: 'tienda-prueba' })).toContain('EXCLUIDO');
  });

  it('NEGADO: falta --confirmo-produccion; proyecto fuera de la lista blanca; confirmación de otro comercio; confirmación fuera de producción', () => {
    expect(problemas(['--proyecto', 'otro-proyecto-real', '--tenant', 'tienda-prueba', '--alias', ALIAS], ENV_REAL)).toContain('lista blanca');
    const prod = ['--proyecto', 'proyecto-ficticio-prod', '--tenant', 'tienda-prueba', '--alias', ALIAS];
    expect(mod.analizarArgumentos(prod, ENV_REAL).ok).toBe(true); // seco: se permite sin confirmación
    const resp = rutaRespaldo();
    expect(problemas([...prod, '--aplicar', '--respaldo', resp], ENV_REAL)).toContain('--confirmo-produccion');
    expect(problemas([...prod, '--aplicar', '--respaldo', resp, '--confirmo-produccion', 'otro-comercio'], ENV_REAL)).toContain('no coincide');
    expect(mod.analizarArgumentos([...prod, '--aplicar', '--respaldo', resp, '--confirmo-produccion', 'tienda-prueba'], ENV_REAL).ok).toBe(true);
    expect(problemas([...base, '--confirmo-produccion', 'tienda-prueba'])).toContain('solo se usa contra producción');
    // --apagar también exige la confirmación para aplicar en producción
    expect(problemas(['--proyecto', 'proyecto-ficticio-prod', '--tenant', 'tienda-prueba', '--apagar', '--aplicar', '--respaldo', rutaRespaldo()], ENV_REAL)).toContain('--confirmo-produccion');
  });

  it('NEGADO: --aplicar sin respaldo; respaldo dentro del repositorio; --revertir sin respaldo o con --alias/--apagar/--crear-documento; --crear-documento con --apagar', () => {
    expect(problemas([...base, '--aplicar'])).toContain('--aplicar exige --respaldo');
    expect(problemas([...base, '--aplicar', '--respaldo', join(aqui, 'respaldo.json')])).toMatch(/respaldo[^|]*(duradero|dentro del proyecto)/);
    // Una ruta permitida por `comprobarRespaldo` (en /tmp) pero DENTRO del repositorio (la raíz inyectada): el script la rechaza.
    const dentro = nuevoDir();
    expect(problemas([...base, '--aplicar', '--respaldo', join(dentro, 'respaldo.json')], ENV_EMU, { raiz: dentro })).toContain('FUERA del repositorio');
    expect(mod.dentroDelRepositorio(join(dentro, 'x', 'r.json'), dentro)).toBe(true);
    expect(mod.dentroDelRepositorio(join(nuevoDir(), 'r.json'), dentro)).toBe(false);
    expect(problemas(['--revertir', '--proyecto', PROY, '--tenant', 'tienda-prueba'])).toContain('--revertir exige --respaldo');
    for (const extra of [['--alias', ALIAS], ['--apagar'], ['--crear-documento']]) {
      expect(problemas(['--revertir', '--proyecto', PROY, '--tenant', 'tienda-prueba', ...extra, '--respaldo', rutaRespaldo()])).toContain('--revertir no admite');
    }
    expect(problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--apagar', '--crear-documento'])).toContain('--crear-documento no se combina con --apagar');
  });
});

describe('A2. seco, aplicar, una escritura de solo las claves del alias', () => {
  it('el seco NO escribe, lee solo las dos claves y la ficha, sale 1 y NO imprime el alias', async () => {
    const b = baseDe({ ...COBROS });
    const r = await correr(cfgDe(), b);
    expect(r.codigo).toBe(1);
    expect(b.escrituras).toEqual([]);
    expect(b.lecturas).toHaveLength(1);
    expect(b.lecturas[0]?.campos?.slice().sort()).toEqual(['aliasAr', 'aliasArActivo', 'nombre']);
    expect(r.salida).toContain('ausente');
    expect(r.salida).toContain('presente (longitud 17, forma válida)');
    expect(r.salida).not.toContain(ALIAS);
  });

  it('el seco con un alias previo distinto tampoco imprime ni el previo ni el nuevo', async () => {
    const b = baseDe({ ...COBROS, aliasArActivo: true, aliasAr: ALIAS_OTRO });
    const r = await correr(cfgDe(), b);
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain(`longitud ${ALIAS_OTRO.length}`);
    expect(r.salida).not.toContain(ALIAS_OTRO);
    expect(r.salida).not.toContain(ALIAS);
  });

  it('es idempotente: si ya está lo pedido, sale 0 sin escribir (y sin respaldo)', async () => {
    const b = baseDe({ ...COBROS, ...ACTIVAR });
    const r = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), b);
    expect(r.codigo).toBe(0);
    expect(b.escrituras).toEqual([]);
  });

  it('--aplicar guarda el respaldo, escribe SOLO aliasArActivo y aliasAr con precondición, relee y no toca otra clave; nada imprime el alias', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    const r = await correr(cfgDe({ aplicar: true, respaldo: resp }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.escrituras).toHaveLength(1);
    expect(Object.keys(b.escrituras[0]!.campos).sort()).toEqual(['aliasAr', 'aliasArActivo']);
    expect(b.datos()).toEqual({ ...COBROS, ...ACTIVAR });
    expect(b.lecturas).toHaveLength(2); // 1 lectura + 1 relectura
    expect(r.salida).not.toContain(ALIAS);
    const texto = readFileSync(resp, 'utf8');
    expect(texto).not.toContain(ALIAS); // del nuevo, el respaldo guarda solo su huella
    expect(JSON.parse(texto)).toMatchObject({ campo: 'aliasAr', tenant: 'tienda-prueba', claves: ['aliasArActivo', 'aliasAr'], previo: { aliasArActivo: { presente: false }, aliasAr: { presente: false } } });
    expect(mod.leerRespaldo(resp, { entorno: 'emulador', tenant: 'tienda-prueba' }).ok).toBe(true);
  });

  it('--apagar escribe SOLO aliasArActivo=false y deja aliasAr como estaba', async () => {
    const b = baseDe({ ...COBROS, ...ACTIVAR });
    const r = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo(), valor: APAGAR }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.escrituras).toHaveLength(1);
    expect(Object.keys(b.escrituras[0]!.campos)).toEqual(['aliasArActivo']);
    expect(b.datos()).toEqual({ ...COBROS, aliasArActivo: false, aliasAr: ALIAS });
    expect(r.salida).not.toContain(ALIAS);
  });

  it('--apagar con el interruptor ya apagado sale 0 sin escribir (aunque haya alias)', async () => {
    const b = baseDe({ ...COBROS, aliasArActivo: false, aliasAr: ALIAS });
    const r = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo(), valor: APAGAR }), b);
    expect(r.codigo).toBe(0);
    expect(b.escrituras).toEqual([]);
  });

  it('NEGADO: si el documento cambia entre la lectura y la escritura, aborta sin escribir (3)', async () => {
    const b = baseDe({ ...COBROS }, { cambiaAntesDeEscribir: true });
    const r = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), b);
    expect(r.codigo).toBe(3);
    expect(b.escrituras).toEqual([]);
    expect((b.datos() as Record<string, unknown>)['aliasAr']).toBeUndefined();
  });

  it('NEGADO: config/cobros inexistente (1, sin escribir ni respaldo); forma previa irreconocible (2); respaldo ya existente (2)', async () => {
    const resp = rutaRespaldo();
    const sin = baseDe(null);
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp }), sin)).codigo).toBe(1);
    expect(sin.escrituras).toEqual([]);
    const rara = baseDe({ ...COBROS, aliasArActivo: 'si' });
    expect((await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), rara)).codigo).toBe(2);
    expect(rara.escrituras).toEqual([]);
    const primera = baseDe({ ...COBROS });
    const unico = rutaRespaldo();
    expect((await correr(cfgDe({ aplicar: true, respaldo: unico }), primera)).codigo).toBe(0);
    const segunda = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ aplicar: true, respaldo: unico }), segunda)).codigo).toBe(2);
    expect(segunda.escrituras).toEqual([]);
  });

  it('NEGADO: comercio excluido por el NOMBRE de la ficha (2, sin respaldo ni escritura)', async () => {
    const b = baseDe({ ...COBROS });
    const resp = rutaRespaldo();
    const r = await correr(cfgDe({ aplicar: true, respaldo: resp }), b, { env: { NOVUCHAT_TENANTS_EXCLUIDOS: 'tienda-prueba' } });
    expect(r.codigo).toBe(2);
    expect(b.escrituras).toEqual([]);
  });
});

describe('A3. revertir y --crear-documento', () => {
  it('si las claves no existían, las ELIMINA y deja intacto el resto del documento', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp }), b)).codigo).toBe(0);
    const seco = await correr(cfgDe({ revertir: true, respaldo: resp, valor: null }), b);
    expect(seco.codigo).toBe(1);
    expect(b.escrituras).toHaveLength(1);
    const r = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.datos()).toEqual({ ...COBROS });
    expect(r.salida).not.toContain(ALIAS);
    // repetir: ya está como el respaldo
    expect((await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b)).codigo).toBe(0);
  });

  it('si existían, restaura los valores previos exactos (alias y interruptor)', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS, aliasArActivo: false, aliasAr: ALIAS_OTRO });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp }), b)).codigo).toBe(0);
    expect(b.datos()).toEqual({ ...COBROS, ...ACTIVAR });
    const r = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.datos()).toEqual({ ...COBROS, aliasArActivo: false, aliasAr: ALIAS_OTRO });
    expect(r.salida).not.toContain(ALIAS_OTRO);
  });

  it('revertir un --apagar restaura solo el interruptor', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS, ...ACTIVAR });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp, valor: APAGAR }), b)).codigo).toBe(0);
    expect((await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b)).codigo).toBe(0);
    expect(b.datos()).toEqual({ ...COBROS, ...ACTIVAR });
  });

  it('NEGADO: revertir NO pisa un cambio ajeno (el alias cambiado después, o el interruptor): sale 2 sin escribir', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp }), b)).codigo).toBe(0);
    b.cambiarAjeno({ aliasAr: ALIAS_AJENO });
    const antes = b.escrituras.length;
    const r = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(r.codigo).toBe(2);
    expect(b.escrituras).toHaveLength(antes);
    expect((b.datos() as Record<string, unknown>)['aliasAr']).toBe(ALIAS_AJENO);
    expect(r.salida).not.toContain(ALIAS_AJENO);
    b.cambiarAjeno({ aliasAr: ALIAS, aliasArActivo: false });
    expect((await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b)).codigo).toBe(2);
  });

  it('NEGADO: un campo ajeno cambiado después de aplicar se conserva al revertir (solo se escriben las claves del alias)', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp }), b)).codigo).toBe(0);
    b.cambiarAjeno({ otraClave: 'cambiada-por-otro' });
    expect((await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b)).codigo).toBe(0);
    expect(b.datos()).toEqual({ ...COBROS, otraClave: 'cambiada-por-otro' });
  });

  it('NEGADO: un respaldo de otro comercio, de otro entorno o mal formado se rechaza (2)', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp }), b)).codigo).toBe(0);
    expect(mod.leerRespaldo(resp, { entorno: 'emulador', tenant: 'otro-comercio' }).motivo).toContain('otro comercio');
    expect(mod.leerRespaldo(resp, { entorno: 'staging', tenant: 'tienda-prueba' }).motivo).toContain('otro entorno');
    const malo = JSON.parse(readFileSync(resp, 'utf8'));
    malo.claves = ['aliasArActivo', 'otraClave'];
    const rutaMala = rutaRespaldo();
    writeFileSync(rutaMala, JSON.stringify(malo), { mode: 0o600 });
    expect(mod.leerRespaldo(rutaMala, { entorno: 'emulador', tenant: 'tienda-prueba' }).ok).toBe(false);
  });

  it('--crear-documento: sin la opción un documento ausente NO se crea (1); con ella se crea con SOLO las dos claves y se revierte borrándolo', async () => {
    const sin = baseDe(null);
    expect((await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), sin)).codigo).toBe(1);
    expect(sin.escrituras).toEqual([]);
    const resp = rutaRespaldo();
    const b = baseDe(null);
    const seco = await correr(cfgDe({ crearDocumento: true }), b);
    expect(seco.codigo).toBe(1);
    expect(seco.salida).toContain('se CREARÍA');
    expect(b.escrituras).toEqual([]);
    const r = await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: resp }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.datos()).toEqual(ACTIVAR);
    expect(b.escrituras).toHaveLength(1);
    // idempotente
    expect((await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: rutaRespaldo() }), b)).codigo).toBe(0);
    const rev = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(rev.codigo, rev.salida).toBe(0);
    expect(b.datos()).toBeNull();
  });

  it('NEGADO: --crear-documento con un documento que ya existe con otro contenido sale 2; si otro lo crea antes, create() falla (3); un campo inyectado tras crear sale 3', async () => {
    const existente = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: rutaRespaldo() }), existente)).codigo).toBe(2);
    expect(existente.escrituras).toEqual([]);
    const carrera = baseDe(null, { otroCreaAntes: true });
    expect((await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: rutaRespaldo() }), carrera)).codigo).toBe(3);
    expect(carrera.datos()).toEqual({ creadoPorOtro: true });
    const injerto = baseDe(null, { injertaTrasCrear: true });
    expect((await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: rutaRespaldo() }), injerto)).codigo).toBe(3);
  });

  it('NEGADO: revertir un documento creado con contenido ajeno sale 2 sin borrar', async () => {
    const resp = rutaRespaldo();
    const b = baseDe(null);
    expect((await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: resp }), b)).codigo).toBe(0);
    b.cambiarAjeno({ otraClave: 'ajena' });
    const r = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(r.codigo).toBe(2);
    expect(b.datos()).not.toBeNull();
  });
});

describe('A4. el texto del script', () => {
  const crudo = readFileSync(SCRIPT, 'utf8');
  const texto = crudo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  it('sus escrituras son `ref.update` de las claves, `ref.create` con solo ellas y el borrado de lo que creó; no usa set ni batch', () => {
    expect(texto.match(/ref\.update\(/g)).toHaveLength(1); // (el otro `.update(` del archivo es el del hash SHA-256)
    expect(texto.match(/\.create\(/g)).toHaveLength(1);
    expect(texto.match(/ref\.delete\(/g)).toHaveLength(1);
    expect(texto).toContain("const ACTIVO = 'aliasArActivo'");
    expect(texto).toContain("const ALIAS = 'aliasAr'");
    expect(texto).toContain('config/cobros');
    expect(texto).not.toMatch(/\.set\(|batch\(|runTransaction|bulkWriter/);
  });
  it('no escribe el alias en el texto, no lo imprime y no lee variables de entorno de secretos ni imprime el proyecto', () => {
    expect(crudo).not.toContain(ALIAS);
    expect(texto).not.toMatch(/process\.env\.[A-Z_]*(KEY|SECRET|TOKEN)/);
    expect(texto).not.toMatch(/console\.(log|error)\([^)]*proyecto\b/);
    // ningún log interpola el valor del alias ni lo que se lee del archivo
    expect(texto).not.toMatch(/log\([^)]*\$\{[^}]*(valor\[ALIAS\]|config\[ALIAS\]|previo\[k\]\.valor|crudo|limpio)(?!\.length)/);
  });
});

// =============================================================================
// ARS-2: --cvu-de-archivo, --titular-de-archivo, --enlace-de-archivo (valores de prueba, no reales)
// Armados al correr: el saneo del repo público rechaza secuencias largas de dígitos.
const CVU = '0'.repeat(21) + '1';
const CVU_PREVIO = '0'.repeat(21) + '9';
const TITULAR = 'Titular De Prueba';
const ENLACE = 'https://mpago.la/ejemplo';
const TODO = { ...ACTIVAR, cvuAr: CVU, titularAr: TITULAR, enlaceAr: ENLACE };
const SECRETOS = [CVU, CVU_PREVIO, TITULAR, ENLACE];

describe('A5. ARS-2: argumentos de CVU, titular y enlace', () => {
  const base = ['--proyecto', PROY, '--tenant', 'tienda-prueba', '--alias', ALIAS];
  const archivo = (lineas: string[]) => archivoConAlias(lineas);
  const problemas = (argv: string[]) => {
    const r = mod.analizarArgumentos(argv, ENV_EMU);
    expect(r.ok, JSON.stringify(r)).toBe(false);
    return (r.problemas ?? []).join(' | ');
  };

  it('las formas son LAS DEL SERVIDOR: se leen de aliasArs.ts como texto y cumplen la batería', () => {
    const fuente = readFileSync(join(aqui, '..', '..', 'functions', 'src', 'modulos', 'cobros', 'aliasArs.ts'), 'utf8');
    const f = mod.formasDeArs2(fuente);
    expect(f.cvu.source).toBe(new RegExp(/^const CVU_DE_CONFIG = \/(.+)\/;\s*$/m.exec(fuente)![1]!).source);
    expect(f.enlaceLargoMaximo).toBe(120);
    expect(f.hosts).toEqual(['mpago.la', 'www.mercadopago.com.ar', 'link.mercadopago.com.ar']);
    for (const [v, ok] of [[CVU, true], ['0'.repeat(22), true], ['0'.repeat(21), false], ['0'.repeat(23), false], [`${'0'.repeat(21)}a`, false], ['', false]] as const) {
      expect(mod.cvuValido(v), v).toBe(ok);
    }
    for (const [v, ok] of [[TITULAR, true], ['Abc', true], ['Ab', false], ['a'.repeat(60), true], ['a'.repeat(61), false], ['Titular\nDe Prueba', false], ['T1tular', false],
      ['mpago.la', false], ['Pagar en mpago.la', false], ['www Perez', false], ['Titular\u0007Prueba', false], ["O'Brien S.A.", true],
      ['x.co', false], ['Pagar en x.co', false], ['S.A.', true], ['Tienda S.R.L.', true], ['Juan P. Gómez', true]] as const) {
      expect(mod.titularValido(v), v).toBe(ok);
    }
    for (const [v, ok] of [[ENLACE, true], ['https://link.mercadopago.com.ar/x', true], ['http://mpago.la/x', false], ['https://otro.example/x', false],
      [`https://u:p${'@'}mpago.la/x`, false], ['https://mpago.la/x#f', false], [`https://mpago.la/${'a'.repeat(110)}`, false],
      // barra invertida, arroba y % en el texto crudo: ausente (el analizador de URL los reinterpreta)
      [`https://mpago.la${'\\'}${'@'}otro.example/x`, false], [`https://mpago.la/x${'@'}otro.example`, false], ['https://mpago.la%2E.otro.example/x', false],
      ['https://mpago.la/x%2Fy', false]] as const) {
      expect(mod.enlaceValido(v), v).toBe(ok);
    }
    expect(mod.enlaceNormalizado('https://mpago.la')).toBe('https://mpago.la/');
    expect(mod.enlaceNormalizado(ENLACE)).toBe(ENLACE);
    expect(() => mod.formasDeArs2('export const OTRA = 1;')).toThrow();
  });

  it('lee la PRIMERA línea «CVU:» y «Nombre:», y la primera URL https:// de un host de la lista', () => {
    const f = archivo(['Titular: Otro', `CVU: ${CVU}`, 'CVU: 0000000000', `Nombre: ${TITULAR}`, 'Nombre: Segundo', 'https://otro.example/x', `${ENLACE} y https://mpago.la/otro`]);
    expect(mod.leerCvuDeArchivo(f)).toEqual({ ok: true, cvu: CVU });
    expect(mod.leerTitularDeArchivo(f)).toEqual({ ok: true, titular: TITULAR });
    expect(mod.leerEnlaceDeArchivo(f)).toEqual({ ok: true, enlace: ENLACE });
    const vacio = archivo(['Alias: x']);
    expect(mod.leerCvuDeArchivo(vacio).motivo).toContain('«CVU:»');
    expect(mod.leerTitularDeArchivo(vacio).motivo).toContain('«Nombre:»');
    expect(mod.leerEnlaceDeArchivo(archivo(['https://otro.example/x'])).ok).toBe(false);
  });

  it('con los tres archivos el valor lleva alias, CVU, titular y enlace, en ese orden', () => {
    const f = archivo([`CVU: ${CVU}`, `Nombre: ${TITULAR}`, `Enlace: ${ENLACE}`]);
    const r = mod.analizarArgumentos([...base, '--cvu-de-archivo', f, '--titular-de-archivo', f, '--enlace-de-archivo', f], ENV_EMU);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.cfg?.['valor']).toEqual(TODO);
    expect(Object.keys(r.cfg?.['valor'] as object)).toEqual(['aliasArActivo', 'aliasAr', 'cvuAr', 'titularAr', 'enlaceAr']);
    // cada uno es opcional
    expect(mod.analizarArgumentos([...base, '--titular-de-archivo', f], ENV_EMU).cfg?.['valor']).toEqual({ ...ACTIVAR, titularAr: TITULAR });
    expect(mod.analizarArgumentos(base, ENV_EMU).cfg?.['valor']).toEqual(ACTIVAR);
  });

  it('NEGADO: forma inválida de cada uno; el mensaje dice la longitud y NO repite el valor', () => {
    const malos = [
      ['--cvu-de-archivo', archivo([`CVU: ${'0'.repeat(20)}7`]), `${'0'.repeat(20)}7`],
      ['--titular-de-archivo', archivo(['Nombre: Ab']), 'Ab'],
      ['--enlace-de-archivo', archivo(['https://mpago.la/x#zzqq']), 'zzqq'],
    ] as const;
    for (const [opcion, ruta, valor] of malos) {
      const p = problemas([...base, opcion, ruta]);
      expect(p).toContain('forma inválida');
      expect(p).toMatch(/longitud \d+/);
      expect(p).not.toContain(valor);
    }
    expect(problemas([...base, '--cvu-de-archivo', archivo(['Alias: x'])])).toContain('«CVU:»');
    expect(problemas([...base, '--cvu-de-archivo', join(nuevoDir(), 'no-existe.txt')])).toContain('--cvu-de-archivo');
  });

  it('NEGADO: no hay opción para pasar el CVU (ni el titular ni el enlace) por la línea de comandos', () => {
    for (const o of ['--cvu', '--titular', '--enlace', '--cvu-ar']) expect(problemas([...base, o, CVU])).toContain('opción desconocida');
  });

  it('NEGADO: los archivos extra no se combinan con --apagar ni --revertir, ni se repiten; sin alias no hay corrida', () => {
    const f = archivo([`CVU: ${CVU}`]);
    expect(problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--apagar', '--cvu-de-archivo', f])).toContain('--apagar no se combina');
    expect(problemas(['--revertir', '--proyecto', PROY, '--tenant', 'tienda-prueba', '--respaldo', rutaRespaldo(), '--cvu-de-archivo', f])).toContain('--revertir no admite');
    expect(problemas([...base, '--cvu-de-archivo', f, '--cvu-de-archivo', f])).toContain('opción repetida');
    expect(problemas(['--proyecto', PROY, '--tenant', 'tienda-prueba', '--cvu-de-archivo', f])).toContain('falta --alias');
  });
});

describe('A6. ARS-2: ejecución con CVU, titular y enlace', () => {
  const sinSecretos = (texto: string) => { for (const s of SECRETOS) expect(texto).not.toContain(s); };

  it('seco: no escribe, lee solo las claves pedidas y la ficha, y no imprime ningún valor', async () => {
    const b = baseDe({ ...COBROS });
    const r = await correr(cfgDe({ valor: TODO }), b);
    expect(r.codigo).toBe(1);
    expect(b.escrituras).toEqual([]);
    expect(b.lecturas[0]?.campos?.slice().sort()).toEqual(['aliasAr', 'aliasArActivo', 'cvuAr', 'enlaceAr', 'nombre', 'titularAr']);
    expect(r.salida).toContain('«cvuAr» después  : presente (longitud 22, forma válida)');
    expect(r.salida).toContain(`«titularAr» después  : presente (longitud ${TITULAR.length}, forma válida)`);
    expect(r.salida).toContain(`«enlaceAr» después  : presente (longitud ${ENLACE.length}, forma válida)`);
    sinSecretos(r.salida);
  });

  it('--aplicar escribe SOLO las cinco claves, releé, respalda del CVU nuevo solo su huella y no imprime nada en claro', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    const r = await correr(cfgDe({ aplicar: true, respaldo: resp, valor: TODO }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.escrituras).toHaveLength(1);
    expect(Object.keys(b.escrituras[0]!.campos).sort()).toEqual(['aliasAr', 'aliasArActivo', 'cvuAr', 'enlaceAr', 'titularAr']);
    expect(b.datos()).toEqual({ ...COBROS, ...TODO });
    sinSecretos(r.salida);
    const texto = readFileSync(resp, 'utf8');
    expect(texto).not.toContain(CVU);
    expect(texto).not.toContain(ALIAS);
    const j = JSON.parse(texto);
    expect(j.claves).toEqual(['aliasArActivo', 'aliasAr', 'cvuAr', 'titularAr', 'enlaceAr']);
    expect(j.escrito.cvuArHuella).toMatch(/^[0-9a-f]{64}$/);
    expect(mod.leerRespaldo(resp, { entorno: 'emulador', tenant: 'tienda-prueba' }).ok).toBe(true);
  });

  it('es idempotente y, sin pedir CVU en una corrida, no toca el que ya está', async () => {
    const b = baseDe({ ...COBROS, ...TODO });
    expect((await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo(), valor: TODO }), b)).codigo).toBe(0);
    expect(b.escrituras).toEqual([]);
    const c = baseDe({ ...COBROS, ...TODO, aliasAr: ALIAS_OTRO });
    expect((await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), c)).codigo).toBe(0);
    expect(Object.keys(c.escrituras[0]!.campos).sort()).toEqual(['aliasAr', 'aliasArActivo']);
    expect(c.datos()).toMatchObject({ cvuAr: CVU, titularAr: TITULAR, enlaceAr: ENLACE });
  });

  it('revertir restaura el CVU previo (guardado en el respaldo) y elimina las claves que no existían', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS, aliasArActivo: false, aliasAr: ALIAS_OTRO, cvuAr: CVU_PREVIO });
    const r = await correr(cfgDe({ aplicar: true, respaldo: resp, valor: TODO }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.datos()).toEqual({ ...COBROS, ...TODO });
    const j = JSON.parse(readFileSync(resp, 'utf8'));
    expect(j.previo.cvuAr).toEqual({ presente: true, valor: CVU_PREVIO });
    expect(j.previo.titularAr).toEqual({ presente: false, valor: null });
    const rev = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(rev.codigo, rev.salida).toBe(0);
    expect(b.datos()).toEqual({ ...COBROS, aliasArActivo: false, aliasAr: ALIAS_OTRO, cvuAr: CVU_PREVIO });
    sinSecretos(rev.salida);
  });

  it('NEGADO: revertir NO pisa un CVU cambiado después por otro (2, sin escribir)', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp, valor: TODO }), b)).codigo).toBe(0);
    b.cambiarAjeno({ cvuAr: CVU_PREVIO });
    const antes = b.escrituras.length;
    const r = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(r.codigo).toBe(2);
    expect(b.escrituras).toHaveLength(antes);
    sinSecretos(r.salida);
  });

  it('NEGADO: un respaldo cuyas claves extra están repetidas o desordenadas se rechaza', async () => {
    const resp = rutaRespaldo();
    const b = baseDe({ ...COBROS });
    expect((await correr(cfgDe({ aplicar: true, respaldo: resp, valor: TODO }), b)).codigo).toBe(0);
    const malo = JSON.parse(readFileSync(resp, 'utf8'));
    malo.claves = ['aliasArActivo', 'aliasAr', 'enlaceAr', 'cvuAr', 'titularAr'];
    const ruta = rutaRespaldo();
    writeFileSync(ruta, JSON.stringify(malo), { mode: 0o600 });
    expect(mod.leerRespaldo(ruta, { entorno: 'emulador', tenant: 'tienda-prueba' }).ok).toBe(false);
  });

  it('--crear-documento con los tres datos: crea con SOLO las cinco claves y se revierte borrándolo; un campo ajeno impide el borrado', async () => {
    const resp = rutaRespaldo();
    const b = baseDe(null);
    const r = await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: resp, valor: TODO }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(b.datos()).toEqual(TODO);
    sinSecretos(r.salida);
    expect((await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: rutaRespaldo(), valor: TODO }), b)).codigo).toBe(0);
    const rev = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp, valor: null }), b);
    expect(rev.codigo, rev.salida).toBe(0);
    expect(b.datos()).toBeNull();
    const c = baseDe(null);
    const resp2 = rutaRespaldo();
    expect((await correr(cfgDe({ crearDocumento: true, aplicar: true, respaldo: resp2, valor: TODO }), c)).codigo).toBe(0);
    c.cambiarAjeno({ otraClave: 'ajena' });
    expect((await correr(cfgDe({ revertir: true, aplicar: true, respaldo: resp2, valor: null }), c)).codigo).toBe(2);
    expect(c.datos()).not.toBeNull();
  });

  it('--apagar no toca CVU, titular ni enlace', async () => {
    const b = baseDe({ ...COBROS, ...TODO });
    const r = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo(), valor: APAGAR }), b);
    expect(r.codigo, r.salida).toBe(0);
    expect(Object.keys(b.escrituras[0]!.campos)).toEqual(['aliasArActivo']);
    expect(b.datos()).toEqual({ ...COBROS, ...TODO, aliasArActivo: false });
    sinSecretos(r.salida);
  });

  it('lista CERRADA de claves: nunca escribe otra que las cinco, sea cual sea la combinación pedida', async () => {
    const CERRADA = ['aliasAr', 'aliasArActivo', 'cvuAr', 'enlaceAr', 'titularAr'];
    const crudo = readFileSync(SCRIPT, 'utf8');
    expect(crudo).toContain("const EXTRAS = [CVU, TITULAR, ENLACE];");
    expect(crudo).toContain("const CVU = 'cvuAr';");
    expect(crudo).toContain("const TITULAR = 'titularAr';");
    expect(crudo).toContain("const ENLACE = 'enlaceAr';");
    const extras = [{ cvuAr: CVU }, { titularAr: TITULAR }, { enlaceAr: ENLACE }, { cvuAr: CVU, enlaceAr: ENLACE }, {}];
    for (const e of extras) {
      const b = baseDe({ ...COBROS });
      const r = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo(), valor: { ...ACTIVAR, ...e } }), b);
      expect(r.codigo, r.salida).toBe(0);
      for (const k of Object.keys(b.escrituras[0]!.campos)) expect(CERRADA).toContain(k);
      expect(Object.keys(b.datos() as object).filter((k) => !(k in COBROS)).every((k) => CERRADA.includes(k))).toBe(true);
    }
  });

  it('el texto del script no contiene valores de prueba ni imprime los datos', () => {
    const crudo = readFileSync(SCRIPT, 'utf8');
    for (const s of SECRETOS) expect(crudo).not.toContain(s);
    const texto = crudo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(texto).not.toMatch(/log\([^)]*\$\{[^}]*(valor\[(CVU|TITULAR|ENLACE|clave)\]|config\[(CVU|TITULAR|ENLACE)\]|l\[campo\])(?!\.length)/);
  });
});
