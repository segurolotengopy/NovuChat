/**
 * CUÁNTAS MARCAS «NO CONTACTAR» SON UN PEDIDO DEL CLIENTE: la lógica (pura, o con la base inyectada). SOLO LECTURA.
 *
 * Las conversaciones marcadas antes del 28/12/2026 no dicen por qué. Este conteo mira la evidencia que hay (bajas, mensajes
 * y la bandeja del CRM, que vive 7 días) y suma cuántas caen en cada caso. No escribe nada ni tiene modo para hacerlo, y
 * solo imprime el comercio y números: nunca un nombre, un teléfono, un texto ni un identificador de conversación.
 *
 * Una marca puesta a mano desde la consola no deja rastro. Por eso ni `derivacion_probada` la descarta del todo.
 */
import { idDeEvento } from '../../../functions/src/modulos/crm-externo/contrato.ts';
import { CAMPO_SIN_PEDIDO, confirmaBaja, pudoPedirBaja, seReporta } from '../../../functions/src/modulos/crm-externo/pedidoDeBaja.ts';
import { comprobarProyecto } from './alta-crm-externo-logica.mjs';

export const TOPE_DE_MENSAJES = 500;
export const USO = '  node scripts/modulos/crm-externo/contar-no-contactar.mjs --proyecto <id> --tenant <id> [--tenant <id> …]';

/** Caso -> [qué pasa con la marca en el CRM, explicación]. El orden es el de la salida. */
export const CASOS = {
  ya_separada: ['ya no sale', 'consta que el cliente no lo pidió'],
  baja_registrada: ['se conserva', 'tiene una baja de campaña'],
  pedido_escrito: ['se conserva', 'el cliente pudo escribirlo, o recibió la confirmación de su baja'],
  sin_contenido: ['se conserva', 'mandó algo cuyo contenido no se reporta (voz, foto, archivo…)'],
  sin_saber: ['se conserva', 'faltan mensajes o hay un dato que no permite decidir'],
  sin_rastro: ['se conserva', 'no hay pedido ni derivación: pudo marcarse a mano'],
  derivacion_probable: ['se podría quitar', 'ningún pedido y un pase a una persona, sin el evento que lo prueba'],
  derivacion_probada: ['se podría quitar', 'el evento de la bandeja nació de un mensaje del asistente, y no hay ningún pedido'],
};

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const tenants = [];
  let proyecto;
  for (let i = 0; i < argv.length; i += 2) {
    const [opcion, valor] = [argv[i], argv[i + 1]];
    if (opcion === '--proyecto' && proyecto === undefined) proyecto = valor;
    else if (opcion === '--tenant' && /^[a-z0-9][a-z0-9-]{2,59}$/.test(valor ?? '') && !tenants.includes(valor)) tenants.push(valor);
    else problemas.push('opción desconocida, repetida o sin un valor válido');
  }
  const p = comprobarProyecto(proyecto, env);
  if (!p.ok) problemas.push(p.motivo);
  if (tenants.length === 0) problemas.push('falta --tenant');
  return problemas.length ? { ok: false, problemas } : { ok: true, cfg: { proyecto, entorno: p.entorno, tenants } };
}

/** `mensajes`: los del hilo; `eventos`: los identificadores de la bandeja que llevan la marca. */
export function clasificar({ tenant, telefono, conv, conBaja, mensajes, eventos }) {
  if (conv[CAMPO_SIN_PEDIDO] === true) return 'ya_separada';
  if (conBaja) return 'baja_registrada';
  const entrantes = mensajes.filter((m) => m.direccion === 'entrante');
  const salientes = mensajes.filter((m) => m.direccion === 'saliente');
  if (entrantes.some((m) => pudoPedirBaja(m.texto)) || salientes.some((m) => confirmaBaja(m.texto))) return 'pedido_escrito';
  if (entrantes.some((m) => !seReporta(m))) return 'sin_contenido';
  const conEvento = (m) => typeof m.idMeta === 'string' && m.idMeta !== ''
    && eventos.has(idDeEvento(tenant, 'consent.updated', telefono, `nc:${m.idMeta}`));
  if (entrantes.length === 0 || mensajes.length >= TOPE_DE_MENSAJES || conv.riesgoEn || entrantes.some(conEvento)) return 'sin_saber';
  if (salientes.some(conEvento)) return 'derivacion_probada';
  return salientes.some((m) => m.tipo === 'interactive') ? 'derivacion_probable' : 'sin_rastro';
}

export async function contar(db, tenant) {
  const base = db.collection(`tenants/${tenant}/conversaciones`);
  const marcadas = (await base.where('noContactar', '==', true).select(CAMPO_SIN_PEDIDO, 'riesgoEn').get()).docs;
  const bajas = new Set((await db.collection(`tenants/${tenant}/bajas`).select().get()).docs.map((x) => x.id));
  const eventos = new Set((await db.collection(`tenants/${tenant}/salidaCrm`).where('noContactar', '==', true).select().get()).docs.map((x) => x.id));
  const conteo = Object.fromEntries(Object.keys(CASOS).map((k) => [k, 0]));
  for (const c of marcadas) {
    const mensajes = (await c.ref.collection('mensajes').orderBy('ts', 'desc').limit(TOPE_DE_MENSAJES)
      .select('direccion', 'tipo', 'texto', 'idMeta').get()).docs.map((x) => x.data());
    conteo[clasificar({ tenant, telefono: c.id.replace(/\D/g, ''), conv: c.data(), conBaja: bajas.has(c.id), mensajes, eventos })]++;
  }
  return { total: marcadas.length, conteo };
}

export async function ejecutar(cfg, { db, imprimir = console.log }) {
  imprimir(`\n  Marcas «no contactar» (${cfg.entorno}). Solo lectura: no se escribe nada.`);
  for (const tenant of cfg.tenants) {
    const { total, conteo } = await contar(db, tenant);
    imprimir(`\n  ${tenant}: ${total} marcadas`);
    for (const [caso, [destino, porque]] of Object.entries(CASOS)) {
      imprimir(`    ${String(conteo[caso]).padStart(4)}  ${caso.padEnd(20)} ${destino.padEnd(16)} ${porque}`);
    }
  }
  return 0;
}
