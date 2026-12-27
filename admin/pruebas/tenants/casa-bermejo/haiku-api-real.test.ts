/**
 * CASA BERMEJO CON CLAUDE HAIKU 5.5 · PRUEBA CONTRA LA API REAL DE ANTHROPIC (18/12/2026, orden de Andres).
 *
 * Qué mide, con datos FICTICIOS (ningún negocio, catálogo ni teléfono reales):
 *  1. El cuerpo es el que construye el flujo: `vxCuerpoModelo` (del código versionado, con los datos reales del prompt de `config-base.json`) pasa por el nodo
 *     «Preparar pedido (Conversar con el modelo)» del JSON armado (que es el que corre en n8n) y se envía tal cual a `POST /v1/messages`.
 *  2. La respuesta pasa por el nodo «Conversar con el modelo» del JSON armado y su texto parsea con el esquema de venta (`VX_ESQUEMA_RESPUESTA`).
 *  3. La caché: la 1.ª llamada escribe (`cache_creation_input_tokens` > 0) y la 2.ª LEE (`cache_read_input_tokens` > 0). Esto prueba además que el bloque estable supera el mínimo cacheable del modelo.
 *
 * NO corre en CI ni en el arnés normal: solo con `HAIKU_API_REAL=1`. Cuesta centavos (5 llamadas). La clave NUNCA se imprime ni se guarda: se lee de `ANTHROPIC_API_KEY` del entorno o,
 * si no está, de los archivos que nombre `HAIKU_ENV` (separados por coma; solo se busca esa variable) y solo viaja en `x-api-key` a `api.anthropic.com`. Lo único que se imprime son conteos de tokens.
 *
 *   HAIKU_API_REAL=1 HAIKU_ENV=<archivo .env> npx vitest run --project emulador pruebas/tenants/casa-bermejo/haiku-api-real.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RUTAS_RELATIVAS_E3 } from './librerias-comunes-e3';
import { cargarFuenteConDatos } from './datos-del-comercio';
import { ejecutar } from '../../lib/flujo';
import { RAIZ_REPO } from '../../core/fuente-vm';
import { sinElControl } from './mundo';

const FLUJOS = join(__dirname, '../../../../Flujos/experimental');
const RUTAS = [
  '../src/core/texto/frase.js', '../src/modulos/venta-digital/datos-del-comercio.js', '../src/modulos/venta-digital/cobro.js', '../src/modulos/venta-digital/voz-del-guion.js', '../src/modulos/venta-digital/detalle-del-modelo.js', '../src/modulos/venta-digital/diferencias.js', '../src/modulos/pedidos/comprobante-diferencias.js', '../src/modulos/venta-digital/avisos.js', '../src/modulos/venta-digital/conversacion.js', '../src/modulos/venta-digital/carrito.js', '../src/modulos/venta-digital/catalogo-externo.js',
  '../src/core/sin-agente/mensajes.js', '../src/core/texto/filtro-redaccion.js', '../src/core/texto/negativa-sin-respaldo.js', '../src/core/texto/filtro-redaccion-opciones.js', '../src/modulos/venta-digital/texto-del-modelo.js', '../src/core/texto/identidad.js', '../src/modulos/pedidos/confirmar-pedido.js', '../src/modulos/productos/palabra-tolerante.js', '../src/modulos/catalogo-web/boton-del-catalogo.js', '../src/core/texto/utilidades-de-texto.js', '../src/core/texto/celular.js', '../src/modulos/venta-digital/montos-del-texto.js', '../src/modulos/pedidos/paso-de-pedido.js', '../src/modulos/pedidos/pedido-con-qr-abierto.js', '../src/modulos/pedidos/destino-unico.js', '../src/modulos/catalogo-web/moneda-del-carrito.js', '../src/modulos/pedidos/envio.js', '../src/core/conversacion/respuesta-coherente.js', '../src/modulos/pedidos/consultas-del-cliente.js',
  ...RUTAS_RELATIVAS_E3,
  '../clientes/casa-bermejo/src/lib/externo-base.js', '../clientes/casa-bermejo/src/lib/externo-motor.js', '../clientes/casa-bermejo/src/lib/externo-pedido.js', '../clientes/casa-bermejo/src/lib/externo-resolver.js', '../clientes/casa-bermejo/src/lib/externo-modelo.js', '../src/modulos/venta-digital/nodos/_comun.js',
].map((r) => join(FLUJOS, r));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const V = cargarFuenteConDatos<J>(RUTAS, ['vxCuerpoModelo', 'vxFichaBase', 'vxCatalogo', 'VX_ESQUEMA_RESPUESTA']);
const f = (n: string) => V[n] as (...a: unknown[]) => J;

const ACTIVA = process.env['HAIKU_API_REAL'] === '1';
const URL_API = 'https://api.anthropic.com/v1/messages';

// Datos ficticios (el mismo estilo de las pruebas de equivalencia).
const AHORA = Date.parse('2026-12-18T15:00:00Z');
const item = (o: J = {}) => ({ id: 'p1', nombre: 'Pieza uno', precio: 120, precioCentavos: 12000, moneda: 'BOB', stock: 10, disponible: true, foto: 'https://fotos.ejemplo.test/p1.jpg', activo: true, area: 'aires', descripcion: 'Una pieza de ejemplo con descripción', ...o });
const ITEMS = [item(), item({ id: 'p2', nombre: 'Pieza dos', precio: 50, precioCentavos: 5000, area: 'general', descripcion: '' }), item({ id: 'p3', nombre: 'Pieza tres', precio: 80, precioCentavos: 8000 })];
const respuesta = { statusCode: 200, body: { version: 1, mercado: 'BO', moneda: 'BOB', generadoEn: new Date(AHORA).toISOString(), cotizacion: { id: 'c', par: 'USD/BOB', valor: 12, fecha: '2026-12-18', fuente: 'x', estado: 'vigente' }, items: ITEMS } };
const TELEFONO = ['591', '7000', '0001'].join('');   // ficticio, armado al correr (el saneo rechaza 10 cifras seguidas en un archivo)
const BASE = { hostsFoto: 'fotos.ejemplo.test', tratamiento: 'tu', grupoEnlace: 'https://chat.whatsapp.com/EjemploFicticioAbCdEfGhIj' };
const contexto = (texto: string, ficha: J = {}) => {
  const cat = f('vxCatalogo')(respuesta, AHORA, BASE, 'BO') as J;
  return { cfg: {}, base: BASE, t: {}, puerta: {}, from: TELEFONO, ahora: AHORA, panel: { ok: true, cuerpo: {} }, catalogo: cat, mercado: 'BO', respCatalogo: respuesta, vendibles: cat['vendibles'], cobro: {}, modos: [], plan: { tipo: 'modelo', textoCliente: texto }, cancelo: undefined, ficha: { ...f('vxFichaBase')(), ...ficha } };
};

// Un validador mínimo del esquema de venta (el de Gemini: tipos en mayúscula): objeto, requeridos, tipos y elementos.
function validar(esquema: J, valor: unknown, ruta: string, fallas: string[]): void {
  const t = String(esquema['type'] || '').toUpperCase();
  const ok = (cond: boolean) => { if (!cond) fallas.push(`${ruta}: se esperaba ${t}`); return cond; };
  if (t === 'OBJECT') {
    if (!ok(!!valor && typeof valor === 'object' && !Array.isArray(valor))) return;
    for (const k of (esquema['required'] || []) as string[]) if (!(k in (valor as J))) fallas.push(`${ruta}.${k}: falta`);
    for (const [k, s] of Object.entries((esquema['properties'] || {}) as J)) if (k in (valor as J)) validar(s as J, (valor as J)[k], `${ruta}.${k}`, fallas);
  } else if (t === 'ARRAY') {
    if (ok(Array.isArray(valor))) (valor as unknown[]).forEach((x, i) => validar((esquema['items'] || {}) as J, x, `${ruta}[${i}]`, fallas));
  } else if (t === 'STRING') ok(typeof valor === 'string');
  else if (t === 'BOOLEAN') ok(typeof valor === 'boolean');
  else if (t === 'INTEGER' || t === 'NUMBER') ok(typeof valor === 'number');
}

/** La clave: del entorno o, solo por nombre de variable, de los archivos de HAIKU_ENV. Nunca se imprime. */
function claveDeAnthropic(): string {
  const directa = process.env['ANTHROPIC_API_KEY'];
  if (directa) return directa.trim();
  for (const archivo of String(process.env['HAIKU_ENV'] || '').split(',').filter((x) => x !== '')) {
    let texto = '';
    try { texto = readFileSync(archivo.startsWith('/') ? archivo : join(RAIZ_REPO, archivo), 'utf8'); } catch { continue; }
    const m = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)$/m.exec(texto);
    if (m && m[1]) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

const MENSAJES = [
  'Hola, ¿qué precio tiene la Pieza uno?',
  'Quiero 2 de la Pieza uno',
  '¿Hacen envíos a Salta, Argentina? No tengo pasero',
  '¿Dónde queda la tienda y a qué hora atienden?',
  'Hola, ¿qué precio tiene la Pieza uno?',
];

describe('Casa Bermejo con Haiku 5.5: el cuerpo de la llamada (sin red, corre siempre)', () => {
  // Sin el control de respaldo: aquí se mide la llamada de conversación y la lectura de su respuesta (el control tiene sus propias pruebas).
  const flujo = sinElControl(JSON.parse(readFileSync(join(RAIZ_REPO, 'Flujos/clientes/casa-bermejo/casa-bermejo.json'), 'utf8'))) as unknown as { nodes: { name: string; parameters: J }[] };
  const codigo = (n: string) => String(flujo.nodes.find((x) => x.name === n)!.parameters['jsCode']);
  const pedidoDe = (texto: string, ficha: J = {}): J => (ejecutar(codigo('Preparar pedido (Conversar con el modelo)'), [{ cuerpoModelo: f('vxCuerpoModelo')(contexto(texto, ficha)) }])[0] as J)['pedidoModelo'] as J;

  it('(a) el prompt estable va ENTERO en UN bloque de sistema con cache_control y sin «AHORA:»; lo variable (fecha, pedido, catálogo vivo) va en el último mensaje, fuera de la caché', () => {
    const p = pedidoDe('quiero la Pieza uno');
    expect(p['model']).toBe('claude-haiku-5-5');
    expect(p['system']).toHaveLength(1);
    expect(p['system'][0]['cache_control']).toEqual({ type: 'ephemeral' });
    const sistema = String(p['system'][0]['text']);
    expect(sistema).not.toMatch(/AHORA:/);
    expect(sistema).toContain('Reglas de Oro de Conversación');
    expect(sistema).toContain('SALIDA. Responde SOLO un objeto JSON');
    for (const variable of ['PEDIDO ACTUAL', 'CATÁLOGO', 'Pieza uno', '18 de diciembre', TELEFONO]) expect(sistema).not.toContain(variable);
    const ultimo = (p['messages'] as J[])[(p['messages'] as J[]).length - 1]!;
    expect(ultimo['role']).toBe('user');
    const contextoTurno = (ultimo['content'] as J[]).map((b) => String(b['text'])).join('\n');
    expect(contextoTurno).toContain('Pieza uno');
    expect(contextoTurno).toContain('PEDIDO ACTUAL');
    expect(p['temperature']).toBeUndefined();
    expect(p['tool_choice']).toEqual({ type: 'tool', name: 'responder' });
  });
  it('el bloque estable es IDÉNTICO entre turnos del mismo mercado (condición para que la caché acierte)', () => {
    const a = pedidoDe('hola');
    const b = pedidoDe('quiero 2 de la Pieza uno', { carrito: [{ id: 'p1', cantidad: 2, detalle: '' }] });
    expect(b['system'][0]['text']).toBe(a['system'][0]['text']);
    expect(JSON.stringify(b['tools'])).toBe(JSON.stringify(a['tools']));
  });
  it('la respuesta de Anthropic (herramienta `responder`) vuelve con la forma que leen los nodos de después y parsea con el esquema de venta; NEGADO: sin `quiereHablar` no parsea', () => {
    const entrada = { texto: 'Con gusto. ¿Qué pieza te interesa?', lineas: [{ id: 'p1', cantidad: 2, detalle: '' }], entrega: { modo: '', nombre: '', documento: '' }, quiereHablar: false };
    const r = ejecutar(codigo('Conversar con el modelo'), [{ content: [{ type: 'tool_use', name: 'responder', input: entrada }], stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 5 } }])[0] as J;
    const objeto = JSON.parse(String(r['candidates'][0]['content']['parts'][0]['text'])) as unknown;
    const fallas: string[] = [];
    validar(f('VX_ESQUEMA_RESPUESTA') as unknown as J, objeto, 'respuesta', fallas);
    expect(fallas).toEqual([]);
    const malo: string[] = [];
    validar(f('VX_ESQUEMA_RESPUESTA') as unknown as J, { texto: 'x', lineas: [], entrega: { modo: '', nombre: '', documento: '' } }, 'respuesta', malo);
    expect(malo.join(' ')).toContain('quiereHablar');
  });
  it('tamaño del bloque estable (informativo para el mínimo cacheable; se imprime solo el conteo)', () => {
    const t = String(pedidoDe('hola')['system'][0]['text']);
    console.log(`HAIKU-BLOQUE-ESTABLE caracteres=${t.length} tokens_aprox(÷3,5)=${Math.round(t.length / 3.5)}`);
    expect(t.length).toBeGreaterThan(10000);
  });
});

describe.skipIf(!ACTIVA)('Casa Bermejo con Haiku 5.5: la API REAL con el cuerpo que arma el flujo', () => {
  // Sin el control de respaldo: aquí se mide la llamada de conversación y la lectura de su respuesta (el control tiene sus propias pruebas).
  const flujo = sinElControl(JSON.parse(readFileSync(join(RAIZ_REPO, 'Flujos/clientes/casa-bermejo/casa-bermejo.json'), 'utf8'))) as unknown as { nodes: { name: string; parameters: J }[] };
  const codigo = (n: string) => String(flujo.nodes.find((x) => x.name === n)!.parameters['jsCode']);

  it('5 mensajes típicos: el cuerpo parsea con el esquema, el bloque estable se cachea y la caché se lee', async () => {
    const clave = claveDeAnthropic();
    if (!clave) throw new Error('No hay ANTHROPIC_API_KEY (ni en el entorno ni en HAIKU_ENV). No se muestra ningún valor.');
    const filas: string[] = [];
    let lecturas = 0;
    for (const [i, texto] of MENSAJES.entries()) {
      const cuerpoModelo = f('vxCuerpoModelo')(contexto(texto));
      const pedido = (ejecutar(codigo('Preparar pedido (Conversar con el modelo)'), [{ cuerpoModelo }])[0] as J)['pedidoModelo'] as J;
      // El sistema es UN bloque estable con la marca de caché y nada del turno; el contexto del turno va en el mensaje.
      expect(pedido['model']).toBe('claude-haiku-5-5');
      expect(pedido['system']).toHaveLength(1);
      expect(pedido['system'][0]['cache_control']).toEqual({ type: 'ephemeral' });
      expect(pedido['system'][0]['text']).not.toMatch(/AHORA:/);
      expect(pedido['temperature']).toBeUndefined();
      const r = await fetch(URL_API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(pedido), signal: AbortSignal.timeout(60000) });
      const texto2 = await r.text();
      let j: J = {};
      try { j = JSON.parse(texto2) as J; } catch { /* se informa abajo */ }
      if (!r.ok) throw new Error(`HTTP ${r.status} en la llamada ${i + 1}: ${String((j['error'] || {})['type'] || 'sin tipo')}`);
      const salida = (ejecutar(codigo('Conversar con el modelo'), [j])[0] as J);
      expect(salida['error'], `llamada ${i + 1}`).toBeUndefined();
      const crudo = String(salida['candidates'][0]['content']['parts'][0]['text']);
      const objeto = JSON.parse(crudo) as unknown;
      const fallas: string[] = [];
      validar(f('VX_ESQUEMA_RESPUESTA') as unknown as J, objeto, 'respuesta', fallas);
      expect(fallas, `llamada ${i + 1}`).toEqual([]);
      expect(String((objeto as J)['texto']).trim()).not.toBe('');
      const u = (j['usage'] || {}) as J;
      if (i > 0 && Number(u['cache_read_input_tokens']) > 0) lecturas += 1;
      filas.push(`llamada ${i + 1}: stop=${String(j['stop_reason'])} entrada=${u['input_tokens']} escritura_cache=${u['cache_creation_input_tokens']} lectura_cache=${u['cache_read_input_tokens']} salida=${u['output_tokens']}`);
    }
    console.log(`HAIKU-REAL (solo conteos, sin claves)\n${filas.join('\n')}`);
    expect(lecturas, 'la caché se lee en las llamadas siguientes a la primera').toBeGreaterThan(0);
  }, 300000);
});
