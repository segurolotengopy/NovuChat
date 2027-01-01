/**
 * CAMBIAR UN SOLO DATO DE CONFIGURACIÓN (`tenants/{t}/config/negocio`) de un comercio que ya existe. Seco por omisión.
 *
 *   node scripts/plataforma/cambiar-dato-consola.mjs --proyecto <id> --tenant <id> --accion <acción> [opciones]
 *     ver       los campos admitidos y su valor
 *     cambiar   --campo <c> y --valor <texto> o --valor-archivo <json>; en `horarios`, `--dia lun..dom` cambia un solo día
 *     volver    --desde <respaldo>: restaura el valor de ese campo (si antes no existía, lo quita). Se niega si el valor
 *               actual ya no es el que dejó ese cambio, salvo `--forzar-volver`
 *
 * ESCRIBIR exige `--aplicar`, `--respaldo <ruta absoluta>` y `--aprobado-por <quién>`; contra producción, además
 * `--confirmo-produccion <tenant>`. El respaldo se guarda antes de escribir; la escritura va en UNA transacción que relee,
 * se niega si el valor cambió, actualiza solo ese campo (más el sello) y deja la auditoría sin el texto.
 * `--aplicar` contra una base real lleva el botón de Andres.
 *
 * LISTA CERRADA de campos (`CAMPOS`). El contrato es el de `contrato-negocio.mjs` (el de las reglas); los textos libres
 * pasan además por `motivoDeRechazo` del servidor (compilado: `pnpm functions:build`).
 * DICE SI SIRVE: con el manifiesto `campos-del-asistente.ts` informa si el asistente de ese comercio LEE el campo. Si no lo
 * lee, `--aplicar` se niega salvo `--aunque-no-lo-lea`.
 *
 * TEXTOS QUE ESPERAN APROBACIÓN (`mensajeSaludo`, `mensajeCierre`, `mensajeErrorTemporal` y las respuestas `mensajes.<id>`): si el interruptor de la ficha
 * tiene encendido el campo, el botón que aprueba el cambio aprueba ESE texto, y la misma transacción guarda su huella en
 * `datosAsistente.consola.aprobados`; sin ella el asistente seguiría con el suyo. `volver` repone la huella que había. No
 * enciende ni apaga campos: eso es `datos-asistente.mjs --accion consola`.
 *
 * SALIDA. 0: hecho o sin diferencias. 1: seco con diferencias. 2: uso o rechazo (nada escrito). 3: error.
 * COSTO. Seco: dos lecturas. `--aplicar`: cuatro lecturas y dos escrituras (campo y auditoría), más una si aprueba un texto. Cero mensajes por
 * conversación.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ID_TENANT, comprobarProyecto, comprobarRespaldo, guardarRespaldo, leerRespaldoGenerico,
} from './aplicar-consola-conversaciones.mjs';
import { DIAS, esObjeto, validarNegocio } from './contrato-negocio.mjs';
import { traeTelefono } from './datos-asistente.mjs';
import { CAMPOS_CON_INTERRUPTOR, IDS_CAMPOS, IDS_RESPUESTAS, camposVisibles, variantesDeFicha } from '../../functions/src/central/campos-del-asistente.ts';

export const SCRIPT = 'cambiar-dato-consola';
export const ACCION_AUDITORIA = 'cambiar_dato_consola';
const ACCIONES = ['ver', 'cambiar', 'volver'];
const CON_VALOR = ['proyecto', 'tenant', 'accion', 'campo', 'valor', 'valor-archivo', 'dia', 'desde', 'respaldo', 'aprobado-por', 'confirmo-produccion'];
const BANDERAS = ['aplicar', 'aunque-no-lo-lea', 'forzar-volver'];

/** Las respuestas fijas viven en el mapa `mensajes`: `mensajes.<id>`. Se cambia una sola; las demás no se tocan. */
const RESPUESTAS = IDS_RESPUESTAS.map((id) => `mensajes.${id}`);
/** LISTA CERRADA. Dinero, QR, alias, teléfonos, calendarios, accesos y prefijos NO van por esta vía. */
export const CAMPOS = Object.freeze([
  'nombreNegocio', 'descripcion', 'direccion', 'direccionMaps', 'horarios', 'politicaCancelacion', 'datosQueNoTenemos',
  'tratamiento', 'estiloEmojis', 'nombreAsistente', 'mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal',
  'mensajeReservaNoConfirmada', 'mensajeComercioSuspendido', ...RESPUESTAS,
]);
/** Los que lee una persona como prosa: pasan además por el juez del servidor. */
const TEXTOS_LIBRES = new Set([
  'nombreNegocio', 'descripcion', 'direccion', 'politicaCancelacion', 'datosQueNoTenemos', 'nombreAsistente',
  'mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal', 'mensajeReservaNoConfirmada', 'mensajeComercioSuspendido', ...RESPUESTAS,
]);
/** Los que viajan solo con su huella aprobada: `CAMPOS_DE_TEXTO` de `datosDeConsola.ts` (la prueba las compara). */
export const CON_APROBACION = ['mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal', ...RESPUESTAS];
/** En el manifiesto del asistente, el campo de la base `horarios` se llama `horario`. */
const ID_EN_MANIFIESTO = { horarios: 'horario' };
const idDe = (campo) => (RESPUESTAS.includes(campo) ? 'mensajes' : ID_EN_MANIFIESTO[campo] ?? campo);
/** Su clave en `aprobados`: la de una respuesta va sin `mensajes.`. */
const claveAprobada = (campo) => campo.replace(/^mensajes\./, '');

/** Orden de Andres del 26/12/2026. La constante y su rechazo se quitan cuando él la levante. */
export const TENANT_QUE_NO_SE_TOCA = 'ceami-demo';
const MOTIVO_NO_SE_TOCA = 'este comercio no se toca: orden vigente de Andres del 26/12/2026 (se va a reformular)';

export const USO = `node scripts/plataforma/${SCRIPT}.mjs --proyecto <id> --tenant <id> --accion ${ACCIONES.join('|')} `
  + '[--campo <campo>] [--valor <texto> | --valor-archivo <json>] [--dia lun..dom] [--desde <respaldo>] [--respaldo <ruta>] '
  + '[--aprobado-por <quién>] [--aunque-no-lo-lea] [--forzar-volver] [--aplicar] [--confirmo-produccion <tenant>]\n'
  + `  campos: ${CAMPOS.join(', ')}`;

const tiene = (o, k) => o !== undefined && o !== null && Object.prototype.hasOwnProperty.call(o, k);
/** Sin depender del orden de las claves: Firestore no lo conserva. */
const canonico = (v) => JSON.stringify(v, (_, x) => (esObjeto(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
/** El estado de un campo: `{ presente, valor }`. */
const estadoDe = (doc, campo) => {
  const [donde, k] = RESPUESTAS.includes(campo) ? [esObjeto(doc.mensajes) ? doc.mensajes : {}, claveAprobada(campo)] : [doc, campo];
  return tiene(donde, k) ? { presente: true, valor: donde[k] } : { presente: false, valor: null };
};
const iguales = (a, b) => a.presente === b.presente && (!a.presente || canonico(a.valor) === canonico(b.valor));

function motivoDeCampo(campo) {
  if (CAMPOS.includes(campo)) return '';
  if (campo === 'instruccionesExtra') return '«instruccionesExtra» no va por esta vía: es un texto que manda sobre el asistente y tiene su propia revisión';
  return 'campo fuera de la lista: dinero, QR, alias, teléfonos, calendarios, accesos y prefijos no van por esta vía';
}

/** Los problemas del valor contra el contrato de las reglas. Un día suelto se juzga dentro de una semana cerrada. */
export function problemasDelValor(campo, valor, dia) {
  const p = [];
  const n = dia
    ? { horarios: { ...Object.fromEntries(DIAS.map((d) => [d, 'cerrado'])), [dia]: valor } }
    : RESPUESTAS.includes(campo) ? { mensajes: { [claveAprobada(campo)]: valor } } : { [campo]: valor };
  validarNegocio(n, p);
  return p;
}

/** ¿Tiene la forma con que se guarda ese campo? */
function formaConocida(campo, v) {
  if (campo === 'horarios') return esObjeto(v) && Object.entries(v).every(([d, x]) => DIAS.includes(d) && typeof x === 'string');
  return campo === 'datosQueNoTenemos' ? Array.isArray(v) && v.every((x) => typeof x === 'string') : typeof v === 'string';
}

/** El motivo por el que el servidor rechazaría un texto libre; vacío si ninguno. */
export function motivoDelServidor(campo, valor, validador) {
  if (!TEXTOS_LIBRES.has(campo)) return '';
  for (const texto of [valor].flat()) {
    if (typeof texto !== 'string' || texto === '') continue;
    const motivo = validador.motivoDeRechazo({ datosQueNoTenemos: texto }).split(':')[0];
    if (motivo) return motivo;
  }
  return '';
}

const consolaDe = (ficha) => (esObjeto(ficha?.datosAsistente?.consola) ? ficha.datosAsistente.consola : {});
const encendido = (ficha, id) => Array.isArray(consolaDe(ficha).campos) && consolaDe(ficha).campos.includes(id);

/** El motivo por el que un texto que espera aprobación no llegaría al cliente, en palabras; vacío si ninguno. */
function motivoDeMensajeEnPalabras(campo, valor, validador) {
  if (typeof valor !== 'string' || valor.trim() === '') return '';
  const codigo = validador.motivoDeMensaje(valor.trim(), campo).split(':')[0];
  if (codigo === 'sin_presentacion') {
    return 'el saludo tiene que decir que es un «asistente» y no puede sonar a que lo niega: quite «no», «ni» o «sin» antes de «asistente» y «persona» o «humano» después de «soy»';
  }
  if (codigo === 'pago_afirmado') return 'el texto da por recibido un pago: diga que llegó el comprobante, y que recepción revisa el pago';
  if (codigo === 'niega_ia') return 'el texto suena a que atiende una persona o a que no es un asistente virtual: para ofrecer a alguien, diga «puede hablar con una persona del equipo»';
  return codigo === 'forma' ? 'el texto trae signos que un mensaje no admite: llaves, corchetes, < >, un = al inicio o caracteres invisibles' : codigo;
}

/** ¿El asistente de esa ficha lee el campo? `lee`: true, false o null (no se sabe). */
export function lecturaDelCampo(campo, ficha) {
  const id = idDe(campo);
  if (!IDS_CAMPOS.includes(id)) return { lee: null, texto: 'el manifiesto no dice si se lee' };
  const variantes = variantesDeFicha(ficha);
  if (variantes?.some((v) => CAMPOS_CON_INTERRUPTOR[v]?.includes(id)) && !camposVisibles(variantes, ficha).has(id)) {
    return encendido(ficha, id)
      ? { lee: true, texto: 'lo lee solo con los teléfonos de prueba' }
      : { lee: false, texto: 'está APAGADO en este comercio: se guarda, pero el asistente no lo usa hasta encenderlo' };
  }
  if (!camposVisibles(variantes, ficha).has(id)) return { lee: false, texto: 'el asistente de este comercio NO LO LEE: cambiarlo no tiene efecto' };
  if (variantes === null) return { lee: null, texto: 'la ficha no declara la variante del asistente: no se puede asegurar que lo lea' };
  return { lee: true, texto: 'el asistente de este comercio lo lee' };
}

export function analizarArgumentos(argv, env = process.env) {
  const no = (motivo) => ({ ok: false, motivo });
  const valores = {};
  const banderas = new Set();
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i]);
    // Ni un argumento suelto ni una opción desconocida se repiten: podrían traer un dato.
    if (!a.startsWith('--')) return no('hay un argumento suelto, sin su opción');
    const nombre = a.slice(2);
    if (BANDERAS.includes(nombre)) { banderas.add(nombre); continue; }
    if (!CON_VALOR.includes(nombre)) return no('opción desconocida');
    if (nombre in valores || argv[i + 1] === undefined) return no(`--${nombre} repetida o sin valor`);
    valores[nombre] = argv[++i];
  }
  const aplicar = banderas.has('aplicar');
  if (traeTelefono(valores['aprobado-por'] ?? '')) return no('--aprobado-por trae un número con forma de teléfono: queda en la auditoría, quítelo');
  const proyecto = comprobarProyecto(valores.proyecto, env);
  if (!proyecto.ok) return no(proyecto.motivo);
  const { tenant, accion, dia } = valores;
  if (!ID_TENANT.test(tenant ?? '')) return no('falta --tenant o no tiene forma de id');
  if (tenant === TENANT_QUE_NO_SE_TOCA) return no(MOTIVO_NO_SE_TOCA);
  if (!ACCIONES.includes(accion)) return no(`--accion es una de ${ACCIONES.join(', ')}`);

  const sobran = (nombres) => nombres.find((n) => n in valores || banderas.has(n));
  const sobra = sobran({
    ver: ['campo', 'valor', 'valor-archivo', 'dia', 'desde', 'aplicar', 'aunque-no-lo-lea', 'forzar-volver'],
    cambiar: ['desde', 'forzar-volver'],
    volver: ['campo', 'valor', 'valor-archivo', 'dia', 'aunque-no-lo-lea'],
  }[accion]);
  if (sobra) return no(`--${sobra} no va con «${accion}»`);

  let campo = valores.campo;
  let valor;
  let desde;
  if (accion === 'cambiar') {
    if (campo === undefined) return no('cambiar exige --campo');
    const fuera = motivoDeCampo(campo);
    if (fuera) return no(fuera);
    if (('valor' in valores) === ('valor-archivo' in valores)) return no('cambiar exige --valor o --valor-archivo (uno solo)');
    if ('valor' in valores) valor = valores.valor;
    else {
      // El error de JSON no se muestra: su texto puede traer el dato.
      try { valor = JSON.parse(readFileSync(valores['valor-archivo'], 'utf8')); } catch { return no('no se pudo leer --valor-archivo como JSON'); }
    }
    if (dia !== undefined) {
      if (campo !== 'horarios') return no('--dia es solo para horarios');
      if (!DIAS.includes(dia)) return no(`--dia es uno de ${DIAS.join(', ')}`);
    } else if (campo === 'horarios' && esObjeto(valor)) {
      valor = Object.fromEntries(Object.entries(valor).filter(([k]) => !k.startsWith('_')));
    }
    const problemas = problemasDelValor(campo, valor, dia);
    if (problemas.length) return no(`el valor no cumple el contrato: ${ocultarTelefonos(problemas.join(' · '))}`);
  }
  if (accion === 'volver') {
    if (!valores.desde) return no('volver exige --desde <respaldo>');
    const ruta = comprobarRespaldo(valores.desde, { lectura: true });
    if (!ruta.ok) return no(`--desde: ${ruta.motivo}`);
    const leido = leerRespaldoGenerico(valores.desde, { limite: 64 * 1024 });
    if (!leido.ok) return no(`--desde: ${leido.motivo}`);
    desde = leido.respaldo;
    const bien = (e) => esObjeto(e) && typeof e.presente === 'boolean' && tiene(e, 'valor');
    if (desde?.version !== 1 || desde.script !== SCRIPT || !bien(desde.previo) || !bien(desde.escrito)) return no('--desde no es un respaldo de este script');
    if (desde.tenant !== tenant) return no('--desde es de otro comercio');
    if (desde.entorno !== proyecto.entorno) return no('--desde es de otro entorno (staging, produccion o emulador)');
    const fuera = motivoDeCampo(desde.campo);
    if (fuera) return no(fuera);
    // Solo la forma: lo que ya estaba guardado se repone aunque hoy el contrato de carga sea más estricto que las reglas.
    if (desde.previo.presente && !formaConocida(desde.campo, desde.previo.valor)) return no('--desde trae un valor con otra forma: no se repone');
    campo = desde.campo;
  }

  if (aplicar) {
    if (!String(valores['aprobado-por'] ?? '').trim()) return no('--aplicar exige --aprobado-por <quién lo aprobó> (queda en la auditoría)');
    const r = comprobarRespaldo(valores.respaldo);
    if (!r.ok) return no(r.motivo);
    if (proyecto.entorno === 'produccion' && valores['confirmo-produccion'] !== tenant) {
      return no('contra producción falta --confirmo-produccion <tenant> (el mismo id)');
    }
  }
  return {
    ok: true,
    cfg: {
      proyecto: valores.proyecto, entorno: proyecto.entorno, tenant, accion, campo, valor, dia, desde, aplicar,
      respaldo: valores.respaldo, aprobadoPor: valores['aprobado-por'],
      aunqueNoLoLea: banderas.has('aunque-no-lo-lea'), forzarVolver: banderas.has('forzar-volver'),
    },
  };
}

const ocultarTelefonos = (t) => (traeTelefono(t) ? t.replace(/\d(?:[^\p{L}\d]{0,3}\d){7,}/gu, '[número oculto]') : t);
/** El valor en una línea. Lo guardado no muestra un número con forma de teléfono; lo que se va a escribir (`entero`) sale tal cual: se aprueba lo que se lee. */
export function mostrar(campo, { presente, valor }, entero = false) {
  if (!presente) return '(no existe)';
  if (campo === 'horarios' && esObjeto(valor)) return DIAS.map((d) => `${d} ${valor[d] ?? '(sin dato)'}`).join(' · ');
  const texto = JSON.stringify(valor);
  return entero || campo === 'direccionMaps' ? texto : ocultarTelefonos(texto);
}

/** Ficha y `config/negocio`, o el motivo por el que no se sigue. `leer` es `tx.get` o la lectura directa. */
async function leerComercio(refs, leer) {
  const ficha = await leer(refs.ficha);
  if (!ficha.exists) return { motivo: 'no existe el comercio' };
  const estado = ficha.data()?.estado ?? 'activo';
  if (estado !== 'activo') return { motivo: `el comercio está ${estado}: no se reconfigura` };
  const negocio = await leer(refs.negocio);
  if (!negocio.exists) return { motivo: 'el comercio no tiene config/negocio' };
  return { ficha: ficha.data() ?? {}, negocio: negocio.data() ?? {} };
}

class Rechazo extends Error {}

/** `deps`: `{ db, FieldValue, validador, log }`. Devuelve el código de salida. */
export async function ejecutar(cfg, deps) {
  const { db, FieldValue, validador } = deps;
  const log = deps.log ?? ((t) => console.log(t));
  const rechazar = (motivo) => { log(`\n  ✗ ${motivo}. No se escribió nada.\n`); return 2; };
  // Segunda barrera, antes de leer nada: `ejecutar` se puede llamar sin pasar por los argumentos.
  if (cfg.tenant === TENANT_QUE_NO_SE_TOCA) return rechazar(MOTIVO_NO_SE_TOCA);
  if (cfg.accion !== 'ver' && motivoDeCampo(cfg.campo)) return rechazar(motivoDeCampo(cfg.campo));
  if (cfg.accion === 'cambiar') {
    const motivo = motivoDelServidor(cfg.campo, cfg.valor, validador);
    if (motivo) return rechazar(`el servidor rechaza ese texto (${motivo})`);
    const saludo = cfg.campo === 'mensajeSaludo' ? motivoDeMensajeEnPalabras(cfg.campo, cfg.valor, validador) : '';
    if (saludo) return rechazar(saludo);
  }

  const refs = { ficha: db.doc(`tenants/${cfg.tenant}`), negocio: db.doc(`tenants/${cfg.tenant}/config/negocio`) };
  const hoy = await leerComercio(refs, (ref) => ref.get());
  if (hoy.motivo) return rechazar(hoy.motivo);
  const rotulo = `${cfg.entorno} · tenant ${cfg.tenant}`;

  if (cfg.accion === 'ver') {
    log(`\n  ${rotulo}\n`);
    for (const campo of CAMPOS) {
      log(`  ${campo}: ${mostrar(campo, estadoDe(hoy.negocio, campo))}\n      ${lecturaDelCampo(campo, hoy.ficha).texto}`);
    }
    return 0;
  }

  const { campo } = cfg;
  const antes = estadoDe(hoy.negocio, campo);
  let despues;
  if (cfg.accion === 'volver') despues = cfg.desde.previo;
  else if (cfg.dia) {
    // Sin una semana guardada no hay «otros seis días» que conservar.
    if (!esObjeto(antes.valor)) return rechazar('el comercio no tiene horarios: cargue la semana entera con --valor-archivo');
    despues = { presente: true, valor: { ...antes.valor, [cfg.dia]: cfg.valor } };
  } else despues = { presente: true, valor: cfg.valor };

  // La huella aprobada, solo si el campo ya está encendido. Un texto vacío no aprueba nada.
  const aprueba = CON_APROBACION.includes(campo) && encendido(hoy.ficha, idDe(campo));
  const aprobadoAntes = consolaDe(hoy.ficha).aprobados?.[claveAprobada(campo)] ?? null;
  let aprobado = aprobadoAntes;
  if (aprueba && cfg.accion === 'volver') aprobado = cfg.desde.aprobadoPrevio ?? null;
  else if (aprueba) {
    const motivo = motivoDeMensajeEnPalabras(campo, cfg.valor, validador);
    if (motivo) return rechazar(motivo);
    aprobado = cfg.valor.trim() === '' ? null : validador.huellaDeTexto(cfg.valor);
  }

  const lectura = lecturaDelCampo(campo, hoy.ficha);
  log(`\n  ${cfg.aplicar ? 'APLICAR' : 'SECO'} · ${cfg.accion} · ${rotulo}\n`);
  log(`  «${campo}» hoy     : ${mostrar(campo, antes)}`);
  log(`  «${campo}» después : ${mostrar(campo, despues, true)}`);
  log(`  Lectura: ${lectura.texto}.`);
  // Al volver se repone la huella que había, que puede ser de otro texto: entonces ese texto no queda aprobado.
  const quedaAprobado = aprueba && aprobado !== null && typeof despues.valor === 'string' && aprobado === validador.huellaDeTexto(despues.valor);
  if (aprueba) log(quedaAprobado ? '  Aprobación: al aplicar, este texto queda aprobado y el asistente lo usa.' : '  Aprobación: este texto NO queda aprobado; el asistente usa el suyo.');

  if (iguales(antes, despues) && aprobado === aprobadoAntes) { log('\n  Sin diferencias: nada que hacer.\n'); return 0; }
  if (cfg.accion === 'volver' && !iguales(antes, cfg.desde.escrito) && !cfg.forzarVolver) {
    return rechazar('el valor actual ya no es el que dejó ese cambio: volver lo pisaría (para hacerlo igual, --forzar-volver)');
  }
  if (!cfg.aplicar) {
    log('\n  Seco: no se escribió nada. Para escribir: --aplicar --respaldo <ruta> --aprobado-por <quién>.\n');
    return 1;
  }
  if (cfg.accion === 'cambiar' && lectura.lee === false && !cfg.aunqueNoLoLea) {
    return rechazar('el asistente no lee ese campo (para escribirlo igual, --aunque-no-lo-lea)');
  }

  try {
    guardarRespaldo(cfg.respaldo, {
      version: 1, script: SCRIPT, entorno: cfg.entorno, tenant: cfg.tenant, campo, operacion: cfg.accion,
      creadoEn: new Date().toISOString(), previo: antes, escrito: despues,
      aprobadoPrevio: aprobadoAntes,
    });
  } catch (e) {
    if (e?.code === 'EEXIST') return rechazar('ya existe un archivo en esa ruta de respaldo: un respaldo nunca se pisa');
    throw e;
  }
  try {
    await db.runTransaction(async (tx) => {
      const ahora = await leerComercio(refs, (ref) => tx.get(ref));
      if (ahora.motivo) throw new Rechazo(ahora.motivo);
      if (!iguales(estadoDe(ahora.negocio, campo), antes)) throw new Rechazo('el valor cambió mientras tanto: vuelva a mirar el seco');
      if (canonico(consolaDe(ahora.ficha)) !== canonico(consolaDe(hoy.ficha))) throw new Rechazo('el interruptor de la consola cambió mientras tanto: vuelva a mirar el seco');
      tx.update(refs.negocio, {
        [campo]: despues.presente ? despues.valor : FieldValue.delete(),
        actualizadoPor: SCRIPT, actualizadoEn: FieldValue.serverTimestamp(),
      });
      if (aprobado !== aprobadoAntes) tx.update(refs.ficha, { [`datosAsistente.consola.aprobados.${claveAprobada(campo)}`]: aprobado ?? FieldValue.delete() });
      tx.create(db.collection(`tenants/${cfg.tenant}/auditoria`).doc(), {
        accion: ACCION_AUDITORIA, uid: SCRIPT, script: SCRIPT, en: FieldValue.serverTimestamp(), origen: 'script',
        entorno: cfg.entorno, operacion: cfg.accion, campo, dia: cfg.dia ?? null, apruebaTexto: quedaAprobado, aprobadoPor: cfg.aprobadoPor,
      });
    });
  } catch (e) {
    if (e instanceof Rechazo) return rechazar(e.message);
    throw e;
  }
  log(`\n  ✓ Escrito «${campo}». Para volver atrás: --accion volver --desde ${cfg.respaldo}\n`);
  return 0;
}

/** Los jueces COMPILADOS del servidor (los fuentes importan `.js`). Se niega si falta alguno o es más viejo que su fuente. */
async function cargarValidador() {
  const viejo = ([lib, fuente]) => !existsSync(lib) || statSync(lib).mtimeMs < statSync(fuente).mtimeMs;
  if ([
    [new URL('../../functions/lib/central/asistente/datosAsistente.js', import.meta.url), new URL('../../functions/src/central/asistente/datosAsistente.ts', import.meta.url)],
    [new URL('../../functions/lib/central/asistente/comportamiento.js', import.meta.url), new URL('../../functions/src/central/asistente/comportamiento.ts', import.meta.url)],
    [new URL('../../functions/lib/central/asistente/datosDeConsola.js', import.meta.url), new URL('../../functions/src/central/asistente/datosDeConsola.ts', import.meta.url)],
  ].some(viejo)) throw new Error('falta compilar el validador: corra pnpm functions:build');
  const { motivoDeRechazo } = await import('../../functions/lib/central/asistente/datosAsistente.js');
  const { huellaDeTexto, motivoDeMensaje } = await import('../../functions/lib/central/asistente/datosDeConsola.js');
  return { motivoDeRechazo, huellaDeTexto, motivoDeMensaje };
}

async function principal() {
  const a = analizarArgumentos(process.argv.slice(2));
  if (!a.ok) { console.error(`\n  ✗ ${a.motivo}\n\n  ${USO}\n`); process.exit(2); }
  const validador = a.cfg.accion !== 'ver' ? await cargarValidador() : undefined;
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ projectId: a.cfg.proyecto });
  const db = getFirestore();
  const codigo = await ejecutar(a.cfg, { db, FieldValue, validador });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

const directo = () => {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
};
if (directo()) principal().catch((e) => { console.error(`\n  ✗ ${e.message}\n`); process.exit(3); });
