/**
 * LA TABLA DE DERIVACIÓN del flujo de `shady-curi` (regla de Andres, 22/10/2026: una respuesta que ya resuelve no lleva el botón de una persona; el botón va solo al derivar).
 * La clave es el `plan.tipo` de «Decidir turno» (`Flujos/src/modulos/captacion/consulta/nodos/`), más las dos rutas de la puerta que responden sin plan. Ninguna suite envuelve todavía
 * los recorridos con `vigilarDerivacion` usando esta tabla: registra la clasificación, no la comprueba turno a turno.
 */
import type { TablaDePlanes } from '../../core/ux/derivacion';

export const TABLA_DE_PLANES: TablaDePlanes = {
  nada: { clase: 'resuelve' },          // puerta cerrada: sin plan propio
  fuera_pais: { clase: 'resuelve' },    // texto fijo sin botón
  baja: { clase: 'resuelve' },          // confirmación de la baja
  identidad: { clase: 'resuelve' },     // «¿es un bot?»: dice que es una IA
  fijo: { clase: 'resuelve' },          // medio sin texto o no leído: texto cortés sin botón
  modelo: { clase: 'exento', porque: 'su botón depende del resultado del turno: hay motivo de derivación, falla el modelo o se descarta la redacción (botón), o resuelve con texto o ficha (sin botón)' },
  suspendido: { clase: 'resuelve' },    // el texto neutro del comercio: no ofrece nada
  uso_extendido: { clase: 'deriva' },   // texto del comercio con el botón de contacto
};
