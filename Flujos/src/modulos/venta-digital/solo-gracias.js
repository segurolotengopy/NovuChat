// ¿El mensaje (normalizado) es SOLO un «gracias»? Lo usan `atajos-de-turno.js` y «Decidir turno» de la venta digital. Se pega antes de quien lo usa.
const AT_RE_GRACIAS = /^(?:(?:ok|okey|listo|dale|bueno|perfecto|genial|excelente|muchas|mil|muy amable) )*gracias(?: (?:por (?:todo|la info|la informacion|la ayuda|tu ayuda|la atencion|su atencion)|igual|de todos modos|amigo|amiga))*$/;
// ¿El mensaje (normalizado) es SOLO un saludo? Lo usan `texto-libre-del-modelo.js` y `motor.js` para responderlo por código cuando el modelo no contestó.
const VX_RE_SOLO_SALUDO = /^(?:(?:hola|ola|holi|holis|hey|buenas|buenos|buen|dia|dias|tardes|noches|que tal|saludos) ?)+$/;
