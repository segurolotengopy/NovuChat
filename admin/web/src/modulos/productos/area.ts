/**
 * La forma en que se GUARDA el área de un ítem. Pura: sin React ni Firestore.
 *
 * POR QUÉ EXISTE. El catálogo web agrupa por el texto EXACTO del área. La
 * consola guardaba el área en minúsculas al crear, al editar en la fila y al
 * importar; en un comercio cuyas áreas ya estaban escritas «Textiles», un
 * producto nuevo quedaba en «textiles», que para el catálogo es otro grupo.
 *
 * LA REGLA. Si el comercio ya tiene un área que se lee igual (sin mirar
 * mayúsculas, tildes ni espacios de más), se guarda CON LA FORMA QUE YA TIENE.
 * Si es un área nueva, se guarda como la escribió la persona. Nunca se pasa a
 * minúsculas por cuenta propia.
 */

/** Largo máximo del área: el mismo de la regla del servidor y del campo. */
export const LARGO_DE_AREA = 40;

/** Dos áreas con la misma clave son la misma área para una persona. */
export function claveDeArea(valor: unknown): string {
  return String(typeof valor === 'string' ? valor : '').normalize('NFD')
    .replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const limpia = (valor: unknown): string => String(typeof valor === 'string' ? valor : '')
  .replace(/\s+/g, ' ').trim().slice(0, LARGO_DE_AREA).trim();

/**
 * El área tal como se guarda. `existentes` son las áreas que el comercio ya
 * tiene en OTROS ítems, una por ítem y con repeticiones: la cuenta decide.
 *
 * Si hay más de una forma de la misma área («Ropa» en nueve ítems y «ropa» en
 * uno), gana la más usada; a igual uso, la que tiene alguna mayúscula; y si
 * aún empatan, la primera en orden alfabético, para que el resultado no
 * dependa del orden en que llegaron los ítems.
 */
export function areaCanonica(escrita: unknown, existentes: readonly unknown[]): string {
  const propia = limpia(escrita);
  if (propia === '') return '';
  const clave = claveDeArea(propia);
  const usos = new Map<string, number>();
  for (const e of existentes) {
    const forma = limpia(e);
    if (forma !== '' && claveDeArea(forma) === clave) usos.set(forma, (usos.get(forma) ?? 0) + 1);
  }
  if (usos.size === 0) return propia;
  const conMayuscula = (s: string) => (s !== s.toLowerCase() ? 1 : 0);
  return [...usos.entries()].sort((a, b) => b[1] - a[1]
    || conMayuscula(b[0]) - conMayuscula(a[0])
    || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))[0]![0];
}

/**
 * Lo mismo para una tanda (la importación de una planilla). Un área nueva que
 * el archivo escribe de dos formas queda con la PRIMERA: sin esto, la planilla
 * sola partiría el grupo que la regla quiere mantener junto.
 */
export function areasCanonicas(escritas: readonly unknown[], existentes: readonly unknown[]): string[] {
  const nuevas = new Map<string, string>();
  return escritas.map((escrita) => {
    const forma = areaCanonica(escrita, existentes);
    if (forma === '') return '';
    const clave = claveDeArea(forma);
    if (existentes.some((e) => claveDeArea(e) === clave)) return forma;
    if (!nuevas.has(clave)) nuevas.set(clave, forma);
    return nuevas.get(clave)!;
  });
}
