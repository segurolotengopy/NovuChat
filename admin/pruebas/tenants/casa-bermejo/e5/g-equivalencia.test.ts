/**
 * E5 · G · ARMAR MENSAJES: los textos de «Armar mensajes» de Casa Bermejo pasan a DATOS del comercio (frases con prefijo `g.`), sin cambio de conducta (18/12/2026, sobre `origin/tenants/bermejo-e5-p0` a28fa05c).
 *
 * El «golden» de este paso son VALORES LITERALES ESCRITOS A MANO, grabados ANTES de tocar el nodo: cada frase del fragmento `admin/scripts/datos/casa-bermejo/fragmentos/G.json` es el literal que el
 * nodo tenía en el código, y cada plantilla armada con valores ficticios da EXACTAMENTE la concatenación que hacía el código. La conducta de punta a punta la cubre la paridad estricta (40 guiones, 292 turnos).
 * Mensajes por conversación: 0 agregados, 0 quitados. Datos ficticios: ningún teléfono, enlace ni nombre real.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '../../../../..');
const FRAGMENTO = JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/casa-bermejo/fragmentos/G.json'), 'utf8')) as { frases: Record<string, string> };
const CONFIG = JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as { frases: Record<string, string> };
const NODO = readFileSync(join(RAIZ, 'Flujos/clientes/casa-bermejo/src/nodos/armar-mensajes.js'), 'utf8');
const { ctFrase } = vm.runInNewContext(`${readFileSync(join(RAIZ, 'Flujos/src/core/texto/frase.js'), 'utf8')}\n({ ctFrase });`) as { ctFrase: (p: string, v?: Record<string, string | number>) => string };

/** Los literales del nodo, copiados A MANO del código de `armar-mensajes.js` antes de extraerlos (no salen de ninguna función). */
const GOLDEN: Record<string, string> = {
  // 30/12/2026 (Andres, «Decirlo y pasar»): la cantidad recortada.
  'g.cantidadMas': 'Y {N} productos más con menos unidades: el resumen dice cuántas anoté.',
  'g.cantidadPorConfirmar': 'Las demás las confirma recepción: el botón abre su chat.',
  'g.cantidadEnAviso': 'pide {PEDIDAS}, anotadas {CANTIDAD}, figuran {FIGURAN} en tienda: {NOMBRE}',
  'g.cantidadTopeEnAviso': 'pide {PEDIDAS}, anotadas {CANTIDAD}: {NOMBRE}',
  'g.cantidadMasEnAviso': 'y {N} productos más',
  'g.botonRecepcion': 'Escribir a recepción',
  'g.botonEscribir': 'Escribir',
  'g.saludoRecepcionTu': 'Hola, te escribo desde el chat de {NEGOCIO}',
  'g.saludoRecepcionUsted': 'Hola, le escribo desde el chat de {NEGOCIO}',
  'g.respaldoRecepcionTu': 'Escríbele aquí:',
  'g.respaldoRecepcionUsted': 'Escríbale aquí:',
  'g.lineaEnlaceTu': 'Mira el catálogo completo: ',
  'g.lineaEnlaceUsted': 'Vea el catálogo completo: ',
  'g.botonVerCatalogo': 'Ver catálogo',
  'g.listaElegirAgregar': 'Elige uno para agregarlo a tu pedido.',
  'g.botonVerOpciones': 'Ver opciones',
  'g.tituloCategorias': 'Categorías',
  'g.adjuntoRestoConEnlace': 'Son {TOTAL} productos en estas categorías y aquí van {MOSTRADOS}. Mira el resto en el catálogo.',
  'g.adjuntoRestoSinEnlace': 'Son {TOTAL} productos en estas categorías y aquí van {MOSTRADOS}. Pídeme el resto por categoría.',
  'g.saludoConNombre': '¡Hola, {NOMBRE}! Soy el asistente virtual de {NEGOCIO}.',
  'g.saludoSinNombre': 'Hola, soy el asistente virtual de {NEGOCIO}.',
  'g.notaDelCliente': 'Nota del cliente: {NOTA}',
  'g.notaAnotadaTu': '(queda anotada con tu pedido)',
  'g.notaAnotadaUsted': '(queda anotada con su pedido)',
  'g.notaRecortada': '… (completa en el resumen del pago)',
  'g.resumenMasUno': '… y {N} modelo más',
  'g.resumenMasVarios': '… y {N} modelos más',
  'g.escribeOpcionTu': 'Escríbeme el nombre exacto de una opción: {OPCIONES}.',
  'g.escribeOpcionUsted': 'Escríbame el nombre exacto de una opción: {OPCIONES}.',
  'g.botonVerUbicacion': 'Ver ubicación',
  'g.anuncio': 'Sí, tenemos {PRODUCTO}: {PRECIO}.\n\n¿Cuántas unidades te gustaría?',
  'g.botonVerModelos': 'Ver modelos',
  'g.memoriaCampana': '(el sistema mostró la campaña de aires)',
  'g.grupoTu': 'Sí, tenemos grupo de WhatsApp. Únete con este enlace o escaneando el QR: {ENLACE}',
  'g.grupoUsted': 'Sí, tenemos grupo de WhatsApp. Únase con este enlace o escaneando el QR: {ENLACE}',
  'g.memoriaGrupo': '(el sistema mandó el grupo de WhatsApp)',
  'g.qrAnulado': 'Tu pedido cambió, así que el QR anterior quedó anulado: no pagues con él. Cuando confirmes tu pedido te envío uno nuevo.',
  'g.corregirTu': 'Si algún dato no está bien, toca «{BOTON}».',
  'g.corregirUsted': 'Si algún dato no está bien, toque «{BOTON}».',
  'g.preguntaEntrega': '¿Cómo prefieres recibir tu pedido?',
  'g.memoriaTienda': '(respuesta de la tienda enviada)',
  'g.nuestrasCategorias': 'Estas son nuestras categorías:\n{CATEGORIAS}',
  'g.agotado': '"{PIEZA}" está agotado por ahora; estas son las categorías que tenemos.',
  'g.opcionNoDisponible': 'Esa opción ya no está disponible.',
  'g.productosDe': 'Estos son los productos de {CATEGORIA}. Elige uno para agregarlo a tu pedido.',
  'g.verMasSeguir': 'Toca «Ver más» para seguir.',
  'g.verMasSon': 'Son {N}; toca «Ver más» para seguir.',
  'g.eranTodos': 'Esos eran todos los productos de {CATEGORIA} ({N} en total).',
  'g.variasFaltanConEnlace': 'Son {TOTAL} productos y aquí van {MOSTRADOS}. Faltan de: {CATEGORIAS}. Mira el resto en el catálogo.',
  'g.variasFaltanSinEnlace': 'Son {TOTAL} productos y aquí van {MOSTRADOS}. Faltan de: {CATEGORIAS}. Pídeme cada categoría por separado.',
  'g.memoriaCatalogo': '(el sistema mostró el catálogo)',
  'g.escribeARecepcion': 'Escríbele a recepción con el botón.',
  'g.qrDelCatalogo': 'Recibí tu pedido del catálogo.',
  'g.qrActualizadoAnuladoTu': 'Actualicé tu pedido. El QR anterior quedó anulado: no pagues con él; el nuevo va abajo.',
  'g.qrActualizadoAnuladoUsted': 'Actualicé su pedido. El QR anterior quedó anulado: no pague con él; el nuevo va abajo.',
  'g.qrActualizado': 'Actualicé tu pedido.',
  'g.qrResumen': 'Este es el resumen de tu pedido:',
  'g.qrEntrega': 'Entrega: {ENTREGA}.',
  'g.qrRetiraEn': 'Retira en: {DIRECCION}',
  'g.qrTotalSinEntrega': 'El total no incluye el costo de entrega.',
  'g.qrAbajo': 'Abajo va el QR para pagar.',
  'g.qrPie': 'QR para pagar {MONTO} (pedido {PEDIDO}). Cuando pagues, envíame la foto del comprobante por este chat.',
  'g.qrRespaldo': 'No pude mostrarte el QR en este momento. Escríbeme de nuevo en unos minutos para intentarlo otra vez.',
  'g.qrAbierto': 'Ya tienes un QR abierto por {MONTO}. Cuando pagues, envíame la foto del comprobante por este chat.',
  'g.anotePedido': 'Anoté tu pedido:',
  'g.avisoRepetido': 'Recepción ya recibió tu aviso anterior.',
  'g.avisoSalio': 'Ya avisé a recepción.',
  'g.botonPagar': 'Pagar',
};

const f = (clave: string, valores?: Record<string, string | number>): string => ctFrase(String(FRAGMENTO.frases[clave]), valores ?? {});

describe('E5 · G: el fragmento de datos es el golden escrito a mano', () => {
  it('trae exactamente las claves del golden, cada una con su literal', () => {
    expect(Object.keys(FRAGMENTO).sort()).toEqual(['frases']);
    expect(FRAGMENTO.frases).toEqual(GOLDEN);
  });
  it('todas las claves llevan el prefijo «g.» y los pares tú/usted están completos', () => {
    for (const k of Object.keys(FRAGMENTO.frases)) expect(k.startsWith('g.')).toBe(true);
    for (const k of Object.keys(FRAGMENTO.frases)) {
      if (k.endsWith('Tu')) expect(FRAGMENTO.frases[k.slice(0, -2) + 'Usted'], k).toBeTypeOf('string');
      if (k.endsWith('Usted')) expect(FRAGMENTO.frases[k.slice(0, -5) + 'Tu'], k).toBeTypeOf('string');
    }
  });
  it('ninguna frase dice «acreditado», «pago verificado» ni «recibimos tu pago», ni trae un teléfono o un enlace', () => {
    for (const v of Object.values(FRAGMENTO.frases)) {
      expect(v).not.toMatch(/acreditad|pago verificado|recibimos tu pago/i);
      expect(v).not.toMatch(/\d{7,}|https?:\/\//);
    }
  });
  it('si la «Config base» ya trae las frases `g.` (tras la integración), son las del fragmento', () => {
    for (const [k, v] of Object.entries(CONFIG.frases)) if (k.startsWith('g.')) expect(v, k).toBe(FRAGMENTO.frases[k]);
  });
});

describe('E5 · G: cada plantilla armada da la concatenación que hacía el código (valores escritos a mano)', () => {
  it('saludos, recepción y catálogo', () => {
    expect(f('g.saludoConNombre', { NOMBRE: 'Oscar', NEGOCIO: 'Tienda Ficticia' })).toBe('¡Hola, Oscar! Soy el asistente virtual de Tienda Ficticia.');
    expect(f('g.saludoSinNombre', { NEGOCIO: 'Tienda Ficticia' })).toBe('Hola, soy el asistente virtual de Tienda Ficticia.');
    expect(f('g.saludoRecepcionTu', { NEGOCIO: 'Tienda Ficticia' })).toBe('Hola, te escribo desde el chat de Tienda Ficticia');
    expect(f('g.saludoRecepcionUsted', { NEGOCIO: 'Tienda Ficticia' })).toBe('Hola, le escribo desde el chat de Tienda Ficticia');
    expect(f('g.lineaEnlaceTu') + 'https://tienda.example/catalogo').toBe('Mira el catálogo completo: https://tienda.example/catalogo');
    expect('\n\n' + f('g.adjuntoRestoConEnlace', { TOTAL: 14, MOSTRADOS: 9 })).toBe('\n\nSon 14 productos en estas categorías y aquí van 9. Mira el resto en el catálogo.');
    expect('\n\n' + f('g.adjuntoRestoSinEnlace', { TOTAL: 14, MOSTRADOS: 9 })).toBe('\n\nSon 14 productos en estas categorías y aquí van 9. Pídeme el resto por categoría.');
    expect(f('g.nuestrasCategorias', { CATEGORIAS: '– Aires\n– Televisores' })).toBe('Estas son nuestras categorías:\n– Aires\n– Televisores');
    expect(f('g.agotado', { PIEZA: 'Heladera X' })).toBe('"Heladera X" está agotado por ahora; estas son las categorías que tenemos.');
    expect(f('g.productosDe', { CATEGORIA: 'Aires' }) + ' ' + f('g.verMasSeguir')).toBe('Estos son los productos de Aires. Elige uno para agregarlo a tu pedido. Toca «Ver más» para seguir.');
    expect(f('g.productosDe', { CATEGORIA: 'Aires' }) + ' ' + f('g.verMasSon', { N: 12 })).toBe('Estos son los productos de Aires. Elige uno para agregarlo a tu pedido. Son 12; toca «Ver más» para seguir.');
    expect(f('g.eranTodos', { CATEGORIA: 'Aires', N: 12 })).toBe('Esos eran todos los productos de Aires (12 en total).');
    expect('\n\n' + f('g.variasFaltanConEnlace', { TOTAL: 30, MOSTRADOS: 20, CATEGORIAS: 'Aires, Televisores' })).toBe('\n\nSon 30 productos y aquí van 20. Faltan de: Aires, Televisores. Mira el resto en el catálogo.');
    expect('\n\n' + f('g.variasFaltanSinEnlace', { TOTAL: 30, MOSTRADOS: 20, CATEGORIAS: 'Aires' })).toBe('\n\nSon 30 productos y aquí van 20. Faltan de: Aires. Pídeme cada categoría por separado.');
    expect('\n\n' + f('g.escribeOpcionTu', { OPCIONES: 'La Paz, Tarija' })).toBe('\n\nEscríbeme el nombre exacto de una opción: La Paz, Tarija.');
    expect('\n\n' + f('g.escribeOpcionUsted', { OPCIONES: 'La Paz' })).toBe('\n\nEscríbame el nombre exacto de una opción: La Paz.');
  });
  it('nota, resumen, anuncio, grupo y datos', () => {
    expect(f('g.notaDelCliente', { NOTA: 'sin bolsa' })).toBe('Nota del cliente: sin bolsa');
    expect(f('g.notaDelCliente', { NOTA: f('g.notaAnotadaUsted') })).toBe('Nota del cliente: (queda anotada con su pedido)');
    expect(f('g.resumenMasUno', { N: 1 })).toBe('… y 1 modelo más');
    expect(f('g.resumenMasVarios', { N: 3 })).toBe('… y 3 modelos más');
    expect(f('g.anuncio', { PRODUCTO: 'Aire 12000', PRECIO: 'Bs 3.500' })).toBe('Sí, tenemos Aire 12000: Bs 3.500.\n\n¿Cuántas unidades te gustaría?');
    expect(f('g.grupoTu', { ENLACE: 'https://chat.example/abc' })).toBe('Sí, tenemos grupo de WhatsApp. Únete con este enlace o escaneando el QR: https://chat.example/abc');
    expect(f('g.grupoUsted', { ENLACE: 'https://chat.example/abc' })).toBe('Sí, tenemos grupo de WhatsApp. Únase con este enlace o escaneando el QR: https://chat.example/abc');
    expect(f('g.corregirTu', { BOTON: 'Corregir datos' })).toBe('Si algún dato no está bien, toca «Corregir datos».');
    expect(f('g.corregirUsted', { BOTON: 'Corregir datos' })).toBe('Si algún dato no está bien, toque «Corregir datos».');
    expect(' ' + f('g.memoriaTienda')).toBe(' (respuesta de la tienda enviada)');
  });
  it('el QR, el pedido anotado y la derivación', () => {
    const resumen = f('g.qrDelCatalogo') + '\n\n' + f('g.qrActualizado') + '\n\n' + f('g.qrResumen') + '\n\n' + '1 x Aire — Bs 3.500' + '\n\n' + f('g.qrEntrega', { ENTREGA: 'retiro en tienda' }) + ' ' + f('g.qrRetiraEn', { DIRECCION: 'Calle Falsa 123.' }) + ' ' + f('g.qrTotalSinEntrega') + '\n\n' + f('g.qrAbajo');
    expect(resumen).toBe('Recibí tu pedido del catálogo.\n\nActualicé tu pedido.\n\nEste es el resumen de tu pedido:\n\n1 x Aire — Bs 3.500\n\nEntrega: retiro en tienda. Retira en: Calle Falsa 123. El total no incluye el costo de entrega.\n\nAbajo va el QR para pagar.');
    expect(f('g.qrPie', { MONTO: 'Bs 3.500', PEDIDO: 'ABC123' })).toBe('QR para pagar Bs 3.500 (pedido ABC123). Cuando pagues, envíame la foto del comprobante por este chat.');
    expect(f('g.qrAbierto', { MONTO: 'Bs 3.500' })).toBe('Ya tienes un QR abierto por Bs 3.500. Cuando pagues, envíame la foto del comprobante por este chat.');
    expect(f('g.anotePedido') + '\n\n').toBe('Anoté tu pedido:\n\n');
    expect(' ' + f('g.avisoRepetido')).toBe(' Recepción ya recibió tu aviso anterior.');
    expect(' ' + f('g.escribeARecepcion')).toBe(' Escríbele a recepción con el botón.');
  });
  it('un valor con llaves entra literal (una sola pasada: un nombre del cliente nunca arma un marcador)', () => {
    expect(f('g.saludoConNombre', { NOMBRE: '{NEGOCIO}', NEGOCIO: 'Tienda Ficticia' })).toBe('¡Hola, {NEGOCIO}! Soy el asistente virtual de Tienda Ficticia.');
  });
});

describe('E5 · G: el nodo ya no escribe esos textos en el código', () => {
  // El código sin comentarios de línea (los comentarios pueden citar los textos).
  const codigo = NODO.split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l.replace(/\s\/\/ .*$/, ''))).join('\n');
  const LITERALES = ['Hola, te escribo desde', 'Escríbele aquí', 'catálogo completo', 'Elige uno para agregarlo', 'productos en estas categorías', 'Soy el asistente virtual', 'Nota del cliente', 'queda anotada', 'completa en el resumen del pago', 'modelos más',
    'nombre exacto de una opción', 'Cuántas unidades', 'campaña de aires', 'grupo de WhatsApp', 'quedó anulado', 'Si algún dato', 'Cómo prefieres recibir', 'respuesta de la tienda enviada', 'nuestras categorías', 'está agotado', 'ya no está disponible',
    'Estos son los productos de', 'para seguir', 'Esos eran todos', 'Faltan de', 'mostró el catálogo', 'recepción con el botón', 'Recibí tu pedido', 'Actualicé', 'resumen de tu pedido', 'Entrega: ', 'Retira en', 'costo de entrega', 'QR para pagar', 'No pude mostrarte el QR',
    'QR abierto por', 'Anoté tu pedido', 'aviso anterior', 'Ya avisé', "'Pagar'", "'Escribir'", "'Ver catálogo'", "'Ver opciones'", "'Categorías'", "'Ver ubicación'", "'Ver modelos'"];
  for (const l of LITERALES) it(`sin «${l}»`, () => expect(codigo.includes(l)).toBe(false));
});
