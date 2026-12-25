/**
 * CATÁLOGO CONSULTABLE CON FICHA (módulo `captacion`, `Flujos/src/modulos/captacion/consulta/consulta.js`): las piezas puras, con datos neutros de prueba.
 * Reconocer el ítem y desambiguar lo hace el modelo: acá se prueba lo que el código calcula y bloquea.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const SRC = join(fileURLToPath(new URL('.', import.meta.url)), '../../../../Flujos/src');
const PIEZAS = ['core/texto/seguro.js', 'core/texto/filtro-redaccion.js', 'core/texto/filtro-redaccion-opciones.js', 'core/sin-agente/ficha-venta.js', 'modulos/captacion/consulta/consulta.js'];
const NOMBRES = ['cqDato', 'cqTextoDe', 'cqValidos', 'cqMarcas', 'cqFichaASacar', 'cqDocumento', 'cqRecortarPie', 'cqEtapa', 'cqMotivo', 'cqAviso', 'cqProspecto', 'cqCifrasValidas', 'cqFichaVigente', 'CQ_ESQUEMA'];
let BASE: Record<string, unknown> = {};
const codigo = PIEZAS.map((p) => readFileSync(join(SRC, p), 'utf8')).join('\n\n');
const cq = vm.compileFunction(`${codigo}\nreturn { ${NOMBRES.join(', ')} };`, ['cnPrimero'])(() => BASE) as Record<string, any>;

const CATALOGO = [
  { id: '100001', nombre: 'Uno', etiqueta: 'ET-1', archivo: 'Ficha-100001.pdf', precio: '250.000 USD', resumen: ['Precio: 250.000 USD'] },
  { id: '100002', nombre: 'Dos', etiqueta: 'ET-2', precio: 'A consultar', precioAConsultar: true },
];
const ETAPAS = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6'].map((codigo) => ({ codigo, nombre: `Etapa ${codigo}` }));

describe('los datos del comercio', () => {
  it('JSON se interpreta, texto suelto se devuelve y un marcador o la falta fallan en voz alta', () => {
    BASE = { a: '{"x":1}', b: 'hola', c: 'REEMPLAZAR_ALGO' };
    expect(cq.cqDato('a')).toEqual({ x: 1 });
    expect(cq.cqDato('b')).toBe('hola');
    expect(() => cq.cqDato('c')).toThrow(/Falta el dato/);
    expect(() => cq.cqDato('d')).toThrow(/Falta el dato/);
  });
  it('un texto con un marcador sin valor no sale con un hueco', () => {
    expect(cq.cqTextoDe({ t: 'En {PROPIEDAD}.' }, 't', { PROPIEDAD: 'Uno' })).toBe('En Uno.');
    expect(() => cq.cqTextoDe({ t: 'En {PROPIEDAD}.' }, 't', {})).toThrow(/PROPIEDAD/);
    expect(() => cq.cqTextoDe({}, 't')).toThrow(/Falta el texto/);
  });
});

describe('marcas, ficha y documento', () => {
  it('un ID fuera del catálogo se descarta', () => {
    expect(cq.cqValidos(['100001', '999999', '100001'], CATALOGO)).toEqual(['100001']);
    expect(cq.cqValidos('100001', CATALOGO)).toEqual([]);
  });
  it.each([
    ['Va. [ENVIAR_FICHA_PDF: ID_100001] Fin', '100001'],
    ['Va. [enviar_ficha_pdf:100002] Fin', '100002'],
    ['Va. [ENVIAR_FICHA_PDF: 100001][ENVIAR_FICHA_PDF: 100001] Fin', '100001'],
    ['Va. [ENVIAR_FICHA_PDF: 999999] Fin', ''],
    ['Va. [OTRA MARCA] y [ENVIAR_FICHA_PDF: ID_ Fin', ''],
  ])('%s: el ID solo si existe, y ninguna marca queda', (texto, id) => {
    const r = cq.cqMarcas(texto, CATALOGO);
    expect(r.id).toBe(id);
    expect(r.texto).not.toMatch(/[[\]]|ENVIAR_FICHA/i);
    expect(r.texto).toContain('Va.');
  });
  it('la ficha sale pedida, o una sola vez por ítem', () => {
    expect(cq.cqFichaASacar({ propiedad: '100001', enviadas: [] })).toBe('100001');
    expect(cq.cqFichaASacar({ propiedad: '100001', enviadas: ['100001'] })).toBe('');
    expect(cq.cqFichaASacar({ propiedad: '100001', pedida: '100001', enviadas: ['100001'] })).toBe('100001');
    expect(cq.cqFichaASacar({ propiedad: '', enviadas: [] })).toBe('');
  });
  it('documento: enlace https o id de medio; sin fuente válida no hay documento', () => {
    expect(cq.cqDocumento(CATALOGO[0], 'https://ejemplo.test/a.pdf', 'pie').document).toEqual({ link: 'https://ejemplo.test/a.pdf', filename: 'Ficha-100001.pdf', caption: 'pie' });
    expect(cq.cqDocumento(CATALOGO[1], '123456789', 'pie').document).toEqual({ id: '123456789', filename: 'Ficha-100002.pdf', caption: 'pie' });
    for (const mala of ['', 'http://ejemplo.test/a.pdf', 'https://ejemplo.test/a b', '12', 'abc']) expect(cq.cqDocumento(CATALOGO[0], mala, 'p'), mala).toBeNull();
  });
  it('pie: 1.024 entra entero; con 1.025 se quitan oraciones enteras y la cola queda', () => {
    const cola = '¿Pregunta?';
    const justo = `${'a'.repeat(500)}. ${'b'.repeat(1024 - 500 - 2 - 2 - cola.length - 1)}.`;
    expect(cq.cqRecortarPie(justo, cola)).toBe(`${justo}\n\n${cola}`);
    expect(cq.cqRecortarPie(justo, cola).length).toBe(1024);
    const corto = cq.cqRecortarPie(`${justo}c`, cola);
    expect(corto).toBe(`${'a'.repeat(500)}.\n\n${cola}`);
  });
});

describe('etapa y motivo', () => {
  const e = (previa: string, hechos: object) => cq.cqEtapa(previa, hechos, ETAPAS);
  it('sube con los hechos, nunca baja y la pausa sale solo por otra búsqueda', () => {
    expect(e('', {})).toBe('E1');
    expect(e('E1', { fichaAceptada: true })).toBe('E2');
    expect(e('E2', { pregunta: true })).toBe('E3');
    expect(e('E3', { disponibilidad: true })).toBe('E4');
    expect(e('E4', { derivado: true })).toBe('E5');
    expect(e('E5', { fichaAceptada: true })).toBe('E5');
    expect(e('E4', {})).toBe('E4');
    expect(e('E5', { otraBusqueda: true })).toBe('E6');
    expect(e('E6', {})).toBe('E6');
    expect(e('E6', { propiedad: true, pregunta: true })).toBe('E3');
  });
  it('sin las 6 etapas falla', () => {
    expect(() => cq.cqEtapa('', {}, ETAPAS.slice(0, 5))).toThrow(/6 etapas/);
  });
  it.each([
    [{ quiereVisita: true, dia: 'jueves' }, null, 'visita'],
    [{ quiereVisita: true }, null, ''],
    [{ aceptaPrecioPersonal: true }, CATALOGO[1], 'precio'],
    [{ aceptaPrecioPersonal: true }, CATALOGO[0], ''],
    [{ negociacion: true }, null, 'negociacion'],
    [{ pideAsesor: true }, null, 'pide_asesor'],
    [{ datoNoFigura: true }, null, 'dato_no_figura'],
    [{ otraBusqueda: true }, null, ''],
    [{ otraBusqueda: true, datosBusqueda: 'local, centro, 100 mil' }, null, 'otra_busqueda'],
  ])('motivo de %j', (salida, p, motivo) => {
    expect(cq.cqMotivo(salida, p)).toBe(motivo);
  });
});

describe('aviso, prospecto y ficha del teléfono', () => {
  const datos = { nombre: 'Ana [x]', telefono: '59100000011', propiedad: CATALOGO[0], motivoTexto: 'quiere visitar', dia: 'jueves', horario: '16:00', etapa: 'Calificado' };
  it('sin plantilla del comercio el aviso lleva solo datos; con ella, la plantilla completa', () => {
    const sin = cq.cqAviso(datos);
    expect(sin.texto).toContain('+59100000011');
    expect(sin.texto).toContain('ET-1');
    expect(sin.texto).not.toMatch(/[[\]{}]/);
    expect(sin.resumen).toBe('Uno ID 100001; quiere visitar: jueves 16:00');
    expect(cq.cqAviso({ ...datos, textos: { aviso: 'N: {NOMBRE} P: {PROPIEDAD} D: {DISPONIBILIDAD}' } }).texto).toBe('N: Ana x P: Uno D: jueves 16:00');
    expect(cq.cqAviso({ ...datos, observaciones: 'x'.repeat(300) }).resumen.length).toBeLessThanOrEqual(200);
  });
  it('el prospecto lleva etiquetas, etapa y señales', () => {
    const p = cq.cqProspecto({ telefono: '+591 00000011', nombreDePerfil: 'Ana', etiquetas: ['ET-1', 'ET-2'], etapa: 'E4', motivo: 'visita', ahoraMs: 5 });
    expect(p).toMatchObject({ telefono: '59100000011', nombre: 'Ana', nombreDePerfil: true, rubro: 'ET-1 / ET-2', quePidio: 'E4', senales: { aceptoAgendar: true } });
  });
  it('la ficha vieja se olvida y el esquema pide todos sus campos', () => {
    expect(cq.cqFichaVigente({ ultimoMs: 1, enviadas: ['100001'] }, 1 + 49 * 3600_000).enviadas).toEqual([]);
    expect(cq.cqFichaVigente({ ultimoMs: 1000, enviadas: ['100001', 'mal id', 3] }, 2000).enviadas).toEqual(['100001']);
    expect(cq.CQ_ESQUEMA.required).toEqual(Object.keys(cq.CQ_ESQUEMA.properties));
  });
});

describe('cifras: lo que no está en los datos no sale', () => {
  const PERMITIDO = JSON.stringify([{ precio: '84.770 USD / Bs 590.000', detalle: 'Terreno 1.070,0 m². Precio 1.000.000 USD. Año 2010.' }]);
  it.each(['Cuesta 84.770 USD.', 'Son Bs 590.000.', 'USD 1.000.000, año 2010.', 'Terreno de 1.070 m².', 'Visita en 2027.', '1 millón de dólares'])('sale: %s', (t) => {
    expect(cq.cqCifrasValidas(t, PERMITIDO)).toBe(true);
  });
  it.each(['Cuesta 80.000 USD.', 'Se lo dejo en $us 75.000.', 'Son 900 mil dólares.', 'Un millón de dólares.', 'Bs 500.000', 'Baja a 79000.', 'USD 84.770,50'])('no sale: %s', (t) => {
    expect(cq.cqCifrasValidas(t, PERMITIDO)).toBe(false);
  });
});
