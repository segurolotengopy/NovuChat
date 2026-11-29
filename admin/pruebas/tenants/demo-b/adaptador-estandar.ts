/**
 * ADAPTADOR del Demo B para el estándar del asistente de venta (`core/ux/estandar-venta.ts`, interfaz `Adaptador`). Módulo de datos de prueba: NO es una suite.
 * Corre el JSON de PRODUCCIÓN ARMADO (`Flujos/clientes/demo-b/demo-b-venta-cobro.json`) con el n8n de mentira (`lib/n8n-de-mentira`): la red (consola, Meta, Gemini,
 * ráfaga, enlace del catálogo) son dobles; los nodos Code, IF y Set son los reales del JSON versionado.
 *
 * Diferencia con Bermejo, Walisuma y Q'Taco: el Demo B es un flujo con AGENTE (`AI Agent NovuChat`, no `Conversar con el modelo`). El modelo simulado devuelve el texto
 * crudo que escribiría el agente (con sus marcas `[ENVIAR_CATALOGO]`, `[TRANSFERIR]`…, que el código del flujo convierte en botón, enlace o aviso). Lo que el cliente
 * recibe se toma de los nodos de envío del propio flujo (`Responder al cliente`, `Responder con botón`, `Enviar QR de cobro`).
 *
 * Nota sobre el «pedido en curso»: en el Demo B el pedido vive en la memoria del agente (`Memoria por teléfono`), no en código ni en el panel; el doble del agente no
 * tiene memoria, así que `conPedido` solo hace que el primer turno sea «quiero una billetera» y que el modelo conteste «Con gusto, lo anoto.». No hay estado de pedido
 * que el flujo conserve por código. El QR en curso sí es estado del panel (`cobro.pendiente`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Flujo, J } from '../../lib/flujo';
import { crearMundo, type Doble, type LlamadaDoble, type Mundo, type ResultadoTurno } from '../../lib/n8n-de-mentira';
import { doblesDelGuardado } from '../../lib/doble-guardado';
import type { Adaptador, ProductoVigente } from '../../core/ux/estandar-venta';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const DEMO_B = JSON.parse(readFileSync(join(AQUI, '../../../../Flujos/clientes/demo-b/demo-b-venta-cobro.json'), 'utf8')) as Flujo;

const AHORA = Date.UTC(2026, 10, 25, 15, 0, 0); // miércoles 25/11/2026, 11:00 en La Paz
const PID = '1000042';
const CLIENTE = '591011';
const DUENO = '591099';
const QR_URL = 'https://qr.ejemplo.invalid/demo-b.png';

/**
 * El catálogo de PRUEBA del adaptador (no es el real del Demo B). Lleva dos piezas con los nombres que `estandar-venta.ts` espera en el punto 2.2 y en
 * `conPedido` («Bufanda de vicuña», «Billetera de cuero», categoría «Accesorios»), más una categoría distinta para el punto 3.2.
 */
export const CATALOGO: J[] = [
  { id: 'bufanda-vicuna', nombre: 'Bufanda de vicuña', descripcion: 'Punto diagonal, 100 % vicuña.', area: 'Accesorios · Bufandas y chales', precio: 7795, moneda: 'BOB', activo: true },
  { id: 'billetera-cuero', nombre: 'Billetera de cuero', descripcion: 'Cuero curtido, tres compartimentos.', area: 'Accesorios · Billeteras', precio: 450, moneda: 'BOB', activo: true },
  { id: 'llavero-llama', nombre: 'Llavero de llama', descripcion: 'Hilo de alpaca.', area: 'Hogar y oficina · Llaveros', precio: 35.5, moneda: 'BOB', activo: true },
];
const PIEZA_EN_PEDIDO = { id: 'billetera-cuero', cantidad: 1 };

const panel = (qrEnCurso: boolean): J => ({
  statusCode: 200,
  body: {
    tenantId: 'demo-b', estadoComercio: 'activo', phoneNumberId: PID,
    operacion: { moneda: 'BOB', horarioAtencion: 'lunes a sábado' }, datosDelNegocio: { nombreNegocio: 'Tienda de prueba' },
    catalogo: CATALOGO.map((c) => ({ ...c })),
    funcionarios: [], voz: {}, atencion: { estado: 'normal', respuestasEnVentana: 3 },
    cobroReal: { nombreCuenta: 'Cuenta del comercio', banco: 'Banco', qr: { url: QR_URL } },
    cobro: qrEnCurso ? { activo: true, qr: { url: QR_URL }, pendiente: true, monto: 450, pedido: 'D1', regla: 2 } : { activo: true, qr: { url: QR_URL }, pendiente: false },
  },
});

let seq = 0;
const valor = (msg: J): J => ({
  messaging_product: 'whatsapp', metadata: { display_phone_number: '591001', phone_number_id: PID },
  contacts: [{ profile: { name: 'Ana Pérez' }, wa_id: CLIENTE }],
  messages: [{ from: CLIENTE, id: `wamid.DB${++seq}`, timestamp: '1', ...msg }],
});
const mTexto = (cuerpo: string): J => ({ type: 'text', text: { body: cuerpo } });
const mLista = (id: string, titulo: string): J => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title: titulo, description: '' } } });

type DiceModelo = string | ((n: number) => string);

function crear(enlace: string | undefined, dice: DiceModelo, qrEnCurso: boolean): Mundo {
  let llamadasAlAgente = 0;
  const aceptado = (nombre: string, n: number): J => ({ messages: [{ id: `wamid.${nombre.replace(/\W+/g, '')}${n}` }] });
  const dobles: Record<string, Doble> = {
    ...doblesDelGuardado().dobles,
    'Traer configuración': () => panel(qrEnCurso),
    'Reportar mensaje (entrante)': () => ({ ok: true }),
    'Reportar mensaje (saliente)': () => ({ ok: true }),
    'Indicador de escritura': () => ({ ok: true }),
    'Consultar ráfaga': () => ({ rafaga: { v: 1, fragmentos: [] } }),
    'AI Agent NovuChat': () => { const n = ++llamadasAlAgente; return { output: typeof dice === 'function' ? dice(n) : dice }; },
    // El enlace del catálogo: con enlace, 200 y la dirección; sin él, 409 «catálogo web apagado» (el flujo arma entonces su texto sin promesa).
    'Pedir enlace del catálogo': () => (enlace
      ? { statusCode: 200, body: { url: enlace, caducaEn: '2026-12-25T12:00:00.000Z', items: CATALOGO.length, catalogoGrande: false } }
      : { statusCode: 409, body: { error: 'catálogo web apagado' } }),
    // `Responder al cliente` es el nodo de WhatsApp de n8n (sin `jsonBody`): se arma el cuerpo de la Graph API con sus parámetros para que el arnés lo registre como envío.
    'Responder al cliente': (ll: LlamadaDoble) => {
      ll.cuerpo = { messaging_product: 'whatsapp', to: String(ll.parametros['recipientPhoneNumber'] ?? ''), type: 'text', text: { body: String(ll.parametros['textBody'] ?? '') } };
      return aceptado('Responder al cliente', ll.n);
    },
    'Responder con botón': (ll: LlamadaDoble) => aceptado('Responder con botón', ll.n),
    'Enviar QR de cobro': (ll: LlamadaDoble) => aceptado('Enviar QR de cobro', ll.n),
    'Reportar QR (saliente)': () => ({ ok: true }),
    'Avisar al dueño': (ll: LlamadaDoble) => aceptado('Avisar al dueño', ll.n),
    'Avisar al dueño (transferencia)': (ll: LlamadaDoble) => aceptado('Avisar al dueño (transferencia)', ll.n),
    'Registrar cierre (venta)': () => ({ ok: true }),
    'Cotejar en el servidor': () => ({ statusCode: 200, body: { resultado: 'cuadra', diferencias: [], cierreId: 'venta_prueba' } }),
  };
  return crearMundo({
    flujo: DEMO_B, dobles, ahoraMs: AHORA,
    roles: {
      ingesta: ['Reportar mensaje (entrante)', 'Reportar mensaje (saliente)'],
      mensajes: ['Responder al cliente', 'Responder con botón', 'Enviar QR de cobro'],
      avisos: ['Avisar al dueño', 'Avisar al dueño (transferencia)'],
    },
    configBase: { phoneNumberId: PID, numeroDueno: DUENO },
  });
}

const hablar = (m: Mundo, msg: J): ResultadoTurno => m.turno(valor(msg), { tolerarFallo: true });

/** Lo que el agente simulado contesta cuando la prueba no le dicta nada (el saludo): un texto neutro, sin marcas ni catálogo. */
const TEXTO_NEUTRO = 'Con gusto. ¿Qué pieza te interesa?';

export const adaptadorDemoB: Adaptador = {
  abrir: (op) => {
    const texto = op.texto ?? TEXTO_NEUTRO;
    const dice: DiceModelo = op.conPedido ? (n) => (n === 1 ? 'Con gusto, lo anoto.' : texto) : texto;
    const mundo = crear(op.enlace, dice, op.qrEnCurso === true);
    if (op.conPedido) hablar(mundo, mTexto('quiero una billetera'));
    return { decir: (msg) => hablar(mundo, msg) };
  },
  mTexto,
  mLista,
  catalogoVigente: (): ProductoVigente[] => CATALOGO
    .filter((c) => c['activo'] === true && typeof c['precio'] === 'number')
    .map((c) => ({ nombre: String(c['nombre']), precio: c['precio'] as number, categoria: String(c['area']).split('·')[0]!.trim() })),
  piezaEnPedido: () => String(CATALOGO.find((c) => c['id'] === PIEZA_EN_PEDIDO.id)?.['nombre']),
};
