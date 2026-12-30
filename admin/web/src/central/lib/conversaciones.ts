/**
 * =============================================================================
 * CONVERSACIONES: LA LÓGICA DE LA PANTALLA, SIN REACT Y SIN FIREBASE
 * =============================================================================
 *
 * Todo lo que la pantalla DECIDE vive acá, en funciones puras, por tres razones:
 *
 *  1. Se prueba sin navegador ni emulador (`pruebas/central/conversaciones-*.test.ts`):
 *     la búsqueda por teléfono, nombre y palabra, los filtros, la lectura de
 *     documentos viejos y el «anterior / siguiente» son lo que se rompe en
 *     silencio si se toca la pantalla.
 *  2. Las CONSULTAS a Firestore se describen acá como datos (`ConsultaPlana`) y la
 *     pantalla solo las traduce a `where`/`orderBy`. Así `FORMAS_CONSULTA` es la
 *     lista exacta de formas que pueden salir, y `conversaciones-indices.test.ts`
 *     comprueba que cada una tiene su índice declarado en `firestore.indexes.json`.
 *     Una consulta nueva sin índice falla en producción (el emulador no lo exige).
 *  3. La normalización NO se escribe acá: es de Core
 *     (`functions/src/core/conversacion/normalizacion.ts`) y la pantalla la importa
 *     por ruta relativa, igual que la ingesta, la callable y los scripts. Una sola
 *     regla en cuatro lugares; si una de las cuatro cambiara por su cuenta, la
 *     búsqueda dejaría de encontrar lo ya guardado.
 *
 * LECTURA TOLERANTE. Los documentos de antes de H1 no traen ninguno de los campos
 * nuevos (`telefonoTrozos`, `nombrePalabras`, `ultimoEntranteEn`, `ventanaVenceEn`,
 * `noLeidos`, `sinLeer`). `fichaDeDocumento` los lee sin romperse: un campo ausente
 * o de otro tipo es «sin dato», y un documento sin `noLeidos`/`sinLeer` es LEÍDO.
 *
 * LA UNIDAD ES LA CONVERSACIÓN, NO LA «ATENCIÓN» (CLAUDE.md, vocabulario).
 */
import {
  MAX_PALABRAS_CONSULTA, MINIMO_DIGITOS, POR_VENCER_HORAS, PREFIJOS_PAIS_DEFECTO, VENTANA_HORAS,
  normalizarTexto, palabrasDe, soloDigitos, trozosDeTelefono,
} from '../../../../functions/src/core/conversacion/normalizacion';
import { turnoDeConversacion, type Turno } from './turno';

// Lo de Core que la pantalla y sus pruebas usan, por un solo punto de entrada.
export {
  MAX_PALABRAS_CONSULTA, MAX_PALABRAS_POR_MENSAJE, MAX_RESULTADOS_BUSQUEDA, MINIMO_DIGITOS, POR_VENCER_HORAS,
  PREFIJOS_PAIS_DEFECTO, VENTANA_HORAS, fragmento, mensajeContiene, normalizarTexto, palabraParaIndice, palabrasDe,
  prefijosValidos, raizDe, soloDigitos, trozosDeTelefono,
} from '../../../../functions/src/core/conversacion/normalizacion';

const HORA_MS = 3_600_000;

// ── Constantes de la pantalla ────────────────────────────────────────────────

/** Cuántas conversaciones trae la primera página (en vivo) y cada «Cargar más». */
export const PAGINA_LISTA = 50;
/** Tope de resultados de cada búsqueda directa a Firestore (teléfono, nombre). */
export const LIMITE_BUSQUEDA = 20;
/** Cada cuánto se vuelven a pedir los filtros que dependen del reloj (necesita humano, por vencer). */
export const RESUSCRIBIR_FILTROS_MS = 5 * 60_000;
/** Cada cuánto se refrescan los contadores con la pestaña visible, y el mínimo entre dos refrescos por cambios. */
export const CONTADORES_CADA_MS = 60_000;
export const CONTADORES_MINIMO_MS = 15_000;
/** Espera de la marca de leída: si la persona cambia de conversación enseguida, no se marca la de paso. */
export const REBOTE_MARCA_LEIDA_MS = 1_000;
/** Un teléfono internacional tiene como máximo 15 dígitos (E.164): más que eso no es un teléfono y no se consulta. */
export const MAX_DIGITOS_TELEFONO = 15;
/** Cuántos ids caben en una consulta `in` de Firestore. */
export const MAX_IDS_CONSULTA = 30;
/**
 * La conversación abierta va en la ruta (`/negocio/:t/conversaciones/:c`). `true`
 * desde que `App.tsx` declara esa ruta (H1-2). Con `false` iría en `?c=`.
 */
export const CONVERSACION_EN_LA_RUTA = true;

// ── Ids que vienen de afuera (la dirección, el servidor) ─────────────────────

/** El id de una conversación: `wa_` y el teléfono. Lo que no tenga esta forma NO se usa para armar una ruta de Firestore. */
export const esIdConversacion = (v: unknown): v is string => typeof v === 'string' && /^wa_[0-9]{8,15}$/.test(v);

/**
 * El id de un mensaje que viene de la dirección (`?m=`). Un id con «/» arma una ruta de otro nivel y `doc()` lanza; «.» y
 * «..» y los del estilo `__x__` están reservados por Firestore. Lo demás (el id lo pone la ingesta) se acepta hasta 200.
 */
export const esIdMensaje = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 200 && !v.includes('/') && v !== '.' && v !== '..' && !/^__[\s\S]*__$/.test(v);

// ── Modelo que la pantalla usa (no el documento de Firestore) ────────────────

export interface Ficha {
  id: string;
  telefono: string;
  nombre: string;
  ultimoMensaje: string;
  /** ms desde 1970; null si el documento no lo trae. */
  ultimoEn: number | null;
  /** Hora del último mensaje DEL CLIENTE: de ahí corre la ventana de 24 h. */
  ultimoEntranteEn: number | null;
  /** Cuándo vence la ventana de 24 h (`ultimoEntranteEn` + 24 h). */
  ventanaVenceEn: number | null;
  /** Cuándo se mandó la última plantilla de Retomar (lo escribe solo el servidor); `null` si nunca o no es fecha. */
  ultimaRetomadaEn: number | null;
  /** `ultimaRetomadaEn` está presente pero no es una fecha: el servidor la rechaza (falla cerrado), así que la consola no ofrece Retomar. */
  ultimaRetomadaIlegible: boolean;
  /** La línea de WhatsApp por la que escribe el cliente (`phoneNumberId`); `''` si la conversación no la trae. */
  phoneNumberId: string;
  noLeidos: number;
  sinLeer: boolean;
  /** `necesitaHumano === true` en el documento (lo escribe la ingesta: el `pase` de un saliente o el evento «transferido»). */
  necesitaHumano: boolean;
  /** El campo `turno` TAL COMO VINO del documento (lo escribe el servidor). Quién responde AHORA se decide con `turnoDeFicha`. */
  turno: unknown;
  /** `normal`, `operador` o `bloqueado` (lo anota la ingesta); '' si falta. */
  atencionEstado: string;
  noContactar: boolean;
  /** «No contactar» se encendió por un pase a recepción y no consta que el cliente lo pidiera (lo escribe el servidor). */
  noContactarSinPedido: boolean;
  /** `bloqueada === true` exacto (lo escribe solo el servidor): el asistente no le responde a este contacto. */
  bloqueada: boolean;
  telefonoTrozos: string[];
  nombrePalabras: string[];
}

export type Filtro = 'todas' | 'asistente' | 'humano' | 'noLeidas' | 'vencer';

/** Desde H2 hay «El asistente atiende»: las que no tiene una persona (ausente = asistente). */
export const FILTROS: readonly { id: Filtro; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'asistente', rotulo: 'El asistente atiende' },
  { id: 'humano', rotulo: 'Necesita humano' },
  { id: 'noLeidas', rotulo: 'No leídas' },
  { id: 'vencer', rotulo: 'Ventana por vencer' },
];

/** Los estados de atención que piden a una persona (los anota la ingesta). */
export const ESTADOS_HUMANO: readonly string[] = ['operador', 'bloqueado'];

// ── Lectura tolerante de un documento ────────────────────────────────────────

function ms(v: unknown): number | null {
  const t = v as { toMillis?: () => number } | null | undefined;
  if (!t || typeof t.toMillis !== 'function') return null;
  const n = t.toMillis();
  return Number.isFinite(n) ? n : null;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const lista = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === 'string') : []);

/**
 * El documento de Firestore → la ficha de la pantalla. Cualquier campo ausente o
 * de otro tipo es «sin dato»; nunca lanza. Un documento sin `noLeidos` ni
 * `sinLeer` (todos los de antes de H1) es un documento LEÍDO.
 */
export function fichaDeDocumento(id: string, datos: Record<string, unknown> | null | undefined): Ficha {
  const x = datos ?? {};
  const noLeidos = typeof x['noLeidos'] === 'number' && Number.isFinite(x['noLeidos']) ? Math.max(0, Math.floor(x['noLeidos'])) : 0;
  return {
    id,
    telefono: str(x['telefono']) || id.replace(/^wa_/, ''),
    nombre: str(x['nombreContacto']),
    ultimoMensaje: str(x['ultimoMensaje']),
    ultimoEn: ms(x['ultimoEn']),
    ultimoEntranteEn: ms(x['ultimoEntranteEn']),
    ventanaVenceEn: ms(x['ventanaVenceEn']),
    ultimaRetomadaEn: ms(x['ultimaRetomadaEn']),
    ultimaRetomadaIlegible: x['ultimaRetomadaEn'] !== undefined && ms(x['ultimaRetomadaEn']) === null,
    phoneNumberId: str(x['phoneNumberId']).slice(0, 40),
    noLeidos,
    sinLeer: x['sinLeer'] === true,
    necesitaHumano: x['necesitaHumano'] === true,
    turno: x['turno'],
    atencionEstado: str(x['atencionEstado']),
    noContactar: x['noContactar'] === true,
    noContactarSinPedido: x['noContactar'] === true && x['noContactarSinPedido'] === true,
    bloqueada: x['bloqueada'] === true,
    telefonoTrozos: lista(x['telefonoTrozos']),
    nombrePalabras: lista(x['nombrePalabras']),
  };
}

// ── Las consultas, descritas como datos ──────────────────────────────────────

export type OperadorConsulta = '==' | 'in' | 'array-contains' | '>' | '>=' | '<' | '<=';
export interface Restriccion { campo: string; op: OperadorConsulta; valor: string | number | boolean | string[] }
export interface Orden { campo: string; dir: 'asc' | 'desc' }
/**
 * Una consulta sobre `tenants/{t}/conversaciones`, sin Firestore. Los campos de fecha llevan ms. `alguna` es un «o»:
 * basta con UNA de esas restricciones, además de todas las de `restricciones`. Firestore no repite documentos.
 */
export interface ConsultaPlana { restricciones: Restriccion[]; alguna?: Restriccion[]; orden: Orden[]; limite?: number }
/** La forma de una consulta: lo que decide qué índice necesita (sin los valores). Cada rama de `alguna` pide el suyo. */
export interface FormaConsulta {
  id: string; filtros: { campo: string; op: OperadorConsulta }[]; alguna?: { campo: string; op: OperadorConsulta }[]; orden: Orden[];
}

/** Campos cuyo valor, en una `Restriccion`, son ms y hay que convertir a Timestamp. */
export const CAMPOS_FECHA: readonly string[] = ['ultimoEn', 'ventanaVenceEn'];

/**
 * TODAS las formas de consulta que la pantalla puede mandar a Firestore. La prueba
 * `conversaciones-indices.test.ts` exige que cada una tenga su índice declarado
 * en `firestore.indexes.json` y que `formaDe(...)` de lo que la pantalla arma
 * esté en esta lista: una consulta nueva se agrega acá, con su índice.
 */
export const FORMAS_CONSULTA: readonly FormaConsulta[] = [
  { id: 'todas', filtros: [], orden: [{ campo: 'ultimoEn', dir: 'desc' }] },
  {
    id: 'humano',
    filtros: [{ campo: 'ultimoEn', op: '>=' }],
    alguna: [{ campo: 'atencionEstado', op: 'in' }, { campo: 'necesitaHumano', op: '==' }],
    orden: [{ campo: 'ultimoEn', dir: 'desc' }],
  },
  { id: 'noLeidas', filtros: [{ campo: 'sinLeer', op: '==' }], orden: [{ campo: 'ultimoEn', dir: 'desc' }] },
  {
    id: 'vencer',
    filtros: [{ campo: 'ventanaVenceEn', op: '>' }, { campo: 'ventanaVenceEn', op: '<=' }],
    orden: [{ campo: 'ventanaVenceEn', dir: 'asc' }],
  },
  { id: 'telefono-trozos', filtros: [{ campo: 'telefonoTrozos', op: 'array-contains' }], orden: [] },
  { id: 'telefono-prefijo', filtros: [{ campo: 'telefono', op: '>=' }, { campo: 'telefono', op: '<' }], orden: [] },
  { id: 'nombre', filtros: [{ campo: 'nombrePalabras', op: 'array-contains' }], orden: [] },
  // Las fichas de los resultados de la búsqueda por palabra, de una sola vez (en vez de un `getDoc` por resultado).
  { id: 'ids', filtros: [{ campo: '__name__', op: 'in' }], orden: [] },
  // H2: cuántas tienen una persona (para el número de «El asistente atiende»: todas menos estas). Un solo campo: sin índice compuesto.
  { id: 'turno-persona', filtros: [{ campo: 'turno.responde', op: '==' }], orden: [] },
  // «Bloqueados»: un solo campo, sin orden (se ordena en el cliente): sin índice compuesto.
  { id: 'bloqueadas', filtros: [{ campo: 'bloqueada', op: '==' }], orden: [] },
];

/** La forma (sin valores) de una consulta concreta. */
export function formaDe(c: ConsultaPlana): Omit<FormaConsulta, 'id'> {
  const sinValor = (r: Restriccion) => ({ campo: r.campo, op: r.op });
  return {
    filtros: c.restricciones.map(sinValor),
    ...(c.alguna ? { alguna: c.alguna.map(sinValor) } : {}),
    orden: c.orden.map((o) => ({ ...o })),
  };
}

/** La consulta de cada filtro de la lista. Con `limite` = una página; sin él, para contar. */
export function consultaDeFiltro(filtro: Filtro, ahora: number, limite?: number): ConsultaPlana {
  const con = (c: ConsultaPlana): ConsultaPlana => (limite === undefined ? c : { ...c, limite });
  switch (filtro) {
    case 'todas':
    // «El asistente atiende» pide la misma página que «Todas» y descarta en pantalla las que tiene una persona: una
    // consulta de «el campo no existe o no es persona» no se puede hacer en Firestore (`!=` deja afuera los documentos sin campo).
    case 'asistente':
      return con({ restricciones: [], orden: [{ campo: 'ultimoEn', dir: 'desc' }] });
    case 'humano':
      // Solo las de las últimas 24 h: «necesita humano» de hace una semana ya no es una urgencia.
      return con({
        restricciones: [{ campo: 'ultimoEn', op: '>=', valor: ahora - VENTANA_HORAS * HORA_MS }],
        alguna: [
          { campo: 'atencionEstado', op: 'in', valor: [...ESTADOS_HUMANO] },
          { campo: 'necesitaHumano', op: '==', valor: true },
        ],
        orden: [{ campo: 'ultimoEn', dir: 'desc' }],
      });
    case 'noLeidas':
      return con({ restricciones: [{ campo: 'sinLeer', op: '==', valor: true }], orden: [{ campo: 'ultimoEn', dir: 'desc' }] });
    case 'vencer':
      return con({
        restricciones: [
          { campo: 'ventanaVenceEn', op: '>', valor: ahora },
          { campo: 'ventanaVenceEn', op: '<=', valor: ahora + POR_VENCER_HORAS * HORA_MS },
        ],
        orden: [{ campo: 'ventanaVenceEn', dir: 'asc' }],
      });
  }
}

/** Las conversaciones que tiene una persona (solo se cuentan; con `turno.responde == 'persona'`). */
export function consultaDePersona(): ConsultaPlana {
  return { restricciones: [{ campo: 'turno.responde', op: '==', valor: 'persona' }], orden: [] };
}

/** Los contactos bloqueados (`bloqueada == true`): sin orden ni límite de índice; la pantalla los ordena por fecha de bloqueo. */
/** Tope de la lista de bloqueados: cada administrador con la consola abierta lee a lo sumo estas filas. */
export const LIMITE_BLOQUEADAS = 200;

export function consultaDeBloqueadas(): ConsultaPlana {
  return { restricciones: [{ campo: 'bloqueada', op: '==', valor: true }], orden: [], limite: LIMITE_BLOQUEADAS };
}

/** ¿El filtro depende del reloj? Esos se vuelven a pedir cada 5 minutos. */
export const filtroConReloj = (f: Filtro): boolean => f === 'humano' || f === 'vencer';

/**
 * Las consultas de una búsqueda por teléfono (≥ 4 dígitos): los «trozos» (finales
 * del número, para los últimos 4/8 dígitos) y un rango por prefijo del `telefono`
 * con lo escrito tal cual y completado con cada prefijo de país del comercio.
 */
export function consultasDeTelefono(digitos: string, prefijos: readonly string[]): ConsultaPlana[] {
  if (digitos.length < MINIMO_DIGITOS) return [];
  const comienzos = [digitos, ...prefijos.map((p) => p + digitos)].filter((c, i, todos) => todos.indexOf(c) === i);
  return [
    { restricciones: [{ campo: 'telefonoTrozos', op: 'array-contains', valor: digitos }], orden: [], limite: LIMITE_BUSQUEDA },
    ...comienzos.map((c): ConsultaPlana => ({
      restricciones: [{ campo: 'telefono', op: '>=', valor: c }, { campo: 'telefono', op: '<', valor: c + '\uf8ff' }],
      orden: [], limite: LIMITE_BUSQUEDA,
    })),
  ];
}

/** La consulta por nombre: la palabra más selectiva (`nombrePalabras` guarda las raíces). */
export function consultaDeNombre(palabra: string): ConsultaPlana {
  return { restricciones: [{ campo: 'nombrePalabras', op: 'array-contains', valor: palabra }], orden: [], limite: LIMITE_BUSQUEDA };
}

/**
 * Varias conversaciones por su id en UNA consulta (`documentId() in […]`, hasta 30). Solo entran los ids con forma de
 * conversación, sin repetir; sin ninguno válido no hay consulta (`null`).
 */
export function consultaDeIds(ids: readonly string[]): ConsultaPlana | null {
  const validos = [...new Set(ids.filter(esIdConversacion))].slice(0, MAX_IDS_CONSULTA);
  return validos.length === 0 ? null : { restricciones: [{ campo: '__name__', op: 'in', valor: validos }], orden: [] };
}

// ── Qué es lo que la persona escribió en el buscador ─────────────────────────

export type Consulta =
  | { tipo: 'vacia' }
  | { tipo: 'corta'; digitos: string }
  | { tipo: 'telefono'; digitos: string }
  | { tipo: 'larga'; digitos: string }
  | { tipo: 'texto'; texto: string; palabras: string[] };

/**
 * Un buscador, dos búsquedas. Si lo escrito son solo cifras (con +, espacios,
 * guiones o paréntesis, como se pega un número) es un teléfono; si no, es texto.
 *
 * EL «00» INICIAL. Un número pegado como «00 591 …» (marcación internacional)
 * quita el «00»: lo que se guarda es «591…». Pero «0047» (los últimos 4) y
 * «00000047» (el número sin prefijo) también empiezan en «00» y NO son marcación
 * internacional: por eso solo se quita con 11 dígitos o más, que es lo que mide
 * un número con prefijo de país y «00» delante. Con más de 15 dígitos (el máximo de un teléfono) no es un
 * teléfono: es `larga` y no se consulta.
 */
export function clasificarConsulta(crudo: string): Consulta {
  const q = crudo.trim();
  if (!q) return { tipo: 'vacia' };
  if (/^[\d\s+\-().]+$/.test(q)) {
    let digitos = soloDigitos(q);
    if (!digitos) return { tipo: 'vacia' };
    if (digitos.startsWith('00') && digitos.length >= 11) digitos = digitos.slice(2);
    if (digitos.length > MAX_DIGITOS_TELEFONO) return { tipo: 'larga', digitos: digitos.slice(0, MAX_DIGITOS_TELEFONO) };
    return digitos.length < MINIMO_DIGITOS ? { tipo: 'corta', digitos } : { tipo: 'telefono', digitos };
  }
  return { tipo: 'texto', texto: normalizarTexto(q).trim(), palabras: palabrasDe(q, MAX_PALABRAS_CONSULTA) };
}

/**
 * ¿El teléfono coincide con lo escrito? Devuelve el MEJOR tipo de coincidencia
 * (para ordenar) o null.
 *
 *   completo   el número entero, con o sin el prefijo del país
 *   final      lo escrito es el final del número (últimos 4, últimos 8…)
 *   inicio     lo escrito es el comienzo del número, con prefijo
 *   sin-prefijo  lo escrito es el comienzo del número SIN el prefijo del país
 *              (se completa con el prefijo del comercio)
 */
export type TipoCoincidenciaTelefono = 'completo' | 'final' | 'inicio' | 'sin-prefijo';

export function coincidenciaTelefono(
  telefono: string, trozos: readonly string[] | undefined, digitos: string,
  prefijos: readonly string[] = PREFIJOS_PAIS_DEFECTO,
): TipoCoincidenciaTelefono | null {
  if (digitos.length < MINIMO_DIGITOS) return null;
  const tel = soloDigitos(telefono);
  if (!tel) return null;
  if (tel === digitos) return 'completo';
  for (const p of prefijos) if (tel === p + digitos) return 'completo';
  const finales = trozos && trozos.length ? trozos : trozosDeTelefono(tel);   // documento viejo: se calcula acá
  if (finales.includes(digitos)) return 'final';
  if (tel.startsWith(digitos)) return 'inicio';
  for (const p of prefijos) if (tel.startsWith(p + digitos)) return 'sin-prefijo';
  return null;
}

const PESO_TELEFONO: Record<TipoCoincidenciaTelefono, number> = {
  completo: 0, final: 1, 'sin-prefijo': 2, inicio: 3,
};

export interface ResultadoTelefono { ficha: Ficha; tipo: TipoCoincidenciaTelefono }

/** Las fichas que coinciden con el teléfono, lo más específico primero y, a igualdad, lo más reciente. */
export function buscarPorTelefono(
  fichas: readonly Ficha[], digitos: string, prefijos: readonly string[] = PREFIJOS_PAIS_DEFECTO,
): ResultadoTelefono[] {
  const salida: ResultadoTelefono[] = [];
  for (const ficha of fichas) {
    const tipo = coincidenciaTelefono(ficha.telefono, ficha.telefonoTrozos, digitos, prefijos);
    if (tipo) salida.push({ ficha, tipo });
  }
  return salida.sort((a, b) => PESO_TELEFONO[a.tipo] - PESO_TELEFONO[b.tipo] || (b.ficha.ultimoEn ?? 0) - (a.ficha.ultimoEn ?? 0));
}

/** Por nombre del contacto: todas las palabras escritas tienen que estar en el nombre. */
export function buscarPorNombre(fichas: readonly Ficha[], texto: string): Ficha[] {
  const partes = normalizarTexto(texto).split(/\s+/).filter(Boolean);
  if (!partes.length) return [];
  return fichas.filter((f) => {
    const n = normalizarTexto(f.nombre);
    return partes.every((p) => n.includes(p));
  });
}

/** Une listas de fichas por id; en un id repetido gana la ÚLTIMA (la más reciente de las que se pasan). */
export function unirFichas(...listas: readonly (readonly Ficha[])[]): Ficha[] {
  const m = new Map<string, Ficha>();
  for (const l of listas) for (const f of l) m.set(f.id, f);
  return [...m.values()];
}

// ── Ventana de 24 h ──────────────────────────────────────────────────────────

export type EstadoVentana = 'sin-dato' | 'abierta' | 'por-vencer' | 'cerrada';

export interface Ventana { estado: EstadoVentana; restanteMs: number }

/**
 * La ventana corre desde el ÚLTIMO MENSAJE DEL CLIENTE (`ultimoEntranteEn`), no
 * desde el último mensaje de la conversación: un mensaje del asistente o de una
 * persona no la abre ni la prolonga. SIN DATO (`null`: todas las conversaciones
 * de antes de H1) no es «cerrada»: no se sabe, y la pantalla no pinta pastilla.
 */
export function ventanaDe(ultimoEntranteEn: number | null, ahora: number): Ventana {
  if (ultimoEntranteEn === null) return { estado: 'sin-dato', restanteMs: 0 };
  const restanteMs = ultimoEntranteEn + VENTANA_HORAS * HORA_MS - ahora;
  if (restanteMs <= 0) return { estado: 'cerrada', restanteMs: 0 };
  return { estado: restanteMs <= POR_VENCER_HORAS * HORA_MS ? 'por-vencer' : 'abierta', restanteMs };
}

// «Por vencer» incluye el límite: le quedan 6 h o menos. Es el mismo criterio de la consulta del filtro
// (`ventanaVenceEn <= ahora + 6 h`) y de `cumpleFiltro`, para que la pastilla y la lista nunca se contradigan.

/** La ventana de una ficha: de `ultimoEntranteEn`, o de `ventanaVenceEn` − 24 h si solo viene ese. */
export function ventanaDeFicha(f: Pick<Ficha, 'ultimoEntranteEn' | 'ventanaVenceEn'>, ahora: number): Ventana {
  const desde = f.ultimoEntranteEn ?? (f.ventanaVenceEn !== null ? f.ventanaVenceEn - VENTANA_HORAS * HORA_MS : null);
  return ventanaDe(desde, ahora);
}

/** «3 h 20 min», «45 min», «menos de 1 min». */
export function textoRestante(ms: number): string {
  if (ms <= 0) return 'cerrada';
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'menos de 1 min';
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
}

// ── Filtros ──────────────────────────────────────────────────────────────────

/**
 * «Necesita humano» (decisión P2): `necesitaHumano === true` (el pase a recepción) o un estado de atención que pide a
 * una persona (`operador`, `bloqueado`), en los dos casos con la conversación activa en las últimas 24 h. El mismo
 * criterio de la consulta del filtro.
 */
export function necesitaHumanoDe(f: Ficha, ahora: number): boolean {
  if (f.ultimoEn === null || f.ultimoEn < ahora - VENTANA_HORAS * HORA_MS) return false;
  return f.necesitaHumano || ESTADOS_HUMANO.includes(f.atencionEstado);
}

/**
 * ¿Responde una persona AHORA? El mismo veredicto del servidor (`turnoVigente` de Core): un turno vencido por inactividad
 * o por la ventana de 24 h, devuelto, ilegible o con fechas rotas es «responde el asistente» (`null`).
 */
export function turnoDeFicha(f: Pick<Ficha, 'turno' | 'ultimoEntranteEn'>, ahora: number, inactividadMs?: number): Turno | null {
  return turnoDeConversacion(f.turno, f.ultimoEntranteEn, ahora, inactividadMs);
}

/** Qué filtros cumple una conversación (el mismo criterio que la consulta del servidor). */
export function cumpleFiltro(f: Ficha, filtro: Filtro, ahora: number): boolean {
  switch (filtro) {
    case 'todas': return true;
    case 'asistente': return turnoDeFicha(f, ahora) === null;
    case 'humano': return necesitaHumanoDe(f, ahora);
    case 'noLeidas': return f.sinLeer;
    case 'vencer': return f.ventanaVenceEn !== null && f.ventanaVenceEn > ahora && f.ventanaVenceEn <= ahora + POR_VENCER_HORAS * HORA_MS;
  }
}

/**
 * Aplica el filtro. `fijadas` son las conversaciones que la persona abrió con el
 * filtro puesto: se quedan en la lista aunque al abrirlas dejen de cumplirlo
 * (una «no leída» deja de serlo al leerla). Sin esto la lista salta bajo los
 * dedos, y «siguiente» saltearía conversaciones: el que recorre las no leídas
 * con el teclado perdería su lugar.
 */
export function aplicarFiltro(
  fichas: readonly Ficha[], filtro: Filtro, ahora: number, fijadas: ReadonlySet<string> = new Set(),
): Ficha[] {
  return fichas.filter((f) => fijadas.has(f.id) || cumpleFiltro(f, filtro, ahora));
}

/** Más reciente arriba, como WhatsApp; «por vencer» ordena por la que vence antes. */
export function ordenarPara(filtro: Filtro, fichas: readonly Ficha[]): Ficha[] {
  if (filtro === 'vencer') {
    return [...fichas].sort((a, b) => (a.ventanaVenceEn ?? Infinity) - (b.ventanaVenceEn ?? Infinity) || (b.ultimoEn ?? 0) - (a.ultimoEn ?? 0));
  }
  return [...fichas].sort((a, b) => (b.ultimoEn ?? 0) - (a.ultimoEn ?? 0));
}

export const ordenarPorReciente = (fichas: readonly Ficha[]): Ficha[] => ordenarPara('todas', fichas);

/**
 * La lista que se ve: la primera página EN VIVO, las páginas anteriores (sin vivo)
 * y las fijadas (las abiertas con el filtro puesto, que se quedan aunque ya no lo
 * cumplan). En un id repetido gana la versión más fresca: en vivo > fijada >
 * página anterior (una página anterior es una foto de cuando se pidió).
 */
export function mezclarLista(
  filtro: Filtro, enVivo: readonly Ficha[], anteriores: readonly Ficha[], fijadas: ReadonlyMap<string, Ficha> = new Map(),
): Ficha[] {
  return ordenarPara(filtro, unirFichas(anteriores, [...fijadas.values()], enVivo));
}

/** Los contadores de los chips: `null` = todavía no se pudo contar (no se inventa un cero). */
export type Contadores = Record<Filtro, number | null>;
export const CONTADORES_VACIOS: Contadores = { todas: null, asistente: null, humano: null, noLeidas: null, vencer: null };

/** «El asistente atiende» = todas menos las que tiene una persona; sin alguno de los dos números, sin número (no se inventa). */
export function contadorAsistente(todas: number | null, conPersona: number | null): number | null {
  return todas === null || conPersona === null ? null : Math.max(0, todas - conPersona);
}

// ── Marcar leída ─────────────────────────────────────────────────────────────

/**
 * ¿Quién puede escribir la gestión de una conversación (marcar leída, «No contactar»)? Solo admin u oper del negocio.
 * El propietario de NovuChat ve con una ventana de soporte y NUNCA escribe; el rol de la ingesta tampoco.
 */
export function puedeGestionarConversaciones(rol: string | null, propietario: boolean): boolean {
  return !propietario && (rol === 'admin' || rol === 'oper');
}

/**
 * ¿Hay que escribir `{noLeidos: 0, sinLeer: false}`? Solo si quien mira puede gestionar (admin u oper del negocio;
 * el propietario NUNCA marca), el comercio está `activo` (con el comercio suspendido las reglas niegan la escritura:
 * intentarla en cada render sería un bucle de escrituras negadas), la pestaña está visible y hay algo por marcar. Un
 * documento viejo (sin los campos) no se toca: ya es «leído».
 *
 * `fallo` es el `noLeidos` que tenía la conversación cuando la última marca FALLÓ (rol revocado, red): no se
 * reintenta mientras `noLeidos` siga valiendo lo mismo (ver `marcaBloqueada`).
 */
export function debeMarcarLeida(a: {
  rol: string | null; propietario: boolean; comercioActivo: boolean; visible: boolean;
  noLeidos: number; sinLeer: boolean; fallo?: number;
}): boolean {
  if (!puedeGestionarConversaciones(a.rol, a.propietario)) return false;
  if (!a.comercioActivo) return false;
  if (!a.visible) return false;
  if (marcaBloqueada(a.fallo, a.noLeidos)) return false;
  return a.noLeidos > 0 || a.sinLeer;
}

/**
 * ¿La última marca fallida sigue «pegada»? Sí mientras `noLeidos` valga lo mismo que cuando falló: nada cambió, volver a
 * intentar sería el bucle. Si `noLeidos` es OTRO valor (creció, o bajó —lo marcó otra persona— y volvió a subir: fallo=5,
 * luego 0, luego 2) hay algo distinto que marcar y se reintenta. También se consulta justo antes de escribir.
 */
export function marcaBloqueada(fallo: number | undefined, noLeidos: number): boolean {
  return fallo !== undefined && noLeidos === fallo;
}

/** ¿El error de la búsqueda por palabra es de un cursor que ya no sirve? Entonces «Más resultados» se quita (no se puede reintentar). */
export function cursorInvalidado(codigo: unknown, habiaCursor: boolean): boolean {
  return habiaCursor && typeof codigo === 'string' && codigo.replace(/^functions\//, '') === 'invalid-argument';
}

// ── La paginación de la lista: qué respuesta de «Cargar más» todavía vale ─────

/**
 * `epoca` cambia cada vez que lo que se pidió deja de ser cierto; una respuesta de «Cargar más» que salió en otra
 * época se DESCARTA (si se aceptara, abriría un hueco: la lista en vivo ya se movió y la página vieja no empalma).
 * Las tres carreras:
 *  1. entra una conversación nueva a la primera página mientras `getDocs` vuela → `alSnapshot(…, entro=true)`;
 *  2. el oyente se vuelve a suscribir (filtro con reloj cada 5 min) → `alSuscribir`;
 *  3. cambia el filtro o el negocio → también `alSuscribir`.
 */
export interface Paginacion { epoca: number; hayAnteriores: boolean }
export const PAGINACION_INICIAL: Paginacion = { epoca: 0, hayAnteriores: false };

export const alSuscribir = (p: Paginacion): Paginacion => ({ epoca: p.epoca + 1, hayAnteriores: false });
/** Un snapshot en vivo. `entro`: llegó a la primera página una conversación que no estaba. */
export const alSnapshot = (p: Paginacion, entro: boolean): Paginacion => (entro ? alSuscribir(p) : p);
/** ¿La respuesta que salió en `epocaCapturada` todavía vale? */
export const respuestaVigente = (p: Paginacion, epocaCapturada: number): boolean => p.epoca === epocaCapturada;
/** Se aceptó una página: desde ahora hay anteriores cargadas. */
export const alAceptarPagina = (p: Paginacion): Paginacion => (p.hayAnteriores ? p : { ...p, hayAnteriores: true });

// ── Lo que dice la lista cuando no hay renglones ─────────────────────────────

/**
 * El texto de la lista vacía. En una búsqueda por palabra, `buscarConversaciones` mira hasta 3 lotes de 20 por llamada y
 * puede devolver `resultados: []` con un cursor: «no hay nada en lo reciente, pero se puede buscar más atrás». Eso NO es
 * «nada coincide»: decirlo junto al botón «Más resultados» sería contradictorio. Sin cursor, sí es «nada coincide».
 */
export function textoListaVacia(a: { enBusqueda: boolean; hayMasPalabra: boolean; filtro: Filtro; hayMas?: boolean }): string {
  if (a.enBusqueda) return a.hayMasPalabra ? 'Sin resultados recientes; buscar más atrás' : 'Nada coincide con lo que escribió.';
  // Un filtro que se aplica sobre lo ya cargado («El asistente atiende») puede dejar la página vacía con más por traer: no es «no hay».
  if (a.filtro !== 'todas' && a.hayMas) return 'Ninguna de las conversaciones cargadas cumple este filtro; hay más para cargar.';
  return a.filtro === 'todas' ? 'Todavía no hay conversaciones.' : 'Ninguna conversación cumple este filtro.';
}

// ── Resaltar lo buscado en un fragmento (partiendo la cadena, nunca con HTML) ─

export interface TramoTexto { texto: string; resaltado: boolean }

/**
 * Parte `texto` en tramos, marcando los que contienen alguna de las `palabras` buscadas (ya normalizadas con `palabrasDe`).
 * La comparación es sin tildes ni mayúsculas y por RAÍZ («alfajor» marca «alfajores» entero, hasta el final de la palabra).
 * Devuelve solo texto: quien lo pinta lo hace con <TextoSeguro>, nunca como HTML. Los tramos, juntos, son EXACTAMENTE el texto.
 */
export function partirResaltado(texto: string, palabras: readonly string[]): TramoTexto[] {
  if (typeof texto !== 'string' || texto === '') return [];
  // El texto normalizado carácter por carácter, recordando de qué carácter original sale cada letra.
  const origen: number[] = [];
  let plano = '';
  const originales = [...texto];
  let pos = 0;
  const inicio: number[] = [];
  originales.forEach((c) => {
    inicio.push(pos);
    const n = normalizarTexto(c);
    for (let k = 0; k < n.length; k++) origen.push(inicio.length - 1);
    plano += n;
    pos += c.length;
  });
  const marcado = new Array<boolean>(originales.length).fill(false);
  for (const palabra of palabras) {
    if (palabra.length === 0) continue;
    let desde = 0;
    for (;;) {
      const i = plano.indexOf(palabra, desde);
      if (i < 0) break;
      const primero = origen[i] ?? 0;
      let ultimo = origen[i + palabra.length - 1] ?? primero;
      // hasta el final de la palabra que contiene la coincidencia
      while (ultimo + 1 < originales.length && /[\p{L}\p{N}]/u.test(originales[ultimo + 1] ?? '')) ultimo++;
      for (let k = primero; k <= ultimo; k++) marcado[k] = true;
      desde = i + palabra.length;
    }
  }
  const tramos: TramoTexto[] = [];
  originales.forEach((c, k) => {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ultimo.resaltado === marcado[k]) ultimo.texto += c;
    else tramos.push({ texto: c, resaltado: marcado[k] === true });
  });
  return tramos;
}

// ── Iniciales del avatar ─────────────────────────────────────────────────────

/** «Ximena P.» → «XP»; un teléfono con «+» → «#». */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const a = partes[0]?.[0] ?? '#';
  const b = partes.length > 1 ? (partes[1]?.[0] ?? '') : '';
  return (a + b).toUpperCase().replace('+', '#');
}

// ── Errores de la búsqueda por palabra (callable `buscarConversaciones`) ─────

/**
 * El texto para quien busca, según el CÓDIGO del error (`e.code`) y nunca su
 * `message`: el mensaje de una Function puede traer detalles internos y no
 * está pensado para la pantalla. Los códigos son los de `firebase/functions`
 * (`functions/<código>`); también se aceptan sin el prefijo.
 */
export function textoErrorBusqueda(codigo: unknown, conCursor = false): string {
  const c = typeof codigo === 'string' ? codigo.replace(/^functions\//, '') : '';
  switch (c) {
    case 'unauthenticated': return 'Su sesión venció. Vuelva a ingresar para buscar.';
    case 'permission-denied': return 'No tiene permiso para buscar en estas conversaciones.';
    case 'invalid-argument': return conCursor ? 'La búsqueda cambió; vuelva a buscar.' : 'Escriba al menos una palabra de 3 letras.';
    case 'resource-exhausted': return 'Alcanzó el tope de búsquedas por hora o por día.';
    // Una Function que todavía no se desplegó llega como `not-found` o, según el camino, como `internal`: el mismo aviso.
    case 'not-found':
    case 'internal': return 'La búsqueda por palabra todavía no está disponible. Puede buscar por teléfono o por nombre.';
    default: return 'La búsqueda por palabra no está disponible en este momento. Intente de nuevo.';
  }
}

// ── Anterior / siguiente ─────────────────────────────────────────────────────

/**
 * La conversación vecina en la lista que se está viendo. No da la vuelta: en el
 * borde se queda donde está (devuelve null), porque saltar de la última a la
 * primera desorienta a quien recorre una lista larga. Si la actual no está en
 * la lista (se filtró, o no hay ninguna abierta), «siguiente» va a la primera y
 * «anterior» a la última.
 */
export function vecina(ids: readonly string[], actual: string | null, direccion: 1 | -1): string | null {
  if (!ids.length) return null;
  const i = actual === null ? -1 : ids.indexOf(actual);
  if (i < 0) return direccion === 1 ? (ids[0] ?? null) : (ids[ids.length - 1] ?? null);
  const j = i + direccion;
  return j < 0 || j >= ids.length ? null : (ids[j] ?? null);
}

// ── Rutas ────────────────────────────────────────────────────────────────────

/**
 * La dirección de una conversación: `/negocio/:t/conversaciones/:c` y, si viene de
 * una búsqueda, `?m=<mensaje>` para saltar a él. Todo escapado.
 */
export function rutaConversaciones(tenantId: string, conversacionId?: string | null, mensajeId?: string | null): string {
  const base = `/negocio/${encodeURIComponent(tenantId)}/conversaciones`;
  if (!conversacionId) return base;
  if (CONVERSACION_EN_LA_RUTA) {
    return `${base}/${encodeURIComponent(conversacionId)}${mensajeId ? `?m=${encodeURIComponent(mensajeId)}` : ''}`;
  }
  const p = new URLSearchParams({ c: conversacionId });
  if (mensajeId) p.set('m', mensajeId);
  return `${base}?${p.toString()}`;
}

// ── Etiquetas de hora (siempre en hora de Bolivia, UTC-4 fijo) ───────────────

const BO_MS = -4 * HORA_MS;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function enBolivia(ms: number) {
  const d = new Date(ms + BO_MS);
  return {
    dia: Math.floor((ms + BO_MS) / 86_400_000),
    h: d.getUTCHours(), min: d.getUTCMinutes(), sem: d.getUTCDay(),
    d: d.getUTCDate(), m: d.getUTCMonth() + 1, a: d.getUTCFullYear(),
  };
}
const dos = (n: number) => String(n).padStart(2, '0');

export function horaCorta(ms: number): string {
  const b = enBolivia(ms);
  return `${dos(b.h)}:${dos(b.min)}`;
}

/** La hora de la ficha: hoy «14:05», ayer «Ayer», esta semana el día, antes la fecha. */
export function etiquetaFicha(ms: number | null, ahora: number): string {
  if (ms === null) return '';
  const b = enBolivia(ms);
  const dif = enBolivia(ahora).dia - b.dia;
  if (dif <= 0) return horaCorta(ms);
  if (dif === 1) return 'Ayer';
  if (dif < 7) return DIAS[b.sem] ?? '';
  return `${dos(b.d)}/${dos(b.m)}/${String(b.a).slice(2)}`;
}

/** El separador de día dentro del hilo. */
export function etiquetaDia(ms: number, ahora: number): string {
  const b = enBolivia(ms);
  const dif = enBolivia(ahora).dia - b.dia;
  if (dif === 0) return 'Hoy';
  if (dif === 1) return 'Ayer';
  return `${dos(b.d)}/${dos(b.m)}/${b.a}`;
}

export function mismoDia(a: number, b: number): boolean {
  return enBolivia(a).dia === enBolivia(b).dia;
}
