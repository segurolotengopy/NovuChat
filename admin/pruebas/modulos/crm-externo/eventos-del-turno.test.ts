/** CRM externo: `eventosCrmDelTurno` (pura). Cada fila de la tabla del documento del módulo, negando. Datos de prueba, ninguno real. */
import { describe, expect, it } from 'vitest';
import { eventosCrmDelTurno, type EntradaCrmDelTurno } from '../../../functions/src/modulos/crm-externo/alTurno.ts';
import { idDeEvento } from '../../../functions/src/modulos/crm-externo/contrato.ts';

const AHORA = Date.UTC(2026, 11, 21, 15);
const DESDE = AHORA - 60_000;
const base = (o: Partial<EntradaCrmDelTurno> = {}): EntradaCrmDelTurno => ({
  tenantId: 'comercio-a', ficha: { modulos: ['crm-externo'] }, rama: 'contado', telefono: '59100000001',
  direccion: 'entrante', ahoraMs: AHORA, origenVentana: 'directo', conversacionNueva: false, conversacionDesdeMs: DESDE,
  aviso: null, resultadoDeCampana: null, ...o,
});
const tipos = (e: EntradaCrmDelTurno) => eventosCrmDelTurno(e).map((x) => x.tipo);

describe('afirmativas', () => {
  it('contact.seen: conversación nueva, directo', () => {
    const r = eventosCrmDelTurno(base({ conversacionNueva: true }));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: 'contact.seen', ocurridoEnMs: DESDE, fuente: 'whatsapp', telefono: '59100000001' });
    expect(r[0]!.adId).toBeUndefined();
    expect(r[0]!.venceMs).toBe(AHORA + 7 * 86_400_000);
  });
  it('contact.seen: de anuncio lleva meta_ad y adId', () => {
    const r = eventosCrmDelTurno(base({ conversacionNueva: true, origenVentana: 'anuncio', adId: 'ad-1' }));
    expect(r[0]).toMatchObject({ fuente: 'meta_ad', adId: 'ad-1' });
  });
  it('no_contactar', () => {
    const r = eventosCrmDelTurno(base({ evento: 'no_contactar', idMeta: 'wamid.1' }));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: 'consent.updated', noContactar: true, ocurridoEnMs: AHORA });
    expect(r[0]!.eventId).toBe(idDeEvento('comercio-a', 'consent.updated', '59100000001', 'nc:wamid.1'));
  });
  it('baja: en cualquier rama', () => {
    for (const rama of ['contado', 'cortado', 'bloqueado'] as const) {
      const r = eventosCrmDelTurno(base({ rama, evento: 'campana_respuesta', respuestaCampana: 'no', resultadoDeCampana: 'baja', campanaEnvioId: 'env1' }));
      expect(r).toHaveLength(1);
      expect(r[0]).toMatchObject({ tipo: 'consent.updated', optInMarketing: false });
      expect(r[0]!.eventId).toBe(idDeEvento('comercio-a', 'consent.updated', '59100000001', 'no:env1'));
    }
  });
  it('permiso: un «sí» aplicado da exactamente un opt-in true, y el reintento el mismo id', () => {
    const e = base({ evento: 'campana_respuesta', respuestaCampana: 'si', resultadoDeCampana: 'respuesta', campanaEnvioId: 'env1' });
    const r = eventosCrmDelTurno(e);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: 'consent.updated', optInMarketing: true });
    expect(eventosCrmDelTurno({ ...e, ahoraMs: AHORA + 5000 })[0]!.eventId).toBe(r[0]!.eventId);
  });
  it('sin campanaEnvioId, el ancla usa idMeta', () => {
    const e = base({ evento: 'campana_respuesta', respuestaCampana: 'si', resultadoDeCampana: 'respuesta', idMeta: 'wamid.9' });
    expect(eventosCrmDelTurno(e)[0]!.eventId).toBe(idDeEvento('comercio-a', 'consent.updated', '59100000001', 'si:wamid.9'));
  });
  it('handoff.requested por uso extendido', () => {
    const r = eventosCrmDelTurno(base({ aviso: 'operador' }));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: 'handoff.requested', motivo: 'uso_extendido' });
    expect(r[0]!.eventId).toBe(idDeEvento('comercio-a', 'handoff.requested', '59100000001', `op:${DESDE}`));
  });
  it('el orden de salida es el de la tabla', () => {
    expect(tipos(base({ conversacionNueva: true, aviso: 'operador' }))).toEqual(['contact.seen', 'handoff.requested']);
  });
  it('eventId: 64 hexadecimales, sin el teléfono como texto visible; determinista; cambia con tenant y ancla', () => {
    const e = base({ conversacionNueva: true });
    const id = eventosCrmDelTurno(e)[0]!.eventId;
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toContain('59100000001');
    expect(eventosCrmDelTurno(e)[0]!.eventId).toBe(id);
    expect(eventosCrmDelTurno({ ...e, tenantId: 'comercio-b' })[0]!.eventId).not.toBe(id);
    expect(eventosCrmDelTurno({ ...e, conversacionDesdeMs: DESDE + 1 })[0]!.eventId).not.toBe(id);
  });
  it('nombre: saneado, recortado a 160, vacío no sale, ausente no sale', () => {
    const con = (n: string | undefined) => eventosCrmDelTurno(base({ conversacionNueva: true, nombreContacto: n }))[0]!;
    expect(con('Ana\u0000 \u0007  Pérez   López')!.nombre).toBe('Ana Pérez López');
    expect(con('x'.repeat(200))!.nombre).toHaveLength(160);
    expect('nombre' in con('   ')).toBe(false);
    expect('nombre' in con('')).toBe(false);
    expect('nombre' in con(undefined)).toBe(false);
  });
});

describe('anclas y valores no finitos', () => {
  it('dos turnos iguales sin idMeta dan el mismo eventId (aunque cambie la hora del turno)', () => {
    const e = base({ evento: 'no_contactar' });
    const a = eventosCrmDelTurno(e);
    const b = eventosCrmDelTurno({ ...e, ahoraMs: AHORA + 7000 });
    expect(a).toHaveLength(1);
    expect(b[0]!.eventId).toBe(a[0]!.eventId);
    const c = base({ evento: 'campana_respuesta', respuestaCampana: 'si', resultadoDeCampana: 'respuesta' });
    expect(eventosCrmDelTurno({ ...c, ahoraMs: AHORA + 9000 })[0]!.eventId).toBe(eventosCrmDelTurno(c)[0]!.eventId);
  });
  it('sin idMeta, sin campaña y sin inicio de conversación no se emite (nunca se ancla a la hora del turno)', () => {
    expect(eventosCrmDelTurno(base({ evento: 'no_contactar', conversacionDesdeMs: null }))).toEqual([]);
    expect(eventosCrmDelTurno(base({ evento: 'campana_respuesta', respuestaCampana: 'no', resultadoDeCampana: 'baja', conversacionDesdeMs: null, rama: 'cortado' }))).toEqual([]);
  });
  it('valores no finitos no emiten', () => {
    for (const malo of [NaN, Infinity, -Infinity]) {
      expect(eventosCrmDelTurno(base({ conversacionNueva: true, aviso: 'operador', conversacionDesdeMs: malo }))).toEqual([]);
      expect(eventosCrmDelTurno(base({ conversacionNueva: true, ahoraMs: malo }))).toEqual([]);
    }
  });
});

describe('NIEGA', () => {
  const E = base({ conversacionNueva: true, aviso: 'operador' });
  it('módulo apagado, ficha nula o modulos que no es lista', () => {
    expect(eventosCrmDelTurno({ ...E, ficha: { modulos: ['crm'] } })).toEqual([]);
    expect(eventosCrmDelTurno({ ...E, ficha: null })).toEqual([]);
    expect(eventosCrmDelTurno({ ...E, ficha: undefined })).toEqual([]);
    expect(eventosCrmDelTurno({ ...E, ficha: { modulos: 'crm-externo' } })).toEqual([]);
    expect(eventosCrmDelTurno({ ...E, ficha: { modulos: { 'crm-externo': true } } })).toEqual([]);
  });
  it('teléfono que no es E.164', () => {
    for (const t of ['0123456789', '1234567', '1234567890123456', '+59100000001', 'abc12345678', '']) {
      expect(eventosCrmDelTurno({ ...E, telefono: t })).toEqual([]);
    }
  });
  it('un saliente con conversacionNueva no da contact.seen', () => {
    expect(tipos(base({ direccion: 'saliente', conversacionNueva: true }))).toEqual([]);
  });
  it('cortado y bloqueado: solo la baja', () => {
    for (const rama of ['cortado', 'bloqueado'] as const) {
      expect(tipos(base({ rama, conversacionNueva: true, aviso: 'operador', evento: 'no_contactar' }))).toEqual([]);
      expect(tipos(base({ rama, evento: 'campana_respuesta', respuestaCampana: 'si', resultadoDeCampana: 'respuesta' }))).toEqual([]);
    }
  });
  it('ya_baja, invalida y no_aplica no emiten', () => {
    for (const r of ['ya_baja', 'invalida', 'no_aplica', null]) {
      for (const resp of ['si', 'no'] as const) {
        expect(tipos(base({ evento: 'campana_respuesta', respuestaCampana: resp, resultadoDeCampana: r }))).toEqual([]);
      }
    }
  });
  it('resultados cruzados no emiten', () => {
    expect(tipos(base({ evento: 'campana_respuesta', respuestaCampana: 'si', resultadoDeCampana: 'baja' }))).toEqual([]);
    expect(tipos(base({ evento: 'campana_respuesta', respuestaCampana: 'no', resultadoDeCampana: 'respuesta' }))).toEqual([]);
  });
  it('aviso bloqueado no emite', () => {
    expect(tipos(base({ aviso: 'bloqueado' }))).toEqual([]);
  });
  it('riesgo y texto metidos a la fuerza no aparecen en la salida', () => {
    const e = { ...base({ conversacionNueva: true, evento: 'no_contactar' }), riesgo: true, texto: 'texto privado del cliente' } as unknown as EntradaCrmDelTurno;
    const s = JSON.stringify(eventosCrmDelTurno(e));
    expect(s).not.toContain('riesgo');
    expect(s).not.toContain('texto privado');
    expect(s).not.toContain('"texto"');
  });
});
