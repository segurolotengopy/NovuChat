// =============================================================================
// CORE · TEXTO · PLEGADO PARA COMPARAR (prefijo `pg`): cómo se LEE un texto antes de compararlo con una red de frases prohibidas
// =============================================================================
// Prohibición 3 de CLAUDE.md: un cobro real NUNCA dice «pago acreditado», «pago verificado» ni «recibimos tu pago». Una red de frases que compara el texto
// tal cual se esquiva sin que el cliente note nada: «Pago recibоdo» con una «о» cirílica, «acreditadо», «verifi<U+200B>cado» con un carácter de ancho cero,
// «recibimos tu pagо». Esta pieza es la FUENTE de cómo se pliega un texto para compararlo; el texto que sale nunca se pliega.
//
//   pgPlegar(t)        -> el texto en la forma de comparar:
//                          1. NFKC (ancho completo, ligaduras y formas de compatibilidad a su letra);
//                          2. sin controles C1, sin caracteres de formato (`\p{Cf}`: U+200B a U+200D, U+2060, U+FEFF, U+00AD…) ni ignorables
//                             (`\p{Default_Ignorable_Code_Point}`), y sin los rellenos invisibles de Hangul ni el Braille en blanco;
//                          3. NFD sin marcas (`\p{M}`): los acentos, como siempre;
//                          4. las letras cirílicas, griegas y las versalitas o del AFI que se ven como latinas (ᴀ, ɑ, ɪ…), en mayúscula y minúscula, a su letra latina;
//                          5. minúsculas;
//                          6. si alguna palabra MEZCLA letras latinas con otro alfabeto, se agrega al final la marca `PG_MARCA_MIXTO`.
//   pgAlfabetoMixto(t) -> true si alguna palabra mezcla letras latinas con otro alfabeto (sin contar µ ni Ω, que son unidades).
//
// POR QUÉ LA MARCA (paso 6). Plegar no alcanza: «recibоdo» lleva una «о» cirílica EN LUGAR de una «i» y, plegada, es «recibodo», que ninguna red reconoce,
// pero el cliente la lee como «recibido». El español no mezcla alfabetos dentro de una palabra: una palabra así es un disfraz y el texto entero se rechaza,
// el mismo criterio de `cmAlfabetoMixto` en `filtro-redaccion.js`. La marca es la palabra «acreditado», que rechazan las redes de pago (`CB_PROHIBIDAS`,
// `AV_PROHIBIDAS`, `VM_PROHIBIDAS`, `CR_ACREDITA`), así que cada lugar que ya compara `red.test(canon(texto))` la rechaza sin cambiar su código.
//
// LAS COPIAS. Las formas canónicas de las redes de pago (`cbCanon` de `modulos/venta-digital/cobro.js`, `avCanon` de `core/sin-agente/avisos.js` y de
// `modulos/venta-digital/avisos.js`, y las de la venta mínima) son AUTOSUFICIENTES a propósito (cada librería se prueba sola, sin otra delante).
// No se incluye esta pieza en ellas: cada una lleva la misma tabla y los mismos pasos, y `admin/pruebas/core/plegado.test.ts` exige que la tabla sea
// idéntica, byte a byte, y que cada copia pliegue igual que `pgPlegar` (y niega con los disfraces). Cambiar la tabla aquí obliga a cambiarla en todas.
// Funciones PURAS: sin `require`, red, reloj ni globales de Node; incluibles byte a byte en un nodo Code de n8n (JavaScript). Mensajes por conversación: 0.

// Las letras que se ven como latinas, en paralelo letra por letra (`DE[i]` se lee `A[i]`). Las latinas no están: un texto en español no cambia.
const PG_CONFUSABLES_DE = 'авгекмнопрстухьіјѕԁһӏԛԝүөАВЕКМНОРСТУХІЈЅԀҺӀԚԜҮαβγεηικνορστυχωΑΒΕΖΗΙΚΜΝΟΡΤΥΧıᴀɑɐʙᴄᴅᴇɡɢʜɪɩᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢɛɾʋ';
const PG_CONFUSABLES_A = 'abrekmhonpctyxbijsdhlqwyoabekmhopctyxijsdhlqwyabyenikvopotuxwabezhikmnoptyxiaaabcdegghiijklmnoprstuvwyzerv';
// La marca que se agrega cuando una palabra mezcla alfabetos (ver arriba).
const PG_MARCA_MIXTO = ' acreditado';

function pgSinInvisibles(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFKC').replace(/[\u0080-\u009f]/g, '').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(/[\u115f\u1160\u3164\uffa0\u2800]/g, '');
}
function pgAlfabetoMixto(t) {
  return (pgSinInvisibles(t).replace(/[\u00b5\u03bc\u2126\u03a9]/g, ' ').match(/[\p{L}\p{M}]+/gu) || []).some((w) => /\p{Script=Latin}/u.test(w) && /[^\p{Script=Latin}\p{M}\p{Script=Common}\p{Script=Inherited}]/u.test(w));
}
function pgPlegar(t) {
  const s = pgSinInvisibles(t);
  return s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[\u0131\u0250-\u02af\u0370-\u03ff\u0400-\u052f\u1d00-\u1d2b\ua731]/g, (c) => {
    const i = PG_CONFUSABLES_DE.indexOf(c);
    return i < 0 ? c : PG_CONFUSABLES_A.charAt(i);
  }).toLowerCase() + (pgAlfabetoMixto(s) ? PG_MARCA_MIXTO : '');
}
