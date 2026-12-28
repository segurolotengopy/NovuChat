// MÓDULO VENTA-DIGITAL · PASE A RECEPCIÓN (prefijo `pr`): lo que deja constancia cada vez que el asistente pasa a un cliente con recepción. Función PURA para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Ajuste n.º 11 de Silvana (17/12/2026, botón de Andres): un pase a recepción dice «ya avisé» y ofrece el botón, pero antes no dejaba rastro: la consola no mostraba «Necesita humano» y la Bitácora no tenía el hecho (en 100 eventos, 0 transferencias). Hoy cada pase lleva TRES cosas, juntas:
//   - la marca `necesitaHumano: true` (la que lee el filtro «Necesita humano» de la consola);
//   - la línea de Bitácora `{ tipo: 'transferencia_humano', codigo: <el motivo> }` (el hecho que explica «dijo que avisó y nadie vio nada»);
//   - la etiqueta de observabilidad `AV:<motivo>` (corta, para depurar un turno en segundos).
// Esta pieza SOLO decide qué se anota; no envía nada (0 mensajes) y no escribe en ningún sitio: quien arma el reporte al servidor lo lleva. OJO: la ingesta de hoy NO tiene un evento que escriba `necesitaHumano` ni la línea `transferencia_humano` desde un flujo (`EVENTOS` de `admin/functions/src/ingesta.ts`): hasta que exista, la pieza deja el dato listo y la consola no lo verá. Un pedido anotado o con comprobante por revisar (`tipo: 'pedido'`) también es un pase (decisión de Andres del 23/12/2026); otro tipo de aviso devuelve null.
// `aviso`: lo que decide el flujo (`{ tipo: 'consulta' | 'pedido', clave, repetido }`). Un `repetido` (ya se avisó hace menos de 30 minutos por lo mismo) conserva la marca y la etiqueta, pero NO suma otra línea a la Bitácora.
// Sin textos ni nombres de un cliente.
const PR_TIPO_BITACORA = 'transferencia_humano';
function prPase(aviso) {
  if (aviso === null || typeof aviso !== 'object' || (aviso.tipo !== 'consulta' && aviso.tipo !== 'pedido')) return null;
  const codigo = typeof aviso.clave === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(aviso.clave) ? aviso.clave : aviso.tipo === 'pedido' ? 'pedido' : 'otro';
  return { necesitaHumano: true, bitacora: aviso.repetido === true ? null : { tipo: PR_TIPO_BITACORA, codigo: codigo }, etiqueta: 'AV:' + codigo };
}
