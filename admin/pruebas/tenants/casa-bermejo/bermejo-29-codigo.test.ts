/**
 * Batería de Silvana para Casa Bermejo (tanda «29 casos», 20/12/2026), carril CÓDIGO: CB-23, CB-26, CB-31, CB-46 y CB-58.
 * Cada caso se prueba AFIRMANDO (el texto de Silvana sale) y NEGANDO (lo que no es el caso sigue como estaba), con un «modelo» que contesta MAL a propósito
 * (sin el retomar del comprobante, sin el saludo): lo que se mide es lo que pone el CÓDIGO, no lo que escriba Haiku.
 *  CB-23  QR abierto + «Antes de pagar el QR, ¿es Smart?»: la respuesta retoma el envío del comprobante (el adverbio de tiempo inicial no vuelve la pregunta una pregunta del pago).
 *  CB-26  «Asén envío a bueno aire» nombra Buenos Aires y toda Argentina (falta de tipeo en un lugar de la lista del comercio; sin Buenos Aires por defecto).
 *  CB-31  «Nota: ¿cuánto sale el envío a …?»: tras el dato del comercio, la oferta de cotizar con recepción o seguir con los datos.
 *  CB-46  «Buen día | Soy Matías de Mendoza | Estuve viendo su live»: el saludo del código nombra a Matías y a Mendoza y dice que se envía a toda Argentina (el mismo mensaje).
 *  CB-58  Santa Cruz elegido y «Potosí, villa imperial» escrito: se dice la contradicción y se confirma el departamento por la lista antes de cerrar.
 * Mensajes por conversación: 0 agregados (todo va en el mismo mensaje del turno).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';
import { ANA, ARGENTINO, CARPETA, CATALOGO, catalogoOk, crear, hablar, mLista, mTexto, mToque, modelo, modeloSano, panelConQr, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const DATOS = JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Rep;
const ficha = (m: Mund, tel = ANA): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[tel] ?? {};
const planDe = (t: ReturnType<typeof hablar>): Rep => ((t.porNodo['Decidir turno'] ?? [])[0]?.['plan'] ?? {}) as Rep;
const PIEZA_AR = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const mundoAr = (modeloDice?: Opciones['modeloDice']): Mund => crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: modeloDice ?? (modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice']) });

/** Como `mundoAr`, pero el texto libre del modelo sale (el método de la batería: `textoLibreParaTodos`), para medir qué hace el código con lo que escribe Haiku. */
const mundoLibre = (dice: string): Mund => crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true' }, telefonosDePrueba: ARGENTINO, modeloDice: (() => modelo(dice)) as unknown as Opciones['modeloDice'] });

// --------------------------------------------------------------------------------------------------------------------------------------------------- CB-23
function conQr(respuesta: string): Mund {
  const sano = modeloSano((t) => ({ nombre: t }));
  let qr = false;
  const m = crear({ modeloDice: ((ll: never) => (qr ? modelo(respuesta) : sano(ll))) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
  const id = /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(resumen.mensajes.map((x) => J(x.payload)).join(' '))?.[1] ?? 'pedido:confirmar:sin-boton';
  hablar(m, ANA, mToque(id, 'Confirmar pedido'));
  qr = true;
  m.dobles['Traer configuración'] = () => panelConQr(450);
  return m;
}

describe('CB-23: con el QR abierto, una pregunta del producto retoma el comprobante', () => {
  it('AFIRMADA: «Antes de pagar el QR, ¿la billetera es de cuero?» recibe la respuesta del modelo y, al final, la línea que pide la foto del comprobante', () => {
    const m = conQr('Sí, es de cuero genuino.');
    const t = hablar(m, ANA, mTexto('Antes de pagar el QR, ¿la billetera es de cuero?'));
    expect(planDe(t)['qrPregunta']).toBe(true);
    expect(textos(t)).toHaveLength(1);
    expect(textos(t)[0]).toContain('Sí, es de cuero genuino.');
    expect(textos(t)[0]).toContain(DATOS['frases']['d.qrRecordatorioTu']);
    expect(textos(t)[0]).toMatch(/foto del comprobante/);
  });
  it('NEGADA: la misma pregunta SIN el QR abierto no lleva el recordatorio del comprobante', () => {
    const m = crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
    const t = hablar(m, ANA, mTexto('Antes de pagar el QR, ¿la billetera es de cuero?'));
    expect(planDe(t)['qrPregunta']).not.toBe(true);
    expect(textos(t).join(' ')).not.toMatch(/foto del comprobante/);
  });
  it('NEGADA: con el QR abierto, una pregunta que SÍ es del pago («Antes de pagar, ¿puedo pagar con transferencia?») no se toma por una pregunta del producto', () => {
    const m = conQr('Sí, es de cuero genuino.');
    const t = hablar(m, ANA, mTexto('Antes de pagar, ¿puedo pagar con transferencia?'));
    expect(planDe(t)['qrPregunta']).not.toBe(true);
  });
  it('NEGADA: el adverbio de tiempo solo se quita al INICIO: «¿Cómo pago el QR antes de pagar?» sigue siendo del pago', () => {
    const m = conQr('Sí, es de cuero genuino.');
    const t = hablar(m, ANA, mTexto('¿Cómo pago el QR antes de pagar?'));
    expect(planDe(t)['qrPregunta']).not.toBe(true);
  });
});

// --------------------------------------------------------------------------------------------------------------------------------------------------- CB-26
const LUGARES = cargarFuente<{ atLugarNombrado: (t: string, l: string[], n: (x: string) => string, a: boolean) => string; atLugarDeEnvio: (t: string, p: Rep, d: string, m: string, n: (x: string) => string) => string; atLugarDicho: (t: string, l: string[], n: (x: string) => string) => string }>(
  ['Flujos/src/modulos/venta-digital/atajos-de-turno.js'], ['atLugarNombrado', 'atLugarDeEnvio', 'atLugarDicho']);
const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const POR_MERCADO = DATOS['catalogoExterno']['lugaresDeEnvio'] as Rep;

describe('CB-26: «Asén envío a bueno aire» nombra Buenos Aires y toda Argentina', () => {
  it('AFIRMADA (flujo): desde un teléfono de Argentina, el texto dice «Buenos Aires y a toda Argentina» con las 5 empresas', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('Asén envío a bueno aire'));
    const x = textos(t).join('\n');
    expect(x).toContain('enviamos a Buenos Aires y a toda Argentina');
    expect(x).toMatch(/Andreani, Buspack, Centerpack, Balut o Flecha Carga/);
  });
  it('AFIRMADA (pieza): la falta de tipeo devuelve el nombre de la LISTA del comercio, no el que escribió el cliente', () => {
    expect(LUGARES.atLugarNombrado('Asén envío a bueno aire', POR_MERCADO['AR'], norm, true)).toBe('Buenos Aires');
    expect(LUGARES.atLugarNombrado('mandan a santiago del estro?', POR_MERCADO['AR'], norm, true)).toBe('Santiago Del Estero'.replace('Del', 'del'));
    expect(LUGARES.atLugarDeEnvio('Asén envío a bueno aire', POR_MERCADO, '', 'AR', norm)).toBe('Buenos Aires y a ');
  });
  it('NEGADA: sin ningún lugar («¿Hacen envíos?») el texto dice solo «toda Argentina»: Buenos Aires NO es el valor por defecto', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('¿Hacen envíos?'));
    expect(textos(t).join('\n')).not.toMatch(/Buenos Aires/);
    expect(textos(t).join('\n')).toContain('enviamos a toda Argentina');
  });
  it('NEGADA: un lugar corto o una palabra parecida no se corrige («falta» no es «salta»; «buenas noches» no es «buenos aires»)', () => {
    expect(LUGARES.atLugarNombrado('¿hacen envíos a falta?', POR_MERCADO['AR'], norm, true)).toBe('');
    expect(LUGARES.atLugarNombrado('buenas noches, hacen envios', POR_MERCADO['AR'], norm, true)).toBe('');
    expect(LUGARES.atLugarNombrado('envio a bueno', POR_MERCADO['AR'], norm, true)).toBe('');
  });
  it('NEGADA: con un lugar exacto o dos destinos de países distintos no se aproxima nada (el texto general)', () => {
    expect(LUGARES.atLugarDeEnvio('envíos a Jujuy o a Potosí', POR_MERCADO, '', 'AR', norm)).toBe('');
    expect(LUGARES.atLugarDeEnvio('envío a Jujuy', POR_MERCADO, 'AR', 'AR', norm)).toBe('Jujuy y a ');
    expect(LUGARES.atLugarDicho('envío a bueno aire', POR_MERCADO['AR'], norm)).toBe('');   // la función de siempre sigue exacta
  });
  it('NEGADA: Bolivia no se contagia («envío a bueno aire» desde un teléfono de Bolivia no nombra Buenos Aires)', () => {
    expect(LUGARES.atLugarDeEnvio('Asén envío a bueno aire', POR_MERCADO, '', 'BO', norm)).toBe('');
  });
});

// --------------------------------------------------------------------------------------------------------------------------------------------------- CB-31
describe('CB-31: la pregunta por el costo del envío ofrece cotizar con recepción o seguir con los datos', () => {
  const OFERTA = '¿Quieres que te pase con recepción para cotizarlo o avanzamos con tus datos?';
  it('AFIRMADA: «Nota: Cuanto sale el envio a Santiago del Estero capital?» recibe el dato del comercio con Santiago del Estero y, a continuación, la oferta de Silvana', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('Hola, quiero comprar estos productos: 1 x Billetera de cuero ($ 450.000). Nota: Cuanto sale el envio a Santiago del Estero capital?'));
    const x = textos(t).join('\n');
    expect(x).toContain('enviamos a Santiago del Estero y a toda Argentina');
    expect(x).toContain('se confirma antes de pagar. ' + OFERTA);
  });
  it('AFIRMADA: la oferta existe en tú y en usted', () => {
    expect(DATOS['frases']['d.envioCotizarTu']).toBe(OFERTA);
    expect(DATOS['frases']['d.envioCotizarUsted']).toBe('¿Desea que lo pase con recepción para cotizarlo o avanzamos con sus datos?');
    expect(DATOS['frases']['d.envioCotizarTu']).not.toMatch(/\b(querés|tenés|podés|vos)\b/i);
  });
  it('NEGADA: una pregunta de envíos que NO es de costo («¿Hacen envíos a Salta?») no lleva la oferta', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('¿Hacen envíos a Salta?'));
    expect(textos(t).join('\n')).not.toMatch(/pase con recepción para cotizarlo/);
    expect(textos(t).join('\n')).toContain('enviamos a Salta y a toda Argentina');
  });
  it('NEGADA: la oferta no se agrega a un mensaje que no es de envíos («¿cuánto sale la billetera?»)', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('¿Cuánto sale la billetera?'));
    expect(textos(t).join('\n')).not.toMatch(/pase con recepción para cotizarlo/);
  });
  it('RESPALDO: si el cliente acepta nombrando a recepción, pasa con recepción (aviso + botón); la oferta no queda sin cumplirse', () => {
    const m = mundoAr();
    hablar(m, ARGENTINO, mTexto('¿Cuánto sale el envío a Salta?'));
    const t = hablar(m, ARGENTINO, mTexto('Sí, pásame con recepción'));
    expect(planDe(t)['tipo']).toBe('derivar');
    expect(J(t.mensajes.map((x) => x.payload))).toContain('cta_url');
  });
});

// --------------------------------------------------------------------------------------------------------------------------------------------------- CB-46
describe('CB-46: la presentación «Soy Matías de Mendoza» recibe un saludo con su nombre y su lugar', () => {
  it('AFIRMADA: el saludo del código nombra a Matías y a Mendoza, dice que se envía a toda Argentina y declara que es el asistente virtual, en el mismo mensaje', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('Soy Matías de Mendoza'));
    expect(textos(t)).toHaveLength(1);
    expect(textos(t)[0]).toMatch(/^¡Hola, Matías! Soy el asistente virtual de .+\. Qué gusto saludarte desde Mendoza\. Hacemos envíos a toda Argentina\./);
  });
  it('AFIRMADA: con «live» en el mensaje el saludo agrega «tras ver el Live» (texto de Silvana)', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('Hola, soy Matías de Mendoza, estuve viendo su live'));
    expect(textos(t)[0]).toContain('Qué gusto saludarte desde Mendoza tras ver el Live. Hacemos envíos a toda Argentina.');
  });
  it('NEGADA: sin lugar el saludo es el de siempre («¡Hola, Matías! Soy el asistente virtual…») sin mencionar Argentina', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('Hola, soy Matías'));
    expect(textos(t)[0]).toMatch(/^¡Hola, Matías! Soy el asistente virtual de [^.]+\.\n\n/);
    expect(textos(t)[0]).not.toMatch(/Argentina|saludarte desde/);
  });
  it('NEGADA: un lugar que es el DESTINO de un envío («Soy Ana, quiero un envío a Jujuy») no se toma por el lugar desde donde escribe', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('Hola, soy Ana, quiero un envío a Jujuy'));
    expect(textos(t)[0]).not.toMatch(/saludarte desde/);
  });
  it('NEGADA: un lugar fuera de la lista («Soy Matías de Marte») o un teléfono de Bolivia no llevan el saludo con lugar; el saludo ya dado no se repite', () => {
    expect(textos(hablar(mundoAr(), ARGENTINO, mTexto('Soy Matías de Marte'))).join(' ')).not.toMatch(/saludarte desde/);
    const bo = crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
    expect(textos(hablar(bo, ANA, mTexto('Soy Matías de Mendoza'))).join(' ')).not.toMatch(/saludarte desde/);
    const m = mundoAr();
    hablar(m, ARGENTINO, mTexto('Hola'));
    expect(textos(hablar(m, ARGENTINO, mTexto('Soy Matías de Mendoza'))).join(' ')).not.toMatch(/saludarte desde/);   // ya saludado en el turno anterior
  });
  it('AFIRMADA: si el modelo abre su texto con otra bienvenida («¡Hola Matías, buen día!»), no se repite: queda el saludo del código y lo que el modelo dijo después', () => {
    const m = mundoLibre('¡Hola Matías, buen día! Cuéntame qué equipo te interesa.');
    const x = textos(hablar(m, ARGENTINO, mTexto('Soy Matías de Mendoza, estuve viendo su live'))).join('\n');
    expect(x).toContain('Qué gusto saludarte desde Mendoza tras ver el Live. Hacemos envíos a toda Argentina.');
    expect(x).toContain('Cuéntame qué equipo te interesa.');
    expect(x).not.toMatch(/¡Hola Matías, buen día!/);
    expect((x.match(/Hola/g) ?? []).length).toBe(1);
  });
  // Botón de Andres (21/12/2026, «Quitar el segundo ¡Hola!»; conversación real de Silvana del 20/12 a las 22:10): sin lugar tampoco sale una segunda bienvenida del modelo debajo del saludo del código.
  it('AFIRMADA: sin lugar (saludo de siempre) el modelo no saluda de nuevo: queda el saludo del código y lo que el modelo dijo después', () => {
    const m = mundoLibre('¡Hola Matías, buen día! Cuéntame qué equipo te interesa.');
    const x = textos(hablar(m, ARGENTINO, mTexto('Hola, soy Matías, estuve viendo su live'))).join('\n');
    expect(x).toContain('Cuéntame qué equipo te interesa.');
    expect(x).not.toMatch(/buen día/);
    expect((x.match(/Hola/g) ?? []).length).toBe(1);
  });
  it('AFIRMADA: «Hola» sin nombre → «Hola, soy el asistente virtual…» y debajo la bienvenida del modelo SIN su «¡Hola!»', () => {
    const m = mundoLibre('¡Hola! Bienvenido a la tienda 😊 Somos importadores directos. ¿Qué te interesa conocer hoy?');
    const x = textos(hablar(m, ARGENTINO, mTexto('Hola'))).join('\n');
    expect(x).toContain('Bienvenido a la tienda 😊 Somos importadores directos.');
    expect((x.match(/Hola/g) ?? []).length).toBe(1);
  });
  it('NEGADA: con el saludo con lugar, un texto del modelo que NO abre con una bienvenida queda entero', () => {
    const m = mundoLibre('Los equipos que tenemos son aires, televisores y parlantes.');
    const x = textos(hablar(m, ARGENTINO, mTexto('Soy Matías de Mendoza, estuve viendo su live'))).join('\n');
    expect(x).toContain('Los equipos que tenemos son aires, televisores y parlantes.');
  });
  it('AFIRMADA: los textos de Silvana del saludo existen en tú y en usted y declaran la IA (prohibición 4)', () => {
    for (const k of ['g.saludoLugarTu', 'g.saludoLugarUsted', 'g.saludoLugarLiveTu', 'g.saludoLugarLiveUsted']) {
      expect(DATOS['frasesSalida'][k], k).toMatch(/Soy el asistente virtual de \{NEGOCIO\}/);
      expect(DATOS['frasesSalida'][k], k).toContain('Hacemos envíos a toda Argentina.');
    }
  });
});

// --------------------------------------------------------------------------------------------------------------------------------------------------- CB-58
function conSantaCruz(): Mund {
  const m = crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:envio', 'Envío'));
  hablar(m, ANA, mLista('dep:sc', 'Santa Cruz'));
  expect(ficha(m)['pide']).toEqual(['ciudad']);
  return m;
}

describe('CB-58: el departamento elegido y la ciudad escrita de OTRO departamento se confirman antes de cerrar', () => {
  it('AFIRMADA: «Potosi, villa imperial» con Santa Cruz elegido recibe el texto de Silvana (Santa Cruz → Potosí (Villa Imperial)) y la lista, en el mismo mensaje', () => {
    const m = conSantaCruz();
    const t = hablar(m, ANA, mTexto('Potosi, villa imperial'));
    expect(textos(t)).toHaveLength(1);
    expect(textos(t)[0]).toContain('Veo que antes marcaste Santa Cruz pero escribiste Potosí (Villa Imperial): ¿me confirmas el envío al departamento de Potosí para dejarlo bien registrado?');
    expect(J(t.mensajes[0]!.payload)).toMatch(/dep:pt/);   // la confirmación es tocar el departamento en la lista
    expect(ficha(m)['entrega']['departamento']).toBe('');
    expect(ficha(m)['pide']).toEqual(['departamento']);
  });
  it('AFIRMADA: sin aclaración («Potosí») el texto no trae paréntesis; y tocar Potosí confirma: la ciudad se guarda con el departamento nuevo', () => {
    const m = conSantaCruz();
    const t = hablar(m, ANA, mTexto('Potosí'));
    expect(textos(t)[0]).toContain('pero escribiste Potosí: ¿me confirmas el envío al departamento de Potosí');
    hablar(m, ANA, mLista('dep:pt', 'Potosí'));
    hablar(m, ANA, mTexto('Potosí, villa imperial'));
    expect(ficha(m)['entrega']['departamento']).toBe('dep:pt');
    expect(ficha(m)['entrega']['ciudad']).toBe('Potosí');
  });
  it('NEGADA: una ciudad del MISMO departamento («Montero») se guarda sin aviso de contradicción', () => {
    const m = conSantaCruz();
    const t = hablar(m, ANA, mTexto('Montero'));
    expect(textos(t).join(' ')).not.toMatch(/Veo que antes marcaste/);
    expect(ficha(m)['entrega']['departamento']).toBe('dep:sc');
    expect(ficha(m)['entrega']['ciudad']).toBe('Montero');
  });
  it('NEGADA: dos departamentos en el mensaje («Santa Cruz, Potosí») siguen su camino (se repregunta) sin el aviso de contradicción', () => {
    const m = conSantaCruz();
    const t = hablar(m, ANA, mTexto('Santa Cruz, Potosí'));
    expect(textos(t).join(' ')).not.toMatch(/Veo que antes marcaste/);
    expect(ficha(m)['entrega']['departamento']).toBe('dep:sc');
  });
  it('NEGADA: Argentina (sin departamento) no recibe el aviso, y el texto existe en tú y en usted sin voseo', () => {
    const m = mundoAr();
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
    const t = hablar(m, ARGENTINO, mTexto('Córdoba, Río Cuarto, Av. Sabattini 120'));
    expect(textos(t).join(' ')).not.toMatch(/Veo que antes marcaste/);
    for (const k of ['entregaContradiceDepartamentoTu', 'entregaContradiceDepartamentoUsted']) expect(DATOS['frases'][k]).toMatch(/\{ANTES\}.*\{NUEVO\}\{ACLARACION\}.*departamento de \{NUEVO\}/);
    expect(DATOS['frases']['entregaContradiceDepartamentoTu']).not.toMatch(/\b(marcaste|escribiste) .*\b(vos|querés)\b/);
  });
});

// --------------------------------------------------------------------------------------------------------------------------------------------------- CB-39 (lote 3)
describe('CB-39: la respuesta de Haiku sale entera; el dato fijo del comercio cede si no cabe', () => {
  const CONFIANZA = (DATOS['textos'] as Rep)['textoConfianza'] as string;
  const LARGA = '¡Hola! Sí, tu pedido llega sin problema. Enviamos a toda Argentina por Andreani, Buspack, Centerpack, Balut o Flecha Carga, la que prefieras, y te damos seguimiento por WhatsApp. Somos importadores directos con tienda física en Bermejo, y el equipo es nuevo.\n\nLa garantía de la billetera es de 36 meses (garantía oficial de la marca). Incluye todo lo que ves en la ficha; la mano de obra de instalación no está incluida.\n\nEl costo del envío depende del tamaño del equipo y de tu localidad, y se confirma antes de pagar. El pago por este chat es por transferencia con alias en pesos, y para hablar con una persona del equipo, te paso con recepción.';
  const PREG = 'Es seguro el pedido me va llegar la billetera? Cual es la garantia de q me van entregar';
  it('AFIRMADA: con una respuesta larga que promete pasar con recepción, sale ENTERA (seguimiento por WhatsApp y el pase) y el texto fijo no la recorta ni se repite', () => {
    const t = hablar(mundoLibre(LARGA), ARGENTINO, mTexto(PREG));
    const x = textos(t).join('\n');
    expect(x).toContain('seguimiento por WhatsApp');
    expect(x).toContain('te paso con recepción');
    expect(x).not.toContain('…');
    expect(x).not.toContain(CONFIANZA);
    expect(J(t.mensajes.map((e) => e.payload))).toContain('cta_url');
  });
  it('AFIRMADA (1.ª parte del lote 3): una respuesta de ~900 caracteres que no cabe con el texto fijo del pase sale ENTERA, con el botón y sin perder el aviso', () => {
    const larga = LARGA.replace('\n\nEl costo', ' Además, todos los equipos se entregan con su factura, su garantía impresa y su caja original sellada de fábrica. Preparamos cada pedido con cuidado, lo embalamos para el viaje y lo despachamos con su comprobante de envío y su número de seguimiento.\n\nEl costo');
    expect(larga.length).toBeGreaterThan(870);
    expect(larga.length).toBeLessThan(940);
    const t = hablar(mundoLibre(larga), ARGENTINO, mTexto(PREG));
    const x = textos(t).join('\n');
    expect(x).toContain('seguimiento por WhatsApp');
    expect(x).toContain('te paso con recepción');
    expect(x).not.toContain('…');
    expect(J(t.mensajes.map((e) => e.payload))).toContain('cta_url');
    expect(t.avisos.length).toBeGreaterThanOrEqual(1);
  });
  // 21/12/2026: el «¡Hola!» con que abre LARGA ya no sale en el primer turno (botón de Andres, «Quitar el segundo ¡Hola!»); una frase más para que siga sin caber sola.
  it('NEGADA: una respuesta que no cabe NI sola en el botón (más de 1.000 caracteres) no se corta: sale el pase de siempre con el aviso', () => {
    const t = hablar(mundoLibre(LARGA + ' ' + 'Cada equipo se revisa antes de salir y se embala con cuidado para el viaje. '.repeat(7)), ARGENTINO, mTexto(PREG));
    const x = textos(t).join('\n');
    expect(x).not.toContain('…');
    expect(x).toContain('Ya avisé a recepción');
    expect(t.avisos.length).toBeGreaterThanOrEqual(1);
  });
  // «Pasar solo si acepta» (botón de Andres, 28/12/2026): el texto original de Haiku ofrecía con una condición.
  it('NEGADA: la misma respuesta larga con el ofrecimiento condicionado sale ENTERA, sin pase ni aviso', () => {
    const t = hablar(mundoLibre(LARGA.replace('y para hablar con una persona del equipo, te paso', 'y si prefieres hablar con una persona del equipo, te paso')), ARGENTINO, mTexto(PREG));
    const x = textos(t).join('\n');
    expect(x).toContain('seguimiento por WhatsApp');
    expect(x).toContain('si prefieres hablar con una persona del equipo, te paso con recepción');
    expect(x).not.toContain('Ya avisé a recepción');
    expect(t.avisos).toHaveLength(0);
  });
  it('NEGADA: con una respuesta corta el texto fijo del comercio sigue yendo delante, como siempre', () => {
    const t = hablar(mundoLibre('Sí, llega sin problema. Si prefieres hablar con una persona, te paso con recepción.'), ARGENTINO, mTexto(PREG));
    expect(textos(t).join('\n')).toContain(CONFIANZA);
  });
});
