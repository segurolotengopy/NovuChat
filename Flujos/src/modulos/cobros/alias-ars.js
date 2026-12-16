// MÓDULO COBROS · COBRO POR ALIAS EN ARGENTINA (prefijo `aa`, `AA_`). E4, pieza E (16/12/2026). Hasta ahora vivía dentro de `bm.js` y `bm-venta.js` de Casa Bermejo; sube a pieza común sin cambiar la conducta.
//
// ZONA: módulo Cobros. DESPUÉS DE: `venta-digital/cobro.js` (usa `cbCuerpoDe`, `cbEsObjeto`, `cbObjetoUnico`, `cbTextoDeGemini`, `cbLectura` y `cbCampoLeido`) y de `catalogo-web/boton-del-catalogo.js` (usa `cwUrlValida`). Es JS puro: sin `require`, sin red y sin reloj (la hora llega como dato).
// DATOS QUE LEE: ninguno por su cuenta. Las frases entran por `d.frase(clave, valores)` desde el dato `frases` del tenant, SOLO en tuteo (el flujo las pasa a «usted» al final, con su filtro de salida). Claves:
//   aliasCoincide, aliasMontoDistintoLeido ({LEIDO}, {PEDIDO}), aliasMontoDistintoLeidoSinPedido ({LEIDO}), aliasMontoDistinto ({PEDIDO}), aliasMontoDistintoSinPedido,
//   aliasNoMuestraAlias ({ALIAS}), aliasNoMuestraAliasSinAlias, avisoAliasOk ({PEDIDO}) y avisoAliasOkSinPedido.
// MENSAJES: 0. Esta pieza decide; no envía nada, no llama al servidor y no llama a la derivación: devuelve el MOTIVO de derivación y quien la incluye (`bmResolverAliasPedir` / `bmResolverComprobanteAlias`, hasta E5) lo convierte en mensaje, como antes.
// SIN TEXTO NI NOMBRE DE CLIENTE: ningún literal que vea el cliente vive aquí (todo es dato por `d.frase`); lo único fijo son los códigos de los contratos `pedirAliasArs` y `cotejarAliasArs` y las formas de validación.
//
// PROHIBICIÓN 3 (CLAUDE.md): `ok` significa que el comprobante LLEGÓ y que sus datos COINCIDEN con el pedido. NUNCA «pago acreditado», «verificado» ni «recibimos tu pago»: que la plata entró lo confirma el banco, y el negocio.
// Todo lo que vuelve del servidor es DATO NO CONFIABLE: se valida con listas cerradas y formas estrictas, y ante cualquier otra cosa el turno pasa con recepción. El `telefono` de los cuerpos sale de `messages[0].from`, jamás del modelo ni del texto del cliente.
// DEFECTO PREVIO, FUERA DE E4: `cotejarAliasArs` devuelve UN solo código, así que el alias nombra una sola diferencia (regla del 07/11). Aquí se conserva la conducta exacta; se resuelve en el servidor (dueño: Cobros).

const AA_ALIAS_RE = /^[A-Za-z0-9._-]{6,30}$/;
const AA_TELEFONO_RE = /^[0-9]{8,15}$/;
const AA_ID_META_RE = /^[A-Za-z0-9._=:+-]{1,120}$/;
const AA_PEDIDO_RE = /^wa_[A-Za-z0-9_-]{1,60}$/;
const AA_CODIGOS_COTEJO = ['ok', 'monto_distinto', 'alias_distinto', 'vencido', 'repetido', 'ilegible', 'en_revision'];
// El botón «Pagar» de Argentina (alias): su id exacto. Un toque con otro id nunca pide el alias, aunque su título diga «Pagar».
const AA_ID_PAGAR = 'pedido:alias';

// ¿Este mensaje pide el alias? `aux` trae las tres decisiones del flujo (funciones): `esPregunta(crudo)`, `quierePagar(n, crudo)` y `confirmoASecas(n)`.
// «Confirmo» a secas solo pide el alias con el pedido ya completo (`completoAntes === true`); «pagar» y el botón no lo necesitan.
function aaPideAlias(seleccionId, n, completoAntes, crudo, aux) {
  if (aux === null || typeof aux !== 'object' || typeof aux.esPregunta !== 'function' || typeof aux.quierePagar !== 'function' || typeof aux.confirmoASecas !== 'function') throw new Error('aaPideAlias: faltan esPregunta, quierePagar o confirmoASecas en aux');
  if (seleccionId) return seleccionId === AA_ID_PAGAR;
  if (aux.esPregunta(crudo)) return false;
  if (aux.confirmoASecas(String(n || ''))) return completoAntes === true;
  return aux.quierePagar(n, crudo);
}

function aaCuerpoPedir(pedidoId, from) {
  if (!AA_PEDIDO_RE.test(String(pedidoId || '')) || !AA_TELEFONO_RE.test(String(from || ''))) return null;
  return { v: 1, pedidoId: String(pedidoId), telefono: String(from) };
}
function aaCuerpoCotejar(pedidoId, from, idMeta, legible, leido) {
  if (!AA_PEDIDO_RE.test(String(pedidoId || '')) || !AA_TELEFONO_RE.test(String(from || '')) || !AA_ID_META_RE.test(String(idMeta || ''))) return null;
  const l = cbEsObjeto(leido) ? leido : {};
  const monto = typeof l.monto === 'number' && Number.isFinite(l.monto) ? l.monto : String(l.monto === undefined || l.monto === null ? '' : l.monto);
  return { v: 1, pedidoId: String(pedidoId), telefono: String(from), idMeta: String(idMeta), legible: legible === true,
    leido: { monto: monto, alias: String(l.alias || ''), fecha: String(l.fecha || ''), hora: String(l.hora || ''), operacion: String(l.operacion || '') } };
}

// La respuesta de `pedirAliasArs` a un tipo cerrado: abierto (con alias, monto y vencimiento válidos), ok (ya coincide), vencido, en_revision, cerrado (409: el cobro por alias está apagado) o problema (todo lo demás).
// La expresión de «¿Hay avisos?» (construir.mjs, EXPRESION_AVISO_ALIAS) repite esta decisión para saber si hay que avisar; una prueba las compara.
function aaResultadoPedir(resp) {
  const c = cbCuerpoDe(resp);
  const b = c.cuerpo;
  if (c.codigo === 200) {
    if (b.estado === 'ok') return { tipo: 'ok' };
    if (b.estado === 'vencido') return { tipo: 'vencido' };
    if (b.estado === 'en_revision') return { tipo: 'en_revision' };
    if (b.estado === 'abierto') {
      const vence = typeof b.venceEn === 'string' ? Date.parse(b.venceEn) : NaN;
      if (typeof b.alias === 'string' && AA_ALIAS_RE.test(b.alias) && Number.isSafeInteger(b.montoCentavos) && b.montoCentavos > 0 && b.montoCentavos % 100 === 0 && Number.isFinite(vence)) {
        // El titular y el enlace de pago (opcionales; los devuelve el servidor, DATO NO CONFIABLE): el titular solo letras, espacios, punto, apóstrofo y guion (3 a 60), sin un punto seguido de letra; el enlace solo https (`cwUrlValida`).
        const titular = typeof b.titular === 'string' ? b.titular.trim() : '';
        return { tipo: 'abierto', alias: b.alias, montoCentavos: b.montoCentavos, venceMs: vence, titular: /^[\p{L} .'-]{3,60}$/u.test(titular) && !/\.\p{L}/u.test(titular) ? titular : '', enlace: cwUrlValida(b.enlace) };
      }
    }
    return { tipo: 'problema' };
  }
  if (c.codigo === 409 && b.error === 'cerrado') return { tipo: 'cerrado' };
  return { tipo: 'problema' };
}
// La respuesta de `cotejarAliasArs`: { codigo, montoLeidoCentavos }. Solo un 200 con un código de la lista; lo demás (409, 400, caída, cuerpo ilegible) es `sin_cotejo`.
function aaResultadoCotejo(resp) {
  const c = cbCuerpoDe(resp);
  const cod = c.cuerpo.codigo;
  if (c.codigo !== 200 || typeof cod !== 'string' || AA_CODIGOS_COTEJO.indexOf(cod) < 0) return { codigo: 'sin_cotejo', montoLeidoCentavos: null };
  const m = c.cuerpo.montoLeidoCentavos;
  return { codigo: cod, montoLeidoCentavos: cod === 'monto_distinto' && Number.isSafeInteger(m) && m > 0 ? m : null };
}

// El comprobante de Argentina, tal como lo lee el modelo: se suman `alias` y `operacion` a los seis campos de `cbLectura`, que NO se toca (la leen otros clientes). Solo claves propias, texto corto, sin controles.
// Sin `alias`, se usa `cuentaDestino`; el servidor compara el alias EXACTO, así que un destino que no es el alias da `alias_distinto`, nunca un `ok` falso.
function aaLectura(respGemini) {
  const objeto = cbObjetoUnico(cbTextoDeGemini(respGemini)) || {};
  const base = cbLectura(respGemini);
  const alias = cbCampoLeido(objeto, 'alias', 60);
  return {
    legible: base.legible,
    leido: {
      monto: base.leido.monto,
      alias: String(alias) !== '' ? alias : base.leido.cuentaDestino,
      fecha: base.leido.fecha,
      hora: base.leido.hora,
      operacion: cbCampoLeido(objeto, 'operacion', 60),
    },
  };
}

// La fábrica con las dependencias: `d = { frase(clave, valores), monto(centavos, moneda), textoDeAlias(o, usted) }`. Devuelve DECISIONES PURAS; ninguna llama a la derivación (devuelven `{ tipo: 'derivar', motivo, extras }`).
function aaCrear(d) {
  if (d === null || typeof d !== 'object' || typeof d.frase !== 'function' || typeof d.monto !== 'function' || typeof d.textoDeAlias !== 'function') throw new Error('aaCrear: faltan frase, monto o textoDeAlias en d');
  const derivar = function (motivo, extras) { return { tipo: 'derivar', motivo: motivo, extras: extras }; };

  // «pagar» en Argentina con un pedido anotado. `e = { pedidoId, from, aliasPedir, ahora, usted }`; `aliasPedir` es `undefined` ANTES de la llamada al servidor y la respuesta cruda después.
  // Salidas: derivar { motivo, extras }, alias_pedir { servidor, avisoMotivo, avisoSi, cancelarCobro }, alias_texto { texto, patch, avisoSi } y alias_cerrado { avisoSi }.
  function decidirPedido(e) {
    if (e === null || typeof e !== 'object') throw new Error('decidirPedido: e debe ser un objeto');
    const cuerpo = aaCuerpoPedir(e.pedidoId, e.from);
    if (!cuerpo) return derivar('alias_problema', { patch: { aliasEstado: 'fin' } });
    // Antes de la llamada: se pide, y el aviso queda planeado SOLO para las salidas que transfieren (`avisoSi`).
    if (e.aliasPedir === undefined) return { tipo: 'alias_pedir', avisoMotivo: 'alias_problema', avisoSi: 'pedir_fallo', servidor: { ruta: 'pedirAliasArs', cuerpo: cuerpo }, cancelarCobro: false };
    const r = aaResultadoPedir(e.aliasPedir);
    const fin = { aliasEstado: 'fin' };
    if (r.tipo === 'abierto') {
      if (typeof e.ahora !== 'number' || !Number.isFinite(e.ahora)) throw new Error('decidirPedido: falta la hora actual (ahora) para calcular los minutos');
      const minutos = Math.max(1, Math.min(30, Math.ceil((r.venceMs - e.ahora) / 60000)));
      const texto = d.textoDeAlias({ monto: d.monto(r.montoCentavos, 'ARS'), alias: r.alias, titular: r.titular, enlace: r.enlace, minutos: minutos }, e.usted === true);
      return { tipo: 'alias_texto', texto: texto, aviso: null, avisoSi: 'pedir_fallo', patch: { aliasEstado: 'abierto', aliasVenceMs: r.venceMs, aliasMontoCent: r.montoCentavos, aliasAr: r.alias } };
    }
    if (r.tipo === 'ok') return { tipo: 'alias_texto', texto: d.frase('aliasCoincide', {}), aviso: null, avisoSi: 'pedir_fallo', patch: fin };
    if (r.tipo === 'cerrado') return { tipo: 'alias_cerrado', aviso: null, avisoSi: 'pedir_fallo' };
    if (r.tipo === 'vencido') return derivar('alias_vencido', { avisoSi: 'pedir_fallo', patch: fin });
    if (r.tipo === 'en_revision') return derivar('alias_en_revision', { avisoSi: 'pedir_fallo', patch: fin });
    return derivar('alias_problema', { avisoSi: 'pedir_fallo', patch: fin });
  }

  // El comprobante ya cotejado por el servidor. `e = { respCotejo, aliasMontoCent, aliasAr, ahora }`; `respCotejo` es la respuesta cruda, o `null` si el nodo del cotejo no corrió (`sin_cotejo`).
  // Salidas: comprobante { aviso: { clave, repetido, motivo } }, comprobante_pedir { resultado, diferencia } y derivar { motivo, extras }.
  function decidirComprobante(e) {
    if (e === null || typeof e !== 'object') throw new Error('decidirComprobante: e debe ser un objeto');
    const r = e.respCotejo === null || e.respCotejo === undefined ? { codigo: 'sin_cotejo', montoLeidoCentavos: null } : aaResultadoCotejo(e.respCotejo);
    const fin = { aliasEstado: 'fin', comprobanteMs: e.ahora };
    const pedido = e.aliasMontoCent > 0 ? d.monto(e.aliasMontoCent, 'ARS') : '';
    if (r.codigo === 'ok') {
      const motivo = pedido ? d.frase('avisoAliasOk', { PEDIDO: pedido }) : d.frase('avisoAliasOkSinPedido', {});
      // el aviso del pago NO se calla por la ventana de las consultas (`repetido: false`): el servidor ya garantiza que llega una sola vez por cobro
      return { tipo: 'comprobante', resultado: 'cuadra', diferencia: '', totalTexto: pedido, aviso: { clave: 'alias_ok', repetido: false, motivo: motivo }, patch: fin };
    }
    if (r.codigo === 'monto_distinto') {
      let dif;
      if (r.montoLeidoCentavos !== null) {
        const leido = d.monto(r.montoLeidoCentavos, 'ARS');
        dif = pedido ? d.frase('aliasMontoDistintoLeido', { LEIDO: leido, PEDIDO: pedido }) : d.frase('aliasMontoDistintoLeidoSinPedido', { LEIDO: leido });
      } else {
        dif = pedido ? d.frase('aliasMontoDistinto', { PEDIDO: pedido }) : d.frase('aliasMontoDistintoSinPedido', {});
      }
      return { tipo: 'comprobante_pedir', resultado: 'reintentar', diferencia: dif, totalTexto: pedido, aviso: null, patch: {} };
    }
    if (r.codigo === 'alias_distinto') {
      const dif = e.aliasAr ? d.frase('aliasNoMuestraAlias', { ALIAS: String(e.aliasAr) }) : d.frase('aliasNoMuestraAliasSinAlias', {});
      return { tipo: 'comprobante_pedir', resultado: 'reintentar', diferencia: dif, totalTexto: pedido, aviso: null, patch: {} };
    }
    if (r.codigo === 'ilegible') return { tipo: 'comprobante_pedir', resultado: 'ilegible', diferencia: '', totalTexto: pedido, aviso: null, patch: {} };
    if (r.codigo === 'repetido') return derivar('comprobante_ya_visto', { patch: {} });
    if (r.codigo === 'vencido') return derivar('alias_vencido', { patch: fin });
    if (r.codigo === 'en_revision') return derivar('alias_en_revision', { patch: fin });
    return derivar('comprobante_sin_cotejo', { patch: fin });
  }

  return { decidirPedido: decidirPedido, decidirComprobante: decidirComprobante };
}
