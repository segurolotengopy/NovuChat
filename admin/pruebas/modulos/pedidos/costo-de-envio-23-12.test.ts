/**
 * «¿Cuánto cuesta el envío?» en cualquier orden y «cuánto me sale puesto en <lugar>» (auditoría de la comercial, 23/12/2026, puntos 4b y 5). Datos neutros. Mensajes por conversación: 0.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const K = cargarFuente<{ qdCostoDeEnvio: Fn; vcNorm: Fn }>(['Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/core/conversacion/respuesta-coherente.js', 'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/modulos/pedidos/consultas-del-cliente.js'], ['qdCostoDeEnvio', 'vcNorm']);
const es = (t: string): boolean => K.qdCostoDeEnvio(K.vcNorm(t)) as boolean;

describe('qdCostoDeEnvio', () => {
  for (const t of ['¿Cuánto cuesta el envío?', 'El envío cuánto sale?', 'precio del envío a Salta', 'cuanto me sale puesto en oran', '¿Cuánto queda puesto en Tartagal?', 'cuanto cuesta enviar 50 kilos a salta',
    'Me podrías decir el costo exacto del envío', 'cuánto cobran por el envío', 'envío a Sucre, cuánto?', 'cuanto es el flete', 'cual es el valor del envio', 'y el envío? cuánto']) {
    it(`AFIRMADA: «${t}»`, () => expect(es(t)).toBe(true));
  }
  for (const t of ['¿Hacen envíos?', '¿Cuánto tarda el envío?', '¿Cuántos días demora el envío?', 'envíame el precio del televisor', '¿me pueden enviar la lista de precios?', 'cuánto cuesta el televisor', 'mándame el costo', 'cuánto está el que está puesto en oferta', 'hola']) {
    it(`NEGADA: «${t}»`, () => expect(es(t)).toBe(false));
  }
});
