/**
 * ARMA LOS FLUJOS DE `shady-curi` (demo inmobiliaria «Centurion»). Aquí solo hay un MANIFIESTO: las librerías, los nodos y los injertos comunes
 * los pone `Flujos/src/modulos/captacion/consulta/construir-consulta.mjs`; el texto, el catálogo y los marcadores son datos del tenant
 * (`admin/scripts/datos/shady-curi/`). Ver `PROPIO.md`.
 *
 *   node Flujos/clientes/shady-curi/construir.mjs               escribe shady-curi.json y shady-curi.prueba.json
 *   node Flujos/clientes/shady-curi/construir.mjs --verificar   no escribe; sale 1 si difieren o violan una guardia
 *   node Flujos/clientes/shady-curi/construir.mjs --publicable  sale 1 mientras falte algo para publicar
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearArmadorDeConsulta } from '../../src/modulos/captacion/consulta/construir-consulta.mjs';
import { esProgramaPrincipal, reemplazarTextos } from '../../src/modulos/venta-digital/construir-venta.mjs';
import * as crm from '../../src/modulos/crm/construir-crm.mjs';

export const AQUI = dirname(fileURLToPath(import.meta.url));
export const ARCHIVO_DE_DATOS = join(AQUI, '../../../admin/scripts/datos/shady-curi/shady-curi.json');
export const TOPE_DE_NODOS = 66;

/** La ráfaga de textos (pieza común del core): el segundo mensaje seguido no produce una segunda respuesta. */
export const OPCIONES_DE_LA_RAFAGA = {
  ancla: { nodo: 'Puerta del turno', salida: 0, destino: '¿Bajar medio?' },
  fuente: 'Normalizar entrada',
  campos: { texto: 'texto' },
  consumidor: 'Decidir turno',
  puerta: "$('Puerta del turno').first().json.ruta === 'sigue'",
  posicion: [1640, 1000],
};

export const armador = crearArmadorDeConsulta({
  tenant: 'shady-curi',
  carpeta: AQUI,
  archivoDeDatos: ARCHIVO_DE_DATOS,
  topeDeNodos: TOPE_DE_NODOS,
  comun: '../../src/modulos/venta-digital/nodos/_comun.js',
  reemplazarTextos,
  datosDelTenant: ['promptVoz', 'catalogo', 'etiquetasEspeciales', 'textos', 'frasesProhibidasVoz', 'motivosAviso', 'palabrasNoNombre', 'marcaParaNegacion', 'botonDerivacion', 'saludoBotonDerivacion', 'opcionesComunes', 'ficha'],
  // Orden de Andres (23/12/2026): el asistente conversa con Claude Haiku.
  modelo: { id: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' },
  rafaga: OPCIONES_DE_LA_RAFAGA,
  crm: { pieza: crm },
});

export const { cargarDatos, construir, guardias, guardiaDePublicacion, lineaDeComandos } = armador;

if (esProgramaPrincipal(import.meta.url)) lineaDeComandos();
