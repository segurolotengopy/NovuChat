/**
 * DATOS DEL TENANT `shady-curi` (demo inmobiliaria). Regla de Andres (23/12/2026): MANDA EL PDF. Los PDF no se versionan (repositorio público), así que los precios esperados
 * se fijan acá, copiados de las fichas. Lo que la guía dice y la ficha no respalda (o contradice) va en `sinConfirmar` y no puede aparecer en lo que se le muestra al cliente.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { leerDatosDelTenant, motivoDeTextoProhibido } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
// @ts-expect-error módulo .mjs sin tipos
import { validarMapaCrm } from '../../../../Flujos/src/modulos/crm/construir-crm.mjs';

type Propiedad = {
  id: string; etiqueta: string; nombre: string; tipo: string; zona: string; alias: string[]; zonas: string[]; precio: string; precioAConsultar: boolean;
  resumen: string[]; detalle: string; mascotas: 'si' | 'no' | 'sin_dato'; archivo: string; sinConfirmar: string[];
};

const RAIZ = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', '..');
const RAIZ_DATOS = join(RAIZ, 'admin/scripts/datos');
const CLAVES = ['promptVoz', 'catalogo', 'etiquetasEspeciales', 'textos', 'frasesProhibidasVoz', 'motivosAviso', 'palabrasNoNombre', 'marcaParaNegacion', 'botonDerivacion', 'saludoBotonDerivacion', 'ficha'];
const DATOS = leerDatosDelTenant({ tenant: 'shady-curi', claves: CLAVES, raizDatos: RAIZ_DATOS }) as Record<string, unknown>;
const ARMADO = JSON.parse(readFileSync(join(RAIZ_DATOS, 'shady-curi/shady-curi.json'), 'utf8')) as { configBase: Record<string, string>; crm: { alCrear: { etapaInicial: string } } };
const CATALOGO = DATOS['catalogo'] as Propiedad[];
const ESPECIALES = DATOS['etiquetasEspeciales'] as { sinDefinir: string; otraBusqueda: string; etapas: { codigo: string; nombre: string }[] };

/** Guía §4 (ID y etiqueta) y precio tal como lo imprime cada ficha PDF. */
const FICHAS: Record<string, { etiqueta: string; precio: string; mascotas: string }> = {
  '128972': { etiqueta: 'PROP-128972-ACHUMANI-3D', precio: 'A consultar', mascotas: 'si' },
  '127784': { etiqueta: 'PROP-127784-ARANJUEZ-780K', precio: '780.000 USD', mascotas: 'si' },
  '133008': { etiqueta: 'PROP-133008-CALACOTO-1M', precio: '1.000.000 USD', mascotas: 'si' },
  '126667': { etiqueta: 'PROP-126667-FRANZ-TAMAYO', precio: '84.770 USD / Bs 590.000', mascotas: 'sin_dato' },
  '119618': { etiqueta: 'PROP-119618-GREENTOWER', precio: '340.000 USD (tipo de cambio del BCB)', mascotas: 'sin_dato' },
  '129826': { etiqueta: 'PROP-129826-SAN-ALBERTO-750K', precio: '750.000 USD', mascotas: 'si' },
  '130904': { etiqueta: 'PROP-130904-SEQUOIA-449K', precio: '449.000 USD', mascotas: 'si' },
  '117635': { etiqueta: 'PROP-117635-SEQUOIA-650K', precio: '650.000 USD', mascotas: 'si' },
  '131603': { etiqueta: 'PROP-131603-TORRE-ZAFIRO', precio: '160.000 USD', mascotas: 'no' },
};

/** Cada clave de `sinConfirmar`, con lo que NO puede decir lo que ve el cliente (texto normalizado: sin tildes, en minúsculas). */
const PROHIBIDO_SI_SIN_CONFIRMAR: Record<string, RegExp> = {
  piso: /\b(22 ?b|piso 18|piso 22)\b/,
  zona: /\b(calacoto|zona sur|aranjuez)\b/,
  parqueoIncluido: /\bincluid[oa]s?\b/,
  modalidadParqueos: /por separado|\bincluid[oa]s?\b|se adquieren/,
  monedaDelPrecio: /referencia|equivale|al cambio/,
  demanda: /alta demanda/,
  alcanceVidrios: /renovacion de (los )?vidrios/,
  monedaExpensas: /(mantenimiento|expensas)\W+(bs|usd|\$us)/,
};

const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const visible = (p: Propiedad): string => norm([p.nombre, p.tipo, p.zona, p.precio, ...p.resumen, p.detalle, ...p.alias, ...p.zonas].join('\n'));
const cadenas = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(cadenas) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(cadenas) : []);
const PROHIBIDAS = new RegExp((DATOS['frasesProhibidasVoz'] as string[]).join('|'));

describe('shady-curi · datos del tenant', () => {
  it('el lector común carga exactamente las claves declaradas, en orden', () => {
    expect(Object.keys(DATOS)).toEqual(CLAVES);
  });
  it('9 propiedades con ID único, iguales a los de la guía', () => {
    const ids = CATALOGO.map((p) => p.id);
    expect(ids).toHaveLength(9);
    expect([...ids].sort()).toEqual(Object.keys(FICHAS).sort());
  });
  it('11 etiquetas idénticas a la guía §5.1', () => {
    const todas = [...CATALOGO.map((p) => p.etiqueta), ESPECIALES.sinDefinir, ESPECIALES.otraBusqueda];
    expect(todas.sort()).toEqual([...Object.values(FICHAS).map((f) => f.etiqueta), 'PROP-SIN-DEFINIR', 'PROP-OTRA-BUSQUEDA'].sort());
    for (const p of CATALOGO) expect(p.etiqueta, p.id).toBe(FICHAS[p.id]!.etiqueta);
  });
  it('6 etapas de la guía §5.2, con la 5 como 05_DERIVADO_SHADY', () => {
    expect(ESPECIALES.etapas.map((e) => e.codigo)).toEqual(['01_NUEVO_CONTACTO', '02_FICHA_ENVIADA', '03_EN_CONVERSACION', '04_INTERES_VISITA', '05_DERIVADO_SHADY', '06_EN_PAUSA_OTRO_PERFIL']);
    expect(ARMADO.crm.alCrear.etapaInicial).toBe(ESPECIALES.etapas[0]!.codigo);
  });
  it('precio y mascotas de cada ficha PDF; el precio aparece en el resumen', () => {
    for (const p of CATALOGO) {
      expect(p.precio, p.id).toBe(FICHAS[p.id]!.precio);
      expect(p.mascotas, p.id).toBe(FICHAS[p.id]!.mascotas);
      expect(p.precioAConsultar, p.id).toBe(p.id === '128972');
      expect(p.resumen.join(' '), p.id).toContain(p.precio);
    }
  });
  it('forma de cada propiedad: resumen de 3 a 5 datos, detalle de hasta 1900 y archivo por ID', () => {
    for (const p of CATALOGO) {
      expect(p.resumen.length, p.id).toBeGreaterThanOrEqual(3);
      expect(p.resumen.length, p.id).toBeLessThanOrEqual(5);
      expect(p.detalle.length, p.id).toBeLessThanOrEqual(1900);
      expect(p.archivo).toBe(`Ficha-${p.id}.pdf`);
      expect(p.alias.length, p.id).toBeGreaterThan(0);
      // Sin zona confirmada no hay zona de reconocimiento: se la reconoce por su nombre.
      if (!p.sinConfirmar.includes('zona')) expect(p.zonas.length, p.id).toBeGreaterThan(0);
    }
  });
  it('zonas y alias compartidos que obligan a desambiguar', () => {
    const conZona = (z: string) => CATALOGO.filter((p) => p.zonas.includes(z)).map((p) => p.id).sort();
    expect(conZona('calacoto')).toEqual(['131603', '133008']);
    expect(conZona('aranjuez')).toEqual(['127784', '130904']);
    expect(CATALOGO.filter((p) => p.alias.includes('sequoia')).map((p) => p.id).sort()).toEqual(['117635', '130904']);
  });
  it('ningún dato de sinConfirmar aparece en nombre, zona, precio, resumen, detalle, alias ni zonas', () => {
    for (const p of CATALOGO) {
      for (const k of p.sinConfirmar) {
        const re = PROHIBIDO_SI_SIN_CONFIRMAR[k];
        expect(re, `clave sin regla: ${k}`).toBeDefined();
        expect(visible(p), `${p.id} ${k}`).not.toMatch(re!);
      }
    }
  });
  it('control: las reglas de sinConfirmar sí reconocen la redacción de la guía', () => {
    const deLaGuia: Record<string, string> = {
      piso: 'Green Tower, piso 22B', zona: 'Calacoto / Zona Sur', parqueoIncluido: 'Parqueo y bauleras incluidos', modalidadParqueos: 'se adquieren por separado',
      monedaDelPrecio: 'referencia en ficha: 84.770 USD', demanda: 'alta demanda', alcanceVidrios: 'renovación de vidrios', monedaExpensas: 'Mantenimiento: Bs 770',
    };
    expect(Object.keys(deLaGuia).sort()).toEqual(Object.keys(PROHIBIDO_SI_SIN_CONFIRMAR).sort());
    for (const [k, t] of Object.entries(deLaGuia)) expect(norm(t), k).toMatch(PROHIBIDO_SI_SIN_CONFIRMAR[k]!);
  });
  it('sin teléfonos, correos, enlaces ni corridas de 7 o más dígitos en los dos archivos', () => {
    for (const t of [...cadenas(DATOS), ...cadenas(ARMADO)]) {
      expect(t).not.toMatch(/\d{7,}/);
      expect(t).not.toMatch(/[\w.]+@[\w.]+|https?:\/\/|wa\.me/);
    }
    for (const t of cadenas(DATOS)) expect(motivoDeTextoProhibido(t), t.slice(0, 40)).toBe('');
  });
  it('ningún texto, propiedad ni instrucción trae una frase de promesa', () => {
    const resto = Object.fromEntries(Object.entries(DATOS).filter(([k]) => k !== 'frasesProhibidasVoz'));
    for (const t of [...cadenas(resto), ...cadenas(ARMADO.configBase)]) expect(norm(t), t.slice(0, 60)).not.toMatch(PROHIBIDAS);
  });
  it('control: las frases prohibidas reconocen las de la guía y dejan pasar la de derivación', () => {
    for (const t of ['En breve Shady Curi se pondrá en contacto', 'lo consultaré con Shady', 'le confirmará a la brevedad', 'su visita quedó agendada', 'le llamaremos', 'Shady lo contacta enseguida', 'le confirmará el horario']) expect(norm(t), t).toMatch(PROHIBIDAS);
    expect(norm('Shady Curi confirma la visita directamente con usted; puede escribirle aquí.')).not.toMatch(PROHIBIDAS);
  });
  it('marcadores del armado, plantilla sin aprobar y mapa del miniCRM válido', () => {
    for (const c of ['phoneNumberIdEsperado', 'numeroRecepcion', 'telefonosDePrueba', 'planillaProspectosId', 'anfitrionesDeFichas']) expect(ARMADO.configBase[c], c).toBe(`REEMPLAZAR_${c.toUpperCase()}_SHADY_CURI`);
    expect(ARMADO.configBase['plantillaAvisoRecepcionEstado']).toBe('PENDING');
    // Envío por el relé: la ficha sale por id de medio de Meta; un marcador por ítem mientras no se suban.
    const fichas = JSON.parse(ARMADO.configBase['fichasPdf']!) as Record<string, string>;
    const ids = (DATOS['catalogo'] as { id: string }[]).map((p) => p.id);
    expect(fichas).toEqual(Object.fromEntries(ids.map((id) => [id, `REEMPLAZAR_IDMEDIO_FICHA_${id}_SHADY_CURI`])));
    expect((DATOS['marcaParaNegacion'] as { marca: string }).marca).toMatch(/^[a-z0-9]{2,40}$/);
    expect((DATOS['botonDerivacion'] as { texto: string }).texto.length).toBeLessThanOrEqual(20);
    // Quien atiende: sin su nombre no se bloquea la suplantación.
    expect((DATOS['botonDerivacion'] as { nombre: string }).nombre).toBe('Shady Curi');
    expect(validarMapaCrm(ARMADO.crm)).toEqual([]);
  });
  it('el aviso a quien atiende trae los marcadores de la guía §5.4 y hay un motivo para cada derivación', () => {
    const aviso = (DATOS['textos'] as { aviso: string }).aviso;
    for (const m of ['NOMBRE', 'TELEFONO', 'PROPIEDAD', 'ID', 'ETIQUETA', 'ETAPA', 'INTERES', 'DISPONIBILIDAD', 'RESUMEN']) expect(aviso).toContain(`{${m}}`);
    expect(Object.keys(DATOS['motivosAviso'] as object).sort()).toEqual(['dato_no_figura', 'negociacion', 'otra_busqueda', 'pide_asesor', 'precio', 'uso_extendido', 'visita']);
  });
  it('control: la voz rechaza tuteo y voseo y deja pasar el usted', () => {
    for (const t of ['¿Quieres verla?', 'Te la envío', 'Tu consulta', '¿Podés venir?', 'Contame más', 'Dime cuándo']) expect(norm(t), t).toMatch(PROHIBIDAS);
    for (const t of ['¿Quiere verla?', 'Con gusto le comparto estas propiedades.', 'Cuénteme qué busca; dígame su zona.', '¿Podría visitarla el jueves?']) expect(norm(t), t).not.toMatch(PROHIBIDAS);
  });
  it('el borrador de la batería: ids únicos, expresiones que compilan y las 9 propiedades', () => {
    const bateria = JSON.parse(readFileSync(join(RAIZ, 'admin/pruebas/tenants/shady-curi/bateria-casos.json'), 'utf8')) as {
      recorridos: { id: string; turnos: { debe?: { re: string }[]; noDebe?: { re: string }[] }[] }[];
    };
    const ids = bateria.recorridos.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(20);
    for (const id of Object.keys(FICHAS)) expect(ids).toContain(`propiedad-${id}`);
    for (const r of bateria.recorridos) for (const t of r.turnos) for (const e of [...(t.debe ?? []), ...(t.noDebe ?? [])]) expect(() => new RegExp(e.re, 'iu'), `${r.id} ${e.re}`).not.toThrow();
  });
});
