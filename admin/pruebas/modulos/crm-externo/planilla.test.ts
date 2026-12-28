/** CRM externo: la fila de la planilla convertida en evento. Puro. Los seis mapas son los versionados; los datos, inventados. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  configDePlanilla, cuerpoSincronizado, encabezadosCorrectos, fechaDeCelda, filaParaElCrm, filasPorLetra, idSincronizado, rangosDe,
  validarPlanilla, type ConfigPlanilla, type FilaLista,
} from '../../../functions/src/modulos/crm-externo/planilla.ts';
import { HojaDeMentira } from './hoja-de-mentira.ts';

const DATOS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'datos');
const SEIS = [
  'chat-novuchat/novuchat.json', 'shady-curi/shady-curi.json', 'venta-minima/qtaco-3727.json', 'walisuma/walisuma.json',
  'casa-bermejo/casa-bermejo.json', 'bellido/crm.json',
];
const leerDatos = (f: string) => JSON.parse(readFileSync(join(DATOS, f), 'utf8')) as Record<string, any>;
const configDe = (f: string): ConfigPlanilla => {
  const c = configDePlanilla(leerDatos(f), 'Leads_CRM');
  if (!c.ok) throw new Error(c.motivo);
  return c.config;
};
const NADA = { moneda: '', excluidos: new Set<string>(), enRiesgo: new Set<string>(), noContactar: new Set<string>() };
const TEL = '59100000011';
const BASE = { id: 'LEAD-1001', nombre: 'Persona de Prueba', telefono: TEL, resumen: 'Resumen inventado.' };

async function filasLeidas(hoja: HojaDeMentira) {
  const c = hoja.config;
  return filasPorLetra(c, await hoja.leer('x', rangosDe(c, c.filaEncabezados + 1, c.filaEncabezados + 100)));
}
const lista = (c: ConfigPlanilla, valores: Record<string, unknown>, o = NADA) =>
  filaParaElCrm('comercio-a', c, Object.fromEntries(Object.entries(valores).map(([k, v]) => [c.columnas[k]!.letra, v])), o);

describe.each(SEIS)('mapa %s', (archivo) => {
  const config = configDe(archivo);
  const datos = leerDatos(archivo);
  const diag: string = (datos['crm'] ?? datos).equipo?.diagnostico?.letra ?? '';

  it('el diagnóstico del equipo nunca se pide ni viaja', async () => {
    const hoja = new HojaDeMentira(config);
    hoja.agregar({ ...BASE, ...(diag ? { [diag]: 'SECRETO-DIAGNOSTICO' } : {}) });
    const [fila] = await filasLeidas(hoja);
    const e = filaParaElCrm('comercio-a', config, fila!, NADA) as FilaLista;
    expect(e.row['external_ref']).toMatch(/^[0-9a-f]{64}$/);
    if (diag) expect(hoja.pidio(diag)).toBe(false);
    expect(Object.values(config.columnas).map((c) => c.letra)).not.toContain(diag);
    expect(cuerpoSincronizado('comercio-a', e, 1, 0)).not.toContain('SECRETO-DIAGNOSTICO');
    expect(cuerpoSincronizado('comercio-a', e, 1, 0)).not.toContain('opt_in');
  });

  it('cada columna declarada llega al evento', async () => {
    const hoja = new HojaDeMentira(config);
    const valores = Object.fromEntries(Object.keys(config.columnas).map((k) => [k, `v-${k}`]));
    hoja.agregar({ ...valores, id: 'LEAD-1', telefono: `+${TEL}`, resultado: '' });
    const [fila] = await filasLeidas(hoja);
    const texto = cuerpoSincronizado('comercio-a', filaParaElCrm('comercio-a', config, fila!, NADA) as FilaLista, 1, 0);
    for (const k of Object.keys(config.columnas).filter((x) => x !== 'telefono')) {
      expect(texto, k).toContain(k === 'id' ? 'LEAD-1' : `v-${k}`);
    }
  });

  it('un encabezado cambiado o que falta se detecta', async () => {
    const cabecera = Object.fromEntries(Object.values(config.columnas).map((c) => [c.letra, c.titulo]));
    expect(encabezadosCorrectos(config, cabecera)).toBe(true);
    expect(encabezadosCorrectos(config, { ...cabecera, [config.columnas['telefono']!.letra]: 'Otro' })).toBe(false);
    expect(encabezadosCorrectos(config, undefined)).toBe(false);
  });
});

describe('reglas de la fila', () => {
  const chat = configDe('chat-novuchat/novuchat.json');
  const bellido = configDe('bellido/crm.json');

  it('Bellido va completo: nombre del niño, servicio, cita y resumen', () => {
    const e = lista(bellido, { ...BASE, quePidio: 'Nombre Inventado', servicioElegido: 'Emergencia', fechaCita: '2026-12-28 10:00' }) as FilaLista;
    expect(e.row['fields']).toMatchObject({ que_pidio: 'Nombre Inventado', servicio_elegido: 'Emergencia', fecha_cita: '2026-12-28 10:00' });
    expect(e.summary).toBe('Resumen inventado.');
  });

  it('el valor lleva moneda solo si el comercio la declaró; si no, viaja como texto', () => {
    const sin = lista(chat, { id: '1', telefono: TEL, proximaAccion: 'x' }) as FilaLista;
    expect(sin.row['amount']).toBeUndefined();
    const bellidoSin = lista(bellido, { ...BASE, valor: 150 }) as FilaLista;
    expect(bellidoSin.row['amount']).toBeUndefined();
    expect(bellidoSin.row['currency']).toBeUndefined();
    expect((bellidoSin.row['fields'] as Record<string, string>)['valor']).toBe('150');
    const con = lista(bellido, { ...BASE, valor: 150 }, { ...NADA, moneda: 'Bs' }) as FilaLista;
    expect(con.row).toMatchObject({ amount: 150, currency: 'BOB' });
    const texto = lista(bellido, { ...BASE, valor: 'unos 200' }, { ...NADA, moneda: 'Bs' }) as FilaLista;
    expect(texto.row['amount']).toBeUndefined();
    expect((texto.row['fields'] as Record<string, string>)['valor']).toBe('unos 200');
  });

  it('las bajas y «no contactar» viajan; nunca un permiso de marketing', () => {
    // NovuChat no tiene columna «No contactar»: la baja se ve en el resultado de la campaña.
    const baja = lista(chat, { ...BASE, campana_resultado: 'No enviado: dado de baja' }) as FilaLista;
    expect((baja.row['fields'] as Record<string, string>)['campana_resultado']).toBe('No enviado: dado de baja');
    const conColumna = validarPlanilla({ ...chat, columnas: { ...chat.columnas, noContactar: { letra: 'Z', titulo: 'No contactar' } } })!;
    const e = lista(conColumna, { ...BASE, noContactar: 'Sí' }) as FilaLista;
    expect(e.contact['no_contactar']).toBe(true);
    expect((lista(conColumna, { ...BASE, noContactar: 'No' }) as FilaLista).contact['no_contactar']).toBeUndefined();
    expect(JSON.stringify([e, baja])).not.toContain('opt_in');
  });

  it('omite las filas con marca de riesgo, las excluidas y las que no tienen ID o teléfono', () => {
    const riesgo = { omitida: 'riesgo', ref: expect.stringMatching(/^[0-9a-f]{64}$/), telefono: TEL, noContactar: false };
    expect(lista(chat, { ...BASE, campana_resultado: 'No enviado: marcado en riesgo' })).toEqual(riesgo);
    expect(lista(bellido, { ...BASE, estado: 'En riesgo' })).toEqual(riesgo);
    expect(lista(chat, { ...BASE, proximaAccion: 'Riesgo: llamar hoy' })).toEqual(riesgo);
    expect(lista(chat, BASE, { ...NADA, enRiesgo: new Set([TEL]) })).toEqual(riesgo);
    expect(lista(chat, BASE, { ...NADA, excluidos: new Set([TEL]) })).toMatchObject({ omitida: 'excluida' });
    expect(lista(chat, { ...BASE, id: '' })).toEqual({ omitida: 'sin_id' });
    expect(lista(chat, { ...BASE, telefono: '70000000' })).toEqual({ omitida: 'sin_telefono' });
    expect(filaParaElCrm('comercio-a', chat, {}, NADA)).toEqual({ omitida: 'vacia' });
  });

  it('identificadores: estables, distintos por comercio, y cambian con la revisión', () => {
    const a = lista(chat, BASE) as FilaLista;
    expect(a.row['external_ref']).not.toBe((filaParaElCrm('comercio-b', chat,
      { A: 'LEAD-1001', E: TEL }, NADA) as FilaLista).row['external_ref']);
    expect(idSincronizado('comercio-a', a.ref, 1, a.huella)).toBe(JSON.parse(cuerpoSincronizado('comercio-a', a, 1, 5)).event_id);
    expect(idSincronizado('comercio-a', a.ref, 2, a.huella)).not.toBe(idSincronizado('comercio-a', a.ref, 1, a.huella));
  });

  it('sin el nombre de la hoja declarado, o con un marcador, se exige --hoja', () => {
    for (const hoja of [undefined, 'REEMPLAZAR_HOJA']) {
      const datos = { ...chat, configBase: { planillaProspectosHoja: hoja } };
      expect(configDePlanilla(datos)).toMatchObject({ ok: false });
      expect(configDePlanilla(datos, 'Mis_Leads')).toMatchObject({ ok: true, config: { hoja: 'Mis_Leads' } });
    }
    expect(configDePlanilla({ ...chat, configBase: { planillaProspectosHoja: 'Declarada' } })).toMatchObject({ ok: true, config: { hoja: 'Declarada' } });
  });

  it('fechas en hora de La Paz', () => {
    expect(fechaDeCelda('2026-12-26 10:30')).toBe('2026-12-26T14:30:00.000Z');
    expect(fechaDeCelda('26/12/2026')).toBe('2026-12-26T04:00:00.000Z');
    expect(fechaDeCelda('2026-02-31')).toBeNull();
    expect(fechaDeCelda('mañana')).toBeNull();
  });

  it('NIEGA: una configuración con el diagnóstico, letras repetidas, sin teléfono u hoja rara no se acepta', () => {
    expect(validarPlanilla(chat)).not.toBeNull();
    expect(validarPlanilla({ ...chat, columnas: { ...chat.columnas, diagnostico: { letra: 'Z', titulo: 'x' } } })).toBeNull();
    expect(validarPlanilla({ ...chat, columnas: { ...chat.columnas, otro: { letra: 'A', titulo: 'x' } } })).toBeNull();
    expect(validarPlanilla({ ...chat, columnas: { id: chat.columnas['id'] } })).toBeNull();
    expect(validarPlanilla({ ...chat, hoja: "x'!A1" })).toBeNull();
    expect(configDePlanilla({}).ok).toBe(false);
  });
});

describe('el recorte no cambia qué filas se omiten', () => {
  const c = configDe('bellido/crm.json');
  const largo = (n: number) => '😀'.repeat(n);
  const CON_PREFIJO = `${largo(15)}${TEL}`;
  const omitida = (valores: Record<string, unknown>, o = NADA) => (lista(c, { ...BASE, ...valores }, o) as { omitida?: string }).omitida;

  it.each([
    ['nota larga con emojis', 'proximaAccion', `nota ${largo(260)} riesgo`],
    ['celda de muchos emojis', 'estado', `${largo(400)} riesgo`],
    ['texto de más de 500 caracteres', 'clasificacion', `${'a'.repeat(600)} riesgo`],
  ])('%s', (_caso, campo, valor) => {
    expect(omitida({ [campo]: valor })).toBe('riesgo');
  });

  it('el teléfono con texto delante es el mismo número', () => {
    expect(omitida({ telefono: CON_PREFIJO }, { ...NADA, excluidos: new Set([TEL]) })).toBe('excluida');
    expect(omitida({ telefono: CON_PREFIJO }, { ...NADA, enRiesgo: new Set([TEL]) })).toBe('riesgo');
    expect((lista(c, { ...BASE, telefono: CON_PREFIJO }) as FilaLista).contact['phone_e164']).toBe(`+${TEL}`);
  });

  it('un teléfono que no vale entero no se convierte en otro', () => {
    for (const telefono of [`${TEL} ${'-'.repeat(40)} 59100000022`, `${'x'.repeat(35)}${TEL}`]) {
      expect(omitida({ telefono }), telefono).toBe('sin_telefono');
    }
  });

  it('el identificador de fila no cambia; lo que viaja respeta su tope', () => {
    const e = lista(c, { ...BASE, origen: 'x'.repeat(200) }) as FilaLista;
    expect(e.row['external_ref']).toBe(createHash('sha256').update(`comercio-a|${BASE.id}|${TEL}`).digest('hex'));
    expect((e.row['fields'] as Record<string, string>)['origen']).toHaveLength(80);
    const conEmojis = lista(c, { ...BASE, id: largo(100), nombre: largo(200), resumen: largo(2000) }) as FilaLista;
    expect((conEmojis.row['fields'] as Record<string, string>)['id']).toHaveLength(80);
    expect(String(conEmojis.contact['full_name'])).toHaveLength(160);
    expect(conEmojis.summary).toHaveLength(2000);
  });
});
