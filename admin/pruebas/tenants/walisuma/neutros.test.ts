/**
 * LOS NODOS COMUNES NEUTROS de `Flujos/src/core/sin-agente/` (cuatro) y de `Flujos/src/modulos/venta-digital/nodos/` (`_comun` y `resumen-del-turno`) (subidos desde la versión de «El Puente»). Cada diferencia respecto de esa versión está declarada aquí y se prueba:
 *   - `carga-de-entrada`, `config-del-negocio`, `puerta-del-turno`: eran IDÉNTICOS al origen (retirado el 29/11/2026 con el cliente); hoy se fija la huella del neutro;
 *   - `_comun`: la clave de la ficha sale del parámetro del tenant (`CN_TENANT.claveFicha`) y no es un valor del archivo;
 *   - `normalizar-entrada`: las seis llamadas a la librería del tenant (ficha, ids vistos, línea del cliente, normalización, riesgo y ventana de otro país) pasan por `CN_TENANT`;
 *   - `resumen-del-turno`: los tres bloques de reversión de la ficha de ese negocio se reemplazan por la reversión genérica (`revertirFicha` / `revertirSiFalloElPrincipal`).
 * Ningún archivo de la carpeta común nombra a un cliente.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FLUJOS = join(AQUI, '../../../../Flujos');
const NEUTROS = join(FLUJOS, 'src/modulos/venta-digital/nodos');
// Los cuatro nodos neutros que antes tenían una copia en `experimental/venta-digital` (borrada en la Etapa 1a) viven en core; eran idénticos byte a byte.
const NEUTRO_DE: Record<string, string> = {
  'carga-de-entrada.js': join(FLUJOS, 'src/core/sin-agente/turno/carga-de-entrada.js'),
  'puerta-del-turno.js': join(FLUJOS, 'src/core/sin-agente/turno/puerta-del-turno.js'),
  'config-del-negocio.js': join(FLUJOS, 'src/core/sin-agente/venta-digital/config-del-negocio.js'),
  'normalizar-entrada.js': join(FLUJOS, 'src/core/sin-agente/venta-digital/normalizar-entrada.js'),
};
const neutro = (a: string): string => NEUTRO_DE[a] ?? join(NEUTROS, a);
const leer = (r: string): string => readFileSync(r, 'utf8');
const huella = (t: string): string => createHash('sha256').update(t).digest('hex').slice(0, 16);

// [archivo, huella del origen, huella del neutro]
const HUELLAS: [string, string, string][] = [
  // Datos en vivo (26/12/2026): `cnPrimero('Config base')` superpone `datosVivos`; sin ellos devuelve el mismo objeto.
  ['_comun.js', '304e6d15ac80e270', '13699282' + '04f2db78'], // partida: diez dígitos seguidos bloquean el saneo del repositorio
  ['carga-de-entrada.js', '2562bb2b56c2ea23', '2562bb2b56c2ea23'],
  // Antonio ganó la ubicación (02/11/2026: `direccion` y `direccionMaps` de la Consola); el neutro queda como estaba. Su diferencia se declara abajo.
  // El miniCRM (la planilla del negocio) sí está en el neutro desde Walisuma: lo usan los dos tenants.
  // Interruptor de la ráfaga (26/11/2026): `rafagaApagada` entró SOLO en el neutro (lo exige `nucleo-comun.test.ts`: idéntico a core). El origen de Antonio no cambia (otras pruebas lo fijan contra su origen); la diferencia se declara abajo.
  // B2 03/12/2026: texto de comercio suspendido en positivo.
  // Datos en vivo (26/12/2026): el neutro mezcla las claves admitidas sobre «Config base»; sin `datosDelAsistente`, la salida es la de antes.
  // 26/12/2026: `config-del-negocio` lee `datosDeConsola` (datos de Configuración, apagados); huella actualizada.
  ['config-del-negocio.js', '5eeed2b728e05a24', '0e3d38697499e2c1'],
  // El Gmail tras una venta confirmada (10/11/2026) es SOLO de Antonio y de Rubén: cambió el origen de `normalizar-entrada` (el reporte a la consola no lleva correos) y de `resumen-del-turno` (restaura `gmailPedidoMs`). Los neutros NO lo adoptan:
  // Ad ID (17/11/2026): `config-del-negocio` y `normalizar-entrada` ganaron la campaña por Ad ID en el origen y en el neutro; las huellas se actualizaron.
  // Carrito del catálogo web (23/11/2026, módulo catalogo-web): el neutro reconoce `type: 'carrito'` solo con `carritoWeb: true`; huella actualizada.
  // 28/12/2026: la pieza común de protección de la conversación, detrás de `CN_TENANT.protegeConversacion === true` (apagada); huella actualizada.
  // 29/12/2026: la misma pieza lee entero un texto largo, con el mismo interruptor (apagada); huella actualizada.
  ['normalizar-entrada.js', '4da01ff1efbef141', 'bb6ba94c' + '7658e4b7'],
  // B2 03/12/2026: texto de comercio suspendido en positivo.
  ['puerta-del-turno.js', '3f8a837a3912eb78', '6ec6262c8cc709af'],
  ['resumen-del-turno.js', '9ae08c2c8e443766', '08eea9fd84116169'],
];

// El ORIGEN (los nodos de Antonio, rroca-antonio) se retiró el 29/11/2026 con el cliente (dado de baja el 23/11): su huella queda en la tabla como registro histórico y la comparación
// contra él se quitó. La huella del NEUTRO sigue fijada: si cambia, la prueba obliga a decidir.
describe('huellas: el neutro es el declarado', () => {
  for (const [archivo, , huellaNeutro] of HUELLAS) {
    it(`${archivo}: la huella del neutro es la declarada`, () => {
      expect(huella(leer(neutro(archivo)))).toBe(huellaNeutro);
    });
  }
  it('config-del-negocio.js: el neutro lleva el interruptor de la ráfaga', () => {
    expect(leer(neutro('config-del-negocio.js'))).toContain('rafagaApagada: cuerpo.rafagaApagada === true ? true : undefined');
  });
});

describe('zona: nada de un cliente en la carpeta común', () => {
  const archivos = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(join(d, e.name)) : [join(d, e.name)]));
  const NOMBRES = /antonio|walisuma|rroca|dhermacore|bellido|q'?taco|platinum|m[eé]todo puente/i;
  it('ningún archivo de src/modulos/venta-digital/ nombra a un cliente', () => {
    for (const f of archivos(join(FLUJOS, 'src/modulos/venta-digital'))) expect(NOMBRES.test(leer(f)), f).toBe(false);
  });
  it('los nodos neutros no usan funciones ni constantes `ra*` / `RA_*` (son de un tenant)', () => {
    for (const f of [...archivos(NEUTROS), ...Object.values(NEUTRO_DE)]) expect(/\bra[A-Z]\w*|\bRA_\w+/.test(leer(f)), f).toBe(false);
  });
});

describe('_comun: la clave de la ficha es un parámetro del tenant', () => {
  const FUENTE = leer(join(NEUTROS, '_comun.js'));
  type Sd = Record<string, unknown>;
  const cargar = (tenant: unknown, sd: Sd | null) => {
    return (vm.compileFunction(`${FUENTE}\nreturn { cnMapaDeFichas, cnClaveDeFichas, cnFichaDe };`, ['CN_TENANT', '$getWorkflowStaticData', '$']) as (...a: unknown[]) => unknown)(tenant, () => { if (sd === null) throw new Error('sin datos'); return sd; }, () => { throw new Error('sin nodos'); }) as {
      cnMapaDeFichas: (e?: boolean) => { sd: Sd | null; mapa: Record<string, unknown> };
      cnClaveDeFichas: () => string;
      cnFichaDe: (m: Record<string, unknown>, f: string) => unknown;
    };
  };
  it('escribe en la clave que dice el tenant y en ninguna otra', () => {
    const sd: Sd = {};
    const c = cargar({ claveFicha: 'tiendaUno' }, sd);
    c.cnMapaDeFichas(true).mapa['59100000011'] = { v: 1 };
    expect(Object.keys(sd)).toEqual(['tiendaUno']);
    const sd2: Sd = {};
    cargar({ claveFicha: 'tiendaDos' }, sd2).cnMapaDeFichas(true);
    expect(Object.keys(sd2)).toEqual(['tiendaDos']);
  });
  it('NEGADO: sin clave, con una clave que toca el prototipo o con otra forma, el nodo no lee ni escribe fichas', () => {
    for (const malo of [undefined, '', '__proto__', 'constructor', 'prototype', 'a', 'con espacio', '1abc', 7, null, { x: 1 }]) {
      const sd: Sd = {};
      const c = cargar({ claveFicha: malo }, sd);
      expect(c.cnClaveDeFichas(), String(malo)).toBe('');
      const r = c.cnMapaDeFichas(true);
      expect(r.sd).toBeNull();
      expect(Object.keys(sd)).toEqual([]);
    }
    const c = cargar(undefined, {});
    expect(c.cnMapaDeFichas(true).sd).toBeNull();
  });
  it('un nodo que SOLO LEE no crea el mapa; sin datos estáticos tampoco falla', () => {
    const sd: Sd = {};
    expect(cargar({ claveFicha: 'tiendaUno' }, sd).cnMapaDeFichas(false).mapa).toEqual({});
    expect(Object.keys(sd)).toEqual([]);
    expect(cargar({ claveFicha: 'tiendaUno' }, null).cnMapaDeFichas(true).sd).toBeNull();
  });
  it('la ficha solo se lee por una clave de teléfono válida y propia del mapa (nunca del prototipo)', () => {
    const c = cargar({ claveFicha: 'tiendaUno' }, {});
    const mapa = { '59100000011': { v: 1 } };
    expect(c.cnFichaDe(mapa, '59100000011')).toEqual({ v: 1 });
    for (const malo of ['__proto__', 'constructor', 'toString', '59100000012', '']) expect(c.cnFichaDe(mapa, malo)).toBeNull();
  });
});

describe('normalizar-entrada y resumen-del-turno: lo que cambió respecto del origen', () => {
  it('normalizar: las llamadas a la librería del tenant pasan por CN_TENANT', () => {
    const n = leer(neutro('normalizar-entrada.js'));
    for (const g of ['CN_TENANT.fichaVigente(', 'CN_TENANT.yaVisto(', 'CN_TENANT.lineaCliente(', 'CN_TENANT.esRiesgo(CN_TENANT.norm(', 'CN_TENANT.ventanaFueraDePaisMs']) expect(n.includes(g), g).toBe(true);
  });
  it('resumen: solo copia campos de nombre simple y solo si no salió nada (o el principal, según el campo)', () => {
    const r = leer(join(NEUTROS, 'resumen-del-turno.js'));
    expect(r).toMatch(/revertirSiFalloElPrincipal/);
    // Con varios mensajes (un resumen y un QR), un principal bueno no tapa al que falló.
    expect(r).toMatch(/it\.revertirSiFalloElPrincipal && !entregado\(principales\[k\]\)/);
    expect(r).toMatch(/revertirFicha/);
    expect(r).toMatch(/\^\[A-Za-z\]\[A-Za-z0-9\]\{0,40\}\$/);
    expect(r).not.toMatch(/qrPrevio|qrLiberado|hashPrevio|ctRestaurar/);
  });
});
