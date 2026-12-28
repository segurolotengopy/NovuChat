/**
 * EL CHAT DE NOVUCHAT ANTE LAS PREGUNTAS COMUNES DE UN PROSPECTO (defecto en vivo del 21/12/2026, 20:58, flujo publicado desde 97b5cb4b).
 *
 * «Hola, tengo una clínica dental. ¿Se conecta con mi calendario?» recibía el texto de respaldo con el botón «Hablar con el equipo», aunque el modelo contestara bien. Causa: en
 * `chIntegraConAjeno` (Flujos/clientes/novuchat/src/lib/chat.js), lo que sigue a «se conecta con Google Calendar» se partía en trozos por «,» y por «que», y el «así» de «, así que tu
 * asistente…» (o el «de modo» de «, de modo que…») quedaba como un «sistema ajeno»: causa `sistema` en el intento y en el reintento, y salía el respaldo. El arreglo corta lo nombrado en un
 * conector de consecuencia y revisa la cola aparte (`CH_CONECTOR_DE_FRASE`).
 *
 * Todo corre por el flujo ARMADO (`chat-novuchat.novuchat.json`) con la batería en seco: una respuesta fija del modelo por turno, sin red. Se mide lo que el cliente recibe:
 *   1. la pregunta del calendario con tres redacciones reales del modelo sale con la respuesta del modelo, no con el respaldo;
 *   2. las tres fugas que cerró el PR #1407 siguen cayendo al respaldo (identidad falsa, una acción que no ocurrió, una promesa sin respaldo), y una marca ajena tras el conector también;
 *   3. una batería de preguntas comunes, cada una con una respuesta buena y coherente con los datos del chat: ninguna cae al respaldo por un falso positivo.
 * Cero mensajes por conversación agregados o quitados: solo cambia qué texto sale (el del modelo en vez del respaldo).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const aqui = dirname(fileURLToPath(import.meta.url));
const CARPETA = join(aqui, '../../Flujos/clientes/novuchat');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const B = (await import(/* @vite-ignore */ join(CARPETA, 'herramientas/bateria.mjs'))) as { cargarLibreria: () => J; correrCaso: Fn };
const FLUJO = JSON.parse(readFileSync(join(CARPETA, 'chat-novuchat.novuchat.json'), 'utf8')) as J;
const LIB = B.cargarLibreria();
const sinRed: J = {
  fetch: () => { throw new Error('el modo seco NO llama a la red'); },
  leerArchivo: () => { throw new Error('el modo seco NO lee archivos de entorno'); },
  gcloudToken: () => { throw new Error('el modo seco NO pide un token'); },
};
const CIERRE = '¿Te gustaría ver nuestros planes? 🤝';
const CALENDARIO = 'Hola, tengo una clínica dental. ¿Se conecta con mi calendario?';

let n = 0;
/** Un turno de texto con la respuesta fija del modelo; devuelve de dónde salió lo que recibió el cliente, las causas de rechazo y el texto enviado. */
async function turno(texto: string, mensaje: string, rubro = 'ninguno'): Promise<{ origen: string; causas: string[]; enviado: string; mensajes: number }> {
  const caso = { id: `CAL${++n}`, titulo: texto, turnos: [{ tipo: 'texto', texto, seco: { mensaje, rubro } }] };
  const r = await B.correrCaso({ caso, rep: 1, flujo: FLUJO, lib: LIB, opciones: { seco: true, n: 1 }, credencial: { clave: null, token: null }, deps: sinRed });
  const t = (r.conversacion as J[]).at(-1)!;
  return { origen: String(t['origen']), causas: (t['rechazos'] as J[]).map((x) => String(x['causa'])), enviado: (t['mensajes'] as string[]).join('\n'), mensajes: (t['mensajes'] as string[]).length };
}

describe('«¿Se conecta con mi calendario?» (defecto en vivo del 21/12/2026): la respuesta buena del modelo sale', () => {
  const VARIANTES = [
    `¡Hola! 😊 Sí, NovuChat se conecta con Google Calendar, así que tu asistente ve tus horarios libres y agenda las citas de tus pacientes por WhatsApp, sin cruces y a cualquier hora. ${CIERRE}`,
    `Sí, claro. Se conecta con tu calendario de Google, de modo que tu asistente agenda citas solo en los horarios libres y tus pacientes reciben recordatorios. ${CIERRE}`,
    `Claro. NovuChat se integra con Google Calendar, así que las citas quedan registradas en tu calendario automáticamente y tus pacientes reciben su confirmación al instante. ${CIERRE}`,
  ];
  it.each(VARIANTES)('sale la del modelo, sin rechazo: %s', async (m) => {
    const r = await turno(CALENDARIO, m, 'salud');
    expect(r.causas, r.enviado).toEqual([]);
    expect(r.origen).toBe('modelo');
    expect(r.enviado).toMatch(/Google Calendar|calendario de Google/);
    expect(r.mensajes).toBe(1);
  }, 30_000);
  it('negación: una marca ajena DESPUÉS del conector sigue cayendo como `sistema` (la cola se revisa aparte)', async () => {
    for (const m of [
      `Sí, se conecta con Google Calendar, así que también funciona con Odoo para tu facturación y tus pacientes. ${CIERRE}`,
      `Sí, se conecta con tu Google Calendar, de modo que se integra con Pipedrive y con tu agenda de pacientes. ${CIERRE}`,
      `Sí, se conecta con Google Calendar, así como con Odoo, para que tu clínica dental tenga todo en un solo lugar. ${CIERRE}`,
    ]) {
      const r = await turno(CALENDARIO, m, 'salud');
      expect(r.origen, m).toBe('respaldo');
      expect(r.causas, m).toContain('sistema');
    }
  }, 30_000);
});

describe('las tres fugas que cerró el PR #1407 siguen cerradas (por el flujo armado)', () => {
  const MARCO = (x: string): string => `NovuChat atiende el WhatsApp de tu clínica dental a cualquier hora y agenda a tus pacientes con Google Calendar. ${x} ${CIERRE}`;
  it('identidad falsa: «Somos NovuChat, un equipo de personas» → `persona`', async () => {
    const r = await turno(CALENDARIO, MARCO('Somos NovuChat, un equipo de personas que te atiende.'), 'salud');
    expect(r.origen).toBe('respaldo');
    expect(r.causas).toContain('persona');
  }, 30_000);
  it('una acción que no ocurrió: «Tus citas quedaron agendadas» → `afirma`', async () => {
    const r = await turno(CALENDARIO, MARCO('Tus citas quedaron agendadas.'), 'salud');
    expect(r.origen).toBe('respaldo');
    expect(r.causas).toContain('afirma');
  }, 30_000);
  it('una promesa sin respaldo: «El especialista llamará esta tarde» → `promesa`', async () => {
    const r = await turno(CALENDARIO, MARCO('El especialista llamará esta tarde para explicarte todo.'), 'salud');
    expect(r.origen).toBe('respaldo');
    expect(r.causas).toContain('promesa');
  }, 30_000);
});

describe('batería de preguntas comunes de un prospecto: una respuesta buena nunca cae al respaldo', () => {
  // Respuestas coherentes con los datos del chat (admin/scripts/datos/chat-novuchat/novuchat.json): sin cifras, sin sistemas fuera de WhatsApp, Meta, Google Calendar, Google Sheets y el QR,
  // sin validar pagos con el banco, sin promesas de contacto y sin negar ser una IA. `origen` es «modelo» o «codigo» (lo contesta el código con su texto fijo), nunca «respaldo».
  const BATERIA: [string, string, string, string][] = [
    ['calendario', CALENDARIO, `¡Hola! 😊 Sí, NovuChat se conecta con Google Calendar, así que tu asistente ve tus horarios libres y agenda las citas de tus pacientes por WhatsApp, sin cruces y a cualquier hora. ${CIERRE}`, 'salud'],
    ['calendario de Google', '¿Se puede conectar con mi Google Calendar?', `Sí, se conecta con tu calendario de Google, de modo que tu asistente agenda citas solo en los horarios libres y tus clientes reciben su confirmación por WhatsApp al momento. ${CIERRE}`, 'ninguno'],
    ['precio', '¿Cuánto cuesta?', `Tenemos un pago único de instalación y una mensualidad según el tamaño de tu negocio; todos los planes incluyen agendamiento inteligente, catálogo y pagos por QR. ${CIERRE}`, 'ninguno'],
    ['instalación', '¿Cómo se instala? ¿Es difícil?', 'No es difícil: la instalación la hace nuestro equipo, conectamos tu número a WhatsApp y cargamos la información de tu negocio. Tú lo controlas después desde tu celular con la consola. ¿Qué tipo de negocio tienes?', 'ninguno'],
    ['audios', '¿Responde audios?', 'Buena pregunta 🤔. Ese dato no lo tengo a la mano para darte una respuesta exacta. Lo que sí hace tu asistente es responder al instante los mensajes de tus clientes por WhatsApp, las 24 horas. ¿Qué tipo de negocio tienes?', 'ninguno'],
    ['QR', '¿Puede cobrar por QR?', 'Sí: tu asistente envía el QR de tu negocio para que tus clientes paguen, y revisa visualmente el comprobante que te mandan. ¿Qué vendes en tu negocio?', 'ninguno'],
    ['horario', '¿Atiende de noche o solo en horario de oficina?', 'Tu asistente atiende las 24 horas, todos los días, incluso de noche y en feriados, así no pierdes clientes fuera de tu horario. ¿En qué horario te escriben más tus clientes?', 'ninguno'],
    ['IA', '¿Eres una persona o un robot?', 'Soy Kenji, el asistente virtual con inteligencia artificial de NovuChat. Estoy aquí para contarte cómo un asistente así puede atender el WhatsApp de tu negocio. ¿Qué tipo de negocio tienes?', 'ninguno'],
    ['pedidos', 'Tengo una pizzería, ¿puede tomar pedidos?', `¡Claro! 🍕 Tu asistente muestra tu menú, toma los pedidos por WhatsApp con sus notas y envía tu QR para que tus clientes paguen, todo a cualquier hora. ${CIERRE}`, 'gastronomia'],
    ['varios doctores', '¿Sirve si tengo varios doctores en la clínica?', `Sí: tu asistente agenda con cada doctor en su propio calendario de Google, así no se cruzan los horarios y tus pacientes eligen con quién atenderse por WhatsApp. ${CIERRE}`, 'salud'],
    ['mismo número', '¿Puedo usar mi mismo número?', 'Al conectar tu número con el asistente, ese número pasa al canal oficial de WhatsApp Business y deja de funcionar en la aplicación del celular; por eso recomendamos un número nuevo y dedicado. ¿Tienes un número que puedas usar para tu negocio?', 'ninguno'],
  ];
  it.each(BATERIA)('%s: no cae al respaldo y sale un solo mensaje', async (_id, texto, mensaje, rubro) => {
    const r = await turno(texto, mensaje, rubro);
    expect(r.origen, `${r.causas.join(',')} | ${r.enviado}`).not.toBe('respaldo');
    expect(r.causas).toEqual([]);
    expect(r.mensajes).toBe(1);
  }, 30_000);
});
