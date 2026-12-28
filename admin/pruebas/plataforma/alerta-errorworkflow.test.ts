/**
 * ALERTA DEL ERRORWORKFLOW («Error de envío incierto» -> Function `alertaOperativa`): probada NEGANDO.
 *
 * Se ejecuta el código REAL de «Armar alerta» (el del JSON versionado), se simula el nodo Crypto de n8n con
 * `createHmac(clave).update(aFirmar)` (hex, como en `CryptoV2.node.js` de n8n-nodes-base 2.36.5) y el resultado entra a
 * `atenderAlerta()` con un almacén en memoria. Vive en `plataforma/` para no importar hacia arriba (la Function es de
 * Plataforma). Valores sintéticos ARMADOS EN EJECUCIÓN: ningún teléfono, correo ni identificador literal en el repositorio.
 */
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { atenderAlerta, type Enviar, type Envio } from '../../functions/src/plataforma/alertaOperativa.ts';
import { ErrorContrato, validarEntrada } from '../../functions/src/plataforma/alertaContenido.ts';
import { codigoDe, ejecutar, expresion, leerFlujo, nodo, type J } from '../lib/flujo';
import { almacenEnMemoria } from './alerta-almacen-memoria.ts';
import { AHORA } from './alerta-almacen-contrato.ts';

const f = leerFlujo('error-envio-incierto.json');
const REGISTRAR = codigoDe(f, 'Registrar flujo y hora');
const ARMAR = codigoDe(f, 'Armar alerta');
const CLAVE = ['clave', 'de', 'prueba', 'solo', 'para', 'esta', 'suite'].join('-');
const OTRA_CLAVE = ['otra', 'clave', 'de', 'prueba'].join('-');
const HOSTS = ['github.com'];
const DETENER = 'Detener por envío incierto';

const relojEn = (ms: number) => class extends Date {
  constructor(...a: unknown[]) { super(...(a.length ? (a as [number]) : [ms])); }
  static override now(): number { return ms; }
};

interface Salida { cuerpo: string; marca: string; aFirmar: string }
/** Registrar -> Armar, con el reloj en `ms`. `entrada` es lo que entrega el Error Trigger. */
function armar(entrada: J, ms = AHORA): Salida {
  const globales = { Date: relojEn(ms) };
  const [reg] = ejecutar(REGISTRAR, [entrada], {}, globales);
  const [s] = ejecutar(ARMAR, [reg!], { 'Error del flujo': entrada }, globales);
  return s as unknown as Salida;
}
/** Lo que haría el nodo Crypto: HMAC SHA256 hex de la expresión `value`, con la clave de la credencial. */
function firmar(s: Salida, clave = CLAVE): string {
  const valor = String(expresion(nodo(f, 'Firmar alerta (HMAC)').parameters['value'], s as unknown as J));
  return createHmac('sha256', clave).update(valor).digest('hex');
}
const entradaDe = (extra: J = {}, nombre = 'Demo A · Agendamiento', ultimo = DETENER): J => ({
  execution: { id: '1', lastNodeExecuted: ultimo, error: { message: 'x' } }, workflow: { name: nombre }, ...extra,
});

function llamar(cuerpo: string, marca: string, firma: string, ahora = AHORA) {
  const almacen = almacenEnMemoria();
  const enviados: Envio[] = [];
  const enviar: Enviar = async (e) => { enviados.push(e); };
  const cab: Record<string, string> = { 'x-novuchat-alerta-timestamp': marca, 'x-novuchat-alerta-signature': firma };
  const r = atenderAlerta(
    { metodo: 'POST', cabecera: (n) => cab[n.toLowerCase()], crudo: Buffer.from(cuerpo, 'utf8') },
    { secreto: CLAVE, ahoraMs: ahora, cargar: async () => ({ almacen, enviar, hosts: HOSTS, denegar: [] }) });
  return { r, almacen, enviados };
}

describe('firma del errorWorkflow contra la Function', () => {
  it('«Armar alerta» + Crypto simulado: la Function responde 200 y manda el correo urgente', async () => {
    const s = armar(entradaDe());
    expect(s.aFirmar).toBe(`${s.marca}.${s.cuerpo}`);
    expect(s.marca).toBe(String(AHORA));
    const { r, enviados } = llamar(s.cuerpo, s.marca, firmar(s));
    expect(await r).toEqual({ status: 200, cuerpo: 'enviado' });
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.asunto).toContain('Envío incierto');
  });

  it('el HTTP Request manda marca, firma y cuerpo tal como los entrega el Crypto', () => {
    const s = armar(entradaDe());
    const firma = firmar(s);
    const j = { ...s, firma } as unknown as J;
    const h = nodo(f, 'Enviar alerta operativa').parameters;
    expect(expresion(h['body'], j)).toBe(s.cuerpo);
    expect(expresion(h['url'], j)).toBe('REEMPLAZAR_URL_ALERTA_OPERATIVA');
    const cab = Object.fromEntries(h['headerParameters'].parameters.map((x: { name: string; value: string }) => [x.name, expresion(x.value, j)]));
    expect(cab).toEqual({ 'X-NovuChat-Alerta-Timestamp': s.marca, 'X-NovuChat-Alerta-Signature': firma });
  });

  it('un flujo con «ñ» y «—» viaja escapado (ASCII puro) y la Function lo acepta', async () => {
    const s = armar(entradaDe({}, 'Año nuevo — Agenda'));
    expect(/^[\x20-\x7e]*$/.test(s.cuerpo)).toBe(true);
    expect(s.cuerpo).toContain('\\u00f1');
    expect(s.cuerpo).toContain('\\u2014');
    expect(JSON.parse(s.cuerpo).flujo).toBe('Año nuevo — Agenda');
    expect(Buffer.from(s.cuerpo, 'utf8').length).toBe(s.cuerpo.length);
    expect((await llamar(s.cuerpo, s.marca, firmar(s)).r).status).toBe(200);
  });

  it('NEGANDO: firma de otra clave -> 401, sin guardar ni enviar', async () => {
    const s = armar(entradaDe());
    const { r, almacen, enviados } = llamar(s.cuerpo, s.marca, firmar(s, OTRA_CLAVE));
    expect((await r).status).toBe(401);
    expect(enviados).toHaveLength(0);
    expect(almacen.eventos.size).toBe(0);
  });

  it('NEGANDO: marca de hace 121 s -> 401 (la ventana es de 120 s)', async () => {
    const s = armar(entradaDe(), AHORA - 121_000);
    expect((await llamar(s.cuerpo, s.marca, firmar(s)).r).status).toBe(401);
    const fresca = armar(entradaDe(), AHORA - 119_000);
    expect((await llamar(fresca.cuerpo, fresca.marca, firmar(fresca)).r).status).toBe(200);
  });

  it('NEGANDO: un solo byte alterado en el cuerpo -> 401', async () => {
    const s = armar(entradaDe());
    const alterado = s.cuerpo.replace('urgente', 'urgentf');
    expect(alterado).not.toBe(s.cuerpo);
    expect(alterado.length).toBe(s.cuerpo.length);
    expect((await llamar(alterado, s.marca, firmar(s)).r).status).toBe(401);
  });

  it('NEGANDO: firmar el texto SIN escapar (con «ñ/—») no vale: 401', async () => {
    const s = armar(entradaDe({}, 'Año nuevo — Agenda'));
    const sinEscapar = JSON.stringify(JSON.parse(s.cuerpo));
    expect(sinEscapar).not.toBe(s.cuerpo);
    const firmaMala = createHmac('sha256', CLAVE).update(`${s.marca}.${sinEscapar}`).digest('hex');
    expect((await llamar(s.cuerpo, s.marca, firmaMala).r).status).toBe(401);
    // El cuerpo sin escapar enviado como bytes UTF-8 tampoco coincide con lo firmado sobre el escapado.
    expect((await llamar(sinEscapar, s.marca, firmar(s)).r).status).toBe(401);
  });
});

describe('niveles: envio_incierto = urgente; cualquier otro error = aviso', () => {
  it('«Detener por envío incierto» -> urgente, envio_incierto, con el nodo', () => {
    const c = JSON.parse(armar(entradaDe()).cuerpo);
    expect(c).toMatchObject({ nivel: 'urgente', tipo_error: 'envio_incierto', nodo: DETENER, proyecto: 'novuchat' });
  });

  it('cualquier otro nodo, uno parecido o ninguno -> aviso, error_de_flujo y sin nodo', () => {
    for (const ultimo of ['Enviar por el relé', `${DETENER} `, DETENER.toLowerCase(), '', 'Detener']) {
      const c = JSON.parse(armar(entradaDe({}, 'Demo A', ultimo)).cuerpo);
      expect(c, ultimo).toMatchObject({ nivel: 'aviso', tipo_error: 'error_de_flujo' });
      expect(c.nodo, ultimo).toBeUndefined();
    }
    for (const e of [{}, { execution: null }, { execution: 'x' }, { execution: {} }]) {
      expect(JSON.parse(armar(e).cuerpo)).toMatchObject({ nivel: 'aviso', tipo_error: 'error_de_flujo' });
    }
  });

  it('el aviso (no urgente) también pasa la firma y el contrato: 200', async () => {
    const s = armar(entradaDe({}, 'Demo A', 'Otro nodo'));
    expect(await llamar(s.cuerpo, s.marca, firmar(s)).r).toEqual({ status: 200, cuerpo: 'enviado' });
  });
});

describe('entrega fallida en un turno urgente: el código fijo exacto = urgente, con cupo propio', () => {
  const CODIGO = 'ENTREGA_URGENTE_FALLIDA';
  const conMensaje = (message: unknown, ultimo = 'Resumen del turno'): J =>
    ({ execution: { lastNodeExecuted: ultimo, error: { message } }, workflow: { name: 'Demo A' } }) as J;
  /** Procesa varias alertas EN ORDEN contra el mismo almacén (mismos cupos). */
  async function enOrden(pasos: { entrada: J; ms: number }[]) {
    const almacen = almacenEnMemoria();
    const enviados: Envio[] = [];
    const estados: string[] = [];
    for (const { entrada, ms } of pasos) {
      const s = armar(entrada, ms);
      const cab: Record<string, string> = { 'x-novuchat-alerta-timestamp': s.marca, 'x-novuchat-alerta-signature': firmar(s) };
      const r = await atenderAlerta(
        { metodo: 'POST', cabecera: (n) => cab[n.toLowerCase()], crudo: Buffer.from(s.cuerpo, 'utf8') },
        { secreto: CLAVE, ahoraMs: ms, cargar: async () => ({ almacen, enviar: async (e) => { enviados.push(e); }, hosts: HOSTS, denegar: [] }) });
      estados.push(r.cuerpo);
    }
    return { estados, enviados };
  }

  it('el código, solo o con el « [line N]» que agrega el nodo Code de n8n -> urgente; la Function lo envía', async () => {
    for (const m of [CODIGO, `${CODIGO} [line 7]`, `${CODIGO} [line 1234]`]) {
      const s = armar(conMensaje(m));
      const c = JSON.parse(s.cuerpo);
      expect(c, m).toMatchObject({ nivel: 'urgente', tipo_error: 'entrega_urgente', asunto: 'Mensaje urgente sin entregar' });
      expect(c.nodo, m).toBeUndefined();
      expect(validarEntrada(c, { hosts: HOSTS, denegar: [], ahoraMs: AHORA }).saneado, m).toBe(false);
      const { r, enviados } = llamar(s.cuerpo, s.marca, firmar(s));
      expect(await r).toEqual({ status: 200, cuerpo: 'enviado' });
      expect(enviados[0]!.asunto).toContain('URGENTE');
    }
  });

  it('NEGANDO: un mensaje parecido, otro error o un tipo raro -> aviso, y el mensaje no se copia', () => {
    const parecidos = [
      CODIGO.toLowerCase(), ` ${CODIGO}`, `${CODIGO} `, `${CODIGO}.`, `${CODIGO}S`, `x ${CODIGO}`, `Error: ${CODIGO}`, `${CODIGO}: 1 de 2`,
      `${CODIGO} [line x]`, `${CODIGO}[line 7]`, `${CODIGO} [line 7] x`, `${CODIGO} [line 7] [line 8]`, `${CODIGO}\n`, `${CODIGO} [line 7]\n`,
      'Entrega fallida: 1 de 1 mensaje(s) del turno sin entregar', '', undefined, null, 7, [CODIGO], { message: CODIGO },
    ];
    for (const m of parecidos) {
      const s = armar(conMensaje(m));
      expect(JSON.parse(s.cuerpo), String(m)).toMatchObject({ nivel: 'aviso', tipo_error: 'error_de_flujo' });
      expect(s.cuerpo, String(m)).not.toContain('ENTREGA_URGENTE');
    }
    for (const e of [{ execution: { error: null } }, { execution: { error: CODIGO } }, { error: { message: CODIGO } }]) {
      expect(JSON.parse(armar(e).cuerpo)).toMatchObject({ nivel: 'aviso' });
    }
  });

  it('«Detener por envío incierto» sigue siendo envio_incierto aunque el mensaje sea el código', () => {
    expect(JSON.parse(armar(conMensaje(CODIGO, DETENER)).cuerpo)).toMatchObject({ tipo_error: 'envio_incierto', nodo: DETENER });
  });

  it('PII: con datos en todos los demás campos del error, la alerta urgente no copia ninguno', () => {
    const TEL = ['5917', '0000001'].join('');
    const s = armar({ execution: { id: '987654', url: `https://n8n.invalido/${TEL}`, lastNodeExecuted: `Nodo ${TEL}`,
      error: { message: CODIGO, description: `texto privado ${TEL}`, stack: `texto privado ${TEL}` } }, workflow: { name: 'Demo A' }, texto: `texto privado ${TEL}` });
    expect(JSON.parse(s.cuerpo).nivel).toBe('urgente');
    for (const m of [TEL, 'texto privado', '987654', 'n8n.invalido', CODIGO]) expect(s.cuerpo, m).not.toContain(m);
  });

  it('CUPO: un error común de hace un minuto no frena la urgente (el cupo por hora es por tipo)', async () => {
    const { estados, enviados } = await enOrden([
      { entrada: conMensaje('otro'), ms: AHORA }, { entrada: conMensaje('otro'), ms: AHORA + 30_000 }, { entrada: conMensaje(CODIGO), ms: AHORA + 60_000 },
    ]);
    expect(estados).toEqual(['enviado', 'en_resumen', 'enviado']);
    expect(enviados[1]!.asunto).toContain('URGENTE');
  });

  it('CUPO: con el día agotado por errores comunes la urgente SALE, y dos urgentes en la misma hora salen las dos', async () => {
    const dia = Date.parse('2026-11-10T01:00:00Z');
    const comunes = [0, 1, 2, 3].map((h) => ({ entrada: conMensaje('otro'), ms: dia + h * 3_600_000 }));
    expect((await enOrden([...comunes, { entrada: conMensaje(CODIGO), ms: dia + 4 * 3_600_000 }])).estados).toEqual(['enviado', 'enviado', 'enviado', 'en_resumen', 'enviado']);
    expect((await enOrden([{ entrada: conMensaje(CODIGO), ms: AHORA }, { entrada: conMensaje(CODIGO), ms: AHORA + 60_000 }])).estados).toEqual(['enviado', 'enviado']);
  });

  it('ID: dos fallas en el mismo segundo no se confunden, el reintento del mismo cuerpo sí es duplicado, y el id no depende de la entrada', async () => {
    const id = (e: J): string => JSON.parse(armar(e).cuerpo).id_unico;
    const ids = Array.from({ length: 300 }, () => id(conMensaje(CODIGO)));
    expect(new Set(ids).size).toBe(300);
    for (const x of ids) {
      expect(x).toMatch(/^entrega_urgente-2026-11-07T15:00:00-[a-z]{6}-[bcdfghjkmnpqrstv]{10}$/);
      expect(() => validarEntrada({ ...JSON.parse(armar(conMensaje(CODIGO)).cuerpo), id_unico: x }, { hosts: HOSTS, denegar: [], ahoraMs: AHORA }), x).not.toThrow();
    }
    // Con el azar fijo, cambiar todo lo demás de la entrada (salvo el nombre del flujo) deja el MISMO id.
    const fijo = (e: J): string => {
      const Matematica = Object.assign(Object.create(Math), { random: () => 0.5, floor: Math.floor }) as Math;
      const [s] = ejecutar(ARMAR, [{ flujo: 'Demo A' }], { 'Error del flujo': e }, { Date: relojEn(AHORA), Math: Matematica });
      return JSON.parse(String(s!['cuerpo'])).id_unico;
    };
    const otra = conMensaje(CODIGO); Object.assign(otra['execution'] as J, { id: '55', url: 'u' }); otra['texto'] = 'texto privado';
    expect(fijo(otra)).toBe(fijo(conMensaje(CODIGO)));
    // El mismo cuerpo dos veces (reintento de n8n): una sola alerta.
    const s = armar(conMensaje(CODIGO)); const almacen = almacenEnMemoria(); const enviados: Envio[] = [];
    const cab: Record<string, string> = { 'x-novuchat-alerta-timestamp': s.marca, 'x-novuchat-alerta-signature': firmar(s) };
    const mandar = () => atenderAlerta({ metodo: 'POST', cabecera: (n) => cab[n.toLowerCase()], crudo: Buffer.from(s.cuerpo, 'utf8') },
      { secreto: CLAVE, ahoraMs: AHORA, cargar: async () => ({ almacen, enviar: async (e) => { enviados.push(e); }, hosts: HOSTS, denegar: [] }) });
    expect([(await mandar()).cuerpo, (await mandar()).cuerpo]).toEqual(['enviado', 'duplicado']);
    expect(enviados).toHaveLength(1);
  });
});

describe('PII: nada de la entrada sale en la alerta', () => {
  const TEL = ['5917', '0000001'].join('');
  const TEXTO = 'quiero mi cita del martes';
  const SECRETO = ['clave', 'secreta', 'del', 'rele', 'abc123'].join('-');
  const CUERPO_RELE = JSON.stringify({ messaging_product: 'whatsapp', to: TEL, text: { body: 'hola' } });
  const MARCAS = [TEL, TEXTO, SECRETO, 'abc123', 'whatsapp', 'messaging_product', 'hola', 'NodeApiError', '987654'];
  const sucia = (ultimo: string): J => ({
    execution: {
      id: '987654', url: `https://n8n.invalido/execution/987654?t=${TEL}`, mode: 'webhook', retryOf: '123456', lastNodeExecuted: ultimo,
      error: {
        message: `${TEXTO} ${SECRETO} ${CUERPO_RELE}`, stack: `${CUERPO_RELE} ${SECRETO}`, name: 'NodeApiError', description: TEL,
        node: { parameters: { jsonBody: CUERPO_RELE, headers: SECRETO } },
      },
    },
    workflow: { id: 'wf42', name: 'Demo A · Agendamiento', extra: { telefono: TEL, texto: TEXTO, clave: SECRETO, cuerpo: CUERPO_RELE } },
    telefono: TEL, texto: TEXTO, clave: SECRETO, cuerpo: CUERPO_RELE,
  });
  const ID_PROHIBIDO = /\d{7,}|[0-9a-f]{16,}|^resumen-|^id-invalido-|:bloqueado$/;

  for (const [titulo, ultimo] of [['urgente', DETENER], ['aviso', `Enviar a ${TEL} ${SECRETO}`]] as const) {
    it(`entrada sucia (${titulo}): el cuerpo no trae ninguna marca, el contrato lo acepta y el id es limpio`, () => {
      const s = armar(sucia(ultimo));
      for (const m of MARCAS) expect(s.cuerpo, m).not.toContain(m);
      expect(s.cuerpo).not.toContain(TEL.slice(0, 7));
      expect(s.cuerpo).not.toContain('https://n8n');
      const c = JSON.parse(s.cuerpo);
      expect(Object.keys(c).sort()).toEqual(
        ['asunto', 'enlace', 'flujo', 'id_unico', 'nivel', 'ocurrido_en', 'proyecto', 'que_paso', 'que_se_espera_de_andres', 'tipo_error', ...(titulo === 'urgente' ? ['nodo'] : [])].sort());
      let ev;
      try { ev = validarEntrada(c, { hosts: HOSTS, denegar: [], ahoraMs: AHORA }); } catch (e) {
        if (e instanceof ErrorContrato) throw new Error(`ErrorContrato: ${e.cuerpo}`);
        throw e;
      }
      expect(ev.saneado).toBe(false);
      expect(c.id_unico).not.toMatch(ID_PROHIBIDO);
      expect(c.id_unico).toMatch(new RegExp(`^${c.tipo_error}-${c.ocurrido_en.slice(0, -1)}-[a-z]{6}$`));
    });
  }

  it('un nombre de flujo con datos pegados sale saneado y el contrato lo acepta', () => {
    const nombres = [
      `X ${TEL} {"to":"${TEL}"} ${'ab '.repeat(70)}`, 'Flujo 71-23-45-67', `Flujo ${['71', '23', '45', '67'].join('.')}`,
      'Cita (copia) · Año — v2', SECRETO.toUpperCase(),
    ];
    for (const n of nombres) {
      const s = armar(entradaDe({}, n));
      expect(s.cuerpo, n).not.toContain(TEL);
      const c = JSON.parse(s.cuerpo);
      expect([...c.flujo].length).toBeLessThanOrEqual(80);
      expect(() => validarEntrada(c, { hosts: HOSTS, denegar: [], ahoraMs: AHORA }), n).not.toThrow();
    }
  });

  it('dos flujos distintos en el mismo segundo dan ids distintos; el mismo flujo, el mismo id; todos pasan el contrato', () => {
    const ids = ['Demo A', 'Demo B', 'Bellido · Agenda', 'Año nuevo — Agenda', 'Q Taco', 'Ruben'].map((n) => {
      const c = JSON.parse(armar(entradaDe({}, n)).cuerpo);
      expect(() => validarEntrada(c, { hosts: HOSTS, denegar: [], ahoraMs: AHORA }), n).not.toThrow();
      expect(c.id_unico, n).not.toMatch(ID_PROHIBIDO);
      return c.id_unico as string;
    });
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.parse(armar(entradaDe({}, 'Demo A')).cuerpo).id_unico).toBe(ids[0]);
  });

  it('el id es determinista (misma hora, mismo id) y cambia con el segundo', () => {
    expect(JSON.parse(armar(entradaDe()).cuerpo).id_unico).toBe(JSON.parse(armar(entradaDe()).cuerpo).id_unico);
    expect(JSON.parse(armar(entradaDe(), AHORA + 1000).cuerpo).id_unico).not.toBe(JSON.parse(armar(entradaDe()).cuerpo).id_unico);
  });
});

describe('el JSON versionado no lleva secretos', () => {
  const texto = JSON.stringify(f);
  it('ni claves, ni cabeceras con Bearer, ni hosts de la nube, ni palabras largas', () => {
    expect(texto).not.toMatch(/hmacSecret|Bearer|run\.app|cloudfunctions|\.internal|localhost/i);
    expect(texto).not.toMatch(/[A-Za-z0-9]{32,}/);
  });
  it('las credenciales son solo por nombre (id vacío) y el único REEMPLAZAR_ es la URL', () => {
    for (const n of f.nodes) {
      for (const c of Object.values(n.credentials ?? {})) {
        expect(Object.keys(c).sort()).toEqual(['id', 'name']);
        expect(c.id).toBe('');
      }
    }
    expect(texto.match(/REEMPLAZAR_[A-Z_]+/g)).toEqual(['REEMPLAZAR_URL_ALERTA_OPERATIVA']);
    expect(nodo(f, 'Enviar alerta operativa').parameters['url']).toBe('={{ $json.url }}');
    expect(codigoDe(f, 'Armar alerta')).toContain("const url = 'REEMPLAZAR_URL_ALERTA_OPERATIVA';");
  });
});
