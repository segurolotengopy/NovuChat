/**
 * RANGO CON EL PRECIO DE OTRA PIEZA (conversación real del 20/12/2026, Claude Haiku). Ante «Que sistemas operativos tienen?» salió «• LG NanoCell (43", 50", 55" y 85"): webOS, rápido y con control remoto
 * LG Magic (Bs 180 a Bs 15.840 según tamaño).»: Bs 180 es el precio del control remoto, no el del LG NanoCell más barato. El filtro de importes solo miraba que cada extremo fuera un precio del catálogo.
 * Pieza común (`rxSinRangosDeOtraFamilia`, módulo venta-digital, dentro de `vxRedaccionLibre`): un rango cuyos extremos son precios de piezas de familias distintas (categoría y primera palabra del nombre)
 * pierde su paréntesis, o su oración si no va entre paréntesis; lo demás sale igual. Catálogo de PRUEBA (no es el real), con un precio compartido por un televisor y un aire.
 * 0 mensajes por conversación agregados: el turno sigue siendo un solo mensaje, sin aviso.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BETO, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

const PIEZAS = [
  { id: 'tv-lg-43', nombre: 'Televisor LG NanoCell 43" 4K UHD AI NU80', area: 'Televisores', precio: 3300 },
  { id: 'tv-lg-50', nombre: 'Televisor LG NanoCell 50" 4K UHD', area: 'Televisores', precio: 3840 },
  { id: 'tv-lg-55', nombre: 'Televisor LG NanoCell 55" 4K UHD', area: 'Televisores', precio: 4920 },
  { id: 'tv-lg-85', nombre: 'Televisor LG NanoCell 85" 4K UHD', area: 'Televisores', precio: 15840 },
  { id: 'tv-samsung-32', nombre: 'Televisor Samsung 32" H5000F', area: 'Televisores', precio: 1980 },
  { id: 'tv-tcl-65', nombre: 'Televisor TCL 65" 4K Google TV', area: 'Televisores', precio: 7440 },
  { id: 'tv-xiaomi-75', nombre: 'Televisor Xiaomi QLED 75" 4K', area: 'Televisores', precio: 9480 },
  { id: 'tv-xiaomi-85', nombre: 'Televisor Xiaomi Mini LED 85" 4K 144 Hz', area: 'Televisores', precio: 16200 },
  { id: 'ctl-lg-magic', nombre: 'Control remoto LG Magic', area: 'Televisores', precio: 180 },
  { id: 'tcl-12-onoff', nombre: 'Aire acondicionado TCL 12.000 BTU On/Off', area: 'Aires acondicionados', precio: 3300 },
  { id: 'tcl-12-inv', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter', area: 'Aires acondicionados', precio: 4200 },
  { id: 'tcl-18', nombre: 'Aire acondicionado TCL 18.000 BTU On/Off', area: 'Aires acondicionados', precio: 4920 },
  { id: 'tcl-24', nombre: 'Aire acondicionado TCL 24.000 BTU On/Off', area: 'Aires acondicionados', precio: 6120 },
].map((p) => ({ ...p, descripcion: 'Equipo nuevo.', moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));

const LINEA_LG = '• LG NanoCell (43", 50", 55" y 85"): webOS, rápido y con control remoto LG Magic';
const OTRAS = ['• Samsung 32" H5000F: Smart TV con sus aplicaciones (Bs 1.980).', '• TCL 65" 4K: Google TV (Bs 7.440).', '• Xiaomi QLED 75" 4K: Google TV (Bs 9.480).', '• Xiaomi Mini LED 85" 4K 144 Hz: Google TV (Bs 16.200).', 'Todas tienen garantía de 24 meses.'];
// El texto real de Haiku del 20/12/2026, tal cual salió.
const REAL = `¡Hola! Te cuento los sistemas operativos de nuestras smart TV 😊\n\n${LINEA_LG} (Bs 180 a Bs 15.840 según tamaño).\n${OTRAS.slice(0, 4).join('\n')}\n\n${OTRAS[4]}\n\n¿Qué tamaño y presupuesto tienes en mente para asesorarte mejor?`;

type Quien = 'prueba' | 'fuera';
function turno(dice: string, q: string, quien: Quien) {
  const m = crear({ catalogo: catalogoOk({}, PIEZAS), modeloDice: modelo(dice), telefonosDePrueba: quien === 'prueba' ? `${ANA},${BETO}` : BETO, base: { textoLibreParaTodos: 'true' } });
  const t = hablar(m, ANA, mTexto(q));
  return { n: t.mensajes.length, avisos: t.avisos.length, txt: textos(t).join('\n---\n') };
}

describe('un rango con el precio de otra pieza no sale (textoLibreParaTodos=true, el valor de producción)', () => {
  for (const quien of ['prueba', 'fuera'] as Quien[]) {
    it(`afirma · ${quien}: el texto real de Haiku sale sin «(Bs 180 a Bs 15.840 …)»; la línea de LG queda con su sistema operativo y las demás salen iguales, en un solo mensaje`, () => {
      const r = turno(REAL, 'Que sistemas operativos tienen?', quien);
      expect(r.n).toBe(1);
      expect(r.avisos).toBe(0);
      expect(r.txt).not.toMatch(/Bs 180\b/);
      expect(r.txt).not.toContain('Bs 15.840');
      expect(r.txt).toContain(`${LINEA_LG}.\n`);
      for (const o of OTRAS) expect(r.txt).toContain(o);
    });
    it(`afirma · ${quien}: sin paréntesis se va SOLO la oración del rango`, () => {
      const r = turno('Los LG NanoCell traen webOS. Van de Bs 180 a Bs 15.840 según tamaño. Todos tienen garantía de 24 meses.', 'Que sistema tienen los LG?', quien);
      expect(r.n).toBe(1);
      expect(r.txt).toContain('Los LG NanoCell traen webOS. Todos tienen garantía de 24 meses.');
      expect(r.txt).not.toMatch(/Bs 180\b/);
    });
    it(`niega · ${quien}: el rango legítimo de los aires (con un extremo que también es el precio de un televisor) sale entero`, () => {
      const dice = 'Los aires TCL de 12.000 a 24.000 BTU van de Bs 3.300 a Bs 6.120 según la capacidad. Todos son frío/calor.';
      expect(turno(dice, 'Cuanto cuestan los aires TCL?', quien).txt).toContain(dice);
    });
    it(`niega · ${quien}: el rango legítimo de los LG NanoCell sale entero`, () => {
      const dice = 'Los LG NanoCell traen webOS y van de Bs 3.300 a Bs 15.840 según tamaño.';
      expect(turno(dice, 'Que sistema tienen los LG?', quien).txt).toContain(dice);
    });
    it(`niega · ${quien}: el control remoto con SU precio, fuera de un rango, sale entero`, () => {
      const dice = 'Los LG NanoCell traen webOS y se usan con el Control remoto LG Magic, que cuesta Bs 180.';
      expect(turno(dice, 'Que sistema tienen los LG?', quien).txt).toContain(dice);
    });
  }
});
