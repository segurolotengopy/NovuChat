/**
 * Lo que la campaña saliente escribe en la hoja del miniCRM (columnas O a R): `excluidos` de `armarLista`, `fechaLaPaz`, `validarBloqueCampana`
 * y `celdasDeCampana`. Puro: sin Firestore, sin red. Teléfonos y textos ficticios; los textos son del bloque de PRUEBA (dato del tenant, no del código).
 */
import { describe, expect, it } from 'vitest';

type Celda = { telefono: string; fechaEnvio: string; resultado: string; fechaRespuesta: string; nombre: string };
const L = await import('../../../scripts/modulos/campanas/salientes-logica.mjs') as unknown as {
  MOTIVOS: string[];
  claveDeContacto: (t: string) => string;
  armarLista: (p: Record<string, unknown>) => { destinatarios: Array<{ telefono: string }>; conteos: Record<string, number>; excluidos: Array<{ telefono: string; motivo: string }> };
  validarBloqueCampana: (b: unknown) => unknown;
  fechaLaPaz: (v: unknown) => string;
  celdasDeCampana: (p: { bloque: unknown; campanaId: string; entradas: Array<Record<string, unknown>> }) => Celda[];
};

const AHORA = Date.UTC(2026, 10, 27, 16, 0);
const NUMERO = 'linea-de-prueba';
const TEL = (n: number) => `5917000${String(n).padStart(4, '0')}`;
const fila = (n: number, o: Record<string, string> = {}) => ({ telefono: TEL(n), fecha: '2026-11-10', etapa: 'Nuevo', ...o });
const conv = (o: Record<string, unknown> = {}) => ({ ultimoEntranteEn: AHORA - 72 * 3_600_000, phoneNumberId: NUMERO, ...o });

/** El bloque del contrato del plan (`crm.campanaSaliente`). */
const BLOQUE = {
  columnas: {
    fechaEnvio: { letra: 'O', titulo: 'Campaña: fecha de envío' }, resultado: { letra: 'P', titulo: 'Campaña: resultado' },
    fechaRespuesta: { letra: 'Q', titulo: 'Campaña: fecha de respuesta' }, nombre: { letra: 'R', titulo: 'Campaña: nombre' },
  },
  resultados: {
    si: 'Enviado: Sí, contáctenme', no: 'Enviado: No, gracias', sinRespuesta: 'Enviado: Sin respuesta', pendiente: 'Pendiente de envío', rechazado: 'No enviado: rechazado por Meta',
    noEnviado: {
      invalido: 'NE invalido', cerrada: 'NE cerrada', fechaIlegible: 'NE fechaIlegible', prueba: 'NE prueba', baja: 'NE baja', bloqueada: 'NE bloqueada', noContactar: 'NE noContactar',
      riesgo: 'NE riesgo', fueraDeVentana: 'NE fueraDeVentana', sinConversacion: 'NE sinConversacion', otraLinea: 'NE otraLinea', reciente: 'NE reciente', omitido: 'NE omitido',
    },
  },
};
const clonar = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('armarLista devuelve los excluidos con su motivo, sin cambiar los conteos', () => {
  it('cada excluido sale con su teléfono y su motivo; los conteos son los mismos de siempre', () => {
    const r = L.armarLista({
      filas: [fila(1), fila(2, { etapa: '5. Ganado' }), fila(3, { telefono: '70000003' }), fila(4, { fecha: 'ayer' }), fila(5)],
      conversaciones: new Map([[L.claveDeContacto(TEL(1)), conv()], [L.claveDeContacto(TEL(5)), conv({ riesgoEn: 1 })]]),
      bajas: new Set(), telefonosDePrueba: new Set(), ahoraMs: AHORA, ventanaDias: 60, numero: NUMERO,
    });
    expect(r.destinatarios.map((d) => d.telefono)).toEqual([TEL(1)]);
    expect(r.excluidos).toEqual([
      { telefono: TEL(2), motivo: 'cerrada' }, { telefono: '70000003', motivo: 'invalido' }, { telefono: TEL(4), motivo: 'fechaIlegible' }, { telefono: TEL(5), motivo: 'riesgo' },
    ]);
    expect(r.conteos).toMatchObject({ telefonos: 5, destinatarios: 1, cerrada: 1, invalido: 1, fechaIlegible: 1, riesgo: 1 });
    // Los excluidos más los destinatarios son exactamente los teléfonos distintos.
    expect(r.excluidos.length + r.destinatarios.length).toBe(r.conteos['telefonos']);
  });
  it('NEGATIVA: un teléfono vacío no se lista como excluido (no hay a quién escribirle en la hoja), pero sigue contando', () => {
    const r = L.armarLista({
      filas: [{ telefono: '', fecha: '2026-11-10', etapa: 'Nuevo' }], conversaciones: new Map(), bajas: new Set(), telefonosDePrueba: new Set(), ahoraMs: AHORA, ventanaDias: 60, numero: NUMERO,
    });
    expect(r.excluidos).toEqual([]);
    expect(r.conteos['invalido']).toBe(1);
  });
});

describe('fechaLaPaz', () => {
  it('AAAA-MM-DD HH:MM en hora de La Paz (UTC-4), también cruzando el día', () => {
    expect(L.fechaLaPaz(Date.UTC(2026, 10, 30, 14, 5))).toBe('2026-11-30 10:05');
    expect(L.fechaLaPaz(Date.UTC(2026, 10, 30, 2, 30))).toBe('2026-11-29 22:30');
    expect(L.fechaLaPaz({ toMillis: () => Date.UTC(2026, 0, 1, 4, 0) })).toBe('2026-01-01 00:00');
  });
  it('NEGATIVA: un valor ilegible da texto vacío, nunca «NaN»', () => {
    for (const v of [null, undefined, 'x', NaN]) expect(L.fechaLaPaz(v)).toBe('');
  });
});

describe('validarBloqueCampana: el contrato del bloque, todo dato del tenant', () => {
  it('el bloque del contrato es válido', () => { expect(L.validarBloqueCampana(BLOQUE)).toBe(BLOQUE); });
  it('NEGATIVA: sin bloque, con otra letra, con un título repetido o sin un texto, se rechaza con su código', () => {
    const cambia = (f: (b: typeof BLOQUE) => void) => { const b = clonar(BLOQUE); f(b); return b; };
    const malos: unknown[] = [
      undefined, null, [], 'x',
      cambia((b) => { b.columnas.resultado.letra = 'N'; }), // una columna del chat
      cambia((b) => { b.columnas.fechaEnvio.letra = 'A'; }),
      cambia((b) => { b.columnas.nombre.titulo = b.columnas.resultado.titulo; }),
      cambia((b) => { b.columnas.nombre.titulo = ''; }),
      cambia((b) => { b.resultados.si = ''; }),
      cambia((b) => { delete (b.resultados.noEnviado as Record<string, string>)['omitido']; }),
      cambia((b) => { delete (b.resultados.noEnviado as Record<string, string>)['reciente']; }),
    ];
    for (const m of malos) {
      let codigo = '';
      try { L.validarBloqueCampana(m); } catch (e) { codigo = (e as { code?: string }).code ?? ''; }
      expect(codigo).toBe('bloque-campana-invalido');
    }
  });
});

describe('validarBloqueCampana: títulos reservados', () => {
  it('NEGATIVA: row_number, __proto__ y similares no pueden ser el título de una columna', () => {
    for (const t of ['row_number', 'ROW_NUMBER ', '__proto__', 'constructor', 'prototype', 'toString']) {
      const b = clonar(BLOQUE); b.columnas.nombre.titulo = t;
      let codigo = '';
      try { L.validarBloqueCampana(b); } catch (e) { codigo = (e as { code?: string }).code ?? ''; }
      expect(codigo, t).toBe('bloque-campana-invalido');
    }
  });
});

describe('celdasDeCampana: O/P/Q/R por teléfono según el estado', () => {
  const ID = 'consulta-pendiente-2026-11-30';
  const R = BLOQUE.resultados;
  const celdas = (entradas: Array<Record<string, unknown>>) => L.celdasDeCampana({ bloque: BLOQUE, campanaId: ID, entradas });
  it('en la lista (pendiente): «Pendiente de envío» y el id; fecha de envío y de respuesta VACÍAS (la campaña nueva reemplaza a la anterior)', () => {
    expect(celdas([{ telefono: TEL(1), estado: 'pendiente' }])).toEqual([{ telefono: TEL(1), fechaEnvio: '', resultado: R.pendiente, fechaRespuesta: '', nombre: ID }]);
  });
  it('cada motivo de exclusión tiene SU texto (uno por motivo) y el id', () => {
    for (const m of L.MOTIVOS) {
      expect(celdas([{ telefono: TEL(1), estado: 'excluido', motivo: m }])[0]).toMatchObject({ resultado: (R.noEnviado as Record<string, string>)[m], nombre: ID, fechaEnvio: '', fechaRespuesta: '' });
    }
    expect(new Set(L.MOTIVOS.map((m) => (R.noEnviado as Record<string, string>)[m])).size).toBe(L.MOTIVOS.length);
  });
  it('omitido por el servidor y rechazado por Meta', () => {
    expect(celdas([{ telefono: TEL(1), estado: 'omitido' }])[0]?.resultado).toBe(R.noEnviado.omitido);
    expect(celdas([{ telefono: TEL(1), estado: 'rechazado' }])[0]).toMatchObject({ resultado: R.rechazado, fechaEnvio: '' });
  });
  it('enviado: con fecha de envío; Sin respuesta, o «Sí»/«No» con su fecha de respuesta', () => {
    const enviadoEn = Date.UTC(2026, 10, 30, 14, 5);
    expect(celdas([{ telefono: TEL(1), estado: 'enviado', enviadoEn }])[0]).toEqual({ telefono: TEL(1), fechaEnvio: '2026-11-30 10:05', resultado: R.sinRespuesta, fechaRespuesta: '', nombre: ID });
    expect(celdas([{ telefono: TEL(1), estado: 'enviado', enviadoEn, respuesta: { valor: 'si', en: Date.UTC(2026, 10, 30, 18, 0) } }])[0])
      .toMatchObject({ resultado: R.si, fechaRespuesta: '2026-11-30 14:00', fechaEnvio: '2026-11-30 10:05' });
    expect(celdas([{ telefono: TEL(1), estado: 'enviado', enviadoEn, respuesta: { valor: 'no', en: Date.UTC(2026, 10, 30, 18, 0) } }])[0]?.resultado).toBe(R.no);
  });
  it('NEGATIVA: una respuesta que no es «si» ni «no» no cuenta como respuesta', () => {
    expect(celdas([{ telefono: TEL(1), estado: 'enviado', enviadoEn: AHORA, respuesta: { valor: 'quizás', en: AHORA } }])[0]).toMatchObject({ resultado: R.sinRespuesta, fechaRespuesta: '' });
  });
  it('NEGATIVA: estado o motivo desconocido lanza (nunca se inventa un texto); sin bloque o sin id, también', () => {
    expect(() => celdas([{ telefono: TEL(1), estado: 'quién-sabe' }])).toThrow();
    expect(() => celdas([{ telefono: TEL(1), estado: 'excluido', motivo: 'inventado' }])).toThrow();
    expect(() => L.celdasDeCampana({ bloque: undefined, campanaId: ID, entradas: [] })).toThrow();
    expect(() => L.celdasDeCampana({ bloque: BLOQUE, campanaId: '', entradas: [] })).toThrow();
  });
  it('un teléfono sale UNA vez (con o sin +) y uno vacío no sale', () => {
    const r = celdas([{ telefono: `+${TEL(1)}`, estado: 'pendiente' }, { telefono: TEL(1), estado: 'omitido' }, { telefono: '', estado: 'pendiente' }]);
    expect(r).toHaveLength(1);
    expect(r[0]?.telefono).toBe(TEL(1));
  });
});
