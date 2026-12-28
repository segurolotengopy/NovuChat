/**
 * La pregunta por la garantía, escrita con un error de tipeo y SIN «¿», en medio del cierre del pedido (caso de Silvana, 20/12/2026 22:22).
 * «Estos productos tienen garantiaM» (y luego «?») en el paso de la ciudad solo repetía la pregunta de la ciudad. Ahora, igual que «¿tienen garantía?», el código contesta con el texto del comercio
 * y repite la MISMA pregunta pendiente en UN solo mensaje (0 mensajes agregados por conversación: se afirma el conteo), sin tocar lo pedido (`ficha.pide`) ni lo capturado.
 * Se corre con el valor de producción (`textoLibreParaTodos: 'true'`) y con la base por omisión.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANA, CARPETA, crear, hablar, mLista, modeloSano, mTexto, mToque, type Opciones } from './mundo';

type Rep = Record<string, Record<string, string>>;
const DATOS = JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Rep;
const CONFIANZA = DATOS['textos']!['textoConfianza']!;
const FRAGMENTO = CONFIANZA.slice(0, 40);   // «Puedes comprar con tranquilidad»: estable aunque el comercio ajuste el resto
type Mund = ReturnType<typeof crear>;
type FichaT = { carrito: { id: string }[]; entrega: Record<string, string>; pide: string[] };
const ficha = (m: Mund): FichaT => (m.sd['casabermejo'] as Record<string, FichaT>)[ANA]!;
const sano = (o: Opciones = {}): Opciones => ({ modeloDice: modeloSano((t) => (/Ana/.test(t) ? { nombre: 'Ana Pérez' } : {})), ...o });
const conEnvio = (base?: Record<string, unknown>): Mund => { const m = crear(sano(base ? { base } : {})); hablar(m, ANA, mTexto('quiero una billetera')); hablar(m, ANA, mToque('entrega:envio', 'Envío')); return m; };
const BASES: [string, Record<string, unknown> | undefined][] = [['base por omisión', undefined], ['textoLibreParaTodos en true (producción)', { textoLibreParaTodos: 'true' }]];
// Revisión del PR #1400: también las formas que el revisor encontró sin reconocer («garnatia», «hay garantia», la palabra sola, «la garantia cuanto dura»).
const PREGUNTAS = ['Estos productos tienen garantiaM', 'Estos productos tienen garantiaM\n?', 'tienen garnatia', 'hay garantia', 'Garantía', 'la garantia cuanto dura'];

for (const [nombreBase, base] of BASES) {
  describe(`${nombreBase}: la pregunta por la garantía mal escrita en medio del cierre se contesta`, () => {
    for (const p of PREGUNTAS) {
      const rotulo = JSON.stringify(p);
      it(`paso de la CIUDAD, ${rotulo}: UN solo mensaje con el texto del comercio y la pregunta de la ciudad; lo pedido y lo capturado no cambian`, () => {
        const m = conEnvio(base);
        hablar(m, ANA, mLista('dep:lp', 'La Paz'));
        expect(ficha(m).pide).toEqual(['ciudad']);
        const t = hablar(m, ANA, mTexto(p));
        expect(t.mensajes).toHaveLength(1);   // 0 mensajes agregados: la respuesta y la pregunta pendiente salen juntas
        expect(t.mensajes[0]!.cuerpo).toContain(FRAGMENTO);
        expect(t.mensajes[0]!.cuerpo).toMatch(/ciudad/i);
        expect(ficha(m).pide).toEqual(['ciudad']);
        expect(ficha(m).entrega['ciudad']).toBe('');
        // «El Alto» y no «Cochabamba»: con La Paz elegida, otro departamento dispara la aclaración de contradicción, que no es lo que se prueba aquí
        hablar(m, ANA, mTexto('El Alto'));
        expect(ficha(m).entrega['ciudad']).toBe('El Alto');
      });
      it(`paso del DEPARTAMENTO, ${rotulo}: la respuesta y la lista de los 9 departamentos de nuevo, en UN solo mensaje`, () => {
        const m = conEnvio(base);
        const t = hablar(m, ANA, mTexto(p));
        expect(t.mensajes).toHaveLength(1);
        expect(t.mensajes[0]!.cuerpo).toContain(FRAGMENTO);
        const filas = ((t.mensajes[0]!.payload['interactive'] as { action?: { sections?: { rows: unknown[] }[] } } | undefined)?.action?.sections ?? []).flatMap((s) => s.rows);
        expect(filas).toHaveLength(9);
        expect(ficha(m).pide).toEqual(['departamento']);
      });
      it(`paso de los 3 DATOS (nombre, CI, celular), ${rotulo}: la respuesta y de nuevo la pregunta del nombre, en UN solo mensaje`, () => {
        const m = crear(sano({ ...(base ? { base } : {}), entregaPrevia: { modo: 'Envío', departamento: 'dep:lp', ciudad: 'La Paz' } }));
        hablar(m, ANA, mTexto('quiero una billetera'));
        expect(ficha(m).pide).toEqual(['nombre', 'documento', 'celular']);
        const t = hablar(m, ANA, mTexto(p));
        expect(t.mensajes).toHaveLength(1);
        expect(t.mensajes[0]!.cuerpo).toContain(FRAGMENTO);
        expect(t.mensajes[0]!.cuerpo).toMatch(/nombre completo/i);
        expect(ficha(m).pide).toEqual(['nombre', 'documento', 'celular']);
      });
    }
  });
}
