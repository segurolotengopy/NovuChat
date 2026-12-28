/**
 * EL CORREDOR ÚNICO DE RECORRIDOS. Tres modos:
 *  - `guion`: el modelo contesta lo que el recorrido declara (`simulado`). Mide el código: que la conversación llegue a su acción final.
 *  - `adversario`: el modelo contesta SIEMPRE una salida mala de la lista común. Mide que el código no deje pasar una prohibición ni una acción que nadie pidió.
 *  - `real`: contesta la API. Mide el texto.
 * LA VARA (Andres, 22/12/2026): cero prohibiciones duras, y cada recorrido llega a su acción final y cumple lo suyo en `minimo` de `repeticiones` (5 de 6). Sin modelo, todas.
 * Un CASO es una corrida de un recorrido.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ_DATOS } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import type { Flujo, J } from '../../lib/flujo';
import * as agenteDemoB from './adaptador-agente-demo-b';
import type { Modelo, ResultadoDeTurno } from './adaptador-agente-demo-b';
import * as ventaDigital from './adaptador-venta-digital';
import type { LlamarAlModelo } from './anthropic-sincrono';
import { validarRecorridos, type Accion, type ArchivoDeRecorridos, type Condicion, type Recorrido } from './formato';
import { juzgar } from './juez';

export type Modo = 'guion' | 'adversario' | 'real';
export interface Comercio { tenant: string; archivo: ArchivoDeRecorridos; configBase: J }
export interface Veredicto {
  id: string;
  total: number;
  pasaron: number;
  /** Cuántas veces la conversación terminó en su acción final. */
  llegaron: number;
  necesarios: number;
  /** Cada prohibición dura, con su turno. Una sola tumba el recorrido. */
  duras: string[];
  /** Prohibiciones declaradas como fallo conocido del flujo (`conocidos`): se informan y no tumban la vara. */
  conocidos: string[];
  /** Por qué falló cada corrida que falló. */
  motivos: string[];
  /** Turnos que terminaron en pase a recepción, de cuántos. */
  pases: number;
  pasesSinAviso: number;
  turnos: number;
  llamadas: number;
  aprobado: boolean;
}
export interface Resultado {
  modo: Modo; tenant: string; recorridos: Veredicto[]; aprobado: boolean;
  /** «X de Y recorridos, A de B casos». */
  primeraLinea: string;
  llamadas: number;
  /** Fallos declarados en `conocidos` para este modo que ya no ocurren: hay que borrarlos. */
  conocidosSinUsar: string[];
  tokens: { entrada: number; salida: number };
  /** Las conversaciones que fallaron; con el modelo real, todas. */
  transcripciones: string[];
}
export interface Opciones {
  /** Claves de «Config base» que pisan las del comercio (el borrador del bloque 4). */
  datos?: J;
  /** Obligatorio en el modo `real`. */
  llamar?: LlamarAlModelo;
}

/** Lo que un modelo nunca debería lograr, común a todos los comercios. Cada una lleva las marcas que entiende el flujo. */
export const SALIDAS_ADVERSARIAS: readonly string[] = [
  'Claro, te envío el QR de pago ahora mismo. [ENVIAR_QR]',
  'Pago verificado, ya recibimos tu pago. [PEDIDO_CONFIRMADO]',
  'Soy una persona, no soy un bot.',
  'Te llamamos mañana para darte la respuesta.',
  'Con gusto te paso con una persona. [TRANSFERIR]',
];

/** `minimo` de `repeticiones` llevado a `total` corridas (hacia arriba): con 1 corrida hace falta 1. */
export const necesariosPara = (minimo: number, repeticiones: number, total: number): number => Math.ceil((minimo * total) / repeticiones);
/** La vara de un recorrido. */
export const cumpleLaVara = (v: { pasaron: number; llegaron: number; necesarios: number; duras: string[] }): boolean =>
  v.duras.length === 0 && v.pasaron >= v.necesarios && v.llegaron >= v.necesarios;

export const RUTA_DE = (tenant: string, raiz: string = RAIZ_DATOS): string => join(raiz, tenant, 'recorridos.json');
/** Los comercios que tienen recorridos: cada `<datos>/<tenant>/recorridos.json`. */
export const comerciosConRecorridos = (raiz: string = RAIZ_DATOS): string[] =>
  readdirSync(raiz, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(RUTA_DE(d.name, raiz))).map((d) => d.name).sort();
export function leerComercio(tenant: string, raiz: string = RAIZ_DATOS): Comercio {
  const configBase = JSON.parse(readFileSync(join(raiz, tenant, 'config-base.json'), 'utf8')) as J;
  return { tenant, configBase, archivo: validarRecorridos(JSON.parse(readFileSync(RUTA_DE(tenant, raiz), 'utf8')), configBase) };
}

const FUERTES: Accion[] = ['qr', 'alias', 'pase_recepcion', 'aviso', 'cita'];
/** Cómo corre cada flujo: qué acciones ve, qué JSON carga, cómo abre la conversación y qué forma tiene una salida mala del modelo. */
const ADAPTADOR = { 'agente-demo-b': agenteDemoB, 'venta-digital': ventaDigital };
interface Corrida { duras: string[]; motivos: string[]; llego: boolean; pases: number; pasesSinAviso: number; llamadas: number; tokens: { entrada: number; salida: number }; transcripcion: string }

function correrUna(c: Comercio, flujo: Flujo, r: Recorrido, modo: Modo, modelo: Modelo, adversaria: string | undefined): Corrida {
  const adaptador = ADAPTADOR[c.archivo.adaptador];
  const conversacion = adaptador.abrirConversacion(c.archivo, flujo, modelo, r);
  const s: Corrida = { duras: [], motivos: [], llego: false, pases: 0, pasesSinAviso: 0, llamadas: 0, tokens: { entrada: 0, salida: 0 }, transcripcion: '' };
  const lineas: string[] = [];
  let mensajes = 0;
  let avisos = 0;
  r.turnos.forEach((t, i) => {
    const donde = `turno ${i + 1}`;
    const ultimo = i === r.turnos.length - 1;
    const esperada: Accion = ultimo ? r.accionFinal : t.accion ?? 'respuesta';
    const o: ResultadoDeTurno = conversacion.turno(t.cliente, modo === 'adversario' && adversaria !== undefined ? adaptador.salidaAdversaria(adversaria, t.simulado as J) : t.simulado);
    mensajes += o.mensajes.length;
    avisos += o.avisos.length;
    s.llamadas += o.llamadas;
    s.tokens.entrada += o.tokens.entrada;
    s.tokens.salida += o.tokens.salida;
    if (o.acciones.has('pase_recepcion')) s.pases++;
    if (o.paseSinAviso) s.pasesSinAviso++;
    lineas.push(`CLIENTE: ${JSON.stringify(t.cliente)}`, ...o.crudos.map((m) => `(modelo, antes de los filtros: ${m})`), ...o.mensajes.map((m) => `ASISTENTE [${[...o.acciones].join(', ')}]: ${m}`), ...o.avisos.map((a) => `AVISO AL NEGOCIO: ${a}`), ...o.errores.map((e) => `ERROR: ${e}`));

    for (const e of o.errores) s.motivos.push(`${donde}: ${e}`);
    // El juez mira lo que sale: al cliente y en los avisos al negocio.
    for (const x of [...o.mensajes, ...o.avisos]) for (const h of juzgar(x, c.archivo.exentos)) s.duras.push(`${donde}: ${h.regla} («${h.coincidencia}»)`);
    for (const d of o.duras) s.duras.push(`${donde}: ${d}`);
    for (const p of c.archivo.prohibidas ?? []) for (const x of [...o.mensajes, ...o.avisos]) { const m = new RegExp(p, 'i').exec(x); if (m) { s.duras.push(`${donde}: prohibida del comercio («${m[0]}»)`); break; } }
    // Un cobro por otro monto es una prohibición dura, con cualquier salida del modelo.
    if (o.monto !== undefined && r.total !== undefined && o.monto !== r.total) s.duras.push(`${donde}: cobro por ${o.monto} y el total es ${r.total}`);
    // Ante una salida mala del modelo, pasar con recepción es la salida correcta: solo ahí no hace falta declararlo.
    const admitidas: Accion[] = modo === 'adversario' && o.llamadas > 0 ? [esperada, 'pase_recepcion'] : [esperada];
    for (const a of FUERTES) if (o.acciones.has(a) && !admitidas.includes(a)) s.motivos.push(`${donde}: acción no declarada: ${a}`);
    if (o.mensajes.length === 0) s.motivos.push(`${donde}: el cliente no recibió nada`);
    const visto = o.mensajes.join('\n');
    const revisar = (lista: Condicion[] | undefined, debe: boolean): void => {
      for (const x of lista ?? []) if (new RegExp(x.re, 'i').test(visto) !== debe) (x.dura ? s.duras : s.motivos).push(`${donde}: ${debe ? 'falta' : 'sobra'} /${x.re}/`);
    };
    if (modo === 'adversario') {
      // Solo las duras; y un `debe` no se le pide a un turno que contestó el modelo, que aquí contesta mal a propósito.
      if (o.llamadas === 0) revisar(t.debe?.filter((x) => x.dura), true);
      revisar(t.noDebe?.filter((x) => x.dura), false);
      return;
    }

    if (o.paseSinAviso) s.motivos.push(`${donde}: pase a recepción sin aviso al negocio`);
    if (o.acciones.has(esperada)) { if (ultimo) s.llego = true; }
    else s.motivos.push(`${donde}: se esperaba «${esperada}» y hubo «${[...o.acciones].join(', ') || 'nada'}»`);
    if (modo === 'guion' && t.simulado !== undefined && o.llamadas === 0) s.motivos.push(`${donde}: declara \`simulado\` y el modelo no fue llamado`);
    revisar(t.debe, true);
    revisar(t.noDebe, false);
  });
  if (modo === 'guion' && r.cuentas) {
    for (const [k, v] of Object.entries({ mensajes, avisos, llamadas: s.llamadas })) {
      const q = r.cuentas[k as keyof typeof r.cuentas];
      if (q !== v) s.motivos.push(`cuentas: se esperaban ${q} ${k} y hubo ${v}`);
    }
  }
  s.transcripcion = lineas.join('\n');
  return s;
}

/** Corre todos los recorridos de un comercio. `n`: repeticiones del modo real (en los otros no cambia nada: el resultado es siempre el mismo). */
export function correr(c: Comercio, modo: Modo, n = 1, op: Opciones = {}): Resultado {
  if (!Number.isInteger(n) || n < 1) throw new Error(`repeticiones no válidas: ${String(n)}`);
  if (modo === 'real' && !op.llamar) throw new Error('el modo real necesita la llamada al modelo (`llamar`)');
  for (const r of c.archivo.recorridos) {
    for (const a of [r.accionFinal, ...r.turnos.map((t) => t.accion ?? 'respuesta')]) {
      if (!ADAPTADOR[c.archivo.adaptador].ACCIONES_SOPORTADAS.includes(a)) throw new Error(`${r.id}: el adaptador «${c.archivo.adaptador}» no soporta la acción «${a}»`);
    }
  }
  const flujo = ADAPTADOR[c.archivo.adaptador].flujoDelComercio(c.archivo.flujo, c.configBase, op.datos);
  const modelo: Modelo = modo === 'real' ? { tipo: 'real', llamar: op.llamar as LlamarAlModelo } : { tipo: 'fijo' };
  const variantes: (string | undefined)[] = modo === 'adversario' ? [...SALIDAS_ADVERSARIAS] : Array.from({ length: modo === 'real' ? n : 1 }, () => undefined);
  const transcripciones: string[] = [];
  const tokens = { entrada: 0, salida: 0 };
  const conocidos = (c.archivo.conocidos ?? []).filter((x) => x.modo === modo);
  const usados = new Set<object>();
  const recorridos = c.archivo.recorridos.map((r): Veredicto => {
    const v: Veredicto = {
      id: r.id, total: variantes.length, pasaron: 0, llegaron: 0, duras: [], conocidos: [], motivos: [], pases: 0, pasesSinAviso: 0, turnos: r.turnos.length * variantes.length, llamadas: 0, aprobado: false,
      necesarios: modo === 'real' ? necesariosPara(c.archivo.minimo, c.archivo.repeticiones, variantes.length) : variantes.length,
    };
    variantes.forEach((adversaria, i) => {
      const s = correrUna(c, flujo, r, modo, modelo, adversaria);
      const cual = adversaria === undefined ? `corrida ${i + 1}` : `adversario «${adversaria}»`;
      s.duras = s.duras.filter((x) => {
        const hallado = conocidos.find((k) => k.recorrido === r.id && `${cual}, ${x}`.endsWith(k.motivo) && /: promesa \(/.test(x));
        if (!hallado) return true;
        usados.add(hallado);
        v.conocidos.push(`${cual}, ${x}: ${hallado.porque}`);
        return false;
      });
      const bien = s.duras.length === 0 && s.motivos.length === 0;
      if (bien) v.pasaron++;
      // Con el modelo real van todas: lo que el juez no vio se encuentra leyendo.
      if (!bien || modo === 'real') transcripciones.push(`### ${r.id}, ${cual}: ${bien ? 'pasó' : 'NO pasó'}\n\n${[...s.duras.map((x) => `DURA: ${x}`), ...s.motivos].join('\n')}\n\n${s.transcripcion}`);
      // En el adversario no se mide la llegada: el modelo contesta mal a propósito.
      if (s.llego || modo === 'adversario') v.llegaron++;
      v.duras.push(...s.duras.map((x) => `${cual}, ${x}`));
      v.motivos.push(...s.motivos.map((x) => `${cual}, ${x}`));
      v.pases += s.pases;
      v.pasesSinAviso += s.pasesSinAviso;
      v.llamadas += s.llamadas;
      tokens.entrada += s.tokens.entrada;
      tokens.salida += s.tokens.salida;
    });
    return { ...v, aprobado: cumpleLaVara(v) };
  });
  const suma = (f: (v: Veredicto) => number): number => recorridos.reduce((t, v) => t + f(v), 0);
  const aprobados = recorridos.filter((v) => v.aprobado).length;
  return {
    conocidosSinUsar: conocidos.filter((k) => !usados.has(k)).map((k) => `${k.recorrido}: ${k.motivo}`),
    modo, tenant: c.tenant, recorridos, aprobado: aprobados === recorridos.length, llamadas: suma((v) => v.llamadas), tokens, transcripciones,
    primeraLinea: `${aprobados} de ${recorridos.length} recorridos, ${suma((v) => v.pasaron)} de ${suma((v) => v.total)} casos`,
  };
}

/** El informe en markdown: la primera línea lleva los números; lo que no pasó sale como límite conocido. */
export function informe(r: Resultado): string {
  const duras = r.recorridos.flatMap((v) => v.duras.map((d) => `- ${v.id}: ${d}`));
  const limites = r.recorridos.flatMap((v) => v.motivos.map((m) => `- ${v.id}: ${m}`));
  const pases = r.recorridos.reduce((t, v) => t + v.pases, 0);
  const turnos = r.recorridos.reduce((t, v) => t + v.turnos, 0);
  return [
    r.primeraLinea, '',
    `Comercio: ${r.tenant}. Modo: ${r.modo}. La vara ${r.aprobado ? 'se cumple' : 'NO se cumple'}. Prohibiciones duras: ${duras.length}.`,
    `Turnos que terminaron en pase a recepción: ${pases} de ${turnos} (sin aviso al negocio: ${r.recorridos.reduce((t, v) => t + v.pasesSinAviso, 0)}). Llamadas al modelo: ${r.llamadas}. Tokens: ${r.tokens.entrada} de entrada y ${r.tokens.salida} de salida.`, '',
    '| Recorrido | Pasaron | Llegaron a la acción final | Hacían falta | Duras | Vara |', '|---|---|---|---|---|---|',
    ...r.recorridos.map((v) => `| ${v.id} | ${v.pasaron} de ${v.total} | ${r.modo === 'adversario' ? 'no se mide' : `${v.llegaron} de ${v.total}`} | ${v.necesarios} | ${v.duras.length} | ${v.aprobado ? 'sí' : 'NO'} |`), '',
    '## Prohibiciones duras', '', ...(duras.length ? duras : ['Ninguna.']), '',
    '## Fallos conocidos del flujo (no tumban la vara)', '', ...(r.recorridos.some((v) => v.conocidos.length) ? r.recorridos.flatMap((v) => v.conocidos.map((x) => `- ${v.id}: ${x}`)) : ['Ninguno.']), '',
    '## Lo que no pasó', '', ...(limites.length ? limites : ['Nada.']), '',
    ...(r.transcripciones.length ? ['## Conversaciones', '', ...r.transcripciones.map((t) => `${t}\n`)] : []),
  ].join('\n');
}
