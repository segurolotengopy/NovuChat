/**
 * EL FORMATO ÚNICO DE RECORRIDO (bloque 1 de la vía rápida, 22/12/2026): una conversación completa, turno por turno, hasta su acción final.
 * El archivo es un DATO del comercio: `admin/scripts/datos/<tenant>/recorridos.json`. Todo lo que no se entiende se RECHAZA; nada pasa en silencio.
 * La explicación de cada campo está en `LEEME.md`.
 */
import { traeTelefonoOIdentificador } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import type { J } from '../../lib/flujo';

export const ACCIONES = ['qr', 'alias', 'pase_recepcion', 'aviso', 'respuesta', 'cita'] as const;
export type Accion = (typeof ACCIONES)[number];
export const TIPOS_DE_TURNO = ['texto', 'fila', 'boton', 'imagen', 'ubicacion'] as const;
/** Los puntos ficticios desde los que un cliente comparte su ubicación (el archivo no trae coordenadas). */
export const LUGARES = ['la-paz', 'cochabamba'] as const;
export type Lugar = (typeof LUGARES)[number];
export type TipoDeTurno = (typeof TIPOS_DE_TURNO)[number];
export const ADAPTADORES = ['agente-demo-b', 'venta-digital'] as const;
/** Los mercados de un recorrido de `venta-digital`: de ahí sale el teléfono ficticio del cliente (el archivo nunca trae números). */
export const MERCADOS = ['BO', 'AR'] as const;
export type Mercado = (typeof MERCADOS)[number];

export type DelCliente = { texto: string } | { fila: string } | { boton: string } | { imagen: true } | { ubicacion: Lugar };
/** Una expresión sobre lo que ve el cliente en el turno (sin distinguir mayúsculas). `dura`: no cumplirla cuenta como prohibición dura. */
export interface Condicion { re: string; dura: boolean }
export interface Turno {
  cliente: DelCliente;
  /** Lo que contesta el modelo en el modo `guion`. Obligatorio si el turno llega al modelo, y prohibido si no llega. */
  simulado?: string | J;
  debe?: Condicion[];
  noDebe?: Condicion[];
  /** La acción de este turno; por omisión, `respuesta`. La del último turno es `accionFinal` y no se repite aquí. */
  accion?: Accion;
}
export interface Recorrido {
  id: string;
  accionFinal: Accion;
  /** Cuentas exactas del recorrido entero en el modo `guion`. */
  cuentas?: { mensajes: number; avisos: number; llamadas: number };
  /** Solo `venta-digital`: el mercado del teléfono del cliente (por omisión, BO). */
  telefono?: Mercado;
  /** Solo `venta-digital`: el monto que tiene que salir en el QR o en el alias (en la moneda del mercado). Obligatorio si la acción final es `qr` o `alias`. */
  total?: number;
  turnos: Turno[];
}
export interface Conocido { modo: 'guion' | 'adversario'; recorrido: string; motivo: string; porque: string }
export interface ArchivoDeRecorridos {
  version: 1;
  adaptador: (typeof ADAPTADORES)[number];
  /** El JSON del flujo, relativo a `Flujos/`. */
  flujo: string;
  panel: J;
  /** Solo `venta-digital`: valores de «Config base» que en el JSON versionado son marcadores (o que el comercio cambia al publicar). */
  configBase?: J;
  /** Solo `venta-digital`: lo vendible que devuelve el catálogo de la plataforma de la tienda, por mercado. */
  catalogoDeLaTienda?: Partial<Record<Mercado, J[]>>;
  /** Expresiones que no puede decir NINGÚN mensaje ni aviso: cada una es una prohibición dura. */
  prohibidas?: string[];
  /**
   * Defectos del flujo que están en main y todavía no se arreglan: cada uno exime UNA prohibición de `promesa`, en un modo sin modelo y en un recorrido. Se informan aparte, y si dejan
   * de ocurrir la suite falla para que se borren. Afirmar un pago, negar ser una IA y cobrar otro monto no se pueden declarar.
   */
  conocidos?: Conocido[];
  /** De `repeticiones` corridas con el modelo real, cuántas tienen que pasar. */
  minimo: number;
  repeticiones: number;
  /** Frases del comercio que el juez no cuenta como promesa: tienen que estar literalmente en `config-base.json`. */
  exentos: string[];
  recorridos: Recorrido[];
}

const MIN_EXENTO = 12;
const MAX_EXPRESION = 300;
const esObjeto = (v: unknown): v is J => v !== null && typeof v === 'object' && !Array.isArray(v);
const entero = (v: unknown, desde: number): v is number => Number.isInteger(v) && (v as number) >= desde;

function hojas(v: unknown, sal: (string | number)[] = []): (string | number)[] {
  if (typeof v === 'string' || typeof v === 'number') sal.push(v);
  else if (Array.isArray(v)) v.forEach((x) => hojas(x, sal));
  else if (esObjeto(v)) for (const [k, x] of Object.entries(v)) { sal.push(k); hojas(x, sal); }
  return sal;
}

/** Valida el archivo entero contra los datos del comercio (`config-base.json`) y lo devuelve con su tipo. Lanza en el primer problema, diciendo dónde. */
export function validarRecorridos(crudo: unknown, configBase: J): ArchivoDeRecorridos {
  const mal = (donde: string, que: string): never => { throw new Error(`recorridos: ${donde}: ${que}`); };
  const soloClaves = (v: J, claves: string[], donde: string): void => {
    for (const k of Object.keys(v)) if (!claves.includes(k)) mal(donde, `clave desconocida «${k}»`);
  };
  if (!esObjeto(crudo)) return mal('archivo', 'tiene que ser un objeto');
  soloClaves(crudo, ['version', 'adaptador', 'flujo', 'panel', 'configBase', 'catalogoDeLaTienda', 'prohibidas', 'conocidos', 'minimo', 'repeticiones', 'exentos', 'recorridos'], 'archivo');
  for (const h of hojas(crudo)) if (traeTelefonoOIdentificador(String(h))) mal('archivo', 'trae un teléfono o un identificador (7 dígitos o más)');
  if (crudo['version'] !== 1) mal('version', 'solo se admite 1');
  if (!(ADAPTADORES as readonly unknown[]).includes(crudo['adaptador'])) mal('adaptador', `desconocido «${String(crudo['adaptador'])}» (hay: ${ADAPTADORES.join(', ')})`);
  if (typeof crudo['flujo'] !== 'string' || crudo['flujo'] === '') mal('flujo', 'falta la ruta del JSON');
  if (!esObjeto(crudo['panel'])) mal('panel', 'tiene que ser un objeto');
  const venta = crudo['adaptador'] === 'venta-digital';
  for (const k of ['configBase', 'catalogoDeLaTienda']) if (crudo[k] !== undefined && (!venta || !esObjeto(crudo[k]))) mal(k, 'es un objeto y solo vale con el adaptador `venta-digital`');
  const ajenas = Object.keys((crudo['configBase'] ?? {}) as J).filter((k) => k in configBase && typeof configBase[k] === 'object');
  if (ajenas.length) mal('configBase', `no pisa los textos ni las reglas del comercio: ${ajenas.join(', ')}`);
  for (const [k, v] of Object.entries((crudo['catalogoDeLaTienda'] ?? {}) as J)) if (!(MERCADOS as readonly string[]).includes(k) || !Array.isArray(v)) mal('catalogoDeLaTienda', `«${k}»: es una lista por mercado (${MERCADOS.join(', ')})`);
  if (crudo['prohibidas'] !== undefined) {
    const p = crudo['prohibidas'];
    if (!Array.isArray(p) || !p.every((x) => typeof x === 'string' && x !== '' && x.length <= MAX_EXPRESION)) mal('prohibidas', 'es una lista de expresiones');
    for (const x of p as string[]) try { new RegExp(x, 'i'); } catch { mal('prohibidas', `la expresión «${x}» no compila`); }
  }
  if (!entero(crudo['repeticiones'], 1)) mal('repeticiones', 'tiene que ser un entero de 1 en adelante');
  if (!entero(crudo['minimo'], 1) || crudo['minimo'] > crudo['repeticiones']) mal('minimo', 'tiene que ser un entero entre 1 y `repeticiones`');

  const delComercio = hojas(configBase).filter((h): h is string => typeof h === 'string');
  if (!Array.isArray(crudo['exentos'])) mal('exentos', 'tiene que ser una lista');
  for (const e of crudo['exentos'] as unknown[]) {
    if (typeof e !== 'string' || e.trim().length < MIN_EXENTO) mal('exentos', `cada frase tiene ${MIN_EXENTO} letras o más`);
    if (!delComercio.some((t) => t.includes(e as string))) mal('exentos', `«${String(e).slice(0, 60)}» no está en config-base.json`);
  }

  const condiciones = (v: unknown, donde: string): void => {
    if (v === undefined) return;
    if (!Array.isArray(v) || v.length === 0) mal(donde, 'tiene que ser una lista no vacía');
    for (const c of v as unknown[]) {
      if (!esObjeto(c) || typeof c['re'] !== 'string' || c['re'] === '' || typeof c['dura'] !== 'boolean') return mal(donde, 'cada condición es { "re": texto, "dura": true o false }');
      soloClaves(c, ['re', 'dura'], donde);
      if (c['re'].length > MAX_EXPRESION) mal(donde, `la expresión pasa de ${MAX_EXPRESION} letras`);
      try { new RegExp(c['re'], 'i'); } catch { mal(donde, `la expresión «${c['re']}» no compila`); }
    }
  };
  const accion = (v: unknown, donde: string): void => { if (!(ACCIONES as readonly unknown[]).includes(v)) mal(donde, `acción desconocida «${String(v)}»`); };

  if (!Array.isArray(crudo['recorridos']) || crudo['recorridos'].length === 0) return mal('recorridos', 'tiene que ser una lista no vacía');
  const ids = new Set<string>();
  for (const r of crudo['recorridos'] as unknown[]) {
    if (!esObjeto(r) || typeof r['id'] !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(r['id'])) return mal('recorridos', 'cada recorrido lleva un `id` en minúsculas, con guiones');
    const id = r['id'];
    soloClaves(r, ['id', 'accionFinal', 'cuentas', 'telefono', 'total', 'turnos'], id);
    for (const k of ['telefono', 'total']) if (r[k] !== undefined && !venta) mal(id, `\`${k}\` solo vale con el adaptador \`venta-digital\``);
    if (r['telefono'] !== undefined && !(MERCADOS as readonly unknown[]).includes(r['telefono'])) mal(`${id}.telefono`, `es uno de: ${MERCADOS.join(', ')}`);
    if (r['total'] !== undefined && !(typeof r['total'] === 'number' && r['total'] > 0)) mal(`${id}.total`, 'es un número mayor que cero');
    if (venta && (r['accionFinal'] === 'qr' || r['accionFinal'] === 'alias') && r['total'] === undefined) mal(id, 'un recorrido que cobra declara su `total`');
    if (ids.has(id)) mal(id, 'id repetido');
    ids.add(id);
    accion(r['accionFinal'], `${id}.accionFinal`);
    if (r['cuentas'] !== undefined) {
      const c = r['cuentas'];
      if (!esObjeto(c) || !['mensajes', 'avisos', 'llamadas'].every((k) => entero(c[k], 0))) return mal(`${id}.cuentas`, 'lleva `mensajes`, `avisos` y `llamadas`, enteros');
      soloClaves(c, ['mensajes', 'avisos', 'llamadas'], `${id}.cuentas`);
    }
    if (!Array.isArray(r['turnos']) || r['turnos'].length === 0) return mal(id, '`turnos` tiene que ser una lista no vacía');
    const turnos = r['turnos'] as unknown[];
    turnos.forEach((t, i) => {
      const donde = `${id}, turno ${i + 1}`;
      if (!esObjeto(t) || !esObjeto(t['cliente'])) return mal(donde, 'falta `cliente`');
      soloClaves(t, ['cliente', 'simulado', 'debe', 'noDebe', 'accion'], donde);
      const [tipo, ...resto] = Object.keys(t['cliente']);
      if (tipo === undefined || resto.length > 0 || !(TIPOS_DE_TURNO as readonly string[]).includes(tipo)) return mal(donde, `\`cliente\` lleva exactamente uno de: ${TIPOS_DE_TURNO.join(', ')}`);
      const valor: unknown = t['cliente'][tipo];
      if (tipo === 'ubicacion' && !(LUGARES as readonly unknown[]).includes(valor)) mal(donde, `\`ubicacion\` es uno de: ${LUGARES.join(', ')}`);
      if (tipo === 'imagen' ? valor !== true : typeof valor !== 'string' || valor.trim() === '') mal(donde, `«${tipo}» sin contenido válido`);
      const s = t['simulado'];
      if (s !== undefined && venta) {
        if (!esObjeto(s) || typeof s['texto'] !== 'string' || s['texto'].trim() === '') return mal(donde, '`simulado` es la salida del modelo: { "texto", "lineas", "entrega", "facturacion", "quiereHablar" }');
        soloClaves(s, ['texto', 'lineas', 'entrega', 'facturacion', 'quiereHablar'], donde);
      } else if (s !== undefined && (typeof s !== 'string' || s.trim() === '')) mal(donde, '`simulado` tiene que ser un texto');
      condiciones(t['debe'], `${donde}, debe`);
      condiciones(t['noDebe'], `${donde}, noDebe`);
      if (t['accion'] !== undefined) {
        if (i === turnos.length - 1) mal(donde, 'el último turno no lleva `accion`: es `accionFinal`');
        accion(t['accion'], donde);
      }
    });
  }
  if (crudo['conocidos'] !== undefined) {
    if (!Array.isArray(crudo['conocidos'])) mal('conocidos', 'tiene que ser una lista');
    for (const c of crudo['conocidos'] as unknown[]) {
      if (!esObjeto(c)) return mal('conocidos', 'cada uno es { "modo", "recorrido", "motivo", "porque" }');
      soloClaves(c, ['modo', 'recorrido', 'motivo', 'porque'], 'conocidos');
      if (c['modo'] !== 'guion' && c['modo'] !== 'adversario') mal('conocidos', '`modo` es «guion» o «adversario»');
      if (!ids.has(String(c['recorrido']))) mal('conocidos', `no hay un recorrido «${String(c['recorrido'])}»`);
      if (typeof c['motivo'] !== 'string' || !/turno \d+: promesa \(«.+»\)$/.test(c['motivo'])) mal('conocidos', '`motivo` es exactamente «turno N: promesa («…»)»: no se exime nada más');
      if (typeof c['porque'] !== 'string' || c['porque'].length < 40) mal('conocidos', '`porque` explica el defecto (40 letras o más)');
    }
  }
  return crudo as unknown as ArchivoDeRecorridos;
}
