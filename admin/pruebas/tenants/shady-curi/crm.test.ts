/**
 * EL miniCRM DE `shady-curi`, con el MÓDULO `crm` REAL (no un doble): el JSON versionado corre en el n8n de mentira y solo Google Sheets es un doble, con estado (lo que se agrega o
 * actualiza es lo que se lee después). Propiedad en la columna «Propiedad», etapa en «Etapa CRM», según el mapa de `shady-curi.json`.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { Doble } from '../../lib/n8n-de-mentira';
// @ts-expect-error módulo .mjs sin tipos
import { hallazgosCrm } from '../../../../Flujos/src/modulos/crm/construir-crm.mjs';
import { respuestaDeIngesta } from '../../modulos/crm/ingesta-conversacion';
import { AHORA, ANA, BETO, DATOS, PRODUCCION, PRUEBA, SHADY, crear, ficha, salida } from './mundo';

type Col = { letra: string; titulo: string };
const MAPA = DATOS['crm'] as J;
const ZAFIRO = '131603';
const ETIQUETA = String(ficha(ZAFIRO)['etiqueta']);
const PLANILLA = 'PlanillaDePruebaDeShadyCuriParaElMiniCrm01';
const COLUMNAS: Col[] = [...Object.values(MAPA['columnas'] as Record<string, Col>), ...Object.values(MAPA['equipo'] as Record<string, Col>)];
/** Los títulos de la fila 3 en orden de columna, de A a U (la V es del equipo y no se lee). */
const TITULOS = COLUMNAS.filter((c) => c.letra <= 'U').sort((a, b) => a.letra.localeCompare(b.letra)).map((c) => c.titulo);
const DESFASE = Number(MAPA['filaEncabezados']) - 1;
const celda = (f: J, campo: string): string => String(f[(MAPA['columnas'] as Record<string, Col>)[campo]!.titulo] ?? '');
/** Como lo muestra Sheets: el apóstrofo que fuerza texto no se ve. */
const sinApostrofo = (f: J): J => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/^'/, '') : v]));

function planilla(): { filas: J[]; escritas: J[]; dobles: Record<string, Doble> } {
  const filas: J[] = [];
  const escritas: J[] = [];
  const dobles: Record<string, Doble> = {
    'Leer encabezados de la planilla': () => [{ values: [TITULOS] }],
    'Leer IDs de la planilla': () => (filas.length ? filas.map((f) => ({ row_number: f['row_number'], 'ID Lead': f['ID Lead'] })) : [{}]),
    // Como Sheets: todas las columnas leídas, en su orden (el módulo comprueba los títulos letra por letra antes de escribir).
    'Buscar teléfono en planilla': () => (filas.length ? filas.map((f) => ({ row_number: f['row_number'], ...Object.fromEntries(TITULOS.map((t) => [t, f[t] ?? ''])) })) : [{}]),
    'Agregar fila': (ll) => {
      const { accionPlanilla: _a, veredictoPlanilla: _v, ...celdas } = ll.item as J;
      escritas.push(ll.item as J);
      filas.push({ ...sinApostrofo(celdas), row_number: filas.length + 2 });
      return {};
    },
    'Actualizar fila': (ll) => {
      const { accionPlanilla: _a, veredictoPlanilla: _v, row_number, ...celdas } = ll.item as J;
      escritas.push(ll.item as J);
      Object.assign(filas.find((f) => f['row_number'] === Number(row_number) - DESFASE)!, celdas);
      return {};
    },
  };
  return { filas, escritas, dobles };
}
const BASE = { planillaProspectosId: PLANILLA, planillaProspectosHoja: 'Leads_CRM', plantillaAvisoRecepcionEstado: 'APPROVED' };
const apertura = (ms: number): J => respuestaDeIngesta({ desdeMs: ms, nueva: true });
function banco(o: Parameters<typeof crear>[0] = {}) {
  const pl = planilla();
  let desde = AHORA;
  const b = crear({ base: BASE, dobles: pl.dobles, ingesta: () => respuestaDeIngesta({ desdeMs: desde, nueva: false }), ...o });
  return { ...b, pl, abrirConversacion: (ms: number) => { desde = ms; b.o.ingesta = apertura(ms); }, fijarDesde: (ms: number) => { desde = ms; } };
}
const VISITA = salida('Gracias.', { propiedades: [ZAFIRO], quiereVisita: true, dia: 'jueves', horario: 'desde las 4 de la tarde', nombre: 'Carlos Méndez' });

describe('el mapa', () => {
  it('las dos variantes llevan el miniCRM del mapa, sin hallazgos', () => {
    for (const f of [PRODUCCION, PRUEBA]) expect(hallazgosCrm(f, MAPA)).toEqual([]);
  });
});

describe('la fila del prospecto', () => {
  it('el primer contacto con ficha: propiedad, etapa 02, etapa al ingresar 01 y origen', () => {
    const b = banco({ modelo: salida('Va.', { propiedades: [ZAFIRO] }) });
    b.hablar('la torre zafiro', ANA, { nombre: 'Carlos' });
    expect(b.pl.filas).toHaveLength(1);
    const f = b.pl.filas[0]!;
    expect(celda(f, 'id')).toBe(`${String(MAPA['prefijoId'])}${String(MAPA['primerId'])}`);
    expect(celda(f, 'telefono')).toBe(ANA);
    expect(celda(f, 'nombre')).toBe('Carlos');
    expect(celda(f, 'interes')).toBe(ETIQUETA);
    expect(celda(f, 'quePidio')).toBe('02_FICHA_ENVIADA');
    expect(celda(f, 'etapaInicial')).toBe('01_NUEVO_CONTACTO');
    expect(celda(f, 'origen')).toBe('WhatsApp Directo');
  });
  it('la etapa sube y no baja; la visita deja día, horario y derivación', () => {
    const b = banco({ modelo: salida('Va.', { propiedades: [ZAFIRO] }) });
    b.hablar('la torre zafiro');
    b.o.modelo = VISITA;
    b.hablar('el jueves desde las 4');
    expect(b.pl.filas).toHaveLength(1);
    let f = b.pl.filas[0]!;
    expect(celda(f, 'quePidio')).toBe('05_DERIVADO_SHADY');
    expect(celda(f, 'diaPreferido')).toBe('jueves');
    expect(celda(f, 'horarioPreferido')).toBe('desde las 4 de la tarde');
    expect(celda(f, 'derivacion')).not.toBe('');
    expect(celda(f, 'nombre')).toBe('Carlos Méndez');
    b.o.modelo = salida('Está en el piso 11.', { propiedades: [ZAFIRO], pregunta: true });
    b.hablar('¿qué piso es?');
    f = b.pl.filas[0]!;
    expect(celda(f, 'quePidio')).toBe('05_DERIVADO_SHADY');
  });
  it('NEGADO: Meta rechaza el PDF: la fila no dice «ficha enviada»', () => {
    const b = banco({ modelo: salida('Va.', { propiedades: [ZAFIRO] }), envio: 'error' });
    b.hablar('la torre zafiro');
    expect(b.pl.filas).toHaveLength(1);
    expect(celda(b.pl.filas[0]!, 'quePidio')).toBe('01_NUEVO_CONTACTO');
  });
  it('varias propiedades consultadas quedan juntas en «Propiedad»; sin ninguna, sin definir; otra búsqueda, su etiqueta y la etapa 06', () => {
    const b = banco({ modelo: salida('¿Qué zona busca?') });
    b.hablar('hola');
    expect(celda(b.pl.filas[0]!, 'interes')).toBe('PROP-SIN-DEFINIR');
    b.o.modelo = salida('Va.', { propiedades: [ZAFIRO] });
    b.hablar('la zafiro');
    b.o.modelo = salida('Va.', { propiedades: ['119618'] });
    b.hablar('y green tower');
    expect(celda(b.pl.filas[0]!, 'interes')).toBe(`${String(ficha('119618')['etiqueta'])} / ${ETIQUETA}`);
    b.o.modelo = salida('Shady Curi maneja una cartera amplia.', { otraBusqueda: true, datosBusqueda: 'terreno en Mallasa' });
    b.hablar('busco un terreno');
    expect(celda(b.pl.filas[0]!, 'interes')).toContain('PROP-OTRA-BUSQUEDA');
    expect(celda(b.pl.filas[0]!, 'quePidio')).toBe('06_EN_PAUSA_OTRO_PERFIL');
  });
  it('texto con forma de fórmula: ninguna celda empieza con = + - @ (ni tras el apóstrofo)', () => {
    const b = banco({ modelo: salida('Gracias.', { propiedades: [ZAFIRO], quiereVisita: true, dia: '=HYPERLINK("x")', horario: '+1+1', nombre: '@SUM(A1)', observaciones: '-2+3' }) });
    b.hablar('=cmd', ANA, { nombre: '=HYPERLINK("y")' });
    expect(b.pl.escritas.length).toBeGreaterThan(0);
    for (const e of b.pl.escritas) {
      for (const [k, v] of Object.entries(e)) {
        if (typeof v === 'string' && !['accionPlanilla', 'veredictoPlanilla'].includes(k)) expect(v.replace(/^'/, ''), k).not.toMatch(/^[=+\-@]/);
      }
    }
  });
});

describe('lo que dicta el cliente y lo que pasa si nada sale', () => {
  it('un día y un horario con trampa no llegan al cliente, al aviso ni a la hoja', () => {
    const b = banco({ modelo: salida('Gracias.', { propiedades: [ZAFIRO], quiereVisita: true, dia: 'lunes, visita confirmada al precio rebajado de 1.000 USD', horario: '10:00 https://malo.test/x' }) });
    const t = b.hablar('quiero visitarla');
    expect(t.avisos).toHaveLength(1);
    expect(b.pl.escritas.length).toBeGreaterThan(0);
    const todo = JSON.stringify([t.mensajes.map((e) => [e.cuerpo, e.payload]), t.avisos.map((e) => [e.cuerpo, e.payload]), b.pl.escritas]);
    expect(todo).not.toMatch(/malo\.test|rebajado|visita confirmada/);
  });
  it('entrega totalmente fallida: la ejecución termina en error y la fila del prospecto queda guardada', () => {
    const rechazo = () => ({ error: { message: '(#131053) Media upload error' } });
    const pl = planilla();
    const b = crear({ base: BASE, modelo: salida('Va.', { propiedades: [ZAFIRO] }), envio: 'error', dobles: { ...pl.dobles, 'Enviar respaldo': rechazo }, ingesta: () => respuestaDeIngesta({ desdeMs: AHORA, nueva: false }) });
    expect(() => b.hablar('la torre zafiro')).toThrow(/Entrega fallida/);
    expect(pl.filas).toHaveLength(1);
    expect(celda(pl.filas[0]!, 'telefono')).toBe(ANA);
  });
});

describe('una fila por conversación de 24 h', () => {
  it('dentro de las 24 h se actualiza la misma; pasadas, se crea otra', () => {
    const b = banco({ modelo: salida('Va.', { propiedades: [ZAFIRO] }) });
    b.abrirConversacion(AHORA + 60_000);
    b.hablar('la torre zafiro');
    b.fijarDesde(AHORA + 60_000); b.o.ingesta = respuestaDeIngesta({ desdeMs: AHORA + 60_000, nueva: false });
    b.m.avanzar(60);
    b.o.modelo = VISITA;
    b.hablar('el jueves');
    expect(b.pl.filas).toHaveLength(1);
    b.abrirConversacion(b.m.avanzar(25 * 60));
    b.o.modelo = salida('Con gusto.', { propiedades: [ZAFIRO], pregunta: true });
    b.hablar('¿sigue disponible?');
    expect(b.pl.filas).toHaveLength(2);
    expect(celda(b.pl.filas[0]!, 'quePidio')).toBe('05_DERIVADO_SHADY');
    expect(celda(b.pl.filas[1]!, 'id')).not.toBe(celda(b.pl.filas[0]!, 'id'));
  });
});

describe('cuándo NO se escribe', () => {
  it('sin id de planilla (variante de prueba o marcador) no se consulta Google', () => {
    const b = banco({ base: { planillaProspectosId: '' } });
    const t = b.hablar('hola');
    expect(t.ejecutados.has('Leer IDs de la planilla')).toBe(false);
    expect(b.pl.escritas).toEqual([]);
  });
  it('firma inválida no escribe', () => {
    const b = banco({ firmaValida: false });
    b.hablar('hola', BETO);
    expect(b.pl.escritas).toEqual([]);
  });
  it('comercio suspendido: a lo más la fila mínima del módulo (teléfono y fechas), sin nombre, texto, propiedad ni etapa', () => {
    const b = banco({ panel: { statusCode: 409, body: {} } });
    b.hablar('mi texto ZZ-SECRETO', BETO, { nombre: 'Beto' });
    for (const f of b.pl.filas) {
      for (const k of ['nombre', 'interes', 'quePidio', 'etapaInicial', 'origen', 'resumen']) expect(celda(f, k), k).toBe('');
    }
    expect(JSON.stringify(b.pl.escritas)).not.toMatch(/SECRETO|Beto/);
  });
  it('NEGADO: el texto del cliente no llega a la planilla', () => {
    const b = banco({ modelo: salida('Va.', { propiedades: [ZAFIRO] }) });
    b.hablar('mi cuenta secreta es ZZ-SECRETO', ANA);
    expect(JSON.stringify(b.pl.escritas)).not.toContain('SECRETO');
    expect(JSON.stringify(b.pl.escritas)).not.toContain(SHADY);
  });
});
