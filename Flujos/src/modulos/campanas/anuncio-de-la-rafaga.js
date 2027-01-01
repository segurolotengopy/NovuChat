// =============================================================================
// EL ANUNCIO DENTRO DE UNA RÁFAGA (prefijo `fa`), PURA
// =============================================================================
// Quien llega desde un anuncio y manda dos textos seguidos: el primero calla por la ráfaga y su `referral` no está en
// el turno que responde. El servidor devuelve el `adId` en el fragmento de ese primer texto; acá se recupera para pedir
// la ficha. Autosuficiente, sin red, sin configuración y sin globales de Node; se pega junto a `ficha-del-anuncio.js`.

// `entrada` es la salida de «Normalizar entrada», `agrupado` la de «Agrupar ráfaga» y `consulta` la de «Consultar ráfaga».
// Solo vale un `adId` de 8 a 20 dígitos (lo que pide la ficha): uno más largo no tapa a uno válido anterior.
// Con `referral` propio, o sin un `adId` en el grupo, o ante datos mal formados, devuelve `entrada`. Nunca lanza.
function faEntradaDelGrupo(entrada, agrupado, consulta) {
  try {
    if (!entrada || typeof entrada !== 'object' || entrada.anuncio === true) return entrada;
    var ids = agrupado.rafaga.ids;
    var fragmentos = consulta.rafaga.fragmentos;
    if (Object.prototype.toString.call(ids) !== '[object Array]' || Object.prototype.toString.call(fragmentos) !== '[object Array]') return entrada;
    for (var i = fragmentos.length - 1; i >= 0; i--) {
      var f = fragmentos[i];
      if (f && typeof f.adId === 'string' && /^[0-9]{8,20}$/.test(f.adId) && f.idMeta && ids.indexOf(f.idMeta) !== -1) {
        return Object.assign({}, entrada, { anuncio: true, anuncioId: f.adId, anuncioTitular: '', anuncioCuerpo: '' });
      }
    }
    return entrada;
  } catch (e) {
    return entrada;
  }
}
