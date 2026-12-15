/**
 * PR-C2 «Módulos según la variante» (14/12/2026): lo que Configuración del módulo, Catálogo, Campañas e Inventario
 * dicen y pintan según lo que el asistente del comercio usa (`campos-del-asistente.ts`). Suite PURA (sin emulador).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { camposVisibles, IDS_CAMPOS } from '../../functions/src/central/campos-del-asistente';
import { bloquesVisibles } from '../../web/src/central/componentes/bloquesDeConfiguracion';
import {
  avisosDeCatalogo, catalogoExternoActivo, textoPrecioVacio,
} from '../../web/src/modulos/productos/avisosDeCatalogo';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'src');
const leer = (r: string) => readFileSync(join(WEB, r), 'utf8');
const TODOS = new Set(IDS_CAMPOS);

describe('bloquesVisibles: la seña y el envío solo con el asistente que los lee', () => {
  it('reservas-con-agente: seña sí, envío no', () => {
    const v = camposVisibles(['reservas-con-agente']);
    expect(bloquesVisibles('agendamiento', v)).toEqual(['senaImporte', 'senaMinutosRetencion']);
    expect(bloquesVisibles('venta', v)).toEqual([]);
  });
  it('agenda-minima: la seña no se pinta (negativa)', () => {
    expect(bloquesVisibles('agendamiento', camposVisibles(['agenda-minima']))).toEqual([]);
  });
  it('venta-digital: el bloque de venta queda vacío (negativa)', () => {
    expect(bloquesVisibles('venta', camposVisibles(['venta-digital']))).toEqual([]);
  });
  it('venta-con-agente: envío y flota sí', () => {
    expect(bloquesVisibles('venta', camposVisibles(['venta-con-agente']))).toEqual(['costoDelivery', 'recargoFlota']);
  });
  it('mientras carga (null) o con un bloque desconocido: nada', () => {
    expect(bloquesVisibles('venta', null)).toEqual([]);
    expect(bloquesVisibles('inventado', TODOS)).toEqual([]);
  });
  it('el propietario (todos los campos) ve todo', () => {
    expect(bloquesVisibles('agendamiento', TODOS)).toHaveLength(2);
    expect(bloquesVisibles('venta', TODOS)).toHaveLength(2);
  });
});

describe('Catálogo: avisos y duración', () => {
  it('tienda en línea: exige activo === true, una moneda válida Y el catálogo web encendido', () => {
    const ok = { catalogoExterno: { activo: true, monedas: ['BOB'] } };
    expect(catalogoExternoActivo(ok, true)).toBe(true);
    expect(catalogoExternoActivo(ok, false)).toBe(false);
    expect(catalogoExternoActivo({ catalogoExterno: { activo: false, monedas: ['BOB'] } }, true)).toBe(false);
    expect(catalogoExternoActivo({ catalogoExterno: { activo: true } }, true)).toBe(false);
    expect(catalogoExternoActivo({ catalogoExterno: { activo: true, monedas: ['EUR'] } }, true)).toBe(false);
    expect(catalogoExternoActivo(null, true)).toBe(false);
    expect(catalogoExternoActivo('x', true)).toBe(false);
  });
  it('Catálogo exige el módulo y la bandera del comercio, como el servidor', () => {
    const c = leer('modulos/productos/Catalogo.tsx');
    expect(c).toContain('catalogoExternoActivo(configPedidos, conVenta && webEncendido)');
    expect(c).toContain("setWebEncendido(d.get('catalogoWebActivo') === true)");
  });
  it('aviso «no ofrece desde esta lista» con una variante que no lee catálogo; no con una que sí', () => {
    expect(avisosDeCatalogo(camposVisibles(['agenda-minima']), false, true).sinUso).toBe(true);
    expect(avisosDeCatalogo(camposVisibles(['venta-minima']), false, false).sinUso).toBe(false);
  });
  it('el propietario no recibe el aviso de «sin uso»', () => {
    expect(avisosDeCatalogo(TODOS, false, true).sinUso).toBe(false);
  });
  it('mientras carga: sin aviso de uso y sin duración', () => {
    expect(avisosDeCatalogo(null, false, true)).toEqual({ sinUso: false, tiendaEnLinea: false, duracion: false });
  });
  it('la duración está oculta a todo comercio y solo la ve el propietario con agenda', () => {
    for (const v of ['reservas-con-agente', 'agenda-minima', 'venta-con-agente'] as const) {
      expect(avisosDeCatalogo(camposVisibles([v]), false, true).duracion).toBe(false);
    }
    expect(avisosDeCatalogo(TODOS, false, true).duracion).toBe(true);
    expect(avisosDeCatalogo(TODOS, false, false).duracion).toBe(false);
  });
  it('texto del precio vacío: dos variantes y nunca promete lo que el asistente no hace', () => {
    expect(textoPrecioVacio({ conAgenda: true, usaLista: true, conCatalogoWeb: true }))
      .toBe('Si lo deja vacío, el asistente dice que el precio se da en consulta. No ponga cero: cero significa gratis.');
    const venta = textoPrecioVacio({ conAgenda: false, usaLista: true, conCatalogoWeb: true });
    expect(venta).toContain('no ofrece este producto y no aparece en su catálogo web');
    expect(textoPrecioVacio({ conAgenda: false, usaLista: true, conCatalogoWeb: false })).not.toContain('catálogo web');
    expect(textoPrecioVacio({ conAgenda: true, usaLista: false, conCatalogoWeb: true }))
      .toBe('No ponga cero: cero significa gratis.');
  });
});

describe('guardas de fuente', () => {
  const fuentes = ['modulos/productos/Catalogo.tsx', 'modulos/productos/avisosDeCatalogo.ts',
    'modulos/campanas/Campanas.tsx', 'modulos/inventario/Inventario.tsx', 'central/componentes/ConfiguracionModulo.tsx'];
  it('las frases viejas ya no están', () => {
    const todo = fuentes.map(leer).join('\n').replace(/\s+/g, ' ');
    for (const f of ['Se sigue ofreciendo por chat', 'Lo que el asistente descuenta cuando vende', 'NovuChat no guarda la imagen']) {
      expect(todo).not.toContain(f);
    }
  });
  it('Catálogo no escribe la duración con la duración oculta', () => {
    const c = leer('modulos/productos/Catalogo.tsx');
    expect(c).not.toMatch(/conAgenda \? \{ duracionMin/);
    expect(c).toContain('conDuracion ? { duracionMin');
  });
  it('Campañas dice la respuesta directa solo con su campo', () => {
    const c = leer('modulos/campanas/Campanas.tsx');
    expect(c).toContain("visibles.has('campanaRespuestaDirecta')");
    expect(c).not.toMatch(/\n\s+responde directo a lo que vino a buscar\./);
  });
  it('ConfiguracionModulo pinta y guarda solo los campos visibles', () => {
    const c = leer('central/componentes/ConfiguracionModulo.tsx');
    expect(c).toContain('bloquesVisibles(vertical, visibles)');
    expect(c).toContain('for (const c of camposAPintar)');
    expect(c).not.toContain('for (const c of definicion.campos)');
  });
  it('ninguna pantalla decide por un id de módulo con .includes', () => {
    for (const f of fuentes) expect(leer(f)).not.toMatch(/modulos\.includes\(/);
  });
});
