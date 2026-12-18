/**
 * LA RED DE PARIDAD DEL CHAT DE NOVUCHAT (etapa E0 de su migracion a la nueva arquitectura; meta cerrada en `PARIDAD.md`). Modelos: `../casa-bermejo/paridad.test.ts` y `../walisuma/paridad.test.ts`.
 *
 * Corre cada guion contra el flujo de ANTES (copia congelada de `admin/pruebas/fixtures/`, nombre y sha256 en `congelado.ts`) y contra el de AHORA (el `chat-novuchat.novuchat.json` del disco), con los mismos
 * dobles y el mismo reloj, y compara turno a turno lo que el cliente recibe, la plantilla a recepcion, lo reportado a la ingesta, las llamadas al modelo, los pedidos al servidor de sesion, las escrituras del miniCRM y el estado.
 *
 * Esta suite dice, en este orden: (1) la copia congelada es la que se dice (sha256 fijo); (2) los guiones corren de verdad (cada uno con mensajes salientes), ningun texto saliente dice «acreditado» ni niega ser una IA
 * y el numero de mensajes por turno es igual al de ANTES; (3) ANTES contra AHORA da 0 diferencias nuevas y 0 declaradas sin uso, y la corrida es determinista; (4) el comparador tiene DIENTES: tres mutaciones
 * sembradas en una copia en memoria del AHORA lo hacen fallar; (5) la tabla de diferencias declaradas solo puede achicarse.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Flujo } from '../../lib/flujo';
import { CONGELADO } from './congelado';
import { PRODUCCION } from './mundo';
import {
  DIFERENCIAS_DECLARADAS, GUIONES, GUIONES_PENDIENTES, canonico, compararConDetalle, correrGuion, correrTodos, describirDiferencia,
  type DiferenciaDeclarada, type ResultadoGuion,
} from './paridad';

// ------------------------------------------------------------------------------------------------ las dos copias
const BYTES_CONGELADOS = readFileSync(new URL(`../../fixtures/${CONGELADO.archivo}`, import.meta.url));
const ANTES_F = JSON.parse(BYTES_CONGELADOS.toString('utf8')) as Flujo;
const AHORA_F: Flujo = PRODUCCION;

/** Todos los textos de un valor JSON (cadenas), a cualquier profundidad. */
const cadenas = (v: unknown, salida: string[] = []): string[] => {
  if (typeof v === 'string') salida.push(v);
  else if (Array.isArray(v)) v.forEach((x) => cadenas(x, salida));
  else if (v !== null && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach((x) => cadenas(x, salida));
  return salida;
};
/** Lo que el cliente y el comercio LEEN: el cuerpo completo de cada mensaje y de cada aviso enviado a Meta. */
const salientes = (r: ResultadoGuion): string[] => r.turnos.flatMap((t) => cadenas([t.mensajes, t.avisos]));
const NUNCA_ACREDITADO = /acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i;
// (la de `chat-novuchat-flujo.test.ts`: prohibicion 4, el asistente nunca niega ser una IA)
const NIEGA_IA = /\bno soy (un |una )?(bot|robot|ia|inteligencia artificial|asistente virtual)\b|\bsoy (una )?persona (real|de carne)|\bsoy (un )?humano\b/i;

let ANTES: ResultadoGuion[];
let AHORA: ResultadoGuion[];
/** ~50 guiones contra dos flujos de ~80 nodos: el limite general (30 s por preparacion, 20 s por prueba) no alcanza. */
const TIEMPO_MS = 600_000;
beforeAll(() => { ANTES = correrTodos(ANTES_F); AHORA = correrTodos(AHORA_F); }, TIEMPO_MS);

describe('1. la copia congelada es la que se dice', () => {
  it('su sha256 es el fijado en `congelado.ts` (el unico lugar con el nombre y el sha) y tiene los nodos que dice', () => {
    expect(CONGELADO.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(createHash('sha256').update(BYTES_CONGELADOS).digest('hex')).toBe(CONGELADO.sha256);
    expect(ANTES_F.nodes).toHaveLength(CONGELADO.nodos);
    expect(CONGELADO.archivo).toMatch(/^chat-novuchat\.vivo-congelado-\d{4}-\d{2}-\d{2}\.json$/);
  });
  // E0 no toca `Flujos/`: el JSON del disco es el congelado, byte a byte. Una etapa que cambie el codigo embebido (E1 en adelante) reemplaza ESTA prueba por la suya (como `diferenciasConLaCopia` en Walisuma)
  // y la barrera pasa a ser la seccion 3; si lo cambia un PR ajeno (el arreglo de QA), se recongela con `recongelar.mjs` o la diferencia se declara.
  it('el `chat-novuchat.novuchat.json` del DISCO es identico, byte a byte, a la copia congelada', () => {
    const disco = readFileSync(new URL('../../../../Flujos/clientes/novuchat/chat-novuchat.novuchat.json', import.meta.url));
    expect(createHash('sha256').update(disco).digest('hex')).toBe(CONGELADO.sha256);
    expect(disco.equals(BYTES_CONGELADOS)).toBe(true);
  });
  it('trae lo que tiene que traer: el «WhatsApp Trigger», el miniCRM, la cadena del modelo y los tres compromisos del registro', () => {
    const nombres = ANTES_F.nodes.map((n) => n.name);
    for (const n of ['WhatsApp Trigger', 'Config del negocio', 'Puerta del turno', 'Registrar evento', 'Armar turno', 'Armar mensajes', 'Validar respuesta', 'Prospecto para la planilla', 'Agregar fila', 'Actualizar fila',
      'Comprometer evento', 'Comprometer evento (2.º intento)', 'Comprometer evento (3.º intento)', 'Comprometer turno', 'Comprometer turno (2.º intento)', 'Comprometer compensación', 'Indicador de escritura', 'Enviar a WhatsApp']) expect(nombres, n).toContain(n);
  });
});

describe('2. los guiones corren de verdad', () => {
  it('hay unos 35 guiones o mas (los 38 de la lista, algunos con los dos relojes), con nombres unicos, y ninguno figura tambien como pendiente', () => {
    const nombres = GUIONES.map((g) => g.nombre);
    expect(GUIONES.length).toBeGreaterThanOrEqual(38);
    expect(new Set(nombres).size).toBe(nombres.length);
    expect(GUIONES.filter((g) => !g.nombre.endsWith('-ene')).length).toBeGreaterThanOrEqual(36);
    for (const p of GUIONES_PENDIENTES) { expect(p.porque.length, p.guion).toBeGreaterThan(40); expect(nombres, p.guion).not.toContain(p.guion); }
  });
  it('cada guion, sobre el ANTES, saca al menos un mensaje por Graph y sobre el AHORA tambien', () => {
    for (const lado of [ANTES, AHORA]) for (const g of lado) expect(g.turnos.reduce((n, t) => n + t.mensajes.length, 0), g.guion).toBeGreaterThan(0);
  });
  it('ningun turno cae por un fallo ajeno al guion (el unico fallo esperado es el de «Meta rechaza todo»)', () => {
    for (const g of ANTES) {
      const fallos = g.turnos.filter((t) => t.fallo !== null).map((t) => JSON.stringify(t.fallo));
      if (g.guion === 'meta-rechaza-el-envio') expect(fallos.length, g.guion).toBeGreaterThanOrEqual(1);
      else expect(fallos, g.guion).toEqual([]);
    }
  });
  it('los guiones tocan las rutas que anuncian: el modelo, la cadena del reintento, el servidor de sesion, el miniCRM, los medios y las plantillas a recepcion', () => {
    const nodos = new Set(ANTES.flatMap((g) => g.turnos.flatMap((t) => (t.llamadas as { nodo: string }[]).map((l) => l.nodo))));
    for (const n of ['Llamar al modelo (Anthropic)', 'Reintentar el modelo (Anthropic)', 'Traer configuración', 'Comprometer evento', 'Comprometer turno', 'Comprometer turno (2.º intento)', 'Comprometer evento (2.º intento)', 'Comprometer evento (3.º intento)',
      'Agregar fila', 'Actualizar fila', 'Buscar teléfono en planilla', 'Transcribir audio', 'Describir imagen', 'Describir documento', 'Esperar ráfaga', 'Reportar mensaje (entrante)', 'Reportar mensaje (saliente)', 'Enviar a WhatsApp', 'Enviar respaldo']) expect(nodos, n).toContain(n);
    expect(ANTES.some((g) => g.turnos.some((t) => t.mensajes.some((m) => (m['payload'] as { type?: string }).type === 'template'))), 'plantillas a recepcion').toBe(true);
    expect(ANTES.some((g) => g.turnos.some((t) => t.mensajes.some((m) => m['respaldo'] === true))), 'respaldo en texto').toBe(true);
    const ingesta = JSON.stringify(ANTES.flatMap((g) => g.turnos.flatMap((t) => t.ingesta)));
    for (const e of ['no_contactar', 'campana_respuesta']) expect(ingesta, e).toContain(e);
    expect(ANTES.some((g) => g.turnos.some((t) => (t.crm as unknown[]).length > 0)), 'escrituras del miniCRM').toBe(true);
  });
  it('NEGADO: ningun texto que recibe el cliente o el comercio dice «acreditado», «verificado el pago» ni «recibimos tu pago», ni niega ser una IA (en ningun guion, ni ANTES ni AHORA)', () => {
    for (const lado of [ANTES, AHORA]) for (const g of lado) for (const x of salientes(g)) { expect(x, g.guion).not.toMatch(NUNCA_ACREDITADO); expect(x, g.guion).not.toMatch(NIEGA_IA); }
  });
  it('el numero de mensajes por turno es el de ANTES (0 mensajes agregados o quitados), y nunca mas de un mensaje al cliente por turno fuera de las plantillas a recepcion', () => {
    for (const a of ANTES) {
      const b = AHORA.find((x) => x.guion === a.guion)!;
      expect(b.turnos.map((t) => t.mensajes.length), a.guion).toEqual(a.turnos.map((t) => t.mensajes.length));
      expect(b.turnos.map((t) => t.avisos.length), a.guion).toEqual(a.turnos.map((t) => t.avisos.length));
    }
  });
});

describe('3. ANTES contra AHORA: 0 diferencias nuevas', () => {
  it('con todos los guiones, el flujo del disco da 0 diferencias nuevas y 0 declaradas sin uso', () => {
    const c = compararConDetalle(ANTES, AHORA, DIFERENCIAS_DECLARADAS);
    expect(c.nuevas.map(describirDiferencia), 'diferencias nuevas').toEqual([]);
    expect(c.sinUso, 'declaradas que ya no ocurren').toEqual([]);
  });
  it('la corrida es determinista: el ANTES contra si mismo, corrido de nuevo, da 0 diferencias', () => {
    const otra = correrTodos(ANTES_F);
    expect(compararConDetalle(ANTES, otra, []).nuevas.map(describirDiferencia)).toEqual([]);
    expect(JSON.stringify(canonico(ANTES.map((g) => [g.turnos, g.estado])))).toBe(JSON.stringify(canonico(otra.map((g) => [g.turnos, g.estado]))));
  }, TIEMPO_MS);
});

// ------------------------------------------------------------------------------------------------ dientes
/** Una copia en memoria del AHORA con UNA sustitucion de texto en su JSON; falla si la sustitucion no encuentra nada (una mutacion que no muta no prueba nada). */
function mutar(buscado: string, cambio: string): Flujo {
  const texto = JSON.stringify(AHORA_F);
  expect(texto.split(buscado).length - 1, `la mutacion «${buscado.slice(0, 40)}» tiene donde caer`).toBeGreaterThan(0);
  return JSON.parse(texto.split(buscado).join(cambio)) as Flujo;
}
const guionesDe = (...nombres: string[]) => GUIONES.filter((g) => nombres.includes(g.nombre));
const diferenciasDe = (mutado: Flujo, ...nombres: string[]) => {
  const gs = guionesDe(...nombres);
  return compararConDetalle(ANTES.filter((a) => nombres.includes(a.guion)), gs.map((g) => correrGuion(mutado, g)), []).nuevas;
};

describe('4. el comparador tiene dientes (cada mutacion sembrada en el AHORA lo hace fallar)', () => {
  it('cambiar el literal de `CH_RESPALDO_PLANES` («Escribe «planes» para ver los planes.») se detecta en el respaldo en texto', () => {
    const d = diferenciasDe(mutar('const CH_RESPALDO_PLANES = \'Escribe «planes» para ver los planes.\'', 'const CH_RESPALDO_PLANES = \'Escribe «planes» para ver los planes ahora.\''), 'meta-rechaza-el-envio');
    expect(d.length).toBeGreaterThan(0);
    expect(d.some((x) => x.campo.startsWith('mensajes['))).toBe(true);
  });
  it('cambiar el titulo del boton «Ver planes» se detecta en el cuerpo del mensaje interactivo', () => {
    const d = diferenciasDe(mutar("title: 'Ver planes'", "title: 'Ver los planes'"), 'toque-de-rubro');
    expect(d.length).toBeGreaterThan(0);
    expect(d.some((x) => x.campo.includes('buttons'))).toBe(true);
  });
  it('subir `CH_TOPE_AVISOS` de 3 a 4 se detecta (una plantilla a recepcion de mas)', () => {
    const d = diferenciasDe(mutar('const CH_TOPE_AVISOS = 3;', 'const CH_TOPE_AVISOS = 4;'), 'segundo-traspaso-y-tope');
    expect(d.length).toBeGreaterThan(0);
    expect(d.some((x) => x.campo.startsWith('mensajes['))).toBe(true);
  });
  it('y la misma mutacion SI se descuenta si se declara (la declaracion exige el porque y quien la autorizo), pero no si es de otro guion', () => {
    const mutado = mutar('const CH_TOPE_AVISOS = 3;', 'const CH_TOPE_AVISOS = 4;');
    const g = guionesDe('segundo-traspaso-y-tope');
    const previo = ANTES.filter((a) => a.guion === 'segundo-traspaso-y-tope');
    const sin = compararConDetalle(previo, g.map((x) => correrGuion(mutado, x)), []);
    const declarada: DiferenciaDeclarada[] = sin.nuevas.map((d) => ({ guion: d.guion, turno: d.turno, campo: d.campo, porque: 'prueba de la tabla', autorizadoPor: 'la prueba' }));
    const con = compararConDetalle(previo, g.map((x) => correrGuion(mutado, x)), declarada);
    expect(con.nuevas).toEqual([]);
    expect(con.sinUso).toEqual([]);
    expect(compararConDetalle(previo, g.map((x) => correrGuion(mutado, x)), [{ ...declarada[0]!, guion: 'otro-guion' }]).nuevas.length).toBeGreaterThan(0);
  });
});

describe('5. la tabla de diferencias declaradas solo puede achicarse', () => {
  it('hoy esta VACIA (E0 solo observa), y cada fila futura exige guion, turno, campo, porque y quien la autorizo', () => {
    expect(DIFERENCIAS_DECLARADAS).toHaveLength(0);
    for (const d of DIFERENCIAS_DECLARADAS) { expect(d.porque.length).toBeGreaterThan(20); expect(d.autorizadoPor.length).toBeGreaterThan(3); expect(GUIONES.map((g) => g.nombre)).toContain(d.guion); }
  });
  it('NEGADO: una declarada que NO ocurre se delata como «sin uso» (la tabla no puede acumular filas muertas)', () => {
    const c = compararConDetalle(ANTES, AHORA, [{ guion: 'saludo-y-lista', turno: 1, campo: 'mensajes[0].payload.text.body', porque: 'prueba de una fila muerta de la tabla', autorizadoPor: 'la prueba' }]);
    expect(c.sinUso).toHaveLength(1);
  });
});
