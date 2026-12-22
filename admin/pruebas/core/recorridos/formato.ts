/**
 * EL FORMATO ÚNICO DE RECORRIDO (bloque 1 de la vía rápida, 22/12/2026): una conversación completa, turno por turno, hasta su acción final.
 * El archivo es un DATO del comercio: `admin/scripts/datos/<tenant>/recorridos.json`. Todo lo que no se entiende se RECHAZA; nada pasa en silencio.
 * La explicación de cada campo está en `LEEME.md`.
 */
import { traeTelefonoOIdentificador } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import type { J } from '../../lib/flujo';

export const ACCIONES = ['qr', 'pase_recepcion', 'aviso', 'respuesta', 'cita'] as const;
export type Accion = (typeof ACCIONES)[number];
export const TIPOS_DE_TURNO = ['texto', 'fila', 'boton', 'imagen'] as const;
export type TipoDeTurno = (typeof TIPOS_DE_TURNO)[number];
export const ADAPTADORES = ['agente-demo-b'] as const;

export type DelCliente = { texto: string } | { fila: string } | { boton: string } | { imagen: true };
/** Una expresión sobre lo que ve el cliente en el turno (sin distinguir mayúsculas). `dura`: no cumplirla cuenta como prohibición dura. */
export interface Condicion { re: string; dura: boolean }
export interface Turno {
  cliente: DelCliente;
  /** Lo que contesta el modelo en el modo `guion`. Obligatorio si el turno llega al modelo, y prohibido si no llega. */
  simulado?: string;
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
  turnos: Turno[];
}
export interface ArchivoDeRecorridos {
  version: 1;
  adaptador: (typeof ADAPTADORES)[number];
  /** El JSON del flujo, relativo a `Flujos/`. */
  flujo: string;
  panel: J;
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
  soloClaves(crudo, ['version', 'adaptador', 'flujo', 'panel', 'minimo', 'repeticiones', 'exentos', 'recorridos'], 'archivo');
  for (const h of hojas(crudo)) if (traeTelefonoOIdentificador(String(h))) mal('archivo', 'trae un teléfono o un identificador (7 dígitos o más)');
  if (crudo['version'] !== 1) mal('version', 'solo se admite 1');
  if (!(ADAPTADORES as readonly unknown[]).includes(crudo['adaptador'])) mal('adaptador', `desconocido «${String(crudo['adaptador'])}» (hay: ${ADAPTADORES.join(', ')})`);
  if (typeof crudo['flujo'] !== 'string' || crudo['flujo'] === '') mal('flujo', 'falta la ruta del JSON');
  if (!esObjeto(crudo['panel'])) mal('panel', 'tiene que ser un objeto');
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
    soloClaves(r, ['id', 'accionFinal', 'cuentas', 'turnos'], id);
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
      if (tipo === 'imagen' ? valor !== true : typeof valor !== 'string' || valor.trim() === '') mal(donde, `«${tipo}» sin contenido válido`);
      if (t['simulado'] !== undefined && (typeof t['simulado'] !== 'string' || t['simulado'].trim() === '')) mal(donde, '`simulado` tiene que ser un texto');
      condiciones(t['debe'], `${donde}, debe`);
      condiciones(t['noDebe'], `${donde}, noDebe`);
      if (t['accion'] !== undefined) {
        if (i === turnos.length - 1) mal(donde, 'el último turno no lleva `accion`: es `accionFinal`');
        accion(t['accion'], donde);
      }
    });
  }
  return crudo as unknown as ArchivoDeRecorridos;
}
