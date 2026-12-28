/**
 * NINGÚN ARCHIVO DE `Flujos/src/**` NOMBRA A UN CLIENTE (ronda 1 del PR 1350, 16/12/2026).
 *
 * `Flujos/src` es lo común: core y módulos que todo comercio incluye. Un nombre de cliente ahí (en código, en un texto o en un comentario) es una pieza
 * que dejó de ser común: lo de un comercio es DATO de su tenant (`admin/scripts/datos/<tenant>/`) o código propio de su carpeta de cliente.
 * La prueba recorre TODO `Flujos/src` (no solo core) y falla con cualquier mención, sin distinguir mayúsculas, de los clientes de NovuChat.
 *
 * LISTA BLANCA: los archivos que YA nombraban a un cliente en `main` antes de esta prueba. Son «defecto previo»: no se corrigen aquí (no son de este PR);
 * cada uno se limpia en su propio cambio y SALE de la lista. La lista solo puede BAJAR: un archivo que ya no nombra a nadie debe salir de ella (contraprueba).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from './fuente-vm';

const SRC = join(RAIZ_REPO, 'Flujos', 'src');
export const CLIENTES_PROHIBIDOS = /bermejo|walisuma|qtaco|q'taco|bellido|ceami|shady|centurion|century/i;

/** Defecto previo: ya nombraban a un cliente en `main`. NO agregar archivos nuevos aquí; la revisión debe rechazarlo. */
export const DEFECTO_PREVIO: readonly string[] = [
  'core/config-del-negocio.js',
  'core/conversacion/aviso-recepcion.js',
  'core/medios/preparar-transcripcion.js',
  'core/normalizar-entrada.js',
  'core/procesar-respuesta.js',
  'core/sin-agente/avisos.js',
  'core/texto/filtro-redaccion.js',
  'core/texto/niega-ia-normalizado.js',
  'core/texto/pregunta-pendiente.js',
  'core/venta/config-del-negocio.js',
  'core/venta/procesar-respuesta.js',
  'modulos/agenda/calendarios-a-revisar.js',
  'modulos/agenda/comprobar-reserva.js',
  'modulos/agenda/procesar-reintento.js',
  'modulos/catalogo-web/carga-del-carrito.js',
  'modulos/catalogo-web/validar-carrito.js',
  'modulos/cobros/cobro-de-demostracion.js',
  'modulos/crm/planilla-de-venta.js',
  'modulos/pedidos/aviso-plantilla.js',
  'modulos/pedidos/confirmar-pedido.js',
  'modulos/pedidos/leer-imagen.js',
  'modulos/venta-digital/construir-venta.mjs',
];

function archivos(dir: string): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...archivos(ruta));
    else salida.push(ruta);
  }
  return salida;
}

/** Los archivos de `Flujos/src` (relativos a ella) que nombran a un cliente. */
export function conNombreDeCliente(raiz: string = SRC): string[] {
  return archivos(raiz)
    .filter((r) => CLIENTES_PROHIBIDOS.test(readFileSync(r, 'utf8')))
    .map((r) => relative(raiz, r).split('\\').join('/'))
    .sort();
}

describe('Flujos/src no nombra a ningún cliente', () => {
  const hallados = conNombreDeCliente();
  it('ningún archivo, fuera de la lista de defecto previo, contiene el nombre de un cliente', () => {
    expect(hallados.filter((r) => !DEFECTO_PREVIO.includes(r))).toEqual([]);
  });
  it('la lista de defecto previo solo baja: cada archivo de la lista sigue nombrando a un cliente', () => {
    expect(DEFECTO_PREVIO.filter((r) => !hallados.includes(r)), 'ya está limpio: sáquelo de la lista').toEqual([]);
  });
  it('la lista está ordenada y sin repetidos', () => {
    expect([...DEFECTO_PREVIO]).toEqual([...new Set(DEFECTO_PREVIO)].sort());
  });
  it('NEGADO: el detector ve cada nombre, con mayúsculas y con el apóstrofo', () => {
    for (const t of ['Casa Bermejo', 'WALISUMA', 'qtaco', "Q'Taco", 'Bellido', 'CEAMI']) expect(t).toMatch(CLIENTES_PROHIBIDOS);
    expect('el código propio de un comercio').not.toMatch(CLIENTES_PROHIBIDOS);
  });
  it('NEGADO: una carpeta con un archivo que nombra a un cliente se detecta', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const tmp = mkdtempSync(join(tmpdir(), 'sin-clientes-'));
    try {
      mkdirSync(join(tmp, 'modulos'));
      writeFileSync(join(tmp, 'modulos', 'limpio.js'), '// un comercio\n');
      writeFileSync(join(tmp, 'modulos', 'sucio.js'), "// pieza de Q'Taco\n");
      expect(conNombreDeCliente(tmp)).toEqual(['modulos/sucio.js']);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });
});
