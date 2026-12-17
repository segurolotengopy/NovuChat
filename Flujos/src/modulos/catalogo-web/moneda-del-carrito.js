// =============================================================================
// MONEDA DEL CARRITO (módulo catalogo-web, prefijo `mc`): qué moneda trae un carrito y cómo se avisa si no es la del mercado que se atiende. PURAS
// =============================================================================
// Se pega DELANTE del código de un nodo Code. Autosuficiente: no usa funciones de otro paquete, no lee la configuración y no conoce a ningún cliente.
// Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales sin `export`. El aviso nunca habla de un pago: solo de la moneda y del total del resumen.
//
//   mcMonedaDelTexto(texto)  → 'Bs', 'ARS' o ''. Lee los importes «Bs N», «ARS N» y «$ N» (el signo $ cuenta como pesos). Con monedas mezcladas o sin importes, ''.
//   mcAvisoDeMoneda(monedaDeLaCarga, mercadoAtendido, mercadoDelTelefono, usted)  → '' si la moneda es la del mercado atendido; si no, la frase que explica con qué moneda se atiende.

const MC_IMPORTE = /(?:^|[^A-Za-z0-9])(Bs\.?|BOB|ARS|\$)\s*\d/gi;

function mcMonedaDelTexto(texto) {
  const t = typeof texto === 'string' ? texto : '';
  const vistas = {};
  let m;
  MC_IMPORTE.lastIndex = 0;
  while ((m = MC_IMPORTE.exec(t)) !== null) {
    const s = m[1].toUpperCase();
    vistas[s === 'ARS' || s === '$' ? 'ARS' : 'Bs'] = true;
    MC_IMPORTE.lastIndex = m.index + m[0].length - 1;
  }
  const claves = Object.keys(vistas);
  return claves.length === 1 ? claves[0] : '';
}

function mcCodigoDeMoneda(m) {
  const s = typeof m === 'string' ? m.trim().toUpperCase().replace(/\.$/, '') : '';
  if (s === 'BS' || s === 'BOB') return 'Bs';
  if (s === 'ARS') return 'ARS';
  return s === '' ? '' : 'otra';
}

function mcAvisoDeMoneda(monedaDeLaCarga, mercadoAtendido, mercadoDelTelefono, usted) {
  const carga = mcCodigoDeMoneda(monedaDeLaCarga);
  const atendido = mercadoAtendido === 'BO' ? 'Bs' : mercadoAtendido === 'AR' ? 'ARS' : '';
  if (carga === '' || atendido === '' || carga === atendido) return '';
  const u = usted === true;
  const nombreAtendido = atendido === 'Bs' ? 'bolivianos (Bs)' : 'pesos argentinos (ARS)';
  const pais = mercadoAtendido === 'BO' ? 'Bolivia' : 'Argentina';
  const inicio = carga === 'otra'
    ? (u ? 'Su carrito venía en otra moneda.' : 'Tu carrito venía en otra moneda.')
    : (u ? 'Su carrito venía en ' : 'Tu carrito venía en ') + (carga === 'Bs' ? 'bolivianos (Bs).' : 'pesos argentinos (ARS).');
  const desde = mercadoDelTelefono === mercadoAtendido ? (u ? ' Como nos escribe desde un número de ' : ' Como nos escribes desde un número de ') + pais + ',' : '';
  const cuerpo = desde === '' ? (u ? ' Le atiendo' : ' Te atiendo') : (u ? ' le atiendo' : ' te atiendo');
  return inicio + desde + cuerpo + ' en ' + nombreAtendido + ' con los precios de hoy: vale el total del resumen.';
}
