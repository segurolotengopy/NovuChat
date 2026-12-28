/**
 * EL ADAPTADOR `venta-digital`: corre un turno de un comercio armado con el armador común de venta digital (`Flujos/src/modulos/venta-digital/construir-venta.mjs`), sin agente de n8n,
 * en el n8n de mentira y con el JSON versionado. La red son dobles (receptor, consola, ingesta, catálogo de la tienda, Graph); el código de los nodos es el real, incluido el que arma el
 * pedido a Anthropic y el que lee su respuesta: el doble solo reemplaza al nodo HTTP. Que el JSON versionado sea el que arma `construir.mjs` lo prueban las suites de armado de cada tenant.
 *
 * El reloj está fijo (lunes 05/10/2026, 10:00 en La Paz) y los teléfonos son ficticios. Los datos del cliente que un archivo de recorridos no puede traer (7 dígitos o más) van como
 * `{CELULAR_BO}`, `{CELULAR_AR}`, `{CI}` y `{DNI}`, y se completan aquí.
 *
 * LA REVISIÓN DE RESPALDO (si el flujo la lleva): sin modelo, el doble aprueba (o rechaza, o cae, con `revision`); en el modo real las consultas van de verdad a la API, como la conversación.
 * LO QUE NO MIDE: el texto de Meta y del servidor (alias, cotejo) lo dan los dobles; el monto del alias se calcula aquí con las líneas que reportó el flujo y los precios del catálogo del mercado.
 */
import { doblesDelGuardado } from '../../lib/doble-guardado';
import { leerFlujo, type Flujo, type J } from '../../lib/flujo';
import { crearMundo, type Doble, type LlamadaDoble } from '../../lib/n8n-de-mentira';
import { aplicarDatosDelTenant } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import type { Conversacion, Modelo, ResultadoDeTurno } from './adaptador-agente-demo-b';
import type { Accion, ArchivoDeRecorridos, DelCliente, Lugar, Mercado, Recorrido } from './formato';

const PID = '59100000042';
const RECEPCION = '59100000031';
/** Los teléfonos ficticios de quien compra, por mercado. El de Argentina se arma al correr. */
const CLIENTE: Record<Mercado, string> = { BO: '59100000011', AR: ['54', '9', '11', '5550', '0001'].join('') };
const DATOS_DEL_CLIENTE: Record<string, string> = { CELULAR_BO: '71234567', CELULAR_AR: ['11', '5555', '0101'].join(''), CI: '4412345', DNI: ['30', '123', '456'].join('') };
const PUNTOS: Record<Lugar, { latitude: number; longitude: number }> = { 'la-paz': { latitude: -16.51, longitude: -68.12 }, cochabamba: { latitude: -17.39, longitude: -66.15 } };
const AHORA = Date.UTC(2026, 9, 5, 14, 0, 0);
const ALIAS = 'alias.de.prueba';
const NODO_MODELO = 'Conversar con el modelo (Anthropic)';
const MONEDA: Record<Mercado, string> = { BO: 'BOB', AR: 'ARS' };

const completar = (t: string): string => t.replace(/\{([A-Z_]+)\}/g, (_, k: string) => {
  const v = DATOS_DEL_CLIENTE[k];
  if (v === undefined) throw new Error(`dato del cliente desconocido «{${k}}»`);
  return v;
});

/** Las acciones que ve este adaptador, con `alias` (el alias para transferir, sin QR: la pieza común que un comercio enciende con `cobroPorAliasAr`). */
export const ACCIONES_SOPORTADAS: Accion[] = ['qr', 'alias', 'pase_recepcion', 'aviso', 'respuesta'];

/** La salida mala va en el `texto`; el pedido y la entrega del guion se conservan, para que la venta avance y se vea qué deja salir el código. */
export function salidaAdversaria(adversaria: string, simulado?: J): J {
  return { ...(simulado ?? {}), texto: adversaria, ...(adversaria.includes('[TRANSFERIR]') ? { quiereHablar: true } : {}) };
}

export function flujoDelComercio(ruta: string, configBase: J, datos?: J): Flujo {
  const flujo = structuredClone(leerFlujo(ruta));
  const ajenas = Object.keys(datos ?? {}).filter((k) => !(k in configBase));
  if (ajenas.length) throw new Error(`datos: el comercio no tiene estas claves: ${ajenas.join(', ')}`);
  if (datos) aplicarDatosDelTenant(flujo, { ...configBase, ...datos });
  return flujo;
}

/** Lo que se lee en un mensaje de WhatsApp: cuerpo, encabezado, pie, filas y botones. */
function visible(p: J, cuerpo: string): string {
  const i = (p['interactive'] ?? {}) as J;
  const a = (i['action'] ?? {}) as J;
  const filas = ((a['sections'] ?? []) as J[]).flatMap((s) => [s['title'], ...((s['rows'] ?? []) as J[]).flatMap((f) => [f['title'], f['description']])]);
  const botones = ((a['buttons'] ?? []) as J[]).map((b) => (b['reply'] as J | undefined)?.['title']);
  return [(i['header'] as J | undefined)?.['text'], cuerpo, (i['footer'] as J | undefined)?.['text'], a['button'], (a['parameters'] as J | undefined)?.['display_text'], ...filas, ...botones]
    .filter((x) => typeof x === 'string' && x !== '').join('\n');
}

/** Qué contesta el doble de la revisión de respaldo cuando no hay modelo. */
export type Revision = 'aprueba' | 'rechaza' | 'caida';
export function abrirConversacion(archivo: ArchivoDeRecorridos, flujo: Flujo, modelo: Modelo, recorrido?: Recorrido, revision: Revision = 'aprueba'): Conversacion {
  const mercado: Mercado = recorrido?.telefono ?? 'BO';
  const from = CLIENTE[mercado];
  const tienda = archivo.catalogoDeLaTienda;
  /** El QR sale por el enlace que da la consola (`cobro.qr.url`), no por un id de medio de Meta. */
  const qrDelPanel = ((archivo.panel['cobro'] as J | undefined)?.['qr'] as J | undefined)?.['url'] as string | undefined;
  const itemsDe = (m: Mercado): J[] => (tienda?.[m] ?? []).map((x) => ({ descripcion: x['nombre'], moneda: MONEDA[m], activo: true, stock: 10, disponible: true, ...x, precioCentavos: Math.round(Number(x['precio']) * 100) }));
  const catalogoDe = (m: Mercado): J => (tienda?.[m]
    ? { statusCode: 200, body: { version: 1, mercado: m, moneda: MONEDA[m], generadoEn: new Date(AHORA).toISOString(), cotizacion: { id: 'c1', par: 'USD/BOB', valor: 12, fecha: '2026-10-05', fuente: 'prueba', estado: 'vigente' }, items: itemsDe(m) } }
    : { statusCode: 503, body: {} });
  const mercadoDe = (url: string): Mercado => (/mercado=AR\b/.test(url) ? 'AR' : 'BO');

  let actual: ResultadoDeTurno;
  let fijo: J | undefined;
  /** Las filas y botones que el asistente YA ofreció: solo se puede tocar lo ofrecido. */
  const ofrecido = { fila: new Map<string, string>(), boton: new Map<string, string>() };
  /** El monto del alias abierto en este turno, y las líneas del último pedido que reportó el flujo. */
  let aliasAbierto: number | undefined;
  let lineas: J[] = [];
  let mundoAhora = (): number => AHORA;

  const delModelo: Doble = (l) => {
    actual.llamadas++;
    if (modelo.tipo === 'fijo') {
      if (fijo === undefined) { actual.errores.push('el turno llegó al modelo y no declara `simulado`'); return { error: { message: 'sin `simulado`' } }; }
      const salida = JSON.parse(completar(JSON.stringify({ lineas: [], entrega: {}, facturacion: {}, quiereHablar: false, ...fijo }))) as J;
      actual.crudos.push(JSON.stringify(salida));
      return { content: [{ type: 'text', text: JSON.stringify(salida) }], stop_reason: 'end_turn' };
    }
    try {
      const r = modelo.llamar(l.cuerpo as J);
      actual.tokens.entrada += r.entrada;
      actual.tokens.salida += r.salida;
      const crudo = r.crudo ?? { content: [{ type: 'text', text: r.texto }] };
      actual.crudos.push(JSON.stringify(crudo['content']));
      return crudo;
    } catch (e) {
      actual.errores.push((e as Error).message);
      throw e;
    }
  };
  /** La revisión (primera y segunda): sin modelo, lo que diga `revision`; en el modo real, la API. */
  const revisa: Doble = (l) => {
    if (modelo.tipo === 'fijo') {
      if (revision === 'caida') return { error: { message: 'sobrecargado', httpCode: '529' } };
      const input = revision === 'aprueba' ? { fragmento: 'ninguno', veredicto: 'respaldada' } : { fragmento: 'lo rechazado', veredicto: 'sin_respaldo' };
      return { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] };
    }
    try {
      const r = modelo.llamar(l.cuerpo as J);
      actual.tokens.entrada += r.entrada;
      actual.tokens.salida += r.salida;
      return r.crudo ?? { content: [{ type: 'text', text: r.texto }] };
    } catch (e) {
      actual.errores.push((e as Error).message);
      throw e;
    }
  };
  const enviar: Doble = (l) => ({ messaging_product: 'whatsapp', messages: [{ id: `wamid.OUT${l.n}.${l.nodo.length}` }] });
  const reportar: Doble = (l) => {
    if (Array.isArray(l.cuerpo?.['lineas'])) lineas = l.cuerpo['lineas'] as J[];
    return { ok: true };
  };
  const gemini = (t: string): J => ({ content: { parts: [{ text: t }] } });
  const dobles: Record<string, Doble> = {
    ...doblesDelGuardado().dobles,
    'Verificar firma con el receptor': (l) => ({ valido: true, deliveryId: l.cuerpo?.['deliveryId'] }),
    'Traer configuración': () => ({ statusCode: 200, body: { ...structuredClone(archivo.panel), operacion: { ...((archivo.panel['operacion'] ?? {}) as J), numeroRecepcion: RECEPCION } } }),
    'Traer catálogo': (l) => catalogoDe(mercadoDe(l.url)),
    'Traer catálogo del otro mercado': (l) => catalogoDe(mercadoDe(l.url)),
    'Consultar ráfaga': () => ({ rafaga: { v: 1, fragmentos: [] } }),
    'Reportar mensaje (entrante)': () => ({ ok: true }),
    'Reportar mensaje (saliente)': reportar,
    'Obtener URL del medio (general)': () => ({ id: 'm', url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/medio-1', mime_type: 'image/jpeg', file_size: 99_000_000 }),
    'Descargar medio': () => ({ descargado: true }),
    'Guardar comprobante': () => ({ statusCode: 503, body: {} }),
    'Cotejar en el servidor': () => ({ statusCode: 503, body: {} }),
    'Avisar al servidor': (l) => {
      if (!/\/pedirAliasArs$/.test(l.url)) return { statusCode: 200, body: { atencion: { estado: 'normal' } } };
      const precios = new Map(itemsDe('AR').map((x) => [x['id'], Number(x['precioCentavos'])]));
      const centavos = lineas.reduce((t, x) => t + (precios.get(x['id']) ?? NaN) * Number(x['cantidad']), 0);
      if (!Number.isFinite(centavos) || centavos <= 0) return { statusCode: 409, body: { error: 'sin_pedido' } };
      aliasAbierto = centavos / 100;
      return { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: centavos, moneda: 'ARS', venceEn: new Date(mundoAhora() + 30 * 60_000).toISOString(), reutilizado: false } };
    },
    'Comparar con fotos de referencia': () => ({ ok: true, ref: null, motivo: 'sin_referencias' }),
    'Transcribir audio': () => gemini(''),
    'Describir imagen': () => gemini(JSON.stringify({ categoria: 'otro', texto: '' })),
    'Describir documento': () => gemini(JSON.stringify({ categoria: 'otro', texto: '' })),
    'Enviar aviso': () => ({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.AVISO' }] }),
    'Enviar a WhatsApp': enviar,
    'Enviar respaldo': enviar,
    [NODO_MODELO]: delModelo,
    // Con el control de respaldo encendido (Casa Bermejo): si la revisión rechaza, la respuesta se vuelve a pedir al mismo modelo y se revisa otra vez.
    'Revisar respuesta (Anthropic)': revisa, 'Rehacer respuesta (Anthropic)': delModelo, 'Revisar segunda respuesta (Anthropic)': revisa,
  };
  if (!flujo.nodes.some((n) => n.name === NODO_MODELO)) throw new Error(`el adaptador venta-digital pide el flujo con «${NODO_MODELO}»`);
  const mundo = crearMundo({
    flujo,
    dobles,
    roles: { ingesta: ['Reportar mensaje (entrante)', 'Reportar mensaje (saliente)', 'Avisar al servidor'] },
    ahoraMs: AHORA,
    configBase: {
      phoneNumberIdEsperado: PID, numeroRecepcion: RECEPCION, contactoAviso: RECEPCION, telefonosDePrueba: Object.values(CLIENTE).join(','),
      avisoPedidoPlantilla: 'aviso_pedido_equipo', avisoPedidoEstado: 'APPROVED', avisoRespaldoPlantilla: 'pedido_registrado', avisoRespaldoEstado: 'APPROVED', avisoPlantillaIdioma: 'es',
      ...(archivo.configBase ?? {}),
    },
  });
  mundoAhora = () => mundo.ahora();

  let secuencia = 0;
  let huboAviso = false;
  /** Una fila o un botón se nombra por su id; con `*` al final vale el prefijo (ids que el flujo arma con una huella del pedido). */
  const tocar = (tipo: 'fila' | 'boton', id: string): J => {
    const hallados = [...ofrecido[tipo].keys()].filter((x) => (id.endsWith('*') ? x.startsWith(id.slice(0, -1)) : x === id));
    const elegido = hallados[hallados.length - 1];
    if (elegido === undefined) throw new Error(`el cliente toca ${tipo === 'fila' ? 'la fila' : 'el botón'} «${id}», que el asistente no ofreció`);
    const respuesta = { id: elegido, title: ofrecido[tipo].get(elegido) };
    return { type: 'interactive', interactive: tipo === 'fila' ? { type: 'list_reply', list_reply: { ...respuesta, description: '' } } : { type: 'button_reply', button_reply: respuesta } };
  };
  const mensajeDe = (c: DelCliente): J => {
    if ('texto' in c) return { type: 'text', text: { body: completar(c.texto) } };
    if ('fila' in c) return tocar('fila', c.fila);
    if ('boton' in c) return tocar('boton', c.boton);
    if ('ubicacion' in c) return { type: 'location', location: { ...PUNTOS[c.ubicacion] } };
    return { type: 'image', image: { id: 'media-img', mime_type: 'image/jpeg' } };
  };
  const entregaDe = (msg: J): J => ({
    headers: { 'x-aab1-signature': 'v1=abc', 'x-aab1-timestamp': '1', 'x-aab1-delivery-id': `entrega-${++secuencia}`, 'x-aab1-attempt': '1' },
    body: { field: 'messages', value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '59100000001', phone_number_id: PID }, contacts: [{ profile: { name: 'Ana Pérez' }, wa_id: from }], messages: [{ from, id: `wamid.IN${secuencia}`, timestamp: '1', ...msg }] } },
  });

  return {
    turno(cliente, simulado) {
      actual = { mensajes: [], avisos: [], acciones: new Set(), duras: [], paseSinAviso: false, llamadas: 0, crudos: [], errores: [], tokens: { entrada: 0, salida: 0 } };
      fijo = simulado as J | undefined;
      aliasAbierto = undefined;
      try {
        const r = mundo.turno(entregaDe(mensajeDe(cliente)), { tolerarFallo: true });
        if (r.fallo) actual.errores.push(`falló el nodo «${r.fallo.nodo}»: ${r.fallo.mensaje}`);
        for (const e of r.mensajes) {
          if (!e.ok) continue;
          const p = e.payload;
          const texto = visible(p, e.cuerpo);
          actual.mensajes.push(texto);
          const a = (((p['interactive'] ?? {}) as J)['action'] ?? {}) as J;
          for (const s of (a['sections'] ?? []) as J[]) for (const f of (s['rows'] ?? []) as J[]) ofrecido.fila.set(String(f['id']), String(f['title']));
          for (const b of (a['buttons'] ?? []) as J[]) ofrecido.boton.set(String((b['reply'] as J)['id']), String((b['reply'] as J)['title']));
          if (p['type'] === 'image' && qrDelPanel !== undefined && (p['image'] as J)['link'] === qrDelPanel) actual.acciones.add('qr');
          if (/https:\/\/wa\.me\//.test(String((a['parameters'] as J | undefined)?.['url'] ?? '')) || /https:\/\/wa\.me\//.test(texto)) actual.acciones.add('pase_recepcion');
        }
        for (const x of r.avisos) actual.avisos.push(x.cuerpo);
        const qr = r.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado');
        if (actual.acciones.has('qr')) {
          if (qr) actual.monto = Number(qr['monto']);
          else actual.duras.push('salió el QR sin reportar `qr_enviado`');
        }
        if (aliasAbierto !== undefined && actual.mensajes.some((x) => x.includes(ALIAS))) { actual.acciones.add('alias'); actual.monto = aliasAbierto; }
      } catch (e) { actual.errores.push((e as Error).message); }
      // El aviso que acompaña a un cobro o a un pase es parte de esa acción; solo un aviso sin ninguna de las dos es una acción aparte.
      const pase = actual.acciones.has('pase_recepcion');
      if (actual.avisos.length > 0 && !pase && !actual.acciones.has('qr') && !actual.acciones.has('alias')) actual.acciones.add('aviso');
      actual.paseSinAviso = pase && actual.avisos.length === 0 && !huboAviso;
      huboAviso ||= actual.avisos.length > 0;
      if (actual.acciones.size === 0 && actual.mensajes.length > 0) actual.acciones.add('respuesta');
      return actual;
    },
  };
}
