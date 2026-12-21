/**
 * Recordatorios con fecha (`plataforma/recordatoriosConFecha.ts`), piezas puras. Escrito negando: lo que NO avisa y lo que
 * se rechaza pesa tanto como lo que sí. Fechas relativas a `AHORA`; ids y textos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { detectar } from '../../functions/src/plataforma/alertaContenido.ts';
import {
  evaluarRecordatorios, lineaDeRecordatorio, problemasDeRecordatorio, problemasDeTexto, esFechaDeCalendario,
  type AlertaRecordatorio,
} from '../../functions/src/plataforma/recordatoriosConFecha.ts';

const DIA_MS = 86_400_000;
// Un miércoles a las 12:00 de La Paz (16:00 UTC).
const AHORA = Date.UTC(2031, 2, 5, 16, 0, 0);
const fechaEn = (d: number): string => new Date(AHORA - 4 * 3_600_000 + d * DIA_MS).toISOString().slice(0, 10);
const rec = (vence: string | null, extra: Record<string, unknown> = {}) => ({
  que: 'Llave de prueba', vence, renovar: 'Rotarla desde la consola', actualizadoEl: fechaEn(-10), ...extra,
});

describe('evaluarRecordatorios: qué avisa y qué no', () => {
  it('avisa a 0, 6 y 7 días y cuando venció hace 1 día', () => {
    const r = evaluarRecordatorios({ 'rec-uno': rec(fechaEn(0)), 'rec-dos': rec(fechaEn(6)), 'rec-tres': rec(fechaEn(7)), 'rec-cuatro': rec(fechaEn(-1)) }, AHORA);
    expect(r.revisados).toBe(4);
    expect(r.alertas.map((a) => [a.id, a.estado, a.dias])).toEqual([
      ['rec-cuatro', 'vencido', -1], ['rec-uno', 'por_vencer', 0], ['rec-dos', 'por_vencer', 6], ['rec-tres', 'por_vencer', 7],
    ]);
  });
  it('NO avisa a 8 ni a 30 días', () => {
    const r = evaluarRecordatorios({ 'rec-uno': rec(fechaEn(8)), 'rec-dos': rec(fechaEn(30)) }, AHORA);
    expect(r.alertas).toEqual([]);
    expect(r.revisados).toBe(2);
  });
  it('vence null: falta la fecha', () => {
    expect(evaluarRecordatorios({ 'rec-uno': rec(null) }, AHORA).alertas).toEqual([
      { id: 'rec-uno', estado: 'fecha_faltante', dias: null, que: 'Llave de prueba', renovar: 'Rotarla desde la consola' },
    ]);
  });
  it('items ausente o nulo: nada que revisar; items que no es un mapa: una alerta del documento', () => {
    for (const v of [undefined, null]) expect(evaluarRecordatorios(v, AHORA)).toEqual({ alertas: [], revisados: 0 });
    for (const v of ['x', [], 5]) {
      expect(evaluarRecordatorios(v, AHORA)).toEqual({ alertas: [{ id: '(documento)', estado: 'mal_escrito', dias: null, que: null, renovar: null }], revisados: 0 });
    }
  });
  it('51 entradas: evalúa 50 y avisa del documento', () => {
    const items: Record<string, unknown> = {};
    for (let i = 0; i < 51; i++) items[`rec-${String(i).padStart(3, '0')}`] = rec(fechaEn(30));
    const r = evaluarRecordatorios(items, AHORA);
    expect(r.revisados).toBe(50);
    expect(r.alertas.map((a) => a.id)).toEqual(['(documento)']);
  });
  it('mal escrito: id, fecha, textos y entrada nula', () => {
    const malos: Record<string, unknown> = {
      'A-mayuscula': rec(fechaEn(1)), ab: rec(fechaEn(1)),
      'rec-f1': rec('2031-02-30'), 'rec-f2': rec('31-01-01'), 'rec-f3': rec(20310101), 'rec-f4': rec(''),
      'rec-q1': rec(fechaEn(1), { que: 'ab' }), 'rec-q2': rec(fechaEn(1), { que: 'x'.repeat(121) }),
      'rec-r1': { que: 'Llave de prueba', vence: fechaEn(1), actualizadoEl: fechaEn(-1) }, 'rec-nulo': null,
    };
    const r = evaluarRecordatorios(malos, AHORA);
    expect(r.revisados).toBe(10);
    expect(r.alertas).toHaveLength(10);
    for (const a of r.alertas) expect(a).toMatchObject({ estado: 'mal_escrito', dias: null, que: null, renovar: null });
  });
  it('orden: vencido, por vencer, falta fecha, mal escrito; dentro de cada grupo por id', () => {
    const r = evaluarRecordatorios({
      'rec-e': rec('2031-02-30'), 'rec-d': rec(null), 'rec-c': rec(fechaEn(2)), 'rec-b': rec(fechaEn(-3)), 'rec-a': rec(fechaEn(-1)), 'rec-f': rec(null),
    }, AHORA);
    expect(r.alertas.map((a) => a.id)).toEqual(['rec-b', 'rec-a', 'rec-c', 'rec-d', 'rec-f', 'rec-e']);
  });
});

describe('problemasDeTexto: rechaza lo que no debe salir por correo', () => {
  const rechazos: Array<[string, string]> = [
    ['https://x.y', 'que_url'], ['www.x', 'que_url'], ['a@b', 'que_correo'], ['7123456', 'que_digitos'], ['７１２３４５６', 'que_digitos'],
    ['AIzaXXXX', 'que_secreto'], ['eyJhbGc', 'que_secreto'], ['a'.repeat(32), 'que_secreto'], ['-----BEGIN', 'que_secreto'],
    ['con​cero', 'que_control'], ['dos\nlineas', 'que_control'],
  ];
  for (const [t, codigo] of rechazos) {
    it(`rechaza «${JSON.stringify(t)}» con ${codigo}`, () => {
      const p = problemasDeTexto(t, 'que');
      expect(p).toContain(codigo);
      for (const c of p) expect(c).not.toContain(t.trim() || 'sin-texto');
    });
  }
  it('rechaza lo que no es texto y los largos fuera de rango', () => {
    expect(problemasDeTexto(5, 'renovar')).toEqual(['renovar_no_es_texto']);
    expect(problemasDeTexto('ab', 'que')).toContain('que_largo');
    expect(problemasDeTexto('x'.repeat(161), 'renovar')).toContain('renovar_largo');
  });
  it('acepta texto corriente con tildes, puntos y números cortos', () => {
    expect(problemasDeTexto('Excepción del CI declarada en .devsecops.yml', 'que')).toEqual([]);
    expect(problemasDeTexto('Rotación cada 90 días', 'renovar')).toEqual([]);
  });
  it('problemasDeRecordatorio: id y objeto', () => {
    expect(problemasDeRecordatorio('Mal', rec(null))).toContain('id_invalido');
    expect(problemasDeRecordatorio('rec-uno', 'x')).toContain('no_es_objeto');
    expect(problemasDeRecordatorio('rec-uno', rec(null))).toEqual([]);
    expect(problemasDeRecordatorio('rec-uno', rec(null, { actualizadoEl: 'ayer' }))).toContain('actualizadoEl_invalida');
    expect(esFechaDeCalendario('2031-13-01')).toBe(false);
  });
});

describe('lineaDeRecordatorio', () => {
  const base = { id: 'rec-uno', que: 'Llave de prueba', renovar: 'Rotarla' };
  const a = (estado: AlertaRecordatorio['estado'], dias: number | null): AlertaRecordatorio => ({ ...base, estado, dias });
  it('los cuatro textos literales', () => {
    expect(lineaDeRecordatorio(a('vencido', -3))).toBe('- rec-uno: Llave de prueba: VENCIDO hace 3 día(s). Renovar: Rotarla');
    expect(lineaDeRecordatorio(a('por_vencer', 2))).toBe('- rec-uno: Llave de prueba: vence en 2 día(s). Renovar: Rotarla');
    expect(lineaDeRecordatorio(a('fecha_faltante', null))).toBe('- rec-uno: Llave de prueba: falta la fecha de vencimiento; cargarla con recordatorios-con-fecha.mjs.');
    expect(lineaDeRecordatorio({ id: 'rec-uno', estado: 'mal_escrito', dias: null, que: null, renovar: null })).toBe('- rec-uno: el recordatorio está mal escrito; corregirlo con recordatorios-con-fecha.mjs.');
  });
});

describe('equivalencia con el detector del servidor (la escritura no es más laxa que el envío)', () => {
  const trozos = ['Llave', 'de', 'prueba', '71-23-45-67', '71.234.567', '2031-12-30', '2031-12-30 14:00:03', '1.2.3', '123456', '12345', '+591 7', '10.0.0.1',
    'panel.ejemplo.com', 'host.internal', 'caja.local', 'www.x', 'a@b', 'AIzaXXXX', 'sk-abc', 'n8n_api_x', 'Bearer x', '7123 4567', '07/11 4567', '90 días', '(71) 23 45 67', '12:30:45.123',
    'x'.repeat(33), 'x-'.repeat(17)];
  const corpus: string[] = [...trozos];
  for (const a of trozos) for (const b of trozos) corpus.push(`${a} ${b}`, `${a}-${b}`);
  it('todo texto que `detectar` retiene también se rechaza al escribir (que y renovar)', () => {
    const lagunas = corpus.filter((t) => detectar(t, [], 'texto').length > 0 && problemasDeTexto(t, 'renovar').length === 0);
    expect(lagunas).toEqual([]);
    expect(corpus.length).toBeGreaterThan(500);
  });
  it('todo id que `detectar` (perfil id) retiene también se rechaza al escribir', () => {
    const ids = corpus.map((t) => t.toLowerCase().replace(/[^a-z0-9-]/g, '-')).filter((t) => /^[a-z0-9][a-z0-9-]{2,59}$/.test(t));
    const lagunas = ids.filter((id) => detectar(id, [], 'id').length > 0 && problemasDeRecordatorio(id, rec(null)).length === 0);
    expect(lagunas).toEqual([]);
    expect(ids.length).toBeGreaterThan(100);
  });
  it('las fechas aaaa-mm-dd no se confunden con teléfonos y los ids largos con guiones y fecha se aceptan', () => {
    expect(problemasDeTexto('Vence el 2031-12-30 y se revisa', 'que')).toEqual([]);
    expect(problemasDeRecordatorio('abcdefgh-ijklmnop-qrstuvwx-2031-12-30-zz', rec(null))).toEqual([]);
  });
});

describe('textos sin «/», con prefijos nuevos y ids ilegibles', () => {
  it('rechaza «/», sk- y n8n_api', () => {
    expect(problemasDeTexto('ver /etc/x', 'renovar')).toContain('renovar_barra');
    expect(problemasDeTexto('usar sk-abc', 'que')).toContain('que_secreto');
    expect(problemasDeTexto('usar n8n_api_x', 'que')).toContain('que_secreto');
  });
  it('un id guardado que no cumple la forma se muestra «(id ilegible)»', () => {
    expect(lineaDeRecordatorio({ id: 'Id Raro', estado: 'por_vencer', dias: 1, que: 'Llave de prueba', renovar: 'Rotarla' })).toBe('- (id ilegible): Llave de prueba: vence en 1 día(s). Renovar: Rotarla');
    expect(lineaDeRecordatorio({ id: 'Id Raro', estado: 'mal_escrito', dias: null, que: null, renovar: null })).toContain('(id ilegible)');
  });
});
