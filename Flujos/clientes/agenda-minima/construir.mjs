#!/usr/bin/env node
/**
 * =============================================================================
 * construir.mjs — arma los JSON de «Agenda mínima (v0)» desde la plantilla
 * =============================================================================
 *
 *   node construir.mjs               escribe agenda-minima.v0.json y agenda-minima.prueba.json
 *   node construir.mjs --verificar   no escribe: sale 1 si algún JSON versionado difiere de lo que se arma
 *
 * QUÉ HACE. `flujo.plantilla.json` es el flujo sin el código: cada nodo Code lleva
 * `"jsCode": "@@nodos/<archivo>.js"`. Acá se reemplaza por
 *
 *     src/lib/agenda.js  +  línea en blanco  +  src/nodos/_comun.js  +  línea en blanco  +  src/nodos/<archivo>.js
 *
 * (la librería de agenda y las utilidades comunes, delante del código del nodo: el nodo
 * Code de n8n no tiene módulos; donde se lee `_comun.js`, son las cuatro partes de `COMUN`). Dos marcas más, para no repetir código que el nodo no usa:
 *   `"@@comun:nodos/<archivo>.js"`  utilidades comunes + el archivo (sin la librería de agenda);
 *   `"@@solo:nodos/<archivo>.js"`   solo el archivo.
 *   (el nodo «Armar mensajes» lleva además `NIEGA_IA_CORE`, la regla de IDENTIDAD del filtro común del core derivada de su fuente, justo delante de su propio código: ver `conReglaDeIdentidad`.)
 *   `"@@medio:<paquete>"`           un módulo común de medios (`Flujos/src/core/medios/`), tal cual, sin edición.
 * Y la rama común del GUARDADO de medios (`../../src/core/sin-agente/guardado.mjs`, contrato M1↔M2 del 29/10/2026): se INJERTA al armar, colgada de
 * «Reportar mensaje (entrante)» y debajo de todo (corre después de la respuesta); la plantilla, el prompt y los nodos propios no se tocan.
 *
 * DOS VARIANTES, de la misma plantilla:
 *   - agenda-minima.v0.json      PRODUCCIÓN: con «WhatsApp Trigger», SIN «Entrada de prueba».
 *   - agenda-minima.prueba.json  PRUEBA: SIN «WhatsApp Trigger» (activarlo en n8n registra el
 *     disparador en Meta y le quita el webhook al flujo vivo) y CON «Entrada de prueba»
 *     (Webhook POST, ruta `REEMPLAZAR_RUTA_DE_PRUEBA`).
 * Al quitar el nodo que no corresponde se quitan también sus conexiones.
 *
 * Node sin dependencias. No lee ningún .env ni llama a la red.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hallazgosDelGuardado, injertarGuardado } from '../../src/core/sin-agente/guardado.mjs';
import { hallazgosDelIndicador, injertarIndicador } from '../../src/core/indicador/indicador-escritura.mjs';
import { hallazgosDeLaRafaga, injertarRafaga } from '../../src/core/rafaga/rafaga.mjs';
import { reglaDeIdentidadDelCore } from './regla-identidad.mjs';
import { textosDeHallazgos as hallazgosDeExpresionesN8n } from '../../src/core/sin-agente/expresiones.mjs';
import { hallazgosCrm, injertarCrm, ramaCrm, rutasPaqueteCrmSenales, validarMapaCrm } from '../../src/modulos/crm/construir-crm.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
/** Los datos del tenant (zona Tenants: solo el mapa de columnas del miniCRM; nunca un id de planilla). */
const ARCHIVO_DE_DATOS_CRM = join(AQUI, '../../../admin/scripts/datos/bellido/crm.json');
/** La credencial del miniCRM la calcula el codigo por tenant (igual que en Evy): nunca sale de datos. */
const CREDENCIAL_CRM = (tenant) => `Google Sheets miniCRM (crm-${tenant})`;
const TENANT_CRM = 'bellido';
/** Los 8 nodos de la rama del miniCRM (el modulo `crm` los genera). */
const NODOS_DE_CRM = ['Prospecto para la planilla', 'Buscar teléfono en planilla', 'Leer IDs de la planilla', 'Leer encabezados de la planilla', 'Decidir fila de la planilla', '¿Acción de la planilla?', 'Agregar fila', 'Actualizar fila'];
const verificar = process.argv.includes('--verificar');
/** Tope de nodos de Bellido. 73 (71 + 2 del indicador de escritura, 21/11/2026) + 4 de la ráfaga: autorizado por Andres el 25/11/2026 («Sí, +4 nodos por flujo»). */
const TOPE_DE_NODOS = 77;

const leer = (ruta) => readFileSync(join(AQUI, ruta), 'utf8');
// Cinco nodos de este flujo son VARIANTES DECLARADAS de core (`Flujos/src/core/sin-agente/agenda/`, B4, 08/12/2026): el archivo vive en core, sin nombres de cliente, y el nodo armado TERMINA en él (lo reconoce M4).
// La plantilla sigue diciendo `nodos/<archivo>.js`; aquí se resuelve de dónde se lee.
const NODOS_EN_CORE = Object.fromEntries(['normalizar-entrada', 'config-del-negocio', 'uso-extendido', 'comercio-no-operativo', 'carga-de-entrada']
  .map((n) => [`nodos/${n}.js`, `../../src/core/sin-agente/agenda/${n}.js`]));
const fuenteDe = (ruta) => (Object.hasOwn(NODOS_EN_CORE, ruta) ? NODOS_EN_CORE[ruta] : `src/${ruta}`);
const LIB = leer('src/lib/agenda.js').trimEnd();
// `COMUN` es la unión, en este orden, de: las constantes propias (`_comun.js`), las utilidades de nodo (core), el estado por teléfono propio (`_estado.js`) y la atención del teléfono (core).
const COMUN = ['src/nodos/_comun.js', '../../src/core/sin-agente/agenda/utilidades-de-nodo.js', 'src/nodos/_estado.js', '../../src/core/sin-agente/agenda/atencion-del-telefono.js']
  .map((r) => leer(r).trimEnd()).join('\n\n');
const plantilla = JSON.parse(leer('flujo.plantilla.json'));

const MARCADOR_ERROR_WORKFLOW = 'REEMPLAZAR_ID_ERROR_WORKFLOW';
const VARIANTES = [
  { archivo: 'agenda-minima.v0.json', errorWorkflow: true, quitar: 'Entrada de prueba', nombre: 'NovuChat Bellido — Agendamiento (Pediatría)' },
  { archivo: 'agenda-minima.prueba.json', quitar: 'WhatsApp Trigger', nombre: 'NovuChat — Agenda mínima (v0, prueba)' },
];

// Los tres módulos comunes de medios (`Flujos/src/core/medios/`) se INCLUYEN desde su fuente con `"@@medio:<paquete>"`,
// sin una sola edición: nunca se copian a esta carpeta (una prueba compara el código del nodo con el módulo).
const MEDIOS = {
  'm-transcripcion': '../../src/core/medios/preparar-transcripcion.js',
  'm-imagen': ['../../src/core/medios/anuncio-por-titular.js', '../../src/core/medios/preparar-imagen.js'],
  'm-no-aceptado': '../../src/core/medios/medio-no-aceptado.js',
  // El miniCRM (modulo `crm`, adaptador general de senales): tambien se INCLUYE desde su fuente, nunca se copia.
  ...Object.fromEntries(Object.entries(rutasPaqueteCrmSenales()).map(([k, rutas]) => [k, rutas.map((r) => relative(AQUI, r))])),
};
const MAPA_CRM = JSON.parse(readFileSync(ARCHIVO_DE_DATOS_CRM, 'utf8')).crm;
{
  const errores = validarMapaCrm(MAPA_CRM);
  if (errores.length) throw new Error(`admin/scripts/datos/bellido/crm.json: el mapa de columnas no es valido: ${errores.join('; ')}`);
}

// La regla de IDENTIDAD del FILTRO COMÚN (`Flujos/src/core/texto/filtro-redaccion.js`, prohibición 4: el asistente nunca niega ser una IA) se DERIVA de su fuente al armar, nunca se copia a esta carpeta:
// se lee el bloque «negar ser una IA» de la lista del core y se inyecta como `NIEGA_IA_CORE` delante del código propio de «Armar mensajes» (`conReglaDeIdentidad`). Se incluye SOLO ese bloque, no todo el
// filtro: el resto (pagos, «recibido», horas…) rechaza texto legítimo de una agenda. Si el core mueve o renombra el bloque, este armado FALLA a propósito (y `niega-ia.test.ts` lo cubre).
const NIEGA_IA_CORE = reglaDeIdentidadDelCore();

// La BAJA común (`Flujos/src/core/conversacion/baja.js`, 13/11/2026; decisión de Andres del 17/11/2026 para Bellido): la pieza se INCLUYE byte a byte, sin copiar ni alterar, delante del código propio de
// «Decidir turno» (`bjPideBaja`) y de «Armar mensajes» (`bjTextoBaja`). La expresión del nodo «Reportar mensaje (entrante)» es LITERALMENTE la de la pieza (`expresionDeBaja`): se deriva de la fuente al armar.
const BAJA_CORE = leer('../../src/core/conversacion/baja.js').trimEnd();
const NODOS_CON_BAJA = new Set(['Decidir turno', 'Armar mensajes']);
const BAJA_EXPRESION = /^const BJ_BAJA = (\/.+\/i);$/m.exec(BAJA_CORE)?.[1];
const BAJA_PLEGADO = /^function bjPlegar\(texto\) \{\n {2}return String\(texto === undefined \|\| texto === null \? '' : texto\)(\..+);\n\}$/m.exec(BAJA_CORE)?.[1];
if (!BAJA_EXPRESION || !BAJA_PLEGADO) throw new Error('baja.js: no se encontró la expresión o el plegado de la pieza común');
/** El cuerpo de «Reportar mensaje (entrante)»: el literal de la pieza común y su plegado, sobre `t.texto` (en una nota de voz va vacío: ahí marca el saliente). */
const CUERPO_ANTERIOR_REPORTE_ENTRANTE = "evento: /no (me )?(escrib|mand|molest|contact|llam)|dej(a|á|e|en) de escribir|no quiero (más|mas) mensajes|b[oó]rr(a|e)me|qu[ií]t(a|e)me|d(a|á|e)me de baja|^stop$/i.test(String(t.texto || '')) ? 'no_contactar' : undefined";
const CUERPO_NUEVO_REPORTE_ENTRANTE = `evento: ${BAJA_EXPRESION}.test(String(t.texto || '')${BAJA_PLEGADO}) ? 'no_contactar' : undefined`;

/** El código de un nodo con la baja común justo DELANTE de su propio código (después de la librería y las utilidades). */
function conBaja(codigo, marca) {
  const propio = leer(`src/${marca.slice('@@'.length)}`).trimEnd();
  if (!codigo.endsWith(`${propio}\n`)) throw new Error('baja: el código armado ya no termina en el código propio del nodo');
  return `${codigo.slice(0, codigo.length - propio.length - 1)}${BAJA_CORE}\n\n${propio}\n`;
}

// El AVISO A RECEPCIÓN CON EL CLIENTE (`Flujos/src/core/conversacion/aviso-recepcion.js`, 22/11/2026): nombre y teléfono del cliente en todo aviso a recepción y el selector de la plantilla de aviso (solo con estado APPROVED).
// Se INCLUYE byte a byte delante del código propio de «Armar mensajes» (`apCliente`, `apPlantillaAviso`); nunca se copia.
const AVISO_RECEPCION_CORE = leer('../../src/core/conversacion/aviso-recepcion.js').trimEnd();
function conAvisoRecepcion(codigo, marca) {
  const propio = leer(`src/${marca.slice('@@'.length)}`).trimEnd();
  if (!codigo.endsWith(`${propio}\n`)) throw new Error('aviso a recepción: el código armado ya no termina en el código propio del nodo');
  return `${codigo.slice(0, codigo.length - propio.length - 1)}${AVISO_RECEPCION_CORE}\n\n${propio}\n`;
}

// La NEGATIVA SIN RESPALDO (`Flujos/src/core/texto/negativa-sin-respaldo.js`, 10/12/2026): `ctNegativaSinRespaldo` delante del código propio de «Armar mensajes»; nunca se copia.
const NEGATIVA_CORE = leer('../../src/core/texto/negativa-sin-respaldo.js').trimEnd();
function conNegativa(codigo, marca) {
  const propio = leer(`src/${marca.slice('@@'.length)}`).trimEnd();
  if (!codigo.endsWith(`${propio}\n`)) throw new Error('negativa: el código armado ya no termina en el código propio del nodo');
  return `${codigo.slice(0, codigo.length - propio.length - 1)}${NEGATIVA_CORE}\n\n${propio}\n`;
}

// SIN AVISO AFIRMADO (`Flujos/src/core/texto/sin-aviso-afirmado.js`, 28/12/2026): `txSinAvisoAlDoctor` delante del código propio de «Armar mensajes». Y la EXIGENCIA DE ENTREGA
// (`Flujos/src/core/sin-agente/agenda/exigir-entrega.js`): `cnExigirEntrega` delante del código de «Resumen del turno». Se incluyen byte a byte; nunca se copian.
const SIN_AVISO_CORE = leer('../../src/core/texto/sin-aviso-afirmado.js').trimEnd();
const ENTREGA_CORE = leer('../../src/core/sin-agente/agenda/exigir-entrega.js').trimEnd();
function conPiezaDelante(codigo, marca, pieza) {
  const propio = leer(`src/${marca.slice(marca.indexOf(':') > 0 ? marca.indexOf(':') + 1 : '@@'.length)}`).trimEnd();
  if (!codigo.endsWith(`${propio}\n`)) throw new Error('pieza de core: el código armado ya no termina en el código propio del nodo');
  return `${codigo.slice(0, codigo.length - propio.length - 1)}${pieza}\n\n${propio}\n`;
}

// El TRATO de los textos fijos (`Flujos/src/core/texto/utilidades-de-texto.js`, `utAUsted`): los textos del flujo están en tuteo y, con `voz.tratamientoClave === 'usted'`, `agmT` los convierte. La pieza se INCLUYE byte a byte
// delante del código propio de los nodos que dicen un texto fijo al paciente (y de «Config del negocio», que convierte los textos de respaldo); nunca se copia.
const UTILIDADES_DE_TEXTO_CORE = leer('../../src/core/texto/utilidades-de-texto.js').trimEnd();
const NODOS_CON_TRATO = new Set(['Config del negocio', 'Comercio no operativo', 'Armar mensajes']);
function conUtilidadesDeTexto(codigo, marca) {
  const propio = leer(fuenteDe(marca.slice(marca.indexOf(':') > 0 ? marca.indexOf(':') + 1 : '@@'.length))).trimEnd();
  if (!codigo.endsWith(`${propio}\n`)) throw new Error('trato: el código armado ya no termina en el código propio del nodo');
  return `${codigo.slice(0, codigo.length - propio.length - 1)}${UTILIDADES_DE_TEXTO_CORE}\n\n${propio}\n`;
}

/** «Armar mensajes» lleva `NIEGA_IA_CORE` justo DELANTE de su propio código (después de la librería y las utilidades). */
function conReglaDeIdentidad(codigo, marca) {
  const propio = leer(`src/${marca.slice('@@'.length)}`).trimEnd();
  if (!codigo.endsWith(`${propio}\n`)) throw new Error('Armar mensajes: el código armado ya no termina en armar-mensajes.js');
  return `${codigo.slice(0, codigo.length - propio.length - 1)}${NIEGA_IA_CORE}\n\n${propio}\n`;
}

function codigoDe(marca, nodo) {
  if (marca.startsWith('@@medio:')) {
    const archivo = MEDIOS[marca.slice('@@medio:'.length)];
    if (!archivo) throw new Error(`${nodo}: paquete de medios desconocido: ${marca}`);
    return [].concat(archivo).map((a) => leer(a).trimEnd()).join('\n') + '\n';
  }
  const modo = marca.startsWith('@@solo:') ? 'solo' : (marca.startsWith('@@comun:') ? 'comun' : 'todo');
  const ruta = marca.slice(modo === 'solo' ? '@@solo:'.length : (modo === 'comun' ? '@@comun:'.length : '@@'.length));
  if (!/^nodos\/[a-z0-9-]+\.js$/.test(ruta)) throw new Error(`${nodo}: ruta de código no válida: ${marca}`);
  if (!existsSync(join(AQUI, fuenteDe(ruta)))) throw new Error(`${nodo}: no existe ${fuenteDe(ruta)}`);
  const propio = leer(fuenteDe(ruta)).trimEnd();
  return (modo === 'solo' ? propio : (modo === 'comun' ? `${COMUN}\n\n${propio}` : `${LIB}\n\n${COMUN}\n\n${propio}`)) + '\n';
}

function armar(v) {
  const flujo = JSON.parse(JSON.stringify(plantilla));
  flujo.name = v.nombre;
  // ALERTA DE «ENVÍO INCIERTO» (M6, `settings.errorWorkflow`): solo la salida de producción lleva el marcador EXACTO, que `publicar-flujo.sh` y `preparar-import.sh` resuelven por el nombre
  // «NovuChat — Error de envío incierto» y FALLAN si no existe. Es un ajuste: 0 nodos y 0 mensajes por conversación (corre solo cuando una ejecución falla). La variante de prueba no lo lleva.
  if (v.errorWorkflow) flujo.settings = { ...flujo.settings, errorWorkflow: MARCADOR_ERROR_WORKFLOW };
  flujo.nodes = flujo.nodes.filter((n) => n.name !== v.quitar);
  // LA RAMA DEL miniCRM se GENERA (modulo `crm`), no se copia: 8 nodos colgados de «Armar mensajes» ADEMAS de sus conexiones previas, por debajo del envio
  // (y = 640, a la derecha de todo lo demas). Va en las DOS variantes; la de prueba lleva el id de planilla vacio y por eso no escribe en ninguna hoja.
  const rama = ramaCrm({ credencial: '@@cred:crm', desde: 'Armar mensajes', paquete: 'crm-decidir-senales', x: 9080, y: 640 });
  flujo.nodes.push(...rama.nodes);
  Object.assign(flujo.connections, rama.connections);
  const previoDeArmar = (flujo.connections['Armar mensajes'] && flujo.connections['Armar mensajes'].main && flujo.connections['Armar mensajes'].main[0]) || [];
  flujo.connections['Armar mensajes'] = { main: [[...previoDeArmar, { node: rama.entrada, type: 'main', index: 0 }]] };
  for (const n of flujo.nodes) {
    const js = n.parameters && n.parameters.jsCode;
    if (typeof js === 'string' && js.startsWith('@@')) {
      let armado = codigoDe(js, n.name);
      if (NODOS_CON_TRATO.has(n.name)) armado = conUtilidadesDeTexto(armado, js);
      if (NODOS_CON_BAJA.has(n.name)) armado = conBaja(armado, js);
      if (n.name === 'Armar mensajes') armado = conPiezaDelante(conNegativa(conAvisoRecepcion(armado, js), js), js, SIN_AVISO_CORE);
      if (n.name === 'Resumen del turno') armado = conPiezaDelante(armado, js, ENTREGA_CORE);
      n.parameters.jsCode = n.name === 'Armar mensajes' ? conReglaDeIdentidad(armado, js) : armado;
    }
    if (n.name === 'Reportar mensaje (entrante)') {
      const cuerpo = n.parameters.jsonBody;
      if (typeof cuerpo !== 'string' || !cuerpo.includes(CUERPO_ANTERIOR_REPORTE_ENTRANTE)) throw new Error('Reportar mensaje (entrante): el cuerpo de la plantilla ya no es el esperado');
      n.parameters.jsonBody = cuerpo.replace(CUERPO_ANTERIOR_REPORTE_ENTRANTE, () => CUERPO_NUEVO_REPORTE_ENTRANTE);
    }
    // La credencial del miniCRM la calcula el tenant; nunca sale de datos.
    for (const c of Object.values(n.credentials || {})) if (c && c.name === '@@cred:crm') c.name = CREDENCIAL_CRM(TENANT_CRM);
    // La variante de PRUEBA no escribe en ninguna planilla: el id va vacio (nunca la hoja de un cliente real).
    if (n.name === 'Config base' && v.quitar === 'WhatsApp Trigger') {
      for (const a of n.parameters.assignments.assignments) if (a.name === 'planillaProspectosId') a.value = '';
    }
  }
  const vivos = new Set(flujo.nodes.map((n) => n.name));
  const conexiones = {};
  for (const [de, salidas] of Object.entries(flujo.connections)) {
    if (!vivos.has(de)) continue;
    conexiones[de] = { main: (salidas.main || []).map((s) => (s || []).filter((c) => vivos.has(c.node))) };
  }
  flujo.connections = conexiones;
  // El GUARDADO de medios (módulo común, nunca copiado): credenciales tomadas por nombre del flujo ya armado (ingesta del reporte, WhatsApp de «Descargar medio»).
  injertarGuardado(flujo, { guardarUrl: 'https://us-east1-novuchat-demo.cloudfunctions.net/guardarMedio' });
  // El INDICADOR de escritura (los tres puntos; módulo común, nunca copiado): rama lateral ANTES del modelo, con la credencial del envío por Graph, sin Continue on Fail fuera de ese nodo. Excepción a la prohibición 5 autorizada por Andres el 21/11/2026.
  injertarIndicador(flujo, { ancla: { nodo: '¿Extraer?' } });
  // La RÁFAGA (módulo común, nunca copiado; 25/11/2026): 2-3 textos seguidos del mismo teléfono se contestan UNA vez. El ancla va DESPUÉS de todos los desvíos que responden por otra rama (comercio no operativo, uso extendido) y de
  // «Reportar mensaje (entrante)»; el item del ancla es la respuesta del reporte (HTTP en línea), así que el id, el teléfono, el número y el texto se leen de «Interpretar entrada» (`fuente`, el que emite el mensaje con `texto`), que corre una vez por mensaje.
  // «Decidir turno» lee `textoDelTurno` de «Agrupar ráfaga». Mensajes por conversación: ninguno agregado; una ráfaga de n textos quita n-1.
  injertarRafaga(flujo, { ancla: { nodo: '¿Atención normal?', salida: 0, destino: '¿Bajar medio?' }, fuente: 'Interpretar entrada', consumidor: 'Decidir turno', campos: { texto: 'texto' }, posicion: [2360, 380] });
  const hallazgosRafaga = hallazgosDeLaRafaga(flujo, { exigir: true, fuente: 'Interpretar entrada', consumidor: 'Decidir turno', campos: { texto: 'texto' } });
  if (hallazgosRafaga.length) throw new Error(`${v.archivo}: ráfaga: ${hallazgosRafaga.join('; ')}`);
  if (flujo.nodes.length > TOPE_DE_NODOS) throw new Error(`${v.archivo}: tiene ${flujo.nodes.length} nodos y el tope es ${TOPE_DE_NODOS}`);
  // La misma guardia que la prueba de CI «guardado obligatorio»: nueve nodos, ningún Code que lea el binario, retención en «none» (contrato v2 del 30/10).
  const hallazgosGuardado = hallazgosDelGuardado(flujo, { exigir: true });
  if (hallazgosGuardado.length) throw new Error(`${v.archivo}: ${hallazgosGuardado.join('; ')}`);
  const hallazgosIndicador = hallazgosDelIndicador(flujo, { exigir: true });
  if (hallazgosIndicador.length) throw new Error(`${v.archivo}: ${hallazgosIndicador.join('; ')}`);
  // El sandbox de EXPRESIONES de n8n (07/11/2026): ninguna expresión lee prototype/__proto__/constructor ni usa Function, eval, process, require, globalThis o this.
  const hallazgosExpr = hallazgosDeExpresionesN8n(flujo);
  if (hallazgosExpr.length) throw new Error(`${v.archivo}: ${hallazgosExpr.join('; ')}`);
  // El mapa de columnas del tenant (dato, no codigo) dentro de los nodos del modulo y los rangos de lectura de los nodos de Google; y la guardia del miniCRM
  // (rangos que no llegan a la letra del diagnostico del equipo ni pasan de la ultima del bot; retencion de ejecuciones en «none»; la rama completa y su credencial).
  injertarCrm(flujo, MAPA_CRM);
  const hallazgosDelCrm = hallazgosCrm(flujo, MAPA_CRM);
  for (const n of NODOS_DE_CRM) if (!flujo.nodes.some((x) => x.name === n)) hallazgosDelCrm.push(`falta el nodo «${n}»`);
  for (const n of flujo.nodes.filter((x) => x.type === 'n8n-nodes-base.googleSheets' || x.name === 'Leer encabezados de la planilla')) {
    const g = n.credentials && n.credentials.googleApi;
    if (!g || g.name !== CREDENCIAL_CRM(TENANT_CRM)) hallazgosDelCrm.push(`«${n.name}» no usa la credencial ${CREDENCIAL_CRM(TENANT_CRM)}`);
  }
  if (hallazgosDelCrm.length) throw new Error(`${v.archivo}: miniCRM: ${hallazgosDelCrm.join('; ')}`);
  const texto = JSON.stringify(flujo, null, 2) + '\n';
  if (texto.includes('"@@')) throw new Error(`${v.archivo}: quedó una marca @@ sin reemplazar`);
  const ids = flujo.nodes.map((n) => n.id);
  if (new Set(ids).size !== ids.length) throw new Error(`${v.archivo}: ids de nodo repetidos`);
  return texto;
}

let difiere = false;
for (const v of VARIANTES) {
  const texto = armar(v);
  const ruta = join(AQUI, v.archivo);
  if (verificar) {
    const actual = existsSync(ruta) ? readFileSync(ruta, 'utf8') : null;
    if (actual !== texto) {
      difiere = true;
      console.error(`✗ ${v.archivo} ${actual === null ? 'no existe' : 'difiere de lo que arma la plantilla'}: corra «node construir.mjs»`);
    } else {
      console.log(`✓ ${v.archivo} al día`);
    }
  } else {
    writeFileSync(ruta, texto);
    console.log(`✓ ${v.archivo} escrito (${JSON.parse(texto).nodes.length} nodos)`);
  }
}
process.exit(difiere ? 1 : 0);
