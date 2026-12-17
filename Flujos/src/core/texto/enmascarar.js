// CORE · TEXTO · ENMASCARADO DE NÚMEROS DE DOCUMENTO (prefijo `ct`, 02/12/2026; pieza 3 de la migración de los flujos de venta a las piezas comunes). Función PURA para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Qué resuelve: un NIT, un CI o un número largo que escribe el cliente no llega crudo al modelo ni al reporte entrante de la conversación (el servidor guarda lo que el flujo le reporta). Es UNA sola fuente: el flujo la llama antes del modelo y su armador la inyecta, tal cual, en la expresión
// del cuerpo de «Reportar mensaje (entrante)» (el campo `enmascarado` del manifiesto de venta digital la copia de este archivo por el nombre `ctEnmascarar`). Por eso es una FLECHA sin llamadas a otras funciones del archivo.
// `prefijoDeCodigo` (2 a 6 letras, dato del tenant): los códigos de pedido `<PREFIJO>-AAMMDD-NNN` se apartan y se devuelven intactos; sin prefijo no se aparta ninguno (todo número largo se enmascara). Sin textos ni nombres de un cliente.
// Reglas (cuarta pasada de la revisión del PR #1020):
//   - el texto pasa por NFKC (dígitos de ancho completo → ASCII) y los códigos de pedido del prefijo dado (en cualquier mayúscula) se apartan y se devuelven intactos;
//   - CON etiqueta de documento (NIT, N.I.T., CI, C.I., carnet, cédula, razón social, factura): todo número de 5 a 15 dígitos (de cualquier escritura: `\p{Nd}`), aunque venga partido por hasta 3
//     espacios, saltos, puntos, comas, barras, guiones, rayas, «·», el signo menos o espacios de ancho cero («NIT 12 345 678», «CI: 1 2 3 4 5 6 7», «1/234/567»), sale «[nº]», también si tiene forma de celular («CI 71234567»);
//   - SIN etiqueta: solo los grupos de 7 o más dígitos (sin cruzar espacios ni saltos), salvo una fecha, un celular de Bolivia (si `conservarCelular`), un número precedido por
//     «Nº», «número», «torre», «calle», «av.», «piso», «casa», «#» o «Bs», o seguido de «unidades», «piezas», «Bs» o «bolivianos». Los de 5 o 6 dígitos sin etiqueta pasan («Torre 10500»).
// RIESGO RESIDUAL declarado: SIN etiqueta no se enmascara un NIT o CI de 5 o 6 dígitos, uno de 8 dígitos que empieza en 6 o 7 (forma de celular), ni uno partido por espacios o comas
// («Ana 12,345,678», «mi tarjeta 4111 1111 1111 1111»): sin etiqueta solo se miran grupos sin espacios.
const ctEnmascarar = (texto, conservarCelular, prefijoDeCodigo) => {
  let s = String(texto === undefined || texto === null ? '' : texto).normalize('NFKC');
  const codigos = [];
  if (prefijoDeCodigo !== undefined && !(typeof prefijoDeCodigo === 'string' && /^[a-z]{2,6}$/i.test(prefijoDeCodigo))) throw new Error('ctEnmascarar: el prefijo del código de pedido son de 2 a 6 letras');
  if (prefijoDeCodigo !== undefined) s = s.replace(new RegExp(String(prefijoDeCodigo) + '-\\d{6}-\\d{3}', 'giu'), (m) => { codigos.push(m); return '\u0001' + String.fromCharCode(65 + Math.min(codigos.length - 1, 25)) + '\u0001'; });
  const etiqueta = /(?:^|[^\p{L}])(?:n\.?\s?i\.?\s?t|c\.?\s?i|carnet|c[eé]dula|raz[oó]n\s+social|factura)(?![\p{L}])/iu.test(s);
  if (etiqueta) s = s.replace(/\p{Nd}(?:[\s\p{Pd}−.,·\/_​]{0,3}\p{Nd}){4,14}/gu, '[nº]');
  else {
    s = s.replace(/\+?\p{Nd}(?:[.\/\p{Pd}−]?\p{Nd}){6,}/gu, (m, i, todo) => {
      const antes = todo.slice(Math.max(0, i - 14), i).toLowerCase();
      const despues = todo.slice(i + m.length, i + m.length + 14).toLowerCase();
      const fecha = /^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}$/.test(m) || /^\d{4}[.\/-]\d{1,2}[.\/-]\d{1,2}$/.test(m);
      const celular = conservarCelular === true && /^(?:591)?[67]\d{7}$/.test(m.replace(/[^0-9]/g, ''));
      const conPalabra = /(?:n[º°o]\.?|n[uú]mero|torre|calle|av\.?|avenida|piso|casa|#|bs\.?)\s*$/.test(antes) || /^\s*(?:unidades|unidad|piezas|bs\b|bolivianos)/.test(despues);
      return fecha || celular || conPalabra ? m : '[nº]';
    });
  }
  return s.replace(/\u0001([A-Z])\u0001/g, (x, l) => codigos[l.charCodeAt(0) - 65] || '');
};
