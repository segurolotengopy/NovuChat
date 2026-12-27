/**
 * PR del humo de Silvana (30/11/2026), meta cerrada «BERMEJO_meta-cerrada-pr-humo-silvana». Corre el JSON versionado con el n8n de mentira.
 *   A. La aclaración del ENVÍO que viaja con la ciudad se guarda aunque diga «envio», «flota», «retirar»…: solo la rechaza lo que rechaza `vxEsControl` y un número largo. La ciudad conserva todas sus reglas.
 *   B. La pregunta de ubicación y horario la contesta el código en las redacciones vecinas; las negadas no disparan la respuesta de la tienda.
 */
import { describe, expect, it } from 'vitest';
import { RUTAS_RELATIVAS_E3 } from './librerias-comunes-e3';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarFuenteConDatos } from './datos-del-comercio';
import { ANA, catalogoOk, crear, hablar, modelo, modeloSano, mLista, mTexto, mToque, completarEnvio, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type FichaT = { entrega: Record<string, string>; pide: string[]; carrito: unknown };
const ficha = (m: Mund): FichaT => (m.sd['casabermejo'] as Record<string, FichaT>)[ANA]!;
const cuerpos = (t: Turno): string => t.mensajes.map((x) => x.cuerpo).join(' ');
const sano = (): Opciones => ({ modeloDice: modeloSano((t) => (/Ana/.test(t) ? { nombre: 'Ana Pérez' } : {})) });
/** Lleva el envío hasta el paso de la ciudad (la aclaración viaja en ese mismo mensaje). */
function pideCiudad(): Mund {
  const m = crear(sano());
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:envio', 'Envío'));
  hablar(m, ANA, mLista('dep:lp', 'La Paz'));
  return m;
}
const conCiudad = (texto: string): { m: Mund; resumen: Turno } => {
  const m = pideCiudad();
  hablar(m, ANA, mTexto(texto));
  return { m, resumen: hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567')) };
};

const FLUJOS = join(dirname(fileURLToPath(import.meta.url)), '../../../../Flujos/experimental');
const RUTAS = [
  '../src/modulos/venta-digital/cobro.js', '../src/modulos/venta-digital/detalle-del-modelo.js', '../src/modulos/venta-digital/diferencias.js', '../src/modulos/pedidos/comprobante-diferencias.js', '../src/modulos/venta-digital/avisos.js', '../src/modulos/venta-digital/conversacion.js', '../src/modulos/venta-digital/carrito.js', '../src/modulos/venta-digital/catalogo-externo.js',
  '../src/core/sin-agente/mensajes.js', '../src/core/texto/filtro-redaccion.js', '../src/core/texto/negativa-sin-respaldo.js','../src/core/texto/filtro-redaccion-opciones.js', '../src/modulos/venta-digital/texto-del-modelo.js', '../src/core/texto/identidad.js', '../src/modulos/pedidos/confirmar-pedido.js', '../src/modulos/productos/palabra-tolerante.js', '../src/core/texto/utilidades-de-texto.js', '../src/core/texto/celular.js','../src/modulos/venta-digital/montos-del-texto.js', '../src/modulos/pedidos/pedido-con-qr-abierto.js', '../src/modulos/pedidos/destino-unico.js', '../src/modulos/catalogo-web/moneda-del-carrito.js', '../src/modulos/pedidos/envio.js', '../src/core/conversacion/respuesta-coherente.js', '../src/modulos/pedidos/consultas-del-cliente.js', ...RUTAS_RELATIVAS_E3, '../clientes/casa-bermejo/src/lib/externo-base.js', '../clientes/casa-bermejo/src/lib/externo-motor.js', '../clientes/casa-bermejo/src/lib/externo-pedido.js', '../clientes/casa-bermejo/src/lib/externo-resolver.js', '../clientes/casa-bermejo/src/lib/externo-modelo.js', '../src/modulos/venta-digital/nodos/_comun.js',
  '../src/core/texto/frase.js', '../src/modulos/venta-digital/datos-del-comercio.js',   // E4: los rótulos del documento son dato del comercio (`vdDato`)
].map((r) => join(FLUJOS, r));
const F = cargarFuenteConDatos<Record<string, (...a: unknown[]) => { ciudad: string; aclaracion: string }>>(RUTAS, ['vxCiudadYAclaracion']);

describe('A. la función con salto de línea (la entrada del flujo junta las líneas con cbLinea antes de llegar aquí; la función las trata como separador)', () => {
  it('«La Paz\\nenvio por flota Zona Sur»: ciudad y aclaración', () => {
    expect(F['vxCiudadYAclaracion']!('La Paz\nenvio por flota Zona Sur', [])).toEqual({ ciudad: 'La Paz', aclaracion: 'envio por flota Zona Sur' });
  });
  it('NEGADO: con salto de línea la aclaración también descarta el control y el número largo, y la ciudad conserva sus reglas', () => {
    expect(F['vxCiudadYAclaracion']!('La Paz\ngracias', []).aclaracion).toBe('');
    expect(F['vxCiudadYAclaracion']!('La Paz\n71234567', []).aclaracion).toBe('');
    expect(F['vxCiudadYAclaracion']!('envio por flota\nZona Sur', [])).toEqual({ ciudad: '', aclaracion: '' });
  });
});

describe('A. la aclaración del envío se guarda', () => {
  const SI: [string, string, string][] = [
    ['La Paz, envio por flota Zona Sur', 'La Paz', 'envio por flota Zona Sur'],
    ['La Paz, flota Zona Sur', 'La Paz', 'flota Zona Sur'],
    ['La Paz, retirar en terminal', 'La Paz', 'retirar en terminal'],
    ['La Paz; encomienda Trans Copacabana', 'La Paz', 'encomienda Trans Copacabana'],
  ];
  for (const [texto, ciudad, aclaracion] of SI) {
    it(`«${texto.replace(/\n/g, '\\n')}» guarda ciudad y aclaración, el resumen la muestra y el aviso la lleva`, () => {
      const { m, resumen } = conCiudad(texto);
      expect(ficha(m).entrega['ciudad']).toBe(ciudad);
      expect(ficha(m).entrega['aclaracion']).toBe(aclaracion);
      expect(ficha(m).entrega['modo']).toBe('Envío');
      expect(ficha(m).entrega['departamento']).toBe('dep:lp');
      expect(cuerpos(resumen)).toContain('Aclaración: ' + aclaracion);
      const id = resumen.mensajes.flatMap((x) => ((x.payload['interactive'] as { action?: { buttons?: { reply: { id: string } }[] } } | undefined)?.action?.buttons ?? []).map((b) => b.reply.id)).find((i) => i.startsWith('pedido:confirmar:'))!;
      const q = hablar(m, ANA, mToque(id, 'Confirmar pedido'));
      // En Bolivia el pedido sale con el QR: la aclaración viaja en el mensaje y en el registro del pedido (los avisos al comercio con la aclaración los cubre entrega-listas.test.ts).
      expect(JSON.stringify(q.llamadas.ingesta)).toContain(aclaracion);
    });
  }
  // NEGADO: lo que `vxEsControl` rechaza y el número largo no se guardan como aclaración (la ciudad sí).
  const NO = ['La Paz, gracias', 'La Paz, adiós', 'La Paz, quiero pagar', 'La Paz, pago por QR', 'La Paz, envio y pago en efectivo','La Paz, quiero hablar con una persona', 'La Paz, me haces un descuento', 'La Paz, CI 4412345', 'La Paz, mi celular 71234567'];
  for (const texto of NO) {
    it(`NEGADO «${texto}»: la aclaración queda vacía`, () => {
      const { m } = conCiudad(texto);
      expect(ficha(m).entrega['aclaracion'] ?? '').toBe('');
    });
  }
  // NEGADO: la ciudad conserva sus reglas (cifras, palabra de modo, pieza del catálogo, intención).
  for (const texto of ['envio por flota, Zona Sur', 'flota, Zona Sur', 'La Paz 123, Zona Sur', 'billetera, Zona Sur', 'quiero pagar, Zona Sur']) {
    it(`NEGADO «${texto}»: no se guarda como ciudad ni como aclaración`, () => {
      const { m } = conCiudad(texto);
      expect(ficha(m).entrega['ciudad'] ?? '').toBe('');
      expect(ficha(m).entrega['aclaracion'] ?? '').toBe('');
    });
  }
  it('la aclaración no cambia el modo ni el departamento (de punta a punta con la aclaración de siempre)', () => {
    const m = crear(sano());
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:envio', 'Envío'));
    completarEnvio(m, ANA);
    expect(ficha(m).entrega).toMatchObject({ modo: 'Envío', departamento: 'dep:cb', ciudad: 'Cochabamba', aclaracion: 'oficina Zona Sur' });
  });
});

describe('B. ubicación y horario por código', () => {
  const DIR = 'Calle Ejemplo 123, zona Centro, Ciudad de Prueba';
  const MAPA = 'https://maps.app.goo.gl/EjemploDePrueba1';
  const HORARIO = 'lunes a sábado de 9 a 19';
  const DATOS = { ubicacionTienda: DIR, mapaTienda: MAPA, horarioTienda: HORARIO };
  const ADVERSO = modelo('Estamos en Av. Inventada 999.');
  const plan = (t: Turno): string => ((t.porNodo['Armar mensajes']?.[0] ?? {}) as { plan?: string }).plan ?? '';
  const llamoAlModelo = (t: Turno): boolean => t.registro.map((r) => r.nodo).includes('Conversar con el modelo');
  const contesta = (t: Turno): boolean => JSON.stringify(t.mensajes).includes(HORARIO) || JSON.stringify(t.mensajes).includes(DIR);
  const SI = ['¿En qué horario atienden?', 'en que horario atienden', 'ubicación y horario', '¿Dónde están ubicados y cuál es su horario de atención?', '¿Cuál es su ubicación y horario de atención?', '¿Dónde están ubicados y en qué horario atienden?'];
  for (const frase of SI) {
    it(`«${frase}» con ficha vacía: lo contesta el código, sin modelo y sin aviso`, () => {
      const t = hablar(crear({ base: DATOS, modeloDice: ADVERSO }), ANA, mTexto(frase));
      expect(contesta(t)).toBe(true);
      expect(llamoAlModelo(t)).toBe(false);
      expect(JSON.stringify(t.mensajes)).not.toContain('Inventada');
      expect(t.avisos).toHaveLength(0);
      if (/ubicaci|d[oó]nde/i.test(frase)) { expect(JSON.stringify(t.mensajes)).toContain(MAPA); expect(JSON.stringify(t.mensajes)).toContain('Ver ubicación'); }
    });
    it(`«${frase}» con el pedido en armado: contesta y no toca el pedido`, () => {
      const m = crear({ base: DATOS, modeloDice: modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) });
      hablar(m, ANA, mTexto('quiero la billetera'));
      const antes = JSON.stringify(ficha(m).carrito);
      const t = hablar(m, ANA, mTexto(frase));
      expect(contesta(t)).toBe(true);
      expect(plan(t)).toMatch(/tienda|ubicacion/);
      expect(JSON.stringify(ficha(m).carrito)).toBe(antes);
    });
  }
  const NEG = ['¿Atienden pedidos por WhatsApp?', '¿a qué hora llega mi pedido?', 'horario: de 8 a 12', 'mi dirección y horario de entrega'];
  for (const frase of NEG) {
    it(`NEGADO «${frase}»: no dispara la respuesta de la tienda`, () => {
      const t = hablar(crear({ base: DATOS, modeloDice: modelo('Con gusto.') }), ANA, mTexto(frase));
      expect(JSON.stringify(t.mensajes)).not.toContain(HORARIO);
      expect(JSON.stringify(t.mensajes)).not.toContain(DIR);
      expect(JSON.stringify(t.mensajes)).not.toContain(MAPA);
    });
  }
  // Datos del cliente con « y dirección/ubicación/horario»: responden como en main (la compuerta del PR 1194), nunca con la respuesta de la tienda.
  const DATOS_DEL_CLIENTE = ['Te mando mi nombre y dirección', 'Te paso mi nombre y ubicación', 'mi dirección y ubicación', 'Ana Pérez y dirección', 'la dirección y horario de entrega', 'mi teléfono y dirección', 'Pedro Gómez y ubicación', 'mi nombre y horario', 'Rosa Quispe y mi dirección', 'mi cédula y mi horario', 'Juan y horario', 'te paso nombre y dirección'];
  for (const frase of DATOS_DEL_CLIENTE) {
    for (const [cuando, armado] of [['pedido vacío', false], ['pedido en armado', true]] as const) {
      it(`NEGADO «${frase}» con ${cuando}: no antepone ni dispara la respuesta de la tienda`, () => {
        const m = crear({ base: DATOS, modeloDice: modelo('Con gusto.') });
        if (armado) hablar(m, ANA, mTexto('quiero la billetera'));
        const t = hablar(m, ANA, mTexto(frase));
        expect(JSON.stringify(t.mensajes)).not.toContain(HORARIO);
        expect(JSON.stringify(t.mensajes)).not.toContain(DIR);
        expect(JSON.stringify(t.mensajes)).not.toContain(MAPA);
      });
    }
  }
  it('NEGADO: en el paso de la ciudad, «La Paz, te paso mi nombre y ubicación» no guarda una ciudad alterada ni antepone la tienda', () => {
    const m = pideCiudad();
    const t = hablar(m, ANA, mTexto('La Paz, te paso mi nombre y ubicación'));
    expect(ficha(m).entrega['ciudad'] ?? '').toBe('');
    expect(JSON.stringify(t.mensajes)).not.toContain('Nos ubicamos');
  });
  it('catalogoOk sigue disponible en el arnés (el catálogo no interviene)', () => { expect(typeof catalogoOk).toBe('function'); });
});
