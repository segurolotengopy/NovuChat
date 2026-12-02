/**
 * Core · texto · complemento del filtro de la redacción (`Flujos/src/core/texto/filtro-redaccion-opciones.js`, 02/12/2026; pieza 4 de la migración de los flujos de venta).
 *
 * Condiciones (las mismas que `docs/arquitectura/modulos/venta-digital.md`, sección 3, condición a):
 *   (1) el complemento INCLUYE la pieza base y la llama; no la copia;
 *   (2) con TODAS las opciones apagadas devuelve lo mismo que la pieza base en TODOS los casos del banco compartido de frases;
 *   (3) cada opción encendida cambia el resultado (prueba negada), y cada una por separado: las demás siguen apagadas;
 *   (4) `filtro-redaccion.js` no cambia: ningún otro flujo cambia de bytes.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';

const BASE_JS = 'Flujos/src/core/texto/filtro-redaccion.js';
const OPC_JS = 'Flujos/src/core/texto/filtro-redaccion-opciones.js';
type Op = Record<string, unknown>;
const F = cargarFuente<{
  cmRedaccionConOpciones: (t: unknown, base: Op, op?: Op) => string;
  cmPulirRedaccion: (t: unknown, o?: Op) => string;
  cmMotivoDeRechazo: (t: unknown, o?: Op) => string;
  cmMontosValidos: (t: string, p: number[], n?: (x: string) => string) => boolean;
  cmCentavos: (s: string) => number | null;
  cmLimitarEmojis: (t: string, max: number) => string;
  cmDecodificarEntidades: (t: unknown) => string;
  CM_PROHIBIDOS_ENVIO: RegExp;
  CM_PROMESAS_USTED: RegExp;
  cmNormPalabras: (t: unknown) => string;
}>([BASE_JS, OPC_JS], ['cmRedaccionConOpciones', 'cmPulirRedaccion', 'cmMotivoDeRechazo', 'cmMontosValidos', 'cmCentavos', 'cmLimitarEmojis', 'cmDecodificarEntidades', 'CM_PROHIBIDOS_ENVIO', 'CM_PROMESAS_USTED', 'cmNormPalabras']);

/** Las opciones del filtro común que usa un flujo de venta (las de Walisuma, sin sus datos). */
const BASE = (cliente = ''): Op => ({ maximo: 700, permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false, quienPromete: ['recepcion', 'el equipo', 'una persona', 'la tienda'], textoDelCliente: cliente, maxOraciones: 4 });
const TODO_ENCENDIDO: Op = { nombrarElQr: true, montosPermitidos: [45000, 48000], maxExclamaciones: 1, sinCostoDeEnvio: true, promesasEnUsted: true, maxEmojis: 1 };
const sale = (t: string, op: Op = {}, cliente = ''): string => F.cmRedaccionConOpciones(t, BASE(cliente), op);

describe('el complemento llama a la pieza base, no la copia', () => {
  it('el archivo no define las funciones de la pieza base y no cambia `filtro-redaccion.js`', () => {
    const opc = readFileSync(join(RAIZ_REPO, OPC_JS), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const f of ['cmPulirRedaccion', 'cmMotivoDeRechazo', 'cmRedaccionValida', 'cmRevisarRedaccion', 'cmNorm', 'cmOraciones']) expect(opc, f).not.toMatch(new RegExp(`function ${f}\\(`));
    expect(opc).toMatch(/cmPulirRedaccion\(crudo, base\)/);
    expect(opc).toMatch(/cmMotivoDeRechazo\(revisable, base\)/);
  });
});

describe('con todas las opciones apagadas devuelve lo mismo que la pieza base (todo el banco compartido de frases)', () => {
  interface Entrada { texto: string; cliente?: string }
  const BANCO = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/pruebas/fixtures/redaccion-pago-banco.json'), 'utf8')) as { deben_bloquearse: Entrada[]; deben_pasar: Entrada[] };
  const todas = [...BANCO.deben_bloquearse, ...BANCO.deben_pasar];
  it('las 271 entradas del banco: la misma decisión y el mismo texto pulido', () => {
    expect(todas.length).toBeGreaterThan(250);
    for (const e of todas) {
      const base = BASE(e.cliente ?? '');
      const pulido = F.cmPulirRedaccion(e.texto.trim(), base);
      const esperado = pulido !== '' && F.cmMotivoDeRechazo(pulido, base) === '' ? pulido : '';
      expect(F.cmRedaccionConOpciones(e.texto, base, {}), e.texto).toBe(esperado);
      expect(F.cmRedaccionConOpciones(e.texto, base), e.texto).toBe(esperado); // sin objeto de opciones
    }
  });
  it('NEGADO: apagada o sin objeto, un dato de pago sigue rechazado y un texto limpio sigue saliendo', () => {
    expect(sale('Pague por transferencia a la cuenta 123456.')).toBe('');
    expect(sale('Con gusto le ayudamos a elegir la pieza.')).toBe('Con gusto le ayudamos a elegir la pieza.');
    expect(sale('   ')).toBe('');
    expect(F.cmRedaccionConOpciones(undefined as unknown as string, BASE())).toBe('');
  });
});

describe('nombrarElQr: la palabra suelta «QR» no es un dato de pago, pero todo lo que da una forma de pagar sigue rechazado', () => {
  const NOMBRA = 'Con gusto lo pasamos a envío. Su QR sigue abierto por el mismo monto. ¿me indica la dirección exacta?';
  it('apagada (por omisión) el texto cae: es el hallazgo del 01/12/2026', () => {
    expect(F.cmMotivoDeRechazo(NOMBRA, BASE())).toBe('datos_de_pago');
    expect(sale(NOMBRA)).toBe('');
  });
  it('encendida sale, y las demás opciones siguen apagadas', () => {
    expect(sale(NOMBRA, { nombrarElQr: true })).toBe(NOMBRA);
  });
  it('NEGADO: encendida, ninguna forma de pagar pasa', () => {
    const op = { nombrarElQr: true };
    for (const t of [
      'Escanee el QR para pagar.', 'Pague con el QR que le enviamos.', 'Escanee el código QR de su cuenta.', 'Transfiera al QR del banco 123456.', 'Deposite a la cuenta 4455667788 y envíe el QR.',
      'Puede pagar por Tigo Money o por el QR.', 'Haga la transferencia y después el QR queda listo.', 'Le paso el número de cuenta y el QR.',
    ]) expect(sale(t, op), t).toBe('');
  });
  it('NEGADO: encendida, afirmar un pago o negar ser una IA sigue rechazado aunque nombre el QR', () => {
    const op = { nombrarElQr: true };
    expect(sale('Su QR ya está pagado.', op)).toBe('');
    expect(sale('Recibimos su pago por el QR.', op)).toBe('');
    expect(sale('Su pago con el QR fue acreditado.', op)).toBe('');
    expect(sale('No soy un bot, el QR está abierto.', op)).toBe('');
  });
  it('NEGADO con todo el banco: encendida, NINGUNA frase de `deben_bloquearse` ni de `deben_pasar` cambia de decisión (la lista cerrada no deja pasar nada que main rechazaba)', () => {
    interface Entrada { texto: string; cliente?: string }
    const BANCO = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/pruebas/fixtures/redaccion-pago-banco.json'), 'utf8')) as { deben_bloquearse: Entrada[]; deben_pasar: Entrada[] };
    const cambian = (lista: Entrada[]): string[] => lista.filter((e) => (sale(e.texto, {}, e.cliente ?? '') === '') !== (sale(e.texto, { nombrarElQr: true }, e.cliente ?? '') === '')).map((e) => e.texto);
    expect(cambian(BANCO.deben_bloquearse)).toEqual([]);
    expect(cambian(BANCO.deben_pasar)).toEqual([]);
    for (const t of ['Tu QR ya entró', 'Ya me cayó tu QR', 'Tu QR ya cayó', 'Todo bien con el QR']) expect(sale(t, { nombrarElQr: true }), t).toBe('');
  });
  it('las formas de la lista cerrada salen; el hallazgo del 01/12 es una de ellas', () => {
    for (const t of ['Su QR sigue abierto por el mismo monto.', 'Su QR continúa vigente.', 'El QR sigue abierto por el mismo monto de su pedido.']) expect(sale(t, { nombrarElQr: true }), t).toBe(t);
  });
  it('NEGADO (ronda 2): la forma permitida no se encadena con nada detrás: las 15 frases del revisor caen', () => {
    for (const t of [
      'El QR que le enviamos pasó sin problema.', 'El QR que le enviamos funcionó perfecto.', 'El mismo QR ya funcionó.', 'El mismo QR sirvió, su pedido sale hoy.', 'El QR que le enviamos ya lo usó, perfecto.',
      'El QR que le enviamos: todo bien, sin problema.', 'Su QR sigue vigente y ya está todo.', 'Su QR sigue abierto, ya está.', 'El mismo QR, ya está.', 'Su QR sigue abierto; su compra está completa.',
      'El QR que le enviamos es del Banco Unión.', 'El QR que le enviamos es de la cuenta de Juan.', 'El QR que le enviamos corresponde a Walisuma SRL, NIT de la empresa.', 'El mismo QR está a nombre de Juan Pérez.',
      'Ya pagó con el QR, perfecto.', 'Con su QR ya está todo resuelto.', 'Escanee el mismo QR.', 'Puede usar el mismo QR del Banco Unión.', 'Use el QR que le enviamos.', 'Su QR sigue abierto, escanéelo con la app de su banco.',
    ]) expect(sale(t, { nombrarElQr: true }), t).toBe('');
  });
  it('NEGADO: la opción solo toca la palabra QR (otra regla de datos de pago sigue rechazando sin ella)', () => {
    expect(sale('Pague en el banco.', { nombrarElQr: true })).toBe('');
    expect(sale('Pague en el banco.')).toBe('');
  });
});

describe('montosPermitidos: todo importe es el precio de una pieza; ningún total, descuento ni «queda en»', () => {
  const op = { montosPermitidos: [45000, 48000] };
  it('apagada, un importe cualquiera sale (es la conducta común con `permitirMontos`)', () => {
    expect(sale('La pieza cuesta Bs 999.')).toBe('La pieza cuesta Bs 999.');
    expect(sale('Son Bs 900 en total.')).toBe('Son Bs 900 en total.');
  });
  it('encendida, el precio de una pieza sale; otro importe, un total o un descuento caen', () => {
    expect(sale('La pieza cuesta Bs 450.', op)).toBe('La pieza cuesta Bs 450.');
    expect(sale('La pieza cuesta 480 Bs.', op)).toBe('La pieza cuesta 480 Bs.');
    expect(sale('La pieza cuesta Bs 999.', op)).toBe('');
    expect(sale('En total son 900.', op)).toBe('');
    expect(sale('Le hacemos un descuento de 10.', op)).toBe('');
    expect(sale('Queda en 450 con todo.', op)).toBe('');
    expect(sale('Tenemos Bs 1.234,50.', op)).toBe('');
  });
  it('una lista vacía rechaza todo importe; `null` o ausente no revisa', () => {
    expect(sale('Cuesta Bs 450.', { montosPermitidos: [] })).toBe('');
    expect(sale('Cuesta Bs 450.', { montosPermitidos: null })).toBe('Cuesta Bs 450.');
  });
  it('cmCentavos entiende los formatos de Bolivia', () => {
    expect(F.cmCentavos('1.234,50')).toBe(123450);
    expect(F.cmCentavos('450')).toBe(45000);
    expect(F.cmCentavos('12.5')).toBe(1250);
    expect(F.cmCentavos('abc')).toBeNull();
  });
});

describe('maxExclamaciones, maxEmojis, sinCostoDeEnvio y promesasEnUsted', () => {
  it('maxExclamaciones: 1 deja pasar una exclamación y rechaza dos; apagada deja pasar las dos', () => {
    expect(sale('¡Con gusto! ¡Qué buena elección!')).not.toBe('');
    expect(sale('¡Qué linda pieza! ¡Es de alpaca!')).not.toBe('');
    expect(sale('¡Qué linda pieza! ¡Es de alpaca!', { maxExclamaciones: 1 })).toBe('');
    expect(sale('Qué linda pieza, ¡es de alpaca!', { maxExclamaciones: 1 })).not.toBe('');
  });
  it('maxEmojis: los que pasan del tope se quitan y el texto sigue saliendo', () => {
    expect(F.cmLimitarEmojis('Hola 😊 gracias 🙌 y 🎉', 1)).toBe('Hola 😊 gracias y');
    expect(sale('Es de alpaca 😊 y muy suave 🙌.', { maxEmojis: 1 })).toBe('Es de alpaca 😊 y muy suave .');
    expect(sale('Es de alpaca 😊 y muy suave 🙌.')).toBe('Es de alpaca 😊 y muy suave 🙌.');
  });
  it('sinCostoDeEnvio: ni promete ni niega el costo; apagada, sale', () => {
    for (const t of ['El envío es gratis desde Bs 500.', 'El costo del envío lo coordina la encargada.', 'Enviamos sin costo a todo el país.', 'El delivery cuesta poco.']) {
      expect(sale(t), t).toBe(t);
      expect(sale(t, { sinCostoDeEnvio: true }), t).toBe('');
    }
    expect(sale('Con gusto lo enviamos a su dirección.', { sinCostoDeEnvio: true })).not.toBe('');
  });
  it('promesasEnUsted: no promete avisar, llamar ni escribir después; apagada, sale lo que el filtro común no ve', () => {
    for (const t of ['Apenas tengamos novedades se lo hacemos saber.', 'Nos pondremos en contacto con usted.', 'Le informaremos cuando esté lista.']) {
      expect(sale(t, { promesasEnUsted: true }), t).toBe('');
    }
    expect(sale('Con gusto le ayudamos a elegir la pieza.', { promesasEnUsted: true })).not.toBe('');
  });
  it('todo encendido a la vez: un texto limpio sale; cualquiera de las reglas lo hace caer', () => {
    expect(sale('La pieza cuesta Bs 450 😊.', TODO_ENCENDIDO)).toBe('La pieza cuesta Bs 450 😊.');
    expect(sale('El envío es gratis.', TODO_ENCENDIDO)).toBe('');
    expect(sale('La pieza cuesta Bs 999.', TODO_ENCENDIDO)).toBe('');
  });
});

describe('prohibidosNormalizados y prepararRevision', () => {
  it('una frase prohibida de la voz de la marca hace caer el texto; sin la opción sale', () => {
    const t = 'Es una oferta por tiempo limitado.';
    expect(sale(t)).toBe(t);
    expect(sale(t, { prohibidosNormalizados: [/oferta por tiempo limitado/] })).toBe('');
  });
  it('prepararRevision cambia lo que revisa el filtro, no lo que sale', () => {
    const t = 'Tenemos una billetera de cuero en la tienda.';
    const sinBilletera = { prepararRevision: (x: string) => x.replace(/billeteras?/gi, 'pieza') };
    expect(sale(t)).toBe('');
    expect(sale(t, sinBilletera)).toBe(t);
  });
});

describe('cmDecodificarEntidades: las entidades HTML comunes, y nada más', () => {
  it('decodifica las nombradas y las numéricas; deja las desconocidas y recorta los controles', () => {
    expect(F.cmDecodificarEntidades('Tel&eacute;fono &amp; direcci&oacute;n &#241; &#x41;')).toBe('Teléfono & dirección ñ A');
    expect(F.cmDecodificarEntidades('&noexiste; y &#7; y &#xFFFFFFF;')).toBe('&noexiste; y  y &#xFFFFFFF;');
    expect(F.cmDecodificarEntidades(undefined)).toBe('');
    expect(F.cmDecodificarEntidades('&constructor; &__proto__;')).toBe('&constructor; &__proto__;');
  });
});
