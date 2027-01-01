/**
 * LA CONVERSACIÓN PROTEGIDA (señal de crisis), en una sola función (Core, pura, sin lecturas).
 * Protegida = el mensaje trae `riesgo` o la conversación ya tiene `riesgoEn` (que solo escribe el servidor). Ante un `riesgoEn` de forma
 * inesperada se protege: solo cuentan como «sin marca» la ausencia, `null` y `false`.
 */
export function conversacionProtegida(riesgoDelMensaje: unknown, riesgoEn: unknown): boolean {
  return riesgoDelMensaje === true || (riesgoEn ?? false) !== false;
}
