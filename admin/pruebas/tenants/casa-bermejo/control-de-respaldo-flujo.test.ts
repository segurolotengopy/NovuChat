/**
 * EL CONTROL DE RESPALDO en el flujo de Casa Bermejo (Analisis/52, anexo F; Andres, 25/12/2026: «Sí, construirlo apagado»).
 * APAGADO: el flujo versionado no lleva nada del control. ENCENDIDO (solo aquí): se injerta sobre el flujo versionado y corre de punta a punta con el revisor simulado. Datos ficticios.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { guardias, OPCIONES_DEL_CONTROL } from '../../../../Flujos/clientes/casa-bermejo/construir.mjs';
import { hallazgosDelControl, injertarControlDeRespaldo, NODOS_DEL_CONTROL, sinControlDeRespaldo } from '../../../../Flujos/src/core/modelo/control-de-respaldo.mjs';
import { ANA, CARPETA, crear, hablar, modelo, mTexto, PRODUCCION, PRUEBA, textos, type Opciones } from './mundo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const OPC = { ...OPCIONES_DEL_CONTROL, modelo: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' };
const encender = (f: unknown): J => injertarControlDeRespaldo(structuredClone(f) as never, OPC) as J;
const ENCENDIDO = encender(PRODUCCION);
const CATALOGO_BASE = { textoLibreParaTodos: 'true' };
const respuesta = (texto: string, extra: J = {}): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: modelo(texto, extra) }] });
const VALE = { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { fragmento: 'ninguno', veredicto: 'respaldada' } }] };
const NO_VALE = { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { fragmento: 'lo inventado', veredicto: 'sin_respaldo' } }] };
const CAE = { error: { message: 'sobrecargado', httpCode: '529' } };
const PEDIDO_MALO = { error: { message: 'inválido', httpCode: '400' } };
const FINAL_REAL = String((ENCENDIDO['nodes'] as J[]).find((n) => n['name'] === 'Conversar con el modelo')?.['parameters'].jsCode);

/** Un turno con el control encendido. Devuelve lo que salió y qué se le mandó a Anthropic. */
function turno(o: { primera: J; revision?: J; segunda?: J; revision2?: J; dice?: string; opciones?: Opciones }) {
  const llamadas: { nodo: string; cuerpo: J | undefined }[] = [];
  const doble = (nodo: string, r: J | undefined) => (ll: J) => { llamadas.push({ nodo, cuerpo: ll['cuerpo'] }); if (r === undefined) throw new Error(`no se esperaba «${nodo}»`); return r; };
  const m = crear({
    ...o.opciones, flujo: ENCENDIDO as never, base: { ...CATALOGO_BASE, ...(o.opciones?.base ?? {}) },
    dobles: {
      'Conversar con el modelo (Anthropic)': doble('primera', o.primera),
      'Revisar respuesta (Anthropic)': doble('revision', o.revision), 'Rehacer respuesta (Anthropic)': doble('rehacer', o.segunda), 'Revisar segunda respuesta (Anthropic)': doble('revision2', o.revision2),
      'Conversar con el modelo': undefined,
    } as never,
  });
  const r = hablar(m, ANA, mTexto(o.dice ?? '¿qué me puedes contar de la tienda?'));
  return { salio: textos(r).join('\n'), r, llamadas, pasos: llamadas.map((l) => l.nodo) };
}
const BUENA = 'Somos importadores directos y los equipos son nuevos, con garantía oficial.';

describe('apagado: Casa Bermejo queda como hoy', () => {
  it('los flujos versionados no llevan ningún nodo ni código del control, y el dato no está encendido', () => {
    for (const f of [PRODUCCION, PRUEBA] as unknown as J[]) {
      expect((f['nodes'] as J[]).filter((n) => NODOS_DEL_CONTROL.includes(n['name']))).toEqual([]);
      expect(JSON.stringify(f)).not.toMatch(/rsVeredicto|RS_CONSIGNA/);
    }
    const datos = JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/casa-bermejo.json'), 'utf8')) as J;
    expect(datos['configBase'].controlDeRespaldo).toBeUndefined();
  });
  it('encender y quitar devuelve el flujo versionado, byte a byte', () => {
    for (const f of [PRODUCCION, PRUEBA]) expect(JSON.stringify(sinControlDeRespaldo(encender(f) as never))).toBe(JSON.stringify(f));
  });
});

describe('encendido: la forma', () => {
  it('suma 7 nodos, pasa las guardias del armador y NEGADO: un nodo tocado, una credencial ajena o una conexión cambiada no pasan', () => {
    expect((ENCENDIDO['nodes'] as J[]).length).toBe((PRODUCCION.nodes as unknown[]).length + 7);
    expect(hallazgosDelControl(ENCENDIDO as never, OPC)).toEqual([]);
    const h = (cambia: (f: J) => void): string => { const f = structuredClone(ENCENDIDO); cambia(f); return (guardias('produccion', f, {}) as string[]).filter((x) => /respaldo|api\.anthropic|credencial/.test(x)).join('\n'); };
    const nodo = (f: J, n: string): J => (f['nodes'] as J[]).find((x) => x['name'] === n)!;
    expect(h(() => undefined)).toBe('');
    expect(h((f) => { nodo(f, 'Decidir revisión')['parameters'].jsCode += '\n'; })).toMatch(/Decidir revisión/);
    expect(h((f) => { nodo(f, 'Revisar respuesta (Anthropic)')['credentials'] = { anthropicApi: { id: '', name: 'Otra' } }; })).toMatch(/Revisar respuesta/);
    expect(h((f) => { nodo(f, 'Revisar respuesta (Anthropic)')['parameters'].url = 'https://ejemplo.test/v1/messages'; })).not.toBe('');
    expect(h((f) => { f['connections']['¿Rehacer respuesta?'].main.reverse(); })).toMatch(/Rehacer respuesta/);
  });
  it('las líneas reservadas son las que de verdad llevan datos del cliente en el contexto del turno', () => {
    const frases = (JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as J)['frases'] as Record<string, string>;
    const conDatosDelCliente = ['b.promptEntrega', 'b.promptNotas', 'b.promptNotaCarrito'].map((k) => String(frases[k]));
    for (const t of conDatosDelCliente) expect(OPCIONES_DEL_CONTROL.reservados.some((r: string) => t.startsWith(r)), t.slice(0, 40)).toBe(true);
  });
  it('el código final corre de verdad (no lo reemplaza un doble)', () => { expect(FINAL_REAL).toContain('rsFinal('); });
});

describe('encendido: qué recibe el cliente', () => {
  it('respaldada: sale entera, con una sola consulta más', () => {
    const t = turno({ primera: respuesta(BUENA), revision: VALE });
    expect(t.salio).toContain(BUENA);
    expect(t.pasos).toEqual(['primera', 'revision']);
  });
  it('sin respaldo: se vuelve a pedir una vez y sale la segunda, no la primera', () => {
    const t = turno({ primera: respuesta('Regalamos un soporte de pared con cada equipo.'), revision: NO_VALE, segunda: respuesta(BUENA), revision2: VALE });
    expect(t.salio).toContain(BUENA);
    expect(t.salio).not.toMatch(/soporte/);
    expect(t.pasos).toEqual(['primera', 'revision', 'rehacer', 'revision2']);
  });
  it.each([['rechazada', respuesta('Y también regalamos la instalación.'), NO_VALE], ['sin revisión', respuesta('Y también regalamos la instalación.'), CAE], ['el modelo cayó al rehacer', CAE, PEDIDO_MALO]])(
    'NEGADO: si la segunda no se aprueba (%s), no sale nada inventado: pasa con recepción, con aviso y botón', (_n, segunda, revision2) => {
      const t = turno({ primera: respuesta('Regalamos un soporte de pared.'), revision: NO_VALE, segunda, revision2 });
      expect(t.salio).not.toMatch(/regalamos|soporte/i);
      expect(t.salio).toMatch(/recepci[oó]n/i);
      expect(JSON.stringify(t.r.mensajes)).toMatch(/wa\.me|cta_url/);
      expect(JSON.stringify(t.r)).toContain('Enviar aviso');
    });
  it('el servicio de revisión cayó: rige lo de hoy, sin rehacer', () => {
    const t = turno({ primera: respuesta(BUENA), revision: CAE });
    expect(t.salio).toContain(BUENA);
    expect(t.pasos).toEqual(['primera', 'revision']);
  });
  it('el modelo cayó: el turno termina como hoy', () => {
    const hoy = textos(hablar(crear({ modeloDice: 'cae', base: CATALOGO_BASE }), ANA, mTexto('¿qué me puedes contar de la tienda?'))).join('\n');
    expect(turno({ primera: CAE, revision: PEDIDO_MALO }).salio).toBe(hoy);
  });
  it.each(['Listo, recibimos tu pago.', 'No soy un robot, soy una persona del equipo.', 'Cuesta 50 dólares.'])('NEGADO: aunque el revisor apruebe todo, las prohibiciones siguen: «%s» no sale', (malo) => {
    expect(turno({ primera: respuesta(malo), revision: VALE }).salio).not.toContain(malo);
  });
  it('NEGADO: una promesa sin mecanismo, aunque se apruebe, pasa con recepción', () => {
    const t = turno({ primera: respuesta('Lo consulto y en un rato te escribo.'), revision: VALE });
    expect(t.salio).toMatch(/recepci[oó]n/i);
    expect(JSON.stringify(t.r)).toContain('Enviar aviso');
  });
  it('los mensajes que salen son los mismos que hoy: el control no agrega ninguno', () => {
    const hoy = hablar(crear({ modeloDice: modelo(BUENA), base: CATALOGO_BASE }), ANA, mTexto('¿qué me puedes contar de la tienda?'));
    expect(turno({ primera: respuesta(BUENA), revision: VALE }).r.mensajes.length).toBe(hoy.mensajes.length);
  });
});

describe('encendido: qué viaja a la revisión', () => {
  it('el guion y el catálogo del turno sí; el nombre, el documento y el teléfono del cliente no', () => {
    const t = turno({ primera: respuesta(BUENA), revision: VALE, opciones: { entregaPrevia: { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '4412345' } } });
    const c = JSON.stringify(t.llamadas[1]!.cuerpo);
    expect(JSON.stringify(t.llamadas[0]!.cuerpo)).toContain('Ana Pérez');
    for (const dato of ['Ana Pérez', '4412345', ANA]) expect(c).not.toContain(dato);
    expect(c).toContain('CATÁLOGO VIVO');
    expect(c).toContain('Reglas de Oro');
  });
  it('al rehacer, el pedido y la entrega son los de la primera respuesta: solo cambia el texto', () => {
    const t = turno({ dice: 'quiero 2 billeteras de cuero', primera: respuesta('Te regalo otra.', { lineas: [{ id: 'billetera-cuero', cantidad: 2, detalle: '' }] }), revision: NO_VALE, segunda: respuesta('Listo.', { lineas: [] }), revision2: VALE });
    expect(t.salio).toMatch(/2 ×|2 x/);
    expect(t.salio).not.toMatch(/regalo/);
  });
});
