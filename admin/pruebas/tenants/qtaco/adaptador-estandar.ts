/**
 * ADAPTADOR de Q'Taco para el estándar del asistente de venta (`core/ux/estandar-venta.ts`, interfaz `Adaptador`). Módulo de datos de prueba: NO es una suite.
 * Corre los dos JSON de PRODUCCIÓN (`venta-minima.qtaco.json` y `venta-minima.qtaco-3727.json`) con el n8n de mentira, como `venta-minima-flujo.test.ts`, pero sin importar de ahí (importar un test lo ejecutaría).
 *
 * Diferencia de fondo con Bermejo y Walisuma: Q'Taco NO tiene un nodo «Conversar con el modelo» de texto libre. Su modelo (`Extraer`) solo devuelve datos
 * (líneas de pedido, entrega); todo lo que el cliente lee lo arma el código. Por eso `op.texto` (lo que «diría el modelo») no tiene por dónde entrar y se ignora:
 * el flujo no puede negar el catálogo ni escribir viñetas por su cuenta. Lo que se mide es lo que el CÓDIGO responde a cada frase.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Flujo, J } from '../../lib/flujo';
import { crearMundo, type Doble, type LlamadaDoble, type Mundo, type ResultadoTurno } from '../../lib/n8n-de-mentira';
import { doblesDelGuardado } from '../../lib/doble-guardado';
import { crearSesion } from '../../lib/venta-minima-sesion';
import type { Adaptador, ProductoVigente } from '../../core/ux/estandar-venta';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RUTA = (a: string): string => join(AQUI, '../../../../Flujos/clientes/venta-minima', a);
export const QTACO = JSON.parse(readFileSync(RUTA('venta-minima.qtaco.json'), 'utf8')) as Flujo;
export const QTACO_3727 = JSON.parse(readFileSync(RUTA('venta-minima.qtaco-3727.json'), 'utf8')) as Flujo;

const AHORA = Date.UTC(2026, 9, 5, 14); // lunes 05/10/2026, 10:00 en La Paz
// Teléfonos sintéticos, armados en ejecución (nunca una secuencia de 10 o más dígitos escrita en el archivo).
const tel = (fin: string): string => '591' + '0000' + fin;
const PHONE_ID = '1' + '0'.repeat(12) + '42';
const CLIENTE = tel('0011');
const REC = tel('0031');
const AV1 = tel('0021');
const AV2 = tel('0022');
const QR_URL = 'https://qr.ejemplo.invalid/qtaco.png';
const HORARIO_TODOS = 'lun=08:00-23:00,mar=08:00-23:00,mie=08:00-23:00,jue=08:00-23:00,vie=08:00-23:00,sab=08:00-23:00,dom=08:00-23:00';

const item = (id: string, nombre: string, precio: number, area: string, extra: J = {}): J => ({ id, nombre, precio, area, descripcion: `desc ${nombre}`, activo: true, ...extra });
/** La carta de prueba de Q'Taco (la misma de `venta-minima-flujo.test.ts`, sin alcohol ni postres que la barrera excluye). */
export const CATALOGO: J[] = [
  item('promo', 'Promo Dúo', 69, 'Promociones'),
  item('nachos', 'Nachos Supremos', 58, 'Entradas'),
  item('queso', 'Queso Fundido', 75, 'Entradas'),
  item('birria3', 'Tacos de Birria (orden de 3)', 55, 'Birria'),
  item('birria1', 'Taco de Birria (unidad)', 21, 'Birria'),
  item('suiza', 'Enchiladas Suizas', 55, 'Platos fuertes'),
  item('horchata', 'Horchata', 20, 'Bebidas'),
  item('gaseosas', 'Gaseosas', 16, 'Bebidas'),
];

const panel = (enlace: string | undefined, qr: boolean): J => ({
  tenantId: 'qtaco', estadoComercio: 'activo',
  datosDelNegocio: { nombreNegocio: "Q'Taco", direccion: 'Calle Ejemplo 123' },
  operacion: { horarioAtencion: 'todos los días de 8 a 23', moneda: 'BOB', numeroRecepcion: REC, prefijosPermitidos: ['591'] },
  voz: { nombreAsistente: 'Taqui', nivelEmojis: 'pocos' },
  venta: { aceptaDelivery: true, aceptaRetiroEnLocal: true },
  catalogo: CATALOGO, campanas: [], atencion: { estado: 'normal' },
  cobroReal: { nombreCuenta: 'Q TACO SRL', banco: 'Banco Ejemplo' },
  cobro: qr ? { activo: true, qr: { url: QR_URL }, pendiente: true, monto: 450, pedido: 'P1' } : { activo: true, qr: { url: QR_URL } },
  ...(enlace ? { catalogoWeb: { activo: true, enlace } } : {}),
});

const resp = (json: J): J => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] });
const aceptado = (nodo: string, n: number): J => ({ messaging_product: 'whatsapp', messages: [{ id: `wamid.${nodo.replace(/\W+/g, '')}${n}` }] });
let contador = 0;
const entrega = (from: string, mensaje: J): J => ({
  headers: { 'x-aab1-signature': 'v1=abc', 'x-aab1-timestamp': '1', 'x-aab1-delivery-id': `entrega-q${++contador}`, 'x-aab1-attempt': '1' },
  body: { field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: tel('0001'), phone_number_id: PHONE_ID },
    contacts: [{ profile: { name: 'Carlos Pérez' }, wa_id: from }],
    messages: [{ from, id: `wamid.ENTQ${contador}`, timestamp: '1', ...mensaje }],
  } },
});
const mTexto = (cuerpo: string): J => ({ type: 'text', text: { body: cuerpo } });
const mLista = (id: string, titulo: string): J => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title: titulo, description: '' } } });

/** La pieza que `abrir({ conPedido: true })` deja en el pedido: una línea de la carta de prueba. */
const PIEZA = CATALOGO.find((c) => c['id'] === 'nachos')!;
const extraccion = (lineas: J[]): J => ({ lineas, entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false });

function crear(flujo: Flujo, enlace: string | undefined, qr: boolean): { mundo: Mundo; extraccion: { actual: J | null } } {
  const sesion = crearSesion({ pid: PHONE_ID, ahora: () => AHORA });
  const ext = { actual: null as J | null };
  const envio = (nombre: string): Doble => (ll: LlamadaDoble) => aceptado(nombre, ll.n);
  const dobles: Record<string, Doble> = {
    ...doblesDelGuardado().dobles,
    ...sesion.dobles,
    'Verificar firma con el receptor': (ll) => ({ valido: true, deliveryId: ll.cuerpo?.['deliveryId'] }),
    'Traer configuración': () => ({ statusCode: 200, body: panel(enlace, qr) }),
    'Reportar mensaje (entrante)': () => ({ ok: true }),
    'Reportar mensaje (saliente)': () => ({ ok: true }),
    'Registrar cierre': () => ({ ok: true }),
    'Clasificar imagen': () => ({ error: { message: 'sin saldo' } }),
    'Cotejar en el servidor': () => ({ statusCode: 200, body: { resultado: 'cuadra', diferencias: [], cierreId: 'venta_prueba' } }),
    Extraer: () => (ext.actual ? resp(ext.actual) : { error: { message: 'sin extracción declarada' } }),
    'Enviar a WhatsApp': envio('Enviar a WhatsApp'),
    'Enviar respaldo': envio('Enviar respaldo'),
    'Enviar aviso': envio('Enviar aviso'),
    'Aviso de respaldo': envio('Aviso de respaldo'),
  };
  const mundo = crearMundo({
    flujo, dobles, alResponder: sesion.alResponder, ahoraMs: AHORA,
    configBase: { phoneNumberIdEsperado: PHONE_ID, destinatariosAviso: `completo:${AV1},cocina:${AV2}`, respaldoNumeroRecepcion: REC, horario: HORARIO_TODOS, plantillasPedidoLineas: '', franjasSoloDelivery: '' },
  });
  return { mundo, extraccion: ext };
}

const hablar = (m: Mundo, msg: J): ResultadoTurno => m.turno(entrega(CLIENTE, msg), { tolerarFallo: true });

/** El adaptador de un flujo de la familia «venta mínima» (hoy solo Q'Taco; el de Demo B es el de Auxiliar 1, rama ux/adaptador-demo-b). */
export const adaptadorDe = (flujo: Flujo): Adaptador => ({
  abrir: (op) => {
    const { mundo, extraccion: ext } = crear(flujo, op.enlace, op.qrEnCurso === true);
    // `op.texto` no tiene dónde entrar: Q'Taco no tiene un modelo de texto libre (ver el encabezado).
    if (op.conPedido) {
      ext.actual = extraccion([{ producto: String(PIEZA['nombre']), cantidad: 1, forma: '', detalle: '' }]);
      hablar(mundo, mTexto(`quiero ${String(PIEZA['nombre']).toLowerCase()}`));
    }
    return { decir: (msg) => hablar(mundo, msg) };
  },
  mTexto,
  mLista,
  catalogoVigente: (): ProductoVigente[] => CATALOGO
    .filter((c) => c['activo'] === true && typeof c['precio'] === 'number')
    .map((c) => ({ nombre: String(c['nombre']), precio: c['precio'] as number, categoria: String(c['area']).split('·')[0]!.trim() })),
  piezaEnPedido: () => String(PIEZA['nombre']),
  categoriaPropia: { frase: '¿qué bebidas tienen?', categoria: 'Bebidas' },
});
export const adaptadorQtaco: Adaptador = adaptadorDe(QTACO);
export const adaptadorQtaco3727: Adaptador = adaptadorDe(QTACO_3727);
