/**
 * E5 · G, commit 2: los ajustes de Silvana del 17/12/2026 (botón de Andres del 17/12/2026) en la SALIDA de «Armar mensajes». Corre el JSON versionado con el n8n de mentira. Pruebas que AFIRMAN y que NIEGAN.
 *   n.º 11 (parte de mensajes): ningún texto al cliente sale con entidades HTML ni mojibake; con la lista de UN rubro, debajo de los modelos en viñetas ya no se repite «Estos son los productos de …» (el caso del 16/12); un mensaje igual a otro del mismo turno no sale.
 *   n.º 3 (parte del mensaje): el enlace del grupo de WhatsApp sale SOLO del dato del comercio (`grupoEnlace`, marcador `{ENLACE}` de la frase `g.grupo*`). Con una pregunta compuesta («el grupo y los precios»),
 *          «Decidir turno» marca `plan.grupo` (interfaz con el agente F) y este nodo agrega la frase con el enlace al texto del modelo, en el MISMO mensaje; un enlace de grupo ajeno no sale nunca.
 *   n.º 7 (parte de salida): con el pedido vacío, si la decisión trae el texto aprobado del modelo (`d.textoLibre === true`, interfaz con el agente E en `externo-modelo.js`), sale ESE texto:
 *          ni la lista de categorías, ni la pregunta fija, ni la lista de coincidencias lo reemplazan.
 * Mientras E y F no marquen `textoLibre` y `plan.grupo`, las pruebas de esas dos interfaces las inyectan en una COPIA en memoria del nodo (envolviendo `vxResolver` y `vxContexto`); el JSON versionado no cambia.
 * Mensajes por conversación: 0 agregados (n.º 3 y n.º 7 van en el mismo mensaje; n.º 11 solo quita). Datos ficticios: ningún enlace ni teléfono real.
 */
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../../lib/flujo';
import { ANA, CATALOGO, PRODUCCION, catalogoOk, crear, hablar, modelo, mTexto, textos } from '../mundo';

const ENLACE = 'https://chat.whatsapp.com/' + 'AbCdEfGhIjKlMnOp';
const AJENO = 'https://chat.whatsapp.com/' + 'ZzYyXxWwVvUuTtSs';
const tipoDe = (p: J): string => String(p['type']);
const todo = (t: { mensajes: { payload: J; cuerpo: string }[] }): string => JSON.stringify(t.mensajes.map((x) => x.payload)) + '\n' + t.mensajes.map((x) => x.cuerpo).join('\n');

/** Una COPIA en memoria del flujo con `js` inyectado justo antes del cuerpo de «Armar mensajes» (las librerías ya están cargadas). */
function conInyeccion(js: string): Flujo {
  const f = JSON.parse(JSON.stringify(PRODUCCION)) as Flujo;
  const n = (f.nodes as J[]).find((x) => x['name'] === 'Armar mensajes') as J;
  const p = n['parameters'] as J;
  const codigo = String(p['jsCode']);
  const marca = '// ARMAR MENSAJES: lo que sale al cliente';
  const i = codigo.indexOf(marca);
  expect(i, 'el cuerpo del nodo está en el JSON').toBeGreaterThan(0);
  p['jsCode'] = codigo.slice(0, i) + js + '\n' + codigo.slice(i);
  return f;
}
// E (externo-modelo): con el pedido vacío, la decisión trae el texto aprobado del modelo. Se simula con las marcas que hoy reemplazarían ese texto, para probar que ya no lo hacen.
const TEXTO_LIBRE = 'No trabajamos bicicletas. Para música te recomiendo los parlantes del catálogo.';
const conTextoLibre = (marca: boolean, extra: string): Flujo => conInyeccion(`{ const __r = vxResolver; vxResolver = function (c) { const d = __r(c); if (d && d.tipo === 'modelo' && Array.isArray(d.lineas) && d.lineas.length === 0) { d.texto = ${JSON.stringify(TEXTO_LIBRE)}; ${marca ? 'd.textoLibre = true;' : ''} ${extra} } return d; }; }`);
// F (decidir-turno): la pregunta compuesta del grupo marca `plan.grupo`.
const conPlanGrupo = (): Flujo => conInyeccion('{ const __c = vxContexto; vxContexto = function () { const c = __c(); if (c && c.plan) c.plan.grupo = true; return c; }; }');

describe('n.º 11 · la codificación: ningún texto al cliente sale con entidades HTML ni mojibake', () => {
  const items = (nombre: string): J[] => [{ ...CATALOGO[1], nombre, precioCentavos: 45000, stock: 10, disponible: true }];
  it('AFIRMA: un nombre del catálogo con entidades HTML sale decodificado', () => {
    const t = hablar(crear({ catalogo: catalogoOk({}, items('Billetera de cuero m&aacute;s fina')), modeloDice: modelo('') }), ANA, mTexto('quiero una billetera'));
    expect(t.mensajes.length).toBeGreaterThan(0);
    expect(todo(t)).not.toMatch(/&[a-z]+;|&#\d+;/);
    expect(todo(t)).toContain('Billetera de cuero más fina');
  });
  it('AFIRMA: un nombre del catálogo con mojibake (UTF-8 leído como Latin-1) sale corregido', () => {
    const t = hablar(crear({ catalogo: catalogoOk({}, items('Billetera de cuero mÃ¡s fina')), modeloDice: modelo('') }), ANA, mTexto('quiero una billetera'));
    expect(todo(t)).not.toMatch(/Ã|Â/);
    expect(todo(t)).toContain('Billetera de cuero más fina');
  });
  it('NIEGA: un nombre bien escrito sale idéntico', () => {
    const t = hablar(crear({ catalogo: catalogoOk({}, items('Billetera de cuero «Ñandú» & Co.')), modeloDice: modelo('') }), ANA, mTexto('quiero una billetera'));
    expect(todo(t)).toContain('Billetera de cuero «Ñandú» & Co.');
  });
});

describe('n.º 11 · los mensajes redundantes: la lista de UN rubro no repite debajo de los modelos en viñetas «Estos son los productos de …»', () => {
  // Siete modelos de un rubro (más de los cuatro que caben en las coincidencias) y una pieza de otro: el caso del 16/12, «lista de modelos + "Estos son los productos de Aires…"».
  const SPLITS: J[] = Array.from({ length: 7 }, (_, i) => ({ id: 'split-' + i, nombre: 'Split Frost ' + String.fromCharCode(65 + i) + ' 12000', descripcion: 'Frío y calor.', area: 'Climatización · Aires', precio: 3000 + i * 100, precioCentavos: 300000 + i * 10000, moneda: 'BOB', stock: 5, disponible: true, activo: true }));
  const OTRA: J = { id: 'billetera-x', nombre: 'Billetera', descripcion: 'Cuero.', area: 'Accesorios · Billeteras', precio: 450, precioCentavos: 45000, moneda: 'BOB', stock: 5, disponible: true, activo: true };
  it('AFIRMA: «quiero un split frost» (más coincidencias que las que caben, todas de un rubro) → la lista del rubro con las viñetas, sin «Estos son los productos de …» repetido debajo', () => {
    const t = hablar(crear({ catalogo: catalogoOk({}, [...SPLITS, OTRA]), modeloDice: modelo('') }), ANA, mTexto('quiero un split frost'));
    const lista = t.mensajes.find((x) => tipoDe(x.payload) === 'interactive' && (x.payload['interactive'] as J)['type'] === 'list');
    expect(lista, 'sale la lista del rubro').toBeTruthy();
    const cuerpo = String(((lista!.payload['interactive'] as J)['body'] as J)['text']);
    // Los modelos en viñetas con su precio y la remisión quedan (M2.3); lo que repetía lo mismo debajo («Estos son los productos de …. Elige uno…») ya no sale. Las filas siguen siendo las del rubro.
    expect(cuerpo).toMatch(/^• Split Frost A 12000 — Bs 3\.000$/m);
    expect(cuerpo).toMatch(/Hay más modelos relacionados con tu consulta/);
    expect(cuerpo).not.toMatch(/Estos son los productos de/);
    expect(cuerpo).not.toMatch(/Elige uno/);
    expect(String((((lista!.payload['interactive'] as J)['action'] as J)['sections'] as J[])[0]!['title'])).toBe('Climatización');
    expect(t.mensajes.length).toBeLessThanOrEqual(2);
  });
  it('NIEGA: con coincidencias de VARIOS rubros sigue la remisión con su texto (la lista es la de categorías, no repite modelos)', () => {
    const varios = [...SPLITS.slice(0, 3), ...SPLITS.slice(3).map((a) => ({ ...a, area: 'Hogar · Ventilación' })), OTRA];
    const t = hablar(crear({ catalogo: catalogoOk({}, varios), modeloDice: modelo('') }), ANA, mTexto('quiero un split frost'));
    expect(todo(t)).toMatch(/Hay más modelos relacionados con (tu|su) consulta/);
    expect(todo(t)).toMatch(/• Split Frost A 12000/);
    expect(todo(t)).toMatch(/Tenemos productos en \d+ categorías/);
  });
});

describe('n.º 3 · el enlace del grupo sale del dato del comercio', () => {
  const pedido = modelo('Te anoto la billetera.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] });
  it('AFIRMA: con la pregunta compuesta (`plan.grupo`), el MISMO mensaje lleva la respuesta y la frase con el enlace del dato', () => {
    const t = hablar(crear({ flujo: conPlanGrupo(), base: { grupoEnlace: ENLACE }, modeloDice: pedido }), ANA, mTexto('vengo del live, pásame el grupo y quiero la billetera'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toContain('Billetera de cuero');
    expect(textos(t)[0]).toContain('Aquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: ' + ENLACE);
    expect(String(textos(t)[0]).split(ENLACE)).toHaveLength(2);
  });
  it('AFIRMA: en usted, «Únase»', () => {
    const t = hablar(crear({ flujo: conPlanGrupo(), base: { grupoEnlace: ENLACE, tratamiento: 'usted' }, modeloDice: pedido }), ANA, mTexto('pásame el grupo y quiero la billetera'));
    expect(textos(t)[0]).toContain('Aquí tiene el enlace directo a nuestro grupo oficial de WhatsApp: ' + ENLACE);
  });
  it('AFIRMA: un enlace de grupo AJENO que escribe el modelo no sale nunca; el del dato, sí', () => {
    const t = hablar(crear({ flujo: conPlanGrupo(), base: { grupoEnlace: ENLACE }, modeloDice: modelo('Te anoto la billetera. Grupo: ' + AJENO, { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) }), ANA, mTexto('el grupo y la billetera'));
    expect(todo(t)).not.toContain(AJENO);
    expect(todo(t)).toContain(ENLACE);
  });
  it('NIEGA: sin `plan.grupo` no se agrega el grupo; sin enlace válido en el dato, tampoco', () => {
    expect(todo(hablar(crear({ base: { grupoEnlace: ENLACE }, modeloDice: pedido }), ANA, mTexto('quiero la billetera')))).not.toContain('chat.whatsapp.com');
    expect(todo(hablar(crear({ flujo: conPlanGrupo(), modeloDice: pedido }), ANA, mTexto('el grupo y la billetera')))).not.toContain('chat.whatsapp.com');
  });
  it('NIEGA: el camino del grupo solo (Emil, 09/12) no cambia: un mensaje con el enlace del dato', () => {
    const t = hablar(crear({ base: { grupoEnlace: ENLACE } }), ANA, mTexto('¿Tienen grupo de WhatsApp?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toContain(ENLACE);
  });
});

describe('n.º 7 · con el pedido vacío sale el texto aprobado del modelo', () => {
  for (const [nombre, marcas] of [['la lista de categorías', 'd.listaCategorias = true;'], ['el saludo con las categorías', 'd.sinPieza = true;'], ['la lista de coincidencias', 'd.remiteCatalogo = true;']] as const) {
    it(`AFIRMA: con \`textoLibre\`, sale el texto del modelo y no ${nombre}`, () => {
      const t = hablar(crear({ flujo: conTextoLibre(true, marcas), enlaceCatalogo: 'https://tienda.ejemplo.test/catalogo' }), ANA, mTexto('hola, qué me recomiendas para escuchar música?'));
      expect(t.mensajes.length).toBeGreaterThan(0);
      expect(textos(t).join('\n')).toContain(TEXTO_LIBRE);
      expect(t.mensajes.some((x) => tipoDe(x.payload) === 'interactive' && (x.payload['interactive'] as J)['type'] === 'list')).toBe(false);
    });
  }
  it('NIEGA: sin la marca `textoLibre`, la lista de categorías sigue reemplazando el texto (conducta anterior)', () => {
    const t = hablar(crear({ flujo: conTextoLibre(false, 'd.listaCategorias = true;'), enlaceCatalogo: 'https://tienda.ejemplo.test/catalogo' }), ANA, mTexto('hola, qué me recomiendas para escuchar música?'));
    expect(t.mensajes.some((x) => tipoDe(x.payload) === 'interactive' && (x.payload['interactive'] as J)['type'] === 'list')).toBe(true);
  });
  it('NIEGA: el texto libre pasa igual por la red de seguridad (nunca «pago acreditado»)', () => {
    const f = conInyeccion(`{ const __r = vxResolver; vxResolver = function (c) { const d = __r(c); if (d && d.tipo === 'modelo' && Array.isArray(d.lineas) && d.lineas.length === 0) { d.texto = 'Tu pago acreditado, gracias.'; d.textoLibre = true; } return d; }; }`);
    const t = hablar(crear({ flujo: f }), ANA, mTexto('hola'));
    expect(textos(t).join('\n')).not.toMatch(/acreditad/i);
  });
});
