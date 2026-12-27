/** CRM externo: el contrato (pura): cuerpo, firma, cabeceras, decisión y validación de la dirección. */
import { describe, expect, it } from 'vitest';
import {
  cabecerasCrm, cuerpoDelEvento, decidirTrasRespuesta, firmarCrm, nombreSaneado, urlBaseValida, type DocumentoDeSalida,
} from '../../../functions/src/modulos/crm-externo/contrato.ts';

const MS = Date.UTC(2026, 11, 21, 15);
const ID = 'a'.repeat(64);

describe('firma y cabeceras', () => {
  it('vector literal (marca de tiempo de 9 dígitos para no tropezar con el saneo de secuencias largas)', () => {
    expect(firmarCrm('secreto-de-prueba-no-real', '900000000', '{"event_id":"x"}'))
      .toBe('sha256=e385bc30fdf3d2a660d87b878d75216e018a605ab09c9a65045978e69122a7ba');
  });
  it('cabeceras exactas', () => {
    expect(cabecerasCrm('clave-de-prueba', '900000000', 'sha256=ab')).toEqual({
      'Content-Type': 'application/json',
      'X-NovuChat-Key-Id': 'clave-de-prueba',
      'X-NovuChat-Timestamp': '900000000',
      'X-NovuChat-Signature': 'sha256=ab',
    });
  });
});

describe('cuerpo', () => {
  const completo: DocumentoDeSalida = {
    tipo: 'consent.updated', ocurridoEnMs: MS, telefono: '59100000001', nombre: 'Ana', fuente: 'meta_ad', adId: 'ad-1',
    optInMarketing: false, noContactar: true, motivo: 'uso_extendido',
  };
  it('el orden de las claves es fijo y occurred_at termina en Z', () => {
    const c = JSON.parse(cuerpoDelEvento(completo, ID));
    expect(Object.keys(c)).toEqual(['event_id', 'event_type', 'occurred_at', 'contact', 'metadata']);
    expect(Object.keys(c.contact)).toEqual(['phone_e164', 'full_name', 'source', 'referral_data', 'opt_in_marketing', 'no_contactar']);
    expect(c.occurred_at.endsWith('Z')).toBe(true);
    expect(c.contact.phone_e164).toMatch(/^\+[1-9]\d{6,14}$/);
    expect(c.contact.referral_data).toEqual({ ad_id: 'ad-1' });
  });
  it('la lista de claves es exactamente la esperada por tipo', () => {
    const k = (d: DocumentoDeSalida) => Object.keys(JSON.parse(cuerpoDelEvento(d, ID)).contact);
    expect(k({ tipo: 'contact.seen', ocurridoEnMs: MS, telefono: '59100000001', fuente: 'whatsapp' })).toEqual(['phone_e164', 'source']);
    expect(k({ tipo: 'consent.updated', ocurridoEnMs: MS, telefono: '59100000001', optInMarketing: true })).toEqual(['phone_e164', 'opt_in_marketing']);
    expect(k({ tipo: 'consent.updated', ocurridoEnMs: MS, telefono: '59100000001', optInMarketing: false })).toEqual(['phone_e164', 'opt_in_marketing']);
    expect(k({ tipo: 'consent.updated', ocurridoEnMs: MS, telefono: '59100000001', noContactar: true })).toEqual(['phone_e164', 'no_contactar']);
    const h = JSON.parse(cuerpoDelEvento({ tipo: 'handoff.requested', ocurridoEnMs: MS, telefono: '59100000001', motivo: 'uso_extendido' }, ID));
    expect(Object.keys(h.contact)).toEqual(['phone_e164']);
    expect(h.metadata).toEqual({ motivo: 'uso_extendido' });
  });
  it('full_name solo con nombre, y de 160 o menos', () => {
    expect(cuerpoDelEvento({ tipo: 'contact.seen', ocurridoEnMs: MS, telefono: '59100000001' }, ID)).not.toContain('full_name');
    const n = nombreSaneado('y'.repeat(300));
    expect(n).toHaveLength(160);
    expect(JSON.parse(cuerpoDelEvento({ tipo: 'contact.seen', ocurridoEnMs: MS, telefono: '59100000001', nombre: n }, ID)).contact.full_name).toHaveLength(160);
  });
  it('opt_in_marketing false se conserva y noContactar solo si es true', () => {
    expect(cuerpoDelEvento({ tipo: 'consent.updated', ocurridoEnMs: MS, telefono: '59100000001', optInMarketing: false }, ID)).toContain('"opt_in_marketing":false');
  });
});

describe('decidirTrasRespuesta', () => {
  it.each([
    [202, '{}', { final: 'enviado' }],
    [200, '{"status":"duplicate_ignored"}', { final: 'duplicado' }],
    [200, '{"status":"otro"}', { final: 'enviado' }],
    [204, '', { final: 'enviado' }],
    [301, '', { final: 'rechazado', motivo: 'redireccion' }],
    [302, '', { final: 'rechazado', motivo: 'redireccion' }],
    [401, '{"reason":"signature_mismatch"}', { final: 'rechazado', motivo: 'signature_mismatch' }],
    [401, '{"reason":"missing_headers"}', { final: 'rechazado', motivo: 'missing_headers' }],
    [401, '{"reason":"invalid_timestamp"}', { final: 'rechazado', motivo: 'invalid_timestamp' }],
    [401, '{"reason":"timestamp_out_of_window"}', { final: 'rechazado', motivo: 'timestamp_out_of_window' }],
    [401, '{"reason":"inventado"}', { final: 'rechazado', motivo: 'no_autorizado' }],
    [401, '{}', { final: 'rechazado', motivo: 'no_autorizado' }],
    [401, 'no es json', { final: 'rechazado', motivo: 'no_autorizado' }],
    [400, '{}', { final: 'rechazado', motivo: 'http_400' }],
    [404, '{}', { final: 'rechazado', motivo: 'http_404' }],
    [429, '{}', { reintentar: true, codigo: 'http_429' }],
    [500, '{}', { reintentar: true, codigo: 'http_500' }],
    [503, 'x', { reintentar: true, codigo: 'http_503' }],
  ])('%i %s', (status, cuerpo, esperado) => {
    expect(decidirTrasRespuesta(status, cuerpo)).toEqual(esperado);
  });
});

describe('urlBaseValida', () => {
  it('acepta https con nombre de dominio, con o sin barra final', () => {
    expect(urlBaseValida('https://crm.ejemplo.com')).toEqual({ ok: true, host: 'crm.ejemplo.com', base: 'https://crm.ejemplo.com' });
    expect(urlBaseValida('https://crm.ejemplo.com/')).toMatchObject({ ok: true, base: 'https://crm.ejemplo.com' });
  });
  it.each([
    'http://crm.ejemplo.com', 'https://127.0.0.1', 'https://10.0.0.1', 'https://[::1]', 'https://[::ffff:7f00:1]',
    'https://[::ffff:127.0.0.1]', 'https://crm.ejemplo.com:8443', 'https://usuario@crm.ejemplo.com',
    'https://usuario:clave@crm.ejemplo.com', 'https://crm.ejemplo.com/ruta', 'https://crm.ejemplo.com/?a=1',
    'https://crm.ejemplo.com/#x', 'no es una url', '', 'ftp://crm.ejemplo.com',
  ])('NIEGA %s', (u) => { expect(urlBaseValida(u)).toEqual({ ok: false }); });
  it('NIEGA un valor que no es cadena', () => {
    for (const v of [null, undefined, 7, {}, [], true]) expect(urlBaseValida(v)).toEqual({ ok: false });
  });
});

describe('nombreSaneado: invisibles y puntos de código', () => {
  it('quita C0, C1, marcas bidireccionales y de ancho cero', () => {
    const sucio = 'A\u0085b\u200Ec\u202Ed\u2066e\u2069f\u200Bg\u200Dh\u2060i\uFEFFj\u009Fk\u007Fl\u0001m';
    expect(nombreSaneado(sucio)).toBe('Abcdefghijklm');
  });
  it('corta por puntos de código: un emoji no se parte', () => {
    const n = nombreSaneado('😀'.repeat(200))!;
    expect(Array.from(n)).toHaveLength(160);
    expect(n).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(nombreSaneado('\u200B\u202E  \uFEFF')).toBeUndefined();
  });
});
