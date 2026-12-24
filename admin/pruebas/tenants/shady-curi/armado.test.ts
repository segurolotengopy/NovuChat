/**
 * EL ARMADO de `shady-curi` (`Flujos/clientes/shady-curi/construir.mjs`): lo que los JSON versionados tienen y lo que NO pueden tener. Se prueba NEGANDO, contra copias dañadas.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sin tipos
import * as C from '../../../../Flujos/clientes/shady-curi/construir.mjs';
import { hallazgosDelIndicador } from '../../../../Flujos/src/core/indicador/indicador-escritura.mjs';
import { hallazgosDelEnvioRele } from '../../../../Flujos/src/core/sin-agente/envio.mjs';
import { hallazgosDelGuardado } from '../../../../Flujos/src/core/sin-agente/guardado.mjs';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';
import type { Flujo, J } from '../../lib/flujo';
import { doblesDelGuardado } from '../../lib/doble-guardado';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, BETO, CARPETA, FICHAS_DE_PRUEBA, PID, PRODUCCION, PRUEBA, SHADY, crear, entrega, salida, valorMeta } from './mundo';

const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const nodo = (f: Flujo, n: string): J => (f.nodes as unknown as J[]).find((x) => x['name'] === n) as J;
const nodos = (f: Flujo): J[] => f.nodes as unknown as J[];
const corrida = (...args: string[]) => spawnSync(process.execPath, [join(CARPETA, 'construir.mjs'), ...args], { encoding: 'utf8', env: entornoDelEmulador(undefined) });
const datos = C.armador.cargarDatos() as J;
const guardias = (f: Flujo, prueba = false): string => (C.guardias(f, datos, { prueba }) as string[]).join('; ');

describe('armado', () => {
  it('los JSON versionados están al día con su fuente (--verificar sale 0)', () => {
    const r = corrida('--verificar');
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('al día');
    expect(r.stdout).not.toContain('DIFIERE');
  });
  it('las guardias pasan y el tope de nodos es 70 (producción 70, prueba 65)', () => {
    expect(guardias(PRODUCCION)).toBe('');
    expect(guardias(PRUEBA, true)).toBe('');
    expect([PRODUCCION.nodes.length, PRUEBA.nodes.length, C.TOPE_DE_NODOS]).toEqual([70, 65, 70]);
  });
  it('todavía NO es publicable: solo por marcadores, la plantilla sin aprobar y las fichas sin hospedaje', () => {
    const r = corrida('--publicable');
    expect(r.status).toBe(1);
    const lineas = r.stderr.trim().split('\n');
    for (const l of lineas) expect(l).toMatch(/^(marcador sin sustituir: REEMPLAZAR_|la plantilla del aviso no está APPROVED|fichasPdf no tiene un documento válido para \d+)/);
    expect(lineas.filter((l) => l.startsWith('fichasPdf'))).toHaveLength(9);
  });
  it('la carpeta del cliente no lleva código propio', () => {
    expect(existsSync(join(CARPETA, 'src'))).toBe(false);
    expect(readdirSync(CARPETA).filter((a) => /\.(js|mjs|ts)$/.test(a))).toEqual(['construir.mjs']);
  });
  it('sin WhatsApp Trigger, sin calendario y sin llamadas a las suscripciones de Meta', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      expect(nodos(f).map((n) => String(n['type'])).join(' ')).not.toMatch(/whatsAppTrigger|googleCalendar/i);
      expect(JSON.stringify(f)).not.toMatch(/subscribed_apps|\/subscriptions/);
    }
  });
  it('NEGADO: un nodo de más, un Trigger o un calendario violan las guardias', () => {
    const extra = (type: string): string => {
      const f = clonar(PRODUCCION);
      nodos(f).push({ id: 'extra', name: 'Extra', type, typeVersion: 1, position: [0, 0], parameters: {} });
      return guardias(f);
    };
    expect(extra('n8n-nodes-base.noOp')).toMatch(/pasa el tope de 70/);
    expect(extra('n8n-nodes-base.whatsAppTrigger')).toMatch(/Trigger/);
    expect(extra('n8n-nodes-base.googleCalendar')).toMatch(/calendario/);
  });
  it('id de nodo cortos y únicos; ejecuciones sin guardar y executionOrder v1', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      const ids = nodos(f).map((n) => String(n['id']));
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i);
      const s = (f as unknown as J)['settings'] as J;
      expect(s['executionOrder']).toBe('v1');
      expect(s['saveDataSuccessExecution']).toBe('none');
      expect(s['saveDataErrorExecution']).toBe('none');
      // El flujo de errores común se enlaza por nombre al publicar.
      expect(s['errorWorkflow']).toBe('REEMPLAZAR_ID_ERROR_WORKFLOW');
    }
  });
});

describe('envío por el relé (ni una llamada directa a Meta)', () => {
  const sinCodigo = (n: J): string => { const { jsCode: _js, ...p } = (n['parameters'] ?? {}) as J; return JSON.stringify(p); };
  const claves = (n: J): string[] => ((((n['parameters'] as J)['headerParameters'] ?? {}) as J)['parameters'] as J[] | undefined ?? []).map((x) => String(x['name']));
  const alRele = (f: Flujo): J[] => nodos(f).filter((n) => String((n['parameters'] as J)['url'] ?? '').includes('/v1/envio/'));
  it('ningún nodo llama a Graph o a su CDN ni lleva la credencial de Graph; todo POST al relé trae Idempotency-Key', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      for (const n of nodos(f)) {
        for (const anfitrion of ['graph.facebook.com', 'lookaside.fbsbx.com']) expect(sinCodigo(n).includes(anfitrion), String(n['name'])).toBe(false);
        expect(JSON.stringify(n['credentials'] ?? {}), String(n['name'])).not.toMatch(/graph|whatsAppApi/i);
      }
      expect(alRele(f).map((n) => String(n['name'])).sort()).toEqual(['Avisar falla del guardado', 'Descargar medio', 'Descargar medio (guardado)', 'Enviar a WhatsApp', 'Enviar aviso', 'Enviar respaldo', 'Indicador de escritura', 'Obtener URL del medio (general)', 'Pedir el medio a Meta (guardado)']);
      for (const n of alRele(f)) {
        expect((n['credentials'] as J)['httpHeaderAuth'], String(n['name'])).toEqual({ id: '', name: 'AAB1 envío · cliente13' });
        if ((n['parameters'] as J)['method'] === 'POST') expect(claves(n), String(n['name'])).toContain('Idempotency-Key');
      }
      expect(hallazgosDelEnvioRele(f)).toEqual([]);
      expect(hallazgosDelGuardado(f)).toEqual([]);
      expect(hallazgosDelIndicador(f, { exigir: true })).toEqual([]);
    }
  });
  it('NEGADO: un nodo a Graph, la credencial de Graph o un POST sin Idempotency-Key violan la guardia', () => {
    const danar = (cambio: (f: Flujo) => void): string => { const f = clonar(PRODUCCION); cambio(f); return guardias(f); };
    expect(danar((f) => { (nodo(f, 'Enviar aviso')['parameters'] as J)['url'] = '=https://graph.facebook.com/v26.0/1/messages'; })).toMatch(/«Enviar aviso»: llama a Meta directo/);
    expect(danar((f) => { nodo(f, 'Descargar medio')['credentials'] = { httpHeaderAuth: { id: '', name: 'Graph WhatsApp' } }; })).toMatch(/«Descargar medio»: lleva la credencial de Graph/);
    for (const n of ['Enviar a WhatsApp', 'Enviar aviso', 'Indicador de escritura']) {
      expect(danar((f) => { delete (nodo(f, n)['parameters'] as J)['headerParameters']; }), n).toContain(`«${n}»: POST al relé sin Idempotency-Key`);
    }
  });
  /** Un turno capturando lo que sale hacia el relé y hacia la consola. */
  const capturar = (op: { envio?: 'error'; modelo?: J }, texto: string): LlamadaDoble[] => {
    const vistas: LlamadaDoble[] = [];
    const anota = (nodoEnvio: string, r: (ll: LlamadaDoble) => J) => ({ [nodoEnvio]: (ll: LlamadaDoble): J => { vistas.push(ll); return r(ll); } });
    const acepta = (): J => ({ messaging_product: 'whatsapp', messages: [{ id: `wamid.R${vistas.length}` }] });
    crear({
      modelo: op.modelo ?? salida('Con gusto.'),
      dobles: {
        ...anota('Enviar a WhatsApp', () => (op.envio === 'error' ? { error: { codigo: 'WM-3040', metaCodigo: '131053', reintentable: false } } : acepta())),
        ...anota('Enviar respaldo', acepta),
        ...anota('Indicador de escritura', () => ({ success: true })),
        ...anota('Reportar mensaje (saliente)', () => ({ ok: true })),
      },
    }).hablar(texto);
    return vistas;
  };
  it('el envío y el indicador llevan claves distintas y con la forma que el relé acepta', () => {
    const vistas = capturar({}, 'hola').filter((l) => /\/v1\/envio\/mensajes\//.test(l.url));
    const usadas = vistas.map((l) => String(l.encabezados['Idempotency-Key']));
    expect(usadas.some((c) => /^shady-curi-.+-enviar-1$/.test(c))).toBe(true);
    expect(usadas.some((c) => /^shady-curi-.+-indicador-1$/.test(c))).toBe(true);
    expect(new Set(usadas).size).toBe(usadas.length);
    for (const c of usadas) expect(c).toMatch(/^[A-Za-z0-9_.:-]{16,128}$/);
    const indicador = vistas.find((l) => l.nodo === 'Indicador de escritura')!;
    expect(Object.keys(indicador.cuerpo as J).sort()).toEqual(['message_id', 'messaging_product', 'status', 'typing_indicator']);
  });
  it('lo que el relé acepta se reporta como saliente; si rechaza el PDF, se reporta el respaldo como texto', () => {
    const reportes = (v: LlamadaDoble[]): J[] => v.filter((l) => l.nodo === 'Reportar mensaje (saliente)').map((l) => l.cuerpo as J);
    const bien = reportes(capturar({ modelo: salida('Va.', { propiedades: ['131603'] }) }, 'la torre zafiro'));
    expect(bien).toHaveLength(1);
    expect(bien[0]!['tipo']).toBe('document');
    expect(String(bien[0]!['idMeta'])).toMatch(/^wamid\./);
    const mal = reportes(capturar({ envio: 'error', modelo: salida('Va.', { propiedades: ['131603'] }) }, 'la torre zafiro'));
    expect(mal).toHaveLength(1);
    expect(mal[0]!['tipo']).toBe('text');
  });
  it('los GET de medios llevan ?telefono=<phone_number_id>: el doble del relé responde 400 si falta', () => {
    const foto = { type: 'image', image: { id: '123456789', mime_type: 'image/jpeg' } };
    const urls: string[] = [];
    const anota = (r: J) => (ll: LlamadaDoble): J => { urls.push(ll.url); return r; };
    crear({ dobles: {
      'Obtener URL del medio (general)': anota({ id: 'M1', mime_type: 'image/jpeg', file_size: 2048 }), 'Descargar medio': anota({ descargado: true }),
      'Pedir el medio a Meta (guardado)': anota({ id: 'M1', mime_type: 'image/jpeg', file_size: 2048 }), 'Descargar medio (guardado)': anota({ descargado: true }),
    } }).mensaje(foto);
    expect(urls).toHaveLength(4);
    for (const u of urls) expect(u).toMatch(new RegExp(`/v1/envio/medios/123456789(/contenido)?[?]telefono=${PID}$`));
    // Con los dobles por defecto del mundo (que niegan sin teléfono) la foto se lee: llega hasta el modelo.
    expect(crear().mensaje(foto).orden).toEqual(expect.arrayContaining(['Describir imagen', 'Guardar medio']));
    const sin = clonar(PRODUCCION);
    for (const n of ['Obtener URL del medio (general)', 'Descargar medio']) { const p = nodo(sin, n)['parameters'] as J; p['url'] = String(p['url']).split('?telefono=')[0]; }
    expect(crear({ flujo: sin }).mensaje(foto).orden).not.toContain('Describir imagen');
  });
  it('NEGADO: un GET de medios sin telefono, otro anfitrión o seguir redirecciones violan la guardia', () => {
    const danar = (cambio: (f: Flujo) => void): string => { const f = clonar(PRODUCCION); cambio(f); return guardias(f); };
    const url = (f: Flujo, n: string): string => String((nodo(f, n)['parameters'] as J)['url']);
    const poner = (f: Flujo, n: string, u: string): void => { (nodo(f, n)['parameters'] as J)['url'] = u; };
    for (const n of ['Obtener URL del medio (general)', 'Descargar medio', 'Pedir el medio a Meta (guardado)', 'Descargar medio (guardado)']) {
      expect(danar((f) => poner(f, n, url(f, n).replace('?telefono=', '?otro='))), n).toMatch(n.includes('(guardado)') ? /telefono/ : /GET de medios al relé sin [?]telefono/);
    }
    const delRele = alRele(PRODUCCION).map((n) => String(n['name']));
    expect(delRele).toHaveLength(9);
    for (const n of delRele) {
      expect(danar((f) => poner(f, n, url(f, n).replace('REEMPLAZAR_URL_INTERNA_DEL_RELE', 'https://otro.example'))), n).toContain(`«${n}»: lleva la credencial del relé y su URL no empieza por el marcador`);
    }
    for (const n of ['Obtener URL del medio (general)', 'Descargar medio']) {
      expect(danar((f) => { delete ((nodo(f, n)['parameters'] as J)['options'] as J)['redirect']; }), n).toContain(`«${n}»: no puede seguir redirecciones`);
    }
  });
  it('en una misma ejecución, enviar, respaldo, aviso, avisoguardado e indicador usan claves distintas', () => {
    const vistas: LlamadaDoble[] = [];
    let rechazar = false;
    const anota = (r: () => J) => (ll: LlamadaDoble): J => { vistas.push(ll); return r(); };
    const acepta = (): J => ({ messaging_product: 'whatsapp', messages: [{ id: `wamid.K${vistas.length}` }] });
    const b = crear({ base: { plantillaAvisoRecepcionEstado: 'APPROVED' }, dobles: {
      ...doblesDelGuardado({ respuesta: { statusCode: 413, body: { error: 'demasiado_grande' } } }).dobles,
      'Enviar a WhatsApp': anota(() => (rechazar ? { error: { codigo: 'WM-3040', metaCodigo: '131053', reintentable: false } } : acepta())),
      'Enviar respaldo': anota(acepta), 'Enviar aviso': anota(acepta), 'Indicador de escritura': anota(() => ({ success: true })),
      'Avisar falla del guardado': anota(acepta),
      'Transcribir audio': () => ({ content: { parts: [{ text: 'quiero hablar con Shady sobre la torre zafiro' }] } }),
    } });
    b.hablar('hola', SHADY); // abre la ventana de quien atiende
    vistas.length = 0;
    rechazar = true;
    b.o.modelo = salida('Va.', { propiedades: ['131603'], pideAsesor: true });
    // Una nota de voz: se guarda (medio) y además conversa con el modelo.
    b.mensaje({ type: 'audio', audio: { id: '123456789', mime_type: 'audio/ogg', voice: true } });
    expect([...new Set(vistas.map((l) => l.nodo))].sort()).toEqual(['Avisar falla del guardado', 'Enviar a WhatsApp', 'Enviar aviso', 'Enviar respaldo', 'Indicador de escritura']);
    const claves = vistas.map((l) => String(l.encabezados['Idempotency-Key']));
    expect(claves.map((c) => c.split('-').at(-2)).sort()).toEqual(['aviso', 'avisoguardado', 'enviar', 'indicador', 'respaldo']);
    expect(new Set(claves).size).toBe(5);
  });
  const NO_CORRE = ['Registrar turno', 'Preparar guardado', 'Reportar mensaje (saliente)', 'Enviar respaldo'];
  it.each([
    ['incierto (504 WM-3041)', { codigo: 'WM-3041', reintentable: false }],
    ['agotado (409 WM-3035 repetido)', { codigo: 'WM-3035', reintentable: true }],
    // Comportamiento ACTUAL: un WM-3040 con un metaCodigo fuera de la lista de `core/rele/codigos.js` es incierto (sin respaldo).
    ['incierto (WM-3040 con metaCodigo fuera de la lista)', { codigo: 'WM-3040', metaCodigo: '999999', reintentable: false }],
  ])('envío %s: la ejecución termina en error; qué corre y qué no', (_n, error) => {
    const b = crear({ base: { plantillaAvisoRecepcionEstado: 'APPROVED' }, modelo: salida('Va.', { pideAsesor: true }), dobles: { 'Enviar a WhatsApp': () => ({ error }) } });
    const turnoConError = (): ReturnType<typeof b.hablar> => { b.m.avanzar(1); return b.m.turno(entrega(valorMeta({ type: 'text', text: { body: 'quiero hablar con Shady' } }, ANA)), { tolerarFallo: true }); };
    const t = turnoConError();
    expect(t.fallo?.nodo).toBe('Detener por envío incierto');
    expect(t.orden).toEqual(expect.arrayContaining(['Reportar mensaje (entrante)', 'Enviar aviso', 'Enviar a WhatsApp', 'Leer respuesta del relé']));
    for (const n of NO_CORRE) expect(t.orden, n).not.toContain(n);
    // Límite conocido: la ficha no se guardó, así que el aviso a recepción se repite en el turno siguiente.
    expect(t.avisos).toHaveLength(1);
    expect(turnoConError().avisos).toHaveLength(1);
  });
  it('con un enlace https como ficha no sale un documento sin medio: sale el texto con el botón', () => {
    const fichasPdf = JSON.stringify(Object.fromEntries(Object.keys(FICHAS_DE_PRUEBA).map((id) => [id, `https://ejemplo.test/fichas/${id}.pdf`])));
    const t = crear({ base: { fichasPdf }, modelo: salida('Le envío la ficha.', { propiedades: ['131603'] }) }).hablar('la torre zafiro');
    expect(t.mensajes).toHaveLength(1);
    expect(t.mensajes[0]!.tipo).not.toBe('document');
    expect(JSON.stringify(t.mensajes[0]!.payload)).not.toContain('ejemplo.test');
    expect(String(t.mensajes[0]!.cuerpo)).not.toContain('Le envío la ficha');
  });
});

describe('la entrada del receptor', () => {
  it('verifica siempre, con wabaIdEsperado fijo (marcador), sin «Continue on Fail» y descartando repetidos entre ejecuciones', () => {
    const v = nodo(PRODUCCION, 'Verificar firma con el receptor');
    expect(v['onError']).toBeUndefined();
    expect(v['continueOnFail']).toBeUndefined();
    expect(String((v['parameters'] as J)['jsonBody'])).toContain('wabaIdEsperado: "REEMPLAZAR_WABA_ID_SHADY_CURI"');
    expect((nodo(PRODUCCION, 'Descartar repetidos')['parameters'] as J)['operation']).toBe('removeItemsSeenInPreviousExecutions');
    expect(nodo(PRUEBA, 'Verificar firma con el receptor')).toBeUndefined();
  });
  it('NEGADO: un wabaId por expresión o «Continue on Fail» violan la guardia', () => {
    const a = clonar(PRODUCCION);
    const p = nodo(a, 'Verificar firma con el receptor')['parameters'] as J;
    p['jsonBody'] = String(p['jsonBody']).replace(/wabaIdEsperado: "[^"]*"/, 'wabaIdEsperado: $json.body.value.metadata.phone_number_id');
    expect(guardias(a)).toMatch(/entrada del receptor/);
    const b = clonar(PRODUCCION);
    nodo(b, 'Verificar firma con el receptor')['onError'] = 'continueRegularOutput';
    expect(guardias(b)).toMatch(/entrada del receptor/);
  });
});

describe('sesión, modelo y orden de ramas', () => {
  it('la ficha se guarda por el número de origen (messages[0].from), una por teléfono', () => {
    const b = crear();
    b.hablar('hola', ANA);
    b.hablar('hola', BETO);
    const sd = JSON.stringify(b.m.sd);
    expect(sd).toContain(ANA);
    expect(sd).toContain(BETO);
    expect(nodo(PRODUCCION, 'Traer configuración')).toBeDefined();
    expect(String((nodo(PRODUCCION, 'Traer configuración')['parameters'] as J)['jsonBody'])).toContain('.from');
  });
  it('el modelo es Claude Haiku, con el catálogo como dato y «usted» en la voz', () => {
    const b = crear({ modelo: salida('Con gusto.') });
    b.hablar('hola, busco un departamento');
    expect(b.pedidos).toHaveLength(1);
    const p = b.pedidos[0]!;
    expect(p['model']).toBe('claude-haiku-5-5');
    const sistema = (p['system'] as J[]).map((x) => String(x['text'])).join('');
    expect(sistema).toContain('Trate al cliente de usted');
    expect(sistema).toContain('CATÁLOGO:');
    expect(sistema).toContain('131603');
  });
  it('«Reportar mensaje (entrante)» va arriba de la rama del agente y se reporta antes de conversar y de responder; «Registrar turno», debajo del envío', () => {
    expect((nodo(PRODUCCION, 'Reportar mensaje (entrante)')['position'] as number[])[1]).toBeLessThan((nodo(PRODUCCION, 'Puerta del turno')['position'] as number[])[1]!);
    const t = crear({ modelo: salida('Con gusto.') }).hablar('hola');
    const i = (n: string): number => t.orden.indexOf(n);
    expect(i('Reportar mensaje (entrante)')).toBeGreaterThanOrEqual(0);
    expect(i('Reportar mensaje (entrante)')).toBeLessThan(i('Conversar con el modelo (Anthropic)'));
    expect(i('Reportar mensaje (entrante)')).toBeLessThan(i('Enviar a WhatsApp'));
    expect(i('Enviar a WhatsApp')).toBeLessThan(i('Registrar turno'));
  });
});

describe('sin secretos ni teléfonos', () => {
  it('los JSON y los archivos del cliente no traen números largos, correos ni rutas de usuario', () => {
    for (const a of ['shady-curi.json', 'shady-curi.prueba.json', 'flujo.plantilla.json', 'construir.mjs']) {
      const t = readFileSync(join(CARPETA, a), 'utf8');
      expect(t, a).not.toMatch(/(?<![\d.])(?:591)?[67]\d{7}(?![\d.])/);
      expect(t, a).not.toMatch(/\/home\/|[\w.]+@[\w-]+\.(com|net|org|bo)/);
      expect(t, a).not.toMatch(/sk-ant-|AIza|EAA[A-Za-z0-9]{20}/);
    }
  });
});
