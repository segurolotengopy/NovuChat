/**
 * LAS CAMPAÑAS EN LA CONSOLA (Andres, 24/09/2026): lo que la pantalla necesita
 * para AVISAR antes de guardar y para decir en qué quedó cada campaña.
 *
 * La que decide es el servidor (`functions/src/modulos/campanas/campanas.ts` y la regla de
 * `config/campanas`). Esto acompaña: las mismas cifras, para que el comercio no
 * descubra el límite con un rechazo. No se importa aquel módulo porque trae
 * `node:crypto` y no corre en el navegador; `pruebas/campanas-consola.test.ts`
 * compara estas cifras con las del servidor, así no se separan en silencio.
 */

export const TOPE_TEXTO_CAMPANA = 300;
export const MINIMO_TEXTO_CAMPANA = 3;
export const MAX_DIAS_HASTA_EL_INICIO = 183;
export const MAX_DIAS_DE_DURACION = 366;
const DIA_MS = 86_400_000;

export const MAX_TITULARES = 5;
export const MIN_LARGO_TITULAR = 6;
export const MAX_LARGO_TITULAR = 100;
export const TOPE_ANGULO = 300;
/** Lo más que una campaña escribe en Firestore: la regla admite de 4 a 8 claves. */
export const MAX_CLAVES_POR_CAMPANA = 8;
/** Ad ID de Meta por campaña: de 1 a 5, solo números (8 a 32 dígitos). Igual que el servidor. */
export const MAX_ADIDS = 5;
const ADID = /^[0-9]{8,32}$/;
/** Los Ad ID sin espacios ni vacíos y sin repetidos, como los colapsa el servidor. */
export function adIdsLimpios(a: readonly string[] | undefined): string[] {
  return [...new Set((a ?? []).map((x) => x.trim()).filter((x) => x !== ''))];
}
/** Un monto en un titular: misma expresión que el servidor (el precio vive en el producto). */
const MONTO = /(\bbs\.?|\busd|\$)\s*\d|\d\s*(bs|usd|\$)/;
const INVISIBLES = /[\p{Cf}\p{Cc}]/u;

export interface Campana {
  id: string; texto: string; inicio: string; fin: string;
  titulares?: string[]; productoId?: string; angulo?: string; adIds?: string[];
}

/** Un producto ACTIVO del catálogo del negocio, solo para mostrarlo: no se escribe. */
export interface ProductoElegible { id: string; nombre: string; precio: number | null; moneda: string }

/** Solo los productos activos con nombre, ordenados; lo demás no se ofrece. */
export function productosElegibles(docs: ReadonlyArray<{ id: string; data: Record<string, unknown> }>): ProductoElegible[] {
  return docs
    .filter((d) => d.data['activo'] === true && typeof d.data['nombre'] === 'string' && nombreVisible(d.data['nombre']) !== '')
    .map((d) => ({
      id: d.id,
      nombre: nombreVisible(String(d.data['nombre'])),
      precio: typeof d.data['precio'] === 'number' && Number.isFinite(d.data['precio']) ? d.data['precio'] : null,
      moneda: d.data['moneda'] === 'USD' ? 'USD' : 'Bs',
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

const limpiarTitular = (x: string): string => x.trim().replace(/\s+/g, ' ');

/** Los titulares sin espacios de más, sin vacíos y sin repetidos exactos, como los colapsa el servidor. */
export function titularesLimpios(t: readonly string[] | undefined): string[] {
  return [...new Set((t ?? []).map(limpiarTitular).filter((x) => x !== ''))];
}

/** Por qué un titular no sirve, o `null`. */
export function problemaDeTitular(t: string): string | null {
  const x = limpiarTitular(t);
  if (x.length < MIN_LARGO_TITULAR) return `Cada titular tiene al menos ${MIN_LARGO_TITULAR} caracteres.`;
  if (x.length > MAX_LARGO_TITULAR) return `Cada titular tiene como máximo ${MAX_LARGO_TITULAR} caracteres.`;
  if (INVISIBLES.test(x.normalize('NFKC'))) return 'El titular tiene caracteres ocultos o de control: escríbalo de nuevo.';
  if (MONTO.test(x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase())) {
    return 'Un titular no lleva precios (por ejemplo «Desde solo 32 Bs»): el precio se toma del producto.';
  }
  return null;
}

/**
 * La campaña tal como se escribe en `lista`: solo las claves que tienen valor,
 * sin pasar de 7, sin `vigentes` ni `revision` (son del servidor).
 */
export function campanaParaGuardar(c: Campana): Record<string, unknown> {
  const titulares = titularesLimpios(c.titulares);
  const texto = c.texto.trim();
  const angulo = (c.angulo ?? '').trim();
  const adIds = adIdsLimpios(c.adIds);
  const out: Record<string, unknown> = { id: c.id };
  if (texto !== '' || (titulares.length === 0 && adIds.length === 0)) out['texto'] = texto;
  out['inicio'] = c.inicio;
  out['fin'] = c.fin;
  if (titulares.length > 0) out['titulares'] = titulares;
  if (c.productoId) out['productoId'] = c.productoId;
  if (angulo !== '') out['angulo'] = angulo;
  if (adIds.length > 0) out['adIds'] = adIds;
  return out;
}

export interface RevisionDeCampana {
  estado: 'aprobada' | 'rechazada' | 'pendiente' | 'fuera_del_plan';
  motivo: string;
  campo: 'texto' | 'inicio' | 'fin' | 'titulares' | 'productoId' | 'angulo' | 'adIds' | '';
}

/** El día de Bolivia (UTC-4 fijo) de un instante, `AAAA-MM-DD`. */
export function diaBolivia(ms: number = Date.now()): string {
  return new Date(ms - 4 * 3_600_000).toISOString().slice(0, 10);
}

export function sumarDias(fecha: string, n: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
}

const diasEntre = (desde: string, hasta: string): number =>
  Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA_MS);

/** Las palabras del texto, como las compara el flujo: sin mayúsculas, tildes, signos ni emojis. */
export function palabrasDeCampana(t: unknown): string {
  return String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** «24/09/2026», para leer; la fecha se guarda como `AAAA-MM-DD`. */
export function fechaLegible(f: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : f;
}

const ID = /^[a-z0-9-]{1,40}$/;
/** Nunca se leen más de estas: el tope de cualquier plan es 10 (igual que el servidor). */
export const MAXIMO_LEIDAS = 10;

/** Una entrada de `lista` tal como la lee el servidor, o `null` si la descartaría. */
function leerUna(c: unknown): Campana | null {
  if (typeof c !== 'object' || c === null) return null;
  const r = c as Record<string, unknown>;
  if (typeof r['id'] !== 'string' || !ID.test(r['id'])) return null;
  if (typeof r['inicio'] !== 'string' || typeof r['fin'] !== 'string') return null;
  if (r['texto'] !== undefined && typeof r['texto'] !== 'string') return null;
  let titulares: string[] | undefined;
  if (r['titulares'] !== undefined) {
    const t = r['titulares'];
    if (!Array.isArray(t) || t.length > 2 * MAX_TITULARES || t.some((x) => typeof x !== 'string')) return null;
    titulares = t as string[];
  }
  let adIds: string[] | undefined;
  if (r['adIds'] !== undefined) {
    const a = r['adIds'];
    if (!Array.isArray(a) || a.length > 2 * MAX_ADIDS || a.some((x) => typeof x !== 'string')) return null;
    adIds = a as string[];
  }
  if (r['productoId'] !== undefined && typeof r['productoId'] !== 'string') return null;
  if (r['angulo'] !== undefined && typeof r['angulo'] !== 'string') return null;
  if (r['texto'] === undefined && titulares === undefined && (adIds === undefined || adIds.length === 0)) return null;
  return {
    id: r['id'], texto: (r['texto'] as string | undefined) ?? '', inicio: r['inicio'], fin: r['fin'],
    ...(titulares !== undefined ? { titulares } : {}),
    ...(adIds !== undefined && adIds.length > 0 ? { adIds } : {}),
    ...(r['productoId'] !== undefined ? { productoId: r['productoId'] as string } : {}),
    ...(r['angulo'] !== undefined ? { angulo: r['angulo'] as string } : {}),
  };
}

/** Las campañas bien formadas de lo que vino de Firestore, con el mismo criterio del servidor. */
export function leerCampanas(valor: unknown): Campana[] {
  if (!Array.isArray(valor)) return [];
  return valor.slice(0, MAXIMO_LEIDAS).map(leerUna).filter((c): c is Campana => c !== null);
}

/** Cuántas entradas de la lista guardada se perderían al guardar (ilegibles o sobre el máximo). */
export function ilegiblesAlLeer(valor: unknown): number {
  return Array.isArray(valor) ? valor.length - leerCampanas(valor).length : 0;
}

/** El nombre de un producto para un texto plano (`<option>`): sin control, bidi ni zero-width. */
export function nombreVisible(t: string): string {
  return t.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 100);
}

/** Formulario recién abierto: el motivo se muestra como ayuda; con algo escrito, como alerta. */
export function motivoEsAlerta(c: Campana, campo: string): boolean {
  return c.texto.trim() !== '' || campo !== 'titulares' || (c.titulares ?? []).length > 0 || (c.adIds ?? []).length > 0;
}

/**
 * LO QUE LA PANTALLA AVISA ANTES DE GUARDAR: las mismas causas por las que el
 * servidor rechazaría la campaña sin llamar al modelo. `null` = puede guardarse.
 * `original` es la campaña tal como estaba, si se está editando: una que ya
 * corría puede conservar su inicio pasado.
 */
export function problemaEnPantalla(
  c: Campana, otras: readonly Campana[], original: Campana | null, hoy: string = diaBolivia(),
  productosActivos?: ReadonlySet<string>,
): { campo: 'texto' | 'inicio' | 'fin' | 'titulares' | 'productoId' | 'angulo' | 'adIds'; texto: string } | null {
  const t = c.texto.trim();
  const titulares = titularesLimpios(c.titulares);
  const adIds = adIdsLimpios(c.adIds);
  const sinTexto = t === '' && (titulares.length > 0 || adIds.length > 0);
  if (t === '' && titulares.length === 0 && adIds.length === 0) {
    return { campo: 'titulares', texto: 'Escriba al menos un titular del anuncio, el texto que deja el anuncio o un Ad ID.' };
  }
  if (adIds.length > MAX_ADIDS) return { campo: 'adIds', texto: `Una campaña lleva hasta ${MAX_ADIDS} Ad ID.` };
  if (adIds.some((x) => !ADID.test(x))) {
    return { campo: 'adIds', texto: 'Un Ad ID son solo números, de 8 a 32 dígitos: cópielo de Meta sin espacios ni letras.' };
  }
  if (otras.some((o) => o.id !== c.id && adIdsLimpios(o.adIds).some((x) => adIds.includes(x)))) {
    return { campo: 'adIds', texto: 'Otra campaña ya usa uno de estos Ad ID.' };
  }
  if (!sinTexto) {
    if (t.length > TOPE_TEXTO_CAMPANA) return { campo: 'texto', texto: `El texto supera los ${TOPE_TEXTO_CAMPANA} caracteres.` };
    if (t.length < MINIMO_TEXTO_CAMPANA || palabrasDeCampana(t).replace(/\s/g, '').length < MINIMO_TEXTO_CAMPANA) {
      return { campo: 'texto', texto: 'Escriba el mensaje que deja el anuncio, con palabras.' };
    }
    if (otras.some((o) => o.id !== c.id && palabrasDeCampana(o.texto) === palabrasDeCampana(t))) {
      return { campo: 'texto', texto: 'Otra campaña ya tiene este mismo texto.' };
    }
  }
  if (c.titulares !== undefined && c.titulares.some((x) => x.trim() !== '')) {
    if (titulares.length > MAX_TITULARES) return { campo: 'titulares', texto: `Un anuncio lleva hasta ${MAX_TITULARES} titulares.` };
    for (const x of titulares) {
      const p = problemaDeTitular(x);
      if (p) return { campo: 'titulares', texto: p };
    }
    const mios = new Set(titulares.map(palabrasDeCampana));
    if (otras.some((o) => o.id !== c.id && titularesLimpios(o.titulares).some((x) => mios.has(palabrasDeCampana(x))))) {
      return { campo: 'titulares', texto: 'Otro anuncio ya usa uno de estos titulares: las variantes del mismo titular van en el mismo anuncio.' };
    }
  }
  if ((c.angulo ?? '').trim().length > TOPE_ANGULO) {
    return { campo: 'angulo', texto: `El ángulo supera los ${TOPE_ANGULO} caracteres.` };
  }
  if ((c.angulo ?? '') !== '' && INVISIBLES.test((c.angulo ?? '').normalize('NFKC'))) {
    return { campo: 'angulo', texto: 'El ángulo tiene caracteres ocultos o de control: escríbalo de nuevo.' };
  }
  if (c.productoId && productosActivos && !productosActivos.has(c.productoId)) {
    return { campo: 'productoId', texto: 'El producto ya no existe o no está activo en su catálogo: elija otro o quítelo.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.inicio)) return { campo: 'inicio', texto: 'Elija la fecha de inicio.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.fin)) return { campo: 'fin', texto: 'Elija la fecha de fin.' };
  if (c.fin < c.inicio) return { campo: 'fin', texto: 'La fecha de fin es anterior a la de inicio.' };
  if (c.fin < hoy) return { campo: 'fin', texto: 'La fecha de fin ya pasó.' };
  if (c.inicio < hoy && !(original && original.inicio === c.inicio)) {
    return { campo: 'inicio', texto: 'Una campaña nueva empieza hoy o después.' };
  }
  if (diasEntre(hoy, c.inicio) > MAX_DIAS_HASTA_EL_INICIO) return { campo: 'inicio', texto: 'La campaña empieza en más de seis meses.' };
  if (diasEntre(c.inicio, c.fin) + 1 > MAX_DIAS_DE_DURACION) return { campo: 'fin', texto: 'La campaña dura más de un año.' };
  return null;
}

/**
 * CÓMO SE MUESTRA CADA CAMPAÑA. Si la revisión guardada no es de la lista que
 * está escrita (`fresca === false`), todavía se está revisando: nada de lo que
 * diga la revisión vieja vale para lo nuevo.
 */
export function estadoVisible(
  c: Campana, revision: RevisionDeCampana | undefined, fresca: boolean, hoy: string = diaBolivia(),
): { etiqueta: string; clase: 'ok' | 'espera' | 'mal' | 'apagada'; motivo: string } {
  if (!fresca || !revision) return { etiqueta: 'Revisando…', clase: 'espera', motivo: '' };
  if (revision.estado === 'rechazada') return { etiqueta: 'Rechazada', clase: 'mal', motivo: revision.motivo };
  if (revision.estado === 'fuera_del_plan') return { etiqueta: 'No se aplica', clase: 'apagada', motivo: revision.motivo };
  if (revision.estado === 'pendiente') {
    return { etiqueta: 'Sin verificar', clase: 'espera', motivo: 'No se pudo verificar ahora: vuelva a guardarla en un rato.' };
  }
  if (c.fin < hoy) return { etiqueta: 'Terminó', clase: 'apagada', motivo: '' };
  if (c.inicio > hoy) return { etiqueta: `Aprobada, empieza el ${fechaLegible(c.inicio)}`, clase: 'ok', motivo: '' };
  return { etiqueta: 'En uso', clase: 'ok', motivo: '' };
}

/** El SHA-256 corto de la lista, igual que `hashLista` del servidor; `null` si el navegador no puede. */
export async function hashListaEnNavegador(lista: readonly Campana[]): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  // Igual que `hashLista` del servidor: sin claves nuevas, la cuenta de siempre.
  const texto = JSON.stringify(lista.map((c) => (c.titulares === undefined && c.productoId === undefined && c.angulo === undefined
    && c.adIds === undefined
    ? [c.id, c.texto, c.inicio, c.fin]
    : c.adIds === undefined
      ? [c.id, c.texto, c.inicio, c.fin, c.titulares ?? null, c.productoId ?? null, c.angulo ?? null]
      : [c.id, c.texto, c.inicio, c.fin, c.titulares ?? null, c.productoId ?? null, c.angulo ?? null, c.adIds])));
  const resumen = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/** Un id nuevo con la forma que exige el servidor (`^[a-z0-9-]{1,40}$`). */
export function idNuevo(ahora: number = Date.now()): string {
  return `c${ahora.toString(36)}`;
}
