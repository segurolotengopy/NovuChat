/**
 * WALISUMA, reclamo de Silvana 21/12/2026, DEFECTO 1: la foto la responde el CÓDIGO («Sí, tenemos X: Bs N. ¿Cuántas unidades desea?»)
 * y el cliente contesta «quiero 1 unidad»: el modelo preguntaba «¿qué pieza?» porque esa respuesta del código no estaba en su memoria.
 * Mensajes agregados por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANA, BETO, crear, hablar, mImagen, mTexto, modelo, panelOk, textos } from './mundo';

const RAIZ = new URL('../../../../', import.meta.url);
const leer = (r: string) => readFileSync(new URL(r, RAIZ), 'utf8');
const IDS = new Map(leer('admin/scripts/datos/walisuma/skus.tsv').split('\n').slice(1).filter((l) => l.trim() !== '').map((l) => { const c = l.split('\t'); return [c[2] ?? '', c[1] ?? '']; }));
const CATALOGO_REAL: Record<string, unknown>[] = (JSON.parse(leer('admin/scripts/datos/walisuma/catalogo.json')) as { catalogo: Record<string, unknown>[] }).catalogo.map((c) => ({ id: IDS.get(String(c['nombre'])) ?? '', ...c }));
const panel = () => panelOk({ catalogo: CATALOGO_REAL.map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: 'https://catalogo.example.com/walisuma' } });

const NODO = 'Comparar con fotos de referencia';
const exacta = (piezas: string[]) => ({ ok: true, ref: 'camp-x', tipo: 'piezas', piezas, sugerencia: null, motivo: null, texto: null });
const vio = (ll: { cuerpo?: Record<string, unknown> }) => JSON.stringify(ll.cuerpo?.["messages"] ?? ll.cuerpo?.["contents"] ?? []);

function conversacion(piezas: string[]) {
  const vistos: string[] = [];
  const m = crear({
    panel: panel(),
    medio: { clasificacion: { categoria: 'foto', texto: '', titular_principal: '', descripcion: 'un llavero' } } as never,
    dobles: { [NODO]: () => exacta(piezas) as never },
    modeloDice: (ll) => { vistos.push(vio(ll)); return modelo('Anotado.'); },
  });
  return { m, vistos };
}

describe('defecto 1: la pieza reconocida en la foto llega al modelo', () => {
  it('foto -> «quiero 1 unidad»: el modelo recibe la pregunta del código con la pieza', () => {
    const { m, vistos } = conversacion(['llavero-de-lagarto']);
    const t1 = hablar(m, ANA, mImagen({ caption: 'es de ustedes?' }));
    expect(textos(t1).join(' ')).toContain('¿Cuántas unidades desea?');
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(vistos).toHaveLength(1);
    expect(vistos[0]).toContain('Llavero de lagarto');
    expect(vistos[0]).toContain('Cuántas unidades desea');
  });
  it('el texto real «0quiero 1 unidad» (cero pegado) tras la foto: el modelo recibe la pregunta del código con la pieza', () => {
    const { m, vistos } = conversacion(['llavero-de-lagarto']);
    hablar(m, ANA, mImagen({ caption: 'es de ustedes?' }));
    hablar(m, ANA, mTexto('0quiero 1 unidad'));
    expect(vistos).toHaveLength(1);
    expect(vistos[0]).toContain('Llavero de lagarto');
    expect(vistos[0]).toContain('Cuántas unidades desea');
    expect(vistos[0]).toContain('0quiero 1 unidad');
  });
  it('NEGADO: sin foto previa, «0quiero 1 unidad» no trae pieza alguna', () => {
    const { m, vistos } = conversacion(['llavero-de-lagarto']);
    hablar(m, ANA, mTexto('0quiero 1 unidad'));
    expect(vistos[0]).not.toContain('Llavero de lagarto');
  });
  it('NEGADO: sin foto previa, el modelo no recibe pieza alguna', () => {
    const { m, vistos } = conversacion(['llavero-de-lagarto']);
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(vistos[0]).not.toContain('Llavero de lagarto');
  });
  it('NEGADO: otra conversación (otro teléfono) no hereda la pieza', () => {
    const { m, vistos } = conversacion(['llavero-de-lagarto']);
    hablar(m, ANA, mImagen({ caption: 'es de ustedes?' }));
    hablar(m, BETO, mTexto('quiero 1 unidad'));
    expect(vistos[0]).not.toContain('Llavero de lagarto');
  });
});
