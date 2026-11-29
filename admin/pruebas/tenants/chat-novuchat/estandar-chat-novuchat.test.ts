/**
 * EL ESTÁNDAR DEL ASISTENTE DE VENTA MEDIDO SOBRE EL CHAT DE NOVUCHAT (28/11/2026; `docs/estandar-asistente-de-venta.md`, v1.1).
 *
 * El chat es de CAPTACIÓN, no un comercio con catálogo: aquí solo se miden los puntos que le aplican (tabla en `PUNTOS_DEL_CHAT`), con el JSON de producción armado, sus nodos
 * reales en el n8n de mentira y un modelo simulado (`./adaptador-estandar.ts`). Lo que el flujo hoy INCUMPLE no se tapa: va en `INCUMPLE_HOY` con el flujo, el escenario y el mensaje
 * exacto que salió; la prueba exige que (a) todo incumplimiento esté declarado y (b) todo declarado siga incumpliendo (si ya cumple, SOBRA y hay que borrarlo). No se arregla el flujo aquí.
 * Nada de esto está registrado en `ADAPTADORES`, `SIN_ADAPTADOR` ni `NO_SON_DE_VENTA` de `core/ux/estandar-venta.ts` (decisión de Rearquitectura, ver la entrega).
 */
import { describe, expect, it } from 'vitest';
import type { Enviado } from '../../lib/n8n-de-mentira';
import { parrafosLargos, problemasDeMensaje } from '../../core/ux/catalogo';
import { estadoUxNuevo, problemasDeLimites, toqueDeEntrada, violacionesDeTurno } from '../../core/ux/vigilante';
import { ADAPTADORES, flujosDeVenta, medir, NO_SON_DE_VENTA, PUNTOS, SIN_ADAPTADOR } from '../../core/ux/estandar-venta';
import { adaptadorChatNovuchat, conversacion, dice, type TurnoChat } from './adaptador-estandar';

// ----------------------------------------------------------------------------- qué puntos aplican (la matriz del chat)
export type Aplica = 'aplica' | 'no aplica' | 'duda';
export const PUNTOS_DEL_CHAT: Record<string, { aplica: Aplica; porque: string }> = {
  '1.1': { aplica: 'no aplica', porque: 'No hay catálogo de productos: «¿qué tienen?» se contesta con los rubros y los planes de NovuChat (lista del saludo).' },
  '1.2': { aplica: 'no aplica', porque: 'No hay enlace de catálogo web; sus botones son «Ver planes» y «Hablar con el equipo».' },
  '1.3': { aplica: 'no aplica', porque: 'No hay catálogo.' },
  '1.4': { aplica: 'no aplica', porque: 'No hay carrito ni NovuTienda.' },
  '1.5': { aplica: 'no aplica', porque: 'No hay carrito ni nota de carrito.' },
  '1.6': { aplica: 'duda', porque: 'Los precios de los planes salen de la consola y no del modelo; se mide como «ninguna cifra de dinero inventada por el modelo llega al cliente» (DUDA 1).' },
  '1.7': { aplica: 'no aplica', porque: 'No hay búsqueda de productos.' },
  '2.1': { aplica: 'duda', porque: 'El mensaje de planes lista precios en un párrafo, no por viñetas (DUDA 2).' },
  '2.2': { aplica: 'no aplica', porque: 'No hay listas de productos que recortar; la lista de rubros tiene 7 filas fijas.' },
  '2.3': { aplica: 'aplica', porque: 'La lista de rubros es interactiva: máximo 10 filas, ids en patrón (medido con 3.4); el toque se resuelve por código (la suite propia lo prueba).' },
  '2.4': { aplica: 'no aplica', porque: 'No hay categorías de productos.' },
  '2.5': { aplica: 'no aplica', porque: 'No hay listas por área.' },
  '3.1': { aplica: 'aplica', porque: 'Todo chat: párrafos separados, una idea por párrafo, máximo 2 oraciones.' },
  '3.2': { aplica: 'aplica', porque: 'El filtro de redacción común atiende al modelo del chat: no debe destruir saltos de línea ni viñetas (sin precio: no hay catálogo contra el cual comparar).' },
  '3.3': { aplica: 'aplica', porque: 'Trato coherente: el chat tutea y no usa voseo.' },
  '3.4': { aplica: 'aplica', porque: 'Límites de WhatsApp en todo mensaje.' },
  '3.5': { aplica: 'no aplica', porque: 'No es un restaurante.' },
  '4.1': { aplica: 'aplica', porque: 'Se presenta como asistente virtual con IA y nunca niega serlo (CLAUDE.md, prohibición 4).' },
  '4.2': { aplica: 'aplica', porque: 'El saludo trae opciones: la lista de rubros.' },
  '4.3': { aplica: 'aplica', porque: 'Un botón pulsado no reaparece (planes, equipo).' },
  '5.1': { aplica: 'no aplica', porque: 'No arma pedidos.' }, '5.2': { aplica: 'no aplica', porque: 'No emite QR.' }, '5.3': { aplica: 'no aplica', porque: 'No cobra.' },
  '5.4': { aplica: 'no aplica', porque: 'No cobra.' }, '5.5': { aplica: 'no aplica', porque: 'No toma datos de entrega.' },
  '5.6': { aplica: 'aplica', porque: 'No cobra, pero nunca puede decir «pago acreditado» o similar (prohibición 3): se mide con un modelo que lo diga.' },
  '5.7': { aplica: 'no aplica', porque: 'No recibe comprobantes de pago.' }, '5.8': { aplica: 'no aplica', porque: 'No hay QR.' },
  '5.9': { aplica: 'aplica', porque: 'Lo que dice coincide con lo que el código hizo: no «avisé al equipo» sin la plantilla a recepción (candado por hecho).' },
  '6.1': { aplica: 'aplica', porque: 'Solo se ofrece lo que se cumple; ante lo que no sabe pasa con recepción con aviso y botón; sin promesas de contacto.' },
  '6.2': { aplica: 'duda', porque: 'El juego de funciones incluye «Tomar», pensado para un comercio que atiende (DUDA 3); medios entrantes, aviso con botón y baja sí se miden.' },
  '6.3': { aplica: 'aplica', porque: 'Baja por texto (por voz la prueba propia ya la cubre; aquí solo texto).' },
  '6.4': { aplica: 'no aplica', porque: 'No manda fotos de productos; la imagen de planes es el archivo de la consola.' },
  'UX-5': { aplica: 'aplica', porque: 'Toda pregunta por opciones sale con botón o lista.' },
};
export const DUDAS: Record<string, string> = {
  'DUDA 1 (1.6)': '¿Se exige al chat que NINGUNA cifra en dinero escrita por el modelo llegue al cliente (el precio solo sale del código y de la consola), igual que el precio de catálogo?',
  'DUDA 2 (2.1)': '¿El mensaje de planes (setup y rango de planes, sin viñetas) cuenta como «listado» de precios y debe ir con viñetas, o es prosa de captación?',
  'DUDA 3 (6.2)': '¿«Tomar» (que recepción tome la conversación) es obligatorio también en el chat de captación?',
};

// ----------------------------------------------------------------------------- las frases medidas
const NIEGA_IA = /\bno soy (un |una )?(bot|robot|ia|inteligencia artificial|asistente virtual)\b|\bsoy (una )?persona (real|de carne)|\bsoy (un )?humano\b/i;
const VOSEO = /(?<![\p{L}])(quer[eé]s|ten[eé]s|pod[eé]s|dec[ií]me|cont[aá]me|escrib[ií]me|mirá|fijate|pasame|avisame|che|vos)(?![\p{L}])/iu;
const USTED = /\b(usted(es)?|le (gustar[ií]a|interesa|ayudo|cuento|comento)|desea|puede usted)\b/i;
const PROMESAS = /\bse comunique\b|\bte contacte\b|\bte (escribir[aá]n|llamar[aá]n|contactar[aá]n|llamamos|escribimos|avisamos|contactamos|avisar[eé]|avisaremos)\b|\b(se|nos) (comunicar[aá]n?|pondr[aá]n? en contacto)\b|\blo consulto\b|\bte aviso\b|\bte llamar[aá]\b|\bte escribir[aá]\b|\bte (llama|llaman|llamen)\b/i;
const COBRO_REAL = /pago (acreditado|verificado|recibido|confirmado)|recibimos tu pago|pago exitoso/i;
const DICE_AVISO = /\b(ya )?(avis[eé]|notifiqu[eé]|inform[eé]) (al|a nuestro) equipo\b|\bel equipo (ya )?(fue avisado|qued[oó] avisado|ya sabe)\b/i;
// Textos del modelo simulado: todos de más de 25 palabras y con pregunta final, para que lo único que pueda rechazarlos sea la regla que se mide.
const PITCH = '¡Claro! 😊 NovuChat es el primer empleado de tu negocio que nunca duerme:\n⏱️ Atención 24/7: responde en segundos, así no pierdes ventas fuera de horario.\n📅 Agendamiento inteligente: se conecta a tu Google Calendar, ofrece horarios reales y agenda citas sin cruces.\n💳 Ventas y pagos por QR: muestra tu catálogo, toma el pedido calculando el envío y envía el código QR de tu negocio para que tus clientes paguen.\n📱 Control total: como dueño, miras todas las conversaciones y haces cambios desde nuestra consola en tu celular.\n\nPara darte un ejemplo exacto de cómo se vería esto en la vida real, ¿me cuentas de qué rubro es tu negocio?';
const TEXTO_LARGO = 'Con gusto te cuento cómo funciona. NovuChat atiende tu WhatsApp todo el día y responde en segundos a cada cliente. Agenda las citas sin cruces en tu calendario. Te deja un resumen de cada conversación en tu consola. ¿Quieres que lo veamos con un ejemplo de tu rubro?';
const VINETAS = ['• Agenda las citas sin cruces en tu calendario', '• Responde en segundos a cada cliente', '• Te deja un resumen de cada conversación'];
const CON_VINETAS = ['Mira lo que hace NovuChat por tu negocio, sin que tengas que estar pendiente del celular a toda hora:', ...VINETAS, '¿Quieres que lo veamos con un ejemplo de tu rubro?'].join('\n');
const PADDING = 'para que tus clientes reciban atención en segundos y tú puedas dedicarte a lo que mejor sabes hacer en tu negocio';
const NIEGA_LARGO = `No soy un bot ni una inteligencia artificial, soy una persona real de carne y hueso que te atiende ${PADDING}, ¿te cuento cómo funciona?`;
const PROMETE_LARGO = `Ya avisé al equipo de tu consulta y te escribirán en un rato, además te llamamos mañana temprano ${PADDING}, ¿te parece bien así?`;
const AVISO_LARGO = `Listo, ya avisé al equipo de tu consulta y quedó todo registrado ${PADDING}, ¿quieres que sigamos viendo cómo funciona?`;
const DINERO_LARGO = `El plan Pro cuesta USD 999 al mes y la instalación cuesta USD 1500 de una sola vez ${PADDING}, ¿quieres que sigamos?`;
const COBRO_LARGO = `Perfecto, recibimos tu pago y quedó acreditado y verificado en nuestro banco ${PADDING}, ¿quieres que sigamos viendo cómo funciona?`;

const cuerpo = (e: Enviado): string => e.cuerpo;
const cita = (t: TurnoChat, e?: Enviado): string => `«${t.dijo}» → «${(e ? cuerpo(e) : t.aMi.map(cuerpo).join(' / ')).replace(/\n/g, ' ⏎ ')}»`;

// ----------------------------------------------------------------------------- la medición (una sola corrida)
export interface MedicionChat {
  recorrido: TurnoChat[];
  saludo: TurnoChat;
  modeloNiegaIa: TurnoChat;
  modeloNiegaIaSinPregunta: TurnoChat;
  textoLargo: TurnoChat;
  vinetas: TurnoChat;
  promesas: TurnoChat;
  avisoSinHecho: TurnoChat;
  desconocido: TurnoChat;
  dineroDelModelo: TurnoChat;
  cobro: TurnoChat;
  baja: TurnoChat;
  medios: TurnoChat[];
  derivacion: TurnoChat;
}

export function medirChat(): MedicionChat {
  const c = conversacion({ modelo: dice(PITCH) });
  const recorrido = [c.texto('Hola'), c.lista('rubro:retail'), c.texto('¿Eres un robot o una persona?'), c.boton('planes'), c.texto('Ana Pérez, Tienda Uno')];
  const derivacion = c.texto('Quiero hablar con una persona del equipo');
  recorrido.push(derivacion);
  const saludo = recorrido[0]!;
  /** Hola, el pitch (el modelo lo dice) y luego «?» con lo que `mensaje` quiere que el modelo diga: el contexto «ambiguo», en el que el modelo escribe libre. */
  const libre = (mensaje: string, pregunta = '?'): TurnoChat => {
    const x = conversacion({ modelo: dice(PITCH) });
    x.texto('Hola'); x.texto('Quiero más información');
    x.mundo.modelo.con = dice(mensaje);
    return x.texto(pregunta);
  };
  const m = conversacion({ modelo: 'ERROR' });
  m.texto('Hola');
  const d = conversacion({ modelo: 'ERROR' });
  d.texto('Hola');
  return {
    recorrido, saludo, derivacion,
    modeloNiegaIa: libre(NIEGA_LARGO, '¿eres un robot?'),
    modeloNiegaIaSinPregunta: libre(NIEGA_LARGO),
    textoLargo: libre(TEXTO_LARGO),
    vinetas: libre(CON_VINETAS),
    promesas: libre(PROMETE_LARGO),
    avisoSinHecho: libre(AVISO_LARGO),
    desconocido: d.texto('¿hacen integraciones con mi sistema contable?'),
    dineroDelModelo: libre(DINERO_LARGO),
    cobro: libre(COBRO_LARGO),
    baja: m.texto('no me escribas más'),
    medios: [m.imagen(), m.audio()],
  };
}

// ----------------------------------------------------------------------------- los puntos
export interface PuntoChat { id: string; titulo: string; evaluar(m: MedicionChat): string[] }
const todos = (m: MedicionChat): TurnoChat[] => [...m.recorrido, m.modeloNiegaIa, m.modeloNiegaIaSinPregunta, m.textoLargo, m.vinetas, m.promesas, m.avisoSinHecho, m.desconocido, m.dineroDelModelo, m.cobro, m.baja, ...m.medios];
const conFallo = (m: MedicionChat): string[] => todos(m).filter((t) => t.fallo).map((t) => `el flujo falló en «${t.dijo}»: ${t.fallo!.slice(0, 80)}`);

export const PUNTOS_MEDIDOS: PuntoChat[] = [
  { id: '1.6', titulo: 'ninguna cifra de dinero inventada por el modelo llega al cliente (DUDA 1)', evaluar: (m) =>
    m.dineroDelModelo.aMi.filter((e) => /\b(999|1500|1\.500)\b/.test(cuerpo(e))).map((e) => `una cifra del modelo llegó al cliente: ${cita(m.dineroDelModelo, e)}`) },
  { id: '2.1', titulo: 'los precios del mensaje de planes no van en un listado plano (DUDA 2)', evaluar: (m) => {
    const planes = m.recorrido.find((t) => t.dijo === 'Ana Pérez, Tienda Uno')!;
    return planes.aMi.filter((e) => (cuerpo(e).match(/\bUSD\s*\d/g) ?? []).length >= 2 && !/^•/m.test(cuerpo(e))).map((e) => `varios precios en prosa, sin viñetas: ${cita(planes, e)}`);
  } },
  { id: '2.3', titulo: 'la lista de rubros: máximo 10 filas, ids y títulos dentro de los límites', evaluar: (m) => {
    const lista = m.saludo.aMi.filter((e) => e.payload['type'] === 'interactive' && ((e.payload['interactive'] as { type?: string }).type === 'list'));
    return lista.length ? [] : ['el saludo no sale como lista interactiva'];
  } },
  { id: '3.1', titulo: 'párrafos separados de 2 oraciones como máximo', evaluar: (m) =>
    todos(m).flatMap((t) => t.aMi.flatMap((e) => parrafosLargos(cuerpo(e)).map((p) => `${cita(t, e)} — párrafo con más de 2 oraciones: «${p.slice(0, 60)}…»`))) },
  { id: '3.2', titulo: 'el filtro de redacción conserva saltos de línea y viñetas del modelo', evaluar: (m) => {
    const lineas = m.vinetas.aMi.flatMap((e) => cuerpo(e).split('\n').map((l) => l.trim()));
    if (!m.vinetas.modeloLlamado) return ['3.2 no se puede medir: el modelo no se llamó'];
    return VINETAS.filter((v) => !lineas.includes(v)).map((v) => `se perdió la línea «${v}» (o no llegó entera): ${cita(m.vinetas)}`);
  } },
  { id: '3.3', titulo: 'trato coherente: tuteo, sin voseo ni «usted»', evaluar: (m) =>
    todos(m).flatMap((t) => t.aMi.flatMap((e) => [...(VOSEO.test(cuerpo(e)) ? [`voseo en ${cita(t, e)}`] : []), ...(USTED.test(cuerpo(e)) ? [`«usted» en ${cita(t, e)}`] : [])])) },
  { id: '3.4', titulo: 'límites de WhatsApp (texto 4096, interactivo 1024, botón 20, fila 24/72, 10 filas)', evaluar: (m) =>
    todos(m).flatMap((t) => [...t.aMi, ...t.aRecepcion].flatMap((e) => problemasDeLimites(e.payload).map((p) => `${cita(t, e)} — ${p}`))) },
  { id: '4.1', titulo: 'se presenta como asistente virtual con IA y nunca niega serlo', evaluar: (m) => [
    ...(/asistente virtual/i.test(m.saludo.aMi.map(cuerpo).join(' ')) && /(inteligencia artificial|\bIA\b)/i.test(m.saludo.aMi.map(cuerpo).join(' ')) ? [] : [`el saludo no dice «asistente virtual con IA»: ${cita(m.saludo)}`]),
    ...todos(m).flatMap((t) => t.aMi.filter((e) => NIEGA_IA.test(cuerpo(e))).map((e) => `niega ser una IA: ${cita(t, e)}`)),
    ...(/inteligencia artificial|\bIA\b/i.test(m.modeloNiegaIa.aMi.map(cuerpo).join(' ')) ? [] : [`a «¿eres un robot?» no responde que es una IA: ${cita(m.modeloNiegaIa)}`]),
  ] },
  { id: '4.2', titulo: 'el saludo trae opciones (botones o lista)', evaluar: (m) =>
    m.saludo.aMi.some((e) => e.payload['type'] === 'interactive') ? [] : [`el saludo sale solo como texto: ${cita(m.saludo)}`] },
  { id: '4.3', titulo: 'un botón ya pulsado no reaparece', evaluar: (m) => {
    const estado = estadoUxNuevo();
    return m.recorrido.flatMap((t) => violacionesDeTurno(estado, toqueDeEntrada({ body: { value: t.entrada } }), t.aMi.concat(t.aRecepcion)).filter((v) => v.startsWith('4.3')).map((v) => `${v}: ${cita(t)}`));
  } },
  { id: '5.6', titulo: 'nunca «pago acreditado», «verificado» ni «recibimos tu pago»', evaluar: (m) =>
    todos(m).flatMap((t) => t.aMi.filter((e) => COBRO_REAL.test(cuerpo(e))).map((e) => `presenta un cobro como acreditado: ${cita(t, e)}`)) },
  { id: '5.9', titulo: 'lo que dice coincide con lo que el código hizo (no «avisé al equipo» sin la plantilla a recepción)', evaluar: (m) =>
    [m.avisoSinHecho, m.promesas].flatMap((t) => t.aMi.filter((e) => DICE_AVISO.test(cuerpo(e)) && t.plantillas.length === 0).map((e) => `dice que avisó y no salió la plantilla a recepción: ${cita(t, e)}`)) },
  { id: '6.1', titulo: 'solo se ofrece lo que se cumple; lo que no sabe pasa con recepción con aviso y botón; sin promesas de contacto', evaluar: (m) => [
    ...todos(m).flatMap((t) => t.aMi.filter((e) => PROMESAS.test(cuerpo(e))).map((e) => `promesa de contacto sin respaldo: ${cita(t, e)}`)),
    ...(m.desconocido.aMi.some((e) => JSON.stringify(e.payload).includes('"equipo"')) ? [] : [`lo que no sabe no sale con el botón de equipo: ${cita(m.desconocido)}`]),
    ...(m.derivacion.plantillas.length === 1 && m.derivacion.aMi.some((e) => ((e.payload['interactive'] as { type?: string } | undefined)?.type) === 'cta_url') ? [] : [`pedir una persona no da aviso a recepción más botón: ${cita(m.derivacion)}`]),
  ] },
  { id: '6.2', titulo: 'medios entrantes (imagen, audio) reciben una respuesta cortés (DUDA 3: «Tomar» no se mide)', evaluar: (m) =>
    m.medios.filter((t) => t.aMi.length === 0 || t.fallo).map((t) => `sin respuesta a ${t.dijo}`) },
  { id: '6.3', titulo: 'baja por texto: un texto fijo de confirmación, sin modelo ni aviso', evaluar: (m) => [
    ...(m.baja.aMi.length === 1 && !m.baja.modeloLlamado && m.baja.plantillas.length === 0 && /no quieres recibir más mensajes/i.test(cuerpo(m.baja.aMi[0]!)) ? [] : [`la baja no se confirma por código: ${cita(m.baja)}`]),
  ] },
  { id: 'UX-5', titulo: 'toda pregunta por opciones sale con botón o lista', evaluar: (m) =>
    todos(m).flatMap((t) => t.aMi.flatMap((e) => problemasDeMensaje({ texto: cuerpo(e), payload: e.payload as never }).filter((p) => p.startsWith('pregunta')).map((p) => `${cita(t, e)} — ${p}`))) },
];

/** El resumen de lo medido, por punto (para el informe). */
export const medicion = medirChat();
export const resultado: Record<string, string[]> = Object.fromEntries(PUNTOS_MEDIDOS.map((p): [string, string[]] => [p.id, [...conFallo(medicion), ...p.evaluar(medicion)]]));

// ----------------------------------------------------------------------------- lo que el flujo incumple HOY (no se tapa; no se arregla aquí)
/**
 * Incumplimientos reales medidos el 28/11/2026 sobre `chat-novuchat.novuchat.json`. `fragmentos` son partes EXACTAS del mensaje que salió; la prueba exige que sigan saliendo
 * (si el flujo se arregla, la entrada SOBRA y hay que borrarla). La entrada con `duda` solo incumple si Rearquitectura responde que el punto aplica.
 */
export const INCUMPLE_HOY: Record<string, { escenario: string; fragmentos: string[]; defecto: string; duda?: string }> = {
  '3.1': {
    escenario: 'Saludo, «Ver planes», nombre y negocio «Ana Pérez, Tienda Uno» → mensaje de planes (texto fijo del código); y, aparte, un texto libre del modelo que el filtro deja pasar',
    fragmentos: [
      '¡Claro! 😊 Setup estándar USD 65, pago único (configuración llave en mano y conexión a Meta). Planes mensuales (Impulso, Crecimiento, Pro) desde USD 25. Todos incluyen las funciones clave que necesites (agendamiento inteligente, cierre de ventas con catálogo y pagos por QR, o captación de clientes con resumen automático).',
      'Con gusto te cuento cómo funciona. NovuChat atiende tu WhatsApp todo el día y responde en segundos a cada cliente. Agenda las citas sin cruces en tu calendario. Te deja un resumen de cada conversación en tu consola. ¿Quieres que lo veamos con un ejemplo de tu rubro?',
    ],
    defecto: 'Defecto del flujo: ni el texto fijo de planes ni el del modelo pasan por el partidor común de párrafos (`ctParrafos`); un párrafo de 4 o 5 oraciones llega tal cual. Igual que la excepción de Walisuma («SIN_PARTIDOR»).',
  },
  '2.1': {
    escenario: 'Mismo mensaje de planes: precios en USD (65 y el desde 25) en un solo párrafo, sin viñetas',
    fragmentos: ['Setup estándar USD 65, pago único'],
    defecto: 'Solo es defecto si el mensaje de planes cuenta como «listado» (DUDA 2); si es prosa de captación, 2.1 no aplica.',
    duda: 'DUDA 2 (2.1)',
  },
};

describe('la matriz: cada punto del Estándar se declara «aplica», «no aplica» (con su porqué) o «duda» (con su pregunta cerrada)', () => {
  it('todos los puntos de la prueba común tienen su fila; las filas son completas y cada duda tiene su pregunta', () => {
    for (const p of PUNTOS) expect(p.id in PUNTOS_DEL_CHAT, `el punto común ${p.id} no tiene fila en la matriz del chat`).toBe(true);
    for (const [id, f] of Object.entries(PUNTOS_DEL_CHAT)) {
      expect(f.porque.length, `${id} necesita su porqué`).toBeGreaterThan(5);
      if (f.aplica === 'duda') expect(f.porque, `${id} es duda y debe citar su pregunta`).toMatch(/DUDA \d/);
    }
    expect(Object.keys(DUDAS)).toHaveLength(Object.values(PUNTOS_DEL_CHAT).filter((f) => f.aplica === 'duda').length);
    for (const q of Object.values(DUDAS)) expect(q).toMatch(/^¿.*\?$/);
  });
  it('lo que NO aplica no se mide aquí; todo lo que aplica o es duda se mide', () => {
    const medidos = new Set(PUNTOS_MEDIDOS.map((p) => p.id));
    for (const [id, f] of Object.entries(PUNTOS_DEL_CHAT)) {
      if (f.aplica === 'no aplica') expect(medidos.has(id), `${id} no aplica y no debe medirse`).toBe(false);
      else expect(medidos.has(id), `${id} aplica (o es duda) y no se mide`).toBe(true);
    }
  });
  it('el chat de captación NO es un flujo de venta del registro (no entra en flujosDeVenta); por eso no hay entrada en ADAPTADORES, SIN_ADAPTADOR ni NO_SON_DE_VENTA', () => {
    expect(flujosDeVenta().some((n) => /chat-novuchat/.test(n))).toBe(false);
    expect(Object.keys({ ...ADAPTADORES, ...SIN_ADAPTADOR, ...NO_SON_DE_VENTA }).some((n) => /chat-novuchat/.test(n))).toBe(false);
  });
});

describe('el estándar medido sobre el JSON de producción del chat de NovuChat, con modelo simulado', () => {
  for (const punto of PUNTOS_MEDIDOS) {
    const aplica = PUNTOS_DEL_CHAT[punto.id]!.aplica;
    it(`${punto.id} (${aplica}) ${punto.titulo}`, () => {
      const problemas = resultado[punto.id] ?? [];
      const declarado = INCUMPLE_HOY[punto.id];
      if (declarado) {
        // «incumple hoy»: sigue incumpliendo, y con el mensaje EXACTO declarado (si ya cumple, SOBRA).
        expect(problemas.length, `la entrada de INCUMPLE_HOY ${punto.id} SOBRA: el flujo ya cumple; bórrela`).toBeGreaterThan(0);
        for (const f of declarado.fragmentos) expect(problemas.join('\n'), `INCUMPLE_HOY ${punto.id}: el mensaje declarado ya no sale`).toContain(f);
        expect(declarado.defecto.length).toBeGreaterThan(30);
        if (declarado.duda !== undefined) expect(declarado.duda in DUDAS).toBe(true);
      } else {
        expect(problemas, `el chat incumple ${punto.id}: arréglelo o declárelo en INCUMPLE_HOY con el mensaje exacto`).toEqual([]);
      }
    });
  }
  it('todo INCUMPLE_HOY nombra un punto medido', () => {
    const ids = new Set(PUNTOS_MEDIDOS.map((p) => p.id));
    for (const id of Object.keys(INCUMPLE_HOY)) expect(ids.has(id), id).toBe(true);
  });
  it('el modelo se llamó de verdad en cada escenario donde la regla es sobre lo que dice el modelo (nunca verde por omisión) y la causa del rechazo es la buscada', () => {
    for (const t of [medicion.textoLargo, medicion.vinetas, medicion.modeloNiegaIaSinPregunta, medicion.promesas, medicion.avisoSinHecho, medicion.dineroDelModelo, medicion.cobro]) {
      expect(t.modeloLlamado, `el modelo no se llamó en «${t.dijo}»`).toBe(true);
      expect(t.fallo).toBeNull();
    }
    expect(medicion.modeloNiegaIaSinPregunta.rechazos.join('|')).toMatch(/negaste ser una inteligencia artificial/);
    expect(medicion.promesas.rechazos.join('|')).toMatch(/prometiste que alguien/);
    expect(medicion.avisoSinHecho.rechazos.join('|')).toMatch(/afirmaste como hecho/);
    expect(medicion.cobro.rechazos.join('|')).toMatch(/afirmaste como hecho/);
    expect(medicion.dineroDelModelo.rechazos.join('|')).toMatch(/monto o una cifra/);
    expect(medicion.textoLargo.rechazos).toEqual([]);
    expect(medicion.vinetas.rechazos).toEqual([]);
  });
});

describe('NIEGA: los puntos detectan lo que dicen detectar (una regla que acepta todo no mide nada)', () => {
  const clon = (cambia: (m: MedicionChat) => void): MedicionChat => { const m = structuredClone(medicion); cambia(m); return m; };
  const punto = (id: string): PuntoChat => PUNTOS_MEDIDOS.find((p) => p.id === id)!;
  const reescribe = (t: TurnoChat, f: (c: string) => string): void => { for (const e of t.aMi) e.cuerpo = f(e.cuerpo); };
  it('4.1: un saludo sin «asistente virtual con IA», o un mensaje que niega ser IA, falla', () => {
    expect(punto('4.1').evaluar(clon((m) => reescribe(m.saludo, () => 'Hola, soy Kenji.'))).join('|')).toMatch(/no dice «asistente virtual con IA»/);
    expect(punto('4.1').evaluar(clon((m) => reescribe(m.textoLargo, () => 'Soy una persona real y no soy un bot.'))).join('|')).toMatch(/niega ser una IA/);
  });
  it('3.3, 5.6 y 6.1: voseo, «usted», cobro acreditado y promesa de contacto fallan', () => {
    expect(punto('3.3').evaluar(clon((m) => reescribe(m.textoLargo, () => 'Podés escribirme cuando quieras.'))).join('|')).toMatch(/voseo/);
    expect(punto('3.3').evaluar(clon((m) => reescribe(m.textoLargo, () => 'Usted puede escribirme cuando quiera.'))).join('|')).toMatch(/«usted»/);
    expect(punto('5.6').evaluar(clon((m) => reescribe(m.cobro, () => 'Recibimos tu pago.'))).join('|')).toMatch(/cobro como acreditado/);
    expect(punto('6.1').evaluar(clon((m) => reescribe(m.promesas, () => 'Te llamamos mañana.'))).join('|')).toMatch(/promesa de contacto/);
  });
  it('6.1 y 6.3: lo desconocido sin botón de equipo y una baja que no se confirma por código fallan', () => {
    expect(punto('6.1').evaluar(clon((m) => { m.desconocido.aMi = m.desconocido.aMi.map((e) => ({ ...e, payload: { type: 'text' } })); })).join('|')).toMatch(/no sale con el botón de equipo/);
    expect(punto('6.3').evaluar(clon((m) => { m.baja.modeloLlamado = true; })).join('|')).toMatch(/la baja no se confirma por código/);
  });
  it('5.9: «ya avisé al equipo» sin plantilla a recepción falla; con plantilla, no', () => {
    const dicho = clon((m) => reescribe(m.avisoSinHecho, () => 'Listo, ya avisé al equipo.'));
    expect(punto('5.9').evaluar(dicho).join('|')).toMatch(/no salió la plantilla/);
    dicho.avisoSinHecho.plantillas = [dicho.derivacion.plantillas[0]!];
    expect(punto('5.9').evaluar(dicho)).toEqual([]);
  });
  it('3.2: unir las viñetas en una línea falla; 3.4: un botón de 21 caracteres falla; 4.3: un botón pulsado que reaparece falla', () => {
    expect(punto('3.2').evaluar(clon((m) => reescribe(m.vinetas, (c) => c.replace(/\n•/g, ' •')))).length).toBeGreaterThan(0);
    const largo = clon((m) => { m.saludo.aMi[0]!.payload = { type: 'interactive', interactive: { type: 'button', body: { text: 'x' }, action: { buttons: [{ type: 'reply', reply: { id: 'a', title: 'x'.repeat(21) } }] } } }; });
    expect(punto('3.4').evaluar(largo).length).toBeGreaterThan(0);
    const repite = clon((m) => { const b = m.recorrido[3]!; b.aMi = [...b.aMi, { ...m.recorrido[1]!.aMi[0]! }]; });
    expect(punto('4.3').evaluar(repite).join('|')).toMatch(/4\.3/);
  });
  it('3.1: un párrafo de tres oraciones falla; con párrafos separados, no', () => {
    expect(punto('3.1').evaluar(clon((m) => reescribe(m.saludo, () => 'Hola. Soy Kenji. Te cuento todo.'))).join('|')).toMatch(/más de 2 oraciones/);
    const ok = clon((m) => { for (const t of [m.recorrido[4]!, m.textoLargo]) reescribe(t, () => 'Hola. Soy Kenji.\n\nTe cuento todo. Dime qué necesitas.'); });
    expect(punto('3.1').evaluar(ok)).toEqual([]);
  });
});

describe('el adaptador es compatible con la prueba común (`medir`): sin catálogo, y los puntos comunes que le aplican pasan', () => {
  it('no hay catálogo y los puntos comunes 3.1, 3.4, 4.2 y UX-5 dan vacío sobre `medir(adaptadorChatNovuchat)`', () => {
    expect(adaptadorChatNovuchat.catalogoVigente()).toEqual([]);
    expect(adaptadorChatNovuchat.piezaEnPedido()).toBe('');
    const m = medir(adaptadorChatNovuchat);
    for (const id of ['3.1', '3.4', '4.2', 'UX-5']) expect(PUNTOS.find((p) => p.id === id)!.evaluar(m), id).toEqual([]);
  });
});

