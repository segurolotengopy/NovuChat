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
});

describe('pistas: el componente', () => {
  const componente = readFileSync(join(WEB, 'central/componentes/Pista.tsx'), 'utf8');
  it('declara aria-expanded, aria-controls y botón sin envío de formulario', () => {
    expect(componente).toContain('aria-expanded');
    expect(componente).toContain('aria-controls');
    expect(componente).toContain('type="button"');
    expect(componente).toContain('<span className="pista-nombre">Más sobre {de}</span>');
  });
  it('el globo está siempre en el DOM (role="note", hidden) para que aria-describedby lo alcance', () => {
    expect(componente).toContain('role="note"');
    expect(componente).toContain('hidden={!abierta}');
  });
  it('cierra con Escape devolviendo el foco, al tocar afuera y al abrir otra', () => {
    expect(componente).toContain("e.key !== 'Escape'");
    expect(componente).toContain('boton.current?.focus()');
    expect(componente).toContain("'pointerdown'");
    expect(componente).toContain('EVENTO_ABRIR');
  });
});
