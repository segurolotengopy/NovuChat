// Bloque 4 EN SECO: compara lo que leería de Odoo con el catálogo VERSIONADO de Demo B (resto, 17 ítems).
// No lee ni escribe Firestore ni ningún tenant. El Demo B vivo puede diferir del JSON.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const idDe = n => n.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const demo = JSON.parse(readFileSync(new URL('../datos/negocio-demo-venta-resto.json', import.meta.url))).catalogo;
const odoo = JSON.parse(readFileSync(new URL('./.estado-lector.json', import.meta.url))); // último catálogo leído (solo activos)
const porId = new Map(demo.map(d => [idDe(d.nombre), d]));
let crear = 0, igual = 0, preciosDistintos = [];
for (const o of odoo) {
  const d = porId.get(idDe(o.nombre));
  if (!d) { crear++; console.log('crear      ', idDe(o.nombre), '|', o.nombre, '| precio', o.precio, '| stock', o.stock ?? 'sin control'); continue; }
  igual++;
  if (d.precio !== o.precio) preciosDistintos.push(`${d.nombre}: ${d.precio}→${o.precio}`);
  console.log('actualizar ', idDe(o.nombre), '| stock →', o.stock ?? 'sin control', d.precio !== o.precio ? `| precio ${d.precio}→${o.precio}` : '');
}
const odooIds = new Set(odoo.map(o => idDe(o.nombre)));
console.log('\nEn Demo B (versionado) y NO en Odoo (no se tocan, quedarían sin stock):', demo.filter(d => !odooIds.has(idDe(d.nombre))).map(d => d.nombre).join('; '));
console.log(`\nResumen: ${odoo.length} de Odoo | ${crear} productos nuevos (consumen cupo) | ${igual} existentes que reciben stock | precios distintos: ${preciosDistintos.length ? preciosDistintos.join(', ') : 'ninguno'} | Demo B quedaría con ${demo.length + crear} productos`);
