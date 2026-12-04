/**
 * EL RECLAMO DE SILVANA (04/12/2026, batería con teléfono sobre la versión ab49fa7f; Andres ordenó arreglarlo). Meta cerrada del PR:
 *  (a) los pedidos de catálogo, con varias formas, dan el botón del catálogo (`catalogo_web`) sin modelo;
 *  (b) la política de envío sale SOLO cuando el cliente pregunta por el costo, la gratuidad, las condiciones o la cobertura del envío (no cuando elige el modo de entrega);
 *  (c) un tipo de producto que el catálogo vivo no tiene sale con el texto del modelo, el botón de recepción y UN aviso (motivo `fuera_de_catalogo`), en el MISMO mensaje;
 *  (d) nada de lo anterior altera el plan de las fotos de campaña (`imagen_piezas`, `derivar` por pieza única).
 * Se prueba NEGANDO. Mensajes agregados por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANA, CARPETA, ENTREGA, ENVIO, crear, hablar, modelo, mImagen, mTexto, panelOk, textos } from './mundo';

const RAIZ = new URL('../../../../', import.meta.url);
const IDS = new Map(readFileSync(new URL('admin/scripts/datos/walisuma/skus.tsv', RAIZ), 'utf8').split('\n').slice(1).filter((l) => l.trim() !== '').map((l) => { const c = l.split('\t'); return [c[2] ?? '', c[1] ?? '']; }));
const CATALOGO_REAL: Record<string, unknown>[] = (JSON.parse(readFileSync(new URL('admin/scripts/datos/walisuma/catalogo.json', RAIZ), 'utf8')) as { catalogo: Record<string, unknown>[] }).catalogo.map((c) => ({ id: IDS.get(String(c['nombre'])) ?? String(c['nombre']), ...c }));
const ENLACE = 'https://catalogo.example.com/walisuma';
const panel = (extra: Record<string, unknown> = {}) => panelOk({ catalogo: CATALOGO_REAL.map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: ENLACE }, ...extra });
const plan = (t: ReturnType<typeof hablar>) => String((t.salidas['Armar mensajes']?.[0]?.[0] as Record<string, unknown> | undefined)?.['plan'] ?? '');
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const nodos = (t: ReturnType<typeof hablar>) => t.registro.map((r) => r.nodo);
const conBoton = (t: ReturnType<typeof hablar>) => JSON.stringify(t.mensajes[0]?.payload ?? {}).includes('wa.me');
const POLITICA = /Sobre el envío/;

describe('(a) pedir el catálogo, en todas sus formas, da el botón del catálogo por código', () => {
  const formas = ['quiero ver su catálogo', 'tienen catalogo?', 'me pasa el catalogo', 'mándeme la lista de precios', 'quiero ver fotos de sus productos', 'catálogo por favor', 'qué productos tienen'];
  for (const f of formas) {
    it(`«${f}»: plan catalogo_web, un mensaje con el enlace, sin modelo`, () => {
      const t = hablar(crear({ panel: panel(), modeloDice: modelo('NO DEBE SALIR') }), ANA, mTexto(f));
      expect(plan(t)).toBe('catalogo_web');
      expect(t.mensajes).toHaveLength(1);
      expect(JSON.stringify(t.mensajes[0]?.payload)).toContain(ENLACE);
      expect(nodos(t)).not.toContain('Conversar con el modelo');
    });
  }
  it('NEGADO: lo que no pide el catálogo no lo recibe (precio de una pieza, pago, horario, comprobante, pedido, fotos de una pieza nombrada)', () => {
    for (const f of ['mándeme fotos de la estola', 'mándeme la lista de precios de las estolas', 'cuánto cuesta la bufanda', 'qué productos de vicuña tienen para hombre', 'a qué hora atienden', 'le mando el comprobante de la lista de pago', 'quiero 2 bufandas']) {
      const t = hablar(crear({ panel: panel(), modeloDice: modelo('Con gusto.') }), ANA, mTexto(f));
      expect(plan(t), f).not.toBe('catalogo_web');
    }
  });
  it('NEGADO: sin enlace del catálogo sigue al modelo (no se inventa un botón)', () => {
    const t = hablar(crear({ panel: panel({ catalogoWeb: { activo: false, enlace: ENLACE } }), modeloDice: modelo('Con gusto.') }), ANA, mTexto('mándeme la lista de precios'));
    expect(plan(t)).not.toBe('catalogo_web');
    expect(JSON.stringify(t.mensajes)).not.toContain(ENLACE);
  });
});

describe('(b) la política de envío sale solo cuando preguntan por el envío', () => {
  const siPregunta = ['¿Cuánto cuesta el envío?', '¿El delivery es gratis?', '¿Cobran envío?', '¿Hacen envíos a Cochabamba?', '¿Envían al interior?', '¿Cuánto sale mandarlo?', '¿precio del envío?', '¿cuál es el precio del envío?', '¿qué precio tiene el envío?', '¿quién paga el envío?', '¿el envío lo pago yo?', '¿el envío va aparte?', '¿el envío está incluido?', '¿incluye envío?', '¿pueden enviar a Tarija?', '¿pueden enviarlo a Sucre?', '¿me lo pueden mandar a Oruro?', '¿llega a Cochabamba?'];
  const noPregunta = ['Envío en La Paz, a nombre de Prueba NovuChat', 'quiero envío', 'envío a domicilio por favor', 'mejor envíenmelo a Santa Cruz', 'envío nacional', 'sí, con envío'];
  for (const f of siPregunta) {
    it(`«${f}»: el código agrega la política de envío`, () => {
      const t = hablar(crear({ panel: panel(), modeloDice: modelo('Con gusto.') }), ANA, mTexto(f));
      expect(cuerpo(t)).toMatch(POLITICA);
      expect(t.mensajes).toHaveLength(1);
    });
  }
  for (const f of noPregunta) {
    it(`NEGADO «${f}»: elegir el modo de entrega no agrega la política`, () => {
      const t = hablar(crear({ panel: panel(), modeloDice: modelo('Anotado.') }), ANA, mTexto(f));
      expect(cuerpo(t)).not.toMatch(POLITICA);
    });
  }
  it('el caso del reclamo: tras elegir el modo de entrega, ni ese turno ni los siguientes repiten la política', () => {
    const m = crear({ panel: panel(), modeloDice: modelo('Anotamos su entrega.', { lineas: [{ id: CATALOGO_REAL.find((c) => c['nombre'] === 'Llavero de lagarto')?.['id'], cantidad: 1 }], entrega: { modo: ENVIO.modo, ciudad: ENVIO.ciudad } }) });
    for (const f of ['quiero un llavero de lagarto', 'Envío en La Paz, a nombre de Prueba NovuChat', 'gracias']) {
      expect(cuerpo(hablar(m, ANA, mTexto(f))), f).not.toMatch(POLITICA);
    }
  });
});

describe('(c) un producto que el catálogo no tiene pasa con recepción, en el mismo mensaje', () => {
  const SIN_CATALOGO = modelo('Con gusto. Tenemos estolas, chales y bufandas de alpaca que abrigan muy bien.');
  const turno = (f: string, p = panel(), dice = SIN_CATALOGO) => hablar(crear({ panel: p, modeloDice: dice }), ANA, mTexto(f));
  for (const [f, tipo] of [['¿Tienen abrigos de alpaca?', 'abrigos'], ['¿Venden zapatos?', 'zapatos'], ['¿Hay chompas?', 'chompas'], ['busco celulares', 'celulares'], ['estoy buscando zapatos', 'zapatos'], ['¿tienen mantas?', 'mantas']] as const) {
    it(`«${f}» (${tipo}): el texto del modelo con sus alternativas, el botón de recepción y UN aviso; un solo mensaje`, () => {
      const t = turno(f);
      expect(plan(t)).toBe('derivar');
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpo(t)).toMatch(/estolas, chales y bufandas/);
      expect(cuerpo(t)).toMatch(/Nuestra encargada puede ayudarle a buscarlo/);
      expect(conBoton(t)).toBe(true);
      expect(t.avisos).toHaveLength(1);
      expect(JSON.stringify(t.avisos[0]?.payload)).toMatch(/no está en el catálogo|fuera_de_catalogo/);
      expect(cuerpo(t)).not.toMatch(/\bno\b/i);
    });
  }
  it('con el mismo texto del modelo, un tipo que SÍ está en el catálogo no pasa con recepción', () => {
    for (const f of ['¿Tienen estolas?', '¿tienen corredores de mesa?', 'busco un llavero', 'quiero individuales', '¿hay bufandas de vicuña?', '¿tienen carteras?', 'me interesa un chal']) {
      const t = turno(f);
      expect(plan(t), f).toBe('modelo');
      expect(conBoton(t), f).toBe(false);
      expect(t.avisos, f).toHaveLength(0);
    }
  });
  it('NEGADO: palabras genéricas, servicios, trámites y artículos definidos no pasan con recepción', () => {
    for (const f of ['busco algo para regalo', 'quiero un recuerdo', 'algo bonito', '¿tienen envío?', '¿tienen delivery a Santa Cruz?', '¿hay descuento?', '¿tienen página web?', '¿tienen tienda en La Paz?', 'quiero pagar', 'quiero hacer un pedido', 'quiero el rojo', '¿tienen ese en negro?', 'necesito ayuda', 'quiero 2 estolas', '¿a qué hora abren?']) {
      const t = turno(f);
      expect(plan(t), f).not.toBe('derivar');
      expect(t.avisos, f).toHaveLength(0);
    }
  });
  it('NEGADO (compuerta, ronda 1): «quiero…», «necesito…», infinitivos, demostrativos, cuantificadores, colores, trámites y la vicuña (con ñ) NO pasan con recepción', () => {
    const frases = ["quiero el rojo", "dos unidades", "para regalo", "lo quiero", "quiero uno rojo", "quiero una roja", "quiero uno", "quiero una", "quiero esa", "hola", "gracias", "muchas gracias", "quiero azul", "quiero el azul por favor", "necesito para mi mama", "quiero para Cochabamba", "quiero que me lo envien", "quiero envio a Santa Cruz", "quiero recoger en tienda", "quiero saber el precio", "quiero saber si tienen stock", "tienen en color celeste", "tienen en talla M", "tienen en otro color", "tienen otros colores", "tienen la estola en celeste", "tienen mas modelos", "tienen otras opciones", "quiero comprar", "quiero comprarlo", "quiero llevarlo", "quiero llevarme dos", "quiero llevarme una estola", "quisiera hacer una compra", "quisiera una cotizacion", "necesito factura", "necesito la factura con nit", "necesito urgente", "necesito hoy", "quiero mañana", "tienen hoy", "hay atencion el domingo", "tienen sucursal en Cochabamba", "tienen tienda en Santa Cruz", "tienen tiendas en Sucre", "venden por mayor", "venden al por mayor", "venden mayoreo", "quiero pagar con QR", "quiero pagar con tarjeta", "quiero transferir", "quiero confirmar mi pedido", "quiero cancelar", "quiero cancelarlo", "quiero anularlo", "necesito hablar con alguien", "quiero hablar con la encargada", "quiero celeste", "quiero turquesa", "quiero el de vicuña", "quiero de vicuña", "tienen de vicuña", "tienen de alpaca", "tienen alpaca", "tienen vicuña", "tienen llama", "tienen baby alpaca", "tienen algo de vicuña", "tienen algo en vicuña", "tienen ponchos", "tienen gorros", "tienen guantes", "tienen bolsos", "tienen billeteras", "tienen bufandas", "tienen tapices", "tienen chales", "quiero uno igual", "quiero otro", "quiero ese mismo", "quiero exactamente ese", "quiero esto", "quiero eso", "busco un regalo para mi esposa", "busco regalo para mi novia", "tienen envios", "tienen delivery", "hay envios a Tarija", "quiero envio", "hay descuentos", "tienen promociones", "quiero factura", "necesito NIT", "tienen QR", "quiero personalizado", "quiero bordado", "quiero con mi logo", "quiero pedido corporativo", "tienen empaque", "tienen caja de regalo", "tienen bolsa de regalo", "tienen envoltura", "quiero envolverlo", "quiero que lo envuelvan", "tienen tarjeta de regalo", "quiero conocer la tienda", "quiero visitar la tienda", "quiero ir a la tienda", "quiero ir mañana", "quiero pasar a recoger", "quiero recogerlo", "quiero retirarlo", "busco la direccion", "busco su tienda", "busco ubicacion", "necesito la ubicacion", "necesito saber el horario", "necesito saber cuanto cuesta", "quiero saber cuanto sale", "quiero precios", "quiero rebaja", "quiero descuento", "quiero devolverlo", "quiero cambiarlo", "quiero cambiar la talla", "quiero reclamar", "necesito reclamar", "quiero hacer un reclamo", "quiero ver", "quiero verlo", "quiero mirar", "quiero mas informacion", "quiero info", "quiero detalles", "necesito mas fotos", "quiero la segunda", "quiero la primera", "quiero la ultima", "quiero ambas", "quiero ambos", "quiero las dos", "quiero los tres", "quiero las tres", "quiero todas", "quiero solo una", "quiero solamente una", "quiero nomas una", "quiero llevar", "quiero uno de cada", "quiero el mismo", "tienen empaque de regalo", "tienen bufandas de vicuña", "quiero llevarlo", "quiero esto", "quiero ambas", "quiero solo una", "necesito saber cuanto cuesta", "quiero cancelarlo", "quiero devolverlo", "quiero cambiarlo", "quiero recogerlo", "quiero transferir", "quiero reclamar", "quiero visitar la tienda", "necesito urgente", "quiero turquesa", "quiero personalizado", "tienen empaque de regalo", "necesito una chompa", "me interesan unas chompas de lana"];
    for (const f of frases) {
      const t = turno(f);
      // Otras reglas ya existentes pueden derivar por su cuenta (p. ej. «por mayor» es corporativo): aquí solo se exige que NO sea por «fuera de catálogo».
      expect(cuerpo(t), f).not.toMatch(/ayudarle a buscarlo/);
    }
  });
  it('«tienen vicuña?» con la ñ coincide con el catálogo (vicuña y vicuna son lo mismo)', () => {
    for (const f of ['¿tienen vicuña?', '¿tienen vicuna?', '¿tienen bufandas de vicuña?']) expect(plan(turno(f)), f).toBe('modelo');
  });
  it('SEGURIDAD: con un QR real abierto, «fuera de catálogo» no cancela el cobro ni toca el QR', () => {
    const id = CATALOGO_REAL.find((c) => c['nombre'] === 'Llavero de lagarto')?.['id'];
    const m = crear({ panel: panel(), modeloDice: modelo('Con gusto. Tenemos estolas, chales y bufandas.', { lineas: [{ id, cantidad: 1 }], entrega: ENTREGA }) });
    const qr = hablar(m, ANA, mTexto('quiero un llavero de lagarto, lo recojo en tienda'));
    expect(plan(qr)).toBe('qr'); // el QR real quedó abierto
    m.dobles['Traer configuración'] = () => panel({ cobro: { activo: true, qr: { url: 'https://qr.example.com/q.png' }, pendiente: true, monto: 180, pedido: 'WL1', regla: 2 } });
    const t = hablar(m, ANA, mTexto('¿tienen zapatos?'));
    expect(plan(t)).toBe('derivar');
    expect(conBoton(t)).toBe(true);
    expect(t.mensajes).toHaveLength(1);
    expect(nodos(t)).not.toContain('Avisar al servidor');
    expect(t.llamadas.cierre).toHaveLength(0);
    expect((t.salidas['Armar avisos']?.[0]?.[0] as Record<string, unknown> | undefined)?.['cancelarCobro']).toBe(false);
    expect(cuerpo(t)).not.toMatch(/anulad|cancelad/i);
  });
  it('NEGADO: si el catálogo vivo SÍ trae el producto (aunque no esté en el versionado) no pasa con recepción', () => {
    const conAbrigos = panel({ catalogo: [...CATALOGO_REAL, { id: 'abrigo-alpaca', nombre: 'Abrigo de alpaca', descripcion: 'Tejido a mano.', area: 'Accesorios · Abrigos', precio: 900, moneda: 'BOB', activo: true }] });
    const t = turno('¿Tienen abrigos de alpaca?', conAbrigos);
    expect(plan(t)).toBe('modelo');
    expect(t.avisos).toHaveLength(0);
  });
  it('la guarda de 30 minutos de las consultas rige: dos preguntas seguidas dan un solo aviso, pero ambas llevan el botón', () => {
    const m = crear({ panel: panel(), modeloDice: SIN_CATALOGO });
    const a = hablar(m, ANA, mTexto('¿Tienen zapatos?'));
    const b = hablar(m, ANA, mTexto('¿tienen celulares?'));
    expect(a.avisos).toHaveLength(1);
    expect(b.avisos).toHaveLength(0);
    expect(conBoton(b)).toBe(true);
  });
  it('el pedido que traía el mismo mensaje no se pierde: las líneas del modelo quedan en el resumen', () => {
    const id = CATALOGO_REAL.find((c) => c['nombre'] === 'Llavero de lagarto')?.['id'];
    const t = turno('quiero un llavero de lagarto, ¿y tienen zapatos?', panel(), modelo('Anotado.', { lineas: [{ id, cantidad: 1 }] }));
    expect(cuerpo(t)).toMatch(/Llavero de lagarto/);
  });
  it('el historial del modelo guarda su texto SIN la frase fija de recepción', () => {
    const vistos: string[] = [];
    const m = crear({ panel: panel(), modeloDice: (ll) => { vistos.push(JSON.stringify(ll.cuerpo?.['contents'] ?? [])); return SIN_CATALOGO; } });
    hablar(m, ANA, mTexto('¿Tienen zapatos?'));
    hablar(m, ANA, mTexto('¿Y estolas?'));
    expect(vistos[1]).toMatch(/estolas, chales y bufandas/);
    expect(vistos[1]).not.toMatch(/ayudarle a buscarlo/);
  });
});

describe('(d) las fotos de campaña conservan su plan', () => {
  const imagen = (descripcion: string) => hablar(crear({ panel: panel(), medio: { clasificacion: { categoria: 'foto', texto: '', titular_principal: '', descripcion } } as never }), ANA, mImagen({ caption: 'es de ustedes?' }));
  it('una escena con piezas sigue siendo imagen_piezas, sin botón de recepción ni aviso', () => {
    const t = imagen('mesa con individuales tejidos beige con flecos y platos blancos');
    expect(plan(t)).toBe('imagen_piezas');
    expect(t.avisos).toHaveLength(0);
    expect(cuerpo(t)).toContain('Individuales Tacana');
  });
  it('un tapiz sigue saliendo como pieza única (derivar), no como producto fuera de catálogo', () => {
    const t = imagen('tapiz hombre tejido en telar');
    expect(plan(t)).toBe('derivar');
    expect(cuerpo(t)).toMatch(/pieza única/);
    expect(cuerpo(t)).not.toMatch(/ayudarle a buscarlo/);
    expect(t.avisos).toHaveLength(1);
  });
});

describe('el código común no lleva textos ni nombres de cliente', () => {
  it('«fuera de catálogo» y la política de envío son código del módulo; la frase y el motivo son datos del comercio', () => {
    const motor = readFileSync(new URL('Flujos/src/modulos/venta-digital/motor.js', RAIZ), 'utf8');
    expect(motor).toContain('vdFueraDeCatalogo');
    expect(motor).not.toMatch(/Walisuma|encargada puede ayudarle/);
    const datos = JSON.parse(readFileSync(new URL('admin/scripts/datos/walisuma/config-base.json', RAIZ), 'utf8')) as { motivosAviso: Record<string, string>; frases: Record<string, string> };
    expect(datos.motivosAviso['fuera_de_catalogo']).toBeTruthy();
    expect(datos.frases['fueraDeCatalogo']).toBeTruthy();
    expect(CARPETA).toBeTruthy();
  });
});
