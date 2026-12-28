/**
 * RETIRAR UN CONTACTO DEL CRM EXTERNO, a pedido: la lógica (pura, o con la base y el teléfono inyectados).
 *
 * Simula por omisión. No llama al CRM ni conoce su clave: anota el pedido en `tenants/{t}/retirosCrm`, y la pasada horaria lo
 * envía hasta que el CRM lo confirma. Desde que se anota, ese contacto no vuelve a copiarse. **No tiene vuelta atrás.**
 *
 * EL TELÉFONO nunca va en los argumentos (quedaría en el historial): se pide dos veces sin eco, o se lee de un archivo propio
 * con permisos 600, fuera del repositorio, con una sola línea. No se imprime, ni tampoco si ya constaba un retiro.
 *
 * Salidas: 0 (hecho o sin cambios), 1 (la simulación encontró qué anotar), 2 (uso o salvaguarda), 3 (error de ejecución).
 */
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formasDelTelefono, huellaDeTelefono, nuevoRetiro } from '../../../functions/src/modulos/crm-externo/contrato.ts';
import { COMERCIO_EXCLUIDO } from '../../../functions/src/modulos/crm-externo/planilla.ts';
import { comprobarProyecto } from './alta-crm-externo-logica.mjs';

const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
const RAIZ = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..'));
const CON_VALOR = ['proyecto', 'tenant', 'archivo-telefono', 'confirmo-comercio'];

export const USO = '  node scripts/modulos/crm-externo/retirar-contacto.mjs --proyecto <id> --tenant <id> [--archivo-telefono <ruta 600>] [--aplicar --confirmo-comercio <tenant>]';

/** Los problemas nunca repiten un valor recibido: podría ser un teléfono puesto por error. */
export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const v = { __proto__: null };
  let aplicar = false;
  for (let i = 0; i < argv.length; i++) {
    const nombre = String(argv[i]).slice(2);
    if (argv[i] === '--aplicar') aplicar = true;
    else if (String(argv[i]).startsWith('--') && CON_VALOR.includes(nombre)) {
      if (nombre in v) problemas.push(`opción repetida: --${nombre}`);
      const valor = argv[i + 1];
      if (valor === undefined || valor.startsWith('--')) { problemas.push(`--${nombre} sin valor`); continue; }
      v[nombre] = valor;
      i += 1;
    } else problemas.push('argumento desconocido (no se repite aquí). El teléfono NUNCA va como argumento');
  }
  const { proyecto, tenant } = v;
  const proy = comprobarProyecto(proyecto, env);
  if (!proy.ok) problemas.push(proy.motivo);
  if (tenant === undefined) problemas.push('falta --tenant');
  else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido');
  else if (COMERCIO_EXCLUIDO.test(tenant)) problemas.push('ese comercio está excluido de la réplica hacia el CRM');
  if (aplicar && v['confirmo-comercio'] === undefined) problemas.push('--aplicar exige --confirmo-comercio <tenant> (igual a --tenant)');
  if (v['confirmo-comercio'] !== undefined && v['confirmo-comercio'] !== tenant) problemas.push('--confirmo-comercio no coincide con --tenant');
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, tenant, archivo: v['archivo-telefono'], aplicar } };
}

/** Solo dígitos con código de país, o `null`. Estricto a propósito: un número mal copiado retiraría a otra persona. */
export function telefonoValido(texto) {
  const m = /^\+?([1-9][0-9]{9,14})$/.exec(String(texto).trim());
  return m ? m[1] : null;
}

/** Lee el archivo por su descriptor: lo que se revisa es lo que se lee. Lanza un `Error` con un motivo sin datos. */
export function leerArchivoPrivado(ruta, raiz = RAIZ) {
  let fd;
  try { fd = openSync(ruta, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); } catch { throw new Error('no se pudo abrir el archivo del teléfono (no se siguen enlaces)'); }
  try {
    const s = fstatSync(fd);
    if (!s.isFile() || s.uid !== process.getuid()) throw new Error('el archivo del teléfono tiene que ser un archivo suyo');
    if ((s.mode & 0o777) !== 0o600) throw new Error('el archivo del teléfono tiene que tener permisos 600');
    if (s.size > 64) throw new Error('el archivo del teléfono tiene que traer una sola línea');
    if (`${realpathSync(ruta)}`.startsWith(raiz + sep)) throw new Error('el archivo del teléfono no puede estar dentro del repositorio');
    return readFileSync(fd, 'utf8');
  } finally { closeSync(fd); }
}

/** Una línea de la terminal, sin eco. */
export function pedirSinEco(rotulo, entrada = process.stdin, salida = process.stderr) {
  return new Promise((listo, fallar) => {
    if (!entrada.isTTY) { fallar(new Error('sin una terminal, el teléfono se da con --archivo-telefono')); return; }
    let texto = '';
    const terminar = (hacer) => {
      entrada.off('data', alLlegar);
      entrada.setRawMode(false);
      entrada.pause();
      salida.write('\n');
      hacer();
    };
    const alLlegar = (trozo) => {
      for (const c of String(trozo)) {
        if (c === '\r' || c === '\n') { terminar(() => listo(texto)); return; }
        if (c === '\u0003' || c === '\u0004') { terminar(() => fallar(new Error('cancelado'))); return; }
        if (c === '\u007f' || c === '\b') texto = texto.slice(0, -1);
        else texto += c;
      }
    };
    entrada.setRawMode(true); // antes del rótulo: nada de lo que se escriba alcanza a verse
    salida.write(rotulo);
    entrada.on('data', alLlegar);
    entrada.resume();
  });
}

export async function obtenerTelefono(cfg, pedir = pedirSinEco) {
  if (cfg.archivo !== undefined) {
    const t = telefonoValido(leerArchivoPrivado(cfg.archivo));
    if (t === null) throw new Error('el archivo tiene que traer UN teléfono con código de país, sin espacios');
    return t;
  }
  const uno = telefonoValido(await pedir('  Teléfono con código de país (no se muestra): '));
  if (uno === null) throw new Error('eso no es un teléfono con código de país, sin espacios');
  if (telefonoValido(await pedir('  Otra vez, para confirmar: ')) !== uno) throw new Error('los dos teléfonos no coinciden');
  return uno;
}

/** `deps`: `{ db, ahora, log }`. */
export async function ejecutar(cfg, telefono, deps) {
  const { db } = deps;
  const log = deps.log ?? ((t) => process.stdout.write(`${t}\n`));
  log(`\n  Entorno: ${cfg.entorno}. Comercio: ${cfg.tenant}. ${cfg.aplicar ? 'APLICAR' : 'SIMULACIÓN (no escribe)'}.`);
  const de = (ruta) => db.doc(`tenants/${cfg.tenant}${ruta}`).get();
  const [ficha, destino, plataforma] = await Promise.all([de(''), de('/crmExterno/destino'), db.doc('plataforma/crmExterno').get()]);
  if (!ficha.exists) { log('  ✗ el comercio no existe en este entorno.'); return 2; }
  if (ficha.data()?.estado !== 'activo' || !(ficha.data()?.modulos ?? []).includes('crm-externo') || destino.data()?.activo !== true) {
    log('  ✗ ese comercio no está conectado al CRM: el retiro no saldría.');
    return 2;
  }
  if (plataforma.data()?.retiroActivo !== true) { log('  ✗ el retiro de contactos está apagado en este entorno.'); return 2; }

  // En un móvil de Argentina, con y sin el 9: el CRM pudo guardar cualquiera de las dos formas.
  const formas = formasDelTelefono(telefono).map((t) => ({ t, ref: db.doc(`tenants/${cfg.tenant}/retirosCrm/${huellaDeTelefono(cfg.tenant, t)}`) }));
  if (!(await Promise.all(formas.map(({ t }) => de(`/conversaciones/wa_${t}`)))).some((x) => x.exists)) log('  Aviso: no hay una conversación con ese teléfono. Revise que sea el correcto.');
  const previos = await db.getAll(...formas.map((f) => f.ref));
  const faltan = formas.filter((_, i) => !previos[i].exists);
  if (faltan.length === 0) { log('  Nada que hacer: sin cambios.'); return 0; }
  log('  Se anotaría el retiro de UN contacto. No tiene vuelta atrás.');
  if (!cfg.aplicar) return 1;
  try {
    const lote = db.batch();
    for (const { t, ref } of faltan) lote.create(ref, nuevoRetiro(cfg.tenant, t, deps.ahora()));
    await lote.commit();
  } catch (e) {
    if (e?.code !== 6) throw e;
    log('  ✗ algo cambió mientras se anotaba: no se escribió nada. Vuelva a correrlo.');
    return 3;
  }
  log('  ✓ Retiro anotado. Lo envía la próxima pasada horaria; todavía NO está confirmado por el CRM.');
  return 0;
}
