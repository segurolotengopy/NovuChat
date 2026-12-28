// =============================================================================
// UTILIDADES COMUNES DE LOS NODOS DE «AGENDA MINIMA v0» (prefijo `cn` / `CN_`)
// =============================================================================
// El constructor las pega entre la libreria de agenda y el codigo de cada nodo
// (salvo en los nodos marcados «@@solo:»). Son JavaScript plano: sin `require`,
// sin `URL`, `Buffer` ni `crypto`, y nada de red. Lo que lee de otros nodos lo
// lee POR NOMBRE y solo si corrieron (`isExecuted`): un nodo que no corrio no
// se lee con `$('X').item`, y un nodo de envio o de reporte desactivado deja
// pasar su entrada, asi que nada de aca depende de lo que ellos devuelvan.

const CN_VENCE_MS = 30 * 60 * 1000;
const CN_SERVICIOS = ['control_recien_nacido', 'control_nino_sano'];
const CN_NOMBRE_SERVICIO = {
  control_recien_nacido: 'control del recién nacido',
  control_nino_sano: 'control del niño sano',
};
