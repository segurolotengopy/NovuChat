/**
 * QUÉ PASARÍA AL ENCENDER EL RETIRO DE CONTACTOS: la lógica (con la base inyectada). SOLO LECTURA.
 *
 * Suma, entre los contactos a los que se aplican las reglas de protección de datos, cuántos tienen en la base constancia de haberse copiado al CRM
 * (los retira el lote semanal) y cuántos no. No escribe nada ni tiene modo para hacerlo, y solo imprime cantidades del total que
 * se miró: nunca un comercio, un teléfono ni un nombre.
 *
 * NO LEE LA HOJA. Un contacto sin constancia en la base, pero con su fila todavía en la hoja, también lo retira el lote. Por eso
 * «sin constancia» es un MÁXIMO de los que habría que pedir con `retirar-contacto.mjs`; y alguno pudo no copiarse nunca.
 */
import { formasDelTelefono, huellaCorta, huellaDeTelefono, leerCopiados, pudoEntregarse, RE_TELEFONO_RETIRO } from '../../../functions/src/modulos/crm-externo/contrato.ts';
import { COMERCIO_EXCLUIDO } from '../../../functions/src/modulos/crm-externo/planilla.ts';
import { COMERCIOS_NO_TOCADOS } from '../../plataforma/comercios-no-tocados.mjs';
import { comprobarProyecto } from './alta-crm-externo-logica.mjs';

const fuera = (t) => COMERCIO_EXCLUIDO.test(t) || COMERCIOS_NO_TOCADOS.some((e) => t.startsWith(e));
export const USO = '  node scripts/modulos/crm-externo/simular-retiros.mjs --proyecto <id> [--tenant <id>]';

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const v = { __proto__: null };
  for (let i = 0; i < argv.length; i += 2) {
    const nombre = { '--proyecto': 'proyecto', '--tenant': 'tenant' }[argv[i]];
    if (nombre === undefined || nombre in v || argv[i + 1] === undefined) problemas.push('opción desconocida, repetida o sin valor');
    else v[nombre] = argv[i + 1];
  }
  const p = comprobarProyecto(v.proyecto, env);
  if (!p.ok) problemas.push(p.motivo);
  if (v.tenant !== undefined && (!/^[a-z0-9][a-z0-9-]{2,59}$/.test(v.tenant) || fuera(v.tenant))) problemas.push('--tenant inválido o excluido');
  return problemas.length ? { ok: false, problemas } : { ok: true, cfg: { proyecto: v.proyecto, entorno: p.entorno, tenant: v.tenant } };
}

export async function contar(db, tenant) {
  const de = (ruta) => db.collection(`tenants/${tenant}/${ruta}`);
  const conteo = { retirados: 0, conConstancia: 0, sinConstancia: 0 };
  const protegidas = (await de('conversaciones').orderBy('riesgoEn').select('riesgoEn').get()).docs.filter((x) => x.get('riesgoEn'));
  if (protegidas.length === 0) return conteo;
  const retiros = new Set((await de('retirosCrm').select().get()).docs.map((x) => x.id));
  const copiados = leerCopiados((await db.doc(`tenants/${tenant}/crmExterno/copiados`).get()).data());
  let marcas = {};
  try { marcas = JSON.parse((await db.doc(`tenants/${tenant}/crmExterno/replica`).get()).data()?.datos ?? '{}') ?? {}; } catch { /* sin marcas legibles */ }
  for (const m of Object.values(marcas)) if (m?.p && !m.s && (m.e || m.i)) copiados.add(huellaCorta(m.p));
  const vistos = new Set();
  for (const x of protegidas) {
    const formas = formasDelTelefono(x.id.replace(/\D/g, '')).filter((t) => RE_TELEFONO_RETIRO.test(t));
    if (formas.length === 0 || formas.some((t) => vistos.has(t))) continue;
    formas.forEach((t) => vistos.add(t));
    const huellas = formas.map((t) => huellaDeTelefono(tenant, t));
    if (huellas.some((h) => retiros.has(h))) { conteo.retirados++; continue; }
    const eventos = (await de('salidaCrm').where('telefono', 'in', formas).select('estado', 'motivo', 'pudoLlegar', 'noLlego').get()).docs;
    const consta = huellas.some((h) => copiados.has(huellaCorta(h))) || eventos.some((e) => pudoEntregarse(e.data()));
    conteo[consta ? 'conConstancia' : 'sinConstancia']++;
  }
  return conteo;
}

export async function ejecutar(cfg, { db, imprimir = console.log }) {
  const tenants = cfg.tenant !== undefined ? [cfg.tenant]
    : (await db.collection('tenants').where('modulos', 'array-contains', 'crm-externo').select().get()).docs.map((x) => x.id).filter((t) => !fuera(t));
  const total = { retirados: 0, conConstancia: 0, sinConstancia: 0 };
  for (const t of tenants) for (const [k, n] of Object.entries(await contar(db, t))) total[k] += n;
  imprimir(`\n  Retiro de contactos (${cfg.entorno}). SIMULACIÓN, solo lectura.`);
  imprimir(`  ${total.retirados}  con el retiro ya pedido`);
  imprimir(`  ${total.conConstancia}  los retira el lote semanal`);
  imprimir(`  ${total.sinConstancia}  sin constancia en la base: A LO SUMO estos habría que pedirlos con retirar-contacto.mjs`);
  imprimir('  La hoja no se lee: los que todavía tengan su fila los retira el lote.');
  return 0;
}
