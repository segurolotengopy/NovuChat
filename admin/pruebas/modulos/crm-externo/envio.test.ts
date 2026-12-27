/** CRM externo: la dirección se valida AL CONECTAR, la lectura de la hoja y las claves. Sin red. */
import { IP_PUBLICA } from './direccion-de-ejemplo.ts';
import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { request as pedirHttp } from 'node:http';
import { claveDelMapa } from '../../../functions/src/modulos/crm-externo/claves.ts';
import { crearFetchFijado, esDestinoDelCrm } from '../../../functions/src/modulos/crm-externo/envio.ts';
import { ALCANCE_LECTURA, ErrorDeHoja, crearLectorDeHoja } from '../../../functions/src/modulos/crm-externo/hoja.ts';

describe('direcciones', () => {
  it.each(['127.0.0.1', '10.0.0.1', '169.254.169.254', '192.0.2.5', '198.18.1.1', '198.51.100.7', '203.0.113.9', '::1',
    '2001:db8::1', '2001::5', '100::1', 'fec0::1', '::ffff:127.0.0.1', 'no-es-ip'])('NIEGA %s', (ip) => {
    expect(esDestinoDelCrm(ip)).toBe(false);
  });
  it('una dirección pública se admite', () => {
    expect(esDestinoDelCrm(IP_PUBLICA)).toBe(true);
    expect(esDestinoDelCrm('2606:2800:220:1::1')).toBe(true);
  });

  it('si el DNS cambia entre la validación y la conexión, no se conecta', async () => {
    let veces = 0;
    const resolver = async () => (++veces === 1 ? [IP_PUBLICA] : ['127.0.0.1']);
    await resolver(); // la validación previa vio una pública
    await expect(crearFetchFijado(resolver)('https://crm.ejemplo.test/x', { method: 'POST', body: '{}' }))
      .rejects.toMatchObject({ name: 'DestinoPrivado' });
    expect(veces).toBe(2);
  });

  it('el socket usa solo lo que entrega el `lookup` validado, y una respuesta se acota', async () => {
    const servidor = createServer((_q, r) => { r.writeHead(302, { location: 'http://127.0.0.1/' }); r.end('x'.repeat(10_000)); });
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
    const puerto = (servidor.address() as { port: number }).port;
    let vistas: unknown;
    // Transporte de prueba: HTTP local en lugar de HTTPS, conservando las opciones que arma el código.
    const fetchFijado = crearFetchFijado(async () => [IP_PUBLICA], ((url: URL, o: any, cb: any) => {
      vistas = o;
      return pedirHttp({ host: '127.0.0.1', port: puerto, path: url.pathname, method: o.method, headers: o.headers }, cb);
    }) as never);
    const r = await fetchFijado('https://crm.ejemplo.test/x', { method: 'POST', body: '{}', headers: {} });
    expect(r.status).toBe(302); // no se sigue
    expect((await r.text()).length).toBeLessThanOrEqual(4096);
    expect(typeof (vistas as { lookup?: unknown }).lookup).toBe('function');
    servidor.close();
  });

  it('NIEGA http y una IP literal', async () => {
    const f = crearFetchFijado(async () => [IP_PUBLICA]);
    await expect(f('http://crm.ejemplo.test/')).rejects.toMatchObject({ name: 'DestinoPrivado' });
    await expect(f(`https://${IP_PUBLICA}/`)).rejects.toMatchObject({ name: 'DestinoPrivado' });
  });
});

describe('claves', () => {
  const mapa = JSON.stringify({ crm01: 'clave-inventada-de-prueba-01' });
  it('da la del alias y nada más', () => {
    expect(claveDelMapa(mapa, 'crm01')).toBe('clave-inventada-de-prueba-01');
    for (const [crudo, alias] of [[mapa, 'crm02'], [mapa, '__proto__'], ['no es json', 'crm01'], ['[]', 'crm01'], ['{"crm01":"corta"}', 'crm01'], ['{}', 'crm01']]) {
      expect(claveDelMapa(crudo!, alias!)).toBeNull();
    }
  });
});

describe('lectura de la hoja', () => {
  const responder = (llamadas: Array<{ url: string; init: RequestInit }>, estadoHoja = 200) => (async (url: unknown, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    if (String(url).includes('generateAccessToken')) return new Response(JSON.stringify({ accessToken: 't-inventado' }));
    return new Response(JSON.stringify({ valueRanges: [{ values: [['a']] }] }), { status: estadoHoja });
  }) as typeof fetch;

  it('pide solo lectura para la cuenta del comercio y no escribe', async () => {
    const llamadas: Array<{ url: string; init: RequestInit }> = [];
    const leer = crearLectorDeHoja({ cuentaServicio: 'cuenta-inventada', tokenDeLaFunction: async () => 'propio', fetch: responder(llamadas) });
    expect(await leer('archivo-inventado', ["'Leads_CRM'!A3:B3"])).toEqual([[['a']]]);
    expect(JSON.parse(llamadas[0]!.init.body as string)).toEqual({ scope: [ALCANCE_LECTURA] });
    expect(ALCANCE_LECTURA.endsWith('spreadsheets.readonly')).toBe(true);
    expect(llamadas[1]!.init.method).toBe('GET');
    expect(llamadas[1]!.url).toContain('values:batchGet');
  });
  it('un error lleva solo un código, sin el id de la hoja', async () => {
    const leer = crearLectorDeHoja({ cuentaServicio: 'c', tokenDeLaFunction: async () => 'p', fetch: responder([], 403) });
    const e = await leer('archivo-inventado', ["'x'!A1:A1"]).then(() => null, (x: ErrorDeHoja) => x);
    expect(e!.codigo).toBe('hoja_403');
    expect(e!.message).toBe('hoja_403');
  });
});
