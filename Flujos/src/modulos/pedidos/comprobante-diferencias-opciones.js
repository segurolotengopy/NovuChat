// MÓDULO PEDIDOS — COMPROBANTE CON DIFERENCIAS: COMPLEMENTO DE OPCIONES (prefijo `cd`, mismo prefijo de `comprobante-diferencias.js` y de `diferencias.js`; Etapa 5 de la migración de la venta digital, 02/12/2026).
// Se INCLUYE junto a los demás (`construir.mjs`), nunca se copia. NO edita `comprobante-diferencias.js` (que incluyen otros flujos): vive al lado, como los complementos de la Etapa 3a. Se fusiona con la pieza base cuando sus
// usuarios se regeneren; dueño «Novuchat rearquitectura», fecha 2027-01-31.
// Las frases de las diferencias del cotejo (`cbDiferencia`) vienen en «tú» («tu pedido», «tus datos»). Opción `usted` (por omisión `false`: el texto queda tal cual, como llega): el comercio que trata de usted las convierte a «su» y «sus».
// La opción se lee del dato del comercio (`opcionesComunes.comprobanteDiferencias.usted`), nunca se escribe en el código. Sin nombres de cliente. Cero mensajes por conversación.
function cdDiferenciaConOpciones(dif, opciones) {
  const t = String(dif === undefined || dif === null ? '' : dif);
  const o = opciones !== null && typeof opciones === 'object' ? opciones : {};
  return o.usted === true ? t.replace(/\btu\b/g, 'su').replace(/\btus\b/g, 'sus').replace(/\bTu\b/g, 'Su') : t;
}
