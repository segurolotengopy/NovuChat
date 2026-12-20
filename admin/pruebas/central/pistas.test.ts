/**
 * LAS PISTAS («?») — 15/12/2026. La explicación fija de un campo va detrás de un «?»; lo que importa no se esconde.
 * Prueba pura: lee el código fuente de la consola (no la dibuja).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '../../web/src');

function archivosTsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (statSync(ruta).isDirectory()) return archivosTsx(ruta);
    return ruta.endsWith('.tsx') ? [ruta] : [];
  });
}

// La Plataforma es de NovuChat, no del comercio: no se toca y no se revisa aquí.
const FUENTES = [...archivosTsx(join(WEB, 'central')), ...archivosTsx(join(WEB, 'modulos'))]
  .filter((r) => !r.endsWith('Pista.tsx'))
  .map((ruta) => ({ ruta, texto: readFileSync(ruta, 'utf8') }));
const plano = (t: string) => t.replace(/\s+/g, ' ');

/** Cuerpos `<Pista …>…</Pista>` (con su posición) de un archivo. */
function pistas(texto: string): { ini: number; fin: number; cuerpo: string }[] {
  const salida: { ini: number; fin: number; cuerpo: string }[] = [];
  for (const m of texto.matchAll(/<Pista\b/g)) {
    const ini = m.index!;
    const fin = texto.indexOf('</Pista>', ini);
    salida.push({ ini, fin, cuerpo: texto.slice(ini, fin) });
  }
  return salida;
}

describe('pistas: dónde se usan', () => {
  it('se usan en varias pantallas (la prueba no pasa en vacío)', () => {
    const conPista = FUENTES.filter((f) => pistas(f.texto).length > 0);
    expect(conPista.length).toBeGreaterThanOrEqual(8);
  });

  it('ninguna Pista queda dentro de un <label>', () => {
    const malas: string[] = [];
    for (const f of FUENTES) {
      for (const m of f.texto.matchAll(/<label\b[^>]*>/g)) {
        const cierre = f.texto.indexOf('</label>', m.index!);
        const dentro = f.texto.slice(m.index!, cierre);
        if (dentro.includes('<Pista')) malas.push(f.ruta);
      }
    }
    expect(malas).toEqual([]);
  });

  it('ninguna Pista contiene un estado, una alerta ni un aviso de datos', () => {
    const malas: string[] = [];
    for (const f of FUENTES) {
      for (const p of pistas(f.texto)) {
        if (/role="status"|role="alert"|aviso-datos/.test(p.cuerpo)) malas.push(f.ruta);
      }
    }
    expect(malas).toEqual([]);
  });

  it('los textos sobre si el dinero entró siguen a la vista, fuera de toda Pista', () => {
    const literales: [string, string][] = [
      ['modulos/cobros/Cobros.tsx', 'Comprobar un pago lo hace usted'],
      ['modulos/cobros/Cobros.tsx', 'eso no confirma que el dinero entró'],
      ['modulos/cobros/Cobros.tsx', 'Eso no confirma que el dinero entró'],
      ['modulos/cobros/Cobro.tsx', 'nunca que el pago entró'],
      ['central/paginas/Pagar.tsx', 'NovuChat no ve su cuenta ni confirma'],
      ['central/paginas/Pagar.tsx', 'No hace falta pagar otra vez'],
    ];
    for (const [archivo, literal] of literales) {
      const f = FUENTES.find((x) => x.ruta.endsWith(archivo));
      expect(f, archivo).toBeDefined();
      const texto = plano(f!.texto);
      expect(texto, `${archivo}: «${literal}»`).toContain(literal);
      // Con el texto plano las posiciones cambian: se mide dentro del plano.
      const ini = texto.indexOf(literal);
      for (const m of texto.matchAll(/<Pista\b/g)) {
        const fin = texto.indexOf('</Pista>', m.index!);
        expect(ini >= m.index! && ini < fin, `${archivo}: «${literal}» está dentro de una Pista`).toBe(false);
      }
    }
  });

  it('lo que avisa una consecuencia sigue a la vista, fuera de toda Pista (compuerta previa del PR 1332)', () => {
    const avisos: [string, string][] = [
      ['central/paginas/Configuracion.tsx', 'equivocado aquí hace que un cliente se presente donde no debe'],
      ['central/paginas/Configuracion.tsx', 'Un horario que pasa la medianoche'],
      ['central/paginas/Configuracion.tsx', 'Lo que escriba aquí se revisa automáticamente'],
      ['central/paginas/Tablero.tsx', 'Es lo que se factura'],
      ['modulos/productos/Catalogo.tsx', '{textoPrecioVacio('],
      ['modulos/productos/Catalogo.tsx', 'equivocado aquí es una promesa'],
      ['modulos/productos/Catalogo.tsx', '{TEXTO_FOTO}'],
      ['modulos/agenda/Funcionarios.tsx', 'la agenda falle'],
      ['modulos/agenda/Funcionarios.tsx', 'Sin ninguna marcada, se entiende que atiende todo'],
      ['modulos/captacion/Captacion.tsx', 'No incluya contraseñas ni códigos'],
      ['modulos/captacion/Captacion.tsx', 'Si no está aprobada, el aviso no llega'],
      ['modulos/captacion/Captacion.tsx', 'Si lo borra de allá'],
      ['modulos/captacion/Captacion.tsx', 'Los precios van <strong>en dólares</strong>'],
      ['modulos/cobros/Cobro.tsx', 'Antes de esa fecha, cargue aquí el QR nuevo'],
      ['modulos/inventario/Inventario.tsx', 'Un producto sin existencias cargadas se ofrece siempre'],
    ];
    for (const [archivo, literal] of avisos) {
      const texto = plano(FUENTES.find((x) => x.ruta.endsWith(archivo))!.texto);
      const ini = texto.indexOf(literal);
      expect(ini, `${archivo}: falta «${literal}»`).toBeGreaterThan(-1);
      const escondido = pistas(texto).some((p) => ini >= p.ini && ini < p.fin);
      expect(escondido, `${archivo}: «${literal}» está dentro de una Pista`).toBe(false);
    }
  });

  it('el globo es texto corrido: ninguna Pista lleva <p>, <div> ni lista', () => {
    const malas = FUENTES.filter((f) => pistas(f.texto).some((p) => /<(p|div|ul|ol)\b/.test(p.cuerpo))).map((f) => f.ruta);
    expect(malas).toEqual([]);
  });
});
