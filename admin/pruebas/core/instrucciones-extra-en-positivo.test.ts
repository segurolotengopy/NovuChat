import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * B3, bloque 4 (encargo del 07/12/2026; regla de Andres del 01/12: el asistente dice lo que SÍ se puede y los
 * límites quedan como reglas internas). Las `instruccionesExtra` de los datos de cada tenant
 * (`admin/scripts/datos/<tenant>/config-base.json`) no llevan órdenes en negativo escritas en mayúsculas
 * («NO …», «NUNCA …»): un límite se escribe diciendo lo que el asistente sí hace. Las minúsculas («no tú»)
 * no se rechazan aquí: esta regla apunta a las órdenes gritadas, que el modelo tiende a repetir al cliente.
 *
 * `EXCEPCIONES` declara, con dueño y fecha, un tenant cuyos datos todavía no se limpiaron; una excepción que
 * ya no hace falta también falla, para que la lista no se pudra. Al 14/12/2026 está vacía: el único hallazgo
 * (CEAMI, bloque 5) se reescribió con el botón de Andres.
 */

const RAIZ = join(__dirname, '..', '..', 'scripts', 'datos');

/** Una orden en negativo en mayúsculas: «NO» o «NUNCA» como palabra completa. */
export const ORDEN_EN_NEGATIVO = /(?<![\p{L}\p{N}])(?:NO|NUNCA)(?![\p{L}\p{N}])/u;

type Excepcion = { tenant: string; duenio: string; fecha: string; porque: string };
const EXCEPCIONES: Excepcion[] = [];

/** Todas las cadenas bajo una clave `instruccionesExtra`, en cualquier nivel del JSON. */
export function instruccionesExtraDe(datos: unknown): string[] {
  const salida: string[] = [];
  const recorrer = (v: unknown, dentro: boolean): void => {
    if (typeof v === 'string') {
      if (dentro) salida.push(v);
    } else if (Array.isArray(v)) {
      v.forEach((x) => recorrer(x, dentro));
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) recorrer(x, dentro || k === 'instruccionesExtra');
    }
  };
  recorrer(datos, false);
  return salida;
}

export function hallazgosDe(datos: unknown): string[] {
  return instruccionesExtraDe(datos)
    .flatMap((t) => t.split(/(?<=[.!?:])\s+|\n/))
    .filter((frase) => ORDEN_EN_NEGATIVO.test(frase));
}

const tenants = readdirSync(RAIZ, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(RAIZ, d.name, 'config-base.json')))
  .map((d) => d.name)
  .sort();

describe('instruccionesExtra de los tenants: sin órdenes en negativo en mayúsculas (B3, bloque 4)', () => {
  it('hay datos que recorrer (la prueba no pasa en vacío)', () => {
    expect(tenants.length).toBeGreaterThan(0);
    expect(tenants).toContain('ceami-demo');
    const ceami = JSON.parse(readFileSync(join(RAIZ, 'ceami-demo', 'config-base.json'), 'utf8'));
    expect(instruccionesExtraDe(ceami).length, 'CEAMI tiene que seguir teniendo instruccionesExtra que recorrer').toBeGreaterThan(0);
  });

  for (const tenant of tenants) {
    it(`${tenant}: sus instruccionesExtra dicen lo que sí se hace`, () => {
      const datos = JSON.parse(readFileSync(join(RAIZ, tenant, 'config-base.json'), 'utf8'));
      const hallazgos = hallazgosDe(datos);
      const excepcion = EXCEPCIONES.find((e) => e.tenant === tenant);
      if (excepcion) {
        expect(hallazgos.length, `${tenant}: la excepción ya no hace falta; quítela de EXCEPCIONES`).toBeGreaterThan(0);
      } else {
        expect(hallazgos, `${tenant}: reescriba en positivo (regla del 01/12)`).toEqual([]);
      }
    });
  }

  it('cada excepción declara dueño, fecha y porqué, y nombra un tenant que existe', () => {
    for (const e of EXCEPCIONES) {
      expect(tenants).toContain(e.tenant);
      expect(e.duenio.trim()).not.toBe('');
      expect(e.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.porque.trim()).not.toBe('');
    }
  });

  describe('NIEGA: la regla rechaza lo que debe rechazar', () => {
    it('rechaza «NO …» y «NUNCA …» en mayúsculas, en cualquier nivel', () => {
      expect(hallazgosDe({ instruccionesExtra: 'ESTE NEGOCIO NO VENDE PRODUCTOS POR CHAT.' })).toHaveLength(1);
      expect(hallazgosDe({ instruccionesExtra: 'Responde breve. NUNCA des el precio del envío.' })).toHaveLength(1);
      expect(hallazgosDe({ a: { instruccionesExtra: ['Saluda.', 'NO menciones el QR.'] } })).toHaveLength(1);
      expect(hallazgosDe({ instruccionesExtra: 'Saluda.\nNO inventes horarios.' })).toHaveLength(1);
    });

    it('acepta el positivo, las minúsculas y las palabras que solo contienen esas letras', () => {
      expect(hallazgosDe({ instruccionesExtra: 'CEAMI ES UN JARDÍN INFANTIL: POR ESTE CHAT INFORMAS.' })).toEqual([]);
      expect(hallazgosDe({ instruccionesExtra: 'Los QR los maneja el menú, no tú; nunca anuncies llamadas.' })).toEqual([]);
      expect(hallazgosDe({ instruccionesExtra: 'NOTA: el TURNO de la NOCHE abre a las 20:00 en NORTE.' })).toEqual([]);
      expect(hallazgosDe({ otraClave: 'NO se mira: está fuera de instruccionesExtra.' })).toEqual([]);
    });
  });
});
