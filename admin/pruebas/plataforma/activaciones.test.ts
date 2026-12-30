/**
 * El panel «Activaciones» de la cuenta de un negocio: se prueba negando (lo que NO es el valor exacto queda apagado, y
 * nada sensible de la ficha sale a la pantalla) y cotejando contra las funciones reales del servidor. Sin emulador.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAMPOS_CON_INTERRUPTOR } from '../../functions/src/central/campos-del-asistente';
import { datosDelAsistenteParaElFlujo } from '../../functions/src/central/asistente/datosAsistente';
import {
  CAMPOS_DE_CONSOLA, CAMPOS_DE_TEXTO, datosDeConsolaParaElFlujo, huellaDeTexto,
} from '../../functions/src/central/asistente/datosDeConsola';
import { Activaciones } from '../../web/src/plataforma/componentes/Activaciones';
import { activacionesDeFicha, type Activacion } from '../../web/src/plataforma/lib/activaciones';

const aqui = dirname(fileURLToPath(import.meta.url));
const desdeWeb = createRequire(join(aqui, '..', '..', 'web', 'package.json'));
const { createElement } = desdeWeb('react') as { createElement: (c: unknown, p: unknown) => unknown };
const { renderToStaticMarkup } = desdeWeb('react-dom/server') as { renderToStaticMarkup: (e: unknown) => string };

const filas = (ficha: unknown): Record<string, Activacion> =>
  Object.fromEntries(activacionesDeFicha(ficha).flatMap((g) => g.filas.map((f) => [`${g.id}.${f.id}`, f])));
const estado = (ficha: unknown, id: string) => filas(ficha)[id]?.estado;

const TODO = {
  estado: 'activo', consolaConversaciones: 'nueva', guardarMedios: true, personaPuedeEscribir: true,
  personaPuedeEnviarMedios: true, personaPuedeRetomar: true, pausaAutomaticaPorPersona: true,
};
const BANDERAS = ['guardarMedios', 'escribir', 'adjuntos', 'retomar', 'pausa'].map((b) => `conversaciones.${b}`);
const TEXTO = 'Gracias por escribirnos.';

describe('activacionesDeFicha: conversaciones', () => {
  it('con los valores exactos, todo encendido', () => {
    for (const id of [...BANDERAS, 'conversaciones.consolaNueva', 'conversaciones.rafagas']) expect(estado(TODO, id), id).toBe('encendido');
  });

  it('negando: "true", 1, ausente o una ficha ilegible quedan apagados', () => {
    for (const malo of ['true', 1, undefined, null, {}, 'si']) {
      const ficha = {
        consolaConversaciones: malo, guardarMedios: malo, personaPuedeEscribir: malo,
        personaPuedeEnviarMedios: malo, personaPuedeRetomar: malo, pausaAutomaticaPorPersona: malo,
      };
      for (const id of [...BANDERAS, 'conversaciones.consolaNueva']) expect(estado(ficha, id), `${id} ${String(malo)}`).toBe('apagado');
    }
    for (const ilegible of [null, undefined, 'x', 7, []]) {
      for (const id of BANDERAS) expect(estado(ilegible, id)).toBe('apagado');
    }
  });

  it('negando: marcado pero sin su requisito no figura encendido', () => {
    const sinNueva = { ...TODO, consolaConversaciones: undefined };
    for (const b of ['escribir', 'adjuntos', 'retomar', 'pausa']) expect(estado(sinNueva, `conversaciones.${b}`)).toBe('apagado');
    const sinEscribir = { ...TODO, personaPuedeEscribir: false };
    for (const b of ['adjuntos', 'retomar', 'pausa']) {
      expect(filas(sinEscribir)[`conversaciones.${b}`]).toMatchObject({ estado: 'apagado' });
      expect(filas(sinEscribir)[`conversaciones.${b}`]?.detalle).toContain('no opera');
    }
  });

  it('negando: las ráfagas solo se apagan con true exacto', () => {
    expect(estado({ rafagaApagada: true }, 'conversaciones.rafagas')).toBe('apagado');
    expect(estado({ rafagaApagada: 'true' }, 'conversaciones.rafagas')).toBe('encendido');
  });
});

describe('activacionesDeFicha: textos del asistente, cotejado con el servidor', () => {
  const PRUEBA = '59100000000';
  const db = { doc: () => ({ get: () => Promise.resolve({ get: () => ({ nombreNegocio: 'Negocio de ejemplo' }) }) }) } as never;
  const casos: Record<string, unknown>[] = [
    { activo: true, vigente: 3 },
    { activo: true, vigente: 3, borrador: 4 },
    { activo: true, borrador: 4 },
    { activo: 'true', vigente: 3 },
    { activo: 1, vigente: 3 },
    { activo: true, vigente: '3' },
    { activo: false, vigente: 3 },
    {},
  ];
  it('el estado coincide con lo que entrega el servidor a un teléfono cualquiera y a uno de prueba', async () => {
    for (const caso of casos) {
      const ficha = { datosAsistente: { ...caso, telefonosDePrueba: [PRUEBA] } };
      const aTodos = await datosDelAsistenteParaElFlujo(db, 't', ficha, null);
      const aPrueba = await datosDelAsistenteParaElFlujo(db, 't', ficha, PRUEBA);
      const esperado = aTodos.datosDelAsistente ? 'encendido' : aPrueba.datosDelAsistente ? 'prueba' : 'apagado';
      expect(estado(ficha, 'asistente.textos'), JSON.stringify(caso)).toBe(esperado);
    }
  });

  it('dice la versión vigente y si hay borrador', () => {
    expect(filas({ datosAsistente: { activo: true, vigente: 3, borrador: null } })['asistente.textos']?.detalle)
      .toBe('Versión vigente: 3. Sin borrador.');
    expect(filas({ datosAsistente: { activo: true, vigente: 3, borrador: 4 } })['asistente.textos']?.detalle)
      .toContain('borrador (versión 4)');
  });
});

describe('activacionesDeFicha: datos de Configuración, cotejado con el servidor', () => {
  it('las listas son las del servidor', () => {
    expect([...(CAMPOS_CON_INTERRUPTOR['venta-digital'] ?? [])].sort()).toEqual([...CAMPOS_DE_CONSOLA].sort());
    const ficha = { datosAsistente: { consola: { campos: [...CAMPOS_DE_CONSOLA] } } };
    const sinAprobar = CAMPOS_DE_CONSOLA.filter((c) => estado(ficha, `configuracion.${c}`) === 'apagado');
    expect(sinAprobar.sort()).toEqual([...CAMPOS_DE_TEXTO, 'mensajes'].sort());
  });

  it('las respuestas fijas: encendidas con al menos una aprobada, y dice cuántas', () => {
    const con = (campos: string[], aprobados: Record<string, unknown>) => ({ datosAsistente: { consola: { campos, aprobados } } });
    const huella = huellaDeTexto(TEXTO);
    expect(estado(con(['mensajes'], { imagen: huella }), 'configuracion.mensajes')).toBe('encendido');
    expect(filas(con(['mensajes'], { imagen: huella, documento: huella }))['configuracion.mensajes']?.detalle).toContain('2 de 8');
    for (const f of [con([], { imagen: huella }), con(['mensajes'], { imagen: 'x' }), con(['mensajes'], { mensajeCierre: huella })]) {
      expect(estado(f, 'configuracion.mensajes')).toBe('apagado');
    }
  });

  it('soloPrueba: solo false o la ausencia abren a todos, igual que el servidor', () => {
    for (const soloPrueba of [undefined, false, true, 'false', 0, null]) {
      const ficha = { datosAsistente: { consola: { campos: ['tratamiento'], ...(soloPrueba === undefined ? {} : { soloPrueba }) } } };
      const viaja = datosDeConsolaParaElFlujo(ficha, { tratamiento: 'tu' }, null).datosDeConsola !== undefined;
      expect(estado(ficha, 'configuracion.tratamiento'), String(soloPrueba)).toBe(viaja ? 'encendido' : 'prueba');
    }
  });

  it('un mensaje necesita texto aprobado; una huella mal formada no cuenta', () => {
    const con = (aprobado: unknown) =>
      ({ datosAsistente: { consola: { campos: ['mensajeCierre'], aprobados: { mensajeCierre: aprobado } } } });
    expect(estado(con(huellaDeTexto(TEXTO)), 'configuracion.mensajeCierre')).toBe('encendido');
    for (const malo of [undefined, '', true, TEXTO]) expect(estado(con(malo), 'configuracion.mensajeCierre')).toBe('apagado');
  });

  it('negando: sin lista de campos, ningún dato figura encendido', () => {
    for (const campos of [undefined, 'horario', { horario: true }, null]) {
      for (const c of CAMPOS_DE_CONSOLA) expect(estado({ datosAsistente: { consola: { campos } } }, `configuracion.${c}`)).toBe('apagado');
    }
  });
});

describe('activacionesDeFicha: consola del negocio y módulos', () => {
  it('lo oculto figura apagado; una lista ilegible no oculta nada (como en la consola)', () => {
    expect(estado({ consolaOculta: ['pagar'] }, 'consola.pagar')).toBe('apagado');
    expect(estado({ consolaOculta: ['pagar'] }, 'consola.hoy')).toBe('encendido');
    expect(estado({ consolaOculta: 'pagar' }, 'consola.pagar')).toBe('encendido');
  });

  it('negando: sin lista de módulos, ninguno figura encendido', () => {
    for (const modulos of [undefined, 'productos', { productos: true }]) expect(estado({ modulos }, 'modulos.productos')).toBe('apagado');
    expect(estado({ modulos: ['productos'] }, 'modulos.productos')).toBe('encendido');
    expect(estado({ modulos: ['productos'] }, 'modulos.agenda')).toBe('apagado');
  });
});

describe('Activaciones (pantalla)', () => {
  const ficha = {
    ...TODO, nombre: 'NOMBRE-DEL-NEGOCIO', telefono: '59100000000',
    datosAsistente: {
      activo: true, vigente: 3, telefonosDePrueba: ['59100000000'],
      consola: { campos: ['mensajeCierre'], soloPrueba: true, aprobados: { mensajeCierre: huellaDeTexto(TEXTO) } },
      textoSuelto: TEXTO,
    },
  };
  const dibujar = (f: unknown) => renderToStaticMarkup(createElement(Activaciones, { ficha: f }));

  it('muestra los tres estados y cómo se cambian, sin botones ni datos del comercio', () => {
    const html = dibujar(ficha);
    for (const texto of ['Encendido', 'Apagado', 'Solo teléfonos de prueba', 'respaldo y aprobación']) expect(html).toContain(texto);
    expect(html).not.toMatch(/<(button|input|select|form)\b/);
    for (const secreto of ['59100000000', huellaDeTexto(TEXTO), TEXTO, 'NOMBRE-DEL-NEGOCIO', 'datosAsistente', 'personaPuede']) {
      expect(html).not.toContain(secreto);
    }
  });

  it('una ficha ausente se dibuja igual, y un negocio no activo lo avisa', () => {
    expect(dibujar(null)).toContain('Apagado');
    expect(dibujar({ ...TODO, estado: 'suspendido' })).toContain('no está activo');
    expect(dibujar(TODO)).not.toContain('no está activo');
  });

  it('vive en la cuenta del negocio, que es solo del propietario', () => {
    const leer = (r: string) => readFileSync(join(aqui, '..', '..', 'web', 'src', r), 'utf8');
    expect(leer('plataforma/paginas/CuentaNegocio.tsx')).toContain('<Activaciones ficha={ficha} />');
    expect(leer('App.tsx')).toMatch(/requiere="propietario"[^\n]*<CuentaNegocio/);
  });
});
