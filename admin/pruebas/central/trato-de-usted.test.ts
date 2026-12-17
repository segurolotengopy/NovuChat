/**
 * LA CONSOLA TRATA DE USTED (decisión de Andres por botón, 14/12/2026).
 *
 * La verificación en producción del 13/12 encontró pantallas que hablaban de «tú» y otras de «usted», a veces en la misma
 * página. Esta prueba recorre TODO `web/src` y falla si una línea de código (sin comentarios) trae una marca de tuteo o
 * de voseo. Una pantalla nueva queda cubierta sola.
 *
 * Fuera, y por qué:
 *  - `modulos/catalogo-web/publico`: no es la consola, es el sitio que abre el cliente del comercio; su trato es otro asunto.
 *  - las EXCEPCIONES de abajo: lista cerrada de líneas donde «tú» o «vos» es un dato (las opciones de trato del
 *    asistente, un texto que el asistente le dice al cliente del comercio) y no la voz de la consola.
 *
 * Límite declarado: un imperativo suelto de tú («Sube», «Elige») no se distingue por expresión regular de una descripción
 * en tercera persona («Guarda los cambios»); esos se corrigieron leyendo y los vigila la revisión.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'src');

export const TUTEO = new RegExp('(?<![\\wáéíóúñ$._-])(' + [
  // pronombres y posesivos
  'tu', 'tus', 'tú', 'ti', 'te', 'contigo', 'tuyo', 'tuya', 'tuyos', 'tuyas', 'vos',
  // verbos en segunda persona
  'puedes', 'tienes', 'quieres', 'debes', 'necesitas', 'estás', 'eres', 'has', 'vas', 'sabes', 'haces', 'ves', 'usas',
  'dejas', 'pasas', 'ofreces', 'enteras', 'resuelves', 'eliges', 'escribes', 'tocas', 'abres', 'pongas', 'tengas',
  'llegaste', 'diste', 'compartiste', 'entraste', 'cargaste', 'guardaste', 'recuerdas', 'recuerdes', 'llevas', 'buscas', 'escribas', 'podrás', 'verás', 'tendrás', 'podés', 'tenés', 'querés',
  // imperativos de tú con enclítico
  'hazlo', 'tenlo', 'ponlo', 'dilo', 'cárgalo', 'cárgala', 'inténtalo', 'ábrelo', 'cámbialo', 'cámbiala', 'sepáralos', 'súbelo', 'súbela', 'bórralo',
  'avísanos', 'escríbenos', 'comunícate', 'fíjate', 'asegúrate',
].join('|') + ')(?![\\wáéíóúñ_-])', 'i');

/** [archivo que termina en, texto que la línea contiene, por qué]. Lista cerrada. */
const EXCEPCIONES: ReadonlyArray<readonly [string, string, string]> = [
  ['central/lib/payloadNegocio.ts', "|tu jefe|", 'expresión regular que detecta «tu jefe» en lo que escribe el comercio; es un patrón, no un texto de la consola'],
  ['central/lib/payloadNegocio.ts', "TRATAMIENTO_SIN_ELEGIR = 'tu'", 'valor interno del trato del asistente (el que aplica el servidor si nadie eligió), no un texto de la consola'],
  ['central/paginas/Configuracion.tsx', "['tu', 'De tú']", 'opción del trato del asistente con el cliente final (dato del comercio, no la voz de la consola)'],
  ['central/paginas/Configuracion.tsx', "['vos', 'De vos (Santa Cruz)']", 'opción del trato del asistente con el cliente final (dato del comercio)'],
  ['central/paginas/Configuracion.tsx', '<em> tú</em>', 'nombra la forma de trato «tú» que puede elegir el comercio para su asistente'],
  ['modulos/captacion/Captacion.tsx', "'Perfecto. Tu consola está", 'texto por defecto que el ASISTENTE envía al cliente actual por WhatsApp; su trato lo define el comercio'],
  ['modulos/captacion/Captacion.tsx', "'pantalla. Si necesitas ayuda", 'continuación del mismo texto por defecto que envía el asistente'],
  ['modulos/captacion/Captacion.tsx', "'cuenta. Si no recuerdas la contraseña", 'continuación del mismo texto por defecto que envía el asistente'],
];

function fuentes(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (statSync(ruta).isDirectory()) return ruta.endsWith(join('catalogo-web', 'publico')) ? [] : fuentes(ruta);
    return /\.tsx?$/.test(n) ? [ruta] : [];
  });
}

/** Quita comentarios conservando los saltos de línea, para que el número de línea sirva. */
function sinComentarios(codigo: string): string {
  return codigo
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

export function tuteosDe(ruta: string, codigo: string): string[] {
  const hallados: string[] = [];
  sinComentarios(codigo).split('\n').forEach((linea, i) => {
    const m = TUTEO.exec(linea);
    if (!m) return;
    if (EXCEPCIONES.some(([archivo, texto]) => ruta.endsWith(archivo) && linea.includes(texto))) return;
    hallados.push(`${ruta}:${i + 1}: «${m[1]}» ${linea.trim().slice(0, 140)}`);
  });
  return hallados;
}

describe('la consola trata de usted', () => {
  it('ninguna pantalla tutea ni vosea', () => {
    const hallados = fuentes(WEB).flatMap((f) => tuteosDe(relative(WEB, f), readFileSync(f, 'utf8')));
    expect(hallados, hallados.join('\n')).toEqual([]);
  });

  it('el detector ve el tuteo y deja pasar el trato de usted', () => {
    for (const mal of ['<p>Tu sesión venció.</p>', "'Si tienes uno, cárgalo.'", '<li>te avisamos</li>', "'Vos podés'"]) {
      expect(tuteosDe('x.tsx', mal), mal).toHaveLength(1);
    }
    for (const bien of ['<p>Su sesión venció.</p>', "'Si tiene uno, cárguelo.'", 'const t = e.target.value;', "import { ti } from './x';".replace('ti', 'titulo'), '// tu comentario', 'datos.tu_campo', 'clase="mi-tu-clase"']) {
      expect(tuteosDe('x.tsx', bien), bien).toEqual([]);
    }
  });

  it('cada excepción sigue existiendo: una que ya no aplica se borra de la lista', () => {
    for (const [archivo, texto] of EXCEPCIONES) {
      const codigo = readFileSync(join(WEB, archivo), 'utf8');
      expect(codigo.includes(texto), `${archivo}: «${texto}»`).toBe(true);
    }
  });
});
