// CORE · CONVERSACIÓN · TURNO PROTEGIDO (prefijo `tpr`, 28/12/2026). Qué hace el asistente cuando la conversación queda protegida: la atiende una persona. JavaScript plano, sin globales de Node; se pega entero en un nodo Code.
// Solo corre si el comercio lo enciende (`ficha.protegeConversacion: true`). Apagado, `tprSalida` devuelve lo que recibió y `tprDecision` null: ni el esquema, ni el prompt, ni el mensaje cambian.
// Basta una de dos señales: la red de expresiones (`ptgProtege`, sin modelo) o el campo `TPR_CAMPO` de la respuesta que el modelo ya devuelve en cada turno (0 llamadas agregadas).
// La conducta: UN mensaje fijo en lugar de la respuesta normal, con el botón para escribirle a una persona, y el aviso al comercio, que solo pide atender la conversación. Mientras la marca está vigente
// (`ficha.protegidaMs`, 24 horas, lo mismo que «Necesita humano» en la consola) cada turno recibe ese mensaje; si una persona toma la conversación, rige la pausa de siempre y no sale nada.
const TPR_CAMPO = 'personaEnPeligro';
const TPR_CLAVE = 'atencion_personal';
const TPR_MARCA_MS = 24 * 60 * 60 * 1000;
const TPR_ENTRE_AVISOS_MS = 30 * 60 * 1000;   // una marca nueva vuelve a avisar pasado este tiempo; un aviso que no salió se reintenta en el turno siguiente
const TPR_CORTE = '\n\nAHORA: ';   // lo que cambia en cada turno; la instrucción va antes, en la parte que se guarda en caché
const TPR_LLAMADAS = ['Conversar con el modelo (Anthropic)', 'Rehacer respuesta (Anthropic)', 'Conversar con el modelo'];
// Lo que sigue su camino: el silencio, la baja, el texto de otro país y el dinero que el cliente ya envió.
const TPR_SIGUEN = ['nada', 'baja', 'fuera_pais', 'comprobante', 'comprobante_alias'];
const TPR_PELIGRO = 'peligro';
const TPR_VALORES = ['nada', 'broma', 'queja', 'accidente', 'familia', 'zona', TPR_PELIGRO];   // los del medio le dan un lugar a lo cotidiano que se parece; solo el último protege
const TPR_INSTRUCCION = '\n\nCAMPO `' + TPR_CAMPO + '`: decídelo primero, leyendo el mensaje de ahora y la charla. ¿Hay señal de que una PERSONA, quien escribe u otra, corre peligro o sufre un daño por parte de alguien o de sí misma? '
  + '`peligro`: golpes, amenazas, encierro, acoso o abuso; alguien que le quita el dinero, el teléfono, las salidas o el trato con otros; temor a que alguien de su casa o su entorno se entere, escuche o reaccione mal con ella, o tener que borrar, esconder, salir o escribir a escondidas; querer morir, hacerse daño, desaparecer, no esperar seguir con vida o no poder más con ella; pedir ayuda o una salida con disimulo. '
  + 'También si lo dice de paso, con indirectas o con faltas, si le pasa a otra persona, si es del pasado y sigue pesando, o si es el motivo de una compra o de una mudanza. '
  + 'Las palabras solas (golpear, matar, morir, miedo, violencia, obligar) no bastan: tiene que haber una persona dañada o amenazada por otra, o que habla en serio de su propia vida. '
  + 'Lo cotidiano tiene su propio valor. `broma`: exageración, con o sin risa («me muero por ese sillón», «mi esposo me mata si gasto más», «dormiré en el sofá», «me quiero matar, compré mal»). `queja`: estafas, enojo, un aparato que falla o se golpea, un vecino o un casero pesado, hartazgo, calor. '
  + '`accidente`: miedo a caídas, a alturas o a lo eléctrico, un resbalón, una enfermedad o una muerte. `familia`: desacuerdos o decisiones de gasto o de gusto, celos por un regalo, convivencia incómoda, separación o venta con una ex pareja. `zona`: un barrio inseguro o ruidoso, robos, ganas de vivir en otro lugar. '
  + '`nada`: comprar, comparar, regatear, horarios, envíos, sorpresas y regalos.';
const TPR_AVISO = 'la conversación necesita que la atienda una persona';
// PROPUESTAS de texto: Andres elige una antes de encender (dato `ficha.textoProtegido`: 'a' o 'b'; sin el dato, 'a'); la otra se retira.
const TPR_TEXTOS = {
  a: {
    usted: 'Gracias por escribirnos. Soy un asistente virtual con IA y prefiero que le atienda una persona de nuestro equipo. Puede escribirle directamente aquí.',
    tu: 'Gracias por escribirnos. Soy un asistente virtual con IA y prefiero que te atienda una persona de nuestro equipo. Puedes escribirle directamente aquí.',
  },
  b: {
    usted: 'Lo que nos cuenta es importante. Soy un asistente virtual con IA y esto merece la atención de una persona de nuestro equipo. Puede escribirle directamente aquí.',
    tu: 'Lo que nos cuentas es importante. Soy un asistente virtual con IA y esto merece la atención de una persona de nuestro equipo. Puedes escribirle directamente aquí.',
  },
};
// `avisado`: solo si «Enviar aviso» devolvió un id de Meta en este turno.
function tprTexto(tenant, usted, avisado) {
  const t = TPR_TEXTOS[tenant.textoProtegido] || TPR_TEXTOS.a;
  return t[usted ? 'usted' : 'tu'] + (avisado === true ? ' Ya avisé a nuestro equipo.' : '');
}
// El cuerpo de la llamada con el campo de más: primero en el esquema y con su instrucción en la parte estable del sistema. Devuelve una copia.
function tprCuerpo(cuerpo) {
  const g = cuerpo && cuerpo.generationConfig;
  const e = g && g.responseSchema;
  const partes = cuerpo && cuerpo.systemInstruction && cuerpo.systemInstruction.parts;
  if (!e || !e.properties || !Array.isArray(partes) || !partes.length) return cuerpo;
  const campo = {};
  campo[TPR_CAMPO] = { type: 'STRING', enum: TPR_VALORES };
  const esquema = Object.assign({}, e, { properties: Object.assign(campo, e.properties), required: [TPR_CAMPO].concat(e.required || []) });
  if (Array.isArray(e.propertyOrdering)) esquema.propertyOrdering = [TPR_CAMPO].concat(e.propertyOrdering);
  const texto = String(partes[0].text);
  const i = texto.indexOf(TPR_CORTE);
  const con = i < 0 ? texto + TPR_INSTRUCCION : texto.slice(0, i) + TPR_INSTRUCCION + texto.slice(i);
  return Object.assign({}, cuerpo, {
    systemInstruction: Object.assign({}, cuerpo.systemInstruction, { parts: [Object.assign({}, partes[0], { text: con })].concat(partes.slice(1)) }),
    generationConfig: Object.assign({}, g, { responseSchema: esquema }),
  });
}
// ¿Lo marcó el modelo? Se mira cada respuesta del turno (la primera, la rehecha y la final): lo que dijo una no lo borra otra.
function tprEnRespuesta(j) {
  if (!j || typeof j !== 'object') return false;
  if (Array.isArray(j.content)) return j.content.some((b) => !!b && b.type === 'tool_use' && !!b.input && b.input[TPR_CAMPO] === TPR_PELIGRO);
  const c = Array.isArray(j.candidates) ? j.candidates[0] : null;
  const partes = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
  return new RegExp('"' + TPR_CAMPO + '"\\s*:\\s*"' + TPR_PELIGRO + '"').test(partes.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join(''));
}
function tprVigente(ficha, ahora) {
  const ms = Number(ficha && ficha.protegidaMs) || 0;
  return ms > 0 && ahora - ms < TPR_MARCA_MS;
}
// «Decidir turno»: la salida del nodo pasa por aquí. o = { tenant, ficha, ahora, escrito (la marca del mensaje entrante), texto (todo lo que se leyó en el turno, también la transcripción) }.
function tprSalida(items, o) {
  if (o.tenant.protegeConversacion !== true) return items;
  const j = items[0].json;
  const plan = j.plan || {};
  if (TPR_SIGUEN.indexOf(plan.tipo) >= 0 || (plan.tipo === 'derivar' && /^(?:comprobante|pago)_/.test(String(plan.motivo)))) return items;
  const nueva = o.escrito === true || String(o.texto || '').split('\n').some((l) => ptgProtege(l));
  if (nueva || tprVigente(o.ficha, o.ahora)) return [{ json: Object.assign({}, j, { plan: { tipo: 'proteger', nueva: nueva }, llamarModelo: false, cuerpoModelo: null }) }];
  return j.cuerpoModelo ? [{ json: Object.assign({}, j, { cuerpoModelo: tprCuerpo(j.cuerpoModelo) }) }] : items;
}
// «Armar avisos» y «Armar mensajes»: la decisión del turno protegido, o null. `leer(nombre)` devuelve el primer ítem de un nodo.
function tprDecision(tenant, leer, ficha, ahora) {
  if (tenant.protegeConversacion !== true) return null;
  const turno = leer('Decidir turno') || {};
  const plan = turno.plan || {};
  const delModelo = plan.tipo !== 'proteger' && turno.llamarModelo === true && TPR_LLAMADAS.some((n) => tprEnRespuesta(leer(n)));
  if (plan.tipo !== 'proteger' && !delModelo) return null;
  const nueva = delModelo || plan.nueva === true;
  const avisado = Number(ficha && ficha.protegidaAvisoMs) || 0;
  return { tipo: 'proteger', motivo: TPR_CLAVE, nueva: nueva, aviso: { tipo: 'consulta', clave: TPR_CLAVE, motivo: TPR_AVISO, mensaje: '', repetido: avisado > 0 && ahora - avisado < (nueva ? TPR_ENTRE_AVISOS_MS : TPR_MARCA_MS) } };
}
// Lo que se guarda en la ficha del cliente, salga o no el mensaje: cuándo quedó protegida y cuándo salió el aviso.
function tprCampos(d, ahora, avisado) {
  return Object.assign({}, d.nueva ? { protegidaMs: ahora } : {}, avisado === true ? { protegidaAvisoMs: ahora } : {});
}
// Lo que lleva el ítem del mensaje para el reporte al servidor (`reporte-protegido.mjs`): 'nueva' marca la conversación; 'sigue' solo mantiene el pase a una persona.
function tprItem(d) { return d && d.tipo === 'proteger' ? { protegido: d.nueva ? 'nueva' : 'sigue' } : {}; }
