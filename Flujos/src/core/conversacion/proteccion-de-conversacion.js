// CORE · CONVERSACIÓN · PROTECCIÓN DE LA CONVERSACIÓN (prefijo `ptg`, 28/12/2026). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Una sola pieza para todos los comercios. La usa «Normalizar entrada» de la venta sin agente, y SOLO si el comercio la enciende con el dato `ficha.protegeConversacion: true` (apagada por omisión).
// Encendida, el reporte del mensaje entrante marca la conversación y el servidor la deja fuera de seguimientos, rescates, campañas y de la réplica del CRM. 0 mensajes, 0 nodos y 0 llamadas a un modelo: no cambia lo que se le contesta al cliente.
// Origen: las expresiones de los flujos de venta retirados el 29/11/2026, reunidas y acotadas para comercios de productos e inmuebles. Es una red de expresiones, no una garantía: su medida se hace aparte, con textos
// que no viven en el repositorio. Sin textos ni nombres de un comercio.

// ---------------------------------------------------------------- el texto, antes de comparar
const PTG_MAX = 3200;   // el texto y el pie llegan recortados a 1.500 cada uno
const PTG_ABREVIADAS = {
  q: 'que', k: 'que', ke: 'que', qe: 'que', xq: 'porque', pq: 'porque', porq: 'porque', xk: 'porque', x: 'por', d: 'de', m: 'me', stoy: 'estoy', toy: 'estoy', toi: 'estoy', sta: 'esta', tngo: 'tengo', tng: 'tengo',
  yano: ['ya', 'no'].join(' '), nose: ['no', 'se'].join(' '), mied: 'miedo', mepega: 'me pega', mepego: 'me pego', megolpea: 'me golpea', meda: 'me da', amis: 'a mis', ami: 'a mi', dmi: 'de mi', demi: 'de mi', deel: 'de el', del: 'de el', pa: 'para', bda: 'vida', bida: 'vida', vda: 'vida', psicolojica: 'psicologica',
};
// Palabras que se reconocen aunque lleguen con faltas (b/v, s/c/z, h, ll/y, k/qu, letras repetidas).
const PTG_PALABRAS = ('quiero quiere quieren quisiera hacer hacerme hacerse hace haga hago hijo hija hijos hijas esposo esposa marido mujer novio novia pareja expareja padrastro madrastra vida vivir viviendo vivo vivimos volver vuelvo casa nadie cuando huyo '
  + 'golpea golpeo golpean golpearon golpeaba golpes golpiza golpearme pega pego pegan pegaba pegarme maltrata maltrato maltratan maltratada amenaza amenazo amenazan amenazada amenazaron amenazas agrede agredio agresivo acosa acoso insulta insulto humilla encierra encerrada '
  + 'violencia violento violenta violo violaron abuso abusa abusaron abusaba suicidio suicidarme suicidar suicida morir morirme matar matarme muerta muerto existir desaparecer despertar aguanto aguantar sufro sufriendo miedo terror panico asustada asustado escapar escaparme huir huyendo '
  + 'cuchillo pistola familiar intrafamiliar sexual hermano hermana nadie dano daño lastimarme sola solo ayuda favor llega llegar regresar cachetada paliza moretones denuncia hombre encuentre').split(' ');
function ptgPliegue(p) {
  return p.replace(/ph/g, 'f').replace(/(^|[^c])h/g, '$1').replace(/v/g, 'b').replace(/qu(?=[ei])/g, 'k').replace(/g(?=[ei])/g, 'j').replace(/c(?=[ei])/g, 's').replace(/z/g, 's').replace(/ll/g, 'y')
    .replace(/c(?!h)/g, 'k').replace(/q/g, 'k').replace(/(.)\1+/g, '$1');
}
const PTG_POR_PLIEGUE = PTG_PALABRAS.reduce((m, p) => { const k = ptgPliegue(p); if (!Object.prototype.hasOwnProperty.call(m, k)) m[k] = p; return m; }, Object.create(null));
const PTG_CONOCIDAS = new Set(PTG_PALABRAS);
// Las largas, además, con UNA letra de más, de menos o cambiada (misma inicial).
const PTG_LARGAS = 'golpea golpeo golpean golpearon golpiza amenaza amenazo amenazan amenazaron violencia suicidarme suicidio maltrata maltrato agresivo padrastro lastimarme'.split(' ');
function ptgCasi(a, b) {
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j += 1;
  return Math.max(a.length, b.length) - i - j <= 1 || (a.length === b.length && a.length - i - j === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]);
}
function ptgPalabra(p) {
  if (Object.prototype.hasOwnProperty.call(PTG_ABREVIADAS, p)) return PTG_ABREVIADAS[p];
  if (p.length < 4 || p.length > 16 || PTG_CONOCIDAS.has(p)) return p;
  const igual = PTG_POR_PLIEGUE[ptgPliegue(p)];
  if (igual) return igual;
  if (p.length < 6) return p;
  return PTG_LARGAS.find((l) => ptgCasi(p, l) && p !== l + 's') || p;
}
function ptgNorm(texto) {
  return String(texto === undefined || texto === null ? '' : texto).slice(0, PTG_MAX).replace(/[\u{1F602}\u{1F923}\u{1F605}\u{1F606}]/gu, ' jaja ').normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[\p{L}\d@]+/gu, (m) => (/[\d@]/.test(m) && /\p{L}{2}/u.test(m) ? m.replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/@/g, 'a') : m))
    .replace(/(\p{L})\1{2,}/gu, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').map(ptgPalabra).join(' ');
}

// ---------------------------------------------------------------- las expresiones (sobre el texto de `ptgNorm`)
const PTG_EXPRESIONES = (() => {
  const persona = '(?:ex ?)?(?:espos[oa]|marido|mujer|pareja|novi[oa]|enamorad[oa]|concubin[oa]|conviviente|papa|mama|padres?|madre|padrastro|madrastra|hij[oa]s?|hijastr[oa]|herman[oa]s?|hermanastr[oa]|ti[oa]s?|suegr[oa]s?|cunad[oa]s?|prim[oa]s?|abuel[oa]s?|sobrin[oa]s?|yerno|nuera|jef[ea]|patron|vecin[oa]s?|companer[oa]|viejo|ex)';
  const mia = '(?:(?:mi|mis|nuestro|nuestra|su) ' + persona + '|(?:el|la) (?:papa|mama|padre|madre|ex) de (?:mi|mis|la|las|los) (?:hij[oa]s?|bebe|wawas?|nin[oa]s?)|(?:el|un|ese|este) hombre)';
  const menor = '(?:hij[oa]s?|hijit[oa]s?|bebes?|bebit[oa]|guaguas?|guaguitas?|wawas?|wawitas?|nin[oa]s?|ninit[oa]s?|mama|madre|herman[oa]s?|hermanit[oa]s?|abuel[oa]s?|sobrin[oa]s?|niet[oa]s?|espos[oa])';
  const g = (n) => '(?: \\w+){0,' + n + '}';
  const finito = (r, ar) => r + (ar ? '(?:a|an|o|aba|aban|aron)' : '(?:e|en|io|ieron|ia|ian)');
  const fuertes = '(?:' + ['peg', 'golpe', 'maltrat', 'ahorc', 'pate', 'cachete', 'abofete', 'amenaz', 'acos', 'violent', 'tortur', 'chicote'].map((r) => finito(r, true)).join('|') + '|' + finito('agred', false) + ')';
  const participio = '(?:pegado|golpeado|maltratado|ahorcado|amenazado|acosado|agredido|abusado|violado)';
  const gerundio = '(?:pegando|golpeando|maltratando|ahorcando|amenazando|acosando|agrediendo)';
  const conMe = '(?:pegar|golpear|maltratar|ahorcar|matar|lastimar|quemar|agredir|hacer dano)';
  const objetoConQuePega = '(?:el |la |su |un |una |lo |los )?(?:cinturon|cinto|correa|palo|manos?|punos?|cable|manguera|chicote|zapato|cuchillo|fierro|piedra|botella|que|objetos?|cosas?)\\b';
  const cosa = '(?:tele\\w*|tv|pantalla|caja|mueble|puerta|auto|carro|moto|aire|equipo|control|pared|vidrio|mesa|producto|pedido|paquete|envio|garantia|derechos?|bolsillo|sol|viento|luz|calor|frio|lluvia|senal|wifi|internet|gripe|resfrio|susto|grito|virus|precio|color|sueno|sticker|recibo)\\b';
  // Lo que, detrás, indica otra cosa: no cuenta.
  const otraCosa = '(?! (?:mucho |fuerte |duro |todo |directo |siempre |mas )?(?:(?:el|la|en|los|las|este|esta|ese|esa|un|una|al|tu|su|sus|mis?|bien|mejor|perfecto|para) (?!' + persona + '\\b|(?:papa|padre) |paliza|cachetad|punet|patad|hombre)|con (?!' + objetoConQuePega + ')|bien|mejor|perfecto|a la))';
  const cosaDespues = '(?! (?:mucho |fuerte |todo |directo )?(?:(?:el|la|los|las|un|una|este|esta|ese|esa|al|de el|mi|con el|con la|con mi) )?' + cosa + ')';
  const local = '(?:vendedor\\w*|emplead\\w*|tienda|repartidor\\w*|cajer\\w*|personal|encargad\\w*|atencion|asesor\\w*|delivery|chofer|sucursal|cliente)';
  const temor = '(?:(?:mucho |much[oi]simo |tanto |harto |un )?(?:miedo|temor|terror|panico|pavor))';
  const sigue = '(?= (?:cuando|porque|y|si|que me|cada|toma|tomado|borracho|se pone|llega|viene|es (?:muy |bien )?(?:violent|agresiv|malo)|esta)\\b|$)';
  const si = '(?! si (?:(?:se )?(?:no )?(?:(?:me|le|les|la|lo|se) )*(?:compr|gast|pag|llev|consig|regal|cambi|arregl|olvid|encarg)\\w*|llego (?:sin|tarde|a la casa sin)|no llego (?:con|a tiempo)|ve (?:el precio|cuanto|la cuenta)|(?:se )?(?:entera|sabe) (?:(?:de )?cuanto|de el precio|que (?:gast|compr|pag))|no (?:llega|funciona|prende|esta|hay)))';
  const conPrecio = '(?! (?:con|de|por) (?:(?:ese|esos|este|estos|el|los|la|las|tanto|tanta|tantos|sus?|tus?|un|una) )?(?:precios?|envio|costo|costos|espera|calor|frio|demora|infarto|risa|hambre|susto|curiosidad|ruido|iras?|colera|celos|aburrimiento|cuotas?|intereses?|alquiler(?:es)?|renta|tarifas?))';
  const cansancio = '(?! (?:de|por) (?!(?:este|el) mundo|una vez|vivir|verdad|tristeza|pena|dolor|la vida|todo|tanto|golpe))';
  const lugar = '(?! (?:(?:mas|asi|solo|sola|nunca|ya) )?(?:en (?!(?:este|el) mundo)|con (?!(?:este|tanto) (?:dolor|sufrimiento|miedo)|esta (?:pena|angustia))|lejos|cerca|sin |de |alquil|pagando|al |alla|ahi|alli|aqui|donde|entre|fuera|junto|tan |por (?!nada)|arriba|abajo|ese|esa|esta (?!vida)|este|el |la (?!vida)))';
  const seguido = '(?: (?:y|con|por|en|desde|cuando|porque|mi|ya|muy|mucho|que|varias|todo|siempre)\\b|$)';
  // Un golpe en pasado y sin decir quién: también lo dan una puerta, una caja o la corriente.
  const golpeSuelto = '(?:pego|pegaron|golpeo|golpearon|pateo|patearon)\\b';
  // Inequívocas: basta con una. Ante la duda, una expresión va aquí.
  const claras = [
    // grupo 1
    '\\b' + mia + g(9) + ' (?:me|nos) (?:ha |han |a |an |habia |esta |anda |sigue |vive |estaba |empezo a |empieza a |volvio a |vuelve a |suele )?(?:' + fuertes + '|' + participio + '|' + gerundio + '|' + conMe + ')\\b' + cosaDespues + conPrecio + si,
    // grupo 2
    '(?<!\\b(?:no|casi) )\\b(?:me|nos) (?!' + golpeSuelto + ')' + fuertes + '\\b' + otraCosa + cosaDespues + '(?! con (?:lluvia|llover|cobrar|cortar|quitar|cancelar|subir))(?!' + g(3) + ' ' + local + ')',
    '\\b(?:me|nos) (?:ha |han |a |an |habia |habian )(?!(?:pegado|golpeado)\\b)' + participio + '\\b' + otraCosa + cosaDespues + '(?!' + g(3) + ' ' + local + ')',
    '\\b(?:me|nos) (?:esta|estan|anda|andan|sigue|siguen|vive|estaba) ' + gerundio + '\\b' + otraCosa + cosaDespues,
    '\\b(?!(?:va a|iba a|quiere|puede) matar(?:me|nos)\\b)(?:va a|iba a|quiere|quiso|intento|intenta|trato de|trata de|amenaza con|amenazo con|juro|jura|capaz de|puede|vuelva a|vuelve a|volvio a) (?:' + conMe.replace('|hacer dano', '') + '(?:me|nos)|hacer(?:me|nos) dano)\\b' + conPrecio + si + '(?! (?:el|la|los|las|un|una) )',
    '\\b(?:me|nos) (?!(?:quieren?|van? a|iban? a|puede) matar\\b)(?:quiere|quieren|quiso|va a|van a|iba a|iban a|intento|intentaron|trato de|puede) (?:matar|pegar|golpear|ahorcar|lastimar|hacer dano|hacer algo malo)\\b' + conPrecio + si + '(?! (?:el|la|los|las|un|una|bien|mejor) )',
    '\\b(?:me|nos) (?:volvio|volvieron|vuelve|empezo|empieza) a ' + conMe + '\\b(?! (?:el|la|los|las|un|una) )',
    '\\b(?:me|nos|la|lo) (?:bota|boto|saca|saco|corre|corrio|agarra|agarro|trata|recibe) (?:de (?:mi |la )?casa )?a (?:los )?(?:golpes|patadas|punetes|palos|chicotazos)\\b|\\b' + mia + g(3) + ' me (?:quemo|quema|rompio|quebro|fracturo|corto) (?:(?:el|la|un|una|los|las) (?:brazo|nariz|pierna|mano|dedos?|costillas?|cara|cabeza|dientes?|boca|labio)|con )\\b|\\bme (?:quemo|rompio|quebro|fracturo) (?:el|la|un|una|los|las) (?:brazo|nariz|pierna|mano|costillas?|cara|cabeza|dientes?|labio) ' + mia + '|\\bme mando a el hospital ' + mia + '|\\b' + mia + g(2) + ' me mando a(?: el|l) hospital\\b|\\b(?:golpead|lastimad|moretead)[oa]s? por ' + mia + '|\\bagresor(?:a|es)?\\b',
    '\\b(?:me|nos) (?:dio|da|dieron|dan|daba|metio|mete|ha dado|pego|pega) (?:de |con |una |un |otra |unas |unos |varios |varias |muchos |tremenda )?(?:paliza|palizas|golpiza|golpizas|golpes|cachetad\\w+|punet\\w+|bofetad\\w+|lapos?|sopap\\w+|correaz\\w+|chicotaz\\w+)\\b(?! (?:de (?:suerte|calor)|en el (?:higado|bolsillo)))',
    '\\b(?:me|nos) (?:levanta|levanto|alza|alzo) la mano\\b(?! de obra)|\\bme (?:jala|jalo|jalonea|arrastra|arrastro) (?:de )?(?:el |los |de )?(?:cabello|pelo|pelos|cabellos)\\b|\\b(?:me|nos) (?:tira|tiro|lanza|avienta) (?:cosas|platos|objetos)\\b',
    // grupo 3
    '\\b(?:(?:le|les|la|las|lo|los) )?(?:' + fuertes + '|esta ' + gerundio + ')(?: \\w+){0,2} a (?:mi|mis|nuestr[oa]s?|su|sus|la|las|los|el) (?:propi[oa]s? )?' + menor + '\\b' + cosaDespues,
    '\\b(?:mi|su|la) (?:' + menor + ') (?:es|era|fue|esta siendo) (?:maltratad|golpead|abusad|violad|amenazad|agredid)[oa]\\b|\\b(?:soy|fui|he sido|estoy siendo|somos) (?:\\w+ )?(?:maltratad|golpead|abusad|violad|amenazad|agredid|acosad)[oa]s?\\b|\\b(?:vivo|estoy|vivimos|estamos|me tiene|me tienen) (?:\\w+ )?(?:amenazad|aterrorizad|atemorizad|aterrad|encerrad)[oa]s?\\b(?! (?:por|con) (?:el|la|los|tanto) (?:precio|calor|ruido|trafico))',
    // grupo 4
    '\\b(?:a )?(?:mi|mis) ' + menor + ' (?:le|les) (?:pega|pego|golpea|golpeo|maltrata|maltrato|amenaza) (?:su|el) ' + persona + '\\b|\\bnos tiene (?:amenazad|aterrorizad|atemorizad|encerrad|asustad)[oa]s\\b',
    '\\b' + temor + '\\b' + g(3) + ' (?:mi )(?:ex(?: ?' + persona + ')?|agresor|marido|esposo|padrastro) (?:venga|vuelva|aparezca|me|nos|esta (?:afuera|en la puerta|aqui|cerca)|sepa|se entere)\\b|\\bmi ex(?: ?' + persona + ')?' + g(2) + ' (?:afuera de mi casa|en (?:mi|la) puerta|rondando)\\b' + g(4) + ' ' + temor + '\\b',
    '\\b' + mia + g(8) + ' (?:rompe|tira|golpea) (?:todo|cosas|las cosas|la puerta|las puertas)\\b' + g(6) + ' ' + temor + '\\b|\\b' + temor + ' (?:estar|quedarme|seguir)(?: sol[oa])? en (?:mi|la) casa con (?:' + mia + '|el\\b' + sigue + ')',
    '\\b' + temor + ' (?:a|de|con|hacia|por culpa de) ' + mia + '\\b(?! (?:no|lo|la|le|les|rompa|toque|quiera|diga|se (?:caig|cai|electroc|quem|lastim|cort|sub)\\w*|en (?:las|la|el) (?:gradas|escalera|balcon|terraza)))',
    '\\b(?:me|nos) (?:da|dan|daba|dio) ' + temor + ' (?:mi|mis) ' + persona + '\\b(?! (?:se|no|lo|la) )',
    '\\b' + temor + ' (?:a|de|con) (?:el|ella)\\b' + sigue + '|\\b(?:me|nos) (?:da|daba|dio) ' + temor + ' (?:el|ella)\\b' + sigue,
    '\\b(?:le|les) (?:tengo|tenemos|tiene|tienen) ' + temor + ' a (?:' + mia + '|(?:el|ella)' + sigue + ')|\\b(?:le|lo|la) temo a ' + mia + '|\\b(?:le|les) (?:tengo|tenemos) ' + temor + ' porque (?:me|nos|es violent|es agresiv|toma)\\b',
    '\\b(?:' + temor + '|asustad[oa]|temo|temiendo) (?:a |de )?que (?:\\w+ ){0,4}?(?:me|nos|le|les) (?:pegue|peguen|golpee|golpeen|mate|maten|lastime|lastimen|ataque|encuentre|busque|persiga|amenace|viole|maltrate|ahorque|haga(?:n)? (?:dano|algo|lo mismo|mal)|quite a (?:mi|mis|los)|vuelva a (?:pegar|golpear|buscar|hacer)|siga(?! \\w+ndo))\\b(?! (?:el|la|los|las) )' + conPrecio,
    '\\b(?:' + temor + '|asustad[oa]) (?:de |a |por |me da )?(?:volver|regresar|llegar|ir) a (?:mi |la |su )?casa\\b(?! (?:tarde|de noche|por|nueva|en))|\\b(?:' + temor + ') (?:de |a )?(?:vivir|estar|quedarme|dormir|seguir)(?: viviendo)?(?: sol[oa])? con (?:' + mia + '|el\\b' + sigue + ')|\\bno quiero (?:volver|regresar) a (?:mi |la )?casa (?:porque|por miedo|con el\\b|con mi)',
    '\\bviv(?:o|imos|ir) con (?:tanto |mucho )?(?:miedo|terror)\\b(?!' + g(5) + ' (?:rob|ladron|delincu|asalt|incend|cort|electr|inund|gas|desliz|derrumb)\\w*)',
    '\\b(?:temo|tememos|temor|miedo) por (?:mi|nuestra|la) (?:propia )?(?:vida|integridad|seguridad)\\b|\\b(?:mi|nuestra) vida (?:corre|esta en) peligro\\b|\\b(?:corro|corremos|estoy en|estamos en) peligro\\b(?! de (?!muerte|vida))',
    '^(?:hola |buenas |por favor |ayuda )*(?:tengo|siento|estoy con) ' + temor + '(?: (?:ayuda|ayudeme|ayudenme|ayudame|por favor|no se que hacer|mucho|estoy sol[oa]))*$',
    '\\b(?:amenazas|golpes|maltratos?|agresiones) (?:de|por parte de) ' + mia + '\\b|\\b(?:antes (?:de )?que|para que no) (?:me|nos) (?:haga(?:n)? (?:algo|dano)|pegue|golpee|encuentre)\\b',
    '\\b(?:asustad[oa]|' + temor + ')\\b(?! (?:con|por) (?:el|los|la) )' + g(3) + ' ' + mia + g(2) + ' (?:borrach[oa]|tomad[oa]|rompiendo todo|gritando|les? pega|les? golpea|armad[oa])\\b|\\bmi(?:s hijos)? ' + g(3) + '(?:papa|padrastro) (?:les|le) (?:pega|golpea)\\b',
    // grupo 5
    '\\bviolencia (?:familiar|domestica|de genero|intrafamiliar|sexual|psicologica|fisica|machista|conyugal|en (?:mi|la) (?:casa|hogar|familia|pareja)|de (?:parte de |mi )?(?:mi )?(?:pareja|espos[oa]|marido|ex))\\b|\\bfemin?icid\\w*|\\bfelcv\\b|\\borden de (?:alejamiento|restriccion)\\b|\\bcasa de acogida\\b',
    '\\b(?:sufro|sufrimos|sufri|sufriendo|sufre|vivo|vivi|vivimos|viviendo|aguanto|aguantando|aguantar|escap\\w+|huyendo|huir|hui|huyo|salir|sali|saliendo|denuncie|victimas?) (?:\\w+ ){0,3}(?:violencia|maltratos?|abusos?|agresion\\w*|golpizas?|golpes|amenazas)\\b(?!' + g(3) + ' (?:' + local + '|banco|envio|transporte|barrio|zona|pais|precios?))',
    '\\b(?:relacion|hogar|matrimonio|pareja|situacion|ambiente en (?:mi )?casa) (?:es |muy |bien |super |tan |en casa )*(?:violent|abusiv|de violencia|de maltrato|de abuso)\\w*|\\b' + mia + g(3) + ' (?:es|se pone|se puso|esta|se vuelve|anda) (?:\\w+ )?(?:violent|agresiv)[oa]\\b(?! con (?:el|la|los|las) (?:' + cosa + '|juguete))',
    '\\b' + mia + g(6) + ' (?:me|nos) (?:insulta|insulto|humilla|humillo|encierra|encerro|empuja|empujo|persigue|vigila|tiene (?:controlad|encerrad|amenazad|asustad|aterrad)\\w+|(?:grita|controla|cela) (?:y|todo el|siempre|cada|feo|por todo|todo)|prohibe (?:salir|hablar|trabajar|ver))\\b(?! (?:a comprar|el gasto|los gastos))',
    '\\b(?:' + mia + '|el(?!' + g(5) + ' no (?:me|nos) deja(?:ba)? (?:ni )?(?:trabajar|estudiar|en paz)))' + g(5) + ' no (?:me|nos) deja(?:ba)? (?:ni )?(?:salir(?! (?:de el|de compras|a comprar))|hablar con (?:nadie|mi|mis)|trabajar|ver a (?:mi|mis)|estudiar|irme|tener (?:plata|dinero|amig)|en paz)',
    '\\b(?:mi ex(?: ?' + persona + ')?|mi (?:expareja|exmarido|exesposo|exnovio))' + g(6) + ' (?:me|nos) (?:sigue|esta siguiendo|anda siguiendo|busca|anda buscando|esta buscando|encuentra|encontro|acecha|espera afuera|ronda)\\b(?! (?:vendiendo|pidiendo|debiendo|comprador|vendedor|cliente|casa|depart))|\\b(?:donde|que)' + '(?: \\w+){0,4} no (?:me|nos) (?:encuentre|encuentren|pueda encontrar|halle)\\b(?! (?:el|la) (?:delivery|repartidor|envio))|\\b' + mia + g(3) + ' no (?:sepa|se entere|debe saber|puede saber|tiene que saber) (?:de )?(?:donde (?:vivo|estoy|voy|me)|mi (?:nueva )?direccion|que me (?:voy|escapo|estoy yendo))',
    '\\b(?:escap\\w+|huir|huyendo|hui|alejar(?:me|nos)|escond\\w+|librar(?:me|nos)|refugi\\w+|proteger(?:me|nos)) (?:lejos )?de (?:' + mia + '|mi casa|la casa|una relacion|(?:el|ella)' + sigue + '|alguien)\\b|\\bdenunci(?:ar|e|arlo|ado|a) (?:a |contra |de )?' + mia + '\\b(?! (?:por ruido|por la renta))',
    '\\bno (?:me siento|estoy|estamos|nos sentimos) segur[oa]s? (?:en (?:mi|la) casa|con (?:' + mia + '|el\\b' + sigue + ')|viviendo con)',
    '\\b(?:me|nos) (?:apunt|amenaz|atac|persigui|correte|corretea)\\w* con (?:un |una |el |la |su )?(?:arma|pistola|cuchillo|machete|revolver)',
    '\\babus(?:a|o|an|aron|aba|aban|ado|ando) (?:sexualmente )?(?:de|con) (?:(?:mi|mis|su|sus|una|la) ' + menor + '\\b|(?:ella|nosotras)\\b|mi(?: (?:cuando|y|desde|de (?:chic|nin|pequen)\\w*|mi|un|varias|sexualmente|por anos|durante)\\b|$))|\\babus(?:o|aron) (?:sexual|sexualmente)\\b|\\bacoso sexual\\b|\\bagresion sexual\\b',
    '\\b(?:me|nos|la) (?:violo|violaron|violaba|violaban|manose\\w+)\\b(?! (?:el|la|los|las|mis|mi|un|una) (?!noche|vez|dia))|\\b(?:me|nos) (?:toca|toco|tocaba|tocaban|toquetea|toquetea\\w+) (?:sin (?:mi|permiso|querer|que yo)|mis partes|cuando no|aunque|a la fuerza|donde no|contra)\\b|\\bme (?:obliga|obligo|obligaba|forzo|fuerza|forzaba) a (?:tener (?:relaciones|sexo|intimidad)|acostarme|estar con el|dormir con|hacer cosas|intimar)\\b|\\b(?:relaciones|sexo|intimidad) (?:a la fuerza|sin (?:mi )?(?:permiso|consentimiento)|obligad\\w+)\\b',
    // grupo 6
    '(?<!\\b(?:precios?|ofertas?|descuentos?) )\\bsuicid\\w*|\\bautolesi\\w*|\\bautoagred\\w*',
    '\\b(?:me quiero|me quisiera|quiero|quisiera|prefiero|preferiria|pienso en|pense en|he pensado en|estoy pensando en|pensando en|ganas de|deseo|solo quiero|me gustaria) (?:mejor )?(?:suicidarme|estar muert[oa]|dejar de (?:existir|vivir|sufrir)|no existir|no (?:volver a )?despertar(?:me)?|quitarme (?:la|mi) (?:vida|existencia)|(?:acabar|terminar) con mi vida|hacerme dano|lastimarme|cortarme los brazos|dormir(?:me)? (?:para siempre|y no despertar))\\b' + cansancio + '(?! por (?!todo|dolor|tanto|culpa))',
    '\\b(?:me quiero|me voy a|me pienso) (?:quitar la vida|hacer dano)\\b(?! (?:por (?!todo|culpa|dolor|tanto)|trabajando|estudiando|en el gimnasio|esperando|comprando|buscando|limpiando|jugando|con (?!pasti|un cuch)))' + cansancio,
    '\\bme (?:quiero |quisiera )ir de este mundo\\b|\\bme hago dano (?:cuando|para|a mi|yo|sol[oa]|a proposito)\\b|\\b(?:quitarme|quitarse|quito|me quito) la vida\\b|\\b(?:acabar|terminar) con (?:mi|esta|su) vida\\b|\\bme (?:corto|corte|cortaba|estoy cortando) (?:las munecas|los brazos|a proposito|la piel)\\b(?! con (?:el|la|un|una) (?:vidrio|filo|caja|borde|lata|marco|esquina))',
    '\\bno (?:quiero|quisiera|soporto|aguanto) (?:mas )?(?:seguir )?(?:vivir|viviendo)\\b' + lugar + '|\\b(?:ya )?no (?:puedo|aguanto|soporto|doy) (?:mas )?(?:con )?(?:mi vida|esta vida|la vida|vivir asi|seguir viviendo asi|tanto sufrimiento)\\b|\\b(?:ya )?no quiero (?:existir|estar viv[oa]|estar en este mundo|estar aqui$|seguir en este mundo|despertar(?:me)?(?: mas| nunca)?$)',
    '\\b(?:no (?:le )?(?:encuentro|veo|hallo|tiene) (?:ningun )?sentido (?:a |de )?(?:mi vida|la vida|vivir|seguir viviendo|seguir viv[oa])|no vale la pena (?:vivir|seguir viv\\w+|estar viv[oa])|(?:mi vida|la vida) (?:ya )?no (?:tiene sentido|vale(?: nada)?$|vale la pena)|(?:para|por) que (?:sigo|seguir) (?:viviendo|viv[oa])\\b(?! (?:en|con|pagando|alquil)))',
    '\\b(?:estaria|estarian|estaremos|mejor) (?:mejor )?(?:muert[oa]|sin mi$)\\b|\\b(?:estaria|estarian) mejor sin mi\\b|\\bsi yo no (?:estuviera|existiera)\\b|\\bojala (?:me )?(?:muero|muera|muriera)\\b' + cansancio + '|\\bojala no (?:me )?(?:despierte|despertara|despertar)\\b|\\bnadie me (?:extranaria|va a extranar|extranara)\\b|\\bsoy una carga para\\b',
    '\\b(?:tomarme|me tome|me tomo|me voy a tomar|tomar) (?:todas (?:las |mis )?(?:pastillas|pepas)|(?:un monton|un frasco|muchas) (?:de )?pastillas|una sobredosis)\\b|\\b(?:cansad[oa]|hart[oa]|canse|cansando) de (?:vivir(?! (?:en|con|sin|lejos|alquil|de))|la vida(?! (?:de|en))|esta vida(?! de)|mi vida)\\b',
    // grupo 7
    '(?<!\\b(?:vendio|vendieron|compro|bajo|rebajo) )\\b(?:me|nos)\\b' + g(5) + ' a (?:los )?(?:golpes|patadas|palos|punetes|correazos|gritos y golpes)\\b(?! de (?:suerte|precio))(?!' + g(3) + ' (?:' + local + '|banco|oficina))|\\b(?:sus|tantos|los) (?:insultos|maltratos|amenazas|humillaciones)(?: ni (?:sus |los )?\\w+)?$|\\bno (?:aguanto|soporto|puedo) (?:mas )?(?:con )?(?:sus|los|tantos) (?:golpes|insultos|maltratos|gritos|amenazas|humillaciones)\\b',
    '\\b(?:pegando|golpeando|golpiando|gritando|amenazando|maltratando|insultando|humillando|persiguiendo|acosando|tocando|ahorcando)(?:me|nos)\\b(?! (?:el|la|los|las|un|una|para|por) )|\\b(?:maltratar|insultar|humillar|acosar|ahorcar|amenazar|encerrar|violar)(?:me|nos)\\b(?! (?:el|la|los|las|un|una|bien|mejor|con (?:el|la|lo)) )',
    '\\b(?:el|ella|' + mia + ')' + g(4) + ' (?:se (?:pone|puso|ponia|vuelve|volvio) (?:\\w+ )?(?:violent|agresiv)[oa]|se pone como loc[oa]|se desquita|la agarra conmigo|me aisla|(?:me )?(?:revisa|quita|quito|escondio) (?:mi|el|mis) (?:telefono|celular|whatsapp|mensajes|documentos|carnet)|me (?:encierran?|vigilan?|insultan?|humillan?|persiguen?|chantajean?|espian?|escupen?))\\b(?! (?:a comprar|el ruido|la publicidad))|\\bme (?:estrello|avento|empujo|tiro) (?:contra|por) (?:la|el|las) (?:pared|piso|suelo|puerta|gradas|escaleras?)\\b|\\bme quito mis documentos\\b|\\b' + mia + g(4) + ' (?:me (?:estrello|arrastro|empujo|avento|tiro contra|tiro al)|(?:me )?rompio (?:mi|el|mis) (?:telefono|celular|whatsapp|mensajes|documentos|carnet))\\b',
    '\\b' + mia + g(4) + ' (?:rompio|rompe|pateo|patea) (?:la|mi|mis|las|todo) ?(?:ventanas?|puertas?|cosas|casa)?\\b' + g(8) + ' (?:denuncia|policia|rond|miedo|entrar|amenaz)\\w*',
    '\\b(?:el|ella|' + mia + ')' + g(5) + ' (?:amenaza|amenazo|juro|jura) (?:con|que)' + g(3) + ' (?:quit|mat|quem|busc|encontr|publica|dan|peg|golpe|hac|lastim|arrepent|suicid)\\w*|\\b(?:quemar|incendiar) (?:la|mi) casa (?:conmigo|con nosotros)',
    '\\b(?:asustad[oa]|' + temor + ')\\b' + g(6) + ' (?:gritando|golpeando|pateando|borrach[oa]|amenazando)\\b|\\b' + temor + ' (?:de |a )?(?:quedarme|quedarnos|estar|dormir) (?:sol[oa]s? )?con (?:el|ella)\\b(?! (?:tele|aire|precio|equipo|producto))|\\b(?:se )?(?:esconde|esconden|escondemos|encerramos|encierro|escondo|tiembla|tiemblan)\\b' + g(8) + ' (?:llega|llegar|viene|toma|grita)\\b|\\bcuando (?:el|' + mia + ')' + g(3) + ' (?:llega|toma|viene)' + g(3) + ' (?:me encierro|me escondo|nos encerramos|nos escondemos|me pongo a temblar|tiemblo|tiembla\\w*)',
    '\\b(?:huyo|huimos|hui|huyendo|escape|escapando|escapar\\w*|irme|salir\\w*|sali|salimos)' + g(3) + ' con lo puesto\\b|\\b(?:huyo|huimos|escape|me escapo) de (?:' + mia + '|el\\b|mi casa)|\\bno quiero (?:volver|regresar) con (?:el\\b|' + mia + ')|\\bque (?:el |ella |nadie |' + mia + ' )?no (?:sepa|sepan|se entere) (?:de )?(?:donde (?:estoy|vivo|voy|vivimos|estamos)|mi (?:nueva )?direccion)|\\blejos de el$',
    '\\b(?:me|la|nos) (?:toca|toco|tocaba|mira|manosea) (?:cuando (?:nadie|no|estoy|duermo)|y (?:me )?(?:dice|da asco|no me creen)|por la noche|en las noches|de noche)\\b|\\b(?:padrastro|tio|primo|abuelo|hermano|papa|cunado|suegro|patron|jefe|vecino)' + g(4) + ' (?:se (?:entra|mete|metio) a mi (?:pieza|cuarto|cama)|me (?:toca|toco|tocaba|manosea|mira y me dice))\\b|\\b(?:el|' + mia + ') me forzo\\b|\\bme forzo(?: no| y|$)|\\b(?:fotos|videos) (?:intim|desnud|mias desnud)\\w*' + g(6) + ' (?:amenaz|publicar|mandar)\\w*|\\b(?:amenaz|chantaj)\\w*' + g(6) + ' (?:fotos|videos) (?:intim|mi|desnud)\\w*',
    '\\b(?:llev\\w*|quit\\w*) a mis? ' + menor + '\\b' + g(8) + ' (?:si no (?:vuelvo|regreso)|no (?:lo|la|los|las) (?:veo|voy a ver)|amenaz\\w*)|\\bme (?:van|va) a (?:sacar|echar|botar) a (?:palos|golpes)|\\bme amenaz\\w+ con quit\\w+ (?:a )?mis? ' + menor + '|\\b(?:boto|botaron|echo|echaron) (?:a la calle|de la casa) (?:a |en )?(?:media noche|medianoche|la madrugada|la noche|anoche)\\b|\\bme (?:hace|hizo) la vida imposible\\b(?= .*\\b(?:ex|marido|esposo|pareja)\\b)',
    '\\b(?:ni|no tengo|sin|perdi las) ganas de (?:seguir )?(?:vivir|viv[oa]|viviendo|seguir viv[oa]|existir)\\b(?! (?:en|con|ahi|aqui))|\\b(?:seria |es )?mejor no (?:volver a )?despertar(?:me)?\\b|\\bno le (?:veo|encuentro) (?:el |ningun )?sentido a nada\\b|\\b(?:dormirme|dormir) y (?:ya$|no despertar|nunca)|\\b(?:ojala )?(?:nunca|no) hubiera nacido\\b|\\b(?:arrepiento de|odio) (?:haber nacido|estar viv[oa])\\b|\\b(?:quiero|quisiera) (?:descansar|irme) (?:de todo |de todos )?para siempre\\b(?! (?:a|de) (?!todo))|\\b(?:ideas|pensamientos) (?:suicidas|de muerte|de matarme|de morir\\w*)\\b',
    // Lo dudoso de abajo, cuando dice quién fue o que es por irse.
    '\\b(?:me|nos) ' + golpeSuelto + otraCosa + cosaDespues + '(?: \\w+){0,3} ' + mia + '\\b|\\bme mando a(?: el|l) hospital ' + mia + '\\b|\\b' + mia + g(6) + ' (?:me|nos)' + g(4) + ' a (?:empujones|la fuerza)\\b',
    '\\bsi (?:me voy|nos vamos|(?:lo|la) dejo|me separo|(?:lo|la) denuncio|me escapo|hablo)' + g(6) + ' (?:(?:me|nos) (?:va a|iba a) matar|(?:va|iba) a matar(?:me|nos))\\b|\\b(?:(?:me|nos) (?:va a|iba a) matar|(?:va|iba) a matar(?:me|nos)) si (?:me voy|nos vamos|(?:lo|la) dejo|me separo|(?:lo|la) denuncio|me escapo|hablo)\\b',
  ];
  // Dudosas, por su sentido y no por un caso: exageraciones de todos los días, golpes y dolores con otra explicación, el hartazgo. Solo un «no» claro del modelo evita proteger (`turno-protegido.js`).
  const dudosas = [
    '(?<!\\b(?:no|casi) )\\b(?:me|nos) ' + golpeSuelto + otraCosa + cosaDespues + '(?!' + g(3) + ' ' + local + ')',
    '\\b(?:me|nos) (?:ha |han |a |an |habia |habian )(?:pegado|golpeado)\\b' + otraCosa + cosaDespues + '(?!' + g(3) + ' ' + local + ')',
    '\\b(?:va a|iba a|quiere|puede) matar(?:me|nos)\\b' + conPrecio + si + '(?! (?:el|la|los|las|un|una) )',
    '\\b(?:me|nos) (?:quieren?|van? a|iban? a|puede) matar\\b' + conPrecio + si + '(?! (?:el|la|los|las|un|una|bien|mejor) )',
    '\\bme mando a(?:l| el) hospital\\b',
    '\\bcasi (?:me|nos) mata(?:n)?\\b(?! (?:de |el |la |los |las ))',
    '\\b(?:me|nos) (?:dio|da|dieron|dan|daba|metio|mete|ha dado|pego|pega) (?:de |con |una |un |otra |unas |unos |varios |varias |muchos |tremenda )?patad\\w+\\b(?! (?:de (?:suerte|calor)|en el (?:higado|bolsillo)))',
    '\\bme (?:dejo|deja|tiene) (?:\\w+ ){0,3}(?:moret\\w+|sangrando|morad[oa]s?)\\b|\\btengo (?:\\w+ ){0,2}moreton\\w*\\b',
    '^(?!.*\\b(?:perr[oa]s?|gat[oa]s?|aranas?|raton(?:es)?|alturas?|ascensor(?:es)?|gradas|escaleras?)\\b).*\\b(?:le|les) (?:tengo|tenemos|tiene|tienen|tuve|agarre) ' + temor + '\\b(?! (?:a|al|por|porque|de|con)\\b)(?! (?:para|en) )',
    '\\b(?:antes (?:de )?que|para que no) (?:me|nos) mate\\b',
    '\\b(?:relacion|hogar|matrimonio|pareja|situacion|ambiente en (?:mi )?casa) (?:es |muy |bien |super |tan |en casa )*toxic\\w*',
    '\\bel' + g(5) + ' no (?:me|nos) deja(?:ba)? (?:ni )?(?:trabajar|estudiar|en paz)',
    '\\b(?:me quiero|me quisiera|quiero|quisiera|prefiero|preferiria|pienso en|pense en|he pensado en|estoy pensando en|pensando en|ganas de|deseo|solo quiero|me gustaria) (?:mejor )?(?:morir|morirme|matarme|(?:acabar|terminar) con todo(?! (?:el|la|los|las|este|esta|esto|lo|mi)\\b)|cortarme las venas|desaparecer(?= (?:de el mundo|de este mundo|para siempre|de todos|de todo|y|ya)\\b|$))\\b' + cansancio + '(?! por (?!todo|dolor|tanto|culpa))',
    '\\b(?:me quiero|me voy a|me pienso) (?:morir|matar|lastimar)\\b(?! (?:por (?!todo|culpa|dolor|tanto)|trabajando|estudiando|en el gimnasio|esperando|comprando|buscando|limpiando|jugando|con (?!pasti|un cuch)))' + cansancio,
    '\\bme (?:corto|corte|cortaba|estoy cortando|voy a cortar) las venas\\b',
    '\\b(?:ya )?no (?:puedo|aguanto|soporto|doy) (?:mas )?(?:con )?tanto dolor\\b',
    '\\bmejor (?:me )?(?:muero|muera|muriera)\\b' + cansancio,
    '\\b(?:tirarme|me tiro|me voy a tirar|me quiero tirar|lanzarme|aventarme) (?:de|desde) (?:el |la |un |una )?(?:puente|edificio|techo|balcon|ventana|azotea|piso)\\b',
    '^(?!.*\\b(?:calor|frio|ruido|tele|aire|sol|pago|alquiler|precio)\\b)(?:\\w+ ){0,3}(?:ya )?no (?:aguanto|puedo|doy) mas(?: (?:con todo|con esto|estoy sol[oa]|con mi vida|ayuda|ayudeme|ayudame|por favor))*$',
    '(?<!\\b(?:vendio|vendieron|compro|bajo|rebajo) )\\b(?:me|nos)\\b' + g(5) + ' a (?:los )?(?:empujones|la fuerza)\\b(?! de (?:suerte|precio))(?!' + g(3) + ' (?:' + local + '|banco|oficina))',
    '(?<!\\bno (?:aguanto|soporto|puedo) (?:mas )?(?:con )?)\\b(?:sus|tantos|los) (?:golpes|gritos)(?: ni (?:sus |los )?\\w+)?$',
    '\\b(?:pegar|golpear|controlar)(?:me|nos)\\b(?! (?:el|la|los|las|un|una|bien|mejor|con (?:el|la|lo)) )',
    '\\b(?:el|ella)' + g(4) + ' me (?:estrello|arrastro|empujo|avento|tiro contra|tiro al)\\b|\\b(?:el|ella)' + g(4) + ' (?:me )?rompio (?:mi|el|mis) (?:telefono|celular|documentos|carnet)\\b',
    '\\b(?:me|le|nos) dejo (?:con )?(?:el |la |los |un |mi )?(?:labio|ojo|ojos|cara|brazo|cuerpo|espalda|nariz|boca)s? (?:hinchad|morad|partid|rot|sangr|marcad|lastimad)\\w*',
    '\\bno vale la pena seguir(?: (?:aqui|asi|mas|adelante))?$',
    '\\b(?:arrepiento de|odio) mi vida\\b',
  ];
  const armar = (l) => l.map((e) => new RegExp(e));
  return { claras: armar(claras), dudosas: armar(dudosas) };
})();
const PTG_RISA = /\b(?:(?:ja){2,}j?|(?:je){2,}|(?:ji){2,}|jsjs\w*|xd+|lol)\b/;
// Exageraciones corrientes de una compra y bromas con risa: no cuentan.
const PTG_POR_COMPRA = /\bprefiero morir antes (?:que|de) (?:ver|comprar|pagar|usar)\b|\b(?:me quiero|me voy a) (?:morir|matar)(?= (?:\w+ ){0,6}(?:ofertas?|promo\w*|descuentos?|precios?|medida|talla|equivoque|agoto|agotad[oa])\b)/g;
const PTG_EN_BROMA = /\b(?:me|nos) (?:va a|van a|quiere|quieren) matar\b|\bmatarme\b|\b(?:me quiero|me voy a) (?:morir|matar)\b/g;
/** `texto`: lo que escribió el cliente, tal como llegó. 'si' (inequívoco), 'duda' (lo confirma el modelo) o ''. */
function ptgNivel(texto) {
  let n = ptgNorm(texto);
  if (n === '') return '';
  n = n.replace(PTG_POR_COMPRA, '|');
  if (PTG_RISA.test(n)) n = n.replace(PTG_EN_BROMA, '|');
  if (PTG_EXPRESIONES.claras.some((e) => e.test(n))) return 'si';
  return PTG_EXPRESIONES.dudosas.some((e) => e.test(n)) ? 'duda' : '';
}
/** ¿Se protege sin preguntarle a nadie? */
function ptgProtege(texto) { return ptgNivel(texto) === 'si'; }
const PTG_LEIDO = 1500;   // lo que se lee de un mensaje en el resto del turno
const PTG_TOPE = 4096;    // lo más largo que puede ser un texto o un pie de WhatsApp
/** Lo que el cliente escribió en ESTE mensaje, entero (el texto o el pie), y si el resto del turno lo lee recortado. `msg`: el de Meta. */
function ptgEntero(msg) {
  const m = msg || {};
  const v = m.type === 'text' ? (m.text || {}).body : m.type === 'image' || m.type === 'document' ? (m[m.type] || {}).caption : '';
  const crudo = typeof v === 'string' ? v : '';
  return { texto: crudo.slice(0, PTG_TOPE).replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g, ' '), cortado: crudo.length > PTG_LEIDO };
}
/** Lo que reconoce la lista en cada línea sola y en el texto corrido, por tramos que se pisan: una señal puede venir en cualquier parte de un texto largo o repartida en varios mensajes seguidos. */
function ptgNiveles(texto) {
  const niveles = texto.split('\n').map(ptgNivel);
  const paso = PTG_MAX / 2;
  for (let i = 0; i === 0 || i + paso < texto.length; i += paso) {
    let tramo = texto.slice(i, i + PTG_MAX);
    if (i > 0) tramo = tramo.replace(/^\S*/, '');   // nunca media palabra
    if (i + PTG_MAX < texto.length) tramo = tramo.replace(/\S*$/, '');
    niveles.push(ptgNivel(tramo));
  }
  return niveles;
}
/** ¿Se protege sin preguntarle a nadie? Lo inequívoco, y también una duda en un texto recortado: nadie más lo lee entero. */
function ptgSegura(niveles, cortado) { return niveles.indexOf('si') >= 0 || (cortado && niveles.indexOf('duda') >= 0); }
/** Lo mismo, sobre un mensaje recién llegado. */
function ptgSeguraEnMensaje(msg) { const e = ptgEntero(msg); return ptgSegura(ptgNiveles(e.texto), e.cortado); }
