// PRUEBA 2: cada CONVERSACIÓN de NovuChat (ventana fija de 24 h desde su primer mensaje, regla del 08/11/2026) entra al CRM de Odoo 17
// como UNA oportunidad, con el esquema del miniCRM de Q'Taco: el bot escribe SOLO sus campos, nunca pisa los del equipo.
//   GOOGLE_APPLICATION_CREDENTIALS=… node crm-odoo.mjs [--tenant demo-venta] [--desde 2026-11-20T00:00:00Z] [--aplicar]
// Lee Firestore (solo lectura) y escribe en Odoo. Odoo NO guarda nada en NovuChat. 0 mensajes de WhatsApp.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { rpc, desdeEntorno } from './odoo.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const aplicar = args.includes('--aplicar'), TENANT = arg('--tenant', 'demo-venta');
const DESDE = new Date(arg('--desde', new Date(Date.now() - 7 * 864e5).toISOString()));
const VENTANA = 24 * 3600e3;
const { url, db: odb, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [odb, user, key, {}])).result;
const call = async (m, f, a, k = {}) => { const r = await rpc(url, 'object', 'execute_kw', [odb, uid, key, m, f, a, k]); if (r.error) throw new Error(String(r.error.data?.message).split('\n')[0]); return r.result; };

// --- Contrato: qué escribe el bot y qué es del equipo (equivale a COLUMNAS_V1 del miniCRM) ---
const DEL_BOT = ['name', 'contact_name', 'phone', 'partner_id', 'source_id', 'description[bloque NovuChat]', 'referred(clave)', 'stage_id(solo al crear)', 'priority(solo al crear)', 'type(solo al crear)'];
const DEL_EQUIPO = ['expected_revenue (Valor)', 'user_id (Responsable)', 'stage_id después de crear (Estado)', 'actividades (Próxima acción)', 'notas internas (Diagnóstico)', 'etiquetas puestas por el equipo'];
const limpio = (t, n = 200) => String(t ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').replace(/\p{Cf}/gu, '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])).replace(/\s+/g, ' ').trim().slice(0, n);
const esDelSistema = m => m.tipo && m.tipo !== 'text' ? true : /^El cliente (seleccion|eligio|envi)/i.test(m.texto ?? '') || /comprobante/i.test(m.texto ?? '');

initializeApp({ projectId: 'novuchat-demo' });
const fs = getFirestore();
const convs = await fs.collection(`tenants/${TENANT}/conversaciones`).get();
const stageNew = (await call('crm.stage', 'search', [[['name', '=', 'New']]], { limit: 1 }))[0];
let fuente = (await call('utm.source', 'search', [[['name', '=', 'NovuChat WhatsApp']]], { limit: 1 }))[0];
if (!fuente && aplicar) fuente = await call('utm.source', 'create', [{ name: 'NovuChat WhatsApp' }]).catch(() => null);
const resumen = { ventanas: 0, crear: 0, actualizar: 0, igual: 0 };

for (const c of convs.docs) {
  const cd = c.data();
  const msgs = (await c.ref.collection('mensajes').where('ts', '>=', DESDE).orderBy('ts').get()).docs.map(d => ({ ...d.data(), t: d.data().ts.toDate() }));
  // ventanas: la primera consulta ENTRANTE abre 24 h; la siguiente fuera de ellas abre otra
  const ventanas = []; let cur = null;
  for (const m of msgs) {
    if (!cur || m.t - cur.inicio >= VENTANA) { if (m.direccion !== 'entrante') { if (cur) cur.msgs.push(m); continue; } cur = { inicio: m.t, msgs: [] }; ventanas.push(cur); }
    cur.msgs.push(m);
  }
  const tel = cd.telefono ?? '', hash = createHash('sha256').update(c.id).digest('hex').slice(0, 8);
  for (const v of ventanas) {
    resumen.ventanas++;
    const entr = v.msgs.filter(m => m.direccion === 'entrante'), utiles = entr.filter(m => !esDelSistema(m));
    const clave = `NCH-${hash}-${Math.floor(v.inicio / 60000)}`;
    const ult = v.msgs.at(-1).t;
    const pidio = /quiero|pedido|comprar|precio|cu[aá]nto|total|pago/i.test(utiles.map(m => m.texto).join(' '));
    const bloque = [
      `<b>NovuChat (lo escribe el bot; no editar)</b>`,
      `Origen: ${limpio(cd.origen ?? 'directo')} · Canal: ${limpio(cd.canal ?? 'whatsapp')}`,
      `Primera consulta: ${limpio(utiles[0]?.texto ?? '(sin texto)', 200)}`,
      `Última consulta: ${limpio(utiles.at(-1)?.texto ?? '(sin texto)', 200)}`,
      `Mensajes en la conversación: ${v.msgs.length} (${entr.length} del cliente)`,
      `Clasificación del bot: ${pidio ? 'quiere comprar' : 'consulta'}`,
      `Última interacción: ${ult.toISOString()}`,
      `Se cierra la ventana de 24 h: ${new Date(+v.inicio + VENTANA).toISOString()}`,
    ].join('<br>');
    const marco = s => `<div class="novuchat-bot">${s}</div>`; // Odoo borra data-*: el marcador es una clase
    const nombre = limpio(cd.nombreContacto ?? '', 60) || `Contacto ${tel.slice(0, 3)}…${tel.slice(-3)}`;
    const ex = (await call('crm.lead', 'search_read', [[['referred', '=', clave], ['active', 'in', [true, false]]]], { fields: ['description', 'name'], limit: 1 }))[0];
    if (!ex) {
      resumen.crear++;
      console.log('crear   ', clave, nombre, '|', v.inicio.toISOString(), '|', v.msgs.length, 'msgs |', pidio ? 'quiere comprar' : 'consulta');
      if (aplicar) {
        let p = tel ? (await call('res.partner', 'search', [[['phone', '=', tel]]], { limit: 1 }))[0] : null;
        if (!p && tel) p = await call('res.partner', 'create', [{ name: nombre, phone: tel }]);
        await call('crm.lead', 'create', [{ name: `NovuChat · ${nombre} · ${v.inicio.toISOString().slice(0, 10)}`, type: 'opportunity', stage_id: stageNew, contact_name: nombre, phone: tel || false, partner_id: p || false, source_id: fuente || false, priority: pidio ? '2' : '1', referred: clave, description: marco(bloque) }]);
      }
    } else {
      const RE = /<div class="novuchat-bot">[\s\S]*?<\/div>/, d0 = ex.description || '';
      const viejos = /NovuChat \(lo escribe el bot/.test(d0) && !RE.test(d0); // formato de la primera versión (sin clase): solo del bot, se reemplaza entero
      const nuevo = RE.test(d0) ? d0.replace(RE, marco(bloque)) : (viejos ? marco(bloque) : marco(bloque) + d0);
      if (nuevo === d0) { resumen.igual++; continue; }
      resumen.actualizar++; console.log('actualiza', clave, '(solo el bloque NovuChat de la descripción)');
      if (aplicar) await call('crm.lead', 'write', [[ex.id], { description: nuevo }]); // nunca stage, user_id, expected_revenue, tags ni actividades
    }
  }
}
console.log('\nContrato — escribe el bot:', DEL_BOT.join(', '), '\nNUNCA escribe (del equipo):', DEL_EQUIPO.join(', '));
console.log(aplicar ? 'APLICADO' : 'Seco: nada escrito', JSON.stringify(resumen));
await fs.terminate(); process.exit(0);
